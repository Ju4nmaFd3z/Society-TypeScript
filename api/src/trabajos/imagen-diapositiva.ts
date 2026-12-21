import { prisma } from '../db/prisma.js';
import type { trabajo } from '../generated/prisma/client.js';
import type { LlamadaGemini } from '../services/gemini.services.js';
import { generarImagen, imagenConfigurada } from '../services/imagen.services.js';
import { descargarArchivo, subirArchivo } from '../services/storage.services.js';
import { ErrorApi } from '../utils/error-api.js';
import { fotoDeLaDiapositiva } from '../utils/diapositivas.js';
import { recortarDiapositiva, type Formato } from '../utils/recorte.js';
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
// Nano Banana 3 diseña la diapositiva. Si no sale, la diapositiva y la pieza quedan en ERROR.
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

    // Al prompt del plan se le añade el texto que va escrito y, si es un cambio pedido desde S09, el comentario
    let prompt = diapositiva.prompt_imagen ?? '';
    prompt += diapositiva.texto ? `\nPost text: "${diapositiva.texto}"` : '\nNo post text.';
    if (comentario) {
        prompt += `\nChange requested by the owner: ${comentario}`;
    }
    const llamadas: LlamadaGemini[] = [];

    try {
        if (!imagenConfigurada()) {
            throw new Error('Falta GEMINI_API_KEY: sin ella no se pueden diseñar las diapositivas');
        }

        // La foto real que va en esta diapositiva. Si hay menos fotos que diapositivas, se repiten en orden
        const orden = fotoDeLaDiapositiva(diapositiva.orden, pieza.recursos.length);
        const foto = pieza.recursos.find((r) => r.orden === orden)?.recurso;
        if (!foto) {
            throw new Error(`La pieza no tiene foto para la diapositiva ${diapositiva.orden}`);
        }
        const original = await descargarArchivo('recursos', foto.ruta);

        // La referencia estética que eligió el dueño en S07
        const rutaReferencia = pieza.referencia.ruta;
        const referencia = {
            datos: await descargarArchivo('referencias', rutaReferencia),
            tipo: rutaReferencia.endsWith('.png') ? 'image/png' : 'image/jpeg',
        };

        const formato = pieza.formato as Formato;
        const imagen = await generarImagen(prompt, original, foto.mime, llamadas, referencia, formato);
        const jpeg = await recortarDiapositiva(imagen, formato);
        const ruta = `${pieza.restaurante_id}/${pieza.id}/${diapositiva.orden}.jpg`;
        await subirArchivo('generadas', ruta, jpeg, 'image/jpeg');

        await prisma.diapositiva.update({
            where: { id: diapositivaId },
            data: { estado: 'GENERADA', imagen_ruta: ruta, origen_imagen: 'IA', error: null },
        });
        await cerrarPiezaSiEstaLista(pieza.id);
    } catch (e) {
        // Si Google dice que no cumple sus normas no sirve reintentar. Si es otro fallo,
        // el worker reintenta y solo en el último intento se da por perdida
        const esModeracion = e instanceof ErrorApi && e.code === 'MODERACION';
        if (esModeracion || t.intentos >= MAX_REINTENTOS) {
            await prisma.diapositiva.update({
                where: { id: diapositivaId },
                data: { estado: 'ERROR', error: esModeracion ? 'MODERACION' : 'INTERNO' },
            });
            await prisma.pieza.updateMany({ where: { id: pieza.id, estado: 'GENERANDO' }, data: { estado: 'ERROR' } });

            // Las que no han salido tampoco van a salir: sus trabajos ven la pieza en ERROR y paran
            await prisma.diapositiva.updateMany({
                where: { pieza_id: pieza.id, estado: { in: ['PENDIENTE', 'GENERANDO'] } },
                data: { estado: 'ERROR', error: 'INTERNO' },
            });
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
                prompt,
                valida: l.valida,
                error: l.error,
                duracion_ms: l.duracionMs,
            })),
        });
    }

    return { terminado: true, datos: { diapositivaId } };
}
