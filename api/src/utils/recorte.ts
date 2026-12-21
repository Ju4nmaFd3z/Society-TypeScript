import path from 'node:path';
import sharp from 'sharp';

// Compone la imagen final de una diapositiva: la imagen (de la IA o la foto real)
// recortada a la medida de Instagram y, si hay texto, una franja oscura abajo con él.
// Con la foto real es la plantilla de respaldo (D-35). La de la IA ya trae el texto
// escrito, así que llega sin texto y solo se recorta.

// Medidas de Instagram: carrusel 4:5 y historia 9:16
export const MEDIDAS = {
    CARRUSEL: { ancho: 1080, alto: 1350 },
    HISTORIA: { ancho: 1080, alto: 1920 },
};

export type Formato = keyof typeof MEDIDAS;

// La letra de la marca va en el repositorio: en Vercel no hay fuentes instaladas.
// vercel.json la incluye en la función (includeFiles); la ruta parte de la carpeta api
const FUENTE = path.join(process.cwd(), 'assets', 'fuentes', 'nunito_extrabold.ttf');

const MARGEN = 80;

// Pango interpreta < > & como etiquetas: hay que escaparlos
function escapar(texto: string): string {
    return texto.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

// Devuelve un JPEG de las medidas del formato
export async function componerDiapositiva(imagen: Buffer, texto: string, formato: Formato): Promise<Buffer> {
    const { ancho, alto } = MEDIDAS[formato];

    // cover: llena todo el lienzo y recorta lo que sobra, sin deformar
    const fondo = await sharp(imagen).rotate().resize(ancho, alto, { fit: 'cover' }).toBuffer();

    const limpio = texto.trim();
    if (!limpio) {
        return sharp(fondo).jpeg({ quality: 88 }).toBuffer();
    }

    // El texto en blanco, centrado y partido en líneas para que quepa con margen
    const capaTexto = await sharp({
        text: {
            text: `<span foreground="white">${escapar(limpio)}</span>`,
            font: 'Nunito ExtraBold 64',
            fontfile: FUENTE,
            width: ancho - MARGEN * 2,
            align: 'centre',
            wrap: 'word',
            rgba: true,
            dpi: 72,
        },
    }).png().toBuffer({ resolveWithObject: true });

    // Franja negra semitransparente detrás del texto, para que se lea sobre cualquier foto
    const altoFranja = capaTexto.info.height + MARGEN * 2;
    const franja = await sharp({
        create: { width: ancho, height: altoFranja, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0.55 } },
    }).png().toBuffer();

    const arribaFranja = alto - altoFranja;
    return sharp(fondo)
        .composite([
            { input: franja, top: arribaFranja, left: 0 },
            {
                input: capaTexto.data,
                top: arribaFranja + MARGEN,
                left: Math.round((ancho - capaTexto.info.width) / 2),
            },
        ])
        .jpeg({ quality: 88 })
        .toBuffer();
}
