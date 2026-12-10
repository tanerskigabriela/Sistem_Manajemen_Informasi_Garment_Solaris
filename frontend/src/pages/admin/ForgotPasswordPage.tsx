import { useState, type FormEvent } from 'react';
import { Link, Navigate } from 'react-router-dom';
import logoSolaris from '../../assets/logo-solaris.png';
import { Alert, Button, Input, Textarea } from '../../components/ui';
import { useAuth } from '../../contexts/AuthContext';
import { requestPasswordReset } from '../../lib/api/admin';
import { parseApiError, toFieldErrorMap } from '../../lib/http';
import { maxLength, required, validateForm } from '../../lib/validation';

export default function ForgotPasswordPage() {
  const { user, loading: authLoading } = useAuth();

  const [username, setUsername] = useState('');
  const [note, setNote] = useState('');
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [apiError, setApiError] = useState<string | null>(null);
  const [resultMessage, setResultMessage] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  if (!authLoading && user) {
    return (
      <Navigate
        to={user.role_code === 'SUPERADMIN' ? '/smbd/data' : '/beranda'}
        replace
      />
    );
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
    <div className="flex min-h-screen flex-col bg-charcoal text-white">
      {/* Header Publik Putih */}
      <header className="flex h-16 items-center justify-between border-b border-line bg-surface px-6 text-ink sm:px-12">
        <Link to="/" className="flex items-center gap-2.5">
          <img
            src={logoSolaris}
            alt="Logo Solaris"
            className="h-8 w-8 object-contain"
          />
          <div className="leading-none">
            <p className="text-[13.5px] font-bold tracking-[0.08em] text-ink">
              SOLARIS
            </p>
            <p className="mt-0.5 text-[9.5px] tracking-[0.14em] text-ink-muted">
              ETERNAL APPARELS
            </p>
          </div>
        </Link>

        <nav className="flex items-center gap-6 text-[13px]">
          <Link to="/" className="text-ink-muted hover:text-ink">
            Beranda
          </Link>
          <Link to="/tentang" className="text-ink-muted hover:text-ink">
            Tentang
          </Link>
          <Link
            to="/login"
            className="rounded-[3px] bg-brand px-4 py-1.5 text-[13px] font-semibold text-white hover:bg-brand-hover"
          >
            Masuk
          </Link>
        </nav>
      </header>

      {/* Kotak Putih di atas Latar Arang */}
      <main className="flex flex-1 items-center justify-center px-4 py-12">
        <section className="w-full max-w-[400px] border border-line border-t-4 border-t-gold bg-surface p-7 text-ink shadow-xl">
          <h1 className="text-[20px] font-bold text-ink">Lupa password</h1>
          <p className="mt-1.5 text-[12.5px] leading-relaxed text-ink-muted">
            Permintaan dikirim ke Administrator. Password sementara akan
            diberikan langsung.
          </p>

          <form
            onSubmit={(e) => void handleSubmit(e)}
            noValidate
            className="mt-5 space-y-4"
          >
            {apiError && <Alert variant="danger" message={apiError} />}
            {resultMessage && <Alert variant="success" message={resultMessage} />}

            <Input
              label="Username"
              name="username"
              type="text"
              autoComplete="username"
              maxLength={50}
              required
              placeholder="Contoh: rina.ppic"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              error={fieldErrors.username}
            />

            <Textarea
              label="Keterangan"
              name="note"
              rows={3}
              maxLength={200}
              placeholder="Lupa password setelah cuti"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              error={fieldErrors.note}
            />

            <Button
              type="submit"
              size="md"
              loading={submitting}
              className="w-full"
            >
              Kirim Permintaan
            </Button>

            <div className="pt-1 text-center">
              <Link
                to="/login"
                className="text-[12.5px] font-medium text-brand underline underline-offset-4 hover:text-brand-hover"
              >
                ← Kembali ke halaman masuk
              </Link>
            </div>
          </form>
        </section>
      </main>

      {/* Footer Publik Arang */}
      <footer className="border-t border-white/10 bg-charcoal px-6 py-8 text-[12px] text-sidebar-muted sm:px-12">
        <div className="mx-auto grid max-w-5xl grid-cols-1 gap-6 sm:grid-cols-3">
          <div>
            <div className="flex items-center gap-2">
              <img
                src={logoSolaris}
                alt="Logo Solaris"
                className="h-6 w-6 object-contain"
              />
              <span className="text-xs font-bold tracking-[0.08em] text-white">
                SOLARIS
              </span>
            </div>
            <p className="mt-2">Produsen garmen di Surakarta sejak 2011.</p>
          </div>
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-wider text-gold">
              Alamat
            </p>
            <p className="mt-1.5 leading-relaxed">
              Jl. Mr. Sartono No.66, Mojosongo, Kec. Jebres, Kota Surakarta,
              Jawa Tengah 57128
            </p>
          </div>
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-wider text-gold">
              Kontak
            </p>
            <p className="mt-1.5">+62 271 854495</p>
            <p className="mt-0.5 underline">sea.garment1@gmail.com</p>
          </div>
        </div>
        <div className="mx-auto mt-6 max-w-5xl border-t border-white/10 pt-4 text-[11px]">
          © 2026 PT Solaris Eternal Apparels
        </div>
      </footer>
    </div>
  );
}