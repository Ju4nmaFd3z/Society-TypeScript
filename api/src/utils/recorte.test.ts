import assert from 'node:assert/strict';
import { test } from 'node:test';
import sharp from 'sharp';
import { componerDiapositiva } from './plantilla.js';

// Una foto cualquiera de 800×600, en horizontal, como las que sube el dueño
async function fotoDePrueba(): Promise<Buffer> {
    return sharp({ create: { width: 800, height: 600, channels: 3, background: { r: 200, g: 120, b: 40 } } }).jpeg().toBuffer();
}

test('el carrusel sale en JPEG de 1080×1350', async () => {
    const jpeg = await componerDiapositiva(await fotoDePrueba(), 'Boquerones del día', 'CARRUSEL');
    const info = await sharp(jpeg).metadata();
    assert.equal(info.format, 'jpeg');
    assert.equal(info.width, 1080);
    assert.equal(info.height, 1350);
});

test('la historia sale de 1080×1920', async () => {
    const jpeg = await componerDiapositiva(await fotoDePrueba(), 'Terraza en Málaga', 'HISTORIA');
    const info = await sharp(jpeg).metadata();
    assert.equal(info.width, 1080);
    assert.equal(info.height, 1920);
});

test('el texto oscurece la parte de abajo y deja igual la de arriba', async () => {
    const foto = await fotoDePrueba();
    const sinTexto = await componerDiapositiva(foto, '', 'CARRUSEL');
    const conTexto = await componerDiapositiva(foto, 'Ven este viernes & pruébalos <ya>', 'CARRUSEL');

    // Brillo medio de una franja de la imagen
    async function brillo(jpeg: Buffer, top: number) {
        // stats() mira la imagen entera: primero se recorta a un buffer aparte
        const trozo = await sharp(jpeg).extract({ left: 0, top, width: 1080, height: 50 }).toBuffer();
        const datos = await sharp(trozo).stats();
        return datos.channels[0].mean;
    }
    assert.ok(Math.abs((await brillo(sinTexto, 0)) - (await brillo(conTexto, 0))) < 5);
    assert.ok((await brillo(conTexto, 1290)) < (await brillo(sinTexto, 1290)) - 40);
});
