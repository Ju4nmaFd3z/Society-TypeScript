import type { Request } from 'express';
import { z } from 'zod';
import { ErrorApi } from '../utils/error-api.js';

// El :id de las rutas es siempre un uuid. Con otro valor, Postgres daría error
// y el cliente recibiría un 500; así se responde 404, como un id que no existe.
export const idRuta = z.uuid();

// Lee el :id de la ruta. Si no es un uuid, 404 con el mensaje que se pase.
export function leerIdRuta(req: Request, mensaje: string): string {
    const id = idRuta.safeParse(req.params.id);
    if (!id.success) {
        throw new ErrorApi(404, 'NO_ENCONTRADO', mensaje);
    }
    return id.data;
}
