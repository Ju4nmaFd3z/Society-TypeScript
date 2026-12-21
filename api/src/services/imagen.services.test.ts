import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';
import { ErrorApi } from '../utils/error-api.js';
import type { LlamadaGemini } from './gemini.services.js';
import { generarImagen } from './imagen.services.js';

// Estos tests no llaman a internet: se sustituye fetch por una función falsa
const fetchReal = globalThis.fetch;
const foto = Buffer.from('foto');

afterEach(() => {
    globalThis.fetch = fetchReal;
});

function simular(cuerpo: object, estado = 200) {
    globalThis.fetch = (async () => new Response(JSON.stringify(cuerpo), { status: estado })) as typeof fetch;
}

test('devuelve la última imagen que no es razonamiento', async () => {
    simular({
        candidates: [{
            content: {
                parts: [
                    { thought: true, inlineData: { data: Buffer.from('borrador').toString('base64') } },
                    { inlineData: { mimeType: 'image/png', data: Buffer.from('final').toString('base64') } },
                ],
            },
        }],
    });
    const llamadas: LlamadaGemini[] = [];
    const imagen = await generarImagen('warm light', foto, 'image/jpeg', llamadas);
    assert.equal(imagen.toString(), 'final');
    assert.equal(llamadas.length, 1);
    assert.equal(llamadas[0].valida, true);
});

test('una imagen bloqueada por sus normas es MODERACION y no se reintenta', async () => {
    simular({ candidates: [{ finishReason: 'IMAGE_SAFETY', content: { parts: [] } }] });
    const llamadas: LlamadaGemini[] = [];
    await assert.rejects(generarImagen('x', foto, 'image/jpeg', llamadas), (e) => {
        return e instanceof ErrorApi && e.code === 'MODERACION' && !e.retryable;
    });
    assert.equal(llamadas[0].valida, false);
});

test('un 503 de Google se puede reintentar', async () => {
    simular({ error: { message: 'high demand' } }, 503);
    await assert.rejects(generarImagen('x', foto, 'image/jpeg', []), (e) => {
        return e instanceof ErrorApi && e.code === 'PROVEEDOR_NO_DISPONIBLE' && e.retryable;
    });
});

test('un 429 es LIMITE_ALCANZADO', async () => {
    simular({ error: { message: 'quota' } }, 429);
    await assert.rejects(generarImagen('x', foto, 'image/jpeg', []), (e) => {
        return e instanceof ErrorApi && e.code === 'LIMITE_ALCANZADO';
    });
});
