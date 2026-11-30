import { prisma } from '../db/prisma.js';
import type { Prisma } from '../generated/prisma/client.js';
import { ErrorApi } from '../utils/error-api.js';
import type { CambioFicha } from '../validaciones/ficha.validaciones.js';

// La ficha que ve S04 (Ficha en el contrato). Junta tres tablas:
// el nombre de restaurante, los canales de canal y el resto de ficha_marca.
export interface FichaRespuesta {
    nombre: string;
    descripcionCorta?: string;
    tonos: string[];
    fraseEjemplo?: string;
    colores: Prisma.JsonValue;
    tipografias: Prisma.JsonValue;
    canales: { tipo: string; valor: string; origen: string }[];
    // De dónde sale cada campo: GOOGLE, WEB, IA o USUARIO (la etiqueta «Tú»)
    origenPorCampo: Record<string, string>;
    // 0 si todavía no hay ficha guardada. Se devuelve tal cual en el PATCH.
    version: number;
    origenAlta: string;
    altaEstado: string;
}

// Los campos que se leen para montar la ficha
const CAMPOS_FICHA = {
    nombre: true,
    origen: true,
    alta_estado: true,
    canales: { select: { tipo: true, valor: true, fuente: true } },
    ficha: true,
};

// Solo se puede confirmar la ficha cuando el análisis ha terminado
const ALTA_CONFIRMABLE = ['PENDIENTE_CONFIRMAR', 'COMPLETADA'];

// Busca el local con su ficha, pero solo si es del usuario.
// Si no lo es, 404 como si no existiera (igual que en el resto de rutas).
async function buscarLocalConFicha(userId: string, restauranteId: string) {
    const local = await prisma.restaurante.findFirst({
        where: { id: restauranteId, owner_id: userId },
        select: CAMPOS_FICHA,
    });
    if (!local) {
        throw new ErrorApi(404, 'NO_ENCONTRADO', 'No existe ese local');
    }
    return local;
}

// Convierte las filas de la base de datos en la respuesta del contrato
function aRespuesta(local: Awaited<ReturnType<typeof buscarLocalConFicha>>): FichaRespuesta {
    const f = local.ficha;
    const origenes = (f?.origen_por_campo ?? {}) as Record<string, string>;

    return {
        nombre: local.nombre,
        ...(f?.descripcion_corta ? { descripcionCorta: f.descripcion_corta } : {}),
        tonos: f?.tonos ?? [],
        ...(f?.frase_ejemplo ? { fraseEjemplo: f.frase_ejemplo } : {}),
        colores: f?.colores ?? [],
        tipografias: f?.tipografias ?? [],
        canales: local.canales.map((c) => ({ tipo: c.tipo, valor: c.valor, origen: c.fuente })),
        origenPorCampo: {
            ...origenes,
            // Si el usuario no lo ha cambiado, el nombre viene del alta:
            // de Google, o lo escribió él mismo en el alta a mano
            nombre: origenes.nombre ?? (local.origen === 'GOOGLE' ? 'GOOGLE' : 'USUARIO'),
        },
        version: f?.version ?? 0,
        origenAlta: local.origen,
        altaEstado: local.alta_estado,
    };
}

// GET /restaurantes/{id}/ficha
export async function obtenerFicha(userId: string, restauranteId: string): Promise<FichaRespuesta> {
    return aRespuesta(await buscarLocalConFicha(userId, restauranteId));
}

