import sharp from 'sharp';

// Deja la imagen que diseña Nano Banana 3 a la medida exacta de Instagram

// Medidas de Instagram: carrusel 4:5 y historia 9:16
export const MEDIDAS = {
    CARRUSEL: { ancho: 1080, alto: 1350 },
    HISTORIA: { ancho: 1080, alto: 1920 },
};

export type Formato = keyof typeof MEDIDAS;

// Devuelve un JPEG de las medidas del formato
export async function recortarDiapositiva(imagen: Buffer, formato: Formato): Promise<Buffer> {
    const { ancho, alto } = MEDIDAS[formato];

    // cover: llena todo el lienzo y recorta lo que sobra, sin deformar
    return sharp(imagen).rotate().resize(ancho, alto, { fit: 'cover' }).jpeg({ quality: 88 }).toBuffer();
}
