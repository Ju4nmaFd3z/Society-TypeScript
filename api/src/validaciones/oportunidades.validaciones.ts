import { z } from 'zod';

// Estados de una oportunidad. CONVERTIDA la pone la creación de campaña, no el usuario.
export const ESTADOS_OPORTUNIDAD = ['NUEVA', 'GUARDADA', 'DESCARTADA', 'CONVERTIDA'] as const;

// ?estado=NUEVA,GUARDADA en GET /restaurantes/{id}/oportunidades.
// Llega como texto separado por comas; sin él, las que siguen abiertas.
export const filtroOportunidades = z.object({
    estado: z.string()
        .default('NUEVA,GUARDADA')
        .transform((texto) => texto.split(',').map((e) => e.trim()).filter((e) => e !== ''))
        .pipe(z.array(z.enum(ESTADOS_OPORTUNIDAD, 'Ese estado no existe')).min(1, 'Indica al menos un estado')),
});

// Body de PATCH /oportunidades/{id}: solo se puede guardar o descartar
export const cambioOportunidad = z.object({
    estado: z.enum(['GUARDADA', 'DESCARTADA'], 'El estado tiene que ser GUARDADA o DESCARTADA'),
}).strict();

export type FiltroOportunidades = z.infer<typeof filtroOportunidades>;
export type CambioOportunidad = z.infer<typeof cambioOportunidad>;
