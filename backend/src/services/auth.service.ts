import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import {
  ACCESS_TYPE,
  ACCESS_TYPE_LABEL,
  ACTION_TYPE,
  ERROR_CODE,
  ERROR_MESSAGE,
  ROLE,
  SESSION_END_REASON,
  type AccessType,
  type RoleCode,
} from '../constants';
import {
  authRepository,
  type AuthRepository,
} from '../repositories/auth.repository';
import type { AuthUser } from '../types/express';
import { AppError } from '../utils/errors';
import type { RequestMeta } from '../utils/request-meta';
import { BaseService } from './base.service';

export interface MenuItem {
  code: string;
  group: string;
  label: string;
  path: string;
}

export interface AuthMeResponse {
  id: string;
  full_name: string;
  username: string;
  role_code: RoleCode;
  role_name: string;
  employee_id: string;
  factory_id: string;
  must_change_password: boolean;
  menus: MenuItem[];
  unread_notifications: number;
}

export interface LoginServiceResult {
  token: string;
  ttlSeconds: number;
  user: AuthMeResponse;
}

const DEFAULT_JWT_TTL_SECONDS = 8 * 60 * 60; // 8 jam (KONTRAK v1 Bagian 9)
const BCRYPT_ROUNDS = 10;

function getJwtConfig(): { secret: string; ttlSeconds: number } {
  const secret = process.env.JWT_SECRET;
  if (!secret) {
    throw new AppError(
      500,
      ERROR_CODE.SYS_INTERNAL,
      ERROR_MESSAGE[ERROR_CODE.SYS_INTERNAL],
    );
  }
  const ttlSeconds = Number(
    process.env.JWT_TTL_SECONDS ?? DEFAULT_JWT_TTL_SECONDS,
  );
  return { secret, ttlSeconds };
}

/**
 * Daftar menu sidebar berkelompok per role sesuai KONTRAK v2 Revisi 7 (Bagian 15.3).
 * Ganti Password dan Riwayat Login Saya pindah ke menu profil di header frontend.
 * Menu SMBD (/smbd/*) HANYA dikirim untuk SUPERADMIN.
 */
function buildMenusForRole(roleCode: RoleCode): MenuItem[] {
  const beranda: MenuItem = {
    code: 'SCR-02',
    group: 'MENU UTAMA',
    label: 'Beranda',
    path: '/beranda',
  };

  switch (roleCode) {
    case ROLE.PIMPINAN:
      return [
        beranda,
        { code: 'SCR-14', group: 'MENU UTAMA', label: 'Dashboard', path: '/dashboard' },
        { code: 'SCR-08', group: 'MENU UTAMA', label: 'Persetujuan', path: '/persetujuan' },
        { code: 'SCR-06', group: 'ORDER', label: 'Daftar Order', path: '/order' },
        { code: 'SCR-07', group: 'ORDER', label: 'Riwayat Harga', path: '/riwayat-harga' },
        { code: 'SCR-04', group: 'ORDER', label: 'Data Buyer', path: '/buyer' },
        { code: 'SCR-15', group: 'PRODUKSI & KIRIM', label: 'Rekap Produksi', path: '/rekap' },
        { code: 'SCR-18', group: 'PRODUKSI & KIRIM', label: 'Riwayat Pengiriman', path: '/riwayat-pengiriman' },
        { code: 'SCR-09', group: 'PRODUKSI & KIRIM', label: 'Supplier', path: '/supplier' },
      ];

    case ROLE.MARKETING:
      return [
        beranda,
        { code: 'SCR-05', group: 'MENU UTAMA', label: 'Order Baru', path: '/order/baru' },
        { code: 'SCR-04', group: 'MENU UTAMA', label: 'Data Buyer', path: '/buyer' },
        { code: 'SCR-06', group: 'ORDER', label: 'Daftar Order', path: '/order' },
        { code: 'SCR-07', group: 'ORDER', label: 'Riwayat Harga', path: '/riwayat-harga' },
      ];

    case ROLE.PPIC:
      return [
        beranda,
        { code: 'SCR-10', group: 'MENU UTAMA', label: 'Bahan Baku', path: '/bahan-baku' },
        { code: 'SCR-11', group: 'MENU UTAMA', label: 'SPK', path: '/spk' },
        { code: 'SCR-16', group: 'MENU UTAMA', label: 'Pengiriman', path: '/pengiriman' },
        { code: 'SCR-09', group: 'MENU UTAMA', label: 'Supplier', path: '/supplier' },
        { code: 'SCR-06', group: 'PANTAUAN', label: 'Daftar Order', path: '/order' },
        { code: 'SCR-12', group: 'PANTAUAN', label: 'Progres Harian', path: '/progres' },
        { code: 'SCR-13', group: 'PANTAUAN', label: 'Hasil QC', path: '/qc' },
        { code: 'SCR-15', group: 'PANTAUAN', label: 'Rekap Produksi', path: '/rekap' },
        { code: 'SCR-18', group: 'PANTAUAN', label: 'Riwayat Pengiriman', path: '/riwayat-pengiriman' },
      ];

    case ROLE.SPV:
      return [
        beranda,
        { code: 'SCR-12', group: 'MENU UTAMA', label: 'Progres Harian', path: '/progres' },
        { code: 'SCR-11', group: 'PANTAUAN', label: 'SPK Disetujui', path: '/spk' },
        { code: 'SCR-06', group: 'PANTAUAN', label: 'Daftar Order', path: '/order' },
      ];

    case ROLE.QC:
      return [
        beranda,
        { code: 'SCR-13', group: 'MENU UTAMA', label: 'Hasil QC', path: '/qc' },
        { code: 'SCR-11', group: 'PANTAUAN', label: 'SPK Disetujui', path: '/spk' },
        { code: 'SCR-12', group: 'PANTAUAN', label: 'Progres Harian', path: '/progres' },
        { code: 'SCR-06', group: 'PANTAUAN', label: 'Daftar Order', path: '/order' },
      ];

    case ROLE.ADMIN:
      return [
        beranda,
        { code: 'SCR-03', group: 'MENU UTAMA', label: 'Manajemen Pengguna', path: '/pengguna' },
        { code: 'SCR-22', group: 'PEMANTAUAN', label: 'Sesi Aktif', path: '/sesi' },
        { code: 'SCR-23', group: 'PEMANTAUAN', label: 'Log Aktivitas', path: '/log-aktivitas' },
      ];

    case ROLE.SUPERADMIN:
      return [
        { code: 'SMBD-DATA', group: 'BASIS DATA', label: 'Penampil Data', path: '/smbd/data' },
        { code: 'SMBD-MPROD', group: 'BASIS DATA', label: 'Master Produksi', path: '/smbd/master-produksi' },
        { code: 'SMBD-MORDER', group: 'BASIS DATA', label: 'Master Order', path: '/smbd/master-order' },
        { code: 'SMBD-SDM', group: 'BASIS DATA', label: 'SDM & Penggajian', path: '/smbd/sdm' },
        { code: 'SMBD-JURNAL', group: 'BASIS DATA', label: 'Jurnal', path: '/smbd/jurnal' },
        { code: 'SMBD-GUDANG', group: 'BASIS DATA', label: 'Gudang & Stok', path: '/smbd/gudang' },
        { code: 'SMBD-KEU', group: 'BASIS DATA', label: 'Keuangan', path: '/smbd/keuangan' },
        { code: 'SMBD-ASET', group: 'BASIS DATA', label: 'Aset & Maintenance', path: '/smbd/aset' },
      ];

    default:
      return [beranda];
  }
}

