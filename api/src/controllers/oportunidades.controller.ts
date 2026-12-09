import type { Request, Response } from 'express';
import { cambiarOportunidad, listarOportunidades, obtenerOportunidad } from '../services/oportunidades.services.js';
import { cambioOportunidad, filtroOportunidades } from '../validaciones/oportunidades.validaciones.js';
import { leerIdRuta } from '../validaciones/comun.validaciones.js';
import { ErrorApi } from '../utils/error-api.js';

// GET /restaurantes/{id}/oportunidades?estado=NUEVA,GUARDADA
export async function listar(req: Request, res: Response) {
    const restauranteId = leerIdRuta(req, 'No existe ese local');

    const filtro = filtroOportunidades.safeParse(req.query);
    if (!filtro.success) {
        throw new ErrorApi(400, 'VALIDACION', filtro.error.issues[0].message);
    }

    res.status(200).json(await listarOportunidades(req.userId!, restauranteId, filtro.data.estado));
}

// GET /oportunidades/{id}
export async function obtener(req: Request, res: Response) {
    const id = leerIdRuta(req, 'No existe esa oportunidad');
    res.status(200).json(await obtenerOportunidad(req.userId!, id));
}

// PATCH /oportunidades/{id}
// Body {estado: GUARDADA | DESCARTADA}
export async function cambiar(req: Request, res: Response) {
    const id = leerIdRuta(req, 'No existe esa oportunidad');

    const resultado = cambioOportunidad.safeParse(req.body);
    if (!resultado.success) {
        throw new ErrorApi(400, 'VALIDACION', resultado.error.issues[0].message);
    }

    res.status(200).json(await cambiarOportunidad(req.userId!, id, resultado.data));
}
