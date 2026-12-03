import { z } from 'zod';

// De dónde puede salir el dato de una señal: el alta, la ficha de Google, sus reseñas o la web
export const FUENTES = ['DATOS_ALTA', 'GOOGLE_FICHA', 'GOOGLE_RESENAS', 'WEB'] as const;
export type Fuente = (typeof FUENTES)[number];

// JSON que devuelve Gemini: ficha de marca y 2 o 3 oportunidades de campaña
export function esquemaFichaIa(fuentesLeidas: Fuente[]) {
    // Solo se pueden citar fuentes leídas: así la IA no presenta como dato algo que no ha visto
    const senal = z.object({
        texto: z.string().trim().min(5).max(200),
        fuente: z.enum(fuentesLeidas),
        periodo: z.string().trim().max(60).optional(),
    });

    // Idea de publicación para la oportunidad
    const piezaSugerida = z.object({
        formato: z.enum(['CARRUSEL', 'HISTORIA']),
        idea: z.string().trim().min(5).max(200),
        tipo: z.string().trim().min(1).max(40),
    });

    // confianza: OBSERVADO se ve en los datos, ESTIMADO se deduce, HIPOTESIS es una suposición
    const oportunidad = z.object({
        titulo: z.string().trim().min(3).max(80),
        categoria: z.enum(['PRODUCTO', 'EXPERIENCIA', 'NOVEDAD', 'PARTICIPACION', 'EVENTO', 'FIDELIZACION']),
        motivo: z.string().trim().min(10).max(300),
        confianza: z.enum(['OBSERVADO', 'ESTIMADO', 'HIPOTESIS']),
        senales: z.array(senal).min(1).max(5),
        faltaConfirmar: z.array(z.string().trim().min(1).max(150)).max(5),
        objetivo: z.string().trim().max(150).optional(),
        periodo: z.string().trim().max(60).optional(),
        piezasSugeridas: z.array(piezaSugerida).min(1).max(3),
    });

    return z.object({
        // Mismos límites que PATCH /ficha, para que el usuario pueda guardarla tal cual
        ficha: z.object({
            descripcionCorta: z.string().trim().min(1).max(200),
            tonos: z.array(z.string().trim().min(1).max(30))
                .min(1)
                .max(5)
                .refine((tonos) => new Set(tonos).size === tonos.length, 'No repitas tonos'),
            fraseEjemplo: z.string().trim().min(1).max(200),
        }),
        // Más de 3 no caben en la pantalla de inicio y obligarían a la IA a inventar
        oportunidades: z.array(oportunidad).min(2).max(3),
    });
}

export type FichaIa = z.infer<ReturnType<typeof esquemaFichaIa>>;
