export interface SmbdErrorDef {
  status: number;
  message: string;
}

export const B_ERRORS: Record<string, SmbdErrorDef> = {
  'ERR-KEU-01': {
    status: 422,
    message: 'Jenis invoice harus DP, PELUNASAN, atau DENDA.',
  },
  'ERR-KEU-02': {
    status: 409,
    message: 'Invoice hanya untuk order Disetujui, Dalam Produksi, atau Selesai.',
  },
  'ERR-KEU-03': {
    status: 409,
    message: 'Invoice denda hanya untuk pembatalan yang sudah disetujui.',
  },
  'ERR-KEU-04': {
    status: 422,
    message: 'Surat jalan bukan milik order ini.',
  },
  'ERR-KEU-05': {
    status: 422,
    message: 'Nilai atau isian keuangan tidak valid.',
  },
  'ERR-KEU-06': {
    status: 422,
    message: 'Pilih satu tujuan pembayaran.',
  },
  'ERR-KEU-07': {
    status: 422,
    message: 'Rekening perusahaan tidak ditemukan.',
  },
  'ERR-KEU-08': {
    status: 409,
    message: 'Tagihan ini sudah lunas atau dibatalkan.',
  },
  'ERR-KEU-09': {
    status: 409,
    message: 'Metode pembayaran ini tidak diizinkan untuk level order tersebut.',
  },
  'ERR-KEU-10': {
    status: 409,
    message: 'Jumlah melebihi sisa tagihan.',
  },
  'ERR-KEU-11': {
    status: 409,
    message: 'Order ini sudah punya invoice DP yang belum dibatalkan.',
  },
  'ERR-KEU-12': {
    status: 409,
    message: 'Tidak ada sisa nilai order yang bisa ditagih.',
  },
  'ERR-KEU-13': {
    status: 422,
    message: 'Kurs mata uang pada tanggal pembayaran belum tersedia.',
  },
};
