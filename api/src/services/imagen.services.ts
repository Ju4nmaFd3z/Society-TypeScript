import { ErrorApi } from '../utils/error-api.js';
import type { Formato } from '../utils/recorte.js';
import type { LlamadaGemini } from './gemini.services.js';

// Cliente de Nano Banana 3 (Google AI Studio, D-38): le damos la foto real del
// local, la referencia estética y el prompt de la diapositiva, y nos devuelve
// la diapositiva ya diseñada, con su texto escrito dentro.
// Usa la misma clave que el resto de llamadas a Gemini (GEMINI_API_KEY).

const URL_BASE = 'https://generativelanguage.googleapis.com/v1beta/models';

// Se puede cambiar sin tocar el código si Google renombra el modelo
const MODELO = process.env.GEMINI_IMAGEN_MODELO ?? 'gemini-nano-banana-3';

// Generar una imagen tarda más que un texto; sigue cabiendo en los 300 s de Vercel
const ESPERA_MAXIMA_MS = 120_000;

// Motivos de Google para no dar una imagen que significan «no cumple sus normas»
const MOTIVOS_MODERACION = ['SAFETY', 'IMAGE_SAFETY', 'PROHIBITED_CONTENT', 'BLOCKLIST', 'IMAGE_PROHIBITED_CONTENT'];

// Reglas que van siempre delante del prompt de la diapositiva
const REGLAS = `Design an Instagram post from the first image, a real photo of a restaurant.
The food, the place and the people must stay real: do not add, remove or change dishes, objects or faces.
You can change the camera angle, the framing and the light so it looks like a professional food photo.
Write the post text exactly as given, without changing a letter, big and easy to read. If there is no post text, write nothing.
No logos, watermarks or any other words.`;

// Solo cuando también va la referencia
const REGLA_REFERENCIA = 'The second image is only a style reference: copy its composition, colours, light and lettering, never its food, its place, its words or its logos.';

// Proporción que pedimos según el formato, para que sharp no corte el texto al recortar
const PROPORCIONES: Record<Formato, string> = { CARRUSEL: '4:5', HISTORIA: '9:16' };

// La imagen de la referencia estética, con su tipo (image/png o image/jpeg)
interface Referencia {
    datos: Buffer;
    tipo: string;
}

// Trozo de la respuesta: texto, razonamiento o una imagen en base64
interface Parte {
    text?: string;
    thought?: boolean;
    inlineData?: { mimeType?: string; data?: string };
    inline_data?: { mime_type?: string; data?: string };
}

interface RespuestaGoogle {
    candidates?: { content?: { parts?: Parte[] }; finishReason?: string }[];
    promptFeedback?: { blockReason?: string };
}

export function imagenConfigurada(): boolean {
    return Boolean(process.env.GEMINI_API_KEY);
}

// Devuelve la imagen generada. Apunta la llamada en llamadas aunque falle
export async function generarImagen(
    prompt: string,
    foto: Buffer,
    tipoFoto: string,
    llamadas: LlamadaGemini[],
    referencia?: Referencia,
    formato: Formato = 'CARRUSEL',
): Promise<Buffer> {
    const inicio = Date.now();
    try {
        const imagen = await pedirImagen(prompt, foto, tipoFoto, referencia, formato);
        llamadas.push({ modelo: MODELO, valida: true, duracionMs: Date.now() - inicio });
        return imagen;
    } catch (e) {
        llamadas.push({ modelo: MODELO, valida: false, error: e instanceof Error ? e.message : String(e), duracionMs: Date.now() - inicio });
        throw e;
    }
}

async function pedirImagen(
    prompt: string,
    foto: Buffer,
    tipoFoto: string,
    referencia: Referencia | undefined,
    formato: Formato,
): Promise<Buffer> {
    let instrucciones = REGLAS;
    if (referencia) {
        instrucciones += `\n${REGLA_REFERENCIA}`;
    }
    instrucciones += `\n\n${prompt}`;

    // Primero la foto real y después, si la hay, la referencia
    const partes: object[] = [
        { text: instrucciones },
        { inline_data: { mime_type: tipoFoto, data: foto.toString('base64') } },
    ];
    if (referencia) {
        partes.push({ inline_data: { mime_type: referencia.tipo, data: referencia.datos.toString('base64') } });
    }

    let respuesta: Response;
    try {
        respuesta = await fetch(`${URL_BASE}/${MODELO}:generateContent`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'X-Goog-Api-Key': process.env.GEMINI_API_KEY ?? '',
            },
            body: JSON.stringify({
                contents: [{ parts: partes }],
                // Solo queremos la imagen, ya en la proporción del formato
                generationConfig: {
                    responseModalities: ['IMAGE'],
                    imageConfig: { aspectRatio: PROPORCIONES[formato] },
                },
            }),
            signal: AbortSignal.timeout(ESPERA_MAXIMA_MS),
        });
    } catch (e) {
        // Sin red o se agotó la espera
        const mensaje = e instanceof Error ? e.message : String(e);
        throw new ErrorApi(503, 'PROVEEDOR_NO_DISPONIBLE', `No se pudo llamar a Nano Banana 3: ${mensaje}`, true);
    }

    if (!respuesta.ok) {
        // El motivo de Google va en el mensaje para que quede guardado en trabajo_generacion
        const motivoGoogle = await respuesta.text();
        console.error('Nano Banana 3 respondió', respuesta.status, motivoGoogle);
        if (respuesta.status === 429) {
            throw new ErrorApi(429, 'LIMITE_ALCANZADO', `Nano Banana 3 ha alcanzado su límite de uso: ${motivoGoogle}`, true);
        }
        throw new ErrorApi(503, 'PROVEEDOR_NO_DISPONIBLE', `Nano Banana 3 respondió ${respuesta.status}: ${motivoGoogle}`, respuesta.status >= 500);
    }

    const datos = await respuesta.json() as RespuestaGoogle;
    const candidato = datos.candidates?.[0];

    // Sus filtros han rechazado la foto o el prompt
    const motivo = datos.promptFeedback?.blockReason ?? candidato?.finishReason ?? '';
    if (datos.promptFeedback?.blockReason || MOTIVOS_MODERACION.includes(motivo)) {
        throw new ErrorApi(400, 'MODERACION', `La imagen no cumple las normas de Google (${motivo})`);
    }

    // El modelo puede dar imágenes de prueba mientras razona: la buena es la última que no es razonamiento
    const imagenes = (candidato?.content?.parts ?? [])
        .filter((p) => !p.thought)
        .map((p) => p.inlineData?.data ?? p.inline_data?.data)
        .filter((d): d is string => Boolean(d));
    const ultima = imagenes.at(-1);
    if (!ultima) {
        throw new ErrorApi(503, 'PROVEEDOR_NO_DISPONIBLE', `Nano Banana 3 no devolvió ninguna imagen (${motivo || 'sin motivo'})`, true);
    }
    return Buffer.from(ultima, 'base64');
}
