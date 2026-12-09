import { Navigate, useLocation } from 'react-router-dom';
import { useAuth } from '../../contexts/AuthContext';
import PublicHomePage from '../publik/PublicHomePage';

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

  return <PublicHomePage initialLoginOpen loginRedirectTo={fromPath} />;
}