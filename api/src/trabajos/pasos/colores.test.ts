import assert from 'node:assert/strict';
import { test } from 'node:test';
import { analizarCss } from './colores.js';

test('los colores de las variables pesan más que los de un párrafo', () => {
    const css = ':root{--marca:#C0392B} p{color:#2E86C1} p{color:#2E86C1}';
    const { colores } = analizarCss(css);
    assert.equal(colores[0].hex, '#C0392B'); // 10 puntos contra 2
});

test('blancos, negros y grises no cuentan como colores de marca', () => {
    const { colores, hayColoresGrises } = analizarCss('body{color:#111;background:#fff} a{color:#888}');
    assert.equal(colores.length, 0);
    assert.equal(hayColoresGrises, true);
});

test('los colores de ejemplo de WordPress se ignoran', () => {
    const { colores } = analizarCss(':root{--wp--preset--color--vivid-red:#CF2E2E} .btn{background:#8E44AD}');
    assert.deepEqual(colores.map((c) => c.hex), ['#8E44AD']);
});

test('lee la tipografía de los títulos y del texto', () => {
    const { titulos, texto } = analizarCss('h1{font-family:"Playfair Display",serif} body{font-family:Lato,sans-serif}');
    assert.equal(titulos, 'Playfair Display');
    assert.equal(texto, 'Lato');
});
