import { Router } from 'express';
import { ROLE } from '../constants';
import { authenticate } from '../middlewares/authenticate';
import { authorize } from '../middlewares/authorize';
import aRoutes from './a.routes';
import bRoutes from './b.routes';
import cRoutes from './c.routes';
import optionsRoutes from './options';

const router = Router();
const smbdRouter = Router();

smbdRouter.use(optionsRoutes);
smbdRouter.use(aRoutes);
smbdRouter.use(bRoutes);
smbdRouter.use(cRoutes);

router.use('/smbd', authenticate, authorize(ROLE.SUPERADMIN), smbdRouter);

export default router;