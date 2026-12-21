import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fotoDeLaDiapositiva, numeroDeDiapositivas } from './diapositivas.js';

test('un carrusel con una o dos fotos sigue teniendo 3 diapositivas', () => {
    assert.equal(numeroDeDiapositivas('CARRUSEL', 1), 3);
    assert.equal(numeroDeDiapositivas('CARRUSEL', 2), 3);
    assert.equal(numeroDeDiapositivas('CARRUSEL', 5), 5);
});

test('una historia tiene una pantalla por foto', () => {
    assert.equal(numeroDeDiapositivas('HISTORIA', 1), 1);
    assert.equal(numeroDeDiapositivas('HISTORIA', 3), 3);
});

test('las fotos se repiten en orden cuando faltan', () => {
    assert.deepEqual([1, 2, 3].map((orden) => fotoDeLaDiapositiva(orden, 1)), [1, 1, 1]);
    assert.deepEqual([1, 2, 3].map((orden) => fotoDeLaDiapositiva(orden, 2)), [1, 2, 1]);
    assert.deepEqual([1, 2, 3, 4].map((orden) => fotoDeLaDiapositiva(orden, 4)), [1, 2, 3, 4]);
});
