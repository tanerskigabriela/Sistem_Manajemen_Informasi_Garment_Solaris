import { Router, type NextFunction, type Request, type Response } from 'express';
import { sendSuccess } from '../utils/response';
import { mapSmbdSqlError, SMBD_ERROR, smbdError } from './errors';
import { optionsA, type OptionLoader } from './options.a';
import { optionsB } from './options.b';
import { optionsC } from './options.c';

const router = Router();

const allOptions: Record<string, OptionLoader> = {
  ...optionsA,
  ...optionsB,
  ...optionsC,
};

router.get('/options/:name', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const loader = allOptions[req.params.name];
    if (!loader) {
      throw smbdError(SMBD_ERROR.NOT_FOUND, `Daftar pilihan "${req.params.name}" tidak ditemukan.`);
    }
    const items = await loader(req);
    sendSuccess(res, items);
  } catch (err) {
    next(mapSmbdSqlError(err) ?? err);
  }
});

export default router;