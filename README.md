# Sistem Manajemen Informasi Garment — PT Solaris Eternal Apparels

Aplikasi web full-stack untuk pengelolaan **Order, Produksi, Pengiriman, Administrasi Sistem (RSI)**, dan **Portal Pengelolaan Basis Data (SMBD)** milik PT Solaris Eternal Apparels.

## Tech Stack

- **Backend**: Node.js, Express 4, TypeScript 5, SQL Server (`mssql`), Drizzle ORM, Zod, JWT (`httpOnly` cookie), `helmet`, `express-rate-limit`, Swagger UI.
- **Frontend**: React 19, TypeScript 5, Vite 6, React Router 7, Tailwind CSS 4, Axios.
- **Database**: Microsoft SQL Server (DDL, Stored Procedures, Views, Triggers, Security, & Seed scripts di `db/`).

## Struktur Repositori

```text
.
├── backend/         # REST API Express + TypeScript (/api/v1 & /docs)
│   ├── src/
│   │   ├── controllers/
│   │   ├── db/          # Pool SQL Server & Drizzle schema
│   │   ├── docs/        # Spesifikasi OpenAPI / Swagger (Auth, Admin, Order, Produksi, SMBD)
│   │   ├── middlewares/ # Autentikasi, RBAC, validasi Zod, rate limit, error handler
│   │   ├── repositories/
│   │   ├── routes/
│   │   ├── schemas/
│   │   ├── services/
│   │   └── smbd/        # Modul SMBD (Data, SDM, Jurnal, Master Order, Keuangan, Master Produksi, Gudang, Aset)
│   └── tests/           # Automated tests (node:test + tsx)
├── frontend/        # SPA React 19 + Vite 6 + Tailwind CSS 4
│   └── src/
│       ├── components/
│       ├── contexts/
│       ├── lib/
│       └── pages/       # publik, admin, order, produksi, smbd
└── db/              # Skrip SQL Server berurutan (00-reset.sql s.d. 95-seed-smbd.sql)
```

## Prasyarat

- **Node.js** v20+ (disarankan v22/v24) dan **npm**
- **Microsoft SQL Server** 2019/2022 (lokal atau Docker)

## Setup Database (SQL Server)

Jalankan skrip di folder `db/` secara berurutan pada database target (misalnya `solaris_db`):

1. **Reset & Skema Tabel**:
   - `db/00-reset.sql` (opsional, untuk membersihkan objek lama)
   - `db/01-org.sql`
   - `db/02-app.sql`
   - `db/03-order.sql`
   - `db/04-produksi.sql`
   - `db/05-akuntansi.sql`
   - `db/06-penjualan.sql`
2. **Objek Database (Views, Stored Procedures, Triggers) & Keamanan**:
   - `db/07-objects-core.sql`
   - `db/08-objects-produksi.sql`
   - `db/09-objects-order.sql`
   - `db/10-security.sql`
3. **Data Awal (Seed)**:
   - `db/90-seed-core.sql`
   - `db/91-seed-order.sql`
   - `db/92-seed-produksi.sql`
   - `db/93-seed-demo-produksi.sql`
   - `db/94-data-solaris.sql`
   - `db/95-seed-smbd.sql`

## Konfigurasi Environment

Buat file `.env` di root repositori (atau di `backend/.env`) — file `.env` diabaikan oleh Git:

| Variabel | Wajib | Default | Keterangan |
| --- | --- | --- | --- |
| `PORT` | Tidak | `3000` | Port server backend |
| `NODE_ENV` | Tidak | `development` | `development` atau `production` |
| `DB_HOST` | Ya | `localhost` | Host SQL Server |
| `DB_PORT` | Tidak | `1433` | Port SQL Server |
| `DB_NAME` | Ya | `solaris_db` | Nama database |
| `DB_USER` | Ya | - | Login SQL Server untuk modul RSI (mis. `app_rsi`) |
| `DB_PASSWORD` | Ya | - | Password `DB_USER` |
| `DB_SMBD_USER` | Ya | - | Login SQL Server khusus modul SMBD (wajib, mis. `app_smbd`) |
| `DB_SMBD_PASSWORD` | Ya | - | Password `DB_SMBD_USER` (wajib untuk modul SMBD) |
| `CORS_ORIGIN` | Tidak | `http://localhost:5173` | Origin frontend yang diizinkan |
| `JWT_SECRET` | Ya | - | Secret acak minimal 32 karakter |
| `JWT_TTL_SECONDS` | Tidak | `28800` | Masa berlaku token JWT (detik) |
| `SESSION_TIMEOUT_MINUTES` | Tidak | `30` | Batas idle session timeout (menit) |
| `TRUST_PROXY` | Tidak | `1` di production | Konfigurasi Express `trust proxy` di balik Nginx/reverse proxy |
| `ENABLE_SWAGGER` | Tidak | `false` di production | Set `true` di production jika ingin menampilkan Swagger UI `/docs` (mis. saat demo) |

> **Catatan Deploy VPS**:
> - Pastikan `DB_SMBD_USER=app_smbd` dan `DB_SMBD_PASSWORD` terisi di `.env` VPS agar seluruh fitur modul SMBD berjalan normal.
> - Jika ingin menampilkan data demo di database VPS, jalankan `db/94-data-solaris.sql` dan `db/95-seed-smbd.sql` secara manual menggunakan akun `sa`.

Untuk frontend (`frontend/.env`, opsional):
- `VITE_API_URL` (default `/api/v1` — diproksi oleh Vite saat dev)
- `VITE_APP_URL` (mis. `http://localhost:5173`)

## Menjalankan Aplikasi

### Backend

```bash
cd backend
npm install

# Development (hot reload)
npm run dev

# Typecheck & Automated Tests
npm run typecheck
npm test

# Build & Production
npm run build
npm start
```

- Health check: `GET http://localhost:3000/api/v1/health`
- Swagger UI (aktif di non-production): `http://localhost:3000/docs`

### Frontend

```bash
cd frontend
npm install

# Development
npm run dev

# Typecheck & Production Build
npm run typecheck
npm run build
```

## Modul & Hak Akses (Role)

| Role | Cakupan Utama |
| --- | --- |
| **Publik** | Beranda, Tentang Kami, Login, Permintaan Reset Password |
| **MARKETING** | Data Buyer, Order Baru, Daftar Order, Riwayat Harga, Konfirmasi Order |
| **PPIC** | Supplier, Penerimaan Bahan Baku, Pengajuan SPK, Progres, QC, Pengiriman & Surat Jalan, Rekap Produksi |
| **SPV** | SPK Disetujui, Input Progres Harian (6 tahap: Cutting → Packing) |
| **QC** | Input Hasil Pemeriksaan Mutu & Batas Reject (5 tahap: Cutting → Ironing) |
| **PIMPINAN** | Dashboard Eksekutif, Persetujuan Order & SPK, Rekap Produksi, Pantauan Order & Pengiriman |
| **ADMIN** | Manajemen Pengguna, Reset Password, Buka Kunci Akun, Sesi Aktif, Log Aktivitas |
| **SUPERADMIN** | Portal SMBD (Penjelajah Data, SDM & Payroll, Jurnal & Neraca Saldo, Master Order, Keuangan, Master Produksi, Gudang & Stok, Aset & Maintenance) |
