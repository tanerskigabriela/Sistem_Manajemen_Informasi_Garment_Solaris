import { useEffect, useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Alert, Button, Input } from "../ui";
import { useAuth } from "../../contexts/AuthContext";
import { parseApiError, toFieldErrorMap } from "../../lib/http";
import { maxLength, required, validateForm } from "../../lib/validation";
import type { AccessType } from "../../types/api";

const ACCESS_STORAGE_KEY = "solaris.access";

function readStoredAccess(): AccessType {
  try {
    const saved = window.localStorage.getItem(ACCESS_STORAGE_KEY);
    return saved === "SMBD" ? "SMBD" : "RSI";
  } catch {
    return "RSI";
  }
}

export interface LoginModalProps {
  open: boolean;
  onClose?: () => void;
  redirectTo?: string;
}

export function LoginModal({ open, onClose, redirectTo }: LoginModalProps) {
  const { login } = useAuth();
  const navigate = useNavigate();

  const [access, setAccess] = useState<AccessType>(readStoredAccess);
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!open || !onClose) return;
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handleEsc);
    return () => window.removeEventListener("keydown", handleEsc);
  }, [open, onClose]);

  if (!open) return null;

  function handleSelectAccess(next: AccessType) {
    setAccess(next);
    setErrorMessage(null);
    try {
      window.localStorage.setItem(ACCESS_STORAGE_KEY, next);
    } catch {
      // Abaikan bila storage tidak tersedia
    }
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setErrorMessage(null);

    const errors = validateForm(
      { username, password },
      {
        username: [required(), maxLength(50)],
        password: [required()],
      },
    );
    setFieldErrors(errors);
    if (Object.keys(errors).length > 0) return;

    setSubmitting(true);
    try {
      const loggedInUser = await login(username.trim(), password, access);
      const defaultTarget =
        loggedInUser.role_code === "SUPERADMIN" ? "/smbd/data" : "/beranda";
      const target =
        redirectTo && redirectTo !== "/login" && redirectTo !== "/"
          ? redirectTo
          : defaultTarget;
      onClose?.();
      navigate(target, { replace: true });
    } catch (error) {
      const parsed = parseApiError(error);
      if (parsed.errors.length > 0) {
        setFieldErrors(toFieldErrorMap(parsed.errors));
      }
      setErrorMessage(parsed.message);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="login-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-black/55 p-4"
      onClick={() => onClose?.()}
    >
      <div
        className="my-auto w-full max-w-[400px] border border-line border-t-4 border-t-gold bg-surface p-5 shadow-xl sm:p-7"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Judul + tombol tutup */}
        <div className="mb-4 flex items-center justify-between">
          <h1 id="login-modal-title" className="text-[20px] font-bold text-ink">
            Masuk
          </h1>
          {onClose && (
            <button
              type="button"
              onClick={onClose}
              aria-label="Tutup jendela masuk"
              className="cursor-pointer px-1.5 py-0.5 text-base text-ink-muted hover:text-ink"
            >
              ✕
            </button>
          )}
        </div>

        {/* Dua tab jenis akses (K-14, Bagian 7 & 15.8) */}
        <div
          role="radiogroup"
          aria-label="Jenis akses"
          className="grid grid-cols-2 border border-line bg-surface"
        >
          <button
            type="button"
            role="radio"
            aria-checked={access === "RSI"}
            onClick={() => handleSelectAccess("RSI")}
            className={[
              "cursor-pointer py-2 text-[12.5px] font-semibold transition-colors",
              access === "RSI"
                ? "bg-gold text-charcoal"
                : "bg-surface text-ink-muted hover:bg-strip hover:text-ink",
            ].join(" ")}
          >
            Order &amp; Produksi
          </button>
          <button
            type="button"
            role="radio"
            aria-checked={access === "SMBD"}
            onClick={() => handleSelectAccess("SMBD")}
            className={[
              "cursor-pointer border-l border-line py-2 text-[12.5px] font-semibold transition-colors",
              access === "SMBD"
                ? "bg-gold text-charcoal"
                : "bg-surface text-ink-muted hover:bg-strip hover:text-ink",
            ].join(" ")}
          >
            Basis Data
          </button>
        </div>

        <p className="mt-2.5 text-[11.5px] leading-relaxed text-ink-muted">
          {access === "RSI"
            ? "Untuk Pimpinan, Marketing, PPIC, Supervisor, QC, dan Administrator"
            : "Khusus Super Admin, pengelolaan basis data"}
        </p>

        <form
          onSubmit={(e) => void handleSubmit(e)}
          noValidate
          className="mt-4 space-y-3.5"
        >
          <Input
            label="Username"
            name="username"
            type="text"
            autoComplete="username"
            maxLength={50}
            required
            placeholder="Contoh: marketing"
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            error={fieldErrors.username}
          />

          <Input
            label="Password"
            name="password"
            type="password"
            autoComplete="current-password"
            required
            placeholder="••••••••••"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            error={fieldErrors.password}
          />

          <div className="text-right">
            <Link
              to="/lupa-password"
              onClick={() => onClose?.()}
              className="text-[12px] font-medium text-brand underline underline-offset-4 hover:text-brand-hover"
            >
              Lupa password?
            </Link>
          </div>

          {errorMessage && <Alert variant="danger" message={errorMessage} />}

          <Button
            type="submit"
            size="md"
            loading={submitting}
            className="w-full"
          >
            Masuk
          </Button>

          <p className="pt-1 text-center text-[11.5px] text-ink-muted">
            Akun dibuat oleh Administrator Sistem
          </p>
        </form>
      </div>
    </div>
  );
}
