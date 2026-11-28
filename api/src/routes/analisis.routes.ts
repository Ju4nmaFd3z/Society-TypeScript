import { Router } from 'express';
import { lanzar } from '../controllers/analisis.controller.js';
import { requiereAuth } from '../middlewares/requiere-auth.js';

// Rutas del análisis del local. Privadas: requiereAuth va delante.
// GET /analisis/{id} y cancelar llegan con SOCIETY-70.
const router = Router();

router.post('/restaurantes/:id/analisis', requiereAuth, lanzar);

export default router;
