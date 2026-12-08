import { useState, type FormEvent } from 'react';
import {
  Alert,
  Button,
  Card,
  Input,
  PageHeader,
} from '../../components/ui';
import { useAuth } from '../../contexts/AuthContext';
import { changePassword } from '../../lib/api/admin';
import { parseApiError, toFieldErrorMap } from '../../lib/http';
import {
  maxLength,
  passwordMinLength,
  required,
  validateForm,
} from '../../lib/validation';

export default function ChangePasswordPage() {
  const { user, refreshMe } = useAuth();

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [apiError, setApiError] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setApiError(null);
    setSuccessMessage(null);

    const errors = validateForm(
      {
        current_password: currentPassword,
        new_password: newPassword,
        confirm_password: confirmPassword,
      },
      {
        current_password: [required()],
        new_password: [required(), passwordMinLength(), maxLength(72)],
        confirm_password: [required()],
      },
    );

    if (
      !errors.new_password &&
      currentPassword &&
      newPassword === currentPassword
    ) {
      errors.new_password =
        'Password baru tidak boleh sama dengan password lama.';
    }

    if (
      !errors.confirm_password &&
      confirmPassword &&
      newPassword !== confirmPassword
    ) {
      errors.confirm_password = 'Konfirmasi password baru tidak sama.';
    }

    setFieldErrors(errors);
    if (Object.keys(errors).length > 0) return;

    setSubmitting(true);
    try {
      await changePassword({
        current_password: currentPassword,
        new_password: newPassword,
        confirm_password: confirmPassword,
      });

      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setFieldErrors({});
      setSuccessMessage('Password Anda berhasil diperbarui.');
      await refreshMe();
    } catch (error) {
      const parsed = parseApiError(error);
      if (parsed.errors.length > 0) {
        setFieldErrors(toFieldErrorMap(parsed.errors));
      }
      setApiError(parsed.message);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="space-y-4">
      <PageHeader
        title="Ganti Password"
        subtitle="Dibuka dari menu profil di kanan atas"
      />

      {user?.must_change_password && (
        <Alert
          variant="warning"
          message="Password Anda baru saja direset oleh Administrator. Silakan segera buat password baru untuk akun Anda."
        />
      )}

      {successMessage && (
        <Alert
          variant="success"
          message={successMessage}
          onClose={() => setSuccessMessage(null)}
        />
      )}

      <Card
        title="Ganti password"
        className="max-w-md"
        bodyClassName="p-5"
      >
        <form
          onSubmit={(e) => void handleSubmit(e)}
          noValidate
          className="space-y-4"
        >
          {apiError && <Alert variant="danger" message={apiError} />}

          <Input
            label="Password Lama"
            type="password"
            required
            autoComplete="current-password"
            placeholder="••••••••"
            value={currentPassword}
            onChange={(e) => setCurrentPassword(e.target.value)}
            error={fieldErrors.current_password}
          />

          <Input
            label="Password Baru"
            type="password"
            required
            maxLength={72}
            autoComplete="new-password"
            placeholder="Minimal 8 karakter"
            hint="Minimal 8 karakter, berisi huruf dan angka"
            value={newPassword}
            onChange={(e) => setNewPassword(e.target.value)}
            error={fieldErrors.new_password}
          />

          <Input
            label="Konfirmasi Password Baru"
            type="password"
            required
            maxLength={72}
            autoComplete="new-password"
            placeholder="Ulangi password baru"
            value={confirmPassword}
            onChange={(e) => setConfirmPassword(e.target.value)}
            error={fieldErrors.confirm_password}
          />

          <div className="border-t border-line pt-4 text-right">
            <Button type="submit" loading={submitting}>
              Simpan Password
            </Button>
          </div>
        </form>
      </Card>
    </div>
  );
}