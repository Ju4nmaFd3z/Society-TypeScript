import { prisma } from '../db/prisma.js';
import { ErrorApi } from '../utils/error-api.js';
import { PASOS_ANALISIS } from '../trabajos/analisis.js';

// Un análisis en estos estados todavía no ha terminado
export const ESTADOS_EN_CURSO = ['EN_COLA', 'EN_CURSO'];

// POST /restaurantes/{id}/analisis: crea el análisis con sus 5 pasos y lo
// encola para el worker. Devuelve el id del análisis.
export async function lanzarAnalisis(userId: string, restauranteId: string): Promise<string> {
    // Solo el dueño puede analizar su local. Si no es suyo, 404 como si no
    // existiera: así no se revela que ese id es de otra cuenta.
    const local = await prisma.restaurante.findFirst({
        where: { id: restauranteId, owner_id: userId },
        select: { id: true },
    });
    if (!local) {
        throw new ErrorApi(404, 'NO_ENCONTRADO', 'No existe ese local');
    }

    // Todo en una transacción: o se crea todo o nada. Además, el aviso al
    // worker (pg_net) solo sale cuando la transacción termina bien.
    return prisma.$transaction(async (tx) => {
        // Lo primero, actualizar el local: bloquea su fila hasta el final, y si
        // llegan dos peticiones a la vez, la segunda espera aquí a la primera
        await tx.restaurante.update({
            where: { id: local.id },
            data: { alta_estado: 'ANALIZANDO' },
        });

        // Si ya hay uno sin terminar, se devuelve ese en vez de crear otro
        const enCurso = await tx.analisis.findFirst({
            where: { restaurante_id: local.id, estado: { in: ESTADOS_EN_CURSO } },
            select: { id: true, trabajo_id: true },
        });
        if (enCurso) {
            const suTrabajo = enCurso.trabajo_id
                ? await tx.trabajo.findUnique({ where: { id: enCurso.trabajo_id }, select: { estado: true } })
                : null;

            // Su trabajo sigue en la cola: es el mismo análisis
            if (suTrabajo && (suTrabajo.estado === 'PENDIENTE' || suTrabajo.estado === 'EN_CURSO')) {
                return enCurso.id;
            }

            // El worker ya lo dio por perdido (ERROR) sin cerrar el análisis:
            // se cierra con ERROR y se crea uno nuevo, como en «Reintentar»
            await tx.analisis.update({
                where: { id: enCurso.id },
                data: { estado: 'ERROR', terminado_en: new Date() },
            });
        }

        const nuevo = await tx.analisis.create({
            data: {
                restaurante_id: local.id,
                pasos: {
                    create: PASOS_ANALISIS.map((fuente, i) => ({ orden: i + 1, fuente })),
                },
            },
        });

        // El trabajo para el worker. idempotency_key impide encolar dos veces el mismo análisis.
        const t = await tx.trabajo.create({
            data: {
                tipo: 'ANALISIS',
                datos: { analisisId: nuevo.id },
                idempotency_key: `analisis:${nuevo.id}`,
            },
        });

        await tx.analisis.update({
            where: { id: nuevo.id },
            data: { trabajo_id: t.id },
        });

        return nuevo.id;
    });
}
