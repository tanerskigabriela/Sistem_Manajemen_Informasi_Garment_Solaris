import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AppLayout } from './components/layout/AppLayout';
import { ProtectedRoute } from './components/ProtectedRoute';
import { AuthProvider, useAuth } from './contexts/AuthContext';
import ActivityLogsPage from './pages/admin/ActivityLogsPage';
import BerandaPage from './pages/admin/BerandaPage';
import ChangePasswordPage from './pages/admin/ChangePasswordPage';
import ForgotPasswordPage from './pages/admin/ForgotPasswordPage';
import LoginHistoryPage from './pages/admin/LoginHistoryPage';
import LoginPage from './pages/admin/LoginPage';
import NotificationsPage from './pages/admin/NotificationsPage';
import SessionsPage from './pages/admin/SessionsPage';
import UsersPage from './pages/admin/UsersPage';
import ApprovalDetailPage from './pages/order/ApprovalDetailPage';
import BuyerFormPage from './pages/order/BuyerFormPage';
import BuyerPage from './pages/order/BuyerPage';
import DashboardOrderPage from './pages/order/DashboardOrderPage';
import DashboardPage from './pages/order/DashboardPage';
import DeliveryNotePage from './pages/order/DeliveryNotePage';
import OrderDetailPage, {
  OrderLinkRedirect,
} from './pages/order/OrderDetailPage';
import OrderConfirmationPage from './pages/order/OrderConfirmationPage';
import OrderListPage from './pages/order/OrderListPage';
import OrderNewPage from './pages/order/OrderNewPage';
import PriceHistoryPage from './pages/order/PriceHistoryPage';
import ProductionReportPage from './pages/order/ProductionReportPage';
import ShipmentHistoryPage from './pages/order/ShipmentHistoryPage';
import ShipmentPage from './pages/order/ShipmentPage';
import BahanBakuPage from './pages/produksi/BahanBakuPage';
import ProgresPage from './pages/produksi/ProgresPage';
import QcPage from './pages/produksi/QcPage';
import { PersetujuanPage } from './pages/produksi/SpkApprovalTab';
import SpkPage from './pages/produksi/SpkPage';
import SupplierPage from './pages/produksi/SupplierPage';
import PublicAboutPage from './pages/publik/PublicAboutPage';
import PublicHomePage from './pages/publik/PublicHomePage';
import AsetPage from './pages/smbd/AsetPage';
import DataPage from './pages/smbd/DataPage';
import GudangPage from './pages/smbd/GudangPage';
import JurnalPage from './pages/smbd/JurnalPage';
import KeuanganPage from './pages/smbd/KeuanganPage';
import MasterOrderPage from './pages/smbd/MasterOrderPage';
import MasterProduksiPage from './pages/smbd/MasterProduksiPage';
import SdmPage from './pages/smbd/SdmPage';

function FallbackRedirect() {
  const { user } = useAuth();
  return (
    <Navigate
      to={user?.role_code === 'SUPERADMIN' ? '/smbd/data' : '/beranda'}
      replace
    />
  );
}

