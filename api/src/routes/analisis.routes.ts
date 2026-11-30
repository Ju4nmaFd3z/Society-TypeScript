import { Router } from 'express';
import { cancelar, lanzar, obtener } from '../controllers/analisis.controller.js';
import { requiereAuth } from '../middlewares/requiere-auth.js';

// Rutas del análisis del local. Privadas: requiereAuth va delante.
const router = Router();

router.post('/restaurantes/:id/analisis', requiereAuth, lanzar);
router.get('/analisis/:id', requiereAuth, obtener);
router.post('/analisis/:id/cancelar', requiereAuth, cancelar);

export default router;
