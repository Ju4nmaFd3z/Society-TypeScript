import { prisma } from '../db/prisma.js';
import type { trabajo } from '../generated/prisma/client.js';
import type { LlamadaGemini } from '../services/gemini.services.js';
import { generarImagen, imagenConfigurada } from '../services/imagen.services.js';
import { descargarArchivo, subirArchivo } from '../services/storage.services.js';
import { ErrorApi } from '../utils/error-api.js';
import { componerDiapositiva, type Formato } from '../utils/plantilla.js';
import type { ResultadoFase } from './manejadores.js';

// Reintentos de la fase antes de darla por perdida (los mismos que usa el worker)
const MAX_REINTENTOS = 3;

// Si ya no queda ninguna diapositiva sin generar, la pieza pasa a LISTA.
// En una sola sentencia: dos trabajos que acaben a la vez no se pisan
async function cerrarPiezaSiEstaLista(piezaId: string) {
    await prisma.$executeRaw`
        UPDATE "pieza" SET "estado" = 'LISTA', "actualizado_en" = now()
        WHERE "id" = ${piezaId}::uuid AND "estado" = 'GENERANDO'
          AND NOT EXISTS (
              SELECT 1 FROM "diapositiva"
              WHERE "pieza_id" = ${piezaId}::uuid AND "estado" <> 'GENERADA'
          )`;
}

// Trabajo IMAGEN_DIAPOSITIVA: datos = {diapositivaId, comentario?}. Una sola fase:
// diapositiva diseñada por Nano Banana 3 o, si falla, la plantilla con la foto real (D-35).
export async function imagenDiapositiva(t: trabajo): Promise<ResultadoFase> {
    // comentario solo viene cuando el dueño pide un cambio desde S09
    const { diapositivaId, comentario } = t.datos as { diapositivaId: string; comentario?: string };

    const diapositiva = await prisma.diapositiva.findUnique({
        where: { id: diapositivaId },
        select: {
            orden: true,
            estado: true,
            texto: true,
            prompt_imagen: true,
            pieza: {
                select: {
                    id: true,
                    estado: true,
                    formato: true,
                    restaurante_id: true,
                    referencia: { select: { ruta: true } },
                    recursos: { select: { orden: true, recurso: { select: { ruta: true, mime: true } } } },
                },
            },
        },
    });

    // Si la han borrado o la pieza ya no se está generando, no queda nada que hacer
    if (!diapositiva || diapositiva.pieza.estado !== 'GENERANDO') {
        return { terminado: true };
    }
    const pieza = diapositiva.pieza;

    // Ya se hizo en una ejecución anterior: solo falta mirar si la pieza está lista
    if (diapositiva.estado === 'GENERADA') {
        await cerrarPiezaSiEstaLista(pieza.id);
        return { terminado: true };
    }

    await prisma.diapositiva.update({ where: { id: diapositivaId }, data: { estado: 'GENERANDO' } });

    const ultimoIntento = t.intentos >= MAX_REINTENTOS;
    const texto = diapositiva.texto ?? '';

    // Al prompt del plan se le añade el texto que va escrito y, si es un cambio pedido desde S09, el comentario
    let prompt = diapositiva.prompt_imagen;
    if (prompt) {
        prompt += texto ? `\nPost text: "${texto}"` : '\nNo post text.';
        if (comentario) {
            prompt += `\nChange requested by the owner: ${comentario}`;
        }
    }
    const llamadas: LlamadaGemini[] = [];
    let origen: 'IA' | 'PLANTILLA' = 'PLANTILLA';

    try {
        // La foto real que va en esta diapositiva: la del mismo orden
        const foto = pieza.recursos.find((r) => r.orden === diapositiva.orden)?.recurso;
        if (!foto) {
            throw new Error(`La pieza no tiene foto para la diapositiva ${diapositiva.orden}`);
        }
        const original = await descargarArchivo('recursos', foto.ruta);

        // Primero con la IA. Si falla, se reintenta la fase y, en el último intento
        // o si la imagen no cumple las normas, se usa la foto real (plantilla)
        let base = original;
        if (imagenConfigurada() && prompt) {
            try {
                // La referencia estética que eligió el dueño en S07
                const rutaReferencia = pieza.referencia.ruta;
                const referencia = {
                    datos: await descargarArchivo('referencias', rutaReferencia),
                    tipo: rutaReferencia.endsWith('.png') ? 'image/png' : 'image/jpeg',
                };
                base = await generarImagen(prompt, original, foto.mime, llamadas, referencia, pieza.formato as Formato);
                origen = 'IA';
            } catch (e) {
                const esModeracion = e instanceof ErrorApi && e.code === 'MODERACION';
                if (!esModeracion && !ultimoIntento) {
                    throw e;
                }
                console.warn(`Diapositiva ${diapositivaId}: se usa la plantilla (${e instanceof Error ? e.message : e})`);
            }
        }

        // La IA ya escribe el texto en la imagen: la franja solo va en la plantilla
        const jpeg = await componerDiapositiva(base, origen === 'IA' ? '' : texto, pieza.formato as Formato);
        const ruta = `${pieza.restaurante_id}/${pieza.id}/${diapositiva.orden}.jpg`;
        await subirArchivo('generadas', ruta, jpeg, 'image/jpeg');

        await prisma.diapositiva.update({
            where: { id: diapositivaId },
            data: { estado: 'GENERADA', imagen_ruta: ruta, origen_imagen: origen, error: null },
        });
        await cerrarPiezaSiEstaLista(pieza.id);
    } catch (e) {
        // Si ni siquiera la plantilla sale en el último intento, la diapositiva y la pieza quedan en ERROR
        if (ultimoIntento) {
            await prisma.diapositiva.update({ where: { id: diapositivaId }, data: { estado: 'ERROR', error: 'INTERNO' } });
            await prisma.pieza.updateMany({ where: { id: pieza.id, estado: 'GENERANDO' }, data: { estado: 'ERROR' } });
        }
        throw e;
    } finally {
        // Cada llamada a Nano Banana 3 queda registrada, también las que fallan
        await prisma.trabajo_generacion.createMany({
            data: llamadas.map((l) => ({
                trabajo_id: t.id,
                restaurante_id: pieza.restaurante_id,
                proveedor: 'GEMINI',
                modelo: l.modelo,
                proposito: 'IMAGEN_DIAPOSITIVA',
                prompt: prompt ?? '',
                valida: l.valida,
                error: l.error,
                duracion_ms: l.duracionMs,
            })),
        });
    }

    return { terminado: true, datos: { diapositivaId, origen } };
}
