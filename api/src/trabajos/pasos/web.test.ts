import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as cheerio from 'cheerio';
import { contactosDe, cssPropios, fuentesDeGoogle, textoDeLaPagina, urlAbsoluta } from './web.js';

const PAGINA = 'https://bar.es/carta';

test('urlAbsoluta completa los enlaces relativos y descarta los vacíos', () => {
    assert.equal(urlAbsoluta('/logo.png', PAGINA), 'https://bar.es/logo.png');
    assert.equal(urlAbsoluta(undefined, PAGINA), undefined);
});

test('textoDeLaPagina junta título y encabezados sin repetidos', () => {
    const $ = cheerio.load('<title>Bar Sol</title><h1>Bar Sol</h1><h2>  Tapas   ricas </h2>');
    assert.equal(textoDeLaPagina($), 'Bar Sol\nTapas ricas');
});

test('contactosDe encuentra redes, teléfono y WhatsApp', () => {
    const $ = cheerio.load(`
        <a href="https://www.instagram.com/bar.sol/">ig</a>
        <a href="https://www.instagram.com/p/abc/">post</a>
        <a href="https://tiktok.com/@barsol">tt</a>
        <a href="tel:+34 600 111 222">tel</a>
        <a href="https://wa.me/34600111222">wa</a>`);
    assert.deepEqual(contactosDe($, PAGINA), {
        instagram: 'bar.sol',
        tiktok: 'barsol',
        telefono: '+34 600 111 222',
        whatsapp: '+34600111222',
    });
});

test('cssPropios quita librerías y pone primero los del diseño', () => {
    const hojas = ['https://bar.es/otro.css', 'https://bar.es/bootstrap.css', 'https://bar.es/style.css'];
    assert.deepEqual(cssPropios(hojas), ['https://bar.es/style.css', 'https://bar.es/otro.css']);
});

test('fuentesDeGoogle saca los nombres sin repetir', () => {
    const hojas = ['https://fonts.googleapis.com/css?family=Playfair+Display:700|Lato&family=Lato'];
    assert.deepEqual(fuentesDeGoogle(hojas), ['Playfair Display', 'Lato']);
});
