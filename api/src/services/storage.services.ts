import { supabase } from '../db/supabase.js';
import { ErrorApi } from '../utils/error-api.js';

// Buckets privados de Supabase Storage (prisma/sql/crear-buckets.sql)
export type Bucket = 'recursos' | 'referencias' | 'generadas';

// Las URL de lectura caducan en 1 h: el cliente las usa enseguida y no se guardan
const LECTURA_SEGUNDOS = 60 * 60;

// Supabase da las URL de subida firmadas con una validez fija de 2 h
const SUBIDA_MS = 2 * 60 * 60 * 1000;

export interface UrlSubida {
    urlSubida: string;
    caducaEn: string;
}

// URL para que el cliente suba el archivo con PUT directamente a Storage.
// Así la imagen no pasa por Vercel, que no admite cuerpos de más de 4,5 MB.
export async function crearUrlSubida(bucket: Bucket, ruta: string): Promise<UrlSubida> {
    const { data, error } = await supabase.storage.from(bucket).createSignedUploadUrl(ruta);
    if (error || !data) {
        throw new ErrorApi(503, 'PROVEEDOR_NO_DISPONIBLE', 'No se ha podido preparar la subida', true);
    }
    return {
        urlSubida: data.signedUrl,
        caducaEn: new Date(Date.now() + SUBIDA_MS).toISOString(),
    };
}

// true si el archivo ya está subido
export async function existeArchivo(bucket: Bucket, ruta: string): Promise<boolean> {
    const { data, error } = await supabase.storage.from(bucket).exists(ruta);
    if (error) {
        return false;
    }
    return data;
}

// Borra un archivo que sobra (por ejemplo, una foto repetida). Si falla, no pasa nada
export async function borrarArchivo(bucket: Bucket, ruta: string): Promise<void> {
    await supabase.storage.from(bucket).remove([ruta]);
}

// URL de lectura para varias rutas a la vez: una sola llamada a Storage.
// Devuelve un mapa ruta → URL; una ruta sin URL (archivo borrado) no aparece.
export async function crearUrlsLectura(bucket: Bucket, rutas: string[]): Promise<Map<string, string>> {
    const urls = new Map<string, string>();
    if (rutas.length === 0) {
        return urls;
    }

    const { data, error } = await supabase.storage.from(bucket).createSignedUrls(rutas, LECTURA_SEGUNDOS);
    if (error || !data) {
        throw new ErrorApi(503, 'PROVEEDOR_NO_DISPONIBLE', 'No se han podido cargar las imágenes', true);
    }
    for (const fila of data) {
        if (fila.path && fila.signedUrl) {
            urls.set(fila.path, fila.signedUrl);
        }
    }
    return urls;
}

// Descarga un archivo de Storage. Lo usa el worker para leer la foto real del local
export async function descargarArchivo(bucket: Bucket, ruta: string): Promise<Buffer> {
    const { data, error } = await supabase.storage.from(bucket).download(ruta);
    if (error || !data) {
        throw new ErrorApi(503, 'PROVEEDOR_NO_DISPONIBLE', `No se ha podido descargar ${ruta}`, true);
    }
    return Buffer.from(await data.arrayBuffer());
}

// Sube un archivo desde la API. upsert: si ya existe (un reintento), se sustituye
export async function subirArchivo(bucket: Bucket, ruta: string, datos: Buffer, tipo: string): Promise<void> {
    const { error } = await supabase.storage.from(bucket).upload(ruta, datos, { contentType: tipo, upsert: true });
    if (error) {
        throw new ErrorApi(503, 'PROVEEDOR_NO_DISPONIBLE', `No se ha podido subir ${ruta}`, true);
    }
}
