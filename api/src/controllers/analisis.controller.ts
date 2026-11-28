import type { Request, Response } from 'express';
import { lanzarAnalisis } from '../services/analisis.services.js';
import { idRuta } from '../validaciones/comun.validaciones.js';
import { ErrorApi } from '../utils/error-api.js';

// POST /restaurantes/{id}/analisis
// Responde 202 (Accepted): el análisis queda en cola y se hace después.
export async function lanzar(req: Request, res: Response) {
    const id = idRuta.safeParse(req.params.id);
    if (!id.success) {
        throw new ErrorApi(404, 'NO_ENCONTRADO', 'No existe ese local');
    }

    const analisisId = await lanzarAnalisis(req.userId!, id.data);
    res.status(202).json({ analisisId });
}
