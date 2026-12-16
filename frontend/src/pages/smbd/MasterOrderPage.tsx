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
import {
  smbdGet,
  smbdPatch,
  smbdPost,
  smbdPut,
  type CrudConfig,
} from './smbdApi';
import { SmbdCrudTab } from './SmbdCrudTab';
import { SmbdTabsPage } from './SmbdTabsPage';

const ALL_PAYMENT_METHODS = ['TRANSFER', 'TT', 'LC', 'GIRO', 'TUNAI'] as const;
const ALL_TRANSPORT_MODES = ['DARAT', 'LAUT', 'UDARA'] as const;

interface OrderLevelRow {
  level_code: string;
  level_name: string;
  standard_lead_time_days: number;
  minimum_order_qty: number;
  vat_treatment: string;
  min_down_payment_pct: number;
  requires_export_document: boolean;
  payment_methods: string;
}

function OrderLevelsTab() {
  const [rows, setRows] = useState<OrderLevelRow[]>([]);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const [editing, setEditing] = useState<OrderLevelRow | null>(null);
  const [levelName, setLevelName] = useState('');
  const [leadTime, setLeadTime] = useState(0);
  const [moq, setMoq] = useState(0);
  const [vatTreatment, setVatTreatment] = useState('PPN');
  const [minDp, setMinDp] = useState(0);
  const [reqExport, setReqExport] = useState(false);
  const [methods, setMethods] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const res = await smbdGet<OrderLevelRow[]>('/order-levels', { per_page: 50 });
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

  const openEdit = (r: OrderLevelRow) => {
    setEditing(r);
    setLevelName(r.level_name);
    setLeadTime(r.standard_lead_time_days);
    setMoq(r.minimum_order_qty);
    setVatTreatment(r.vat_treatment);
    setMinDp(Number(r.min_down_payment_pct));
    setReqExport(Boolean(r.requires_export_document));
    setMethods(
      r.payment_methods
        ? r.payment_methods.split(',').map((s) => s.trim()).filter(Boolean)
        : [],
    );
    setFormError(null);
  };

  const toggleMethod = (m: string) => {
    setMethods((prev) =>
      prev.includes(m) ? prev.filter((x) => x !== m) : [...prev, m],
    );
  };

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    if (!editing) return;
    if (methods.length === 0) {
      setFormError('Minimal satu metode pembayaran harus dipilih.');
      return;
    }
    setSaving(true);
    setFormError(null);
    setSuccessMsg(null);
    try {
      // Satu permintaan, satu transaksi: data level dan metode bayar tersimpan bersama.
      await smbdPut(`/order-levels/${encodeURIComponent(editing.level_code)}/full`, {
        level_name: levelName,
        standard_lead_time_days: Number(leadTime),
        minimum_order_qty: Number(moq),
        vat_treatment: vatTreatment,
        min_down_payment_pct: Number(minDp),
        requires_export_document: reqExport,
        methods,
      });
      setEditing(null);
      setSuccessMsg(`Level order ${editing.level_code} berhasil diperbarui.`);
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

      <div className="overflow-x-auto border border-line">
        <table className="w-full border-collapse text-left text-[13px]">
          <thead className="bg-strip text-xs font-bold uppercase text-ink-muted">
            <tr>
              <th className="border-b border-line px-3 py-2.5">Kode</th>
              <th className="border-b border-line px-3 py-2.5">Nama Level</th>
              <th className="border-b border-line px-3 py-2.5">Lead Time</th>
              <th className="border-b border-line px-3 py-2.5">MOQ</th>
              <th className="border-b border-line px-3 py-2.5">PPN</th>
              <th className="border-b border-line px-3 py-2.5">Min. DP</th>
              <th className="border-b border-line px-3 py-2.5">Dok. Ekspor</th>
              <th className="border-b border-line px-3 py-2.5">Metode Bayar</th>
              <th className="border-b border-line px-3 py-2.5 text-right">Aksi</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr>
                <td colSpan={9} className="px-3 py-6 text-center text-ink-muted">Memuat data...</td>
              </tr>
            ) : (
              rows.map((r) => (
                <tr key={r.level_code} className="border-b border-line hover:bg-strip/40">
                  <td className="px-3 py-2 font-mono font-semibold">{r.level_code}</td>
                  <td className="px-3 py-2">{r.level_name}</td>
                  <td className="px-3 py-2">{r.standard_lead_time_days} hari</td>
                  <td className="px-3 py-2">{r.minimum_order_qty} pcs</td>
                  <td className="px-3 py-2"><Badge tone="neutral">{r.vat_treatment}</Badge></td>
                  <td className="px-3 py-2">{r.min_down_payment_pct}%</td>
                  <td className="px-3 py-2">
                    <Badge tone={r.requires_export_document ? 'success' : 'neutral'}>
                      {r.requires_export_document ? 'Ya' : 'Tidak'}
                    </Badge>
                  </td>
                  <td className="px-3 py-2 text-xs font-mono">{r.payment_methods || '—'}</td>
                  <td className="px-3 py-2 text-right">
                    <Button size="sm" variant="secondary" onClick={() => openEdit(r)}>
                      Ubah
                    </Button>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      <Modal
        open={Boolean(editing)}
        onClose={() => !saving && setEditing(null)}
        title={`Ubah Level Order ${editing?.level_code ?? ''}`}
        size="lg"
        footer={
          <>
            <Button variant="secondary" disabled={saving} onClick={() => setEditing(null)}>Batal</Button>
            <Button variant="primary" loading={saving} type="submit" form="order-level-form">Simpan</Button>
          </>
        }
      >
        <form id="order-level-form" onSubmit={handleSave} className="space-y-3.5">
          {formError && <Alert variant="danger" message={formError} />}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Input label="Nama Level" required maxLength={30} value={levelName} onChange={(e) => setLevelName(e.target.value)} />
            <Input label="Lead Time (Hari)" type="number" min={0} required value={leadTime} onChange={(e) => setLeadTime(Number(e.target.value))} />
            <Input label="MOQ (pcs)" type="number" min={0} required value={moq} onChange={(e) => setMoq(Number(e.target.value))} />
            <Select
              label="Perlakuan PPN"
              required
              value={vatTreatment}
              onChange={(e) => setVatTreatment(e.target.value)}
              options={[
                { value: 'PPN', label: 'PPN' },
                { value: 'PPN_0', label: 'PPN_0' },
              ]}
            />
            <Input label="Minimal DP (%)" type="number" min={0} max={100} step="any" required value={minDp} onChange={(e) => setMinDp(Number(e.target.value))} />
            <div className="flex items-end pb-2">
              <Checkbox label="Wajib Dokumen Ekspor" checked={reqExport} onChange={(e) => setReqExport(e.target.checked)} />
            </div>
          </div>

          <div className="space-y-2 border-t border-line pt-3">
            <div className="text-xs font-bold uppercase text-ink-muted">
              Metode Pembayaran yang Diizinkan (dipakai sp_record_payment)
            </div>
            <div className="flex flex-wrap gap-4">
              {ALL_PAYMENT_METHODS.map((m) => (
                <Checkbox
                  key={m}
                  label={m}
                  checked={methods.includes(m)}
                  onChange={() => toggleMethod(m)}
                />
              ))}
            </div>
          </div>
        </form>
      </Modal>
    </Card>
  );
}

const cancellationPoliciesConfig: CrudConfig = {
  path: 'cancellation-policies',
  title: 'Kebijakan Pembatalan',
  pk: ['id'],
  columns: [
    { name: 'level_code', label: 'Level Order', type: 'string', required: true, options: 'order-levels' },
    { name: 'stage_code', label: 'Tahap Produksi', type: 'string', options: 'stages', displayField: 'stage_label' },
    { name: 'request_deadline_days', label: 'Batas Ajukan (Hari)', type: 'int', required: true, min: 0 },
    { name: 'penalty_pct', label: 'Denda (%)', type: 'decimal', required: true, min: 0, max: 100 },
    { name: 'down_payment_refund_pct', label: 'Refund DP (%)', type: 'decimal', required: true, min: 0, max: 100 },
    { name: 'material_owned_by_buyer', label: 'Bahan Milik Buyer', type: 'bit', required: true },
    { name: 'valid_from', label: 'Berlaku Dari', type: 'date', required: true },
    { name: 'valid_until', label: 'Berlaku Sampai', type: 'date' },
  ],
  filters: ['level_code', 'stage_code'],
  allowCreate: true,
  allowUpdate: true,
  allowDelete: true,
};

interface ExpeditionRow {
  id: string;
  expedition_name: string;
  partner_type: string;
  coverage: string;
  contact_name: string;
  phone: string;
  email: string | null;
  is_active: boolean;
  transport_modes: string;
}

function ExpeditionsTab() {
  const [rows, setRows] = useState<ExpeditionRow[]>([]);
  const [q, setQ] = useState('');
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<ExpeditionRow | null>(null);
  const [name, setName] = useState('');
  const [partnerType, setPartnerType] = useState('EKSPEDISI');
  const [coverage, setCoverage] = useState('DOMESTIK');
  const [contactName, setContactName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [modes, setModes] = useState<string[]>(['DARAT']);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const params: Record<string, unknown> = { per_page: 100 };
      if (q.trim()) params.q = q.trim();
      const res = await smbdGet<ExpeditionRow[]>('/expeditions', params);
      setRows(res.data ?? []);
    } catch (err) {
      setErrorMsg(parseApiError(err).message);
    } finally {
      setLoading(false);
    }
  }, [q]);

  useEffect(() => {
    const t = window.setTimeout(() => void load(), 200);
    return () => window.clearTimeout(t);
  }, [load]);

  const openCreate = () => {
    setEditing(null);
    setName('');
    setPartnerType('EKSPEDISI');
    setCoverage('DOMESTIK');
    setContactName('');
    setPhone('');
    setEmail('');
    setModes(['DARAT']);
    setFormError(null);
    setModalOpen(true);
  };

  const openEdit = (r: ExpeditionRow) => {
    setEditing(r);
    setName(r.expedition_name);
    setPartnerType(r.partner_type);
    setCoverage(r.coverage);
    setContactName(r.contact_name);
    setPhone(r.phone);
    setEmail(r.email ?? '');
    setModes(
      r.transport_modes
        ? r.transport_modes.split(',').map((s) => s.trim()).filter(Boolean)
        : [],
    );
    setFormError(null);
    setModalOpen(true);
  };

  const toggleMode = (m: string) => {
    setModes((prev) =>
      prev.includes(m) ? prev.filter((x) => x !== m) : [...prev, m],
    );
  };

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    if (modes.length === 0) {
      setFormError('Minimal satu moda transportasi harus dipilih.');
      return;
    }
    setSaving(true);
    setFormError(null);
    setSuccessMsg(null);
    try {
      const body = {
        expedition_name: name,
        partner_type: partnerType,
        coverage,
        contact_name: contactName,
        phone,
        email: email || null,
      };
      // Satu permintaan, satu transaksi: data ekspedisi dan moda tersimpan bersama.
      if (editing) {
        await smbdPut(`/expeditions/${editing.id}/full`, { ...body, modes });
      } else {
        await smbdPost('/expeditions/full', { ...body, modes });
      }
      setModalOpen(false);
      setSuccessMsg(editing ? 'Ekspedisi berhasil diperbarui.' : 'Ekspedisi berhasil ditambahkan.');
      await load();
    } catch (err) {
      setFormError(parseApiError(err).message);
    } finally {
      setSaving(false);
    }
  };

  const handleToggleActive = async (r: ExpeditionRow) => {
    setErrorMsg(null);
    try {
      await smbdPatch(`/expeditions/${r.id}/active`, { is_active: !r.is_active });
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
        <Input
          placeholder="Cari ekspedisi..."
          value={q}
          onChange={(e) => setQ(e.target.value)}
          containerClassName="min-w-[220px]"
        />
        <Button variant="primary" onClick={openCreate}>+ Tambah</Button>
      </div>

      <div className="overflow-x-auto border border-line">
        <table className="w-full border-collapse text-left text-[13px]">
          <thead className="bg-strip text-xs font-bold uppercase text-ink-muted">
            <tr>
              <th className="border-b border-line px-3 py-2.5">Nama Ekspedisi</th>
              <th className="border-b border-line px-3 py-2.5">Jenis</th>
              <th className="border-b border-line px-3 py-2.5">Cakupan</th>
              <th className="border-b border-line px-3 py-2.5">Moda</th>
              <th className="border-b border-line px-3 py-2.5">Kontak</th>
              <th className="border-b border-line px-3 py-2.5">Status</th>
              <th className="border-b border-line px-3 py-2.5 text-right">Aksi</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr>
                <td colSpan={7} className="px-3 py-6 text-center text-ink-muted">Memuat data...</td>
              </tr>
            ) : rows.length === 0 ? (
              <tr>
                <td colSpan={7} className="px-3 py-6 text-center text-ink-muted">Belum ada ekspedisi.</td>
              </tr>
            ) : (
              rows.map((r) => (
                <tr key={r.id} className="border-b border-line hover:bg-strip/40">
                  <td className="px-3 py-2 font-semibold">{r.expedition_name}</td>
                  <td className="px-3 py-2">{r.partner_type}</td>
                  <td className="px-3 py-2">{r.coverage}</td>
                  <td className="px-3 py-2 font-mono text-xs">{r.transport_modes || '—'}</td>
                  <td className="px-3 py-2 text-xs">
                    <div>{r.contact_name}</div>
                    <div className="text-ink-muted">{r.phone}</div>
                  </td>
                  <td className="px-3 py-2">
                    <Badge tone={r.is_active ? 'success' : 'neutral'}>
                      {r.is_active ? 'Aktif' : 'Nonaktif'}
                    </Badge>
                  </td>
                  <td className="px-3 py-2 text-right whitespace-nowrap">
                    <div className="inline-flex gap-1.5">
                      <Button size="sm" variant="secondary" onClick={() => openEdit(r)}>Ubah</Button>
                      <Button size="sm" variant="soft" onClick={() => void handleToggleActive(r)}>
                        {r.is_active ? 'Nonaktifkan' : 'Aktifkan'}
                      </Button>
                    </div>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      <Modal
        open={modalOpen}
        onClose={() => !saving && setModalOpen(false)}
        title={editing ? 'Ubah Ekspedisi' : 'Tambah Ekspedisi'}
        size="lg"
        footer={
          <>
            <Button variant="secondary" disabled={saving} onClick={() => setModalOpen(false)}>Batal</Button>
            <Button variant="primary" loading={saving} type="submit" form="expedition-form">Simpan</Button>
          </>
        }
      >
        <form id="expedition-form" onSubmit={handleSave} className="space-y-3.5">
          {formError && <Alert variant="danger" message={formError} />}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Input label="Nama Ekspedisi" required maxLength={100} value={name} onChange={(e) => setName(e.target.value)} />
            <Select
              label="Jenis Mitra"
              required
              value={partnerType}
              onChange={(e) => setPartnerType(e.target.value)}
              options={[
                { value: 'EKSPEDISI', label: 'EKSPEDISI' },
                { value: 'FORWARDER', label: 'FORWARDER' },
                { value: 'KURIR', label: 'KURIR' },
              ]}
            />
            <Select
              label="Cakupan"
              required
              value={coverage}
              onChange={(e) => setCoverage(e.target.value)}
              options={[
                { value: 'DOMESTIK', label: 'DOMESTIK' },
                { value: 'INTERNASIONAL', label: 'INTERNASIONAL' },
                { value: 'KEDUANYA', label: 'KEDUANYA' },
              ]}
            />
            <Input label="Nama Kontak" required maxLength={100} value={contactName} onChange={(e) => setContactName(e.target.value)} />
            <Input label="Telepon" required maxLength={20} value={phone} onChange={(e) => setPhone(e.target.value)} />
            <Input label="Email" maxLength={100} value={email} onChange={(e) => setEmail(e.target.value)} />
          </div>
          <div className="space-y-2 border-t border-line pt-3">
            <div className="text-xs font-bold uppercase text-ink-muted">Moda Transportasi</div>
            <div className="flex flex-wrap gap-4">
              {ALL_TRANSPORT_MODES.map((m) => (
                <Checkbox key={m} label={m} checked={modes.includes(m)} onChange={() => toggleMode(m)} />
              ))}
            </div>
          </div>
        </form>
      </Modal>
    </Card>
  );
}

export default function MasterOrderPage() {
  return (
    <SmbdTabsPage
      title="Master Order & Pengiriman"
      description="Atur level order beserta metode pembayaran, kebijakan pembatalan, dan mitra ekspedisi."
      tabs={[
        { id: 'order-levels', label: 'Level Order', content: <OrderLevelsTab /> },
        {
          id: 'cancellation-policies',
          label: 'Kebijakan Pembatalan',
          content: (
            <SmbdCrudTab
              config={cancellationPoliciesConfig}
              note="Kebijakan ini dipakai fn_cancellation_penalty saat Pimpinan membatalkan order (RSI)."
            />
          ),
        },
        { id: 'expeditions', label: 'Ekspedisi', content: <ExpeditionsTab /> },
      ]}
    />
  );
}
