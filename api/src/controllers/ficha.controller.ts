import type { Request, Response } from 'express';
import { cambiarFicha, obtenerFicha } from '../services/ficha.services.js';
import { cambioFicha } from '../validaciones/ficha.validaciones.js';
import { leerIdRuta } from '../validaciones/comun.validaciones.js';
import { ErrorApi } from '../utils/error-api.js';

// GET /restaurantes/{id}/ficha
// La ficha de S04 con el origen de cada campo y su version.
export async function obtener(req: Request, res: Response) {
    const id = leerIdRuta(req, 'No existe ese local');
    const ficha = await obtenerFicha(req.userId!, id);
    res.status(200).json(ficha);
}

// PATCH /restaurantes/{id}/ficha
// Body {version, nombre?, descripcionCorta?, tonos?, fraseEjemplo?, confirmada?}
export async function cambiar(req: Request, res: Response) {
    const id = leerIdRuta(req, 'No existe ese local');

    const resultado = cambioFicha.safeParse(req.body);
    // Se devuelve el primer fallo, que es el que el usuario tiene que corregir
    if (!resultado.success) {
        throw new ErrorApi(400, 'VALIDACION', resultado.error.issues[0].message);
    }

    const ficha = await cambiarFicha(req.userId!, id, resultado.data);
    res.status(200).json(ficha);
}
