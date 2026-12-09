import { z } from 'zod';

// Reglas de /recursos y /referencias-esteticas, las mismas que el contrato

const MAX_BYTES = 10 * 1024 * 1024; // 10 MB, como el límite de los buckets

const mime = z.enum(['image/jpeg', 'image/png'], 'La imagen tiene que ser JPEG o PNG');

// La ruta que devolvió POST /recursos/subida: {userId}/{uuid}.jpg o .png
const ruta = z.string('Falta la ruta del archivo')
    .regex(/^[0-9a-f-]{36}\/[0-9a-f-]{36}\.(jpg|png)$/, 'La ruta del archivo no es válida');

// Cuerpo de POST /recursos/subida
export const subida = z.object({
    destino: z.enum(['RECURSO', 'REFERENCIA'], 'El destino debe ser RECURSO o REFERENCIA'),
    mime,
}).strict();

// Cuerpo de POST /recursos. Lo mide el móvil o el navegador antes de subir la foto
export const recursoNuevo = z.object({
    storagePath: ruta,
    mime,
    ancho: z.int('El ancho no es válido').min(1, 'El ancho no es válido'),
    alto: z.int('El alto no es válido').min(1, 'El alto no es válido'),
    bytes: z.int('El tamaño no es válido').min(1, 'El tamaño no es válido').max(MAX_BYTES, 'La foto pesa más de 10 MB'),
    sha256: z.string('Falta la huella de la foto').regex(/^[a-f0-9]{64}$/, 'La huella de la foto no es válida'),
    procedencia: z.enum(['GALERIA', 'CAMARA'], 'La procedencia debe ser GALERIA o CAMARA'),
    derechosAceptados: z.literal(true, 'Confirma que tienes derechos sobre la foto'),
}).strict();

// Parámetros de GET /recursos. Llegan como texto: coerce los pasa a número
export const listadoRecursos = z.object({
    naturaleza: z.enum(['REAL', 'GENERADO'], 'La naturaleza debe ser REAL o GENERADO').optional(),
    pagina: z.coerce.number().int('La página no es válida').min(1, 'La página no es válida').default(1),
    tamano: z.coerce.number().int('El tamaño no es válido').min(1, 'El tamaño debe estar entre 1 y 50').max(50, 'El tamaño debe estar entre 1 y 50').default(20),
});

// Cuerpo de POST /referencias-esteticas
export const referenciaNueva = z.object({
    storagePath: ruta,
    titulo: z.string('Falta el título').trim().min(1, 'Falta el título').max(60, 'El título debe tener como mucho 60 caracteres'),
}).strict();

export type Subida = z.infer<typeof subida>;
export type RecursoNuevo = z.infer<typeof recursoNuevo>;
export type ListadoRecursos = z.infer<typeof listadoRecursos>;
export type ReferenciaNueva = z.infer<typeof referenciaNueva>;
