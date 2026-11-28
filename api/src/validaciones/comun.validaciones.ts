import { z } from 'zod';

// El :id de las rutas es siempre un uuid. Con otro valor, Postgres daría error
// y el cliente recibiría un 500; así se responde 404, como un id que no existe.
export const idRuta = z.uuid();
