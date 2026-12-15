import { Router } from 'express';
import keuanganRoutes from './b.keuangan';
import masterRoutes from './b.master';

const router = Router();

router.use(masterRoutes);
router.use(keuanganRoutes);

export default router;
