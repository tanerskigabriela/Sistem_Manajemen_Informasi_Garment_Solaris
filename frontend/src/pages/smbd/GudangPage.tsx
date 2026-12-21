import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  Alert,
  Badge,
  Button,
  Card,
  Checkbox,
  Input,
  Modal,
  Select,
} from '../../components/ui';
import { parseApiError } from '../../lib/http';
import type { PaginationMeta } from '../../types/api';
import { smbdGet, smbdPost, useOptions } from './smbdApi';
import { SmbdTabsPage } from './SmbdTabsPage';

// tanggal hari ini menurut jam lokal (bukan UTC)
function todayLocal(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}


const fmtNum = (n: number) =>
  new Intl.NumberFormat('id-ID', { maximumFractionDigits: 2 }).format(Number(n ?? 0));

interface PoRow {
  id: string;
  po_no: string;
  supplier_name: string;
  po_date: string;
  required_date: string;
  currency: string;
  total: number;
  status: string;
}

interface PoDetail extends PoRow {
  created_by_name: string;
  approved_by_name: string | null;
  items: Array<{
    id: string;
    material_code: string;
    material_name: string;
    unit: string;
    ordered_qty: number;
    unit_price: number;
    received_qty: number;
  }>;
}

interface SupplierOffer {
  supplier_id: string;
  material_id: string;
  material_label: string;
  unit: string;
  offer_price: number;
  currency: string;
  minimum_order: number;
  lead_time_days: number;
}

interface PoSuggestionRow {
  material_id: string;
  material_code: string;
  material_name: string;
  unit: string;
  required_qty: number;
  stock_qty: number;
  open_po_qty: number;
  shortage_qty: number;
  is_offered: boolean;
  offer_price: number | null;
  currency: string | null;
  minimum_order: number | null;
  suggested_qty: number;
}

