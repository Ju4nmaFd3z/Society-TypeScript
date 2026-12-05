import assert from 'node:assert/strict';
import { test } from 'node:test';
import { descargar } from './web-segura.js';

// Direcciones que nunca se deben leer: se rechazan antes de hacer ninguna petición
const PROHIBIDAS = [
    'http://127.0.0.1',
    'http://localhost',
    'http://169.254.169.254/latest/meta-data',
    'http://192.168.1.1',
    'http://[::1]',
    'http://[::ffff:10.0.0.1]',
    'ftp://ejemplo.com/archivo',
    'file:///etc/passwd',
];

for (const direccion of PROHIBIDAS) {
    test(`no descarga ${direccion}`, async () => {
        await assert.rejects(() => descargar(direccion));
    });
}
