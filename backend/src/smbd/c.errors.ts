import type { SmbdErrorDef } from './b.errors';

export const C_ERRORS: Record<string, SmbdErrorDef> = {
  'ERR-GDG-01': {
    status: 409,
    message: 'Hanya PO berstatus Draf yang dapat disetujui.',
  },
  'ERR-GDG-02': {
    status: 409,
    message: 'PO belum disetujui atau sudah selesai.',
  },
  'ERR-GDG-03': {
    status: 422,
    message: 'Isian barang tidak valid: periksa item PO, lokasi rak, dan jumlah diterima.',
  },
  'ERR-GDG-04': {
    status: 409,
    message: 'Stok di lokasi asal tidak mencukupi.',
  },
  'ERR-GDG-05': {
    status: 422,
    message: 'Isian mutasi stok tidak valid atau nomor batch wajib diisi untuk bahan baku.',
  },
  'ERR-AST-01': {
    status: 409,
    message: 'Status maintenance hanya dapat maju: Dilaporkan → Dikerjakan → Selesai.',
  },
};
