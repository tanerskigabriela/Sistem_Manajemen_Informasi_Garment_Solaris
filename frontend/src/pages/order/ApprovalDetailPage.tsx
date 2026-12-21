import { useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { Alert, Button, Textarea } from '../../components/ui';
import { formatCurrency, formatDate, formatNumber, formatPercent } from '../../lib/format';
import { parseApiError } from '../../lib/http';
import { orderApi } from '../../lib/api/order';
import { reasonRequired } from '../../lib/validation';
import { BackLink, Card, ColorChip, DataTable, PageHeader, SuccessButton, useLoad } from './shared';

// SCR-08 Persetujuan, tab Order, halaman 2 (/persetujuan/order/{id}). Hanya Pimpinan.
// 3 rincian order, 4 alasan, 5 Setujui, 6 Tolak (FSD 2.6). Setelah diputuskan kembali ke daftar.

export default function ApprovalDetailPage() {
  const { id = '' } = useParams();
  const navigate = useNavigate();
  const order = useLoad(() => orderApi.order(id), [id]);
  const [reason, setReason] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<'approve' | 'reject' | null>(null);
  const o = order.data;

  const done = (message: string) => navigate('/persetujuan', { state: { flash: message } });

  async function approve() {
    if (!o) return;
    setBusy('approve');
    setError(null);
    try {
      await orderApi.approve(id);
      done(`Order ${o.order_code} disetujui.`);
    } catch (err) {
      setError(parseApiError(err).message);
    } finally {
      setBusy(null);
    }
  }

  async function reject() {
    if (!o) return;
    const reasonError = reasonRequired()(reason);
    if (reasonError) {
      setError(reasonError);
      return;
    }
    setBusy('reject');
    setError(null);
    try {
      await orderApi.reject(id, reason);
      done(`Order ${o.order_code} ditolak.`);
    } catch (err) {
      setError(parseApiError(err).message);
    } finally {
      setBusy(null);
    }
  }

  type D = NonNullable<typeof o>['details'][number];

  return (
    <div>
      <BackLink to="/persetujuan" label="Daftar Persetujuan" />
      <PageHeader code="SCR-08" title="Persetujuan Order" subtitle="Periksa rincian order lalu setujui atau tolak" />

      {order.loading ? (
        <p className="text-sm text-ink-muted">Memuat detail order...</p>
      ) : order.error || !o ? (
        <Alert variant="danger" title="Gagal memuat data" message={order.error ?? 'Data tidak ditemukan.'} onRetry={order.reload} />
      ) : (
        <Card className="max-w-5xl">
          <div className="space-y-4">
            {/* 3. Rincian order */}
            <div>
              <h2 className="text-xl font-semibold text-ink">
                {o.order_code} · {o.buyer_name} · {o.scheme}
              </h2>
              <p className="mt-1 text-xs text-ink-muted">
                Deadline {formatDate(o.deadline)} · batas reject {formatPercent(o.reject_limit_pct)} · sanksi: {o.late_penalty}
              </p>
            </div>

            <DataTable
              columns={[
                { key: 'kode', header: 'Kode barang', render: (d: D) => d.item_code },
                { key: 'style', header: 'Style', render: (d: D) => d.buyer_style_name ?? d.item_name },
                { key: 'warna', header: 'Warna', render: (d: D) => <ColorChip color={d.color} /> },
                { key: 'qty', header: 'Jumlah', align: 'right', render: (d: D) => formatNumber(d.sizes.reduce((a, z) => a + z.qty - z.cancelled_qty, 0)) },
                { key: 'harga', header: 'Harga/pcs', align: 'right', render: (d: D) => formatCurrency(d.unit_price, o.currency) },
              ]}
              rows={o.details}
              rowKey={(d) => d.id}
            />
            <p className="text-xs text-ink-muted">
              Total {formatNumber(o.total_qty)} pcs · nilai {formatCurrency(o.total_value, o.currency)} · diajukan oleh {o.handled_by_name}
            </p>

            {o.status !== 'MENUNGGU_PERSETUJUAN' ? (
              // Order sudah diputuskan atau ditarik di tempat lain: tombol disembunyikan
              <Alert variant="info" message="Order ini tidak lagi menunggu persetujuan." />
            ) : (
              <>
                {error && <Alert variant="danger" message={error} />}

                {/* 4. Alasan */}
                <Textarea label="Alasan (wajib bila menolak)" rows={3} maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} />

                {/* 5-6. Setujui / Tolak */}
                <div className="flex gap-3">
                  <SuccessButton disabled={busy !== null} onClick={approve}>
                    {busy === 'approve' ? 'Menyimpan...' : 'Setujui'}
                  </SuccessButton>
                  <Button variant="danger" className="px-8" loading={busy === 'reject'} disabled={busy !== null} onClick={reject}>
                    Tolak
                  </Button>
                </div>
              </>
            )}
          </div>
        </Card>
      )}
    </div>
  );
}
