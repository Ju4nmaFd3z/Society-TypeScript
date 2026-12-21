import { prisma } from '../db/prisma.js';
import type { Prisma, estado_analisis } from '../generated/prisma/client.js';
import { ErrorApi } from '../utils/error-api.js';
import { PASOS_ANALISIS } from '../trabajos/analisis.js';

// Un análisis en estos estados todavía no ha terminado
export const ESTADOS_EN_CURSO: estado_analisis[] = ['EN_COLA', 'EN_CURSO'];

// Para estimar el tiempo restante se miran los últimos 20 análisis terminados (D-19)
const ANALISIS_PARA_MEDIANA = 20;

// Si todavía no ha terminado ningún análisis, no hay con qué comparar:
// se estiman 2 minutos, lo que dice la pantalla («Tarda unos minutos»)
const SEGUNDOS_POR_DEFECTO = 120;

// Lo que devuelve la API (Analisis y PasoAnalisis en el contrato).
// Los campos opcionales solo aparecen si tienen valor: el contrato no admite null.
export interface PasoRespuesta {
    orden: number;
    fuente: string;
    estado: string;
    detalle?: string;
}

export interface AnalisisRespuesta {
    id: string;
    estado: string;
    pasos: PasoRespuesta[];
    tiempoRestanteSeg?: number;
    iniciadoEn?: string;
    terminadoEn?: string;
}

// Los campos que se leen de la base de datos para responder
const CAMPOS_ANALISIS = {
    id: true,
    estado: true,
    iniciado_en: true,
    terminado_en: true,
    pasos: {
        select: { orden: true, fuente: true, estado: true, detalle: true },
        orderBy: { orden: 'asc' as const },
    },
};

// Busca un análisis, pero solo si es de un local del usuario. Si no lo es,
// 404 como si no existiera, igual que en lanzarAnalisis.
async function buscarAnalisisDelUsuario(userId: string, analisisId: string) {
    const encontrado = await prisma.analisis.findFirst({
        where: { id: analisisId, restaurante: { owner_id: userId } },
        select: { ...CAMPOS_ANALISIS, restaurante_id: true, trabajo_id: true },
    });
    if (!encontrado) {
        throw new ErrorApi(404, 'NO_ENCONTRADO', 'No existe ese análisis');
    }
    return encontrado;
}

// Mediana de una lista de números: se ordenan y se coge el del medio.
// Con un número par de valores, la media de los dos del medio.
// Se usa la mediana y no la media para que un análisis rarísimo no la estropee.
function mediana(valores: number[]): number {
    const ordenados = [...valores].sort((a, b) => a - b);
    const mitad = Math.floor(ordenados.length / 2);

    const esImpar = ordenados.length % 2 === 1;
    if (esImpar) {
        return ordenados[mitad];
    }
    return (ordenados[mitad - 1] + ordenados[mitad]) / 2;
}

// Segundos entre el inicio y el final de un análisis
function duracionEnSegundos(iniciadoEn: Date, terminadoEn: Date): number {
    return (terminadoEn.getTime() - iniciadoEn.getTime()) / 1000;
}

// Segundos que le quedan a un análisis sin terminar (D-19).
// Ejemplo: si la mediana es 180 s y este lleva 60 s, quedan 120 s.
// Nunca es negativo: con 0, la pantalla muestra «Casi listo…».
async function calcularTiempoRestante(iniciadoEn: Date | null): Promise<number> {
    // Cuánto tardaron los últimos análisis que llegaron al final
    const ultimos = await prisma.analisis.findMany({
        where: {
            estado: { in: ['COMPLETADO', 'PARCIAL'] },
            iniciado_en: { not: null },
            terminado_en: { not: null },
        },
        orderBy: { terminado_en: 'desc' },
        take: ANALISIS_PARA_MEDIANA,
        select: { iniciado_en: true, terminado_en: true },
    });

    // La consulta ya pide que tengan las dos fechas: por eso se pueden usar con «!»
    const duraciones = ultimos.map((a) => duracionEnSegundos(a.iniciado_en!, a.terminado_en!));

    let duracionEsperada = SEGUNDOS_POR_DEFECTO;
    if (duraciones.length > 0) {
        duracionEsperada = mediana(duraciones);
    }

    // EN_COLA todavía no ha empezado (no tiene iniciadoEn): le queda el tiempo entero
    let transcurrido = 0;
    if (iniciadoEn) {
        transcurrido = duracionEnSegundos(iniciadoEn, new Date());
    }

    const restante = Math.round(duracionEsperada - transcurrido);
    return Math.max(0, restante);
}

