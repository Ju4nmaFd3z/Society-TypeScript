import { randomUUID } from 'node:crypto';
import { prisma } from '../db/prisma.js';
import { ErrorApi } from '../utils/error-api.js';
import { esDuplicado, idDeMiLocal } from './restaurantes.services.js';
import { borrarArchivo, crearUrlSubida, crearUrlsLectura, existeArchivo, type Bucket } from './storage.services.js';
import type { ListadoRecursos, RecursoNuevo, Subida } from '../validaciones/recursos.validaciones.js';

// Lo que devuelve POST /recursos/subida (SubidaRespuesta en el contrato)
export interface Subir {
    urlSubida: string;
    storagePath: string;
    caducaEn: string;
}

// Una foto del local tal como la ve el cliente (Recurso en el contrato)
export interface Recurso {
    id: string;
    url: string;
    mime: string;
    ancho: number;
    alto: number;
    bytes: number;
    naturaleza: string;
    procedencia?: string;
    creadoEn: string;
}

// Lo que se lee de la tabla para construir un Recurso
const campos = {
    id: true,
    ruta: true,
    mime: true,
    ancho: true,
    alto: true,
    bytes: true,
    naturaleza: true,
    procedencia: true,
    creado_en: true,
} as const;

type FilaRecurso = {
    id: string;
    ruta: string;
    mime: string;
    ancho: number;
    alto: number;
    bytes: number;
    naturaleza: string;
    procedencia: string | null;
    creado_en: Date;
};

// Fila de la tabla + URL firmada → Recurso del contrato
function aRecurso(fila: FilaRecurso, url: string): Recurso {
    return {
        id: fila.id,
        url,
        mime: fila.mime,
        ancho: fila.ancho,
        alto: fila.alto,
        bytes: fila.bytes,
        naturaleza: fila.naturaleza,
        // Solo las fotos reales tienen procedencia
        ...(fila.procedencia ? { procedencia: fila.procedencia } : {}),
        creadoEn: fila.creado_en.toISOString(),
    };
}

async function conUrl(fila: FilaRecurso): Promise<Recurso> {
    const urls = await crearUrlsLectura('recursos', [fila.ruta]);
    return aRecurso(fila, urls.get(fila.ruta) ?? '');
}

// POST /recursos/subida. Cada usuario sube a su propia carpeta: {userId}/{uuid}.jpg
export async function pedirSubida(userId: string, datos: Subida): Promise<Subir> {
    const bucket: Bucket = datos.destino === 'RECURSO' ? 'recursos' : 'referencias';
    const extension = datos.mime === 'image/png' ? 'png' : 'jpg';
    const storagePath = `${userId}/${randomUUID()}.${extension}`;

    const { urlSubida, caducaEn } = await crearUrlSubida(bucket, storagePath);
    return { urlSubida, storagePath, caducaEn };
}

// POST /recursos. Devuelve la foto y si es nueva (201) o ya existía (200)
export async function crearRecurso(
    userId: string,
    datos: RecursoNuevo,
): Promise<{ recurso: Recurso; nuevo: boolean }> {
    const restauranteId = await idDeMiLocal(userId);

    // Solo se registran archivos de la carpeta del usuario, y que estén subidos
    if (!datos.storagePath.startsWith(`${userId}/`)) {
        throw new ErrorApi(400, 'VALIDACION', 'Esa foto no es tuya');
    }
    if (!(await existeArchivo('recursos', datos.storagePath))) {
        throw new ErrorApi(400, 'VALIDACION', 'La foto todavía no está subida');
    }

    // La misma foto otra vez: se devuelve la que había y se borra la copia
    const repetida = await buscarPorHuella(restauranteId, datos.sha256);
    if (repetida) {
        if (repetida.ruta !== datos.storagePath) {
            await borrarArchivo('recursos', datos.storagePath);
        }
        return { recurso: await conUrl(repetida), nuevo: false };
    }

    try {
        const fila = await prisma.recurso.create({
            data: {
                restaurante_id: restauranteId,
                ruta: datos.storagePath,
                mime: datos.mime,
                ancho: datos.ancho,
                alto: datos.alto,
                bytes: datos.bytes,
                sha256: datos.sha256,
                procedencia: datos.procedencia,
            },
            select: campos,
        });
        return { recurso: await conUrl(fila), nuevo: true };
    } catch (e) {
        // Dos peticiones a la vez con la misma foto: la base de datos rechaza la segunda
        if (esDuplicado(e)) {
            const ganadora = await buscarPorHuella(restauranteId, datos.sha256);
            if (ganadora) {
                return { recurso: await conUrl(ganadora), nuevo: false };
            }
        }
        throw e;
    }
}

function buscarPorHuella(restauranteId: string, sha256: string) {
    return prisma.recurso.findUnique({
        where: { restaurante_id_sha256: { restaurante_id: restauranteId, sha256 } },
        select: campos,
    });
}

// GET /recursos: las fotos del local, de la más reciente a la más antigua.
// La paginación la hace Postgres con skip y take, no el cliente.
export async function listarRecursos(userId: string, filtros: ListadoRecursos) {
    const restauranteId = await idDeMiLocal(userId);
    const donde = {
        restaurante_id: restauranteId,
        ...(filtros.naturaleza ? { naturaleza: filtros.naturaleza } : {}),
    };

    // Las dos consultas a la vez: la página y el total
    const [filas, total] = await Promise.all([
        prisma.recurso.findMany({
            where: donde,
            orderBy: { creado_en: 'desc' },
            skip: (filtros.pagina - 1) * filtros.tamano,
            take: filtros.tamano,
            select: campos,
        }),
        prisma.recurso.count({ where: donde }),
    ]);

    const urls = await crearUrlsLectura('recursos', filas.map((f) => f.ruta));
    return {
        datos: filas.map((f) => aRecurso(f, urls.get(f.ruta) ?? '')),
        total,
        pagina: filtros.pagina,
        tamano: filtros.tamano,
    };
}
