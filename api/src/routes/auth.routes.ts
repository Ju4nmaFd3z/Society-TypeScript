import { Router } from 'express';
import { renovar, crearCuenta, acceder } from '../controllers/auth.controller.js';

// Rutas de /auth. Son públicas: aquí es donde se consigue el token.
const router = Router();

router.post('/auth/registro', crearCuenta);
router.post('/auth/acceso', acceder);
router.post('/auth/refresco', renovar);

export default router;
