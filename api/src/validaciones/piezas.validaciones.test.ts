import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cambioDiapositiva, listadoPiezas, posicionDiapositiva } from './piezas.validaciones.js';

test('las piezas recientes aceptan un tamaño de cinco en la primera página', () => {
    assert.deepEqual(listadoPiezas.parse({ tamano: '5' }), { pagina: 1, tamano: 5 });
});

test('la paginación de piezas rechaza tamaños fuera de rango y parámetros repetidos', () => {
    for (const consulta of [{ tamano: '0' }, { tamano: '51' }, { pagina: '1.5' }, { pagina: ['1', '2'] }]) {
        assert.equal(listadoPiezas.safeParse(consulta).success, false);
    }
});

test('un cambio de diapositiva pide entre 3 y 300 caracteres', () => {
    assert.deepEqual(cambioDiapositiva.parse({ comentario: '  más luz  ' }), { comentario: 'más luz' });
    for (const cuerpo of [{}, { comentario: 'ok' }, { comentario: 'x'.repeat(301) }, { comentario: 'vale', otro: 1 }]) {
        assert.equal(cambioDiapositiva.safeParse(cuerpo).success, false);
    }
});

test('la posición de la diapositiva va de 1 a 5', () => {
    assert.equal(posicionDiapositiva.parse('3'), 3);
    for (const n of ['0', '6', '1.5', 'a']) {
        assert.equal(posicionDiapositiva.safeParse(n).success, false);
    }
});
