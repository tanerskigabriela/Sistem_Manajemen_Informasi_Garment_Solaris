import { useState } from 'react';
import { Alert, Button, Textarea } from '../../components/ui';
import { produksiApi, type SpkRow } from '../../lib/api/produksi';
import { formatDate, formatNumber } from '../../lib/format';
import { parseApiError } from '../../lib/http';
import { reasonRequired, validateForm } from '../../lib/validation';
import ApprovalPage from '../order/ApprovalPage';
import { Card, DataTable, SuccessButton, sortSizes, useLoad } from '../order/shared';

// SCR-08 Persetujuan, tab "SPK" (FSD-2.11, mockup Gambar 3.8). Hanya Pimpinan.
// Halaman dan tab "Order" milik B; komponen ini mengisi tab SPK lewat prop spkTab.

/** Dipakai di App.tsx untuk route /persetujuan: halaman B + tab SPK milik C. */
export function PersetujuanPage() {
  const pending = useLoad(() => produksiApi.spkList({ status: 'MENUNGGU_PERSETUJUAN' }), []);
  return (
    <ApprovalPage
      spkCount={pending.loading ? undefined : (pending.data?.rows.length ?? 0)}
      spkTab={<SpkApprovalTab list={pending} />}
    />
  );
}

type PendingList = ReturnType<typeof useLoad<{ rows: SpkRow[] }>>;

export default function SpkApprovalTab({ list }: { list: PendingList }) {
  const [selected, setSelected] = useState<SpkRow | null>(null);
  const [flash, setFlash] = useState<string | null>(null);
  const rows = list.data?.rows ?? [];
  const current = selected && rows.some((r) => r.spk_id === selected.spk_id) ? selected : null;

  // KONTRAK 15.5 Persetujuan tab SPK: tabel SPK menunggu, lalu rincian ukuran dan keputusan di bawahnya
  return (
    <>
      {flash && <Alert className="mb-4" variant="success" message={flash} onClose={() => setFlash(null)} />}
      <Card className="mb-5">
        <DataTable
          columns={[
            { key: 'no', header: 'Nomor SPK', render: (s: SpkRow) => <span className="font-semibold">{s.spk_no}</span> },
            { key: 'order', header: 'Order', render: (s: SpkRow) => s.order_code },
            { key: 'style', header: 'Style', render: (s: SpkRow) => `${s.item_code} · ${s.item_name} · ${s.color}` },
            { key: 'lini', header: 'Lini', render: (s: SpkRow) => s.line_name },
            { key: 'target', header: 'Target', render: (s: SpkRow) => formatDate(s.target_date) },
            { key: 'jumlah', header: 'Jumlah', align: 'right', render: (s: SpkRow) => formatNumber(s.total_qty) },
            {
              key: 'aksi',
              header: '',
              align: 'right',
              render: (s: SpkRow) => (
                <Button size="sm" variant={current?.spk_id === s.spk_id ? 'primary' : 'secondary'} onClick={() => setSelected(s)}>
                  Tinjau
                </Button>
              ),
            },
          ]}
          rows={rows}
          rowKey={(s) => s.spk_id}
          selectedKey={current?.spk_id}
          loading={list.loading}
          error={list.error}
          onRetry={list.reload}
          emptyMessage="Tidak ada SPK yang menunggu persetujuan."
        />
      </Card>

      {current ? (
        <Card title={`${current.spk_no} — rincian ukuran`}>
          <SpkDecisionPanel
            key={current.spk_id}
            row={current}
            onDone={async (message) => {
              setFlash(message);
              setSelected(null);
              await list.reload();
            }}
          />
        </Card>
      ) : (
        rows.length > 0 && (
          <p className="text-center text-sm text-ink-muted">Klik Tinjau pada SPK untuk melihat rincian ukuran dan memberi keputusan.</p>
        )
      )}
    </>
  );
}

function SpkDecisionPanel({ row, onDone }: { row: SpkRow; onDone: (message: string) => Promise<void> }) {
  const detail = useLoad(() => produksiApi.spk(row.spk_id), [row.spk_id]);
  const [reason, setReason] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<'approve' | 'reject' | null>(null);
  const d = detail.data;

  async function approve() {
    setBusy('approve');
    setError(null);
    try {
      const res = await produksiApi.approveSpk(row.spk_id);
      const note = res.data.order_status === 'DALAM_PRODUKSI' ? ' Order kini berstatus Dalam Produksi.' : '';
      await onDone(`SPK ${row.spk_no} disetujui.${note}`);
    } catch (err) {
      setError(parseApiError(err).message);
    } finally {
      setBusy(null);
    }
  }

  async function reject() {
    const invalid = validateForm({ reason }, { reason: [reasonRequired()] }).reason;
    if (invalid) {
      setError(invalid);
      return;
    }
    setBusy('reject');
    setError(null);
    try {
      await produksiApi.rejectSpk(row.spk_id, reason.trim());
      await onDone(`SPK ${row.spk_no} ditolak. Data bahan style dibuka kembali untuk PPIC.`);
    } catch (err) {
      setError(parseApiError(err).message);
    } finally {
      setBusy(null);
    }
  }

  if (detail.loading) return <p className="text-sm text-ink-muted">Memuat detail SPK...</p>;
  if (detail.error || !d)
    return <Alert variant="danger" title="Gagal memuat data" message={detail.error ?? 'Data tidak ditemukan.'} onRetry={detail.reload} />;

  const sizeOrder = sortSizes(d.sizes.map((z) => z.size));
  const sizes = sizeOrder.map((s) => d.sizes.find((z) => z.size === s)!);
  const th = 'border-b border-line px-3 py-2.5 text-right text-[12px] font-bold text-ink-muted';
  const td = 'border-b border-line-table px-3 py-2.5 text-right';

  return (
    <div className="space-y-4">
      <p className="text-[12.5px] text-ink-muted">
        {d.order_code} · {d.item_code} {d.item_name} · {d.color} · {d.line_name} · target {formatDate(d.target_date)} · diajukan oleh{' '}
        {d.created_by_name}
      </p>

      <div className="overflow-x-auto">
        <table className="w-full text-[13.5px]">
          <thead>
            <tr>
              <th className={`${th} text-left`}>Ukuran</th>
              {sizes.map((z) => (
                <th key={z.size} className={th}>
                  {z.size}
                </th>
              ))}
              <th className={th}>Total</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td className={`${td} text-left`}>Jumlah</td>
              {sizes.map((z) => (
                <td key={z.size} className={td}>
                  {formatNumber(z.qty)}
                </td>
              ))}
              <td className={`${td} font-semibold`}>{formatNumber(d.total_qty)}</td>
            </tr>
          </tbody>
        </table>
      </div>

      {error && <Alert variant="danger" message={error} />}

      <Textarea
        label="Alasan (wajib bila menolak)"
        placeholder="Tulis di sini…"
        rows={3}
        maxLength={500}
        value={reason}
        onChange={(e) => setReason(e.target.value)}
      />

      <div className="flex justify-end gap-3">
        <Button variant="danger" className="px-6" loading={busy === 'reject'} disabled={busy !== null} onClick={reject}>
          Tolak
        </Button>
        <SuccessButton disabled={busy !== null} onClick={approve}>
          {busy === 'approve' ? 'Menyimpan...' : 'Setujui SPK'}
        </SuccessButton>
      </div>
    </div>
  );
}
