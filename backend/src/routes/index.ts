import {
  Router,
  type NextFunction,
  type Request,
  type Response,
} from 'express';
import { getPool } from '../db/pool';
import { sendSuccess } from '../utils/response';
import activityLogsRoutes from './activity-logs.routes';
import authRoutes from './auth.routes';
import notificationsRoutes from './notifications.routes';
import orderRoutes from './order.routes';
import produksiRoutes from './produksi.routes';
import sessionsRoutes from './sessions.routes';
import usersRoutes from './users.routes';
import passwordResetRoutes from './password-reset.routes';
import smbdRoutes from '../smbd';

const router = Router();

/**
 * GET /api/v1/health
 * Menguji koneksi SQL Server via getPool() dan mengembalikan status layanan.
 */
router.get(
  '/health',
  async (_req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const pool = await getPool();
      const result = await pool
        .request()
        .query<{ db_ok: number }>('SELECT 1 AS db_ok');

      const dbOk = result.recordset[0]?.db_ok === 1;

      sendSuccess(
        res,
        {
          service: 'solaris-backend',
          db_ok: dbOk,
          timestamp: new Date().toISOString(),
        },
        'Layanan berjalan dengan baik.',
      );
    } catch (error) {
      next(error);
    }
  },
);

// Router modul A (auth, users, sessions, notifications, password-reset, activity-logs, dst.)
router.use(authRoutes);
router.use(usersRoutes);
router.use(sessionsRoutes);
router.use(notificationsRoutes);
router.use(passwordResetRoutes);
router.use(activityLogsRoutes);

// Router modul B (buyers, product-types, items, order-levels, orders, dst.)
router.use(orderRoutes);

// Router modul C (suppliers, raw-materials, order-details, production-lines, spk, dst.)
router.use(produksiRoutes);

// Router modul SMBD (/api/v1/smbd/*, khusus SUPERADMIN)
router.use(smbdRoutes);

export default router;