import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';
import { prisma } from '../../db/prisma.js';
import { pasoInstagram } from './instagram.js';

// La base de datos se sustituye por una falsa que devuelve el canal que le digamos
const buscarReal = prisma.canal.findFirst;
afterEach(() => {
    prisma.canal.findFirst = buscarReal;
});
function canalEncontrado(valor: string | null) {
    prisma.canal.findFirst = (async () => (valor ? { valor } : null)) as unknown as typeof prisma.canal.findFirst;
}

test('con el @ del local conocido, el paso queda hecho', async () => {
    canalEncontrado('@casalucio');
    const resultado = await pasoInstagram('local-1');
    assert.equal(resultado.estado, 'HECHO');
    assert.match(resultado.detalle ?? '', /@casalucio/);
});

test('sin @, el paso se omite', async () => {
    canalEncontrado(null);
    assert.equal((await pasoInstagram('local-1')).estado, 'OMITIDO');
});
