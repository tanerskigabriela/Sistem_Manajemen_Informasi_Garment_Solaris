import { Router } from 'express';
import dataRoutes from './a.data';
import jurnalRoutes from './a.jurnal';
import sdmRoutes from './a.sdm';

const router = Router();

router.use(dataRoutes);
router.use(sdmRoutes);
router.use(jurnalRoutes);

export default router;
