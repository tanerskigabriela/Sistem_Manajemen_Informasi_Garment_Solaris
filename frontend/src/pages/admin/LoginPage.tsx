import { Navigate, useLocation } from 'react-router-dom';
import { LoginModal } from '../../components/auth/LoginModal';
import { useAuth } from '../../contexts/AuthContext';

export default function LoginPage() {
  const { user, loading } = useAuth();
  const location = useLocation();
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
    <div className="min-h-screen bg-charcoal">
      <LoginModal open redirectTo={fromPath} />
    </div>
  );
}