import type { z } from 'zod';

// Cliente mínimo de Gemini: le hacemos una pregunta (con una imagen si hace falta)
// y comprobamos que la respuesta es un JSON con la forma que esperamos.
// Se llama directamente a la API REST, sin librerías extra.

const URL_BASE = 'https://generativelanguage.googleapis.com/v1beta/models';
const MODELO = process.env.GEMINI_MODEL ?? 'gemini-2.5-flash';
const MS_MAXIMOS = 30_000;

export interface Imagen {
    tipo: string; // por ejemplo image/png
    datos: Buffer;
}

// Sin clave no se puede usar Gemini: quien lo llame debe seguir sin él
export function geminiConfigurado(): boolean {
    return Boolean(process.env.GEMINI_API_KEY);
}

// Respuesta de Gemini que nos interesa: el texto del primer candidato
interface RespuestaGemini {
    candidates?: { content?: { parts?: { text?: string }[] } }[];
}

// Gemini puede proponer varias respuestas (candidates), cada una en trozos (parts).
// Con una pregunta sencilla basta con el primer trozo de la primera.
function textoDeLaRespuesta(cuerpo: RespuestaGemini): string | undefined {
    const primeraRespuesta = cuerpo.candidates?.[0];
    const primerTrozo = primeraRespuesta?.content?.parts?.[0];
    return primerTrozo?.text;
}

// Hace la pregunta y devuelve la respuesta ya validada con el esquema (zod).
// Si Gemini falla o contesta algo raro, lanza un error: el trabajo lo reintentará.
export async function preguntarAGemini<T>(pregunta: string, esquema: z.ZodType<T>, imagen?: Imagen): Promise<T> {
    const partes: object[] = [{ text: pregunta }];
    if (imagen) {
        partes.push({ inline_data: { mime_type: imagen.tipo, data: imagen.datos.toString('base64') } });
    }

    const respuesta = await fetch(`${URL_BASE}/${MODELO}:generateContent`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': process.env.GEMINI_API_KEY ?? '' },
        body: JSON.stringify({
            contents: [{ parts: partes }],
            generationConfig: { responseMimeType: 'application/json', temperature: 0.2 },
        }),
        signal: AbortSignal.timeout(MS_MAXIMOS),
    });
    if (!respuesta.ok) {
        throw new Error(`Gemini respondió ${respuesta.status}`);
    }

    const cuerpo = (await respuesta.json()) as RespuestaGemini;
    const texto = textoDeLaRespuesta(cuerpo);
    if (!texto) {
        throw new Error('Gemini no devolvió ninguna respuesta');
    }
    return esquema.parse(JSON.parse(texto));
}
