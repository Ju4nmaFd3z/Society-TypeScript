import { Router } from 'express';
import saludRoutes from './salud.routes.js';
import authRoutes from './auth.routes.js';
import placesRoutes from './places.routes.js';
import restaurantesRoutes from './restaurantes.routes.js';
import analisisRoutes from './analisis.routes.js';
import fichaRoutes from './ficha.routes.js';
import trabajosRoutes from './trabajos.routes.js';
import piezasRoutes from './piezas.routes.js';

// Reúne todas las rutas de la versión 1. app.ts las monta bajo /api/v1.
// Cada nuevo grupo (auth, restaurante...) se añade aquí con su propio router.
const router = Router();

router.use(saludRoutes);
router.use(authRoutes);
router.use(placesRoutes);
router.use(restaurantesRoutes);
router.use(analisisRoutes);
router.use(fichaRoutes);
router.use(trabajosRoutes);
router.use(piezasRoutes);

export default router;
