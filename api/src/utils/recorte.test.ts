import assert from 'node:assert/strict';
import { test } from 'node:test';
import sharp from 'sharp';
import { recortarDiapositiva } from './recorte.js';

// Una imagen cualquiera de 800×600, en horizontal
async function imagenDePrueba(): Promise<Buffer> {
    return sharp({ create: { width: 800, height: 600, channels: 3, background: { r: 200, g: 120, b: 40 } } }).jpeg().toBuffer();
}

test('el carrusel sale en JPEG de 1080×1350', async () => {
    const jpeg = await recortarDiapositiva(await imagenDePrueba(), 'CARRUSEL');
    const info = await sharp(jpeg).metadata();
    assert.equal(info.format, 'jpeg');
    assert.equal(info.width, 1080);
    assert.equal(info.height, 1350);
});

test('la historia sale de 1080×1920', async () => {
    const jpeg = await recortarDiapositiva(await imagenDePrueba(), 'HISTORIA');
    const info = await sharp(jpeg).metadata();
    assert.equal(info.width, 1080);
    assert.equal(info.height, 1920);
});
