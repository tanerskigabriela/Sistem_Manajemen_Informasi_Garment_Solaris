import { Navigate, useLocation, useNavigate, useParams } from 'react-router-dom';
import { Alert } from '../../components/ui';
import OrderDetailPanel from './OrderDetailPanel';
import { BackLink, Card, PageHeader } from './shared';

// SCR-06 Daftar dan Detail Order (FSD 2.7/2.25), halaman 2: Detail Order (/order/{id}).
// Isi: detail, riwayat status, progres per style (PPIC/Pimpinan), Batalkan (Pimpinan), Tarik Pengajuan (Marketing).

export default function OrderDetailPage() {
  const { id = '' } = useParams();
  const navigate = useNavigate();
  const location = useLocation();
  const state = location.state as { flash?: string; from?: string } | null;
  // Kembali ke daftar dengan filter yang sama seperti sebelum membuka detail
  const back = state?.from?.startsWith('/order') ? state.from : '/order';

  return (
    <div>
      <BackLink to={back} label="Daftar Order" />
      <PageHeader code="SCR-06" title="Detail Order" subtitle="Status, riwayat, dan rincian style" />

      {state?.flash && (
        <Alert
          className="mb-4"
          variant="success"
          message={state.flash}
          onClose={() => navigate(location.pathname, { replace: true, state: { from: state.from } })}
        />
      )}

      <Card className="max-w-5xl">
        <OrderDetailPanel key={id} id={id} onChanged={() => undefined} />
      </Card>
    </div>
  );
}

// Tautan notifikasi dari database memakai /orders/{id} (bentuk jamak), sedangkan route frontend /order/{id}.
// Route /orders/:id di App.tsx diarahkan ke sini supaya tautan notifikasi tidak putus.
export function OrderLinkRedirect() {
  const { id = '' } = useParams();
  return <Navigate to={`/order/${id}`} replace />;
}
