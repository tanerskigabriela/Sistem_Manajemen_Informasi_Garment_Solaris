import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  Alert,
  Badge,
  Button,
  Card,
  Input,
  Modal,
  RadioGroup,
  Select,
  Textarea,
} from '../../components/ui';
import { parseApiError } from '../../lib/http';
import { smbdGet, smbdPatch, smbdPost, useOptions, type CrudConfig } from './smbdApi';
import { SmbdCrudTab } from './SmbdCrudTab';
import { SmbdTabsPage } from './SmbdTabsPage';

// tanggal hari ini menurut jam lokal (bukan UTC)
function todayLocal(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}


const equipmentConfig: CrudConfig = {
  path: 'equipment',
  title: 'Peralatan',
  pk: ['id'],
  columns: [
    { name: 'equipment_name', label: 'Nama Peralatan', type: 'string', required: true, max: 60 },
    { name: 'equipment_type', label: 'Jenis', type: 'string', required: true, max: 60 },
    { name: 'brand', label: 'Merek', type: 'string', required: true, max: 60 },
    { name: 'serial_no', label: 'No. Seri', type: 'string', required: true, max: 40 },
    { name: 'line_id', label: 'Lini Produksi', type: 'uuid', options: 'production-lines', displayField: 'line_name' },
    { name: 'supplier_id', label: 'Supplier', type: 'uuid', options: 'suppliers', hideInList: true },
    { name: 'purchase_date', label: 'Tgl Beli', type: 'date', required: true },
    { name: 'purchase_price', label: 'Harga Beli', type: 'decimal', required: true, min: 0 },
    { name: 'service_interval_days', label: 'Interval Servis (Hari)', type: 'int', required: true, min: 1 },
    { name: 'status', label: 'Status', type: 'string', required: true, enum: ['AKTIF', 'PERBAIKAN', 'RUSAK'] },
    { name: 'factory_id', label: 'Pabrik', type: 'uuid', auto: 'factory' },
  ],
  filters: ['status', 'line_id'],
  allowCreate: true,
  allowUpdate: true,
  allowDelete: true,
};

const facilitiesConfig: CrudConfig = {
  path: 'facilities',
  title: 'Fasilitas',
  pk: ['id'],
  columns: [
    { name: 'facility_name', label: 'Nama Fasilitas', type: 'string', required: true, max: 60 },
    { name: 'facility_type', label: 'Jenis Fasilitas', type: 'string', required: true, max: 30 },
    { name: 'status', label: 'Status', type: 'string', required: true, enum: ['BAIK', 'RUSAK', 'PERBAIKAN'] },
    { name: 'factory_id', label: 'Pabrik', type: 'uuid', auto: 'factory' },
  ],
  filters: ['status'],
  allowCreate: true,
  allowUpdate: true,
  allowDelete: false,
};

interface MaintenanceRow {
  id: string;
  asset_label: string;
  maintenance_type: string;
  damage_description: string;
  corrective_action: string | null;
  repair_cost: number | null;
  status: 'DILAPORKAN' | 'DIKERJAKAN' | 'SELESAI';
  reported_date: string;
  finish_date: string | null;
  reported_by_name: string;
  technician_name: string | null;
  vendor_name: string | null;
  next_service_due: string | null;
  is_overdue: boolean;
}

