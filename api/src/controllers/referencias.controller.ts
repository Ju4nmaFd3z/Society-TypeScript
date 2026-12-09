import type { Request, Response } from 'express';
import { crearReferencia, listarReferencias } from '../services/referencias.services.js';
import { referenciaNueva } from '../validaciones/recursos.validaciones.js';
import { ErrorApi } from '../utils/error-api.js';

// GET /referencias-esteticas
export async function listar(req: Request, res: Response) {
    res.status(200).json(await listarReferencias(req.userId!));
}

// POST /referencias-esteticas
// Body {storagePath, titulo}
export async function crear(req: Request, res: Response) {
    const resultado = referenciaNueva.safeParse(req.body);
    if (!resultado.success) {
        throw new ErrorApi(400, 'VALIDACION', resultado.error.issues[0].message);
    }
    res.status(201).json(await crearReferencia(req.userId!, resultado.data));
}
