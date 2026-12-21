import { z } from 'zod';

// Un hashtag: # y de 1 a 30 letras, números o guiones bajos (S09P)
const HASHTAG = /^#[\p{L}\p{N}_]{1,30}$/u;

// JSON que devuelve Gemini en el trabajo PLAN_PIEZA.
// Lleva exactamente una diapositiva por foto, en el mismo orden.
export function esquemaPlanPieza(numeroDiapositivas: number) {
    const diapositiva = z.object({
        funcion: z.string().trim().min(3).max(30),
        texto: z.string().trim().min(1).max(80),
        promptImagen: z.string().trim().min(20).max(600),
    });

    return z.object({
        diapositivas: z.array(diapositiva).length(numeroDiapositivas),
        // Mismos límites que S09P, para que el usuario pueda guardarlo tal cual
        pie: z.string().trim().min(1).max(2200),
        hashtags: z.array(z.string().trim().regex(HASHTAG))
            .max(5)
            .refine((hashtags) => new Set(hashtags).size === hashtags.length, 'No repitas hashtags'),
        textoAlt: z.string().trim().min(1).max(1000),
    });
}

export type PlanPieza = z.infer<ReturnType<typeof esquemaPlanPieza>>;