// PATCH /restaurantes/{id}/ficha: cambia uno o varios campos, o confirma la ficha.
// Cada campo cambiado pasa a origen USUARIO y la versión sube en 1.
export async function cambiarFicha(userId: string, restauranteId: string, cambio: CambioFicha): Promise<FichaRespuesta> {
    // Antes de nada, que el local sea del usuario
    const local = await prisma.restaurante.findFirst({
        where: { id: restauranteId, owner_id: userId },
        select: { id: true },
    });
    if (!local) {
        throw new ErrorApi(404, 'NO_ENCONTRADO', 'No existe ese local');
    }
    const id = local.id;

    // Todo en una transacción: o se guarda todo o nada
    await prisma.$transaction(async (tx) => {
        // Bloquea la fila del local hasta el final. Si llegan dos cambios a la
        // vez, el segundo espera aquí al primero y luego ve la versión nueva.
        await tx.$queryRaw`SELECT "id" FROM "restaurante" WHERE "id" = ${id}::uuid FOR UPDATE`;

        const actual = await tx.restaurante.findUniqueOrThrow({
            where: { id },
            select: { nombre: true, alta_estado: true, ficha: { select: { tonos: true, version: true, origen_por_campo: true } } },
        });

        // Bloqueo optimista: la pantalla dice qué versión tenía. Si no es la
        // guardada, alguien la cambió mientras tanto (por ejemplo, desde otro
        // dispositivo): 409 en vez de pisar su cambio.
        const versionActual = actual.ficha?.version ?? 0;
        if (cambio.version !== versionActual) {
            throw new ErrorApi(409, 'CONFLICTO', 'La ficha ha cambiado mientras la editabas. Vuelve a cargarla.');
        }

        // «Todo correcto, seguir»: exige el nombre y al menos un tono (nota de S04)
        if (cambio.confirmada) {
            if (!ALTA_CONFIRMABLE.includes(actual.alta_estado)) {
                throw new ErrorApi(409, 'CONFLICTO', 'Todavía no se puede confirmar: el análisis no ha terminado');
            }
            const tonos = cambio.tonos ?? actual.ficha?.tonos ?? [];
            if (tonos.length === 0) {
                throw new ErrorApi(400, 'VALIDACION', 'Elige al menos un tono antes de seguir');
            }
        }

        // Los campos que cambian pasan a origen USUARIO («Tú» en la pantalla)
        const origenes = { ...((actual.ficha?.origen_por_campo ?? {}) as Record<string, string>) };
        const datos: Prisma.ficha_marcaUpdateInput = {};
        if (cambio.nombre !== undefined) {
            origenes.nombre = 'USUARIO';
        }
        if (cambio.descripcionCorta !== undefined) {
            datos.descripcion_corta = cambio.descripcionCorta;
            origenes.descripcionCorta = 'USUARIO';
        }
        if (cambio.tonos !== undefined) {
            datos.tonos = cambio.tonos;
            origenes.tonos = 'USUARIO';
        }
        if (cambio.fraseEjemplo !== undefined) {
            datos.frase_ejemplo = cambio.fraseEjemplo;
            origenes.fraseEjemplo = 'USUARIO';
        }

        // Solo confirmar no cambia la ficha: la versión no sube
        const cambiaCampos = cambio.nombre !== undefined || Object.keys(datos).length > 0;
        if (cambiaCampos) {
            // Si aún no hay ficha (versión 0), se crea con la versión 1
            await tx.ficha_marca.upsert({
                where: { restaurante_id: id },
                create: {
                    restaurante_id: id,
                    descripcion_corta: cambio.descripcionCorta,
                    tonos: cambio.tonos ?? [],
                    frase_ejemplo: cambio.fraseEjemplo,
                    origen_por_campo: origenes,
                    version: 1,
                },
                update: { ...datos, origen_por_campo: origenes, version: { increment: 1 } },
            });
        }

        // El nombre está en restaurante; y confirmar termina el alta
        if (cambio.nombre !== undefined || cambio.confirmada) {
            await tx.restaurante.update({
                where: { id },
                data: {
                    ...(cambio.nombre !== undefined ? { nombre: cambio.nombre } : {}),
                    ...(cambio.confirmada ? { alta_estado: 'COMPLETADA' } : {}),
                },
            });
        }
    });

    // Se devuelve la ficha como ha quedado, con su nueva versión
    return obtenerFicha(userId, id);
}
