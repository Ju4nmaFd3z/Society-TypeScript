import { prisma } from '../db/prisma.js';
import { ErrorApi } from '../utils/error-api.js';
import { esDuplicado, idDeMiLocal } from './restaurantes.services.js';
import { crearUrlsLectura, existeArchivo } from './storage.services.js';
import type { ReferenciaNueva } from '../validaciones/recursos.validaciones.js';

// Una referencia estética tal como la ve el cliente (ReferenciaEstetica en el contrato)
export interface Referencia {
    id: string;
    origen: 'EQUIPO' | 'USUARIO';
    titulo: string;
    imagenUrl: string;
    etiquetas: string[];
}

const campos = { id: true, restaurante_id: true, ruta: true, titulo: true, etiquetas: true } as const;

type FilaReferencia = {
    id: string;
    restaurante_id: string | null;
    ruta: string;
    titulo: string;
    etiquetas: string[];
};

function aReferencia(fila: FilaReferencia, url: string): Referencia {
    return {
        id: fila.id,
        // Sin local: es del catálogo del equipo
        origen: fila.restaurante_id ? 'USUARIO' : 'EQUIPO',
        titulo: fila.titulo,
        imagenUrl: url,
        etiquetas: fila.etiquetas,
    };
}

// GET /referencias-esteticas: primero las del usuario y después el catálogo
export async function listarReferencias(userId: string): Promise<Referencia[]> {
    // Sin local todavía solo ve el catálogo
    const local = await prisma.restaurante.findUnique({ where: { owner_id: userId }, select: { id: true } });

    const filas = await prisma.referencia_estetica.findMany({
        where: {
            OR: [{ restaurante_id: null }, ...(local ? [{ restaurante_id: local.id }] : [])],
        },
        // nulls last: las del usuario (con local) van antes que las del catálogo
        orderBy: [{ restaurante_id: { sort: 'asc', nulls: 'last' } }, { creado_en: 'desc' }],
        select: campos,
    });

    const urls = await crearUrlsLectura('referencias', filas.map((f) => f.ruta));
    return filas.map((f) => aReferencia(f, urls.get(f.ruta) ?? ''));
}

// POST /referencias-esteticas: guarda una referencia que ha subido el usuario
export async function crearReferencia(userId: string, datos: ReferenciaNueva): Promise<Referencia> {
    const restauranteId = await idDeMiLocal(userId);

    if (!datos.storagePath.startsWith(`${userId}/`)) {
        throw new ErrorApi(400, 'VALIDACION', 'Esa imagen no es tuya');
    }
    if (!(await existeArchivo('referencias', datos.storagePath))) {
        throw new ErrorApi(400, 'VALIDACION', 'La imagen todavía no está subida');
    }

    try {
        const fila = await prisma.referencia_estetica.create({
            data: { restaurante_id: restauranteId, ruta: datos.storagePath, titulo: datos.titulo },
            select: campos,
        });
        const urls = await crearUrlsLectura('referencias', [fila.ruta]);
        return aReferencia(fila, urls.get(fila.ruta) ?? '');
    } catch (e) {
        // La misma ruta dos veces: esa imagen ya está guardada
        if (esDuplicado(e)) {
            throw new ErrorApi(409, 'DUPLICADO', 'Esa imagen ya está guardada');
        }
        throw e;
    }
}
