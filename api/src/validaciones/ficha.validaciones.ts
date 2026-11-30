import { z } from 'zod';

// Reglas del cuerpo de PATCH /restaurantes/{id}/ficha, las mismas que el contrato.
// Se envía la version que tenía la pantalla y solo los campos que cambian.
// Ejemplo: {version: 3, tonos: ["Cercano", "Apetitoso"]}  o  {version: 4, confirmada: true}
export const cambioFicha = z.object({
    version: z.number('Falta la versión de la ficha').int().min(0, 'La versión no es válida'),
    // Mismos límites que el nombre del alta a mano (S02M)
    nombre: z.string().trim()
        .min(2, 'El nombre debe tener entre 2 y 80 caracteres')
        .max(80, 'El nombre debe tener entre 2 y 80 caracteres')
        .optional(),
    descripcionCorta: z.string().trim()
        .min(1, 'La descripción no puede estar vacía')
        .max(200, 'La descripción debe tener como mucho 200 caracteres')
        .optional(),
    // De 1 a 5 tonos, sin repetir (S04 «Cómo hablas»)
    tonos: z.array(
        z.string().trim()
            .min(1, 'Un tono no puede estar vacío')
            .max(30, 'Cada tono debe tener como mucho 30 caracteres'),
    )
        .min(1, 'Elige al menos un tono')
        .max(5, 'Elige como mucho 5 tonos')
        .refine((tonos) => new Set(tonos).size === tonos.length, 'No repitas tonos')
        .optional(),
    fraseEjemplo: z.string().trim()
        .min(1, 'La frase de ejemplo no puede estar vacía')
        .max(200, 'La frase de ejemplo debe tener como mucho 200 caracteres')
        .optional(),
    // Botón «Todo correcto, seguir»
    confirmada: z.literal(true, 'confirmada solo puede ser true').optional(),
})
    // Un campo que no existe (por ejemplo, una errata) es un error, no se ignora.
    // El mensaje de zod ya dice cuál es: «Unrecognized key: "tono"»
    .strict()
    .refine(
        (c) => c.nombre !== undefined || c.descripcionCorta !== undefined || c.tonos !== undefined
            || c.fraseEjemplo !== undefined || c.confirmada !== undefined,
        'No hay nada que cambiar',
    );

export type CambioFicha = z.infer<typeof cambioFicha>;
