import { useEffect, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  BookOpen,
  CheckCircle2,
  Clock,
  GraduationCap,
  Printer,
  UserCheck,
  Users,
} from 'lucide-react';
import type { MasterDataBundle, UserProfile } from '../types';
import { apiRequest } from '../utils/api';
import type { NavRoute } from '../components/Layout';

interface DashboardResponse {
  kpis: {
    totalSantriAktif: number;
    santriKelasX: number;
    santriKelasXI: number;
    santriKelasXII: number;
    santriKitab: number;
    santriTahfidz: number;
    totalGuru: number;
    totalWaliKelas: number;
    totalMapelPesantren: number;
    santriSudahDinilai: number;
    santriBelumDinilai: number;
    persentasePenyelesaian: number;
  };
  charts: {
    subjectAverages: Array<{ mapel: string; rataRata: number; kkm: number }>;
    tahfidzByGrade: Array<{ label: string; juzAwal: number; juzAkhir: number; targetJuz: number }>;
    pesantrenCategoryAvg: Array<{ kategori: string; rataRata: number }>;
    statusRekap: Array<{ status: string; jumlah: number }>;
    yearlyTrend: Array<{ tahun: string; akademik: number; kepesantrenan: number }>;
  };
  recentAudits: Array<{
    id: number;
    username: string;
    action: string;
    module: string;
    detail: string;
    created_at: string;
  }>;
}

interface DashboardViewProps {
  user: UserProfile;
  master: MasterDataBundle | null;
  activeYearId: number;
  activeSemesterId: number;
  onChangeYear: (id: number) => void;
  onChangeSemester: (id: number) => void;
  onNavigate: (route: NavRoute) => void;
}

const STATUS_COLORS = ['#94A3B8', '#3B82F6', '#F59E0B', '#6366F1', '#10B981', '#0B5D3B'];

