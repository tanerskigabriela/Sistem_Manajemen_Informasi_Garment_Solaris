import PriceHistoryPanel from './PriceHistoryPanel';
import { Card, PageHeader } from './shared';

// SCR-07 Riwayat Harga (FSD 2.5). Marketing dan Pimpinan.
export default function PriceHistoryPage() {
  return (
    <div>
      <PageHeader code="SCR-07" title="Riwayat Harga" subtitle="Hanya dapat diakses Marketing dan Pimpinan" />
      <Card>
        <PriceHistoryPanel />
      </Card>
    </div>
  );
}
