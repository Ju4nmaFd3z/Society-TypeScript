import { Router } from 'express';
import { cambiar, listar, obtener } from '../controllers/oportunidades.controller.js';
import { requiereAuth } from '../middlewares/requiere-auth.js';

// Rutas de las oportunidades de campaña (S05 y S11). Privadas: requiereAuth va delante.
const router = Router();

router.get('/restaurantes/:id/oportunidades', requiereAuth, listar);
router.get('/oportunidades/:id', requiereAuth, obtener);
router.patch('/oportunidades/:id', requiereAuth, cambiar);

export default router;
