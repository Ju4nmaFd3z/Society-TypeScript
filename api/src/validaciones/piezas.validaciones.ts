import { z } from 'zod';

export const listadoPiezas = z.strictObject({
    pagina: z.string().regex(/^\d+$/, 'La página debe ser un entero')
        .transform(Number).pipe(z.number().int().min(1, 'La página empieza en 1')).default(1),
    tamano: z.string().regex(/^\d+$/, 'El tamaño debe ser un entero')
        .transform(Number).pipe(z.number().int().min(1).max(50, 'El tamaño máximo es 50')).default(20),
});

export type ListadoPiezas = z.infer<typeof listadoPiezas>;

// Fotos que se pueden subir. Un carrusel con menos de 3 las repite (utils/diapositivas.ts)
const FOTOS_POR_FORMATO = {
    CARRUSEL: { min: 1, max: 5 },
    HISTORIA: { min: 1, max: 3 },
};

const LARGO_IDEA = 'La idea debe tener entre 10 y 300 caracteres';

const condicion = z.string().trim()
    .min(1, 'Una condición no puede estar vacía')
    .max(120, 'Cada condición debe tener como mucho 120 caracteres')
    .optional();

const condiciones = z.object({
    precio: condicion,
    fechas: condicion,
    limites: condicion,
}).strict();

const fotos = z.array(z.uuid('Una de las fotos no es válida'), 'Faltan las fotos')
    .refine((ids) => new Set(ids).size === ids.length, 'No repitas fotos');

const campos = z.object({
    formato: z.enum(['CARRUSEL', 'HISTORIA'], 'El formato debe ser CARRUSEL o HISTORIA'),
    idea: z.string('Falta la idea').trim().min(10, LARGO_IDEA).max(300, LARGO_IDEA),
    tipo: z.enum(['PLATO_ESTRELLA', 'NOVEDAD', 'OFERTA', 'EVENTO'], 'El tipo de publicación no es válido'),
    condiciones: condiciones.optional(),
    referenciaId: z.uuid('Elige o sube una referencia'),
    recursoIds: fotos,
    derechosAceptados: z.literal(true, 'Confirma que tienes derechos sobre las fotos'),
}).strict();

type Campos = z.infer<typeof campos>;

// Sin precio ni fechas, la IA tendría que inventarlos
function tieneCondiciones(p: Campos): boolean {
    const lasNecesita = p.tipo === 'OFERTA' || p.tipo === 'EVENTO';
    return !lasNecesita || Object.keys(p.condiciones ?? {}).length > 0;
}

function tieneFotosDeSuFormato(p: Campos): boolean {
    const { min, max } = FOTOS_POR_FORMATO[p.formato];
    return p.recursoIds.length >= min && p.recursoIds.length <= max;
}

// Cuerpo de POST /piezas
export const piezaNueva = campos
    .refine(tieneCondiciones, 'Indica precio o fechas')
    .refine(tieneFotosDeSuFormato, 'Un carrusel lleva de 1 a 5 fotos y una historia, de 1 a 3');

export type PiezaNueva = z.infer<typeof piezaNueva>;

// Cuerpo de POST /piezas/{id}/diapositivas/{n}/regenerar
export const cambioDiapositiva = z.strictObject({
    comentario: z.string('Falta el comentario').trim()
        .min(3, 'Cuenta en al menos 3 caracteres qué quieres cambiar')
        .max(300, 'El comentario tiene como mucho 300 caracteres'),
});

// La n de la ruta: la posición de la diapositiva, de 1 a 5
export const posicionDiapositiva = z.string().regex(/^[1-5]$/).transform(Number);
