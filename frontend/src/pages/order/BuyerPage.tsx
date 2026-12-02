import { useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { Alert, Button, Input } from '../../components/ui';
import { useAuth } from '../../contexts/AuthContext';
import { orderApi, type Buyer } from '../../lib/api/order';
import { Card, DataTable, PageHeader, useLoad, type Col } from './shared';

// SCR-04 Data Buyer (FSD 2.3), halaman 1: Daftar Buyer.
// Tambah/Ubah dibuka di halaman kedua (BuyerFormPage) dan hanya untuk MARKETING; PIMPINAN hanya melihat.

export default function BuyerPage() {
  const { user } = useAuth();
  const canEdit = user?.role_code === 'MARKETING';
  const navigate = useNavigate();
  const location = useLocation();
  const flash = (location.state as { flash?: string } | null)?.flash ?? null;

  const [q, setQ] = useState('');
  const [query, setQuery] = useState({ q: '', page: 1, per_page: 100 });
  const list = useLoad(() => orderApi.buyers(query), [query]);

  const columns: Col<Buyer>[] = [
    { key: 'buyer_name', header: 'Nama Buyer', render: (b) => b.buyer_name },
    { key: 'buyer_code', header: 'Kode', render: (b) => <span className="font-bold">{b.buyer_code}</span> },
    { key: 'jenis', header: 'Jenis', render: (b) => (b.buyer_type === 'ASING' ? 'Asing' : 'Lokal') },
    { key: 'kota', header: 'Kota', render: (b) => b.city },
    { key: 'kontak', header: 'Kontak', render: (b) => `${b.contact_name} — ${b.phone}` },
    ...(canEdit
      ? [
          {
            key: 'aksi',
            header: 'Aksi',
            render: (b: Buyer) => (
              <button
                type="button"
                className="font-semibold text-ink underline hover:text-brand"
                onClick={(e) => {
                  e.stopPropagation();
                  navigate(`/buyer/${b.id}/ubah`);
                }}
              >
                Ubah
              </button>
            ),
          },
        ]
      : []),
  ];

  return (
    <div>
      <PageHeader
        code="SCR-04"
        title="Data Buyer"
        subtitle="Kode buyer dipakai untuk membentuk kode barang (BBB-JJ-NNNN)"
        actions={canEdit && <Button onClick={() => navigate('/buyer/baru')}>+ Tambah Buyer</Button>}
      />

      {flash && <Alert className="mb-4" variant="success" message={flash} onClose={() => navigate(location.pathname, { replace: true })} />}

      {/* 1. Daftar Buyer */}
      <Card title="Daftar Buyer">
        <div className="mb-4 flex gap-2">
          <Input
            placeholder="Cari kode atau nama buyer"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && setQuery({ ...query, q, page: 1 })}
            containerClassName="flex-1"
          />
          <Button variant="secondary" onClick={() => setQuery({ ...query, q, page: 1 })}>
            Cari
          </Button>
        </div>
        {canEdit && <p className="mb-3 text-xs text-ink-muted">Klik salah satu buyer untuk mengubah datanya.</p>}
        <DataTable
          columns={columns}
          rows={list.data?.rows ?? []}
          rowKey={(b) => b.id}
          onRowClick={canEdit ? (b) => navigate(`/buyer/${b.id}/ubah`) : undefined}
          loading={list.loading}
          error={list.error}
          onRetry={list.reload}
          emptyMessage="Belum ada buyer."
        />
      </Card>
    </div>
  );
}
