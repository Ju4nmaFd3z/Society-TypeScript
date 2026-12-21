import { prisma } from '../db/prisma.js';
import type { Prisma } from '../generated/prisma/client.js';
import { numeroDeDiapositivas } from '../utils/diapositivas.js';
import { ErrorApi } from '../utils/error-api.js';
import type { ListadoPiezas, PiezaNueva } from '../validaciones/piezas.validaciones.js';
import { idDeMiLocal } from './restaurantes.services.js';
import { crearUrlsLectura } from './storage.services.js';

// D-32: imágenes generadas por local en las últimas 24 horas
const IMAGENES_AL_DIA = 40;
const UN_DIA_MS = 24 * 60 * 60 * 1000;

// D-17: cambios que admite cada diapositiva
const CAMBIOS_POR_DIAPOSITIVA = 3;

// Lo que tarda más o menos cada imagen, para el tiempo restante de S09 (D-19)
const SEGUNDOS_POR_IMAGEN = 25;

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
            select: { id: true, estado: true, formato: true, _count: { select: { recursos: true } } },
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

        // Una imagen por diapositiva
        const nuevas = numeroDeDiapositivas(pieza.formato, pieza._count.recursos);
        if (await imagenesDelDia(tx, restauranteId) + nuevas > IMAGENES_AL_DIA) {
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

// Imágenes del local en las últimas 24 horas: las diapositivas nuevas y los cambios.
// Los cambios no guardan su fecha, así que cuentan todos los de las piezas tocadas hoy
async function imagenesDelDia(tx: Prisma.TransactionClient, restauranteId: string): Promise<number> {
    const desde = new Date(Date.now() - UN_DIA_MS);
    const nuevas = await tx.diapositiva.count({
        where: { pieza: { restaurante_id: restauranteId }, creado_en: { gte: desde } },
    });
    const cambios = await tx.diapositiva.aggregate({
        where: { pieza: { restaurante_id: restauranteId, actualizado_en: { gte: desde } } },
        _sum: { regeneraciones_usadas: true },
    });
    return nuevas + (cambios._sum.regeneraciones_usadas ?? 0);
}

type FilaDiapositiva = {
    orden: number;
    estado: string;
    funcion: string | null;
    texto: string | null;
    imagen_ruta: string | null;
    regeneraciones_usadas: number;
    error: string | null;
};

// La diapositiva como la pide el contrato. La imagen solo cuando está GENERADA
function aDiapositiva(d: FilaDiapositiva, urls: Map<string, string>) {
    return {
        posicion: d.orden,
        estado: d.estado,
        funcion: d.funcion ?? undefined,
        texto: d.texto ?? undefined,
        imagenUrl: d.estado === 'GENERADA' && d.imagen_ruta ? urls.get(d.imagen_ruta) : undefined,
        regeneracionesUsadas: d.regeneraciones_usadas,
        error: d.estado === 'ERROR' ? d.error ?? 'INTERNO' : undefined,
    };
}

// GET /piezas/{id}
export async function obtenerPieza(userId: string, piezaId: string) {
    const restauranteId = await idDeMiLocal(userId);

    const pieza = await prisma.pieza.findFirst({
        where: { id: piezaId, restaurante_id: restauranteId },
        include: { diapositivas: { orderBy: { orden: 'asc' } } },
    });
    if (!pieza) {
        throw new ErrorApi(404, 'NO_ENCONTRADO', 'No existe esa pieza');
    }

    // Una sola llamada a Storage para todas las imágenes
    const rutas = pieza.diapositivas
        .filter((d) => d.estado === 'GENERADA' && d.imagen_ruta)
        .map((d) => d.imagen_ruta!);
    const urls = await crearUrlsLectura('generadas', rutas);
    const faltan = pieza.diapositivas.filter((d) => d.estado !== 'GENERADA').length;

    return {
        id: pieza.id,
        restauranteId: pieza.restaurante_id,
        campanaId: pieza.campana_id ?? undefined,
        formato: pieza.formato,
        idea: pieza.idea,
        tipo: pieza.tipo,
        condiciones: pieza.condiciones ?? undefined,
        referenciaId: pieza.referencia_id,
        estado: pieza.estado,
        tiempoRestanteSeg: pieza.estado === 'GENERANDO' ? faltan * SEGUNDOS_POR_IMAGEN : undefined,
        diapositivas: pieza.diapositivas.map((d) => aDiapositiva(d, urls)),
        pie: pieza.pie ?? undefined,
        hashtags: pieza.hashtags,
        textoAlt: pieza.texto_alt ?? undefined,
        etiquetaIa: true,
        creadaEn: pieza.creado_en.toISOString(),
    };
}

// POST /piezas/{id}/diapositivas/{n}/regenerar
export async function regenerarDiapositiva(userId: string, piezaId: string, posicion: number, comentario: string) {
    const restauranteId = await idDeMiLocal(userId);

    const diapositiva = await prisma.$transaction(async (tx) => {
        // Como al generar: bloquea el local para que dos cambios a la vez no pasen del límite
        await tx.$executeRaw`SELECT id FROM restaurante WHERE id = ${restauranteId}::uuid FOR UPDATE`;

        const pieza = await tx.pieza.findFirst({
            where: { id: piezaId, restaurante_id: restauranteId },
            select: {
                id: true,
                estado: true,
                diapositivas: { where: { orden: posicion }, select: { id: true, regeneraciones_usadas: true } },
            },
        });
        const actual = pieza?.diapositivas[0];
        if (!pieza || !actual) {
            throw new ErrorApi(404, 'NO_ENCONTRADO', 'No existe esa diapositiva');
        }
        if (pieza.estado !== 'LISTA') {
            throw new ErrorApi(409, 'CONFLICTO', 'Espera a que termine la pieza para pedir cambios');
        }
        if (actual.regeneraciones_usadas >= CAMBIOS_POR_DIAPOSITIVA) {
            throw new ErrorApi(429, 'LIMITE_ALCANZADO', 'Esta diapositiva ya lleva 3 cambios');
        }
        if (await imagenesDelDia(tx, restauranteId) + 1 > IMAGENES_AL_DIA) {
            throw new ErrorApi(429, 'LIMITE_ALCANZADO', 'Has llegado al límite de 40 imágenes al día', true);
        }

        // La clave lleva el número de cambio: el mismo cambio no se encola dos veces
        const cambio = actual.regeneraciones_usadas + 1;
        await tx.trabajo.create({
            data: {
                tipo: 'IMAGEN_DIAPOSITIVA',
                datos: { diapositivaId: actual.id, comentario },
                idempotency_key: `imagen_diapositiva:${actual.id}:${cambio}`,
            },
        });

        // El trabajo solo corre con la pieza en GENERANDO; al acabar vuelve a LISTA
        await tx.pieza.update({ where: { id: pieza.id }, data: { estado: 'GENERANDO' } });
        return tx.diapositiva.update({
            where: { id: actual.id },
            data: { estado: 'GENERANDO', regeneraciones_usadas: cambio, error: null },
        });
    });

    return aDiapositiva(diapositiva, new Map());
}
