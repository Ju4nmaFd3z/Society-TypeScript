import { z } from 'zod';
import { prisma } from '../db/prisma.js';
import type { trabajo } from '../generated/prisma/client.js';
import { generarJson, type LlamadaGemini } from '../services/gemini.services.js';
import { esquemaFichaIa, type FichaIa, type Fuente } from '../validaciones/ficha-ia.validaciones.js';

// Lo que dejan los pasos anteriores; Google no permite guardar las reseñas en tablas
interface DatosAnteriores {
    web?: { texto?: string };
    resenas?: { texto?: string; puntuacion?: number; fecha?: string }[];
}

// Topes de lo que se manda a Gemini: cada token gasta cuota y con esto basta
const MAX_TEXTO_WEB = 8000;
const MAX_RESENAS = 5;

// No es una constante porque el esquema cambia según las fuentes leídas
function instrucciones(esquema: ReturnType<typeof esquemaFichaIa>): string {
    return `Eres el analista de Society, una app que crea contenido para las redes sociales de bares y restaurantes.
Con los datos del local que te paso, escribe su ficha de marca y entre 2 y 3 oportunidades de campaña.

Reglas:
- Usa solo lo que está en los datos. No inventes platos, precios, fechas, premios ni cifras.
- Cada señal tiene que citar una de las fuentes de fuentesPermitidas, la que de verdad la respalda.
- confianza: OBSERVADO si se ve en los datos, ESTIMADO si se deduce de varios datos, HIPOTESIS si es una suposición razonable sin dato.
- En faltaConfirmar pon lo que el dueño tendría que confirmar antes de publicar.
- Escribe en español de España, con un tono cercano y sin exagerar.

Devuelve solo este JSON: ${JSON.stringify(z.toJSONSchema(esquema))}`;
}

// Último paso del análisis: ficha y oportunidades con Gemini. Devuelve el texto que ve el usuario
export async function ejecutarFichaIa(t: trabajo, analisisId: string, restauranteId: string): Promise<string> {
    const local = await prisma.restaurante.findUniqueOrThrow({
        where: { id: restauranteId },
        select: {
            origen: true,
            nombre: true,
            tipo: true,
            municipio: true,
            provincia: true,
            tipo_google: true,
            horario: true,
            canales: { select: { tipo: true, valor: true } },
            ficha: { select: { colores: true, tipografias: true } },
        },
    });
    const anteriores = t.datos as DatosAnteriores;

    // El autor es un dato personal que la IA no necesita: se quita aquí, no en el prompt
    const resenas = (anteriores.resenas ?? [])
        .filter((r) => r.texto)
        .slice(0, MAX_RESENAS)
        .map((r) => ({ texto: r.texto, puntuacion: r.puntuacion, fecha: r.fecha }));
    const textoWeb = anteriores.web?.texto?.slice(0, MAX_TEXTO_WEB);

    // Los datos del alta están siempre; el resto depende del alta y de los pasos anteriores
    const fuentesLeidas: Fuente[] = ['DATOS_ALTA'];
    if (local.origen === 'GOOGLE') fuentesLeidas.push('GOOGLE_FICHA');
    if (resenas.length > 0) fuentesLeidas.push('GOOGLE_RESENAS');
    if (textoWeb) fuentesLeidas.push('WEB');

    const entrada = {
        fuentesPermitidas: fuentesLeidas,
        local: {
            nombre: local.nombre,
            tipo: local.tipo,
            municipio: local.municipio,
            provincia: local.provincia,
            tipoGoogle: local.tipo_google,
            horario: local.horario,
        },
        canales: local.canales,
        colores: local.ficha?.colores,
        tipografias: local.ficha?.tipografias,
        ...(resenas.length > 0 ? { resenas } : {}),
        ...(textoWeb ? { textoWeb } : {}),
    };

    const esquema = esquemaFichaIa(fuentesLeidas);
    const texto = instrucciones(esquema);
    const llamadas: LlamadaGemini[] = [];
    let fichaIa: FichaIa;
    try {
        fichaIa = await generarJson(texto, JSON.stringify(entrada), esquema, llamadas);
    } finally {
        // Se registra también si falla. Sin el texto de reseñas ni web, solo cuánto había
        const resumen = `Fuentes: ${fuentesLeidas.join(', ')}. Reseñas: ${resenas.length}. Texto de la web: ${textoWeb?.length ?? 0} caracteres.`;
        await prisma.trabajo_generacion.createMany({
            data: llamadas.map((l) => ({
                trabajo_id: t.id,
                restaurante_id: restauranteId,
                proveedor: 'GEMINI',
                modelo: l.modelo,
                proposito: 'FICHA_IA',
                prompt: `${texto}\n\n${resumen}`,
                valida: l.valida,
                error: l.error,
                tokens_entrada: l.tokensEntrada,
                tokens_salida: l.tokensSalida,
                duracion_ms: l.duracionMs,
            })),
        });
    }

    // Juntas, para no dejar una ficha nueva con las oportunidades del análisis anterior
    await prisma.$transaction(async (tx) => {
        // Mismo bloqueo que PATCH /ficha, para no pisar un cambio que el usuario guarde a la vez
        await tx.$queryRaw`SELECT "id" FROM "restaurante" WHERE "id" = ${restauranteId}::uuid FOR UPDATE`;

        const actual = await tx.ficha_marca.findUnique({
            where: { restaurante_id: restauranteId },
            select: { origen_por_campo: true },
        });

        // Lo que el usuario cambió a mano (origen USUARIO) no se pisa al volver a analizar
        const origenes = { ...((actual?.origen_por_campo ?? {}) as Record<string, string>) };
        const campos: { descripcion_corta?: string; tonos?: string[]; frase_ejemplo?: string } = {};
        if (origenes.descripcionCorta !== 'USUARIO') {
            campos.descripcion_corta = fichaIa.ficha.descripcionCorta;
            origenes.descripcionCorta = 'IA';
        }
        if (origenes.tonos !== 'USUARIO') {
            campos.tonos = fichaIa.ficha.tonos;
            origenes.tonos = 'IA';
        }
        if (origenes.fraseEjemplo !== 'USUARIO') {
            campos.frase_ejemplo = fichaIa.ficha.fraseEjemplo;
            origenes.fraseEjemplo = 'IA';
        }

        // La versión sube para que una pantalla abierta con la anterior reciba 409 al guardar
        if (Object.keys(campos).length > 0) {
            await tx.ficha_marca.upsert({
                where: { restaurante_id: restauranteId },
                create: { restaurante_id: restauranteId, ...campos, origen_por_campo: origenes, version: 1 },
                update: { ...campos, origen_por_campo: origenes, version: { increment: 1 } },
            });
        }

        // Solo se sustituyen las que el usuario no ha tocado; guardadas y descartadas se quedan
        await tx.oportunidad.deleteMany({ where: { restaurante_id: restauranteId, estado: 'NUEVA' } });
        await tx.oportunidad.createMany({
            data: fichaIa.oportunidades.map((o) => ({
                restaurante_id: restauranteId,
                analisis_id: analisisId,
                titulo: o.titulo,
                categoria: o.categoria,
                motivo: o.motivo,
                confianza: o.confianza,
                senales: o.senales,
                falta_confirmar: o.faltaConfirmar,
                objetivo: o.objetivo,
                periodo: o.periodo,
                piezas_sugeridas: o.piezasSugeridas,
            })),
        });
    });

    return `Ficha y ${fichaIa.oportunidades.length} oportunidades`;
}
