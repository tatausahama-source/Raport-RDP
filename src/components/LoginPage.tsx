import { useEffect, useState, type FormEvent } from 'react';
import {
  BarChart3,
  BookOpenCheck,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  ShieldCheck,
  Users,
  X,
} from 'lucide-react';
import type { AcademicYear, Institution, Semester, UserProfile } from '../types';
import { apiRequest, resolveAssetUrl, setAuthToken } from '../utils/api';

interface LoginPageProps {
  onLoginSuccess: (payload: {
    token: string;
    user: UserProfile;
    academicYearId: number;
    semesterId: number;
  }) => void;
  notify: (type: 'success' | 'error' | 'info', text: string) => void;
}

export function LoginPage({ onLoginSuccess, notify }: LoginPageProps) {
  const [institution, setInstitution] = useState<Partial<Institution>>({
    name: "Madrasah Aliyah Pondok Pesantren Qur'an Assalaam",
    tagline: 'NYANTRI - NYAKOLA - NYANTIKA',
    slogan: 'Mencetak Generasi Qurani Berprestasi.',
    logo_url: './src/assets/images/logo_assalaam_1796444498704.jpg',
  });
  const [years, setYears] = useState<AcademicYear[]>([]);
  const [semesters, setSemesters] = useState<Semester[]>([]);
  const [selectedYearId, setSelectedYearId] = useState<number>(0);
  const [selectedSemesterId, setSelectedSemesterId] = useState<number>(0);

  const [needsBootstrap, setNeedsBootstrap] = useState(false);
  const [backendUnavailable, setBackendUnavailable] = useState(false);
  const [bootstrapAdminPw, setBootstrapAdminPw] = useState('');
  const [bootstrapDemoPw, setBootstrapDemoPw] = useState('');
  const [bootstrapLoading, setBootstrapLoading] = useState(false);

  const [username, setUsername] = useState('admin');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  const [showForgotModal, setShowForgotModal] = useState(false);
  const [forgotUsername, setForgotUsername] = useState('admin');
  const [forgotEmail, setForgotEmail] = useState('tatausahama@ma-assalaam.sch.id');
  const [forgotKey, setForgotKey] = useState('');
  const [forgotNewPw, setForgotNewPw] = useState('');
  const [forgotLoading, setForgotLoading] = useState(false);

  useEffect(() => {
    Promise.all([
      apiRequest<{ institution: Partial<Institution>; academicYears: AcademicYear[]; semesters: Semester[] }>(
        '/api/public/login-options'
      ),
      apiRequest<{ needsBootstrap: boolean; hasEnvPasscode: boolean }>('/api/auth/bootstrap-status'),
    ])
      .then(([opts, boot]) => {
        if (opts.institution) setInstitution(opts.institution);
        setYears(opts.academicYears || []);
        setSemesters(opts.semesters || []);
        const activeY = opts.academicYears?.find((y) => y.is_active === 1) || opts.academicYears?.[0];
        const activeS = opts.semesters?.find((s) => s.is_active === 1) || opts.semesters?.[0];
        if (activeY) setSelectedYearId(activeY.id);
        if (activeS) setSelectedSemesterId(activeS.id);
        setNeedsBootstrap(boot.needsBootstrap);
        setBackendUnavailable(false);
      })
      .catch(() => {
        setBackendUnavailable(true);
      });
  }, []);

  async function handleBootstrap(e: FormEvent) {
    e.preventDefault();
    if (bootstrapAdminPw.length < 6) {
      setErrorMsg('Password Super Admin minimal 6 karakter.');
      return;
    }
    setBootstrapLoading(true);
    setErrorMsg('');
    try {
      await apiRequest('/api/auth/bootstrap', {
        method: 'POST',
        body: JSON.stringify({
          adminPassword: bootstrapAdminPw,
          demoAccountsPassword: bootstrapDemoPw || bootstrapAdminPw,
        }),
      });
      setNeedsBootstrap(false);
      setUsername('admin');
      setPassword(bootstrapAdminPw);
      notify('success', 'Akun Super Admin dan akun operasional berhasil diaktifkan. Silakan klik Login.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal mengaktifkan akun administrator.');
    } finally {
      setBootstrapLoading(false);
    }
  }

  async function handleLogin(e: FormEvent) {
    e.preventDefault();
    setErrorMsg('');
    setLoading(true);
    try {
      const res = await apiRequest<{
        token: string;
        user: UserProfile;
        activeAcademicYearId: number;
        activeSemesterId: number;
      }>('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({
          username,
          password,
          academicYearId: selectedYearId,
          semesterId: selectedSemesterId,
        }),
      });
      setAuthToken(res.token);
      notify('success', `Selamat datang, ${res.user.full_name}`);
      onLoginSuccess({
        token: res.token,
        user: res.user,
        academicYearId: selectedYearId || res.activeAcademicYearId,
        semesterId: selectedSemesterId || res.activeSemesterId,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Login gagal.';
      setErrorMsg(msg);
      notify('error', msg);
    } finally {
      setLoading(false);
    }
  }

  async function handleForgotPassword(e: FormEvent) {
    e.preventDefault();
    setForgotLoading(true);
    try {
      const res = await apiRequest<{ ok: boolean; message: string }>('/api/auth/forgot-password', {
        method: 'POST',
        body: JSON.stringify({
          username: forgotUsername,
          email: forgotEmail,
          recoveryKey: forgotKey,
          newPassword: forgotNewPw,
        }),
      });
      notify('success', res.message);
      setShowForgotModal(false);
      setForgotKey('');
      setForgotNewPw('');
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Gagal mereset password.');
    } finally {
      setForgotLoading(false);
    }
  }

  const primaryFeatures = [
    {
      icon: BookOpenCheck,
      title: 'Rapor Digital',
      desc: 'Penilaian akademik madrasah, kepesantrenan, tahfidz, dan cetak PDF A4 resmi.',
    },
    {
      icon: Users,
      title: 'Data Peserta Didik',
      desc: 'Pengelolaan data santri terpusat lengkap dengan kelas sekolah dan pesantren.',
    },
    {
      icon: BarChart3,
      title: 'Analisis Perkembangan',
      desc: 'Grafik capaian hafalan tahfidz, rata-rata nilai, dan progres ketuntasan.',
    },
    {
      icon: ShieldCheck,
      title: 'Aman dan Terpercaya',
      desc: 'Kontrol hak akses berbasis peran, penguncian nilai final, dan audit log.',
    },
  ];

  return (
    <div className="min-h-screen bg-[#F1F4F7] flex items-stretch">
      <div className="grid w-full lg:grid-cols-12 min-h-screen">
        {/* KOLOM KIRI: Identitas RDM Pesantren */}
        <section className="lg:col-span-7 bg-gradient-to-br from-[#0B5D3B] via-[#094D31] to-[#063622] text-white p-6 sm:p-10 lg:p-12 flex flex-col justify-between">
          <div>
            {/* Brand Header */}
            <div className="flex items-center gap-4">
              <div className="h-14 w-14 rounded-xl bg-white p-1.5 shadow-md shrink-0 overflow-hidden flex items-center justify-center">
                <img
                  src={resolveAssetUrl(institution.logo_url)}
                  alt="Logo MA-PPQ Assalaam"
                  referrerPolicy="no-referrer"
                  className="h-full w-full object-contain"
                />
              </div>
              <div>
                <p className="text-xs font-medium tracking-wider text-[#F5D061]">
                  RAPOR DIGITAL PESANTREN
                </p>
                <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-white">
                  MA-PPQ ASSALAAM
                </h1>
                <p className="text-xs text-emerald-100/80">
                  {institution.tagline || 'NYANTRI - NYAKOLA - NYANTIKA'} · {institution.slogan || 'Mencetak Generasi Qurani Berprestasi.'}
                </p>
              </div>
            </div>

            {/* Illustration + Headline */}
            <div className="mt-8 grid md:grid-cols-12 gap-6 items-center">
              <div className="md:col-span-6 space-y-3">
                <h2 className="text-2xl sm:text-3xl font-bold leading-tight text-balance">
                  Sistem Raport Digital Pesantren yang Modern
                </h2>
                <p className="text-sm text-emerald-100/90 leading-relaxed">
                  Madrasah Aliyah Pondok Pesantren Qur&apos;an Assalaam menghadirkan sistem penilaian terpadu akademik, kajian kitab kuning, tahfidz Al-Qur&apos;an, ibadah, akhlak, dan pembinaan asrama santri.
                </p>
              </div>
              <div className="md:col-span-6">
                <div className="relative overflow-hidden rounded-xl border border-emerald-400/20 bg-emerald-950/40 shadow-lg aspect-[4/3]">
                  <img
                    src="./src/assets/images/login_madrasah_illustration_1796444499917.jpg"
                    alt="Ilustrasi Madrasah dan Santri MA-PPQ Assalaam"
                    referrerPolicy="no-referrer"
                    className="h-full w-full object-cover"
                  />
                  <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/80 via-black/40 to-transparent px-3.5 py-2.5">
                    <p className="text-xs font-semibold text-[#F5D061]">Kampus MA-PPQ Assalaam · Arjasari, Bandung</p>
                  </div>
                </div>
              </div>
            </div>

            {/* 4 Fitur Utama */}
            <div className="mt-8 grid sm:grid-cols-2 gap-3.5">
              {primaryFeatures.map((feat) => {
                const Icon = feat.icon;
                return (
                  <div
                    key={feat.title}
                    className="rounded-lg border border-white/15 bg-white/10 px-4 py-3.5 backdrop-blur-xs"
                  >
                    <div className="flex items-start gap-3">
                      <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[#D4A017] text-slate-950">
                        <Icon className="h-4.5 w-4.5" />
                      </div>
                      <div>
                        <h3 className="text-sm font-semibold text-white">{feat.title}</h3>
                        <p className="mt-0.5 text-xs text-emerald-100/80 leading-relaxed">{feat.desc}</p>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Bagian Bawah: Terintegrasi, Efisien, Akses Mudah, Transparan */}
          <div className="mt-8 pt-5 border-t border-white/15">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-center">
              {[
                ['Terintegrasi', 'Database relasional terpadu'],
                ['Efisien', 'Hitung & deskripsi otomatis'],
                ['Akses Mudah', 'Responsif HP & komputer'],
                ['Transparan', 'Progres & audit real-time'],
              ].map(([label, sub]) => (
                <div key={label} className="rounded-md bg-black/15 px-3 py-2">
                  <p className="text-xs font-semibold text-[#F5D061]">{label}</p>
                  <p className="text-[11px] text-emerald-100/75 mt-0.5">{sub}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* KOLOM KANAN: Form Login RDM */}
        <section className="lg:col-span-5 bg-white p-6 sm:p-10 lg:p-12 flex flex-col justify-center">
          <div className="mx-auto w-full max-w-md">
            <div className="mb-7">
              <div className="flex items-center gap-3 mb-4">
                <img
                  src={resolveAssetUrl(institution.logo_url)}
                  alt="Logo"
                  referrerPolicy="no-referrer"
                  className="h-11 w-11 rounded-lg border border-slate-200 object-contain p-1"
                />
                <div>
                  <h2 className="text-xl font-bold text-[#0B5D3B]">Raport Digital Pesantren</h2>
                  <p className="text-sm font-semibold text-[#B4820A]">MA-PPQ ASSALAAM</p>
                </div>
              </div>
              <p className="text-sm text-slate-600">Silahkan login menggunakan akun Anda</p>
            </div>

            {backendUnavailable && (
              <div className="mb-5 rounded-lg border border-amber-300 bg-amber-50 p-3.5 text-xs text-amber-900 space-y-1">
                <p className="font-bold">Server Backend &amp; Database SQLite Belum Terhubung</p>
                <p className="leading-relaxed">
                  Hosting statis (seperti GitHub Pages) hanya menampilkan antarmuka web. Untuk login dan menyimpan nilai ke database, jalankan server Node.js (<span className="font-mono">npm start</span>) atau atur <span className="font-mono">VITE_API_BASE_URL</span> ke URL backend Anda.
                </p>
              </div>
            )}

            {needsBootstrap && (
              <form
                onSubmit={handleBootstrap}
                className="mb-6 rounded-lg border border-amber-300 bg-amber-50 p-4 space-y-3"
              >
                <div className="flex items-center gap-2 text-amber-900">
                  <KeyRound className="h-4.5 w-4.5 shrink-0 text-amber-700" />
                  <h3 className="text-sm font-semibold">Aktivasi Awal Keamanan Administrator</h3>
                </div>
                <p className="text-xs text-amber-800 leading-relaxed">
                  Tentukan password pertama untuk akun <span className="font-semibold">admin</span> (Super Admin). Password akan dienkripsi aman di server.
                </p>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Password Super Admin Baru</label>
                  <input
                    type="password"
                    required
                    minLength={6}
                    value={bootstrapAdminPw}
                    onChange={(e) => setBootstrapAdminPw(e.target.value)}
                    placeholder="Minimal 6 karakter"
                    className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm focus:border-[#0B5D3B] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Password Awal Akun Guru / Wali / Santri (Opsional)
                  </label>
                  <input
                    type="password"
                    value={bootstrapDemoPw}
                    onChange={(e) => setBootstrapDemoPw(e.target.value)}
                    placeholder="Kosongkan untuk samakan dengan admin"
                    className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm focus:border-[#0B5D3B] focus:outline-none"
                  />
                </div>
                <button
                  type="submit"
                  disabled={bootstrapLoading}
                  className="w-full rounded-md bg-[#D4A017] px-4 py-2 text-sm font-semibold text-slate-950 hover:bg-[#be8e11] disabled:opacity-60"
                >
                  {bootstrapLoading ? 'Mengaktifkan...' : 'Aktifkan Akun Administrator'}
                </button>
              </form>
            )}

            {errorMsg && (
              <div className="mb-4 rounded-md border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-700">
                {errorMsg}
              </div>
            )}

            <form onSubmit={handleLogin} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">Username</label>
                <input
                  type="text"
                  required
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder="Masukkan username (misal: admin, walikelas_xa, guru_syafii)"
                  className="w-full rounded-md border border-slate-300 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-900 focus:border-[#0B5D3B] focus:bg-white focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">Password</label>
                <div className="relative">
                  <input
                    type={showPassword ? 'text' : 'password'}
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Masukkan password Anda"
                    className="w-full rounded-md border border-slate-300 bg-slate-50 px-3.5 py-2.5 pr-10 text-sm text-slate-900 focus:border-[#0B5D3B] focus:bg-white focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded p-1 text-slate-500 hover:text-slate-800"
                    aria-label={showPassword ? 'Sembunyikan password' : 'Tampilkan password'}
                  >
                    {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">Tahun Pelajaran</label>
                  <select
                    value={selectedYearId}
                    onChange={(e) => setSelectedYearId(Number(e.target.value))}
                    className="w-full rounded-md border border-slate-300 bg-slate-50 px-3 py-2.5 text-sm text-slate-900 focus:border-[#0B5D3B] focus:bg-white focus:outline-none"
                  >
                    {years.map((y) => (
                      <option key={y.id} value={y.id}>
                        {y.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">Semester</label>
                  <select
                    value={selectedSemesterId}
                    onChange={(e) => setSelectedSemesterId(Number(e.target.value))}
                    className="w-full rounded-md border border-slate-300 bg-slate-50 px-3 py-2.5 text-sm text-slate-900 focus:border-[#0B5D3B] focus:bg-white focus:outline-none"
                  >
                    {semesters.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <button
                type="submit"
                disabled={loading || needsBootstrap}
                className="w-full rounded-md bg-[#0B5D3B] px-4 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-[#074229] disabled:opacity-50 transition-colors cursor-pointer"
              >
                {loading ? 'Memverifikasi Akun...' : 'Login ke Sistem'}
              </button>

              <div className="flex items-center justify-between pt-1 text-xs">
                <button
                  type="button"
                  onClick={() => setShowForgotModal(true)}
                  className="inline-flex items-center gap-1.5 font-medium text-[#0B5D3B] hover:underline"
                >
                  <Lock className="h-3.5 w-3.5" />
                  Lupa Password Admin?
                </button>
                <span className="text-slate-400">NSM 131232040042</span>
              </div>
            </form>

            <div className="mt-7 border-t border-slate-200 pt-4 text-[11px] text-slate-500 space-y-1">
              <p className="font-medium text-slate-700">Akun Tersedia di Database:</p>
              <p>
                <span className="font-mono text-slate-700">admin</span> (Super Admin) ·{' '}
                <span className="font-mono text-slate-700">walikelas_xa</span> (Wali Kelas) ·{' '}
                <span className="font-mono text-slate-700">guru_syafii</span> (Guru) ·{' '}
                <span className="font-mono text-slate-700">pembimbing_tahfidz</span> (Pembimbing) ·{' '}
                <span className="font-mono text-slate-700">santri_faiz</span> (Santri)
              </p>
            </div>
          </div>
        </section>
      </div>

      {/* Modal Lupa Password Admin */}
      {showForgotModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="w-full max-w-md rounded-lg border border-slate-200 bg-white p-6 shadow-xl">
            <div className="flex items-center justify-between pb-3 border-b border-slate-200">
              <h3 className="text-base font-bold text-slate-900">Pemulihan Password Admin</h3>
              <button
                type="button"
                onClick={() => setShowForgotModal(false)}
                className="rounded p-1 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={handleForgotPassword} className="mt-4 space-y-3">
              <p className="text-xs text-slate-600">
                Masukkan username, email terdaftar, dan kode NSM Madrasah atau Admin Passcode untuk mereset password.
              </p>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Username</label>
                <input
                  type="text"
                  required
                  value={forgotUsername}
                  onChange={(e) => setForgotUsername(e.target.value)}
                  className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Email Terdaftar</label>
                <input
                  type="email"
                  required
                  value={forgotEmail}
                  onChange={(e) => setForgotEmail(e.target.value)}
                  className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Kode Verifikasi NSM / Passcode</label>
                <input
                  type="password"
                  required
                  value={forgotKey}
                  onChange={(e) => setForgotKey(e.target.value)}
                  placeholder="Contoh: 131232040042"
                  className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Password Baru</label>
                <input
                  type="password"
                  required
                  minLength={6}
                  value={forgotNewPw}
                  onChange={(e) => setForgotNewPw(e.target.value)}
                  placeholder="Minimal 6 karakter"
                  className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div className="pt-2 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowForgotModal(false)}
                  className="rounded-md border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={forgotLoading}
                  className="rounded-md bg-[#0B5D3B] px-4 py-2 text-sm font-semibold text-white hover:bg-[#074229]"
                >
                  {forgotLoading ? 'Memproses...' : 'Reset Password'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