export class AuthService extends BaseService {
  constructor(private readonly repository: AuthRepository = authRepository) {
    super('rsi');
  }

  async login(
    username: string,
    password: string,
    access: AccessType,
    meta: RequestMeta,
  ): Promise<LoginServiceResult> {
    const user = await this.repository.findByUsername(username);

    // 1. Username tidak dikenal -> catat LOGIN_GAGAL (user_id NULL), commit, lalu lempar 401
    if (!user) {
      await this.runInTransaction((tx) =>
        this.repository.recordLoginAttempt(tx, {
          username,
          success: false,
          device: meta.device,
          ip_address: meta.ip_address,
        }),
      );
      throw new AppError(
        401,
        ERROR_CODE.AUTH_INVALID_CREDENTIALS,
        ERROR_MESSAGE[ERROR_CODE.AUTH_INVALID_CREDENTIALS],
      );
    }

    // 2. Akun sudah terkunci -> 423 ERR-AUTH-06
    if (user.is_locked) {
      await this.runInTransaction((tx) =>
        this.recordActivity(tx, {
          user_id: user.id,
          username: user.username,
          action_type: ACTION_TYPE.LOGIN_GAGAL,
          resource_type: 'app.users',
          resource_id: user.id,
          device: meta.device,
          ip_address: meta.ip_address,
        }),
      );
      throw new AppError(
        423,
        ERROR_CODE.AUTH_ACCOUNT_LOCKED,
        ERROR_MESSAGE[ERROR_CODE.AUTH_ACCOUNT_LOCKED],
      );
    }

    // 3. Akun nonaktif -> catat LOGIN_GAGAL, tolak 401 ERR-AUTH-02
    if (!user.is_active) {
      await this.runInTransaction((tx) =>
        this.recordActivity(tx, {
          user_id: user.id,
          username: user.username,
          action_type: ACTION_TYPE.LOGIN_GAGAL,
          resource_type: 'app.users',
          resource_id: user.id,
          device: meta.device,
          ip_address: meta.ip_address,
        }),
      );
      throw new AppError(
        401,
        ERROR_CODE.AUTH_INVALID_CREDENTIALS,
        ERROR_MESSAGE[ERROR_CODE.AUTH_INVALID_CREDENTIALS],
      );
    }

    // 4a. Verifikasi bcrypt password
    const isPasswordValid = await bcrypt.compare(password, user.password_hash);
    if (!isPasswordValid) {
      const attempt = await this.runInTransaction((tx) =>
        this.repository.recordLoginAttempt(tx, {
          username: user.username,
          success: false,
          device: meta.device,
          ip_address: meta.ip_address,
        }),
      );

      if (attempt.is_locked) {
        throw new AppError(
          423,
          ERROR_CODE.AUTH_ACCOUNT_LOCKED,
          ERROR_MESSAGE[ERROR_CODE.AUTH_ACCOUNT_LOCKED],
        );
      }

      throw new AppError(
        401,
        ERROR_CODE.AUTH_INVALID_CREDENTIALS,
        ERROR_MESSAGE[ERROR_CODE.AUTH_INVALID_CREDENTIALS],
      );
    }

    // 4b. Cek kecocokan role dengan jenis akses (KONTRAK Bagian 7, K-14)
    const isSuperAdmin = user.role_code === ROLE.SUPERADMIN;
    const accessMatches =
      access === ACCESS_TYPE.SMBD ? isSuperAdmin : !isSuperAdmin;

    if (!accessMatches) {
      await this.runInTransaction((tx) =>
        this.recordActivity(tx, {
          user_id: user.id,
          username: user.username,
          action_type: ACTION_TYPE.AKSES_DITOLAK,
          resource_type: 'app.users',
          resource_id: user.id,
          new_values: { access, role_code: user.role_code },
          device: meta.device,
          ip_address: meta.ip_address,
        }),
      );
      throw new AppError(
        403,
        ERROR_CODE.AUTH_ACCESS_DENIED,
        `Akun ini tidak memiliki akses ke ${ACCESS_TYPE_LABEL[access]}.`,
      );
    }

    // 5. Login berhasil -> sp_record_login membuat sesi & mencatat LOGIN_BERHASIL
    const successResult = await this.runInTransaction((tx) =>
      this.repository.recordLoginAttempt(tx, {
        username: user.username,
        success: true,
        device: meta.device,
        ip_address: meta.ip_address,
      }),
    );

    if (!successResult.session_id) {
      throw new AppError(
        500,
        ERROR_CODE.SYS_INTERNAL,
        ERROR_MESSAGE[ERROR_CODE.SYS_INTERNAL],
      );
    }

    const { secret, ttlSeconds } = getJwtConfig();
    const token = jwt.sign(
      {
        sub: user.id,
        role: user.role_code,
        sid: successResult.session_id,
      },
      secret,
      { expiresIn: ttlSeconds },
    );

    const me = await this.getMe(user.id);
    return { token, ttlSeconds, user: me };
  }

