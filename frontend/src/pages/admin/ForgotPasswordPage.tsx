import { useState, type FormEvent } from 'react';
import { Link, Navigate } from 'react-router-dom';
import { Alert, Button, Input, Textarea } from '../../components/ui';
import { useAuth } from '../../contexts/AuthContext';
import { requestPasswordReset } from '../../lib/api/admin';
import { parseApiError, toFieldErrorMap } from '../../lib/http';
import { maxLength, required, validateForm } from '../../lib/validation';

function SolarisEmblem({ size = 34 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
      className="shrink-0"
    >
      <defs>
        <linearGradient
          id="solarisForgotSun"
          x1="8"
          y1="8"
          x2="56"
          y2="56"
          gradientUnits="userSpaceOnUse"
        >
          <stop offset="0%" stopColor="#F5A623" />
          <stop offset="55%" stopColor="#E66A14" />
          <stop offset="100%" stopColor="#C4410C" />
        </linearGradient>
      </defs>
      {Array.from({ length: 12 }).map((_, i) => (
        <path
          key={i}
          d="M32 3 C34.5 10, 31 14, 32 19 C29.5 14, 28 10, 32 3 Z"
          fill="url(#solarisForgotSun)"
          transform={`rotate(${i * 30} 32 32)`}
        />
      ))}
      <circle
        cx="32"
        cy="32"
        r="13"
        stroke="url(#solarisForgotSun)"
        strokeWidth="2.4"
        fill="#FFFCF7"
      />
      <circle
        cx="32"
        cy="32"
        r="9.5"
        stroke="#E59A18"
        strokeWidth="1.2"
        fill="#FBF4E5"
      />
    </svg>
  );
}

/**
 * SCR-19: Ajukan Reset Password (FSD-2.18, Mockup Figma FSD-16.png).
 */
export default function ForgotPasswordPage() {
  const { user, loading: authLoading } = useAuth();

  const [username, setUsername] = useState('');
  const [note, setNote] = useState('');
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [apiError, setApiError] = useState<string | null>(null);
  const [resultMessage, setResultMessage] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  if (!authLoading && user) {
    return <Navigate to="/beranda" replace />;
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setApiError(null);
    setResultMessage(null);

    const errors = validateForm(
      { username, note },
      {
        username: [required(), maxLength(50)],
        note: [maxLength(200)],
      },
    );
    setFieldErrors(errors);
    if (Object.keys(errors).length > 0) return;

    setSubmitting(true);
    try {
      const msg = await requestPasswordReset({
        username: username.trim(),
        note: note.trim() || undefined,
      });
      setResultMessage(msg);
      setUsername('');
      setNote('');
      setFieldErrors({});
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
    <div className="relative flex min-h-screen flex-col overflow-hidden bg-canvas text-ink">
      <header className="relative z-10 flex h-16 items-center border-b border-line bg-amber-tint px-5 sm:px-8">
        <div className="flex items-center gap-2.5">
          <SolarisEmblem size={34} />
          <div className="leading-tight">
            <p className="text-sm font-bold tracking-wide text-ink sm:text-[15px]">
              SOLARIS ETERNAL APPARELS
            </p>
            <p className="text-[11px] font-medium text-ink-muted">
              Sistem Informasi Pengendalian Order &amp; Produksi
            </p>
          </div>
        </div>
      </header>

      <div
        aria-hidden="true"
        className="solaris-orb absolute top-36 left-[12%] hidden h-28 w-28 opacity-80 md:block"
      />
      <div
        aria-hidden="true"
        className="solaris-orb absolute top-24 right-[4%] hidden h-44 w-44 opacity-85 md:block"
      />
      <div
        aria-hidden="true"
        className="solaris-orb absolute -bottom-16 -left-10 hidden h-64 w-64 opacity-85 sm:block"
      />
      <div
        aria-hidden="true"
        className="solaris-orb absolute -right-12 -bottom-20 hidden h-72 w-72 opacity-85 sm:block"
      />
      <div
        aria-hidden="true"
        className="solaris-orb absolute bottom-6 left-1/2 hidden h-16 w-16 -translate-x-1/2 opacity-80 md:block"
      />

      <main className="relative z-10 flex flex-1 flex-col items-center justify-center px-4 py-10">
        <div className="mb-4">
          <SolarisEmblem size={56} />
        </div>

        <section className="w-full max-w-[440px] rounded-2xl border border-line bg-surface p-7 shadow-xs sm:p-8">
          <div className="mb-6 text-center">
            <h1 className="font-display text-[30px] font-semibold leading-tight text-ink">
              Lupa Password
            </h1>
            <p className="mt-1.5 text-[13px] font-medium text-ink-muted">
              Permintaan diteruskan ke Administrator Sistem
            </p>
          </div>

          <form
            onSubmit={(e) => void handleSubmit(e)}
            noValidate
            className="space-y-4"
          >
            {apiError && <Alert variant="danger" message={apiError} />}

            <Input
              label="Username"
              name="username"
              type="text"
              autoComplete="username"
              maxLength={50}
              required
              placeholder="Contoh: sari.ppic"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              error={fieldErrors.username}
            />

            <Textarea
              label="Keterangan"
              name="note"
              rows={3}
              maxLength={200}
              placeholder="Contoh: Lupa password setelah cuti."
              hint="Opsional, maksimal 200 karakter."
              value={note}
              onChange={(e) => setNote(e.target.value)}
              error={fieldErrors.note}
            />

            <div className="pt-1">
              <Button
                type="submit"
                size="lg"
                loading={submitting}
                className="w-full"
              >
                Kirim Permintaan
              </Button>
            </div>

            {resultMessage && <Alert variant="info" message={resultMessage} />}

            <p className="pt-2 text-center text-xs">
              <Link
                to="/login"
                className="font-bold text-ink underline decoration-brand underline-offset-2 hover:text-brand"
              >
                Kembali ke halaman login
              </Link>
            </p>
          </form>
        </section>
      </main>
    </div>
  );
}