function PurchaseOrdersTab() {
  const [rows, setRows] = useState<PoRow[]>([]);
  const [meta, setMeta] = useState<PaginationMeta>({ current_page: 1, per_page: 20, total: 0, last_page: 1 });
  const [page, setPage] = useState(1);
  const [status, setStatus] = useState('');
  const [q, setQ] = useState('');
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const [detail, setDetail] = useState<PoDetail | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [supplierId, setSupplierId] = useState('');
  const [requiredDate, setRequiredDate] = useState(todayLocal());
  const [orderId, setOrderId] = useState('');
  const [items, setItems] = useState<Array<{ material_id: string; ordered_qty: string }>>([
    { material_id: '', ordered_qty: '' },
  ]);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  // Revisi C2: harga satuan dan mata uang berasal dari harga penawaran supplier
  const [offers, setOffers] = useState<SupplierOffer[]>([]);
  // Revisi C4: saran jumlah pesan dari kebutuhan BOM order
  const [suggestion, setSuggestion] = useState<PoSuggestionRow[] | null>(null);
  const [suggesting, setSuggesting] = useState(false);

  const { options: supplierOptions } = useOptions('suppliers');
  const { options: orderOptions } = useOptions('orders-for-po');

  useEffect(() => {
    setSuggestion(null);
    setItems([{ material_id: '', ordered_qty: '' }]);
    if (!supplierId) {
      setOffers([]);
      return;
    }
    let active = true;
    smbdGet<SupplierOffer[]>('/supplier-materials', { supplier_id: supplierId, per_page: 100 })
      .then((res) => {
        if (active) setOffers(res.data ?? []);
      })
      .catch(() => {
        if (active) setOffers([]);
      });
    return () => {
      active = false;
    };
  }, [supplierId]);

  // UUID dibandingkan tanpa membedakan huruf besar/kecil
  const offerOf = (materialId: string) =>
    materialId ? offers.find((o) => o.material_id.toLowerCase() === materialId.toLowerCase()) : undefined;
  const offerOptions = offers.map((o) => ({
    value: o.material_id,
    label: `${o.material_label} · ${fmtNum(o.offer_price)} ${o.currency}`,
  }));
  // Mata uang PO mengikuti harga penawaran bahan yang dipilih (backend menolak bila berbeda-beda)
  const pickedCurrencies = [
    ...new Set(items.map((it) => offerOf(it.material_id)?.currency).filter((c): c is string => Boolean(c))),
  ];
  const poCurrency = pickedCurrencies.length === 1 ? pickedCurrencies[0] : pickedCurrencies.length > 1 ? 'campuran' : '-';
  const poTotal = items.reduce((sum, it) => {
    const o = offerOf(it.material_id);
    return sum + (o ? Number(o.offer_price) * Number(it.ordered_qty || 0) : 0);
  }, 0);

  const handleSuggest = async () => {
    if (!orderId || !supplierId) return;
    setSuggesting(true);
    setFormError(null);
    try {
      const res = await smbdGet<PoSuggestionRow[]>('/purchase-orders/suggestion', {
        order_id: orderId,
        supplier_id: supplierId,
      });
      const rows = res.data ?? [];
      setSuggestion(rows);
      const fill = rows.filter((r) => r.is_offered && Number(r.suggested_qty) > 0);
      if (fill.length > 0) {
        setItems(fill.map((r) => ({ material_id: r.material_id, ordered_qty: String(Number(r.suggested_qty)) })));
      }
    } catch (err) {
      setFormError(parseApiError(err).message);
    } finally {
      setSuggesting(false);
    }
  };

  const load = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const params: Record<string, unknown> = { page, per_page: 20 };
      if (status) params.status = status;
      if (q.trim()) params.q = q.trim();
      const res = await smbdGet<PoRow[]>('/purchase-orders', params);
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

  const handleCreate = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setFormError(null);
    setSuccessMsg(null);
    try {
      const res = await smbdPost<{ id: string; po_no: string }>('/purchase-orders', {
        supplier_id: supplierId,
        order_id: orderId || null,
        required_date: requiredDate,
        items: items.map((i) => ({
          material_id: i.material_id,
          ordered_qty: Number(i.ordered_qty),
        })),
      });
      setModalOpen(false);
      setSuccessMsg(res.message ?? `PO ${res.data.po_no} berhasil dibuat.`);
      setItems([{ material_id: '', ordered_qty: '' }]);
      setSuggestion(null);
      await load();
    } catch (err) {
      setFormError(parseApiError(err).message);
    } finally {
      setSaving(false);
    }
  };

  const handleApprove = async (po: PoRow) => {
    setErrorMsg(null);
    setSuccessMsg(null);
    try {
      const res = await smbdPost(`/purchase-orders/${po.id}/approve`);
      setSuccessMsg(res.message ?? `PO ${po.po_no} disetujui.`);
      await load();
    } catch (err) {
      setErrorMsg(parseApiError(err).message);
    }
  };

  return (
    <Card className="space-y-4">
      {errorMsg && <Alert variant="danger" message={errorMsg} onClose={() => setErrorMsg(null)} />}
      {successMsg && <Alert variant="success" message={successMsg} onClose={() => setSuccessMsg(null)} />}

      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="flex flex-wrap items-end gap-2.5">
          <Input
            placeholder="Cari no. PO / supplier..."
            value={q}
            onChange={(e) => { setQ(e.target.value); setPage(1); }}
            containerClassName="min-w-[220px]"
          />
          <Select
            value={status}
            onChange={(e) => { setStatus(e.target.value); setPage(1); }}
            placeholder="Semua Status"
            options={['DRAF', 'DISETUJUI', 'DITERIMA_SEBAGIAN', 'SELESAI', 'DIBATALKAN'].map((s) => ({
              value: s,
              label: s,
            }))}
          />
        </div>
        <Button variant="primary" onClick={() => { setFormError(null); setModalOpen(true); }}>
          + Buat PO
        </Button>
      </div>

      <div className="overflow-x-auto border border-line">
        <table className="w-full border-collapse text-left text-[13px]">
          <thead className="bg-strip text-xs font-bold uppercase text-ink-muted">
            <tr>
              <th className="border-b border-line px-3 py-2.5">No. PO</th>
              <th className="border-b border-line px-3 py-2.5">Supplier</th>
              <th className="border-b border-line px-3 py-2.5">Tgl PO</th>
              <th className="border-b border-line px-3 py-2.5">Dibutuhkan</th>
              <th className="border-b border-line px-3 py-2.5 text-right">Total</th>
              <th className="border-b border-line px-3 py-2.5">Status</th>
              <th className="border-b border-line px-3 py-2.5 text-right">Aksi</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr><td colSpan={7} className="px-3 py-6 text-center text-ink-muted">Memuat PO...</td></tr>
            ) : rows.length === 0 ? (
              <tr><td colSpan={7} className="px-3 py-6 text-center text-ink-muted">Belum ada Purchase Order.</td></tr>
            ) : (
              rows.map((r) => (
                <tr key={r.id} className="border-b border-line hover:bg-strip/40">
                  <td className="px-3 py-2 font-mono font-semibold">{r.po_no}</td>
                  <td className="px-3 py-2">{r.supplier_name}</td>
                  <td className="px-3 py-2">{r.po_date.slice(0, 10)}</td>
                  <td className="px-3 py-2">{r.required_date.slice(0, 10)}</td>
                  <td className="px-3 py-2 text-right font-mono">{r.currency} {fmtNum(r.total)}</td>
                  <td className="px-3 py-2">
                    <Badge tone={r.status === 'SELESAI' ? 'success' : r.status === 'DRAF' ? 'neutral' : 'warning'}>
                      {r.status}
                    </Badge>
                  </td>
                  <td className="px-3 py-2 text-right whitespace-nowrap">
                    <div className="inline-flex gap-1.5">
                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={async () => {
                          setErrorMsg(null);
                          try {
                            const res = await smbdGet<PoDetail>(`/purchase-orders/${r.id}`);
                            setDetail(res.data);
                          } catch (err) {
                            setErrorMsg(parseApiError(err).message);
                          }
                        }}
                      >
                        Detail
                      </Button>
                      {r.status === 'DRAF' && (
                        <Button size="sm" variant="primary" onClick={() => void handleApprove(r)}>
                          Setujui
                        </Button>
                      )}
                    </div>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      <div className="flex items-center justify-between text-xs text-ink-muted">
        <span>Total {meta.total} PO — Halaman {meta.current_page} dari {meta.last_page}</span>
        <div className="flex gap-2">
          <Button size="sm" variant="secondary" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>Sebelumnya</Button>
          <Button size="sm" variant="secondary" disabled={page >= meta.last_page} onClick={() => setPage((p) => p + 1)}>Berikutnya</Button>
        </div>
      </div>

      <Modal open={Boolean(detail)} onClose={() => setDetail(null)} title={`Detail PO ${detail?.po_no ?? ''}`} size="lg">
        {detail && (
          <div className="space-y-3 text-xs">
            <div className="grid grid-cols-2 gap-2">
              <div>Supplier: <strong>{detail.supplier_name}</strong></div>
              <div>Status: <strong>{detail.status}</strong></div>
              <div>Dibuat oleh: <strong>{detail.created_by_name}</strong></div>
              <div>Disetujui oleh: <strong>{detail.approved_by_name ?? '—'}</strong></div>
            </div>
            <table className="w-full border-collapse border border-line text-left">
              <thead className="bg-strip">
                <tr>
                  <th className="border-b border-line px-2 py-1.5">Bahan</th>
                  <th className="border-b border-line px-2 py-1.5 text-right">Dipesan</th>
                  <th className="border-b border-line px-2 py-1.5 text-right">Diterima</th>
                  <th className="border-b border-line px-2 py-1.5 text-right">Harga Satuan</th>
                </tr>
              </thead>
              <tbody>
                {detail.items.map((it) => (
                  <tr key={it.id} className="border-b border-line">
                    <td className="px-2 py-1.5 font-mono">{it.material_code} — {it.material_name}</td>
                    <td className="px-2 py-1.5 text-right font-mono">{it.ordered_qty} {it.unit}</td>
                    <td className="px-2 py-1.5 text-right font-mono">{it.received_qty} {it.unit}</td>
                    <td className="px-2 py-1.5 text-right font-mono">{fmtNum(it.unit_price)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Modal>

      <Modal
        open={modalOpen}
        onClose={() => !saving && setModalOpen(false)}
        title="Buat Purchase Order Baru"
        size="lg"
        footer={
          <>
            <Button variant="secondary" disabled={saving} onClick={() => setModalOpen(false)}>Batal</Button>
            <Button variant="primary" loading={saving} type="submit" form="create-po-form">Simpan PO</Button>
          </>
        }
      >
        <form id="create-po-form" onSubmit={handleCreate} className="space-y-3.5">
          {formError && <Alert variant="danger" message={formError} />}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <Select label="Supplier" required value={supplierId} onChange={(e) => setSupplierId(e.target.value)} placeholder="-- Pilih Supplier --" options={supplierOptions} />
            <Select label="Untuk Order (opsional)" value={orderId} onChange={(e) => { setOrderId(e.target.value); setSuggestion(null); }} placeholder="-- Tanpa order --" options={orderOptions} />
            <Input label="Tanggal Dibutuhkan" type="date" required value={requiredDate} onChange={(e) => setRequiredDate(e.target.value)} />
          </div>

          {supplierId && offers.length === 0 && (
            <Alert
              variant="warning"
              message="Supplier ini belum punya harga penawaran. Tambahkan dulu di Master Produksi > Harga Supplier."
            />
          )}

          {supplierId && orderId && (
            <div className="space-y-2">
              <Button size="sm" variant="secondary" type="button" loading={suggesting} onClick={() => void handleSuggest()}>
                Isi dari Kebutuhan Order (BOM)
              </Button>
              {suggestion && (
                <div className="overflow-x-auto border border-line">
                  <table className="w-full border-collapse text-left text-xs">
                    <thead className="bg-strip font-bold uppercase text-ink-muted">
                      <tr>
                        <th className="border-b border-line px-2 py-1.5">Bahan</th>
                        <th className="border-b border-line px-2 py-1.5 text-right">Kebutuhan</th>
                        <th className="border-b border-line px-2 py-1.5 text-right">Stok</th>
                        <th className="border-b border-line px-2 py-1.5 text-right">PO Terbuka</th>
                        <th className="border-b border-line px-2 py-1.5 text-right">Kurang</th>
                        <th className="border-b border-line px-2 py-1.5 text-right">Min. Pesan</th>
                        <th className="border-b border-line px-2 py-1.5 text-right">Saran</th>
                      </tr>
                    </thead>
                    <tbody>
                      {suggestion.length === 0 ? (
                        <tr>
                          <td colSpan={7} className="px-2 py-3 text-center text-ink-muted">
                            Item pada order ini belum punya BOM.
                          </td>
                        </tr>
                      ) : (
                        suggestion.map((r) => (
                          <tr key={r.material_id} className="border-b border-line">
                            <td className="px-2 py-1 font-mono">
                              {r.material_code} — {r.material_name}
                              {!r.is_offered && <span className="ml-1 text-danger">(tidak ditawarkan supplier ini)</span>}
                            </td>
                            <td className="px-2 py-1 text-right font-mono">{fmtNum(r.required_qty)} {r.unit}</td>
                            <td className="px-2 py-1 text-right font-mono">{fmtNum(r.stock_qty)}</td>
                            <td className="px-2 py-1 text-right font-mono">{fmtNum(r.open_po_qty)}</td>
                            <td className="px-2 py-1 text-right font-mono">{fmtNum(r.shortage_qty)}</td>
                            <td className="px-2 py-1 text-right font-mono">{r.is_offered ? fmtNum(r.minimum_order ?? 0) : '-'}</td>
                            <td className="px-2 py-1 text-right font-mono font-bold">{fmtNum(r.suggested_qty)}</td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                  <div className="px-2 py-1.5 text-[11px] text-ink-muted">
                    Kurang = kebutuhan BOM − stok bebas − PO terbuka. Saran = kekurangan, dinaikkan ke minimum pesan supplier bila lebih kecil (garment.fn_po_suggestion).
                  </div>
                </div>
              )}
            </div>
          )}

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold uppercase text-ink-muted">Item Bahan Baku</span>
              <Button
                size="sm"
                variant="secondary"
                type="button"
                disabled={offers.length === 0}
                onClick={() => setItems((prev) => [...prev, { material_id: '', ordered_qty: '' }])}
              >
                + Tambah Item
              </Button>
            </div>
            {items.map((it, idx) => {
              const offer = offerOf(it.material_id);
              return (
                <div key={idx} className="grid grid-cols-12 gap-2 items-end">
                  <div className="col-span-5">
                    <Select
                      label={idx === 0 ? 'Bahan Baku (yang ditawarkan supplier)' : undefined}
                      required
                      value={it.material_id}
                      onChange={(e) => {
                        const v = e.target.value;
                        setItems((prev) => prev.map((x, i) => (i === idx ? { ...x, material_id: v } : x)));
                      }}
                      placeholder={supplierId ? '-- Pilih Bahan --' : '-- Pilih supplier dulu --'}
                      options={offerOptions}
                    />
                  </div>
                  <div className="col-span-3">
                    <Input
                      label={idx === 0 ? 'Qty' : undefined}
                      type="number"
                      min={offer ? Number(offer.minimum_order) || 0.01 : 0.01}
                      step="any"
                      required
                      value={it.ordered_qty}
                      hint={offer ? `Min. ${fmtNum(offer.minimum_order)} ${offer.unit}` : undefined}
                      onChange={(e) => {
                        const v = e.target.value;
                        setItems((prev) => prev.map((x, i) => (i === idx ? { ...x, ordered_qty: v } : x)));
                      }}
                    />
                  </div>
                  <div className="col-span-3">
                    <Input
                      label={idx === 0 ? 'Harga Satuan (dari supplier)' : undefined}
                      readOnly
                      value={offer ? `${fmtNum(offer.offer_price)} ${offer.currency}` : ''}
                      placeholder="otomatis"
                    />
                  </div>
                  <div className="col-span-1">
                    {items.length > 1 && (
                      <Button size="sm" variant="danger" type="button" onClick={() => setItems((prev) => prev.filter((_, i) => i !== idx))}>
                        ×
                      </Button>
                    )}
                  </div>
                </div>
              );
            })}
            {pickedCurrencies.length > 1 && (
              <Alert variant="warning" message="Bahan yang dipilih memakai mata uang berbeda. Satu PO harus satu mata uang." />
            )}
            {offers.length > 0 && (
              <div className="text-right text-xs text-ink-muted">
                Mata uang: <span className="font-mono">{poCurrency}</span> · Perkiraan total:{' '}
                <span className="font-mono font-bold">{fmtNum(poTotal)} {poCurrency}</span>
              </div>
            )}
          </div>
        </form>
      </Modal>
    </Card>
  );
}

interface ReceiptRow {
  id: string;
  supplier_delivery_note_no: string;
  po_no: string;
  supplier_name: string;
  warehouse_name: string;
  arrival_date: string;
  received_by_name: string;
  item_count: number;
}

function ReceiptsTab() {
  const [rows, setRows] = useState<ReceiptRow[]>([]);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const [modalOpen, setModalOpen] = useState(false);
  const [poId, setPoId] = useState('');
  const [warehouseId, setWarehouseId] = useState('');
  const [sjNo, setSjNo] = useState('');
  const [arrivalDate, setArrivalDate] = useState(todayLocal());
  const [poItemId, setPoItemId] = useState('');
  const [originCountry, setOriginCountry] = useState('ID');
  const [batchNo, setBatchNo] = useState('');
  const [receivedQty, setReceivedQty] = useState('');
  const [rejectedQty, setRejectedQty] = useState('0');
  const [locationId, setLocationId] = useState('');
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const { options: poOptions } = useOptions('purchase-orders-approved');
  const { options: warehouseOptions } = useOptions('warehouses');
  const { options: poItemOptions } = useOptions(poId ? 'po-items' : undefined, poId ? { po_id: poId } : undefined);
  const { options: rackOptions } = useOptions(warehouseId ? 'rack-locations' : undefined, warehouseId ? { warehouse_id: warehouseId } : undefined);
  const { options: countryOptions } = useOptions('countries');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await smbdGet<ReceiptRow[]>('/receipts', { per_page: 50 });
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

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setFormError(null);
    setSuccessMsg(null);
    try {
      const res = await smbdPost('/receipts', {
        po_id: poId,
        warehouse_id: warehouseId,
        supplier_delivery_note_no: sjNo,
        arrival_date: arrivalDate,
        items: [
          {
            po_item_id: poItemId,
            origin_country: originCountry,
            batch_no: batchNo,
            received_qty: Number(receivedQty),
            rejected_qty: Number(rejectedQty) || 0,
            location_id: locationId,
          },
        ],
      });
      setModalOpen(false);
      setSuccessMsg(res.message ?? 'Penerimaan bahan berhasil dicatat.');
      setSjNo('');
      setBatchNo('');
      setReceivedQty('');
      setRejectedQty('0');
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

      <div className="flex justify-end">
        <Button variant="primary" onClick={() => { setFormError(null); setModalOpen(true); }}>
          + Catat Penerimaan (SP)
        </Button>
      </div>

      <div className="overflow-x-auto border border-line">
        <table className="w-full border-collapse text-left text-[13px]">
          <thead className="bg-strip text-xs font-bold uppercase text-ink-muted">
            <tr>
              <th className="border-b border-line px-3 py-2.5">No. SJ Supplier</th>
              <th className="border-b border-line px-3 py-2.5">No. PO</th>
              <th className="border-b border-line px-3 py-2.5">Supplier</th>
              <th className="border-b border-line px-3 py-2.5">Gudang</th>
              <th className="border-b border-line px-3 py-2.5">Tgl Tiba</th>
              <th className="border-b border-line px-3 py-2.5">Penerima</th>
              <th className="border-b border-line px-3 py-2.5 text-right">Jml Item</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr><td colSpan={7} className="px-3 py-6 text-center text-ink-muted">Memuat penerimaan...</td></tr>
            ) : rows.length === 0 ? (
              <tr><td colSpan={7} className="px-3 py-6 text-center text-ink-muted">Belum ada penerimaan bahan.</td></tr>
            ) : (
              rows.map((r) => (
                <tr key={r.id} className="border-b border-line">
                  <td className="px-3 py-2 font-mono font-semibold">{r.supplier_delivery_note_no}</td>
                  <td className="px-3 py-2 font-mono">{r.po_no}</td>
                  <td className="px-3 py-2">{r.supplier_name}</td>
                  <td className="px-3 py-2">{r.warehouse_name}</td>
                  <td className="px-3 py-2">{r.arrival_date.slice(0, 10)}</td>
                  <td className="px-3 py-2">{r.received_by_name}</td>
                  <td className="px-3 py-2 text-right font-mono">{r.item_count}</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      <Modal
        open={modalOpen}
        onClose={() => !saving && setModalOpen(false)}
        title="Catat Penerimaan Bahan (sp_receive_material)"
        size="lg"
        footer={
          <>
            <Button variant="secondary" disabled={saving} onClick={() => setModalOpen(false)}>Batal</Button>
            <Button variant="primary" loading={saving} type="submit" form="receipt-form">Simpan</Button>
          </>
        }
      >
        <form id="receipt-form" onSubmit={handleSubmit} className="space-y-3.5">
          {formError && <Alert variant="danger" message={formError} />}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Select label="PO Disetujui" required value={poId} onChange={(e) => { setPoId(e.target.value); setPoItemId(''); }} placeholder="-- Pilih PO --" options={poOptions} />
            <Select label="Gudang" required value={warehouseId} onChange={(e) => { setWarehouseId(e.target.value); setLocationId(''); }} placeholder="-- Pilih Gudang --" options={warehouseOptions} />
            <Input label="No. Surat Jalan Supplier" required maxLength={30} value={sjNo} onChange={(e) => setSjNo(e.target.value)} />
            <Input label="Tanggal Tiba" type="date" required value={arrivalDate} onChange={(e) => setArrivalDate(e.target.value)} />
            <Select label="Item PO" required value={poItemId} onChange={(e) => setPoItemId(e.target.value)} placeholder="-- Pilih Item PO --" options={poItemOptions} />
            <Select label="Lokasi Rak" required value={locationId} onChange={(e) => setLocationId(e.target.value)} placeholder="-- Pilih Rak --" options={rackOptions} />
            <Select label="Negara Asal" required value={originCountry} onChange={(e) => setOriginCountry(e.target.value)} options={countryOptions} />
            <Input label="No. Batch" required maxLength={30} value={batchNo} onChange={(e) => setBatchNo(e.target.value)} />
            <Input label="Jumlah Diterima" type="number" min={0.01} step="any" required value={receivedQty} onChange={(e) => setReceivedQty(e.target.value)} />
            <Input label="Jumlah Ditolak" type="number" min={0} step="any" value={rejectedQty} onChange={(e) => setRejectedQty(e.target.value)} />
          </div>
        </form>
      </Modal>
    </Card>
  );
}

interface StockRow {
  stock_type: string;
  warehouse_id: string;
  warehouse_name: string;
  item_ref_id: string;
  item_ref_code: string;
  item_ref_name: string;
  unit: string;
  available_qty: number;
  allocated_qty: number;
  free_qty: number;
  minimum_stock: number;
  below_minimum: number;
}

function StocksTab() {
  const [rows, setRows] = useState<StockRow[]>([]);
  const [type, setType] = useState('');
  const [warehouseId, setWarehouseId] = useState('');
  const [belowMin, setBelowMin] = useState(false);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  const { options: warehouseOptions } = useOptions('warehouses');

  const load = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const params: Record<string, unknown> = {};
      if (type) params.type = type;
      if (warehouseId) params.warehouse_id = warehouseId;
      if (belowMin) params.below_minimum = '1';
      const res = await smbdGet<StockRow[]>('/stocks', params);
      setRows(res.data ?? []);
    } catch (err) {
      setLoadError(parseApiError(err).message);
    } finally {
      setLoading(false);
    }
  }, [type, warehouseId, belowMin]);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <Card className="space-y-4">
      {loadError && <Alert variant="danger" message={loadError} onClose={() => setLoadError(null)} />}
      <div className="flex flex-wrap items-end gap-3">
        <Select
          value={type}
          onChange={(e) => setType(e.target.value)}
          placeholder="Semua Tipe"
          options={[
            { value: 'BAHAN', label: 'BAHAN' },
            { value: 'PRODUK', label: 'PRODUK' },
          ]}
        />
        <Select
          value={warehouseId}
          onChange={(e) => setWarehouseId(e.target.value)}
          placeholder="Semua Gudang"
          options={warehouseOptions}
        />
        <div className="pb-2">
          <Checkbox
            label="Hanya di bawah minimum"
            checked={belowMin}
            onChange={(e) => setBelowMin(e.target.checked)}
          />
        </div>
      </div>

      <div className="overflow-x-auto border border-line">
        <table className="w-full border-collapse text-left text-[13px]">
          <thead className="bg-strip text-xs font-bold uppercase text-ink-muted">
            <tr>
              <th className="border-b border-line px-3 py-2.5">Tipe</th>
              <th className="border-b border-line px-3 py-2.5">Gudang</th>
              <th className="border-b border-line px-3 py-2.5">Kode / Nama</th>
              <th className="border-b border-line px-3 py-2.5 text-right">Tersedia</th>
              <th className="border-b border-line px-3 py-2.5 text-right">Dialokasi</th>
              <th className="border-b border-line px-3 py-2.5 text-right">Bebas</th>
              <th className="border-b border-line px-3 py-2.5 text-right">Minimum</th>
              <th className="border-b border-line px-3 py-2.5">Status</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr><td colSpan={8} className="px-3 py-6 text-center text-ink-muted">Memuat ringkasan stok...</td></tr>
            ) : rows.length === 0 ? (
              <tr><td colSpan={8} className="px-3 py-6 text-center text-ink-muted">Belum ada data stok.</td></tr>
            ) : (
              rows.map((r, idx) => (
                <tr key={`${r.warehouse_id}-${r.item_ref_id}-${idx}`} className="border-b border-line">
                  <td className="px-3 py-2"><Badge tone="neutral">{r.stock_type}</Badge></td>
                  <td className="px-3 py-2">{r.warehouse_name}</td>
                  <td className="px-3 py-2">
                    <div className="font-mono text-xs font-semibold">{r.item_ref_code}</div>
                    <div className="text-xs text-ink-muted">{r.item_ref_name}</div>
                  </td>
                  <td className="px-3 py-2 text-right font-mono">{fmtNum(r.available_qty)} {r.unit}</td>
                  <td className="px-3 py-2 text-right font-mono">{fmtNum(r.allocated_qty)}</td>
                  <td className="px-3 py-2 text-right font-mono font-semibold">{fmtNum(r.free_qty)}</td>
                  <td className="px-3 py-2 text-right font-mono">{fmtNum(r.minimum_stock)}</td>
                  <td className="px-3 py-2">
                    {r.below_minimum === 1 ? (
                      <Badge tone="danger">Di bawah minimum</Badge>
                    ) : (
                      <Badge tone="success">Aman</Badge>
                    )}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </Card>
  );
}

interface MovementRow {
  id: string;
  movement_date: string;
  movement_type: string;
  item_label: string;
  batch_no: string | null;
  qty: number;
  from_rack: string | null;
  to_rack: string | null;
  reference_type: string;
  reference_no: string;
  moved_by_name: string;
}

function StockMovementsTab() {
  const [rows, setRows] = useState<MovementRow[]>([]);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [movementType, setMovementType] = useState('MASUK');
  const [itemKind, setItemKind] = useState<'MATERIAL' | 'VARIANT'>('MATERIAL');
  const [materialId, setMaterialId] = useState('');
  const [variantId, setVariantId] = useState('');
  const [fromLoc, setFromLoc] = useState('');
  const [toLoc, setToLoc] = useState('');
  const [batchNo, setBatchNo] = useState('');
  const [qty, setQty] = useState('');
  const [refType, setRefType] = useState('MANUAL');
  const [refNo, setRefNo] = useState('');
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const { options: materialOptions } = useOptions('raw-materials');
  const { options: variantOptions } = useOptions('item-variants');
  const { options: rackOptions } = useOptions('rack-locations');

  const load = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const res = await smbdGet<MovementRow[]>('/stock-movements', { per_page: 50 });
      setRows(res.data ?? []);
    } catch (err) {
      setLoadError(parseApiError(err).message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setFormError(null);
    try {
      await smbdPost('/stock-movements', {
        movement_type: movementType,
        from_location_id: movementType === 'MASUK' ? null : fromLoc || null,
        to_location_id: movementType === 'KELUAR' ? null : toLoc || null,
        material_id: itemKind === 'MATERIAL' ? materialId : null,
        variant_id: itemKind === 'VARIANT' ? variantId : null,
        batch_no: itemKind === 'MATERIAL' ? batchNo : null,
        qty: Number(qty),
        reference_type: refType,
        reference_no: refNo,
      });
      setModalOpen(false);
      setQty('');
      setRefNo('');
      setFromLoc('');
      setToLoc('');
      await load();
    } catch (err) {
      setFormError(parseApiError(err).message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Card className="space-y-4">
      {loadError && <Alert variant="danger" message={loadError} onClose={() => setLoadError(null)} />}
      <div className="flex justify-end">
        <Button variant="primary" onClick={() => { setFormError(null); setModalOpen(true); }}>
          + Catat Mutasi (SP)
        </Button>
      </div>
      <div className="overflow-x-auto border border-line">
        <table className="w-full border-collapse text-left text-[13px]">
          <thead className="bg-strip text-xs font-bold uppercase text-ink-muted">
            <tr>
              <th className="border-b border-line px-3 py-2.5">Waktu</th>
              <th className="border-b border-line px-3 py-2.5">Jenis</th>
              <th className="border-b border-line px-3 py-2.5">Barang</th>
              <th className="border-b border-line px-3 py-2.5">Batch</th>
              <th className="border-b border-line px-3 py-2.5 text-right">Qty</th>
              <th className="border-b border-line px-3 py-2.5">Asal → Tujuan</th>
              <th className="border-b border-line px-3 py-2.5">Referensi</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr><td colSpan={7} className="px-3 py-6 text-center text-ink-muted">Memuat mutasi...</td></tr>
            ) : rows.length === 0 ? (
              <tr><td colSpan={7} className="px-3 py-6 text-center text-ink-muted">Belum ada mutasi stok.</td></tr>
            ) : (
              rows.map((r) => (
                <tr key={r.id} className="border-b border-line">
                  <td className="px-3 py-2 text-xs">{r.movement_date.slice(0, 10)}</td>
                  <td className="px-3 py-2"><Badge tone="neutral">{r.movement_type}</Badge></td>
                  <td className="px-3 py-2 text-xs">{r.item_label}</td>
                  <td className="px-3 py-2 font-mono text-xs">{r.batch_no ?? '—'}</td>
                  <td className="px-3 py-2 text-right font-mono">{fmtNum(r.qty)}</td>
                  <td className="px-3 py-2 font-mono text-xs">{r.from_rack ?? '—'} → {r.to_rack ?? '—'}</td>
                  <td className="px-3 py-2 text-xs">{r.reference_type} {r.reference_no}</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      <Modal
        open={modalOpen}
        onClose={() => !saving && setModalOpen(false)}
        title="Catat Mutasi Stok (sp_record_stock_movement)"
        size="lg"
        footer={
          <>
            <Button variant="secondary" disabled={saving} onClick={() => setModalOpen(false)}>Batal</Button>
            <Button variant="primary" loading={saving} type="submit" form="movement-form">Simpan</Button>
          </>
        }
      >
        <form id="movement-form" onSubmit={handleSubmit} className="space-y-3">
          {formError && <Alert variant="danger" message={formError} />}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Select
              label="Jenis Mutasi"
              required
              value={movementType}
              onChange={(e) => {
                setMovementType(e.target.value);
                setFromLoc('');
                setToLoc('');
              }}
              options={['MASUK', 'KELUAR', 'PINDAH', 'PENYESUAIAN'].map((v) => ({ value: v, label: v }))}
            />
            <Select
              label="Jenis Barang"
              required
              value={itemKind}
              onChange={(e) => setItemKind(e.target.value as 'MATERIAL' | 'VARIANT')}
              options={[
                { value: 'MATERIAL', label: 'Bahan Baku' },
                { value: 'VARIANT', label: 'Varian Produk' },
              ]}
            />
            {itemKind === 'MATERIAL' ? (
              <Select label="Bahan Baku" required value={materialId} onChange={(e) => setMaterialId(e.target.value)} placeholder="-- Pilih Bahan --" options={materialOptions} />
            ) : (
              <Select label="Varian Produk" required value={variantId} onChange={(e) => setVariantId(e.target.value)} placeholder="-- Pilih Varian --" options={variantOptions} />
            )}
            {itemKind === 'MATERIAL' && (
              <Input label="No. Batch" required maxLength={30} value={batchNo} onChange={(e) => setBatchNo(e.target.value)} />
            )}
            {movementType !== 'MASUK' && (
              <Select label="Lokasi Asal" value={fromLoc} onChange={(e) => setFromLoc(e.target.value)} placeholder="-- Pilih Rak Asal --" options={rackOptions} />
            )}
            {movementType !== 'KELUAR' && (
              <Select label="Lokasi Tujuan" value={toLoc} onChange={(e) => setToLoc(e.target.value)} placeholder="-- Pilih Rak Tujuan --" options={rackOptions} />
            )}
            <Input label="Jumlah" type="number" min={0.01} step="any" required value={qty} onChange={(e) => setQty(e.target.value)} />
            <Input label="Tipe Referensi" required maxLength={20} value={refType} onChange={(e) => setRefType(e.target.value)} />
            <Input label="No. Referensi" required maxLength={30} value={refNo} onChange={(e) => setRefNo(e.target.value)} />
          </div>
        </form>
      </Modal>
    </Card>
  );
}

interface StockCountRow {
  id: string;
  count_date: string;
  location_label: string;
  item_label: string;
  system_stock: number;
  physical_stock: number;
  difference: number;
  counted_by_name: string;
}

function StockOpnameTab() {
  const [rows, setRows] = useState<StockCountRow[]>([]);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [locationId, setLocationId] = useState('');
  const [itemKind, setItemKind] = useState<'MATERIAL' | 'VARIANT'>('MATERIAL');
  const [materialId, setMaterialId] = useState('');
  const [variantId, setVariantId] = useState('');
  const [countDate, setCountDate] = useState(todayLocal());
  const [physicalStock, setPhysicalStock] = useState('');
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const { options: rackOptions } = useOptions('rack-locations');
  const { options: materialOptions } = useOptions('raw-materials');
  const { options: variantOptions } = useOptions('item-variants');

  const load = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const res = await smbdGet<StockCountRow[]>('/stock-counts');
      setRows(res.data ?? []);
    } catch (err) {
      setLoadError(parseApiError(err).message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setFormError(null);
    try {
      setSuccessMsg(null);
      const res = await smbdPost('/stock-counts', {
        location_id: locationId,
        material_id: itemKind === 'MATERIAL' ? materialId : null,
        variant_id: itemKind === 'VARIANT' ? variantId : null,
        count_date: countDate,
        physical_stock: Number(physicalStock),
      });
      setModalOpen(false);
      setPhysicalStock('');
      setSuccessMsg(res.message ?? 'Hasil stock opname berhasil dicatat.');
      await load();
    } catch (err) {
      setFormError(parseApiError(err).message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Card className="space-y-4">
      {loadError && <Alert variant="danger" message={loadError} onClose={() => setLoadError(null)} />}
      {successMsg && <Alert variant="success" message={successMsg} onClose={() => setSuccessMsg(null)} />}
      <div className="flex items-center justify-between">
        <p className="text-xs text-ink-muted">
          Selisih opname otomatis dicatat sebagai mutasi PENYESUAIAN (garment.sp_apply_stock_count), sehingga stok sistem mengikuti hasil hitung fisik.
        </p>
        <Button variant="primary" onClick={() => { setFormError(null); setModalOpen(true); }}>
          + Catat Stock Opname
        </Button>
      </div>
      <div className="overflow-x-auto border border-line">
        <table className="w-full border-collapse text-left text-[13px]">
          <thead className="bg-strip text-xs font-bold uppercase text-ink-muted">
            <tr>
              <th className="border-b border-line px-3 py-2.5">Tanggal</th>
              <th className="border-b border-line px-3 py-2.5">Lokasi</th>
              <th className="border-b border-line px-3 py-2.5">Barang</th>
              <th className="border-b border-line px-3 py-2.5 text-right">Sistem</th>
              <th className="border-b border-line px-3 py-2.5 text-right">Fisik</th>
              <th className="border-b border-line px-3 py-2.5 text-right">Selisih</th>
              <th className="border-b border-line px-3 py-2.5">Petugas</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr><td colSpan={7} className="px-3 py-6 text-center text-ink-muted">Memuat stock opname...</td></tr>
            ) : rows.length === 0 ? (
              <tr><td colSpan={7} className="px-3 py-6 text-center text-ink-muted">Belum ada stock opname.</td></tr>
            ) : (
              rows.map((r) => (
                <tr key={r.id} className="border-b border-line">
                  <td className="px-3 py-2">{r.count_date.slice(0, 10)}</td>
                  <td className="px-3 py-2 text-xs">{r.location_label}</td>
                  <td className="px-3 py-2 text-xs">{r.item_label}</td>
                  <td className="px-3 py-2 text-right font-mono">{fmtNum(r.system_stock)}</td>
                  <td className="px-3 py-2 text-right font-mono">{fmtNum(r.physical_stock)}</td>
                  <td className="px-3 py-2 text-right font-mono font-bold">
                    {r.difference > 0 ? `+${fmtNum(r.difference)}` : fmtNum(r.difference)}
                  </td>
                  <td className="px-3 py-2 text-xs">{r.counted_by_name}</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      <Modal
        open={modalOpen}
        onClose={() => !saving && setModalOpen(false)}
        title="Catat Hasil Stock Opname"
        footer={
          <>
            <Button variant="secondary" disabled={saving} onClick={() => setModalOpen(false)}>Batal</Button>
            <Button variant="primary" loading={saving} type="submit" form="opname-form">Simpan</Button>
          </>
        }
      >
        <form id="opname-form" onSubmit={handleSubmit} className="space-y-3">
          {formError && <Alert variant="danger" message={formError} />}
          <Select label="Lokasi Rak" required value={locationId} onChange={(e) => setLocationId(e.target.value)} placeholder="-- Pilih Rak --" options={rackOptions} />
          <Select
            label="Jenis Barang"
            required
            value={itemKind}
            onChange={(e) => setItemKind(e.target.value as 'MATERIAL' | 'VARIANT')}
            options={[
              { value: 'MATERIAL', label: 'Bahan Baku' },
              { value: 'VARIANT', label: 'Varian Produk' },
            ]}
          />
          {itemKind === 'MATERIAL' ? (
            <Select label="Bahan Baku" required value={materialId} onChange={(e) => setMaterialId(e.target.value)} placeholder="-- Pilih Bahan --" options={materialOptions} />
          ) : (
            <Select label="Varian Produk" required value={variantId} onChange={(e) => setVariantId(e.target.value)} placeholder="-- Pilih Varian --" options={variantOptions} />
          )}
          <Input label="Tanggal Hitung" type="date" required value={countDate} onChange={(e) => setCountDate(e.target.value)} />
          <Input label="Stok Fisik" type="number" min={0} step="any" required value={physicalStock} onChange={(e) => setPhysicalStock(e.target.value)} />
        </form>
      </Modal>
    </Card>
  );
}

export default function GudangPage() {
  return (
    <SmbdTabsPage
      title="Gudang & Stok"
      description="Kelola Purchase Order, penerimaan bahan via SP, ringkasan stok, mutasi stok, dan stock opname."
      tabs={[
        { id: 'po', label: 'Purchase Order', content: <PurchaseOrdersTab /> },
        { id: 'receipts', label: 'Penerimaan Bahan', content: <ReceiptsTab /> },
        { id: 'stocks', label: 'Stok', content: <StocksTab /> },
        { id: 'movements', label: 'Mutasi Stok', content: <StockMovementsTab /> },
        { id: 'opname', label: 'Stock Opname', content: <StockOpnameTab /> },
      ]}
    />
  );
}
