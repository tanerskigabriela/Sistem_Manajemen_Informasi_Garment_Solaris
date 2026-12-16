const security = [{ cookieAuth: [] }];

const commonErrorResponses = {
  '401': {
    description: 'ERR-AUTH-01/04/05 Belum login atau sesi berakhir.',
  },
  '403': {
    description: 'ERR-AUTH-03 Khusus role SUPERADMIN.',
  },
};

function crudCollection(tag: string, label: string, allowCreate = true) {
  const ops: Record<string, unknown> = {
    get: {
      tags: [tag],
      summary: `Daftar ${label} (SMBD)`,
      security,
      parameters: [
        { name: 'page', in: 'query', schema: { type: 'integer', default: 1 } },
        {
          name: 'per_page',
          in: 'query',
          schema: { type: 'integer', default: 20 },
        },
        { name: 'q', in: 'query', schema: { type: 'string' } },
      ],
      responses: {
        '200': { description: `Daftar ${label} berhasil diambil` },
        ...commonErrorResponses,
      },
    },
  };

  if (allowCreate) {
    ops.post = {
      tags: [tag],
      summary: `Tambah ${label} baru (SMBD)`,
      security,
      requestBody: {
        required: true,
        content: {
          'application/json': {
            schema: { type: 'object', additionalProperties: true },
          },
        },
      },
      responses: {
        '201': { description: `${label} berhasil dibuat` },
        '422': { description: 'Validasi payload gagal' },
        ...commonErrorResponses,
      },
    };
  }

  return ops;
}

function crudItem(tag: string, label: string) {
  const keyParam = [
    {
      name: 'key',
      in: 'path',
      required: true,
      schema: { type: 'string' },
      description: 'Primary key / kode entitas',
    },
  ];

  return {
    get: {
      tags: [tag],
      summary: `Detail ${label} berdasarkan key (SMBD)`,
      security,
      parameters: keyParam,
      responses: {
        '200': { description: `Detail ${label} berhasil diambil` },
        '404': { description: 'Data tidak ditemukan' },
        ...commonErrorResponses,
      },
    },
    patch: {
      tags: [tag],
      summary: `Ubah ${label} (SMBD)`,
      security,
      parameters: keyParam,
      requestBody: {
        required: true,
        content: {
          'application/json': {
            schema: { type: 'object', additionalProperties: true },
          },
        },
      },
      responses: {
        '200': { description: `${label} berhasil diperbarui` },
        '422': { description: 'Validasi payload gagal' },
        ...commonErrorResponses,
      },
    },
    delete: {
      tags: [tag],
      summary: `Hapus ${label} (SMBD)`,
      security,
      parameters: keyParam,
      responses: {
        '200': { description: `${label} berhasil dihapus` },
        ...commonErrorResponses,
      },
    },
  };
}

export const smbdSwaggerTags = [
  {
    name: 'SMBD - Data & Referensi',
    description: 'Penjelajah tabel basis data dan opsi dropdown (khusus SUPERADMIN)',
  },
  {
    name: 'SMBD - SDM & Payroll',
    description: 'Karyawan, kontrak kerja, magang, presensi, dan penggajian (khusus SUPERADMIN)',
  },
  {
    name: 'SMBD - Jurnal & Akuntansi',
    description: 'Jurnal umum, daftar akun (COA), dan neraca saldo (khusus SUPERADMIN)',
  },
  {
    name: 'SMBD - Master Order',
    description: 'Level order, metode pembayaran, kebijakan pembatalan, dan ekspedisi (khusus SUPERADMIN)',
  },
  {
    name: 'SMBD - Keuangan & Pajak',
    description: 'Invoice, pembayaran, tagihan supplier, dan setoran pajak (khusus SUPERADMIN)',
  },
  {
    name: 'SMBD - Master Produksi',
    description: 'Lini produksi, standar QC, jenis cacat, bahan baku, kategori, dan BOM (khusus SUPERADMIN)',
  },
  {
    name: 'SMBD - Gudang & Stok',
    description: 'Purchase order, penerimaan barang, stok, mutasi stok, dan stock opname (khusus SUPERADMIN)',
  },
  {
    name: 'SMBD - Aset & Maintenance',
    description: 'Mesin/peralatan, fasilitas, dan jadwal/status maintenance (khusus SUPERADMIN)',
  },
];

