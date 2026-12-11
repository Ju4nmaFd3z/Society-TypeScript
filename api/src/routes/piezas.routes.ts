import { Router } from 'express';
import { crear, generar, listar } from '../controllers/piezas.controller.js';
import { requiereAuth } from '../middlewares/requiere-auth.js';

// Rutas de las piezas (S05 y S08). Privadas: requiereAuth va delante.
const router = Router();

router.get('/piezas', requiereAuth, listar);
router.post('/piezas', requiereAuth, crear);
router.post('/piezas/:id/generar', requiereAuth, generar);

export default router;
