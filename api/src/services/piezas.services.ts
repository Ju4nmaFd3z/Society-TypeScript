import { prisma } from '../db/prisma.js';
import { ErrorApi } from '../utils/error-api.js';
import type { ListadoPiezas, PiezaNueva } from '../validaciones/piezas.validaciones.js';
import { idDeMiLocal } from './restaurantes.services.js';

// D-32: imágenes generadas por local en las últimas 24 horas
const IMAGENES_AL_DIA = 40;
const UN_DIA_MS = 24 * 60 * 60 * 1000;

export interface PiezaCreada {
    id: string;
    estado: string;
}

// GET /piezas: las más recientes del local que pertenece a la sesión.
export async function listarPiezas(userId: string, { pagina, tamano }: ListadoPiezas) {
    const restaurante_id = await idDeMiLocal(userId);
    const where = { restaurante_id };
    const total = await prisma.pieza.count({ where });
    const skip = (pagina - 1) * tamano;

    const filas = skip < total ? await prisma.pieza.findMany({
        where,
        orderBy: [{ creado_en: 'desc' }, { id: 'desc' }],
        skip,
        take: tamano,
        select: { id: true, formato: true, idea: true, estado: true, creado_en: true },
    }) : [];

    const datos = filas.map(({ creado_en, ...pieza }) => ({ ...pieza, creadaEn: creado_en.toISOString() }));
    return { datos, total, pagina, tamano };
}

// POST /piezas
export async function crearPieza(userId: string, datos: PiezaNueva): Promise<PiezaCreada> {
    const restauranteId = await idDeMiLocal(userId);

    const fotosDelLocal = await prisma.recurso.count({
        where: { id: { in: datos.recursoIds }, restaurante_id: restauranteId },
    });
    if (fotosDelLocal !== datos.recursoIds.length) {
        throw new ErrorApi(400, 'VALIDACION', 'Alguna de las fotos no existe');
    }

    // Del catálogo del equipo (sin local) o subida por este local
    const referencia = await prisma.referencia_estetica.findFirst({
        where: {
            id: datos.referenciaId,
            OR: [{ restaurante_id: null }, { restaurante_id: restauranteId }],
        },
        select: { id: true },
    });
    if (!referencia) {
        throw new ErrorApi(400, 'VALIDACION', 'Elige o sube una referencia');
    }

    return prisma.pieza.create({
        data: {
            restaurante_id: restauranteId,
            formato: datos.formato,
            tipo: datos.tipo,
            idea: datos.idea,
            condiciones: datos.condiciones,
            referencia_id: datos.referenciaId,
            derechos_aceptados_en: new Date(),
            recursos: {
                create: datos.recursoIds.map((recursoId, i) => ({ recurso_id: recursoId, orden: i + 1 })),
            },
        },
        select: { id: true, estado: true },
    });
}

// POST /piezas/{id}/generar
export async function generarPieza(userId: string, piezaId: string): Promise<PiezaCreada> {
    const restauranteId = await idDeMiLocal(userId);

    return prisma.$transaction(async (tx) => {
        // Bloquea el local hasta el final: dos peticiones a la vez no pueden
        // saltarse el límite ni encolar la misma pieza dos veces
        await tx.$executeRaw`SELECT id FROM restaurante WHERE id = ${restauranteId}::uuid FOR UPDATE`;

        const pieza = await tx.pieza.findFirst({
            where: { id: piezaId, restaurante_id: restauranteId },
            select: { id: true, estado: true, _count: { select: { recursos: true } } },
        });
        if (!pieza) {
            throw new ErrorApi(404, 'NO_ENCONTRADO', 'No existe esa pieza');
        }
        if (pieza.estado === 'GENERANDO') {
            return { id: pieza.id, estado: pieza.estado };
        }
        if (pieza.estado !== 'BORRADOR') {
            throw new ErrorApi(409, 'CONFLICTO', 'Esta pieza ya se generó');
        }

        // Una imagen por foto
        const nuevas = pieza._count.recursos;
        const usadas = await tx.diapositiva.count({
            where: {
                pieza: { restaurante_id: restauranteId },
                creado_en: { gte: new Date(Date.now() - UN_DIA_MS) },
            },
        });
        if (usadas + nuevas > IMAGENES_AL_DIA) {
            throw new ErrorApi(429, 'LIMITE_ALCANZADO', 'Has llegado al límite de 40 imágenes al día', true);
        }

        const trabajo = await tx.trabajo.create({
            data: {
                tipo: 'PLAN_PIEZA',
                datos: { piezaId: pieza.id },
                idempotency_key: `plan_pieza:${pieza.id}`,
            },
        });

        return tx.pieza.update({
            where: { id: pieza.id },
            data: {
                estado: 'GENERANDO',
                trabajo_id: trabajo.id,
                diapositivas: {
                    create: Array.from({ length: nuevas }, (_, i) => ({ orden: i + 1 })),
                },
            },
            select: { id: true, estado: true },
        });
    });
}
