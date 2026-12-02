import { useState, type FormEvent } from 'react';
import { Alert, Button, Input } from '../../components/ui';
import { useAuth } from '../../contexts/AuthContext';
import { changePassword } from '../../lib/api/admin';
import { parseApiError, toFieldErrorMap } from '../../lib/http';
import {
  maxLength,
  passwordMinLength,
  required,
  validateForm,
} from '../../lib/validation';

/**
 * SCR-20: Ganti Password (untuk seluruh peran yang login).
 */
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
    <div className="space-y-5">
      <div>
        <h1 className="font-display text-[28px] font-semibold leading-tight text-ink sm:text-[32px]">
          Ganti Password
        </h1>
        <p className="mt-1 text-[13px] font-medium text-ink-muted">
          SCR-20 · Perbarui password akun Anda secara berkala untuk menjaga
          keamanan akses
        </p>
      </div>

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

      <section className="max-w-lg rounded-2xl border border-line bg-surface p-5 sm:p-6">
        <h2 className="font-display text-[20px] font-semibold text-ink">
          Formulir Perubahan Password
        </h2>
        <p className="mt-1 text-xs text-ink-muted">
          Akun aktif:{' '}
          <span className="font-semibold text-ink">{user?.full_name}</span> (
          <span className="font-mono">{user?.username}</span>)
        </p>

        <form
          onSubmit={(e) => void handleSubmit(e)}
          noValidate
          className="mt-5 space-y-4"
        >
          {apiError && <Alert variant="danger" message={apiError} />}

          <Input
            label="Password Lama"
            type="password"
            required
            autoComplete="current-password"
            placeholder="Masukkan password saat ini"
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
            hint="Minimal 8 karakter dan berbeda dari password lama."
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

          <div className="flex justify-end pt-2">
            <Button type="submit" loading={submitting}>
              Simpan Password Baru
            </Button>
          </div>
        </form>
      </section>
    </div>
  );
}