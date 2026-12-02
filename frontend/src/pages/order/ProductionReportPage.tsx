import { useState } from 'react';
import { Alert, Button, Input, RadioGroup } from '../../components/ui';
import { formatDate, formatNumber } from '../../lib/format';
import { parseApiError } from '../../lib/http';
import { orderApi, type ProductionReport, type ReportPeriod } from '../../lib/api/order';
import { required, validateForm } from '../../lib/validation';
import { Card, DataTable, PageHeader, today } from './shared';

// SCR-15 Rekap Produksi (FSD 2.14 AF-2, mockup Gambar 3.15). Pimpinan dan PPIC.
// Disusun otomatis dari progres dan hasil QC: tidak ada input ulang.

type Row = ProductionReport['rows'][number];

const PERIOD_LABEL: Record<ReportPeriod, string> = {
  HARIAN: 'Harian',
  MINGGUAN: 'Mingguan',
  BULANAN: 'Bulanan',
};

export default function ProductionReportPage() {
  const [period, setPeriod] = useState<ReportPeriod>('HARIAN');
  const [date, setDate] = useState(today());
  const [dateError, setDateError] = useState<string | null>(null);
  const [report, setReport] = useState<ProductionReport | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  // 3. Tampilkan
  async function show() {
    const errors = validateForm({ date }, { date: [required()] });
    setDateError(errors.date ?? null);
    if (errors.date) return;
    setError(null);
    setLoading(true);
    try {
      setReport(await orderApi.productionReport(period, date));
    } catch (err) {
      setReport(null);
      setError(parseApiError(err).message);
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="space-y-5">
      <PageHeader code="SCR-15" title="Rekap Produksi" subtitle="Disusun otomatis dari progres dan hasil QC" />

      <Card>
        <div className="grid items-start gap-4 md:grid-cols-[1.4fr_1fr_auto]">
          {/* 1. Jenis periode */}
          <RadioGroup
            name="period"
            label="Jenis periode"
            required
            value={period}
            onChange={(v) => {
              setPeriod(v as ReportPeriod);
              setReport(null);
              setError(null);
            }}
            options={(Object.keys(PERIOD_LABEL) as ReportPeriod[]).map((p) => ({ value: p, label: PERIOD_LABEL[p] }))}
          />

          {/* 2. Tanggal acuan */}
          <Input
            label="Tanggal acuan"
            type="date"
            required
            value={date}
            onChange={(e) => {
              setDate(e.target.value);
              setDateError(null);
            }}
            error={dateError ?? undefined}
          />

          {/* 3. Tampilkan */}
          <Button className="px-8 md:mt-7" loading={loading} onClick={show}>
            Tampilkan
          </Button>
        </div>
      </Card>

      {error && <Alert variant="danger" title="Gagal memuat data" message={error} onRetry={show} />}

      {report && (
        <>
          <p className="text-sm text-ink-muted">
            Periode {PERIOD_LABEL[report.period].toLowerCase()}:{' '}
            {report.start === report.end ? formatDate(report.start) : `${formatDate(report.start)} – ${formatDate(report.end)}`}
          </p>

          {/* 4. Tabel rekap */}
          <DataTable
            columns={[
              { key: 'order', header: 'Order', render: (r: Row) => r.order_code },
              { key: 'style', header: 'Style', render: (r: Row) => <span title={r.color}>{r.item_code}</span> },
              { key: 'tahap', header: 'Tahap', render: (r: Row) => r.stage_name },
              { key: 'periode', header: 'Selesai (periode)', align: 'right', render: (r: Row) => formatNumber(r.qty_period) },
              { key: 'kumulatif', header: 'Kumulatif', align: 'right', render: (r: Row) => formatNumber(r.cumulative_done) },
              { key: 'sisa', header: 'Sisa', align: 'right', render: (r: Row) => formatNumber(r.remaining) },
              {
                key: 'qc',
                header: 'Lolos QC',
                align: 'right',
                render: (r: Row) => (r.passed_period == null ? <span className="text-ink-subtle">—</span> : formatNumber(r.passed_period)),
              },
            ]}
            rows={report.rows}
            rowKey={(r) => `${r.order_detail_id}|${r.stage_code}`}
            loading={loading}
            emptyMessage="Belum ada progres atau hasil QC pada periode ini."
          />
          <p className="text-xs text-ink-muted">
            Selesai (periode) dan Lolos QC dihitung pada rentang tanggal di atas. Kumulatif dan Sisa dihitung sampai hari ini.
          </p>
        </>
      )}
    </div>
  );
}
