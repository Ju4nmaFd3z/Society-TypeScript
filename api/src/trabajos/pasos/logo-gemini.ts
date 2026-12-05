import { z } from 'zod';
import { geminiConfigurado, preguntarAGemini } from '../../utils/gemini.js';
import { descargar } from '../../utils/web-segura.js';

// Gemini no lee SVG: solo estos formatos de imagen
const FORMATOS_VALIDOS = /^image\/(png|jpeg|webp)/i;

const PREGUNTA = `Esta imagen es el logo de un restaurante.
Devuelve un JSON con:
- "colores": los colores de la marca que se ven en el logo, de más a menos importante,
  en formato #RRGGBB y como máximo 6. Ignora el blanco, el negro y los grises.
- "tipografia": el nombre de la tipografía de Google Fonts que más se parece a la letra del logo
  (por ejemplo "Playfair Display"). Si el logo no tiene letras, no pongas este campo.`;

const RESPUESTA = z.object({
    colores: z.array(z.string().regex(/^#[0-9a-fA-F]{6}$/)).max(6),
    tipografia: z.string().max(60).optional(),
});

export interface DatosDelLogo {
    colores: string[];
    tipografia?: string;
}

// Mira el logo con Gemini y saca sus colores y una letra parecida.
// Devuelve null si no se puede (no hay clave, el logo no es una imagen válida...):
// en ese caso el paso sigue sin esta ayuda.
export async function leerLogoConGemini(urlLogo: string): Promise<DatosDelLogo | null> {
    if (!geminiConfigurado()) {
        return null;
    }

    const logo = await descargar(urlLogo);
    if (logo.estado !== 200 || logo.truncado || !FORMATOS_VALIDOS.test(logo.tipo)) {
        return null;
    }

    // El tipo puede venir como «image/png; charset=...»: a Gemini solo le vale «image/png»
    const formato = logo.tipo.split(';')[0];
    const respuesta = await preguntarAGemini(PREGUNTA, RESPUESTA, { tipo: formato, datos: logo.cuerpo });

    // Todos en mayúsculas (#AABBCC, como los de la web) y sin repetir
    const colores: string[] = [];
    for (const color of respuesta.colores) {
        const enMayusculas = color.toUpperCase();
        if (!colores.includes(enMayusculas)) {
            colores.push(enMayusculas);
        }
    }
    return { colores, tipografia: respuesta.tipografia };
}