// Un paso tal como lo devuelve la API. El detalle solo va si tiene texto.
function pasoARespuesta(p: { orden: number; fuente: string; estado: string; detalle: string | null }): PasoRespuesta {
    const paso: PasoRespuesta = { orden: p.orden, fuente: p.fuente, estado: p.estado };
    if (p.detalle) {
        paso.detalle = p.detalle;
    }
    return paso;
}

// Convierte la fila de la base de datos (snake_case) en la respuesta del contrato (camelCase)
async function aRespuesta(a: {
    id: string;
    estado: estado_analisis;
    iniciado_en: Date | null;
    terminado_en: Date | null;
    pasos: { orden: number; fuente: string; estado: string; detalle: string | null }[];
}): Promise<AnalisisRespuesta> {
    const respuesta: AnalisisRespuesta = {
        id: a.id,
        estado: a.estado,
        pasos: a.pasos.map(pasoARespuesta),
    };

    // El tiempo restante solo tiene sentido mientras el análisis no ha terminado
    if (ESTADOS_EN_CURSO.includes(a.estado)) {
        respuesta.tiempoRestanteSeg = await calcularTiempoRestante(a.iniciado_en);
    }
    if (a.iniciado_en) {
        respuesta.iniciadoEn = a.iniciado_en.toISOString();
    }
    if (a.terminado_en) {
        respuesta.terminadoEn = a.terminado_en.toISOString();
    }

    return respuesta;
}

// GET /analisis/{id}: estado y pasos del análisis. S03 la llama cada 3 s.
export async function obtenerAnalisis(userId: string, analisisId: string): Promise<AnalisisRespuesta> {
    const a = await buscarAnalisisDelUsuario(userId, analisisId);
    return aRespuesta(a);
}

// POST /analisis/{id}/cancelar: modal M03 de S03.
// Si el análisis ya había terminado, no hay nada que cancelar: se devuelve tal
// cual (200). Así, pulsar dos veces «Cancelar» no da error.
export async function cancelarAnalisis(userId: string, analisisId: string): Promise<AnalisisRespuesta> {
    const a = await buscarAnalisisDelUsuario(userId, analisisId);

    if (ESTADOS_EN_CURSO.includes(a.estado)) {
        await prisma.$transaction(async (tx) => {
            // Solo si sigue sin terminar: si el worker lo acabó justo ahora, se respeta
            const cancelado = await tx.analisis.updateMany({
                where: { id: a.id, estado: { in: ESTADOS_EN_CURSO } },
                data: { estado: 'CANCELADO', terminado_en: new Date() },
            });
            if (cancelado.count === 0) {
                return;
            }

            // Su trabajo también: el worker no ejecuta un trabajo CANCELADO,
            // y si está a mitad de una fase, guardar() respeta el CANCELADO
            if (a.trabajo_id) {
                await tx.trabajo.updateMany({
                    where: { id: a.trabajo_id, estado: { in: ['PENDIENTE', 'EN_CURSO'] } },
                    data: { estado: 'CANCELADO' },
                });
            }

            // El alta vuelve a CREADO: el usuario vuelve a S02 y puede lanzar otro
            await tx.restaurante.updateMany({
                where: { id: a.restaurante_id, alta_estado: 'ANALIZANDO' },
                data: { alta_estado: 'CREADO' },
            });
        });
    }

    // Se vuelve a leer para devolver cómo ha quedado de verdad
    return aRespuesta(await buscarAnalisisDelUsuario(userId, analisisId));
}

// ¿El worker todavía tiene que hacer este trabajo (o lo está haciendo)?
async function trabajoSigueEnCola(tx: Prisma.TransactionClient, trabajoId: string | null): Promise<boolean> {
    if (!trabajoId) {
        return false;
    }
    const trabajo = await tx.trabajo.findUnique({ where: { id: trabajoId }, select: { estado: true } });
    return trabajo?.estado === 'PENDIENTE' || trabajo?.estado === 'EN_CURSO';
}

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
            // Su trabajo sigue en la cola: es el mismo análisis
            if (await trabajoSigueEnCola(tx, enCurso.trabajo_id)) {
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
