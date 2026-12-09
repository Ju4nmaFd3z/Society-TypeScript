import assert from 'node:assert/strict';
import { test } from 'node:test';
import { listadoRecursos, recursoNuevo, referenciaNueva, subida } from './recursos.validaciones.js';

const ruta = '11111111-1111-4111-8111-111111111111/22222222-2222-4222-8222-222222222222.jpg';

const foto = {
    storagePath: ruta,
    mime: 'image/jpeg',
    ancho: 1080,
    alto: 1350,
    bytes: 250000,
    sha256: 'a'.repeat(64),
    procedencia: 'GALERIA',
    derechosAceptados: true,
};

test('la subida solo admite JPEG o PNG', () => {
    assert.equal(subida.safeParse({ destino: 'RECURSO', mime: 'image/jpeg' }).success, true);
    assert.equal(subida.safeParse({ destino: 'RECURSO', mime: 'image/gif' }).success, false);
});

test('una foto correcta pasa la validación', () => {
    assert.equal(recursoNuevo.safeParse(foto).success, true);
});

test('una foto de más de 10 MB no se acepta', () => {
    assert.equal(recursoNuevo.safeParse({ ...foto, bytes: 10 * 1024 * 1024 + 1 }).success, false);
});

test('sin la casilla de derechos no se acepta', () => {
    assert.equal(recursoNuevo.safeParse({ ...foto, derechosAceptados: false }).success, false);
});

test('la ruta tiene que ser la de la subida, sin carpetas raras', () => {
    assert.equal(recursoNuevo.safeParse({ ...foto, storagePath: '../otro/foto.jpg' }).success, false);
});

test('un campo desconocido da error', () => {
    assert.equal(recursoNuevo.safeParse({ ...foto, restauranteId: 'x' }).success, false);
});

test('el listado convierte el texto en número y pone valores por defecto', () => {
    assert.deepEqual(listadoRecursos.parse({}), { pagina: 1, tamano: 20 });
    assert.deepEqual(listadoRecursos.parse({ pagina: '2', tamano: '5' }), { pagina: 2, tamano: 5 });
    assert.equal(listadoRecursos.safeParse({ tamano: '51' }).success, false);
});

test('la referencia necesita un título de 1 a 60 caracteres', () => {
    assert.equal(referenciaNueva.safeParse({ storagePath: ruta, titulo: 'Bodegón' }).success, true);
    assert.equal(referenciaNueva.safeParse({ storagePath: ruta, titulo: '   ' }).success, false);
    assert.equal(referenciaNueva.safeParse({ storagePath: ruta, titulo: 'x'.repeat(61) }).success, false);
});
