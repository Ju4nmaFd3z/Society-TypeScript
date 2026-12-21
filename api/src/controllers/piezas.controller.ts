import type { Request, Response } from 'express';
import { crearPieza, generarPieza, listarPiezas, obtenerPieza, regenerarDiapositiva } from '../services/piezas.services.js';
import { cambioDiapositiva, listadoPiezas, piezaNueva, posicionDiapositiva } from '../validaciones/piezas.validaciones.js';
import { leerIdRuta } from '../validaciones/comun.validaciones.js';
import { ErrorApi } from '../utils/error-api.js';

// GET /piezas
export async function listar(req: Request, res: Response) {
    const consulta = listadoPiezas.safeParse(req.query);
    if (!consulta.success) {
        throw new ErrorApi(400, 'VALIDACION', consulta.error.issues[0].message);
    }

    res.json(await listarPiezas(req.userId!, consulta.data));
}

// POST /piezas
export async function crear(req: Request, res: Response) {
    const resultado = piezaNueva.safeParse(req.body);
    if (!resultado.success) {
        throw new ErrorApi(400, 'VALIDACION', resultado.error.issues[0].message);
    }

    const pieza = await crearPieza(req.userId!, resultado.data);
    res.status(201).json(pieza);
}

// POST /piezas/{id}/generar
export async function generar(req: Request, res: Response) {
    const id = leerIdRuta(req, 'No existe esa pieza');
    const pieza = await generarPieza(req.userId!, id);
    res.status(202).json(pieza);
}

// GET /piezas/{id}
export async function obtener(req: Request, res: Response) {
    const id = leerIdRuta(req, 'No existe esa pieza');
    res.json(await obtenerPieza(req.userId!, id));
}

// POST /piezas/{id}/diapositivas/{n}/regenerar
export async function regenerar(req: Request, res: Response) {
    const id = leerIdRuta(req, 'No existe esa diapositiva');
    const posicion = posicionDiapositiva.safeParse(req.params.n);
    if (!posicion.success) {
        throw new ErrorApi(404, 'NO_ENCONTRADO', 'No existe esa diapositiva');
    }
    const cuerpo = cambioDiapositiva.safeParse(req.body);
    if (!cuerpo.success) {
        throw new ErrorApi(400, 'VALIDACION', cuerpo.error.issues[0].message);
    }

    const diapositiva = await regenerarDiapositiva(req.userId!, id, posicion.data, cuerpo.data.comentario);
    res.status(202).json(diapositiva);
}
