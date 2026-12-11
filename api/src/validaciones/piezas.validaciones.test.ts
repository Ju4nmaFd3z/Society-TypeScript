import { test } from 'node:test';
import assert from 'node:assert/strict';
import { listadoPiezas } from './piezas.validaciones.js';

test('las piezas recientes aceptan un tamaño de cinco en la primera página', () => {
    assert.deepEqual(listadoPiezas.parse({ tamano: '5' }), { pagina: 1, tamano: 5 });
});

test('la paginación de piezas rechaza tamaños fuera de rango y parámetros repetidos', () => {
    for (const consulta of [{ tamano: '0' }, { tamano: '51' }, { pagina: '1.5' }, { pagina: ['1', '2'] }]) {
        assert.equal(listadoPiezas.safeParse(consulta).success, false);
    }
});
