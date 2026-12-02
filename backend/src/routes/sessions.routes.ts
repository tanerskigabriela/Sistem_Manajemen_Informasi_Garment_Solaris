import { Router } from 'express';
import { ROLE } from '../constants';
import {
  listSessions,
  terminateSession,
} from '../controllers/sessions.controller';
import { authenticate } from '../middlewares/authenticate';
import { authorize } from '../middlewares/authorize';
import { validate } from '../middlewares/validate';
import {
  listSessionsQuerySchema,
  sessionIdParamsSchema,
} from '../schemas/sessions.schema';

const router = Router();

router.get(
  '/sessions',
  authenticate,
  authorize(ROLE.ADMIN),
  validate({ query: listSessionsQuerySchema }),
  listSessions,
);

router.post(
  '/sessions/:id/terminate',
  authenticate,
  authorize(ROLE.ADMIN),
  validate({ params: sessionIdParamsSchema }),
  terminateSession,
);

export default router;