export default function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <Routes>
          {/* Publik — SCR-01 & SCR-19 */}
          {/* Beranda dan Tentang publik sebelum login (KONTRAK K-18, 15.8, SCR-28) */}
          <Route path="/" element={<PublicHomePage />} />
          <Route path="/tentang" element={<PublicAboutPage />} />
          <Route path="/login" element={<LoginPage />} />
          <Route path="/lupa-password" element={<ForgotPasswordPage />} />

          {/* Seluruh halaman terautentikasi memakai AppLayout */}
          <Route element={<ProtectedRoute />}>
            <Route element={<AppLayout />}>
              {/* Milik A — Semua role (SCR-02, SCR-20, SCR-21, SCR-24) */}
              <Route path="/beranda" element={<BerandaPage />} />
              <Route path="/ganti-password" element={<ChangePasswordPage />} />
              <Route path="/riwayat-login" element={<LoginHistoryPage />} />
              <Route path="/notifikasi" element={<NotificationsPage />} />

              {/* Milik A — Khusus ADMIN */}
              <Route element={<ProtectedRoute allowedRoles={['ADMIN']} />}>
                <Route path="/pengguna" element={<UsersPage />} />
                <Route path="/sesi" element={<SessionsPage />} />
                <Route path="/log-aktivitas" element={<ActivityLogsPage />} />
              </Route>

              {/* Milik B — Order & Pengiriman */}
              <Route
                element={
                  <ProtectedRoute allowedRoles={['MARKETING', 'PIMPINAN']} />
                }
              >
                <Route path="/buyer" element={<BuyerPage />} />
                <Route path="/riwayat-harga" element={<PriceHistoryPage />} />
                <Route
                  path="/order/:id/konfirmasi"
                  element={<OrderConfirmationPage />}
                />
              </Route>

              <Route element={<ProtectedRoute allowedRoles={['MARKETING']} />}>
                <Route path="/order/baru" element={<OrderNewPage />} />
                <Route path="/buyer/baru" element={<BuyerFormPage />} />
                <Route path="/buyer/:id/ubah" element={<BuyerFormPage />} />
              </Route>

              <Route
                element={
                  <ProtectedRoute
                    allowedRoles={['MARKETING', 'PIMPINAN', 'PPIC', 'SPV', 'QC']}
                  />
                }
              >
                <Route path="/order" element={<OrderListPage />} />
                <Route path="/order/:id" element={<OrderDetailPage />} />
                {/* Tautan notifikasi dari DB memakai /orders/{id} */}
                <Route path="/orders/:id" element={<OrderLinkRedirect />} />
              </Route>

              <Route element={<ProtectedRoute allowedRoles={['PIMPINAN']} />}>
                <Route path="/persetujuan" element={<PersetujuanPage />} />
                <Route
                  path="/persetujuan/order/:id"
                  element={<ApprovalDetailPage />}
                />
                <Route path="/dashboard" element={<DashboardPage />} />
                <Route path="/dashboard/:id" element={<DashboardOrderPage />} />
              </Route>

              <Route
                element={
                  <ProtectedRoute allowedRoles={['PPIC', 'PIMPINAN']} />
                }
              >
                <Route path="/pengiriman" element={<ShipmentPage />} />
                <Route
                  path="/riwayat-pengiriman"
                  element={<ShipmentHistoryPage />}
                />
                <Route path="/rekap" element={<ProductionReportPage />} />
                <Route
                  path="/pengiriman/:id/surat-jalan"
                  element={<DeliveryNotePage />}
                />
              </Route>

              {/* Milik C — Produksi */}
              <Route
                element={
                  <ProtectedRoute allowedRoles={['PPIC', 'PIMPINAN']} />
                }
              >
                <Route path="/supplier" element={<SupplierPage />} />
              </Route>

              <Route element={<ProtectedRoute allowedRoles={['PPIC']} />}>
                <Route path="/bahan-baku" element={<BahanBakuPage />} />
              </Route>

              <Route
                element={
                  <ProtectedRoute
                    allowedRoles={['PPIC', 'PIMPINAN', 'SPV', 'QC']}
                  />
                }
              >
                <Route path="/spk" element={<SpkPage />} />
                <Route path="/progres" element={<ProgresPage />} />
              </Route>

              <Route
                element={
                  <ProtectedRoute allowedRoles={['QC', 'PPIC', 'PIMPINAN']} />
                }
              >
                <Route path="/qc" element={<QcPage />} />
              </Route>

              {/* Khusus SUPERADMIN — Pengelolaan Basis Data (SMBD) */}
              <Route element={<ProtectedRoute allowedRoles={['SUPERADMIN']} />}>
                <Route path="/smbd/data" element={<DataPage />} />
                <Route path="/smbd/sdm" element={<SdmPage />} />
                <Route path="/smbd/jurnal" element={<JurnalPage />} />
                <Route path="/smbd/master-order" element={<MasterOrderPage />} />
                <Route path="/smbd/keuangan" element={<KeuanganPage />} />
                <Route
                  path="/smbd/master-produksi"
                  element={<MasterProduksiPage />}
                />
                <Route path="/smbd/gudang" element={<GudangPage />} />
                <Route path="/smbd/aset" element={<AsetPage />} />
              </Route>
            </Route>
          </Route>

          {/* Fallback */}
          <Route path="*" element={<FallbackRedirect />} />
        </Routes>
      </AuthProvider>
    </BrowserRouter>
  );
}