export function DashboardView({
  user,
  master,
  activeYearId,
  activeSemesterId,
  onChangeYear,
  onChangeSemester,
  onNavigate,
}: DashboardViewProps) {
  const [classFilter, setClassFilter] = useState<string>('');
  const [groupFilter, setGroupFilter] = useState<string>('semua');
  const [data, setData] = useState<DashboardResponse | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!activeYearId || !activeSemesterId) return;
    setLoading(true);
    const params = new URLSearchParams({
      academicYearId: String(activeYearId),
      semesterId: String(activeSemesterId),
      group: groupFilter,
    });
    if (classFilter) params.set('classId', classFilter);

    apiRequest<DashboardResponse>(`/api/dashboard?${params.toString()}`)
      .then((res) => setData(res))
      .catch(() => {})
      .finally(() => setLoading(false));
  }, [activeYearId, activeSemesterId, classFilter, groupFilter]);

  const k = data?.kpis;

  return (
    <div className="space-y-5">
      {/* Filter Bar */}
      <div className="rounded-lg border border-slate-200 bg-white p-4">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 flex-1 min-w-[280px]">
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">Tahun Pelajaran</label>
              <select
                value={activeYearId}
                onChange={(e) => onChangeYear(Number(e.target.value))}
                className="w-full rounded-md border border-slate-300 bg-slate-50 px-3 py-2 text-xs font-medium text-slate-900"
              >
                {master?.academicYears.map((y) => (
                  <option key={y.id} value={y.id}>
                    {y.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">Semester</label>
              <select
                value={activeSemesterId}
                onChange={(e) => onChangeSemester(Number(e.target.value))}
                className="w-full rounded-md border border-slate-300 bg-slate-50 px-3 py-2 text-xs font-medium text-slate-900"
              >
                {master?.semesters.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">Filter Kelas</label>
              <select
                value={classFilter}
                onChange={(e) => setClassFilter(e.target.value)}
                className="w-full rounded-md border border-slate-300 bg-slate-50 px-3 py-2 text-xs font-medium text-slate-900"
              >
                <option value="">Semua Kelas Sekolah &amp; Pesantren</option>
                {master?.classes.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.type === 'sekolah' ? 'Sekolah: ' : 'Pesantren: '}
                    {c.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">Kelompok Penilaian</label>
              <select
                value={groupFilter}
                onChange={(e) => setGroupFilter(e.target.value)}
                className="w-full rounded-md border border-slate-300 bg-slate-50 px-3 py-2 text-xs font-medium text-slate-900"
              >
                <option value="semua">Semua Kelompok</option>
                <option value="akademik">Akademik Pesantren</option>
                <option value="kepesantrenan">Kepesantrenan (X/XI/XII)</option>
                <option value="tahfidz">Tahfidz Al-Qur&apos;an</option>
                <option value="akhlak">Ibadah &amp; Akhlak</option>
              </select>
            </div>
          </div>

          <div className="flex flex-wrap gap-2">
            {user.role_name !== 'Santri' && user.role_name !== 'Orang Tua/Wali' && (
              <button
                type="button"
                onClick={() => onNavigate('nilai-kepesantrenan')}
                className="rounded-md bg-[#2563EB] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#1D4ED8] whitespace-nowrap shrink-0 cursor-pointer"
              >
                Input Nilai Kepesantrenan
              </button>
            )}
            <button
              type="button"
              onClick={() => onNavigate('rapor-cetak')}
              className="inline-flex items-center gap-1.5 rounded-md bg-[#0B5D3B] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#074229] whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Printer className="h-3.5 w-3.5" />
              Cetak Rapor PDF
            </button>
          </div>
        </div>
      </div>

      {/* KPI Summary Grid */}
      {loading || !k ? (
        <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3.5">
          {Array.from({ length: 6 }).map((_, i) => (
            <div key={i} className="h-24 rounded-lg border border-slate-200 bg-white animate-pulse" />
          ))}
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
          <div className="rounded-lg border border-slate-200 bg-white p-4">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-slate-500">Total Santri Aktif</span>
              <Users className="h-4 w-4 text-[#0B5D3B]" />
            </div>
            <p className="mt-2 font-mono text-2xl font-bold text-slate-900 tabular-nums">{k.totalSantriAktif}</p>
            <p className="mt-1 text-xs text-slate-500 tabular-nums">
              X: {k.santriKelasX} · XI: {k.santriKelasXI} · XII: {k.santriKelasXII}
            </p>
          </div>

          <div className="rounded-lg border border-slate-200 bg-white p-4">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-slate-500">Kelas Kitab &amp; Tahfidz</span>
              <GraduationCap className="h-4 w-4 text-[#D4A017]" />
            </div>
            <p className="mt-2 font-mono text-2xl font-bold text-slate-900 tabular-nums">
              {k.santriKitab} / {k.santriTahfidz}
            </p>
            <p className="mt-1 text-xs text-slate-500">
              {k.santriKitab} santri Kitab · {k.santriTahfidz} santri Tahfidz
            </p>
          </div>

          <div className="rounded-lg border border-slate-200 bg-white p-4">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-slate-500">Guru, Ustadz &amp; Wali Kelas</span>
              <UserCheck className="h-4 w-4 text-[#2563EB]" />
            </div>
            <p className="mt-2 font-mono text-2xl font-bold text-slate-900 tabular-nums">{k.totalGuru}</p>
            <p className="mt-1 text-xs text-slate-500 tabular-nums">
              {k.totalWaliKelas} Wali Kelas · {k.totalMapelPesantren} Materi Kepesantrenan
            </p>
          </div>

          <div className="rounded-lg border border-slate-200 bg-white p-4">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-slate-500">Penyelesaian Rapor</span>
              <CheckCircle2 className="h-4 w-4 text-emerald-600" />
            </div>
            <p className="mt-2 font-mono text-2xl font-bold text-[#0B5D3B] tabular-nums">
              {k.persentasePenyelesaian}%
            </p>
            <p className="mt-1 text-xs text-slate-500 tabular-nums">
              Sudah dinilai: {k.santriSudahDinilai} · Belum: {k.santriBelumDinilai}
            </p>
          </div>
        </div>
      )}

      {/* Secondary Metric Row (Detailed Breakdown) */}
      {k && (
        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-6 gap-3">
          {[
            ['Santri Kelas X', k.santriKelasX, 'Tingkat Aliyah'],
            ['Santri Kelas XI', k.santriKelasXI, 'Tingkat Aliyah'],
            ['Santri Kelas XII', k.santriKelasXII, 'Tingkat Aliyah'],
            ['Mapel Pesantren', k.totalMapelPesantren, 'X, XI & XII'],
            ['Sudah Dinilai', k.santriSudahDinilai, 'Rapor terisi'],
            ['Belum Dinilai', k.santriBelumDinilai, 'Perlu input nilai'],
          ].map(([label, val, sub]) => (
            <div key={String(label)} className="rounded-lg border border-slate-200 bg-white px-3.5 py-2.5">
              <p className="text-[11px] font-medium text-slate-500">{label}</p>
              <p className="mt-0.5 font-mono text-lg font-bold text-slate-900 tabular-nums">{val}</p>
              <p className="text-[11px] text-slate-400">{sub}</p>
            </div>
          ))}
        </div>
      )}

      {/* Charts Grid */}
      {data && (
        <div className="grid lg:grid-cols-2 gap-5">
          {/* Grafik 1: Rata-rata Nilai per Mata Pelajaran */}
          <div className="rounded-lg border border-slate-200 bg-white p-5">
            <div className="flex items-center justify-between mb-4">
              <div>
                <h2 className="text-sm font-bold text-slate-900">Rata-Rata Nilai Akademik Pesantren</h2>
                <p className="text-xs text-slate-500">Perbandingan rata-rata capaian santri terhadap KKM</p>
              </div>
              <BookOpen className="h-4 w-4 text-[#0B5D3B]" />
            </div>
            <div className="h-64">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={data.charts.subjectAverages}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                  <XAxis dataKey="mapel" tick={{ fontSize: 12 }} />
                  <YAxis domain={[0, 100]} tick={{ fontSize: 12 }} />
                  <Tooltip />
                  <Legend wrapperStyle={{ fontSize: 12 }} />
                  <Bar dataKey="rataRata" name="Rata-Rata Nilai" fill="#0B5D3B" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="kkm" name="KKM" fill="#D4A017" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          {/* Grafik 2: Perkembangan Tahfidz */}
          <div className="rounded-lg border border-slate-200 bg-white p-5">
            <div className="flex items-center justify-between mb-4">
              <div>
                <h2 className="text-sm font-bold text-slate-900">Perkembangan Tahfidz Al-Qur&apos;an (Juz)</h2>
                <p className="text-xs text-slate-500">Rata-rata hafalan awal, akhir semester, dan target per tingkat</p>
              </div>
              <span className="text-xs font-medium text-[#0B5D3B]">Satuan: Juz</span>
            </div>
            <div className="h-64">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={data.charts.tahfidzByGrade}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                  <XAxis dataKey="label" tick={{ fontSize: 12 }} />
                  <YAxis tick={{ fontSize: 12 }} />
                  <Tooltip />
                  <Legend wrapperStyle={{ fontSize: 12 }} />
                  <Bar dataKey="juzAwal" name="Juz Awal" fill="#94A3B8" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="juzAkhir" name="Juz Akhir" fill="#0B5D3B" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="targetJuz" name="Target Juz" fill="#D4A017" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          {/* Grafik 3: Perkembangan Nilai Kepesantrenan */}
          <div className="rounded-lg border border-slate-200 bg-white p-5">
            <div className="mb-4">
              <h2 className="text-sm font-bold text-slate-900">Rata-Rata Nilai Kepesantrenan per Bidang</h2>
              <p className="text-xs text-slate-500">Keasalaman, Tahfidz, Kitab, Kitab Umum, dan Lughoh</p>
            </div>
            <div className="h-64">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={data.charts.pesantrenCategoryAvg} layout="vertical">
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                  <XAxis type="number" domain={[0, 100]} tick={{ fontSize: 12 }} />
                  <YAxis type="category" dataKey="kategori" width={95} tick={{ fontSize: 11 }} />
                  <Tooltip />
                  <Bar dataKey="rataRata" name="Rata-Rata" fill="#2563EB" radius={[0, 4, 4, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          {/* Grafik 4: Rekapitulasi Status Rapor */}
          <div className="rounded-lg border border-slate-200 bg-white p-5">
            <div className="mb-4">
              <h2 className="text-sm font-bold text-slate-900">Rekapitulasi Status Rapor Santri</h2>
              <p className="text-xs text-slate-500">Progres dari pengisian guru hingga pengesahan final</p>
            </div>
            <div className="h-64">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={data.charts.statusRekap}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                  <XAxis dataKey="status" tick={{ fontSize: 10 }} interval={0} angle={-12} textAnchor="end" height={48} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 12 }} />
                  <Tooltip />
                  <Bar dataKey="jumlah" name="Jumlah Rapor" radius={[4, 4, 0, 0]}>
                    {data.charts.statusRekap.map((entry, idx) => (
                      <Cell key={entry.status} fill={STATUS_COLORS[idx % STATUS_COLORS.length]} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
        </div>
      )}

      {/* Grafik 5: Tren Tahunan + Log Aktivitas */}
      {data && (
        <div className="grid lg:grid-cols-12 gap-5">
          <div className="lg:col-span-7 rounded-lg border border-slate-200 bg-white p-5">
            <div className="mb-4">
              <h2 className="text-sm font-bold text-slate-900">Perkembangan Nilai per Tahun Pelajaran</h2>
              <p className="text-xs text-slate-500">Tren rata-rata akademik pesantren dan kepesantrenan lintas tahun</p>
            </div>
            <div className="h-60">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={data.charts.yearlyTrend}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                  <XAxis dataKey="tahun" tick={{ fontSize: 12 }} />
                  <YAxis domain={[60, 100]} tick={{ fontSize: 12 }} />
                  <Tooltip />
                  <Legend wrapperStyle={{ fontSize: 12 }} />
                  <Line type="monotone" dataKey="akademik" name="Akademik Pesantren" stroke="#0B5D3B" strokeWidth={2.5} dot={{ r: 4 }} />
                  <Line type="monotone" dataKey="kepesantrenan" name="Kepesantrenan" stroke="#D4A017" strokeWidth={2.5} dot={{ r: 4 }} />
                </LineChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className="lg:col-span-5 rounded-lg border border-slate-200 bg-white p-5">
            <div className="flex items-center justify-between mb-3">
              <h2 className="text-sm font-bold text-slate-900">Aktivitas Terkini Sistem</h2>
              <Clock className="h-4 w-4 text-slate-400" />
            </div>
            <div className="divide-y divide-slate-100 max-h-60 overflow-y-auto">
              {data.recentAudits.length === 0 ? (
                <p className="py-6 text-center text-xs text-slate-400">Belum ada catatan aktivitas.</p>
              ) : (
                data.recentAudits.map((log) => (
                  <div key={log.id} className="py-2.5 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-slate-800">{log.module}</span>
                      <span className="font-mono text-[11px] text-slate-400 tabular-nums">
                        {log.created_at.slice(0, 16).replace('T', ' ')}
                      </span>
                    </div>
                    <p className="mt-0.5 text-slate-600">{log.detail}</p>
                    <p className="mt-0.5 text-[11px] text-slate-400">Oleh: {log.username}</p>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
