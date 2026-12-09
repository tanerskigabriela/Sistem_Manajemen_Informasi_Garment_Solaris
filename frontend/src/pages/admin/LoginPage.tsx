import { Navigate, useLocation, useNavigate } from 'react-router-dom';
import { LoginModal } from '../../components/auth/LoginModal';
import { useAuth } from '../../contexts/AuthContext';
import PublicHomePage from '../publik/PublicHomePage';

export default function LoginPage() {
  const { user, loading } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const fromPath = (location.state as { from?: { pathname?: string } } | null)
    ?.from?.pathname;

  if (!loading && user) {
    return (
      <Navigate
        to={user.role_code === 'SUPERADMIN' ? '/smbd/data' : '/beranda'}
        replace
      />
    );
  }

  return (
    <>
      <PublicHomePage />
      <LoginModal
        open
        redirectTo={fromPath}
        onClose={() => navigate('/', { replace: true })}
      />
    </>
  );
}