import { ErrorApi } from '../utils/error-api.js';
import type { LlamadaGemini } from './gemini.services.js';

// Cliente de Nano Banana 3 (Google AI Studio, D-38): le damos la foto real del
// local y el prompt de la diapositiva y nos devuelve la foto mejorada.
// Usa la misma clave que el resto de llamadas a Gemini (GEMINI_API_KEY).

const URL_BASE = 'https://generativelanguage.googleapis.com/v1beta/models';

// Se puede cambiar sin tocar el código si Google renombra el modelo
const MODELO = process.env.GEMINI_IMAGEN_MODELO ?? 'gemini-nano-banana-3';

// Generar una imagen tarda más que un texto; sigue cabiendo en los 300 s de Vercel
const ESPERA_MAXIMA_MS = 120_000;

// Motivos de Google para no dar una imagen que significan «no cumple sus normas»
const MOTIVOS_MODERACION = ['SAFETY', 'IMAGE_SAFETY', 'PROHIBITED_CONTENT', 'BLOCKLIST', 'IMAGE_PROHIBITED_CONTENT'];

// Reglas que van siempre delante del prompt de la diapositiva
const REGLAS = `Improve this real photo of a restaurant for an Instagram post.
Keep the real food, place and people exactly as they are: do not add, remove or change dishes, objects or faces.
Only adjust light, colour, sharpness and framing. Do not write any text, logo or watermark on the image.`;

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
): Promise<Buffer> {
    const inicio = Date.now();
    try {
        const imagen = await pedirImagen(prompt, foto, tipoFoto);
        llamadas.push({ modelo: MODELO, valida: true, duracionMs: Date.now() - inicio });
        return imagen;
    } catch (e) {
        llamadas.push({ modelo: MODELO, valida: false, error: e instanceof Error ? e.message : String(e), duracionMs: Date.now() - inicio });
        throw e;
    }
}

async function pedirImagen(prompt: string, foto: Buffer, tipoFoto: string): Promise<Buffer> {
    let respuesta: Response;
    try {
        respuesta = await fetch(`${URL_BASE}/${MODELO}:generateContent`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'X-Goog-Api-Key': process.env.GEMINI_API_KEY ?? '',
            },
            body: JSON.stringify({
                contents: [{
                    parts: [
                        { text: `${REGLAS}\n\n${prompt}` },
                        { inline_data: { mime_type: tipoFoto, data: foto.toString('base64') } },
                    ],
                }],
                // Solo queremos la imagen. La medida final (4:5 o 9:16) la pone sharp al componerla
                generationConfig: { responseModalities: ['IMAGE'] },
            }),
            signal: AbortSignal.timeout(ESPERA_MAXIMA_MS),
        });
    } catch (e) {
        // Sin red o se agotó la espera
        const mensaje = e instanceof Error ? e.message : String(e);
        throw new ErrorApi(503, 'PROVEEDOR_NO_DISPONIBLE', `No se pudo llamar a Nano Banana 3: ${mensaje}`, true);
    }

    if (!respuesta.ok) {
        console.error('Nano Banana 3 respondió', respuesta.status, await respuesta.text());
        if (respuesta.status === 429) {
            throw new ErrorApi(429, 'LIMITE_ALCANZADO', 'Nano Banana 3 ha alcanzado su límite de uso', true);
        }
        throw new ErrorApi(503, 'PROVEEDOR_NO_DISPONIBLE', `Nano Banana 3 respondió ${respuesta.status}`, respuesta.status >= 500);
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
