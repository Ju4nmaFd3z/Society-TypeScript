import { Router } from 'express';
import { crear, listar, subir } from '../controllers/recursos.controller.js';
import { requiereAuth } from '../middlewares/requiere-auth.js';

// Fotos del local (S08). Privadas: requiereAuth va delante.
const router = Router();

router.post('/recursos/subida', requiereAuth, subir);
router.post('/recursos', requiereAuth, crear);
router.get('/recursos', requiereAuth, listar);

export default router;