function MaintenancesTab() {
  const [rows, setRows] = useState<MaintenanceRow[]>([]);
  const [statusFilter, setStatusFilter] = useState('');
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const [createOpen, setCreateOpen] = useState(false);
  const [targetKind, setTargetKind] = useState<'EQUIPMENT' | 'FACILITY'>('EQUIPMENT');
  const [equipmentId, setEquipmentId] = useState('');
  const [facilityId, setFacilityId] = useState('');
  const [maintType, setMaintType] = useState('KOREKTIF');
  const [damageDesc, setDamageDesc] = useState('');
  const [technicianId, setTechnicianId] = useState('');
  const [vendorId, setVendorId] = useState('');
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const [advancing, setAdvancing] = useState<MaintenanceRow | null>(null);
  const [nextStatus, setNextStatus] = useState<'DIKERJAKAN' | 'SELESAI'>('DIKERJAKAN');
  const [correctiveAction, setCorrectiveAction] = useState('');
  const [repairCost, setRepairCost] = useState('');
  const [finishDate, setFinishDate] = useState(todayLocal());

  const { options: equipmentOptions } = useOptions('equipment');
  const { options: facilityOptions } = useOptions('facilities');
  const { options: employeeOptions } = useOptions('employees');
  const { options: supplierOptions } = useOptions('suppliers');

  const load = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const params: Record<string, unknown> = { per_page: 50 };
      if (statusFilter) params.status = statusFilter;
      const res = await smbdGet<MaintenanceRow[]>('/maintenances', params);
      setRows(res.data ?? []);
    } catch (err) {
      setErrorMsg(parseApiError(err).message);
    } finally {
      setLoading(false);
    }
  }, [statusFilter]);

  useEffect(() => {
    void load();
  }, [load]);

  const handleCreate = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setFormError(null);
    setSuccessMsg(null);
    try {
      const res = await smbdPost('/maintenances', {
        equipment_id: targetKind === 'EQUIPMENT' ? equipmentId : null,
        facility_id: targetKind === 'FACILITY' ? facilityId : null,
        maintenance_type: maintType,
        damage_description: damageDesc,
        technician_id: technicianId || null,
        vendor_id: vendorId || null,
      });
      setCreateOpen(false);
      setSuccessMsg(res.message ?? 'Laporan maintenance berhasil dicatat.');
      setDamageDesc('');
      await load();
    } catch (err) {
      setFormError(parseApiError(err).message);
    } finally {
      setSaving(false);
    }
  };

  const openAdvance = (r: MaintenanceRow) => {
    const next = r.status === 'DILAPORKAN' ? 'DIKERJAKAN' : 'SELESAI';
    setAdvancing(r);
    setNextStatus(next);
    setCorrectiveAction(r.corrective_action ?? '');
    setRepairCost(r.repair_cost != null ? String(r.repair_cost) : '');
    setFinishDate(todayLocal());
    setFormError(null);
  };

  const handleAdvance = async (e: FormEvent) => {
    e.preventDefault();
    if (!advancing) return;
    setSaving(true);
    setFormError(null);
    setSuccessMsg(null);
    try {
      const res = await smbdPatch(`/maintenances/${advancing.id}/status`, {
        status: nextStatus,
        corrective_action: correctiveAction || null,
        repair_cost: repairCost === '' ? null : Number(repairCost),
        finish_date: nextStatus === 'SELESAI' ? finishDate : null,
      });
      setAdvancing(null);
      setSuccessMsg(res.message ?? 'Status maintenance diperbarui.');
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
        <Select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          placeholder="Semua Status"
          options={[
            { value: 'DILAPORKAN', label: 'DILAPORKAN' },
            { value: 'DIKERJAKAN', label: 'DIKERJAKAN' },
            { value: 'SELESAI', label: 'SELESAI' },
          ]}
        />
        <Button variant="primary" onClick={() => { setFormError(null); setCreateOpen(true); }}>
          + Lapor Maintenance
        </Button>
      </div>

      <div className="overflow-x-auto border border-line">
        <table className="w-full border-collapse text-left text-[13px]">
          <thead className="bg-strip text-xs font-bold uppercase text-ink-muted">
            <tr>
              <th className="border-b border-line px-3 py-2.5">Objek Aset</th>
              <th className="border-b border-line px-3 py-2.5">Jenis</th>
              <th className="border-b border-line px-3 py-2.5">Kerusakan / Pekerjaan</th>
              <th className="border-b border-line px-3 py-2.5">Tgl Lapor</th>
              <th className="border-b border-line px-3 py-2.5">Jatuh Tempo Servis</th>
              <th className="border-b border-line px-3 py-2.5">Status</th>
              <th className="border-b border-line px-3 py-2.5 text-right">Aksi</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr><td colSpan={7} className="px-3 py-6 text-center text-ink-muted">Memuat maintenance...</td></tr>
            ) : rows.length === 0 ? (
              <tr><td colSpan={7} className="px-3 py-6 text-center text-ink-muted">Belum ada catatan maintenance.</td></tr>
            ) : (
              rows.map((r) => (
                <tr key={r.id} className="border-b border-line hover:bg-strip/40">
                  <td className="px-3 py-2 font-semibold">{r.asset_label}</td>
                  <td className="px-3 py-2"><Badge tone="neutral">{r.maintenance_type}</Badge></td>
                  <td className="px-3 py-2 text-xs">
                    <div>{r.damage_description}</div>
                    {r.corrective_action && (
                      <div className="text-ink-muted mt-0.5">Tindakan: {r.corrective_action}</div>
                    )}
                  </td>
                  <td className="px-3 py-2 text-xs">{r.reported_date.slice(0, 10)}</td>
                  <td className="px-3 py-2 text-xs font-mono">
                    {r.next_service_due ? (
                      <div className="flex items-center gap-1.5">
                        <span>{r.next_service_due}</span>
                        {r.is_overdue && <Badge tone="danger">Lewat</Badge>}
                      </div>
                    ) : (
                      '—'
                    )}
                  </td>
                  <td className="px-3 py-2">
                    <Badge tone={r.status === 'SELESAI' ? 'success' : r.status === 'DIKERJAKAN' ? 'warning' : 'neutral'}>
                      {r.status}
                    </Badge>
                  </td>
                  <td className="px-3 py-2 text-right">
                    {r.status !== 'SELESAI' && (
                      <Button size="sm" variant="primary" onClick={() => openAdvance(r)}>
                        {r.status === 'DILAPORKAN' ? 'Mulai Kerjakan' : 'Selesaikan'}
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
        open={createOpen}
        onClose={() => !saving && setCreateOpen(false)}
        title="Lapor Maintenance Baru"
        size="lg"
        footer={
          <>
            <Button variant="secondary" disabled={saving} onClick={() => setCreateOpen(false)}>Batal</Button>
            <Button variant="primary" loading={saving} type="submit" form="create-maint-form">Simpan</Button>
          </>
        }
      >
        <form id="create-maint-form" onSubmit={handleCreate} className="space-y-3.5">
          {formError && <Alert variant="danger" message={formError} />}
          <RadioGroup
            label="Objek Maintenance"
            name="targetKind"
            value={targetKind}
            onChange={(v) => setTargetKind(v as 'EQUIPMENT' | 'FACILITY')}
            options={[
              { value: 'EQUIPMENT', label: 'Peralatan / Mesin' },
              { value: 'FACILITY', label: 'Fasilitas' },
            ]}
          />
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {targetKind === 'EQUIPMENT' ? (
              <Select label="Peralatan" required value={equipmentId} onChange={(e) => setEquipmentId(e.target.value)} placeholder="-- Pilih Peralatan --" options={equipmentOptions} />
            ) : (
              <Select label="Fasilitas" required value={facilityId} onChange={(e) => setFacilityId(e.target.value)} placeholder="-- Pilih Fasilitas --" options={facilityOptions} />
            )}
            <Select
              label="Jenis Maintenance"
              required
              value={maintType}
              onChange={(e) => setMaintType(e.target.value)}
              options={[
                { value: 'KOREKTIF', label: 'KOREKTIF' },
                { value: 'PREVENTIF', label: 'PREVENTIF' },
              ]}
            />
            <Select label="Teknisi Internal (opsional)" value={technicianId} onChange={(e) => setTechnicianId(e.target.value)} placeholder="-- Pilih Teknisi --" options={employeeOptions} />
            <Select label="Vendor Eksternal (opsional)" value={vendorId} onChange={(e) => setVendorId(e.target.value)} placeholder="-- Pilih Vendor --" options={supplierOptions} />
          </div>
          <Textarea
            label="Deskripsi Kerusakan / Pekerjaan"
            required
            maxLength={300}
            value={damageDesc}
            onChange={(e) => setDamageDesc(e.target.value)}
          />
        </form>
      </Modal>

      <Modal
        open={Boolean(advancing)}
        onClose={() => !saving && setAdvancing(null)}
        title={`Ubah Status Maintenance → ${nextStatus}`}
        footer={
          <>
            <Button variant="secondary" disabled={saving} onClick={() => setAdvancing(null)}>Batal</Button>
            <Button variant="primary" loading={saving} type="submit" form="advance-maint-form">Simpan</Button>
          </>
        }
      >
        <form id="advance-maint-form" onSubmit={handleAdvance} className="space-y-3">
          {formError && <Alert variant="danger" message={formError} />}
          {nextStatus === 'SELESAI' ? (
            <>
              <Textarea
                label="Tindakan Perbaikan"
                required
                maxLength={300}
                value={correctiveAction}
                onChange={(e) => setCorrectiveAction(e.target.value)}
              />
              <Input
                label="Biaya Perbaikan (opsional)"
                type="number"
                min={0}
                step="any"
                value={repairCost}
                onChange={(e) => setRepairCost(e.target.value)}
              />
              <Input
                label="Tanggal Selesai"
                type="date"
                required
                value={finishDate}
                onChange={(e) => setFinishDate(e.target.value)}
              />
            </>
          ) : (
            <p className="text-sm text-ink">
              Tandai laporan maintenance untuk <strong>{advancing?.asset_label}</strong> sebagai{' '}
              <strong>DIKERJAKAN</strong>?
            </p>
          )}
        </form>
      </Modal>
    </Card>
  );
}

export default function AsetPage() {
  return (
    <SmbdTabsPage
      title="Aset & Maintenance"
      description="Kelola peralatan produksi, fasilitas pabrik, dan pencatatan maintenance (data maintenance tidak dapat dihapus)."
      tabs={[
        { id: 'equipment', label: 'Peralatan', content: <SmbdCrudTab config={equipmentConfig} /> },
        { id: 'facilities', label: 'Fasilitas', content: <SmbdCrudTab config={facilitiesConfig} /> },
        { id: 'maintenances', label: 'Maintenance', content: <MaintenancesTab /> },
      ]}
    />
  );
}
