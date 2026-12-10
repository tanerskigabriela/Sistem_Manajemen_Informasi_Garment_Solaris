import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Alert, Button, Input, Select } from '../../components/ui';
import { useAuth } from '../../contexts/AuthContext';
import { QC_STAGES, produksiApi, typeCodeOf, type QcStageSummary, type StageCode } from '../../lib/api/produksi';
import { formatNumber, formatPercent, formatStatus } from '../../lib/format';
import { parseApiError, toFieldErrorMap } from '../../lib/http';
import { MSG_NON_NEGATIVE, MSG_POSITIVE_NUMBER, nonNegativeNumber, positiveNumber, required, validateForm } from '../../lib/validation';
import { Card, DataTable, PageHeader, today, useLoad, type Col } from '../order/shared';
import { integerNumber, spkLabel, toNumber, useApprovedSpk } from './common';

// SCR-13 Hasil QC (FSD-2.13, KONTRAK 15.5, mockup revisi 7).
// QC mencatat jumlah barang lolos per SPK, tahap (Cutting s.d. Ironing; Packing tidak ada QC) dan tanggal.
// PPIC dan Pimpinan hanya melihat hasil. Standar QC, jumlah sampel, dan jenis cacat mengikuti KONTRAK v2.

interface DefectRow {
  defect_type_id: string;
  qty: string;
}