  async logout(user: AuthUser, meta: RequestMeta): Promise<void> {
    await this.runInTransaction(async (tx) => {
      await this.repository.endSession(
        tx,
        user.session_id,
        SESSION_END_REASON.LOGOUT,
      );
      await this.recordActivity(tx, {
        user_id: user.id,
        username: user.username,
        action_type: ACTION_TYPE.LOGOUT,
        resource_type: 'app.sessions',
        resource_id: user.session_id,
        device: meta.device,
        ip_address: meta.ip_address,
      });
    });
  }

  async changePassword(
    actor: AuthUser,
    currentPassword: string,
    newPassword: string,
    meta: RequestMeta,
  ): Promise<void> {
    const user = await this.repository.findById(actor.id);
    if (!user) {
      throw new AppError(
        401,
        ERROR_CODE.AUTH_SESSION_INVALID,
        ERROR_MESSAGE[ERROR_CODE.AUTH_SESSION_INVALID],
      );
    }

    const isCurrentValid = await bcrypt.compare(
      currentPassword,
      user.password_hash,
    );
        if (!isCurrentValid) {
      throw new AppError(
        400,
        ERROR_CODE.AUTH_INVALID_CREDENTIALS,
        'Password lama tidak sesuai.',
        [
          {
            field: 'current_password',
            message: 'Password lama tidak sesuai.',
          },
        ],
      );
    }

    const newHash = await bcrypt.hash(newPassword, BCRYPT_ROUNDS);

    await this.runInTransaction(async (tx) => {
      await this.repository.updatePassword(tx, actor.id, newHash);
      await this.recordActivity(tx, {
        user_id: actor.id,
        username: actor.username,
        action_type: ACTION_TYPE.GANTI_PASSWORD,
        resource_type: 'app.users',
        resource_id: actor.id,
        device: meta.device,
        ip_address: meta.ip_address,
      });
    });
  }

  async getMe(userId: string): Promise<AuthMeResponse> {
    const user = await this.repository.findById(userId);
    if (!user) {
      throw new AppError(
        401,
        ERROR_CODE.AUTH_SESSION_INVALID,
        ERROR_MESSAGE[ERROR_CODE.AUTH_SESSION_INVALID],
      );
    }

    const unread_notifications =
      await this.repository.countUnreadNotifications(user.id);

    return {
      id: user.id,
      full_name: user.full_name,
      username: user.username,
      role_code: user.role_code,
      role_name: user.role_name,
      employee_id: user.employee_id,
      factory_id: user.factory_id,
      must_change_password: Boolean(user.must_change_password),
      menus: buildMenusForRole(user.role_code),
      unread_notifications,
    };
  }
}

export const authService = new AuthService();