import type { Request, Response } from 'express';
import { crearRecurso, listarRecursos, pedirSubida } from '../services/recursos.services.js';
import { listadoRecursos, recursoNuevo, subida } from '../validaciones/recursos.validaciones.js';
import { ErrorApi } from '../utils/error-api.js';

// POST /recursos/subida
// Body {destino, mime}
export async function subir(req: Request, res: Response) {
    const resultado = subida.safeParse(req.body);
    if (!resultado.success) {
        throw new ErrorApi(400, 'VALIDACION', resultado.error.issues[0].message);
    }
    res.status(201).json(await pedirSubida(req.userId!, resultado.data));
}

// POST /recursos
// Body {storagePath, mime, ancho, alto, bytes, sha256, procedencia, derechosAceptados}
export async function crear(req: Request, res: Response) {
    const resultado = recursoNuevo.safeParse(req.body);
    if (!resultado.success) {
        throw new ErrorApi(400, 'VALIDACION', resultado.error.issues[0].message);
    }
    const { recurso, nuevo } = await crearRecurso(req.userId!, resultado.data);
    // 201 si es una foto nueva; 200 si ya estaba subida
    res.status(nuevo ? 201 : 200).json(recurso);
}

// GET /recursos?naturaleza=&pagina=&tamano=
export async function listar(req: Request, res: Response) {
    const resultado = listadoRecursos.safeParse(req.query);
    if (!resultado.success) {
        throw new ErrorApi(400, 'VALIDACION', resultado.error.issues[0].message);
    }
    res.status(200).json(await listarRecursos(req.userId!, resultado.data));
}
