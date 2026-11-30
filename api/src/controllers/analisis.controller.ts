import type { Request, Response } from 'express';
import { cancelarAnalisis, lanzarAnalisis, obtenerAnalisis } from '../services/analisis.services.js';
import { idRuta } from '../validaciones/comun.validaciones.js';
import { ErrorApi } from '../utils/error-api.js';

// El :id de la ruta tiene que ser un uuid. Si no lo es, 404 como un id que no existe.
function leerId(req: Request, mensaje: string): string {
    const id = idRuta.safeParse(req.params.id);
    if (!id.success) {
        throw new ErrorApi(404, 'NO_ENCONTRADO', mensaje);
    }
    return id.data;
}

// POST /restaurantes/{id}/analisis
// Responde 202 (Accepted): el análisis queda en cola y se hace después.
export async function lanzar(req: Request, res: Response) {
    const id = leerId(req, 'No existe ese local');
    const analisisId = await lanzarAnalisis(req.userId!, id);
    res.status(202).json({ analisisId });
}

// GET /analisis/{id}
// Estado, pasos y tiempo restante. S03 la llama cada 3 s hasta un estado terminal.
export async function obtener(req: Request, res: Response) {
    const id = leerId(req, 'No existe ese análisis');
    const analisis = await obtenerAnalisis(req.userId!, id);
    res.status(200).json(analisis);
}

// POST /analisis/{id}/cancelar
// Devuelve el análisis ya cancelado (o tal cual, si ya había terminado).
export async function cancelar(req: Request, res: Response) {
    const id = leerId(req, 'No existe ese análisis');
    const analisis = await cancelarAnalisis(req.userId!, id);
    res.status(200).json(analisis);
}
