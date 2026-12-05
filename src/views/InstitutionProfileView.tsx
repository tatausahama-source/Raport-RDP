import { useEffect, useState, type ChangeEvent, type FormEvent } from 'react';
import { Check, Plus, RefreshCw, Save, Upload } from 'lucide-react';
import type { Institution, MasterDataBundle } from '../types';
import { apiRequest, fileToSafeImageDataUrl, resolveAssetUrl } from '../utils/api';

interface InstitutionProfileViewProps {
  mode: 'madrasah' | 'pesantren' | 'lembaga';
  institution: Institution | null;
  master: MasterDataBundle | null;
  onRefresh: () => void;
  notify: (type: 'success' | 'error' | 'info', text: string) => void;
}

export function InstitutionProfileView({
  mode,
  institution,
  master,
  onRefresh,
  notify,
}: InstitutionProfileViewProps) {
  const [form, setForm] = useState<Partial<Institution>>({});
  const [saving, setSaving] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [newYearName, setNewYearName] = useState('');

  useEffect(() => {
    if (institution) setForm(institution);
  }, [institution]);

  async function handleUploadImage(
    e: ChangeEvent<HTMLInputElement>,
    field: 'logo_url' | 'headmaster_sig_url' | 'pesantren_sig_url' | 'stamp_url'
  ) {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const dataUrl = await fileToSafeImageDataUrl(file);
      setForm((prev) => ({ ...prev, [field]: dataUrl }));
      notify('info', 'Gambar berhasil dimuat. Klik Simpan Data untuk merekam ke database.');
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Gagal membaca file gambar.');
    }
  }

  async function handleSave(e: FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      await apiRequest('/api/institution', {
        method: 'PUT',
        body: JSON.stringify(form),
      });
      notify('success', 'Profil madrasah dan pesantren berhasil disimpan ke database.');
      onRefresh();
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Gagal menyimpan profil.');
    } finally {
      setSaving(false);
    }
  }

  async function handleSync() {
    setSyncing(true);
    try {
      const res = await apiRequest<{ message: string }>('/api/institution/sync', { method: 'POST' });
      notify('success', res.message);
      onRefresh();
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Gagal sinkronisasi.');
    } finally {
      setSyncing(false);
    }
  }

  async function handleAddYear(e: FormEvent) {
    e.preventDefault();
    if (!newYearName.trim()) return;
    try {
      await apiRequest('/api/academic-years', {
        method: 'POST',
        body: JSON.stringify({ name: newYearName.trim(), is_active: true }),
      });
      setNewYearName('');
      notify('success', 'Tahun pelajaran baru ditambahkan dan diaktifkan.');
      onRefresh();
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Gagal menambah tahun pelajaran.');
    }
  }

  async function handleActivateYear(id: number) {
    try {
      await apiRequest(`/api/academic-years/${id}/activate`, { method: 'POST' });
      notify('success', 'Tahun pelajaran aktif diperbarui.');
      onRefresh();
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Gagal mengaktifkan tahun pelajaran.');
    }
  }

  async function handleActivateSemester(id: number) {
    try {
      await apiRequest(`/api/semesters/${id}/activate`, { method: 'POST' });
      notify('success', 'Semester aktif diperbarui.');
      onRefresh();
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Gagal mengaktifkan semester.');
    }
  }

  return (
    <div className="space-y-5">
      <form onSubmit={handleSave} className="rounded-lg border border-slate-200 bg-white p-6 space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-4">
          <div>
            <h2 className="text-base font-bold text-slate-900">
              {mode === 'pesantren'
                ? 'Profil Pondok Pesantren Qur\'an Assalaam'
                : mode === 'lembaga'
                  ? 'Pengaturan Identitas Lembaga & Tahun Pelajaran'
                  : 'Profil Madrasah Aliyah (MA-PPQ Assalaam)'}
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Seluruh perubahan profil langsung tersinkronisasi ke Kop Surat Rapor PDF, halaman identitas, dan lembar pengesahan.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={handleSync}
              disabled={syncing}
              className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${syncing ? 'animate-spin' : ''}`} />
              Sinkronisasi Profil
            </button>
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-1.5 rounded-md bg-[#2563EB] px-4 py-2 text-xs font-semibold text-white hover:bg-[#1D4ED8] cursor-pointer"
            >
              <Save className="h-3.5 w-3.5" />
              {saving ? 'Menyimpan...' : 'Simpan Data'}
            </button>
          </div>
        </div>

        {/* Logo, Tanda Tangan & Stempel */}
        <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {[
            { label: 'Logo Lembaga', field: 'logo_url' as const, hint: 'Logo resmi kop rapor & halaman login' },
            { label: 'Tanda Tangan Kepala Madrasah', field: 'headmaster_sig_url' as const, hint: 'PNG transparan / JPG' },
            { label: 'Tanda Tangan Ketua Pesantren', field: 'pesantren_sig_url' as const, hint: 'PNG transparan / JPG' },
            { label: 'Stempel Lembaga', field: 'stamp_url' as const, hint: 'Stempel resmi pengesahan rapor' },
          ].map((asset) => (
            <div key={asset.field} className="rounded-lg border border-slate-200 bg-slate-50 p-3.5 flex flex-col justify-between">
              <div>
                <p className="text-xs font-semibold text-slate-800">{asset.label}</p>
                <p className="text-[11px] text-slate-500">{asset.hint}</p>
              </div>
              <div className="my-3 h-24 rounded-md border border-dashed border-slate-300 bg-white flex items-center justify-center overflow-hidden p-2">
                {form[asset.field] ? (
                  <img
                    src={resolveAssetUrl(form[asset.field], '')}
                    alt={asset.label}
                    referrerPolicy="no-referrer"
                    className="max-h-full max-w-full object-contain"
                  />
                ) : (
                  <span className="text-[11px] text-slate-400">Belum diunggah</span>
                )}
              </div>
              <label className="inline-flex items-center justify-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 cursor-pointer">
                <Upload className="h-3.5 w-3.5" />
                Upload Gambar
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  onChange={(e) => handleUploadImage(e, asset.field)}
                  className="hidden"
                />
              </label>
            </div>
          ))}
        </div>

        {/* Form Fields */}
        <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-4">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Nama Madrasah / Lembaga</label>
            <input
              type="text"
              required
              value={form.name || ''}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Nama Pondok Pesantren</label>
            <input
              type="text"
              required
              value={form.pesantren_name || ''}
              onChange={(e) => setForm({ ...form, pesantren_name: e.target.value })}
              className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Identitas Yayasan</label>
            <input
              type="text"
              value={form.foundation_name || ''}
              onChange={(e) => setForm({ ...form, foundation_name: e.target.value })}
              className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">NSM (Madrasah)</label>
            <input
              type="text"
              value={form.nsm || ''}
              onChange={(e) => setForm({ ...form, nsm: e.target.value })}
              className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm font-mono"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">NSP (Pesantren)</label>
            <input
              type="text"
              value={form.nsp || ''}
              onChange={(e) => setForm({ ...form, nsp: e.target.value })}
              className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm font-mono"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">NPSN</label>
            <input
              type="text"
              value={form.npsn || ''}
              onChange={(e) => setForm({ ...form, npsn: e.target.value })}
              className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm font-mono"
            />
          </div>

          <div className="md:col-span-2">
            <label className="block text-xs font-semibold text-slate-700 mb-1">Alamat Lengkap</label>
            <input
              type="text"
              value={form.address || ''}
              onChange={(e) => setForm({ ...form, address: e.target.value })}
              className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Desa / Kelurahan</label>
            <input
              type="text"
              value={form.village || ''}
              onChange={(e) => setForm({ ...form, village: e.target.value })}
              className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Kecamatan</label>
            <input
              type="text"
              value={form.district || ''}
              onChange={(e) => setForm({ ...form, district: e.target.value })}
              className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Kabupaten / Kota</label>
            <input
              type="text"
              value={form.regency || ''}
              onChange={(e) => setForm({ ...form, regency: e.target.value })}
              className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Provinsi</label>
            <input
              type="text"
              value={form.province || ''}
              onChange={(e) => setForm({ ...form, province: e.target.value })}
              className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Nama Kepala Madrasah</label>
            <input
              type="text"
              value={form.headmaster_name || ''}
              onChange={(e) => setForm({ ...form, headmaster_name: e.target.value })}
              className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">NIP Kepala Madrasah</label>
            <input
              type="text"
              value={form.headmaster_nip || ''}
              onChange={(e) => setForm({ ...form, headmaster_nip: e.target.value })}
              className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm font-mono"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Nama Ketua Bidang Pesantren</label>
            <input
              type="text"
              value={form.pesantren_head_name || ''}
              onChange={(e) => setForm({ ...form, pesantren_head_name: e.target.value })}
              className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Tagline Lembaga</label>
            <input
              type="text"
              value={form.tagline || ''}
              onChange={(e) => setForm({ ...form, tagline: e.target.value })}
              className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm font-semibold text-[#0B5D3B]"
            />
          </div>
          <div className="md:col-span-2">
            <label className="block text-xs font-semibold text-slate-700 mb-1">Slogan Lembaga</label>
            <input
              type="text"
              value={form.slogan || ''}
              onChange={(e) => setForm({ ...form, slogan: e.target.value })}
              className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
        </div>

        <div className="grid md:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Visi Lembaga</label>
            <textarea
              rows={3}
              value={form.vision || ''}
              onChange={(e) => setForm({ ...form, vision: e.target.value })}
              className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Misi Lembaga</label>
            <textarea
              rows={3}
              value={form.mission || ''}
              onChange={(e) => setForm({ ...form, mission: e.target.value })}
              className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
        </div>
      </form>

      {/* Pengaturan Tahun Pelajaran & Semester */}
      {master && (
        <div className="grid md:grid-cols-2 gap-5">
          <div className="rounded-lg border border-slate-200 bg-white p-5 space-y-4">
            <h3 className="text-sm font-bold text-slate-900">Pengaturan Tahun Pelajaran</h3>
            <form onSubmit={handleAddYear} className="flex gap-2">
              <input
                type="text"
                placeholder="Contoh: 2027/2028"
                value={newYearName}
                onChange={(e) => setNewYearName(e.target.value)}
                className="flex-1 rounded-md border border-slate-300 px-3 py-2 text-sm"
              />
              <button
                type="submit"
                className="inline-flex items-center gap-1 rounded-md bg-[#0B5D3B] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#074229] cursor-pointer"
              >
                <Plus className="h-3.5 w-3.5" />
                Tambah
              </button>
            </form>
            <div className="divide-y divide-slate-200 border border-slate-200 rounded-md">
              {master.academicYears.map((y) => (
                <div key={y.id} className="flex items-center justify-between px-3.5 py-2.5 text-sm">
                  <span className="font-mono font-medium text-slate-800">{y.name}</span>
                  {y.is_active === 1 ? (
                    <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#0B5D3B]">
                      <Check className="h-3.5 w-3.5" />
                      Aktif Default
                    </span>
                  ) : (
                    <button
                      type="button"
                      onClick={() => handleActivateYear(y.id)}
                      className="rounded border border-slate-300 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                    >
                      Aktifkan
                    </button>
                  )}
                </div>
              ))}
            </div>
          </div>

          <div className="rounded-lg border border-slate-200 bg-white p-5 space-y-4">
            <h3 className="text-sm font-bold text-slate-900">Pengaturan Semester</h3>
            <p className="text-xs text-slate-500">Pilih semester aktif default untuk penilaian dan penerbitan rapor.</p>
            <div className="divide-y divide-slate-200 border border-slate-200 rounded-md">
              {master.semesters.map((s) => (
                <div key={s.id} className="flex items-center justify-between px-3.5 py-3 text-sm">
                  <div>
                    <p className="font-semibold text-slate-800">Semester {s.name}</p>
                    <p className="text-xs text-slate-500">Semester ke-{s.number}</p>
                  </div>
                  {s.is_active === 1 ? (
                    <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#0B5D3B]">
                      <Check className="h-3.5 w-3.5" />
                      Aktif Default
                    </span>
                  ) : (
                    <button
                      type="button"
                      onClick={() => handleActivateSemester(s.id)}
                      className="rounded border border-slate-300 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                    >
                      Aktifkan
                    </button>
                  )}
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
