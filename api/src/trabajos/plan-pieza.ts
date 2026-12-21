import { z } from 'zod';
import { prisma } from '../db/prisma.js';
import type { trabajo } from '../generated/prisma/client.js';
import { generarJson, type LlamadaGemini } from '../services/gemini.services.js';
import { esquemaPlanPieza, type PlanPieza } from '../validaciones/plan-pieza.validaciones.js';
import type { ResultadoFase } from './manejadores.js';

// Reintentos de la fase antes de darla por perdida (los mismos que usa el worker)
const MAX_REINTENTOS = 3;

// No es una constante porque el esquema cambia según el número de diapositivas
function instrucciones(esquema: ReturnType<typeof esquemaPlanPieza>, formato: string): string {
    const usoDelPie = formato === 'HISTORIA'
        ? 'Es una historia: el pie y los hashtags no se publican, pero devuélvelos igualmente.'
        : 'Es un carrusel: el pie y los hashtags se publican con él.';

    return `Eres el creativo de Society, una app que crea contenido para las redes sociales de bares y restaurantes.
Con los datos del local y la idea del dueño, escribe el plan de una publicación de Instagram.

Reglas:
- Las diapositivas van en orden y la primera es la portada. Cada una usa una foto real del local: la 1 la foto 1, la 2 la foto 2... Si hay menos fotos que diapositivas, se vuelve a empezar por la foto 1.
- Si una foto sale en varias diapositivas, cambia el ángulo y el encuadre en cada una para que no parezca la misma imagen.
- funcion: el papel de la diapositiva, en una o dos palabras (Portada, Plato, Ambiente, Llamada a la acción...).
- texto: lo que va escrito sobre la imagen. Corto, que se lea de un vistazo.
- promptImagen: en inglés, cómo convertir esa foto real en un post con la estética de la referencia: ángulo de cámara, encuadre, luz y dónde y cómo va el texto. El plato, el local y las personas no cambian.
- pie: el texto de la publicación, con el tono de la ficha del local.
- hashtags: de 0 a 5, con # delante y sin espacios.
- textoAlt: describe lo que se ve, para quien no puede ver la imagen.
- Precios, fechas y límites, solo los de condiciones. No inventes platos, premios ni cifras.
- Escribe en español de España, con un tono cercano y sin exagerar.
- ${usoDelPie}

Devuelve solo este JSON: ${JSON.stringify(z.toJSONSchema(esquema))}`;
}

// Trabajo PLAN_PIEZA: datos = {piezaId}. Una sola fase: pide el plan a Gemini,
// guarda los textos y encola un IMAGEN_DIAPOSITIVA por diapositiva.
export async function planPieza(t: trabajo): Promise<ResultadoFase> {
    const { piezaId } = t.datos as { piezaId: string };

    const pieza = await prisma.pieza.findUnique({
        where: { id: piezaId },
        select: {
            restaurante_id: true,
            estado: true,
            formato: true,
            tipo: true,
            idea: true,
            condiciones: true,
            referencia: { select: { titulo: true, etiquetas: true } },
            restaurante: {
                select: {
                    nombre: true,
                    tipo: true,
                    municipio: true,
                    ficha: { select: { descripcion_corta: true, tonos: true, frase_ejemplo: true, colores: true } },
                },
            },
            diapositivas: { orderBy: { orden: 'asc' }, select: { id: true, orden: true, regeneraciones_usadas: true } },
            _count: { select: { recursos: true } },
        },
    });

    // Si la han borrado o ya no está generándose, no queda nada que hacer
    if (!pieza || pieza.estado !== 'GENERANDO') {
        return { terminado: true };
    }

    const local = pieza.restaurante;
    const entrada = {
        local: {
            nombre: local.nombre,
            tipo: local.tipo,
            municipio: local.municipio,
            descripcion: local.ficha?.descripcion_corta,
            tonos: local.ficha?.tonos,
            fraseEjemplo: local.ficha?.frase_ejemplo,
            colores: local.ficha?.colores,
        },
        pieza: {
            formato: pieza.formato,
            tipo: pieza.tipo,
            idea: pieza.idea,
            condiciones: pieza.condiciones,
            fotos: pieza._count.recursos,
            diapositivas: pieza.diapositivas.length,
        },
        referencia: pieza.referencia,
    };

    const esquema = esquemaPlanPieza(pieza.diapositivas.length);
    const texto = instrucciones(esquema, pieza.formato);
    const llamadas: LlamadaGemini[] = [];
    let plan: PlanPieza;
    try {
        plan = await generarJson(texto, JSON.stringify(entrada), esquema, llamadas);
    } catch (error) {
        // Último intento: la pieza pasa a ERROR para que la app no espere para siempre
        if (t.intentos >= MAX_REINTENTOS) {
            await prisma.pieza.updateMany({
                where: { id: piezaId, estado: 'GENERANDO' },
                data: { estado: 'ERROR' },
            });
        }
        // El error sube y el worker reintenta a los 10, 30 y 90 s (también si Gemini devuelve 429)
        throw error;
    } finally {
        // Se registra cada llamada, también las que fallan
        await prisma.trabajo_generacion.createMany({
            data: llamadas.map((l) => ({
                trabajo_id: t.id,
                restaurante_id: pieza.restaurante_id,
                proveedor: 'GEMINI',
                modelo: l.modelo,
                proposito: 'PLAN_PIEZA',
                prompt: `${texto}\n\nEntrada: ${JSON.stringify(entrada)}`,
                valida: l.valida,
                error: l.error,
                tokens_entrada: l.tokensEntrada,
                tokens_salida: l.tokensSalida,
                duracion_ms: l.duracionMs,
            })),
        });
    }

    const esHistoria = pieza.formato === 'HISTORIA';

    // Todo junto: o se guarda el plan entero con sus trabajos de imagen, o nada
    await prisma.$transaction(async (tx) => {
        for (const [i, diapositiva] of pieza.diapositivas.entries()) {
            await tx.diapositiva.update({
                where: { id: diapositiva.id },
                data: {
                    funcion: plan.diapositivas[i].funcion,
                    texto: plan.diapositivas[i].texto,
                    prompt_imagen: plan.diapositivas[i].promptImagen,
                },
            });
        }

        // En las historias no se publican el pie ni los hashtags
        await tx.pieza.update({
            where: { id: piezaId },
            data: {
                pie: esHistoria ? null : plan.pie,
                hashtags: esHistoria ? [] : plan.hashtags,
                texto_alt: plan.textoAlt,
            },
        });

        // Un trabajo por imagen. La clave lleva los cambios usados para que
        // cada regeneración (D-17) pueda encolar el suyo. skipDuplicates evita
        // repetirlos si esta fase se ejecuta dos veces
        await tx.trabajo.createMany({
            data: pieza.diapositivas.map((d) => ({
                tipo: 'IMAGEN_DIAPOSITIVA',
                datos: { diapositivaId: d.id },
                idempotency_key: `imagen_diapositiva:${d.id}:${d.regeneraciones_usadas}`,
            })),
            skipDuplicates: true,
        });
    });

    return { terminado: true, datos: { piezaId, diapositivas: pieza.diapositivas.length } };
}
