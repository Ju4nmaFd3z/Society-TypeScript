import { prisma } from '../../db/prisma.js';
import type { ResultadoPaso } from './tipos.js';

// Paso 3 [P1]: Instagram.
// Todavía no se puede conectar la cuenta (OAuth con Meta, SOCIETY-92), así que no se lee nada
// de Instagram. Lo que sí se comprueba es si ya conocemos el @ del local: lo pudo poner
// el usuario al darse de alta o lo encontró el paso 2 en la web. Cuando exista la conexión,
// aquí se ampliará para leer las publicaciones.
export async function pasoInstagram(restauranteId: string): Promise<ResultadoPaso> {
    const canal = await prisma.canal.findFirst({
        where: { restaurante_id: restauranteId, tipo: 'INSTAGRAM' },
        select: { valor: true },
    });

    if (!canal) {
        return { estado: 'OMITIDO', detalle: 'No se ha encontrado el Instagram del local' };
    }
    return { estado: 'HECHO', detalle: `Instagram ${canal.valor} encontrado (cuenta sin conectar)` };
}
