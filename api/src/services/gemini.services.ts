import type { z } from 'zod';
import { ErrorApi } from '../utils/error-api.js';

// Resumen de una petición a Gemini, para guardarlo en trabajo_generacion
export interface LlamadaGemini {
    modelo: string;
    valida: boolean;
    error?: string;
    tokensEntrada?: number;
    tokensSalida?: number;
    duracionMs: number;
}

// Turno de la conversación: 'user' somos nosotros y 'model' es Gemini
interface Mensaje {
    role: 'user' | 'model';
    parts: { text: string }[];
}

// Campos de la respuesta de generateContent que leemos
interface RespuestaGoogle {
    candidates?: { content?: { parts?: { text?: string; thought?: boolean }[] } }[];
    promptFeedback?: { blockReason?: string };
    usageMetadata?: { promptTokenCount?: number; candidatesTokenCount?: number };
}

// Datos validados, o el motivo por el que no valen para devolvérselo a Gemini
type Interpretacion<T> = { ok: true; datos: T } | { ok: false; problema: string };

const URL_BASE = 'https://generativelanguage.googleapis.com/v1beta/models';

// El mismo modelo para todos los locales. GEMINI_TEXTO_MODELO permite cambiarlo
// desde Vercel sin tocar el código, por ejemplo si este está saturado (503)
const MODELO = process.env.GEMINI_TEXTO_MODELO ?? 'gemini-4-hydrogen';

// En las pruebas, 'medium' tardó 99 s y 'low' 6,5 s con un resultado igual de útil
const NIVEL_RAZONAMIENTO = 'low';

// La fase tiene que caber en la función de Vercel, que se corta a los 300 s
const ESPERA_MAXIMA_MS = 60_000;

// Llama a generateContent y traduce los fallos de red y de Google a ErrorApi
async function pedir(instrucciones: string, conversacion: Mensaje[]): Promise<RespuestaGoogle> {
    let respuesta: Response;
    try {
        respuesta = await fetch(`${URL_BASE}/${MODELO}:generateContent`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'X-Goog-Api-Key': process.env.GEMINI_API_KEY!,
            },
            body: JSON.stringify({
                systemInstruction: { parts: [{ text: instrucciones }] },
                contents: conversacion,
                generationConfig: {
                    // Obliga a Gemini a contestar solo con JSON, sin texto alrededor
                    responseMimeType: 'application/json',
                    thinkingConfig: { thinkingLevel: NIVEL_RAZONAMIENTO },
                },
            }),
            signal: AbortSignal.timeout(ESPERA_MAXIMA_MS),
        });
    } catch (e) {
        // TypeError es que no hay red y TimeoutError que se agotó la espera
        if (e instanceof TypeError || (e instanceof DOMException && e.name === 'TimeoutError')) {
            throw new ErrorApi(503, 'PROVEEDOR_NO_DISPONIBLE', `No se pudo llamar a Gemini: ${e.message}`, true);
        }
        throw e;
    }

    if (!respuesta.ok) {
        console.error('Gemini respondió', respuesta.status, await respuesta.text());
        // Cuota agotada: más tarde puede ir bien
        if (respuesta.status === 429) {
            throw new ErrorApi(429, 'LIMITE_ALCANZADO', 'Gemini ha alcanzado su límite de uso', true);
        }
        // Solo un 5xx se reintenta: un 400, 403 o 404 es clave o modelo mal configurados
        throw new ErrorApi(503, 'PROVEEDOR_NO_DISPONIBLE', `Gemini respondió ${respuesta.status}`, respuesta.status >= 500);
    }

    const datos = await respuesta.json() as RespuestaGoogle;
    // Sus filtros bloquearon la entrada: contesta 200 pero sin respuesta
    if (datos.promptFeedback?.blockReason) {
        throw new ErrorApi(400, 'MODERACION', `Gemini ha bloqueado la petición (${datos.promptFeedback.blockReason})`);
    }
    return datos;
}

// Convierte el texto de Gemini en datos validados con el esquema zod
function interpretarJson<T>(texto: string, esquema: z.ZodType<T>): Interpretacion<T> {
    // Aunque se le pide solo JSON, a veces lo envuelve en un bloque ```json
    const limpio = texto.trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '');
    let json: unknown;
    try {
        json = JSON.parse(limpio);
    } catch (e) {
        if (e instanceof SyntaxError) {
            return { ok: false, problema: `no es JSON válido (${e.message})` };
        }
        throw e;
    }
    const validado = esquema.safeParse(json);
    if (validado.success) {
        return { ok: true, datos: validado.data };
    }
    // Cada problema con su campo, por ejemplo «oportunidades.0.senales: Too small»
    const problemas = validado.error.issues.map((i) => `${i.path.join('.') || 'raíz'}: ${i.message}`);
    return { ok: false, problema: problemas.join('; ').slice(0, 1000) };
}

// Pide un JSON a Gemini, con una corrección si no valida, y apunta en llamadas cada petición aunque falle
export async function generarJson<T>(
    instrucciones: string,
    entrada: string,
    esquema: z.ZodType<T>,
    llamadas: LlamadaGemini[],
): Promise<T> {
    const conversacion: Mensaje[] = [{ role: 'user', parts: [{ text: entrada }] }];

    for (let intento = 1; ; intento++) {
        const inicio = Date.now();
        let respuesta: RespuestaGoogle;
        try {
            respuesta = await pedir(instrucciones, conversacion);
        } catch (e) {
            // Se apunta la petición fallida y el error sigue su camino
            llamadas.push({ modelo: MODELO, valida: false, error: e instanceof Error ? e.message : String(e), duracionMs: Date.now() - inicio });
            throw e;
        }

        // Las partes thought son el razonamiento del modelo, no la respuesta
        const texto = (respuesta.candidates?.[0]?.content?.parts ?? [])
            .filter((p) => !p.thought)
            .map((p) => p.text ?? '')
            .join('');
        const interpretacion = interpretarJson(texto, esquema);

        llamadas.push({
            modelo: MODELO,
            valida: interpretacion.ok,
            ...(interpretacion.ok ? {} : { error: interpretacion.problema }),
            tokensEntrada: respuesta.usageMetadata?.promptTokenCount,
            tokensSalida: respuesta.usageMetadata?.candidatesTokenCount,
            duracionMs: Date.now() - inicio,
        });

        if (interpretacion.ok) {
            return interpretacion.datos;
        }
        if (intento >= 2) {
            throw new ErrorApi(503, 'PROVEEDOR_NO_DISPONIBLE', `Gemini no devolvió un JSON válido: ${interpretacion.problema}`, true);
        }

        // Se le enseña su respuesta y qué falla para que la corrija
        conversacion.push(
            { role: 'model', parts: [{ text: texto }] },
            { role: 'user', parts: [{ text: `Tu respuesta no es válida: ${interpretacion.problema}. Devuelve solo el JSON corregido, con la forma pedida.` }] },
        );
    }
}