export const smbdSwaggerPaths = {
  // Data & Options
  '/smbd/options/{name}': {
    get: {
      tags: ['SMBD - Data & Referensi'],
      summary: 'Ambil daftar opsi dropdown berdasarkan nama entitas',
      security,
      parameters: [
        { name: 'name', in: 'path', required: true, schema: { type: 'string' } },
      ],
      responses: {
        '200': { description: 'Daftar opsi berhasil diambil' },
        ...commonErrorResponses,
      },
    },
  },
  '/smbd/tables': {
    get: {
      tags: ['SMBD - Data & Referensi'],
      summary: 'Daftar tabel database yang dapat dijelajahi',
      security,
      responses: {
        '200': { description: 'Daftar tabel berhasil diambil' },
        ...commonErrorResponses,
      },
    },
  },
  '/smbd/tables/{name}': {
    get: {
      tags: ['SMBD - Data & Referensi'],
      summary: 'Isi baris tabel database tertentu (read-only dengan pagination)',
      security,
      parameters: [
        { name: 'name', in: 'path', required: true, schema: { type: 'string' } },
        { name: 'page', in: 'query', schema: { type: 'integer', default: 1 } },
        { name: 'per_page', in: 'query', schema: { type: 'integer', default: 20 } },
      ],
      responses: {
        '200': { description: 'Isi tabel berhasil diambil' },
        ...commonErrorResponses,
      },
    },
  },

  // SDM & Payroll
  '/smbd/employees': crudCollection('SMBD - SDM & Payroll', 'karyawan'),
  '/smbd/employees/{key}': crudItem('SMBD - SDM & Payroll', 'karyawan'),
  '/smbd/employment-contracts': crudCollection('SMBD - SDM & Payroll', 'kontrak kerja'),
  '/smbd/employment-contracts/{key}': crudItem('SMBD - SDM & Payroll', 'kontrak kerja'),
  '/smbd/interns': crudCollection('SMBD - SDM & Payroll', 'peserta magang'),
  '/smbd/interns/{key}': crudItem('SMBD - SDM & Payroll', 'peserta magang'),
  '/smbd/attendances': crudCollection('SMBD - SDM & Payroll', 'presensi'),
  '/smbd/attendances/{key}': crudItem('SMBD - SDM & Payroll', 'presensi'),
  '/smbd/payrolls': {
    get: {
      tags: ['SMBD - SDM & Payroll'],
      summary: 'Daftar penggajian karyawan',
      security,
      responses: {
        '200': { description: 'Daftar payroll berhasil diambil' },
        ...commonErrorResponses,
      },
    },
  },
  '/smbd/payrolls/process': {
    post: {
      tags: ['SMBD - SDM & Payroll'],
      summary: 'Proses penggajian periode tertentu',
      security,
      requestBody: {
        required: true,
        content: {
          'application/json': {
            schema: { type: 'object', additionalProperties: true },
          },
        },
      },
      responses: {
        '201': { description: 'Payroll berhasil diproses' },
        ...commonErrorResponses,
      },
    },
  },

  // Jurnal & Akuntansi
  '/smbd/journals': {
    get: {
      tags: ['SMBD - Jurnal & Akuntansi'],
      summary: 'Daftar jurnal akuntansi',
      security,
      responses: {
        '200': { description: 'Daftar jurnal berhasil diambil' },
        ...commonErrorResponses,
      },
    },
    post: {
      tags: ['SMBD - Jurnal & Akuntansi'],
      summary: 'Buat entri jurnal umum baru',
      security,
      requestBody: {
        required: true,
        content: {
          'application/json': {
            schema: { type: 'object', additionalProperties: true },
          },
        },
      },
      responses: {
        '201': { description: 'Jurnal berhasil dibuat' },
        ...commonErrorResponses,
      },
    },
  },
  '/smbd/journals/{id}': {
    get: {
      tags: ['SMBD - Jurnal & Akuntansi'],
      summary: 'Detail jurnal beserta baris debit/kredit',
      security,
      parameters: [
        { name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } },
      ],
      responses: {
        '200': { description: 'Detail jurnal berhasil diambil' },
        ...commonErrorResponses,
      },
    },
  },
  '/smbd/accounts': {
    get: {
      tags: ['SMBD - Jurnal & Akuntansi'],
      summary: 'Daftar akun (Chart of Accounts)',
      security,
      responses: {
        '200': { description: 'Daftar akun berhasil diambil' },
        ...commonErrorResponses,
      },
    },
  },
  '/smbd/trial-balance': {
    get: {
      tags: ['SMBD - Jurnal & Akuntansi'],
      summary: 'Laporan neraca saldo (trial balance)',
      security,
      responses: {
        '200': { description: 'Neraca saldo berhasil diambil' },
        ...commonErrorResponses,
      },
    },
  },

  // Master Order
  '/smbd/order-levels': crudCollection('SMBD - Master Order', 'level order'),
  '/smbd/order-levels/{key}': crudItem('SMBD - Master Order', 'level order'),
  '/smbd/order-levels/{level_code}/payment-methods': {
    put: {
      tags: ['SMBD - Master Order'],
      summary: 'Perbarui daftar metode pembayaran pada level order',
      security,
      parameters: [
        { name: 'level_code', in: 'path', required: true, schema: { type: 'string' } },
      ],
      responses: {
        '200': { description: 'Metode pembayaran berhasil diperbarui' },
        ...commonErrorResponses,
      },
    },
  },
  '/smbd/order-levels/{level_code}/full': {
    put: {
      tags: ['SMBD - Master Order'],
      summary: 'Perbarui level order beserta metode pembayaran secara atomik',
      security,
      parameters: [
        { name: 'level_code', in: 'path', required: true, schema: { type: 'string' } },
      ],
      responses: {
        '200': { description: 'Level order berhasil diperbarui' },
        ...commonErrorResponses,
      },
    },
  },
  '/smbd/cancellation-policies': crudCollection('SMBD - Master Order', 'kebijakan pembatalan'),
  '/smbd/cancellation-policies/{key}': crudItem('SMBD - Master Order', 'kebijakan pembatalan'),
  '/smbd/expeditions': crudCollection('SMBD - Master Order', 'ekspedisi'),
  '/smbd/expeditions/{key}': crudItem('SMBD - Master Order', 'ekspedisi'),
  '/smbd/expeditions/full': {
    post: {
      tags: ['SMBD - Master Order'],
      summary: 'Buat ekspedisi beserta moda transportasinya',
      security,
      responses: {
        '201': { description: 'Ekspedisi berhasil dibuat' },
        ...commonErrorResponses,
      },
    },
  },
  '/smbd/expeditions/{id}/full': {
    put: {
      tags: ['SMBD - Master Order'],
      summary: 'Perbarui ekspedisi beserta moda transportasinya',
      security,
      parameters: [
        { name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } },
      ],
      responses: {
        '200': { description: 'Ekspedisi berhasil diperbarui' },
        ...commonErrorResponses,
      },
    },
  },
  '/smbd/expeditions/{id}/transport-modes': {
    put: {
      tags: ['SMBD - Master Order'],
      summary: 'Perbarui moda transportasi ekspedisi',
      security,
      parameters: [
        { name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } },
      ],
      responses: {
        '200': { description: 'Moda transportasi berhasil diperbarui' },
        ...commonErrorResponses,
      },
    },
  },

  // Keuangan & Pajak
  '/smbd/invoices': {
    get: {
      tags: ['SMBD - Keuangan & Pajak'],
      summary: 'Daftar invoice',
      security,
      responses: {
        '200': { description: 'Daftar invoice berhasil diambil' },
        ...commonErrorResponses,
      },
    },
    post: {
      tags: ['SMBD - Keuangan & Pajak'],
      summary: 'Terbitkan invoice baru',
      security,
      responses: {
        '201': { description: 'Invoice berhasil dibuat' },
        ...commonErrorResponses,
      },
    },
  },
  '/smbd/invoices/{id}': {
    get: {
      tags: ['SMBD - Keuangan & Pajak'],
      summary: 'Detail invoice beserta riwayat pembayaran',
      security,
      parameters: [
        { name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } },
      ],
      responses: {
        '200': { description: 'Detail invoice berhasil diambil' },
        ...commonErrorResponses,
      },
    },
  },
  '/smbd/payments': {
    get: {
      tags: ['SMBD - Keuangan & Pajak'],
      summary: 'Daftar pembayaran',
      security,
      responses: {
        '200': { description: 'Daftar pembayaran berhasil diambil' },
        ...commonErrorResponses,
      },
    },
    post: {
      tags: ['SMBD - Keuangan & Pajak'],
      summary: 'Catat pembayaran baru',
      security,
      responses: {
        '201': { description: 'Pembayaran berhasil dicatat' },
        ...commonErrorResponses,
      },
    },
  },
  '/smbd/supplier-bills': crudCollection('SMBD - Keuangan & Pajak', 'tagihan supplier'),
  '/smbd/supplier-bills/{key}': crudItem('SMBD - Keuangan & Pajak', 'tagihan supplier'),
  '/smbd/taxes': {
    get: {
      tags: ['SMBD - Keuangan & Pajak'],
      summary: 'Daftar catatan pajak',
      security,
      responses: {
        '200': { description: 'Daftar pajak berhasil diambil' },
        ...commonErrorResponses,
      },
    },
  },
  '/smbd/taxes/{id}/deposit': {
    patch: {
      tags: ['SMBD - Keuangan & Pajak'],
      summary: 'Tandai pajak sudah disetor',
      security,
      parameters: [
        { name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } },
      ],
      responses: {
        '200': { description: 'Status setoran pajak diperbarui' },
        ...commonErrorResponses,
      },
    },
  },

  // Master Produksi
  '/smbd/production-lines': crudCollection('SMBD - Master Produksi', 'lini produksi'),
  '/smbd/production-lines/{key}': crudItem('SMBD - Master Produksi', 'lini produksi'),
  '/smbd/qc-standards': crudCollection('SMBD - Master Produksi', 'standar QC'),
  '/smbd/qc-standards/{key}': crudItem('SMBD - Master Produksi', 'standar QC'),
  '/smbd/defect-types': crudCollection('SMBD - Master Produksi', 'jenis cacat'),
  '/smbd/defect-types/{key}': crudItem('SMBD - Master Produksi', 'jenis cacat'),
  '/smbd/raw-materials': crudCollection('SMBD - Master Produksi', 'bahan baku'),
  '/smbd/raw-materials/{key}': crudItem('SMBD - Master Produksi', 'bahan baku'),
  '/smbd/material-categories': crudCollection('SMBD - Master Produksi', 'kategori bahan baku'),
  '/smbd/material-categories/{key}': crudItem('SMBD - Master Produksi', 'kategori bahan baku'),
  '/smbd/bom': crudCollection('SMBD - Master Produksi', 'Bill of Materials (BOM)'),
  '/smbd/bom/{key}': crudItem('SMBD - Master Produksi', 'Bill of Materials (BOM)'),
  '/smbd/bom/requirement': {
    get: {
      tags: ['SMBD - Master Produksi'],
      summary: 'Hitung kebutuhan bahan baku berdasarkan BOM',
      security,
      responses: {
        '200': { description: 'Kebutuhan BOM berhasil dihitung' },
        ...commonErrorResponses,
      },
    },
  },

  // Gudang & Stok
  '/smbd/purchase-orders': {
    get: {
      tags: ['SMBD - Gudang & Stok'],
      summary: 'Daftar Purchase Order bahan baku',
      security,
      responses: {
        '200': { description: 'Daftar PO berhasil diambil' },
        ...commonErrorResponses,
      },
    },
    post: {
      tags: ['SMBD - Gudang & Stok'],
      summary: 'Buat Purchase Order baru',
      security,
      responses: {
        '201': { description: 'PO berhasil dibuat' },
        ...commonErrorResponses,
      },
    },
  },
  '/smbd/purchase-orders/{id}': {
    get: {
      tags: ['SMBD - Gudang & Stok'],
      summary: 'Detail Purchase Order',
      security,
      parameters: [
        { name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } },
      ],
      responses: {
        '200': { description: 'Detail PO berhasil diambil' },
        ...commonErrorResponses,
      },
    },
  },
  '/smbd/purchase-orders/{id}/approve': {
    post: {
      tags: ['SMBD - Gudang & Stok'],
      summary: 'Setujui Purchase Order',
      security,
      parameters: [
        { name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } },
      ],
      responses: {
        '200': { description: 'PO berhasil disetujui' },
        ...commonErrorResponses,
      },
    },
  },
  '/smbd/receipts': {
    get: {
      tags: ['SMBD - Gudang & Stok'],
      summary: 'Daftar penerimaan barang gudang',
      security,
      responses: {
        '200': { description: 'Daftar penerimaan berhasil diambil' },
        ...commonErrorResponses,
      },
    },
    post: {
      tags: ['SMBD - Gudang & Stok'],
      summary: 'Catat penerimaan barang gudang',
      security,
      responses: {
        '201': { description: 'Penerimaan berhasil dicatat' },
        ...commonErrorResponses,
      },
    },
  },
  '/smbd/stocks': {
    get: {
      tags: ['SMBD - Gudang & Stok'],
      summary: 'Daftar saldo stok gudang',
      security,
      responses: {
        '200': { description: 'Data stok berhasil diambil' },
        ...commonErrorResponses,
      },
    },
  },
  '/smbd/stock-movements': {
    get: {
      tags: ['SMBD - Gudang & Stok'],
      summary: 'Riwayat mutasi stok',
      security,
      responses: {
        '200': { description: 'Riwayat mutasi stok berhasil diambil' },
        ...commonErrorResponses,
      },
    },
    post: {
      tags: ['SMBD - Gudang & Stok'],
      summary: 'Catat mutasi stok baru',
      security,
      responses: {
        '201': { description: 'Mutasi stok berhasil dicatat' },
        ...commonErrorResponses,
      },
    },
  },
  '/smbd/stock-counts': {
    get: {
      tags: ['SMBD - Gudang & Stok'],
      summary: 'Daftar hasil stock opname',
      security,
      responses: {
        '200': { description: 'Daftar stock opname berhasil diambil' },
        ...commonErrorResponses,
      },
    },
    post: {
      tags: ['SMBD - Gudang & Stok'],
      summary: 'Catat stock opname baru',
      security,
      responses: {
        '201': { description: 'Stock opname berhasil dicatat' },
        ...commonErrorResponses,
      },
    },
  },

  // Aset & Maintenance
  '/smbd/equipment': crudCollection('SMBD - Aset & Maintenance', 'mesin & peralatan'),
  '/smbd/equipment/{key}': crudItem('SMBD - Aset & Maintenance', 'mesin & peralatan'),
  '/smbd/facilities': crudCollection('SMBD - Aset & Maintenance', 'fasilitas'),
  '/smbd/facilities/{key}': crudItem('SMBD - Aset & Maintenance', 'fasilitas'),
  '/smbd/maintenances': {
    get: {
      tags: ['SMBD - Aset & Maintenance'],
      summary: 'Daftar jadwal dan riwayat maintenance',
      security,
      responses: {
        '200': { description: 'Daftar maintenance berhasil diambil' },
        ...commonErrorResponses,
      },
    },
    post: {
      tags: ['SMBD - Aset & Maintenance'],
      summary: 'Buat jadwal maintenance baru',
      security,
      responses: {
        '201': { description: 'Maintenance berhasil dibuat' },
        ...commonErrorResponses,
      },
    },
  },
  '/smbd/maintenances/{id}/status': {
    patch: {
      tags: ['SMBD - Aset & Maintenance'],
      summary: 'Perbarui status maintenance',
      security,
      parameters: [
        { name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } },
      ],
      responses: {
        '200': { description: 'Status maintenance berhasil diperbarui' },
        ...commonErrorResponses,
      },
    },
  },
};
