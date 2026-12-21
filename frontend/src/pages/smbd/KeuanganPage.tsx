import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  Alert,
  Badge,
  Button,
  Card,
  Input,
  Modal,
  Select,
} from '../../components/ui';
import { parseApiError } from '../../lib/http';
import type { PaginationMeta } from '../../types/api';
import {
  smbdGet,
  smbdPatch,
  smbdPost,
  useOptions,
  type CrudConfig,
} from './smbdApi';
import { SmbdCrudTab } from './SmbdCrudTab';
import { SmbdTabsPage } from './SmbdTabsPage';

const fmtNum = (n: number) =>
  new Intl.NumberFormat('id-ID', { maximumFractionDigits: 2 }).format(Number(n ?? 0));

/** Tanggal hari ini menurut jam lokal (WIB), format YYYY-MM-DD. */
function todayLocal(): string {
  const d = new Date();
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${d.getFullYear()}-${mm}-${dd}`;
}

interface InvoiceRow {
  id: string;
  invoice_no: string;
  order_id: string;
  order_code: string;
  level_code: string;
  buyer_name: string;
  invoice_type: string;
  currency: string;
  subtotal: number;
  discount: number;
  vat_amount: number;
  total: number;
  paid: number;
  outstanding: number;
  due_date: string;
  status: string;
}

interface InvoiceDetail extends InvoiceRow {
  payments: Array<{
    id: string;
    paid_date: string;
    amount: number;
    currency: string;
    payment_method: string;
    reference_no: string;
    bank_name: string;
    status: string;
  }>;
}

interface InvoicePreview {
  currency: string;
  dp_pct: number;
  vat_treatment: string;
  gross_amount: number;
  discount_amount: number;
  billed_subtotal: number;
  billed_discount: number;
  dp_count: number;
  ship_gross: number;
  ship_discount: number;
  remaining_subtotal: number;
  remaining_discount: number;
  subtotal: number;
  discount: number;
  vat_pct: number;
  vat_amount: number;
  total: number;
  exchange_rate: number;
  rate_source: 'IDR' | 'EXCHANGE_RATES' | 'KURS_ORDER';
}

const RATE_SOURCE_LABEL: Record<InvoicePreview['rate_source'], string> = {
  IDR: 'mata uang rupiah (kurs 1)',
  EXCHANGE_RATES: 'tabel kurs (tab Kurs) hari ini',
  KURS_ORDER: 'kurs kontrak order (kurs hari ini belum diisi)',
};

/** Baris rincian: keterangan asal angka di kiri, nilai di kanan. */
function BreakdownRow({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <div className={`flex justify-between gap-4 ${strong ? 'border-t border-line pt-1.5 font-bold text-ink' : ''}`}>
      <span>{label}</span>
      <span className="whitespace-nowrap text-right">{value}</span>
    </div>
  );
}

function InvoicePreviewPanel({ type, withShipment, p }: { type: string; withShipment: boolean; p: InvoicePreview }) {
  const cur = p.currency;
  const m = (n: number) => `${cur} ${fmtNum(n)}`;
  const dpFactor = p.dp_count > 0 ? `× (100% − ${fmtNum(p.dp_pct)}% DP)` : '(belum ada DP)';
  return (
    <div className="space-y-1 border border-line bg-strip px-3 py-2.5 text-[13px] text-ink-muted">
      <div className="mb-1 font-bold text-ink">Rincian perhitungan</div>
      <BreakdownRow label="Nilai bruto order = Σ (qty − qty batal) × harga satuan" value={m(p.gross_amount)} />
      <BreakdownRow label="Diskon order = Σ (qty − qty batal) × harga satuan × diskon %" value={m(p.discount_amount)} />
      {type === 'DP' && (
        <>
          <BreakdownRow label={`Subtotal = nilai bruto × DP minimum level ${fmtNum(p.dp_pct)}%`} value={m(p.subtotal)} />
          <BreakdownRow label={`Diskon = diskon order × ${fmtNum(p.dp_pct)}%`} value={m(p.discount)} />
        </>
      )}
      {type === 'PELUNASAN' && !withShipment && (
        <>
          <BreakdownRow label="Sudah ditagih (invoice DP/PELUNASAN tidak batal): subtotal" value={m(p.billed_subtotal)} />
          <BreakdownRow label="Sudah ditagih: diskon" value={m(p.billed_discount)} />
          <BreakdownRow label="Subtotal = nilai bruto − subtotal sudah ditagih" value={m(p.subtotal)} />
          <BreakdownRow label="Diskon = diskon order − diskon sudah ditagih" value={m(p.discount)} />
        </>
      )}
      {type === 'PELUNASAN' && withShipment && (
        <>
          <BreakdownRow label="Nilai kiriman = Σ qty dikirim × harga satuan" value={m(p.ship_gross)} />
          <BreakdownRow label="Diskon kiriman = Σ qty dikirim × harga satuan × diskon %" value={m(p.ship_discount)} />
          <BreakdownRow label="Sisa yang belum ditagih (batas atas)" value={m(p.remaining_subtotal)} />
          <BreakdownRow label={`Subtotal = nilai kiriman ${dpFactor}`} value={m(p.subtotal)} />
          <BreakdownRow label={`Diskon = diskon kiriman ${dpFactor}`} value={m(p.discount)} />
        </>
      )}
      <BreakdownRow
        label={
          p.vat_treatment === 'PPN'
            ? `PPN = (subtotal − diskon) × ${fmtNum(p.vat_pct)}% (tarif PPN berlaku di Jenis Pajak)`
            : 'PPN = 0 (level order PPN 0%)'
        }
        value={m(p.vat_amount)}
      />
      <BreakdownRow label="Total = subtotal − diskon + PPN" value={m(p.total)} strong />
      <BreakdownRow label={`Kurs ke rupiah (dari ${RATE_SOURCE_LABEL[p.rate_source]})`} value={fmtNum(p.exchange_rate)} />
      {p.vat_amount > 0 && (
        <div className="pt-1 text-xs">
          Saat diterbitkan, PPN Keluaran dicatat otomatis di tab Pajak dengan DPP = (subtotal − diskon) × kurs.
        </div>
      )}
    </div>
  );
}

function InvoicesTab() {
  const [rows, setRows] = useState<InvoiceRow[]>([]);
  const [meta, setMeta] = useState<PaginationMeta>({ current_page: 1, per_page: 20, total: 0, last_page: 1 });
  const [page, setPage] = useState(1);
  const [status, setStatus] = useState('');
  const [q, setQ] = useState('');
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const [detail, setDetail] = useState<InvoiceDetail | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [invoiceType, setInvoiceType] = useState('DP');
  const [orderId, setOrderId] = useState('');
  const [cancellationId, setCancellationId] = useState('');
  const [shipmentId, setShipmentId] = useState('');
  const [preview, setPreview] = useState<InvoicePreview | null>(null);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [dueDate, setDueDate] = useState('');
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const { options: orderOptions } = useOptions('orders-billable');
  const { options: cancelOptions } = useOptions('cancellations-approved');
  const { options: shipmentOptions } = useOptions('shipments', orderId ? { order_id: orderId } : undefined);

  const load = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const params: Record<string, unknown> = { page, per_page: 20 };
      if (status) params.status = status;
      if (q.trim()) params.q = q.trim();
      const res = await smbdGet<InvoiceRow[]>('/invoices', params);
      setRows(res.data ?? []);
      if (res.meta) setMeta(res.meta);
    } catch (err) {
      setErrorMsg(parseApiError(err).message);
    } finally {
      setLoading(false);
    }
  }, [page, status, q]);

  useEffect(() => {
    const t = window.setTimeout(() => void load(), 200);
    return () => window.clearTimeout(t);
  }, [load]);

  // Rincian nilai DP/PELUNASAN dihitung ulang setiap order, jenis, atau surat jalan berubah.
  useEffect(() => {
    setPreview(null);
    setPreviewError(null);
    if (!modalOpen || invoiceType === 'DENDA' || !orderId) return;
    let active = true;
    setPreviewLoading(true);
    smbdGet<InvoicePreview>('/invoices/preview', {
      order_id: orderId,
      invoice_type: invoiceType,
      shipment_id: invoiceType === 'PELUNASAN' && shipmentId ? shipmentId : undefined,
    })
      .then((res) => {
        if (active) setPreview(res.data);
      })
      .catch((err) => {
        if (active) setPreviewError(parseApiError(err).message);
      })
      .finally(() => {
        if (active) setPreviewLoading(false);
      });
    return () => {
      active = false;
    };
  }, [modalOpen, invoiceType, orderId, shipmentId]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setFormError(null);
    setSuccessMsg(null);
    try {
      const res = await smbdPost<{ invoice_id: string; invoice_no: string }>('/invoices', {
        // DENDA: order diambil backend dari pembatalan yang dipilih.
        order_id: invoiceType === 'DENDA' ? null : orderId,
        invoice_type: invoiceType,
        due_date: dueDate || null,
        shipment_id: invoiceType === 'PELUNASAN' ? shipmentId || null : null,
        cancellation_id: invoiceType === 'DENDA' ? cancellationId || null : null,
      });
      setModalOpen(false);
      setSuccessMsg(res.message ?? `Invoice ${res.data.invoice_no} berhasil diterbitkan.`);
      setDueDate('');
      setShipmentId('');
      setCancellationId('');
      await load();
    } catch (err) {
      setFormError(parseApiError(err).message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Card className="space-y-4">
      {errorMsg && <Alert variant="danger" message={errorMsg} onClose={() => setErrorMsg(null)} />}
      {successMsg && <Alert variant="success" message={successMsg} onClose={() => setSuccessMsg(null)} />}

      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="flex flex-wrap items-end gap-2.5">
          <Input
            placeholder="Cari no. invoice / order / buyer..."
            value={q}
            onChange={(e) => {
              setQ(e.target.value);
              setPage(1);
            }}
            containerClassName="min-w-[230px]"
          />
          <Select
            value={status}
            onChange={(e) => {
              setStatus(e.target.value);
              setPage(1);
            }}
            placeholder="Semua Status"
            options={[
              { value: 'BELUM_LUNAS', label: 'BELUM_LUNAS' },
              { value: 'LUNAS', label: 'LUNAS' },
              { value: 'BATAL', label: 'BATAL' },
            ]}
          />
        </div>
        <Button variant="primary" onClick={() => { setFormError(null); setModalOpen(true); }}>
          + Terbitkan Invoice
        </Button>
      </div>

      <div className="overflow-x-auto border border-line">
        <table className="w-full border-collapse text-left text-[13px]">
          <thead className="bg-strip text-xs font-bold uppercase text-ink-muted">
            <tr>
              <th className="border-b border-line px-3 py-2.5">No. Invoice</th>
              <th className="border-b border-line px-3 py-2.5">Order / Buyer</th>
              <th className="border-b border-line px-3 py-2.5">Jenis</th>
              <th className="border-b border-line px-3 py-2.5 text-right">Total</th>
              <th className="border-b border-line px-3 py-2.5 text-right">Terbayar</th>
              <th className="border-b border-line px-3 py-2.5 text-right">Sisa</th>
              <th className="border-b border-line px-3 py-2.5">Jatuh Tempo</th>
              <th className="border-b border-line px-3 py-2.5">Status</th>
              <th className="border-b border-line px-3 py-2.5 text-right">Aksi</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr><td colSpan={9} className="px-3 py-6 text-center text-ink-muted">Memuat invoice...</td></tr>
            ) : rows.length === 0 ? (
              <tr><td colSpan={9} className="px-3 py-6 text-center text-ink-muted">Belum ada invoice.</td></tr>
            ) : (
              rows.map((r) => (
                <tr key={r.id} className="border-b border-line hover:bg-strip/40">
                  <td className="px-3 py-2 font-mono font-semibold">{r.invoice_no}</td>
                  <td className="px-3 py-2">
                    <div className="font-mono text-xs font-semibold">{r.order_code}</div>
                    <div className="text-xs text-ink-muted">{r.buyer_name}</div>
                  </td>
                  <td className="px-3 py-2"><Badge tone="neutral">{r.invoice_type}</Badge></td>
                  <td className="px-3 py-2 text-right font-mono">{r.currency} {fmtNum(r.total)}</td>
                  <td className="px-3 py-2 text-right font-mono">{fmtNum(r.paid)}</td>
                  <td className="px-3 py-2 text-right font-mono font-semibold">{fmtNum(r.outstanding)}</td>
                  <td className="px-3 py-2">{r.due_date.slice(0, 10)}</td>
                  <td className="px-3 py-2">
                    <Badge tone={r.status === 'LUNAS' ? 'success' : r.status === 'BATAL' ? 'danger' : 'warning'}>
                      {r.status}
                    </Badge>
                  </td>
                  <td className="px-3 py-2 text-right">
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={async () => {
                        try {
                          const res = await smbdGet<InvoiceDetail>(`/invoices/${r.id}`);
                          setDetail(res.data);
                        } catch (err) {
                          setErrorMsg(parseApiError(err).message);
                        }
                      }}
                    >
                      Detail
                    </Button>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      <div className="flex items-center justify-between text-xs text-ink-muted">
        <span>Total {meta.total} invoice — Halaman {meta.current_page} dari {meta.last_page}</span>
        <div className="flex gap-2">
          <Button size="sm" variant="secondary" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>Sebelumnya</Button>
          <Button size="sm" variant="secondary" disabled={page >= meta.last_page} onClick={() => setPage((p) => p + 1)}>Berikutnya</Button>
        </div>
      </div>

      <Modal open={Boolean(detail)} onClose={() => setDetail(null)} title={`Detail Invoice ${detail?.invoice_no ?? ''}`} size="lg">
        {detail && (
          <div className="space-y-3 text-xs">
            <div className="grid grid-cols-2 gap-2">
              <div>Order: <strong>{detail.order_code}</strong> ({detail.level_code})</div>
              <div>Buyer: <strong>{detail.buyer_name}</strong></div>
              <div>Subtotal: <strong>{detail.currency} {fmtNum(detail.subtotal)}</strong></div>
              <div>Diskon: <strong>{fmtNum(detail.discount)}</strong></div>
              <div>PPN: <strong>{fmtNum(detail.vat_amount)}</strong></div>
              <div>Sisa Tagihan: <strong>{detail.currency} {fmtNum(detail.outstanding)}</strong></div>
            </div>
            <div className="font-bold uppercase text-ink-muted pt-2">Riwayat Pembayaran</div>
            {detail.payments.length === 0 ? (
              <p className="text-ink-muted">Belum ada pembayaran.</p>
            ) : (
              <table className="w-full border-collapse border border-line text-left">
                <thead className="bg-strip">
                  <tr>
                    <th className="border-b border-line px-2 py-1.5">Tanggal</th>
                    <th className="border-b border-line px-2 py-1.5">Metode</th>
                    <th className="border-b border-line px-2 py-1.5">Referensi</th>
                    <th className="border-b border-line px-2 py-1.5 text-right">Jumlah</th>
                    <th className="border-b border-line px-2 py-1.5">Status</th>
                  </tr>
                </thead>
                <tbody>
                  {detail.payments.map((p) => (
                    <tr key={p.id} className="border-b border-line">
                      <td className="px-2 py-1.5">{p.paid_date.slice(0, 10)}</td>
                      <td className="px-2 py-1.5">{p.payment_method}</td>
                      <td className="px-2 py-1.5 font-mono">{p.reference_no}</td>
                      <td className="px-2 py-1.5 text-right font-mono">{fmtNum(p.amount)}</td>
                      <td className="px-2 py-1.5">{p.status}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        )}
      </Modal>

      <Modal
        open={modalOpen}
        onClose={() => !saving && setModalOpen(false)}
        title="Terbitkan Invoice (sp_issue_invoice)"
        size="lg"
        footer={
          <>
            <Button variant="secondary" disabled={saving} onClick={() => setModalOpen(false)}>Batal</Button>
            <Button variant="primary" loading={saving} type="submit" form="issue-invoice-form">Terbitkan</Button>
          </>
        }
      >
        <form id="issue-invoice-form" onSubmit={handleSubmit} className="space-y-3.5">
          {formError && <Alert variant="danger" message={formError} />}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Select
              label="Jenis Invoice"
              required
              value={invoiceType}
              onChange={(e) => {
                setInvoiceType(e.target.value);
                setOrderId('');
                setShipmentId('');
                setCancellationId('');
              }}
              options={[
                { value: 'DP', label: 'DP' },
                { value: 'PELUNASAN', label: 'PELUNASAN' },
                { value: 'DENDA', label: 'DENDA' },
              ]}
            />
            {invoiceType !== 'DENDA' && (
              <Select
                label="Order"
                required
                value={orderId}
                onChange={(e) => {
                  setOrderId(e.target.value);
                  setShipmentId('');
                }}
                placeholder="-- Pilih Order --"
                options={orderOptions}
              />
            )}
            {invoiceType === 'DENDA' && (
              <Select
                label="Pembatalan Disetujui"
                required
                value={cancellationId}
                onChange={(e) => setCancellationId(e.target.value)}
                placeholder="-- Pilih Pembatalan --"
                options={cancelOptions}
              />
            )}
            {invoiceType === 'PELUNASAN' && (
              <Select
                label="Surat Jalan (opsional)"
                value={shipmentId}
                onChange={(e) => setShipmentId(e.target.value)}
                placeholder="-- Tanpa Surat Jalan --"
                options={shipmentOptions}
              />
            )}
            <Input
              label="Jatuh Tempo (kosong = otomatis termin buyer)"
              type="date"
              value={dueDate}
              onChange={(e) => setDueDate(e.target.value)}
            />
          </div>
          {invoiceType === 'DENDA' && (
            <div className="border border-line bg-strip px-3 py-2.5 text-[13px] text-ink-muted">
              Subtotal invoice denda diambil dari nilai denda pada pembatalan yang dipilih
              (order_cancellations.penalty_amount), tanpa diskon dan tanpa PPN.
            </div>
          )}
          {invoiceType !== 'DENDA' && !orderId && (
            <div className="text-[13px] text-ink-muted">Pilih order untuk melihat rincian nilai invoice.</div>
          )}
          {previewLoading && <div className="text-[13px] text-ink-muted">Menghitung nilai invoice...</div>}
          {previewError && <Alert variant="danger" message={previewError} />}
          {preview && invoiceType !== 'DENDA' && (
            <InvoicePreviewPanel type={invoiceType} withShipment={invoiceType === 'PELUNASAN' && !!shipmentId} p={preview} />
          )}
        </form>
      </Modal>
    </Card>
  );
}

interface PaymentTargetInfo {
  currency: string;
  target_total: number;
  paid: number;
  outstanding: number;
  exchange_rate: number | null;
}

interface PaymentRow {
  id: string;
  paid_date: string;
  direction: string;
  target_label: string;
  amount: number;
  currency: string;
  payment_method: string;
  reference_no: string;
  bank_account_label: string;
  status: string;
}

function PaymentsTab() {
  const [rows, setRows] = useState<PaymentRow[]>([]);
  const [meta, setMeta] = useState<PaginationMeta>({ current_page: 1, per_page: 20, total: 0, last_page: 1 });
  const [page, setPage] = useState(1);
  const [direction, setDirection] = useState('');
  const [status, setStatus] = useState('');
  const [q, setQ] = useState('');
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const [modalOpen, setModalOpen] = useState(false);
  const [targetType, setTargetType] = useState<'INVOICE' | 'BILL' | 'REFUND'>('INVOICE');
  const [targetId, setTargetId] = useState('');
  const [bankAccountId, setBankAccountId] = useState('');
  const [amount, setAmount] = useState('');
  const [paymentMethod, setPaymentMethod] = useState('TRANSFER');
  const [referenceNo, setReferenceNo] = useState('');
  const [paidDate, setPaidDate] = useState(todayLocal());
  const [payStatus, setPayStatus] = useState('BERHASIL');
  const [target, setTarget] = useState<PaymentTargetInfo | null>(null);
  const [targetError, setTargetError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const targetOptionName =
    targetType === 'INVOICE'
      ? 'invoices-open'
      : targetType === 'BILL'
        ? 'bills-open'
        : 'cancellations-approved';
  const { options: targetOptions } = useOptions(targetOptionName);
  const { options: bankOptions } = useOptions('bank-accounts');

  const load = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const params: Record<string, unknown> = { page, per_page: 20 };
      if (direction) params.direction = direction;
      if (status) params.status = status;
      if (q.trim()) params.q = q.trim();
      const res = await smbdGet<PaymentRow[]>('/payments', params);
      setRows(res.data ?? []);
      if (res.meta) setMeta(res.meta);
    } catch (err) {
      setErrorMsg(parseApiError(err).message);
    } finally {
      setLoading(false);
    }
  }, [page, direction, status, q]);

  useEffect(() => {
    const t = window.setTimeout(() => void load(), 200);
    return () => window.clearTimeout(t);
  }, [load]);

  // Sisa tagihan dan kurs diambil dari server setiap tujuan atau tanggal bayar berubah;
  // jumlah langsung diisi sisa tagihan (boleh diubah untuk pembayaran sebagian).
  useEffect(() => {
    setTarget(null);
    setTargetError(null);
    if (!modalOpen || !targetId || !paidDate) return;
    let active = true;
    smbdGet<PaymentTargetInfo>('/payments/preview', { target_type: targetType, target_id: targetId, paid_date: paidDate })
      .then((res) => {
        if (!active) return;
        setTarget(res.data);
        setAmount(String(res.data.outstanding));
      })
      .catch((err) => {
        if (active) setTargetError(parseApiError(err).message);
      });
    return () => {
      active = false;
    };
  }, [modalOpen, targetType, targetId, paidDate]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setFormError(null);
    setSuccessMsg(null);
    try {
      const res = await smbdPost('/payments', {
        target_type: targetType,
        target_id: targetId,
        bank_account_id: bankAccountId,
        amount: Number(amount),
        payment_method: paymentMethod,
        reference_no: referenceNo,
        paid_date: paidDate,
        status: payStatus,
      });
      setModalOpen(false);
      setSuccessMsg(res.message ?? 'Pembayaran berhasil dicatat.');
      setTargetId('');
      setAmount('');
      setReferenceNo('');
      await load();
    } catch (err) {
      setFormError(parseApiError(err).message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Card className="space-y-4">
      {errorMsg && <Alert variant="danger" message={errorMsg} onClose={() => setErrorMsg(null)} />}
      {successMsg && <Alert variant="success" message={successMsg} onClose={() => setSuccessMsg(null)} />}

      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="flex flex-wrap items-end gap-2.5">
          <Input
            placeholder="Cari no. referensi / tujuan..."
            value={q}
            onChange={(e) => { setQ(e.target.value); setPage(1); }}
            containerClassName="min-w-[220px]"
          />
          <Select
            value={direction}
            onChange={(e) => { setDirection(e.target.value); setPage(1); }}
            placeholder="Semua Arah"
            options={[
              { value: 'MASUK', label: 'MASUK' },
              { value: 'KELUAR', label: 'KELUAR' },
            ]}
          />
          <Select
            value={status}
            onChange={(e) => { setStatus(e.target.value); setPage(1); }}
            placeholder="Semua Status"
            options={[
              { value: 'BERHASIL', label: 'BERHASIL' },
              { value: 'PENDING', label: 'PENDING' },
              { value: 'GAGAL', label: 'GAGAL' },
            ]}
          />
        </div>
        <Button variant="primary" onClick={() => { setFormError(null); setModalOpen(true); }}>
          + Catat Pembayaran
        </Button>
      </div>

      <div className="overflow-x-auto border border-line">
        <table className="w-full border-collapse text-left text-[13px]">
          <thead className="bg-strip text-xs font-bold uppercase text-ink-muted">
            <tr>
              <th className="border-b border-line px-3 py-2.5">Tanggal</th>
              <th className="border-b border-line px-3 py-2.5">Arah</th>
              <th className="border-b border-line px-3 py-2.5">Tujuan</th>
              <th className="border-b border-line px-3 py-2.5 text-right">Jumlah</th>
              <th className="border-b border-line px-3 py-2.5">Metode</th>
              <th className="border-b border-line px-3 py-2.5">Referensi</th>
              <th className="border-b border-line px-3 py-2.5">Rekening</th>
              <th className="border-b border-line px-3 py-2.5">Status</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr><td colSpan={8} className="px-3 py-6 text-center text-ink-muted">Memuat pembayaran...</td></tr>
            ) : rows.length === 0 ? (
              <tr><td colSpan={8} className="px-3 py-6 text-center text-ink-muted">Belum ada pembayaran.</td></tr>
            ) : (
              rows.map((r) => (
                <tr key={r.id} className="border-b border-line hover:bg-strip/40">
                  <td className="px-3 py-2">{r.paid_date.slice(0, 10)}</td>
                  <td className="px-3 py-2">
                    <Badge tone={r.direction === 'MASUK' ? 'success' : 'warning'}>{r.direction}</Badge>
                  </td>
                  <td className="px-3 py-2 font-mono text-xs">{r.target_label}</td>
                  <td className="px-3 py-2 text-right font-mono">{r.currency} {fmtNum(r.amount)}</td>
                  <td className="px-3 py-2">{r.payment_method}</td>
                  <td className="px-3 py-2 font-mono text-xs">{r.reference_no}</td>
                  <td className="px-3 py-2 text-xs">{r.bank_account_label}</td>
                  <td className="px-3 py-2">
                    <Badge tone={r.status === 'BERHASIL' ? 'success' : r.status === 'GAGAL' ? 'danger' : 'warning'}>
                      {r.status}
                    </Badge>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      <div className="flex items-center justify-between text-xs text-ink-muted">
        <span>Total {meta.total} pembayaran — Halaman {meta.current_page} dari {meta.last_page}</span>
        <div className="flex gap-2">
          <Button size="sm" variant="secondary" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>Sebelumnya</Button>
          <Button size="sm" variant="secondary" disabled={page >= meta.last_page} onClick={() => setPage((p) => p + 1)}>Berikutnya</Button>
        </div>
      </div>

      <Modal
        open={modalOpen}
        onClose={() => !saving && setModalOpen(false)}
        title="Catat Pembayaran (sp_record_payment)"
        size="lg"
        footer={
          <>
            <Button variant="secondary" disabled={saving} onClick={() => setModalOpen(false)}>Batal</Button>
            <Button variant="primary" loading={saving} type="submit" form="record-payment-form">Simpan</Button>
          </>
        }
      >
        <form id="record-payment-form" onSubmit={handleSubmit} className="space-y-3.5">
          {formError && <Alert variant="danger" message={formError} />}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Select
              label="Jenis Pembayaran"
              required
              value={targetType}
              onChange={(e) => {
                setTargetType(e.target.value as 'INVOICE' | 'BILL' | 'REFUND');
                setTargetId('');
              }}
              options={[
                { value: 'INVOICE', label: 'Penerimaan dari Buyer (Invoice)' },
                { value: 'BILL', label: 'Pembayaran ke Supplier (Tagihan)' },
                { value: 'REFUND', label: 'Refund Pembatalan Order' },
              ]}
            />
            <Select
              label="Tujuan"
              required
              value={targetId}
              onChange={(e) => setTargetId(e.target.value)}
              placeholder="-- Pilih Tujuan --"
              options={targetOptions}
            />
            <Select
              label="Rekening Perusahaan"
              required
              value={bankAccountId}
              onChange={(e) => setBankAccountId(e.target.value)}
              placeholder="-- Pilih Rekening --"
              options={bankOptions}
            />
            <Input
              label={target ? `Jumlah (${target.currency}, maks. sisa ${fmtNum(target.outstanding)})` : 'Jumlah'}
              type="number"
              min={0.01}
              max={target ? target.outstanding : undefined}
              step="any"
              required
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
            />
            <Select
              label="Metode Pembayaran"
              required
              value={paymentMethod}
              onChange={(e) => setPaymentMethod(e.target.value)}
              options={['TRANSFER', 'TT', 'LC', 'GIRO', 'TUNAI'].map((m) => ({ value: m, label: m }))}
            />
            <Input label="No. Referensi" required maxLength={30} value={referenceNo} onChange={(e) => setReferenceNo(e.target.value)} />
            <Input label="Tanggal Bayar" type="date" required value={paidDate} onChange={(e) => setPaidDate(e.target.value)} />
            <Select
              label="Status"
              required
              value={payStatus}
              onChange={(e) => setPayStatus(e.target.value)}
              options={[
                { value: 'BERHASIL', label: 'BERHASIL' },
                { value: 'PENDING', label: 'PENDING' },
                { value: 'GAGAL', label: 'GAGAL' },
              ]}
            />
          </div>
          {targetError && <Alert variant="danger" message={targetError} />}
          {target && (
            <div className="space-y-1 border border-line bg-strip px-3 py-2.5 text-[13px] text-ink-muted">
              <div className="mb-1 font-bold text-ink">Asal angka</div>
              <BreakdownRow label="Total tagihan" value={`${target.currency} ${fmtNum(target.target_total)}`} />
              <BreakdownRow label="Sudah dibayar (BERHASIL + PENDING)" value={`${target.currency} ${fmtNum(target.paid)}`} />
              <BreakdownRow label="Sisa = total − sudah dibayar (isian awal Jumlah)" value={`${target.currency} ${fmtNum(target.outstanding)}`} strong />
              <BreakdownRow
                label={`Kurs ${target.currency} ke rupiah pada ${paidDate} (tab Kurs)`}
                value={target.exchange_rate === null ? 'belum ada' : fmtNum(target.exchange_rate)}
              />
              {target.exchange_rate === null && (
                <div className="pt-1 text-xs text-danger">
                  Kurs belum diisi untuk tanggal ini atau sebelumnya. Tambahkan dulu di tab Kurs.
                </div>
              )}
            </div>
          )}
        </form>
      </Modal>
    </Card>
  );
}

const supplierBillsConfig: CrudConfig = {
  path: 'supplier-bills',
  title: 'Tagihan Supplier',
  pk: ['id'],
  columns: [
    { name: 'po_id', label: 'Purchase Order', type: 'uuid', required: true, options: 'purchase-orders-approved', displayField: 'po_label' },
    { name: 'supplier_invoice_no', label: 'No. Invoice Supplier', type: 'string', required: true, max: 30 },
    { name: 'bill_date', label: 'Tgl Tagihan', type: 'date', required: true },
    { name: 'due_date', label: 'Jatuh Tempo', type: 'date', required: true },
    { name: 'currency', label: 'Mata Uang', type: 'string', required: true, max: 3 },
    { name: 'total', label: 'Total', type: 'decimal', required: true, min: 0.01 },
  ],
  allowCreate: true,
  allowUpdate: false,
  allowDelete: false,
};

const exchangeRatesConfig: CrudConfig = {
  path: 'exchange-rates',
  title: 'Kurs',
  pk: ['currency', 'rate_date'],
  columns: [
    { name: 'currency', label: 'Mata Uang (USD, EUR, ...)', type: 'string', required: true, max: 3, readOnlyOnEdit: true },
    { name: 'rate_date', label: 'Tanggal Kurs', type: 'date', required: true, readOnlyOnEdit: true },
    { name: 'rate', label: 'Kurs ke Rupiah', type: 'decimal', required: true, min: 0.0001 },
    { name: 'source', label: 'Sumber Kurs', type: 'string', required: true, max: 60 },
  ],
  allowCreate: true,
  allowUpdate: true,
  allowDelete: false,
};

interface TaxRow {
  id: string;
  tax_name: string;
  rate_pct: number;
  tax_year: number;
  tax_month: number;
  tax_base_amount: number;
  tax_amount: number;
  tax_invoice_no: string | null;
  reference_type: string;
  reference_no: string;
  ntpn: string | null;
  status: string;
  deposit_date: string | null;
}

function TaxesTab() {
  const [rows, setRows] = useState<TaxRow[]>([]);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [depositing, setDepositing] = useState<TaxRow | null>(null);
  const [ntpn, setNtpn] = useState('');
  const [depositDate, setDepositDate] = useState(todayLocal());
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await smbdGet<TaxRow[]>('/taxes');
      setRows(res.data ?? []);
    } catch (err) {
      setErrorMsg(parseApiError(err).message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const handleDeposit = async (e: FormEvent) => {
    e.preventDefault();
    if (!depositing) return;
    setSaving(true);
    setFormError(null);
    try {
      await smbdPatch(`/taxes/${depositing.id}/deposit`, { ntpn, deposit_date: depositDate });
      setDepositing(null);
      setNtpn('');
      await load();
    } catch (err) {
      setFormError(parseApiError(err).message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Card className="space-y-4">
      {errorMsg && <Alert variant="danger" message={errorMsg} onClose={() => setErrorMsg(null)} />}
      <div className="overflow-x-auto border border-line">
        <table className="w-full border-collapse text-left text-[13px]">
          <thead className="bg-strip text-xs font-bold uppercase text-ink-muted">
            <tr>
              <th className="border-b border-line px-3 py-2.5">Jenis Pajak</th>
              <th className="border-b border-line px-3 py-2.5">Masa</th>
              <th className="border-b border-line px-3 py-2.5 text-right">DPP</th>
              <th className="border-b border-line px-3 py-2.5 text-right">Pajak</th>
              <th className="border-b border-line px-3 py-2.5">No. Faktur</th>
              <th className="border-b border-line px-3 py-2.5">NTPN</th>
              <th className="border-b border-line px-3 py-2.5">Status</th>
              <th className="border-b border-line px-3 py-2.5 text-right">Aksi</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr><td colSpan={8} className="px-3 py-6 text-center text-ink-muted">Memuat data pajak...</td></tr>
            ) : rows.length === 0 ? (
              <tr><td colSpan={8} className="px-3 py-6 text-center text-ink-muted">Belum ada data pajak.</td></tr>
            ) : (
              rows.map((r) => (
                <tr key={r.id} className="border-b border-line">
                  <td className="px-3 py-2 font-semibold">{r.tax_name} ({r.rate_pct}%)</td>
                  <td className="px-3 py-2 font-mono">{r.tax_month}/{r.tax_year}</td>
                  <td className="px-3 py-2 text-right font-mono">{fmtNum(r.tax_base_amount)}</td>
                  <td className="px-3 py-2 text-right font-mono">{fmtNum(r.tax_amount)}</td>
                  <td className="px-3 py-2 font-mono text-xs">{r.tax_invoice_no ?? '—'}</td>
                  <td className="px-3 py-2 font-mono text-xs">{r.ntpn ?? '—'}</td>
                  <td className="px-3 py-2">
                    <Badge tone={r.status === 'DISETOR' ? 'success' : 'warning'}>{r.status}</Badge>
                  </td>
                  <td className="px-3 py-2 text-right">
                    {r.status === 'TERUTANG' && (
                      <Button
                        size="sm"
                        variant="primary"
                        onClick={() => {
                          setDepositing(r);
                          setNtpn('');
                          setFormError(null);
                        }}
                      >
                        Setor
                      </Button>
                    )}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      <Modal
        open={Boolean(depositing)}
        onClose={() => !saving && setDepositing(null)}
        title="Catat Setoran Pajak"
        size="sm"
        footer={
          <>
            <Button variant="secondary" disabled={saving} onClick={() => setDepositing(null)}>Batal</Button>
            <Button variant="primary" loading={saving} type="submit" form="tax-deposit-form">Simpan</Button>
          </>
        }
      >
        <form id="tax-deposit-form" onSubmit={handleDeposit} className="space-y-3">
          {formError && <Alert variant="danger" message={formError} />}
          <Input label="NTPN" required maxLength={20} value={ntpn} onChange={(e) => setNtpn(e.target.value)} />
          <Input label="Tanggal Setor" type="date" required value={depositDate} onChange={(e) => setDepositDate(e.target.value)} />
        </form>
      </Modal>
    </Card>
  );
}

export default function KeuanganPage() {
  return (
    <SmbdTabsPage
      title="Keuangan"
      description="Kelola invoice penjualan, pencatatan pembayaran masuk/keluar, tagihan supplier, pajak, dan kurs."
      tabs={[
        { id: 'invoices', label: 'Invoice Penjualan', content: <InvoicesTab /> },
        { id: 'payments', label: 'Pembayaran', content: <PaymentsTab /> },
        { id: 'supplier-bills', label: 'Tagihan Supplier', content: <SmbdCrudTab config={supplierBillsConfig} /> },
        { id: 'taxes', label: 'Pajak', content: <TaxesTab /> },
        { id: 'exchange-rates', label: 'Kurs', content: <SmbdCrudTab config={exchangeRatesConfig} /> },
      ]}
    />
  );
}
