import { Router } from 'express';
import asetRoutes from './c.aset';
import gudangRoutes from './c.gudang';
import masterRoutes from './c.master';

const router = Router();

router.use(masterRoutes);
router.use(gudangRoutes);
router.use(asetRoutes);

export default router;
