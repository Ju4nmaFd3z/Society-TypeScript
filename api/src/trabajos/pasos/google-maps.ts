import { prisma } from '../../db/prisma.js';
import { obtenerResumenLugar } from '../../services/places.services.js';
import type { ResultadoPaso } from './tipos.js';

// Paso 1: comprueba el local en Google Maps. Solo si se dio de alta desde Google
// (tiene place_id). La web y el teléfono ya se guardaron en el alta, y las
// valoraciones y reseñas de Google no se guardan (sus condiciones no lo permiten),
// así que aquí solo se lee la valoración para el texto del paso.
export async function pasoGoogleMaps(restauranteId: string): Promise<ResultadoPaso> {
    const local = await prisma.restaurante.findUnique({
        where: { id: restauranteId },
        select: { google_place_id: true },
    });

    if (!local?.google_place_id) {
        return { estado: 'OMITIDO', detalle: 'El local no está en Google Maps' };
    }

    const resumen = await obtenerResumenLugar(local.google_place_id);
    if (!resumen) {
        return { estado: 'OMITIDO', detalle: 'Google ya no reconoce este local' };
    }

    await prisma.restaurante.update({
        where: { id: restauranteId },
        data: { datos_google_leidos_en: new Date() },
    });

    const detalle = resumen.valoracion
        ? `${resumen.numResenas ?? 0} reseñas en Google, ${resumen.valoracion} de media`
        : 'Local encontrado en Google, sin reseñas todavía';
    return { estado: 'HECHO', detalle };
}
