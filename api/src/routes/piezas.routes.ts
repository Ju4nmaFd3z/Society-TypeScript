import { Router } from 'express';
import { crear, generar, listar, obtener, regenerar } from '../controllers/piezas.controller.js';
import { requiereAuth } from '../middlewares/requiere-auth.js';

// Rutas de las piezas (S05, S08 y S09). Privadas: requiereAuth va delante.
const router = Router();

router.get('/piezas', requiereAuth, listar);
router.post('/piezas', requiereAuth, crear);
router.get('/piezas/:id', requiereAuth, obtener);
router.post('/piezas/:id/generar', requiereAuth, generar);
router.post('/piezas/:id/diapositivas/:n/regenerar', requiereAuth, regenerar);

export default router;
