import type { Prisma } from '../../generated/prisma/client.js';

// Cómo queda un paso al terminar. El texto de detalle es lo que ve el usuario.
// datos es lo que el paso deja guardado para los siguientes.
export interface ResultadoPaso {
    estado: 'HECHO' | 'OMITIDO';
    detalle?: string;
    datos?: Prisma.InputJsonValue;
}
