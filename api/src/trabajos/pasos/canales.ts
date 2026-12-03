import { prisma } from '../../db/prisma.js';

// Guarda un canal (web, Instagram, teléfono...) solo si el local todavía no
// tiene uno de ese tipo. Así el análisis nunca pisa lo que ya hay, ni lo que
// el usuario haya puesto o editado.
export async function guardarCanalSiFalta(
    restauranteId: string,
    tipo: string,
    valor: string,
    fuente: 'GOOGLE' | 'WEB',
): Promise<boolean> {
    const existe = await prisma.canal.findFirst({
        where: { restaurante_id: restauranteId, tipo },
        select: { id: true },
    });
    if (existe) {
        return false;
    }

    await prisma.canal.create({ data: { restaurante_id: restauranteId, tipo, valor, fuente } });
    return true;
}
