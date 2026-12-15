import { prisma } from '../db/prisma.js';
import type { Prisma, estado_oportunidad } from '../generated/prisma/client.js';
import { ErrorApi } from '../utils/error-api.js';
import type { CambioOportunidad } from '../validaciones/oportunidades.validaciones.js';

// Una oportunidad tal como la ve el cliente (Oportunidad en el contrato)
export interface Oportunidad {
    id: string;
    restauranteId: string;
    titulo: string;
    categoria: string;
    motivo: string;
    confianza: string;
    senales: Prisma.JsonValue;
    faltaConfirmar: string[];
    objetivo?: string;
    periodo?: string;
    piezasSugeridas: Prisma.JsonValue;
    estado: string;
    creadaEn: string;
}

type FilaOportunidad = Awaited<ReturnType<typeof prisma.oportunidad.findFirstOrThrow>>;

// De la fila de la base de datos (snake_case) a la respuesta del contrato (camelCase)
function aRespuesta(fila: FilaOportunidad): Oportunidad {
    const oportunidad: Oportunidad = {
        id: fila.id,
        restauranteId: fila.restaurante_id,
        titulo: fila.titulo,
        categoria: fila.categoria,
        motivo: fila.motivo,
        confianza: fila.confianza,
        senales: fila.senales,
        faltaConfirmar: fila.falta_confirmar,
        piezasSugeridas: fila.piezas_sugeridas,
        estado: fila.estado,
        creadaEn: fila.creado_en.toISOString(),
    };
    // Los opcionales solo salen si tienen valor
    if (fila.objetivo) oportunidad.objetivo = fila.objetivo;
    if (fila.periodo) oportunidad.periodo = fila.periodo;
    return oportunidad;
}

// Busca la oportunidad solo si es de un local del usuario.
// Si es de otro, 404 como si no existiera (igual que en el resto de rutas).
async function buscarMia(userId: string, id: string): Promise<FilaOportunidad> {
    const fila = await prisma.oportunidad.findFirst({
        where: { id, restaurante: { owner_id: userId } },
    });
    if (!fila) {
        throw new ErrorApi(404, 'NO_ENCONTRADO', 'No existe esa oportunidad');
    }
    return fila;
}

// GET /restaurantes/{id}/oportunidades. No se pagina: el análisis crea 2 o 3.
export async function listarOportunidades(userId: string, restauranteId: string, estados: estado_oportunidad[]) {
    const local = await prisma.restaurante.findFirst({
        where: { id: restauranteId, owner_id: userId },
        select: { id: true },
    });
    if (!local) {
        throw new ErrorApi(404, 'NO_ENCONTRADO', 'No existe ese local');
    }

    const filas = await prisma.oportunidad.findMany({
        where: { restaurante_id: local.id, estado: { in: estados } },
        orderBy: { creado_en: 'desc' },
    });
    return filas.map(aRespuesta);
}

// GET /oportunidades/{id}
export async function obtenerOportunidad(userId: string, id: string): Promise<Oportunidad> {
    return aRespuesta(await buscarMia(userId, id));
}

// PATCH /oportunidades/{id}: guardarla o descartarla
export async function cambiarOportunidad(userId: string, id: string, datos: CambioOportunidad): Promise<Oportunidad> {
    const actual = await buscarMia(userId, id);

    // Ya tiene campaña: no se puede guardar ni descartar
    if (actual.estado === 'CONVERTIDA') {
        throw new ErrorApi(409, 'CONFLICTO', 'Esta oportunidad ya tiene una campaña');
    }

    // El where incluye el estado: si a la vez se convierte en campaña, no se toca (count 0)
    const { count } = await prisma.oportunidad.updateMany({
        where: { id, estado: { not: 'CONVERTIDA' } },
        data: { estado: datos.estado },
    });
    if (count === 0) {
        throw new ErrorApi(409, 'CONFLICTO', 'Esta oportunidad ya tiene una campaña');
    }

    return aRespuesta(await buscarMia(userId, id));
}
