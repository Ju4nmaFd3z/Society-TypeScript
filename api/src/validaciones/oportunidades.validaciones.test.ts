import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cambioOportunidad, filtroOportunidades } from './oportunidades.validaciones.js';

test('sin ?estado devuelve las nuevas y las guardadas', () => {
    assert.deepEqual(filtroOportunidades.parse({}).estado, ['NUEVA', 'GUARDADA']);
});

test('?estado acepta varios estados separados por comas', () => {
    assert.deepEqual(filtroOportunidades.parse({ estado: 'DESCARTADA, CONVERTIDA' }).estado, ['DESCARTADA', 'CONVERTIDA']);
});

test('?estado con un estado que no existe da error', () => {
    assert.equal(filtroOportunidades.safeParse({ estado: 'NUEVA,BORRADA' }).success, false);
});

test('?estado vacío da error', () => {
    assert.equal(filtroOportunidades.safeParse({ estado: ',' }).success, false);
});

test('el cambio solo acepta GUARDADA o DESCARTADA', () => {
    assert.equal(cambioOportunidad.safeParse({ estado: 'GUARDADA' }).success, true);
    assert.equal(cambioOportunidad.safeParse({ estado: 'CONVERTIDA' }).success, false);
    assert.equal(cambioOportunidad.safeParse({ estado: 'NUEVA' }).success, false);
});

test('el cambio no acepta campos de más', () => {
    assert.equal(cambioOportunidad.safeParse({ estado: 'GUARDADA', titulo: 'Otro' }).success, false);
});
