import { prisma } from '../db/prisma.js';
import type { trabajo } from '../generated/prisma/client.js';
import type { ResultadoFase } from './manejadores.js';
import { pasoColores } from './pasos/colores.js';
import { pasoFichaIa } from './pasos/ficha-ia.js';
import { pasoGoogleMaps } from './pasos/google-maps.js';
import { pasoInstagram } from './pasos/instagram.js';
import type { ResultadoPaso } from './pasos/tipos.js';
import { pasoWeb } from './pasos/web.js';

// Los 5 pasos del análisis, en el orden del contrato (PasoAnalisis.fuente).
// El trabajo hace una fase por paso: la fase 0 es el paso 1, y así.
export const PASOS_ANALISIS = ['GOOGLE_MAPS', 'WEB', 'INSTAGRAM', 'COLORES', 'FICHA_IA'];

// Los pasos 1 a 4 no son críticos: si uno falla tras todos los reintentos, el
// análisis sigue y acaba PARCIAL. El 5 (ficha con IA) sí: si falla, falla el trabajo.
const PASOS_NO_CRITICOS = ['GOOGLE_MAPS', 'WEB', 'INSTAGRAM', 'COLORES'];

// Reintentos de una fase antes de darla por perdida (los mismos que usa el worker)
const MAX_REINTENTOS = 3;

// Lo que hace cada paso.
async function ejecutarPaso(fuente: string, analisisId: string, restauranteId: string): Promise<ResultadoPaso> {
    switch (fuente) {
        case 'GOOGLE_MAPS':
            return pasoGoogleMaps(restauranteId);
        case 'WEB':
            return pasoWeb(restauranteId);
        case 'INSTAGRAM':
            return pasoInstagram(restauranteId);
        case 'COLORES':
            return pasoColores(analisisId, restauranteId);
        case 'FICHA_IA':
            return pasoFichaIa(analisisId, restauranteId);
        default:
            return { estado: 'OMITIDO', detalle: 'Pendiente de programar' };
    }
}

// Trabajo ANALISIS: datos = {analisisId}. Cada fase ejecuta un paso.
export async function analisis(t: trabajo): Promise<ResultadoFase> {
    const { analisisId } = t.datos as { analisisId: string };

    const actual = await prisma.analisis.findUnique({
        where: { id: analisisId },
        select: { estado: true, restaurante_id: true },
    });

    // Si lo han borrado o cancelado (SOCIETY-70), no queda nada que hacer
    if (!actual || actual.estado === 'CANCELADO') {
        return { terminado: true };
    }

    const orden = t.fase + 1;
    const fuente = PASOS_ANALISIS[t.fase];
    const paso = { analisis_id_orden: { analisis_id: analisisId, orden } };

    // Al empezar el primer paso, el análisis pasa a EN_CURSO.
    // Solo si sigue EN_COLA: si lo acaban de cancelar, no se pisa el CANCELADO.
    if (t.fase === 0) {
        await prisma.analisis.updateMany({
            where: { id: analisisId, estado: 'EN_COLA' },
            data: { estado: 'EN_CURSO', iniciado_en: new Date() },
        });
    }

    await prisma.paso_analisis.update({
        where: paso,
        data: { estado: 'EN_CURSO', iniciado_en: new Date() },
    });

    let resultado: ResultadoPaso;
    try {
        resultado = await ejecutarPaso(fuente, analisisId, actual.restaurante_id);
    } catch (error) {
        // Mientras queden reintentos, el error sube y el worker repite la fase
        if (!PASOS_NO_CRITICOS.includes(fuente) || t.intentos < MAX_REINTENTOS) {
            throw error;
        }
        console.error(`Análisis ${analisisId}, paso ${fuente} sin reintentos:`, error);
        resultado = { estado: 'ERROR', detalle: 'No se pudo completar este paso' };
    }

    await prisma.paso_analisis.update({
        where: paso,
        data: {
            estado: resultado.estado,
            detalle: resultado.detalle ?? null,
            datos: resultado.datos,
            terminado_en: new Date(),
        },
    });

    // Quedan pasos: el worker ejecutará el siguiente en otra fase
    if (orden < PASOS_ANALISIS.length) {
        return { terminado: false };
    }

    // Último paso: se cierra el análisis y el alta pasa a revisar la ficha (S04).
    // COMPLETADO si todos los pasos se hicieron; PARCIAL si alguno se omitió.
    const hechos = await prisma.paso_analisis.count({
        where: { analisis_id: analisisId, estado: 'HECHO' },
    });

    await prisma.$transaction(async (tx) => {
        // Solo si sigue EN_CURSO: si el usuario lo canceló durante este último
        // paso (SOCIETY-70), se respeta el CANCELADO y el alta no avanza
        const cerrado = await tx.analisis.updateMany({
            where: { id: analisisId, estado: 'EN_CURSO' },
            data: {
                estado: hechos === PASOS_ANALISIS.length ? 'COMPLETADO' : 'PARCIAL',
                terminado_en: new Date(),
            },
        });
        if (cerrado.count === 0) {
            return;
        }

        await tx.restaurante.update({
            where: { id: actual.restaurante_id },
            data: { alta_estado: 'PENDIENTE_CONFIRMAR' },
        });
    });

    return { terminado: true };
}
