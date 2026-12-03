import type { ResultadoPaso } from './tipos.js';

// Paso 3 [P1]: todavía no existe la conexión de cuentas de Instagram, así que
// siempre se omite. Cuando se pueda conectar la cuenta, se leerá aquí.
// El @ del local que se encuentra en su web ya lo guarda el paso 2 como canal.
export async function pasoInstagram(): Promise<ResultadoPaso> {
    return { estado: 'OMITIDO', detalle: 'La cuenta de Instagram no está conectada' };
}
