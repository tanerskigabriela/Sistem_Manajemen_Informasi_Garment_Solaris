import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { Alert, Button, Input, Select } from '../../components/ui';
import { parseApiError, toFieldErrorMap } from '../../lib/http';
import { orderApi, type Buyer, type BuyerInput } from '../../lib/api/order';
import { buyerCodeFormat, emailFormat, maxLength, phoneFormat, required, validateForm } from '../../lib/validation';
import { BackLink, Card, PageHeader, useLoad } from './shared';

// SCR-04 Data Buyer (FSD 2.3), halaman 2: form Tambah Buyer (/buyer/baru) atau Ubah Buyer (/buyer/{id}/ubah).
// Hanya MARKETING. Setelah tersimpan kembali ke daftar buyer dengan pesan berhasil.

const emptyForm: BuyerInput = {
  buyer_code: '',
  buyer_name: '',
  buyer_type: 'LOKAL',
  country_code: 'ID',
  contact_name: '',
  phone: '',
  email: '',
  address: '',
  city: '',
  tax_id_no: '',
  default_currency: 'IDR',
  payment_term_days: 30,
};

export default function BuyerFormPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const countries = useLoad(() => orderApi.countries(), []);
  const existing = useLoad(() => (id ? orderApi.buyer(id) : Promise.resolve(null)), [id]);
  const editing: Buyer | null = existing.data;

  const [form, setForm] = useState<BuyerInput>(emptyForm);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  // Mode ubah: isi form dengan data buyer yang dipilih
  useEffect(() => {
    if (!editing) return;
    // Hanya kolom form yang disalin (tanpa id, code_locked, created_at, updated_at)
    const next = { ...emptyForm };
    (Object.keys(emptyForm) as (keyof BuyerInput)[]).forEach((k) => {
      (next as Record<string, unknown>)[k] = editing[k as keyof Buyer] ?? emptyForm[k];
    });
    setForm(next);
  }, [editing]);

  function set<K extends keyof BuyerInput>(key: K, value: BuyerInput[K]) {
    setForm((f) => ({ ...f, [key]: value }));
  }

  async function save() {
    const e = validateForm(form as unknown as Record<string, unknown>, {
      buyer_code: editing ? [] : [required(), buyerCodeFormat()],
      buyer_name: [required(), maxLength(100)],
      contact_name: [required(), maxLength(100)],
      phone: [required(), phoneFormat()],
      email: [emailFormat()],
      address: [required(), maxLength(200)],
      city: [required(), maxLength(50)],
      country_code: [required()],
    });
    setErrors(e);
    if (Object.keys(e).length > 0) {
      setFormError('Periksa kembali isian yang ditandai merah.');
      return;
    }

    setSaving(true);
    setFormError(null);
    try {
      const body = { ...form, payment_term_days: Number(form.payment_term_days) };
      let flash: string;
      if (editing) {
        const { buyer_code: _code, ...changes } = body;
        await orderApi.updateBuyer(editing.id, changes);
        flash = `Buyer ${editing.buyer_code} berhasil diubah.`;
      } else {
        await orderApi.createBuyer(body);
        flash = `Buyer ${form.buyer_code} berhasil disimpan.`;
      }
      navigate('/buyer', { state: { flash } });
    } catch (err) {
      const api = parseApiError(err);
      setFormError(api.message);
      setErrors(toFieldErrorMap(api.errors));
    } finally {
      setSaving(false);
    }
  }

  const title = id ? `Ubah Buyer${editing ? ` ${editing.buyer_code}` : ''}` : 'Tambah Buyer';

  return (
    <div>
      <BackLink to="/buyer" label="Daftar Buyer" />
      <PageHeader code="SCR-04" title={title} subtitle="Kolom bertanda * wajib diisi" />

      {id && existing.loading ? (
        <p className="text-sm text-ink-muted">Memuat data buyer...</p>
      ) : id && (existing.error || !editing) ? (
        <Alert variant="danger" title="Gagal memuat data" message={existing.error ?? 'Data tidak ditemukan.'} onRetry={existing.reload} />
      ) : (
        <Card className="max-w-3xl">
          {formError && <Alert className="mb-4" variant="danger" message={formError} />}
          {countries.error && (
            <Alert className="mb-4" variant="danger" title="Daftar negara gagal dimuat" message={countries.error} onRetry={countries.reload} />
          )}
          <div className="space-y-3">
            <div className="grid gap-3 sm:grid-cols-[2fr_1fr]">
              <Input label="Nama buyer" required value={form.buyer_name} onChange={(e) => set('buyer_name', e.target.value)} error={errors.buyer_name} />
              <Input
                label="Kode buyer"
                required
                maxLength={3}
                disabled={Boolean(editing)}
                hint={editing ? 'Kode buyer tidak dapat diubah.' : '3 huruf kapital, unik'}
                value={form.buyer_code}
                onChange={(e) => set('buyer_code', e.target.value.toUpperCase())}
                error={errors.buyer_code}
              />
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <Input label="Kontak (nama)" required value={form.contact_name} onChange={(e) => set('contact_name', e.target.value)} error={errors.contact_name} />
              <Input
                label="Kontak (telepon)"
                required
                maxLength={20}
                hint="Contoh: 0812-3456-7890 atau +81 3 1234 5678"
                value={form.phone}
                onChange={(e) => set('phone', e.target.value)}
                error={errors.phone}
              />
            </div>

            <p className="pt-2 text-xs font-semibold uppercase tracking-wide text-ink-muted">Data lengkap buyer</p>
            <div className="grid gap-3 sm:grid-cols-2">
              <Select
                label="Jenis buyer"
                required
                value={form.buyer_type}
                onChange={(e) => set('buyer_type', e.target.value as Buyer['buyer_type'])}
                options={[
                  { value: 'LOKAL', label: 'Lokal' },
                  { value: 'ASING', label: 'Asing' },
                ]}
              />
              <Select
                label="Negara"
                required
                value={form.country_code}
                onChange={(e) => set('country_code', e.target.value)}
                options={(countries.data ?? []).map((c) => ({ value: c.country_code, label: c.country_name }))}
                error={errors.country_code}
              />
              <Input label="Kota" required value={form.city} onChange={(e) => set('city', e.target.value)} error={errors.city} />
              <Input label="Email" type="text" inputMode="email" value={form.email ?? ''} onChange={(e) => set('email', e.target.value)} error={errors.email} />
            </div>
            <Input label="Alamat" required value={form.address} onChange={(e) => set('address', e.target.value)} error={errors.address} />
            <div className="grid gap-3 sm:grid-cols-3">
              <Input label="NPWP" value={form.tax_id_no ?? ''} onChange={(e) => set('tax_id_no', e.target.value)} />
              <Input label="Mata uang" value={form.default_currency} onChange={(e) => set('default_currency', e.target.value.toUpperCase())} error={errors.default_currency} />
              <Input
                label="Termin (hari)"
                type="number"
                value={String(form.payment_term_days)}
                onChange={(e) => set('payment_term_days', Number(e.target.value))}
                error={errors.payment_term_days}
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <Button variant="secondary" onClick={() => navigate('/buyer')}>
                Batal
              </Button>
              <Button loading={saving} onClick={save} className="px-8">
                Simpan
              </Button>
            </div>
          </div>
        </Card>
      )}
    </div>
  );
}
