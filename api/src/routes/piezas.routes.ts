import { Router } from 'express';
import { crear, generar } from '../controllers/piezas.controller.js';
import { requiereAuth } from '../middlewares/requiere-auth.js';

// Rutas de las piezas (S08). Privadas: requiereAuth va delante.
const router = Router();

router.post('/piezas', requiereAuth, crear);
router.post('/piezas/:id/generar', requiereAuth, generar);

export default router;
