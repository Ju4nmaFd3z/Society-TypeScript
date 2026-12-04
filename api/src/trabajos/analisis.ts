import { prisma } from '../db/prisma.js';
import type { trabajo } from '../generated/prisma/client.js';
import type { ResultadoFase } from './manejadores.js';
import { ejecutarFichaIa } from './paso-ficha-ia.js';

// Los 5 pasos del análisis, en el orden del contrato (PasoAnalisis.fuente).
// El trabajo hace una fase por paso: la fase 0 es el paso 1, y así.
export const PASOS_ANALISIS = ['GOOGLE_MAPS', 'WEB', 'INSTAGRAM', 'COLORES', 'FICHA_IA'];

// Cómo queda un paso al terminar
interface ResultadoPaso {
    estado: 'HECHO' | 'OMITIDO' | 'ERROR';
    detalle?: string;
}

// Con 3 fallos previos (ESPERAS_REINTENTO en trabajos.services.ts) el worker ya no reintenta
const ULTIMO_INTENTO = 3;

// Lo que hace cada paso. De momento solo está programado el de la ficha con IA
async function ejecutarPaso(t: trabajo, fuente: string, analisisId: string, restauranteId: string): Promise<ResultadoPaso> {
    if (fuente !== 'FICHA_IA') {
        return { estado: 'OMITIDO', detalle: 'Pendiente de programar' };
    }

    try {
        return { estado: 'HECHO', detalle: await ejecutarFichaIa(t, analisisId, restauranteId) };
    } catch (e) {
        // En el último intento se cierra con ERROR para que el análisis acabe PARCIAL y no EN_CURSO
        if (t.intentos < ULTIMO_INTENTO) {
            throw e;
        }
        console.error(`Análisis ${analisisId}, paso FICHA_IA: ${e instanceof Error ? e.message : String(e)}`);
        return { estado: 'ERROR', detalle: 'No se pudo crear la ficha con IA' };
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

    const resultado = await ejecutarPaso(t, fuente, analisisId, actual.restaurante_id);

    await prisma.paso_analisis.update({
        where: paso,
        data: { estado: resultado.estado, detalle: resultado.detalle ?? null, terminado_en: new Date() },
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