export default function QcPage() {
  const { user } = useAuth();
  const canRecord = user?.role_code === 'QC';

  const spkList = useApprovedSpk();
  // `?spk={id}` dari tombol di Beranda langsung memilih SPK itu (KONTRAK 15.4)
  const [params] = useSearchParams();
  const [spkId, setSpkId] = useState(() => params.get('spk') ?? '');
  const view = useLoad(() => (spkId ? produksiApi.qcResults(spkId) : Promise.resolve(null)), [spkId]);

  // Tanpa pilihan dari Beranda, SPK pertama langsung terpilih supaya ringkasan langsung tampil
  useEffect(() => {
    const first = spkList.data?.rows[0];
    if (!spkId && first) setSpkId(first.spk_id);
  }, [spkList.data, spkId]);
  const spk = (spkList.data?.rows ?? []).find((s) => s.spk_id === spkId);
  const standards = useLoad(
    () => (canRecord && spk ? produksiApi.qcStandards(typeCodeOf(spk.item_code)) : Promise.resolve([])),
    [canRecord, spk?.item_code],
  );
  const defectTypes = useLoad(() => (canRecord ? produksiApi.defectTypes() : Promise.resolve([])), [canRecord]);

  const [stage, setStage] = useState<StageCode>('CUTTING');
  const [checkDate, setCheckDate] = useState(today());
  const [qty, setQty] = useState('');
  const [standardId, setStandardId] = useState('');
  const [sample, setSample] = useState('');
  const [defects, setDefects] = useState<DefectRow[]>([]);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [flash, setFlash] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const data = view.data;
  const stageRow = data?.stages.find((s) => s.stage_code === stage);
  const limit = data?.style.reject_limit_pct ?? 0;

  function resetForm() {
    setQty('');
    setSample('');
    setDefects([]);
    setErrors({});
    setFormError(null);
  }

  async function save() {
    const e = validateForm(
      { spk: spkId, check_date: checkDate, standard_id: standardId, qty_passed: qty, sample_qty: sample },
      {
        spk: [required()],
        check_date: [required()],
        standard_id: [required()],
        qty_passed: [required(), nonNegativeNumber(), integerNumber(MSG_NON_NEGATIVE)],
        sample_qty: [positiveNumber(), integerNumber(MSG_POSITIVE_NUMBER)],
      },
    );
    const n = toNumber(qty);
    if (!e.qty_passed && stageRow && n > stageRow.max_passed_input)
      e.qty_passed = `Jumlah lolos melebihi jumlah selesai pada tahap ini (maksimum: ${stageRow.max_passed_input}).`;
    const defectRule = { defect_type_id: [required()], qty: [required(), positiveNumber(), integerNumber(MSG_POSITIVE_NUMBER)] };
    const defectError = defects.map((d) => Object.values(validateForm({ defect_type_id: d.defect_type_id, qty: d.qty }, defectRule))[0]).find(Boolean);
    if (defectError) e.defects = defectError;
    setErrors(e);
    if (Object.keys(e).length > 0) return;

    setSaving(true);
    setFormError(null);
    try {
      const res = await produksiApi.addQcResult(spkId, {
        stage_code: stage,
        check_date: checkDate,
        qty_passed: n,
        standard_id: standardId,
        sample_qty: sample.trim() === '' ? null : toNumber(sample),
        defects: defects.map((d) => ({ defect_type_id: d.defect_type_id, qty: toNumber(d.qty) })),
      });
      setFlash(
        `Hasil QC ${formatStatus(stage)} disimpan. Tidak lolos ${formatNumber(res.data.failed)} (${formatPercent(res.data.failed_pct)}).`,
      );
      resetForm();
      await view.reload();
    } catch (err) {
      const api = parseApiError(err);
      setFormError(api.message);
      setErrors(toFieldErrorMap(api.errors));
    } finally {
      setSaving(false);
    }
  }

  const columns: Col<QcStageSummary>[] = [
    { key: 'tahap', header: 'Tahap', render: (r) => r.stage_name },
    { key: 'selesai', header: 'Selesai', align: 'right', render: (r) => formatNumber(r.cumulative_done) },
    { key: 'lolos', header: 'Lolos', align: 'right', render: (r) => formatNumber(r.cumulative_passed) },
    { key: 'gagal', header: 'Tidak lolos', align: 'right', render: (r) => formatNumber(r.failed) },
    { key: 'pct', header: '%', align: 'right', render: (r) => formatPercent(r.failed_pct) },
    { key: 'batas', header: 'Batas reject', align: 'right', render: () => formatPercent(limit) },
    {
      key: 'tanda',
      header: 'Tanda',
      render: (r) =>
        r.cumulative_done === 0 ? (
          <span className="text-ink-subtle">—</span>
        ) : r.failed_pct > limit ? (
          // KONTRAK 15.6: Melebihi = merah, Aman = hijau
          <span className="inline-block bg-danger-soft px-2 py-0.5 text-[11.5px] font-bold text-danger">Melebihi batas</span>
        ) : (
          <span className="inline-block bg-success-soft px-2 py-0.5 text-[11.5px] font-bold text-success">Aman</span>
        ),
    },
  ];

  const overStages = (data?.stages ?? []).filter((r) => r.cumulative_done > 0 && r.failed_pct > limit);
  const th = 'border-b border-line px-3 py-2 text-left text-[12px] font-bold text-ink-muted';

  return (
    <div>
      <PageHeader
        title="Hasil QC"
        subtitle={canRecord ? 'Catat hasil pemeriksaan per tahap' : 'Pantau hasil QC (hanya lihat)'}
      />

      {flash && <Alert className="mb-4" variant="success" message={flash} onClose={() => setFlash(null)} />}
      {spkList.error && <Alert className="mb-4" variant="danger" title="Gagal memuat SPK" message={spkList.error} onRetry={spkList.reload} />}

      <Select
        label="SPK (order – style)"
        containerClassName="mb-5 max-w-xl"
        placeholder={spkList.loading ? 'Memuat...' : (spkList.data?.rows.length ?? 0) === 0 ? 'Belum ada SPK aktif' : 'Pilih SPK'}
        value={spkId}
        onChange={(e) => {
          setSpkId(e.target.value);
          setStandardId('');
          resetForm();
        }}
        options={(spkList.data?.rows ?? []).map((s) => ({ value: s.spk_id, label: spkLabel(s) }))}
        error={errors.spk}
      />

      {canRecord && spkId && (
        <Card className="mb-5" title="Input hasil pemeriksaan">
          {formError && <Alert className="mb-4" variant="danger" message={formError} />}
          <div className="grid gap-4 md:grid-cols-3">
            <Select
              label="Tahap"
              required
              value={stage}
              onChange={(e) => setStage(e.target.value as StageCode)}
              options={QC_STAGES.map((s) => ({ value: s, label: formatStatus(s) }))}
              error={errors.stage_code}
              hint="Packing tidak dicatat hasil QC-nya."
            />
            <Input label="Tanggal" required type="date" value={checkDate} onChange={(e) => setCheckDate(e.target.value)} error={errors.check_date} />
            <Input
              label="Selesai kumulatif tahap ini"
              readOnly
              disabled
              value={stageRow ? formatNumber(stageRow.cumulative_done) : 'Memuat...'}
              hint={stageRow ? `Lolos sebelumnya ${formatNumber(stageRow.cumulative_passed)} · maksimum diisi ${formatNumber(stageRow.max_passed_input)}` : undefined}
            />
            <Input
              label="Jumlah lolos"
              required
              type="number"
              min={0}
              value={qty}
              onChange={(e) => setQty(e.target.value)}
              error={errors.qty_passed}
            />
            <Select
              label="Standar QC"
              required
              placeholder={standards.loading ? 'Memuat...' : 'Pilih standar'}
              value={standardId}
              onChange={(e) => setStandardId(e.target.value)}
              options={(standards.data ?? []).map((s) => ({ value: s.id, label: `${s.parameter_name} (${s.tolerance_value})` }))}
              error={errors.standard_id}
            />
            <Input label="Jumlah sampel" type="number" min={1} value={sample} onChange={(e) => setSample(e.target.value)} error={errors.sample_qty} hint="Opsional" />
          </div>

          {/* Jenis cacat (opsional, T-09); satu jenis hanya sekali per hasil QC */}
          <div className="mt-4">
            {defects.length > 0 && (
              <div className="overflow-x-auto">
                <table className="mb-2 w-full min-w-[440px] text-[13.5px]">
                <thead>
                  <tr>
                    <th className={th}>Jenis cacat</th>
                    <th className={`${th} w-36 text-right`}>Jumlah</th>
                    <th className={`${th} w-24`} />
                  </tr>
                </thead>
                <tbody>
                  {defects.map((d, i) => {
                    const used = new Set(defects.filter((_, j) => j !== i).map((x) => x.defect_type_id));
                    return (
                      <tr key={i}>
                        <td className="border-b border-line-table px-3 py-2">
                          <Select
                            aria-label={`Jenis cacat ${i + 1}`}
                            placeholder="Pilih jenis cacat"
                            value={d.defect_type_id}
                            onChange={(e) => setDefects((all) => all.map((x, j) => (j === i ? { ...x, defect_type_id: e.target.value } : x)))}
                            options={(defectTypes.data ?? [])
                              .filter((t) => !used.has(t.id))
                              .map((t) => ({ value: t.id, label: `${t.defect_name} (${formatStatus(t.level)})` }))}
                          />
                        </td>
                        <td className="border-b border-line-table px-3 py-2">
                          <Input
                            aria-label={`Jumlah cacat ${i + 1}`}
                            type="number"
                            min={1}
                            className="text-right"
                            value={d.qty}
                            onChange={(e) => setDefects((all) => all.map((x, j) => (j === i ? { ...x, qty: e.target.value } : x)))}
                          />
                        </td>
                        <td className="border-b border-line-table px-3 py-2 text-right">
                          <button
                            type="button"
                            className="text-[13px] font-semibold text-danger underline"
                            onClick={() => setDefects((all) => all.filter((_, j) => j !== i))}
                          >
                            Hapus
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                  </tbody>
                </table>
              </div>
            )}
            {errors.defects && <p className="mb-2 text-xs font-medium text-danger">{errors.defects}</p>}
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-3">
                <Button
                  variant="secondary"
                  size="sm"
                  disabled={defects.length >= (defectTypes.data?.length ?? 0)}
                  onClick={() => setDefects((all) => [...all, { defect_type_id: '', qty: '' }])}
                >
                  + Tambah jenis cacat
                </Button>
                <span className="text-[12px] text-ink-muted">Jenis cacat opsional; satu jenis hanya boleh dipilih sekali</span>
              </div>
              <Button className="px-6" loading={saving} onClick={save}>
                Simpan Hasil QC
              </Button>
            </div>
          </div>
        </Card>
      )}

      {spkId ? (
        <Card title={data ? `Ringkasan QC ${spk?.spk_no ?? ''} · batas reject ${formatPercent(limit)}` : 'Ringkasan QC'}>
          <DataTable
            columns={columns}
            rows={data?.stages ?? []}
            rowKey={(r) => r.stage_code}
            selectedKey={canRecord ? stage : undefined}
            loading={view.loading}
            error={view.error}
            onRetry={view.reload}
          />
          {overStages.length > 0 && (
            <Alert
              className="mt-4"
              variant="warning"
              message={`Tahap ${overStages.map((r) => r.stage_name).join(', ')} melebihi batas reject. Pimpinan dan PPIC menerima notifikasi.`}
            />
          )}
        </Card>
      ) : (
        !spkList.loading && <p className="text-sm text-ink-muted">Belum ada SPK yang disetujui untuk diperiksa.</p>
      )}
    </div>
  );
}
