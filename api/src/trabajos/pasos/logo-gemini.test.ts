import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';
import { leerLogoConGemini } from './logo-gemini.js';

// Estos tests no llaman a internet: se sustituye fetch por una función falsa
const fetchReal = globalThis.fetch;
const logoPng = new Uint8Array([137, 80, 78, 71]);

afterEach(() => {
    globalThis.fetch = fetchReal;
    delete process.env.GEMINI_API_KEY;
});

// Simula que el logo se descarga bien y que Gemini contesta con este texto
function simular(textoDeGemini: string, estadoGemini = 200) {
    globalThis.fetch = (async (url: string | URL | Request) => {
        if (String(url).includes('generativelanguage')) {
            const cuerpo = { candidates: [{ content: { parts: [{ text: textoDeGemini }] } }] };
            return new Response(JSON.stringify(cuerpo), { status: estadoGemini });
        }
        return new Response(logoPng, { status: 200, headers: { 'content-type': 'image/png' } });
    }) as typeof fetch;
}

test('sin clave de Gemini no hace nada', async () => {
    assert.equal(await leerLogoConGemini('https://1.1.1.1/logo.png'), null);
});

test('devuelve los colores y la letra que dice Gemini', async () => {
    process.env.GEMINI_API_KEY = 'prueba';
    simular('{"colores":["#c0392b","#C0392B","#2e86c1"],"tipografia":"Playfair Display"}');

    const datos = await leerLogoConGemini('https://1.1.1.1/logo.png');
    assert.deepEqual(datos, { colores: ['#C0392B', '#2E86C1'], tipografia: 'Playfair Display' });
});

test('una respuesta con la forma equivocada lanza error (el trabajo reintenta)', async () => {
    process.env.GEMINI_API_KEY = 'prueba';
    simular('{"colores":["rojo"]}');

    await assert.rejects(() => leerLogoConGemini('https://1.1.1.1/logo.png'));
});

test('si Gemini falla (por ejemplo un 429) lanza error', async () => {
    process.env.GEMINI_API_KEY = 'prueba';
    simular('{}', 429);

    await assert.rejects(() => leerLogoConGemini('https://1.1.1.1/logo.png'), /429/);
});
