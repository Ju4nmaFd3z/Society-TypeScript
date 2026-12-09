import { Router } from 'express';
import { crear, listar } from '../controllers/referencias.controller.js';
import { requiereAuth } from '../middlewares/requiere-auth.js';

// Referencias estéticas (S05 y S07). Privadas: requiereAuth va delante.
const router = Router();

router.get('/referencias-esteticas', requiereAuth, listar);
router.post('/referencias-esteticas', requiereAuth, crear);

export default router;
