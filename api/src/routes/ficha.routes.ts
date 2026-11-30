import { Router } from 'express';
import { cambiar, obtener } from '../controllers/ficha.controller.js';
import { requiereAuth } from '../middlewares/requiere-auth.js';

// Rutas de la ficha del local (S04). Privadas: requiereAuth va delante.
const router = Router();

router.get('/restaurantes/:id/ficha', requiereAuth, obtener);
router.patch('/restaurantes/:id/ficha', requiereAuth, cambiar);

export default router;
