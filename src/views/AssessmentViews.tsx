import { useEffect, useState, type ChangeEvent } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  Download,
  FileSpreadsheet,
  Lock,
  Save,
  Send,
  Sparkles,
  Upload,
} from 'lucide-react';
import type { MasterDataBundle, PesantrenSubject, Student, UserProfile } from '../types';
import { apiRequest } from '../utils/api';
import { downloadOfficialTemplate, exportRowsToExcel, parseExcelFile } from '../utils/excel';

interface AssessmentProps {
  user: UserProfile;
  master: MasterDataBundle | null;
  activeYearId: number;
  activeSemesterId: number;
  notify: (type: 'success' | 'error' | 'info', text: string) => void;
}

const WORSHIP_ITEMS = [
  'Shalat berjamaah',
  'Sholat Sunnah Rawatib',
  'Melaksanakan qiyamul lail',
  'Sholat Dhuha',
  'Dzikir dan wirid',
  'Tadarus surat pilihan',
  'Puasa Sunnah',
];

const ADAB_ITEMS = [
  'Adab kepada orang tua',
  'Adab kepada guru',
  'Adab kepada teman',
  'Adab kepada orang lain',
  'Adab kepada lingkungan',
  'Adab ketika wudhu',
  'Adab ketika mendengar adzan',
  'Adab ketika shalat',
  'Adab saat di masjid',
  'Adab saat belajar',
  'Adab memuliakan Al Quran',
  'Adab makan dan minum',
  'Adab berbicara',
  'Adab mengenakan pakaian',
  'Adab bersin',
  'Adab sendawa',
  'Adab menguap',
];

const DISCIPLINE_ITEMS = [
  'Menata barang pribadi dengan baik',
  'Dapat mengatur uang jajan dengan bijak',
  'Dapat mengatur waktu dengan baik',
  'Menjaga barang pribadi dengan baik',
  'Berpenampilan rapi dan bersih',
  'Memiliki rasa tanggung jawab yang tinggi',
  'Disiplin dalam melaksanakan tata tertib',
  'Ketepatan waktu',
  'Kepatuhan tata tertib',
  'Kebersihan kamar',
  'Kerapihan',
  'Tanggung jawab',
  'Kehadiran kegiatan',
  'Kemandirian',
];

const ENV_ITEMS = ['Menjaga kebersihan area sekitarnya', 'Menjaga barang dan fasilitas public'];

const SOCIAL_ITEMS = [
  'Peduli terhadap teman',
  'Dapat berkomunikasi dengan santun',
  'Dapat bekerjasama dengan baik',
  'Menghormati dan menghargai orang lain',
];

const SCALE_LABELS: Record<number, string> = {
  1: '1 · Perlu Pembinaan',
  2: '2 · Berkembang',
  3: '3 · Baik',
  4: '4 · Sangat Baik',
};

// ============================================================================
// 1. PENILAIAN AKADEMIK PESANTREN (Keasalaman, Tahfidz, Kitab, Lughoh)
// ============================================================================
export function AcademicPesantrenView({
  master,
  activeYearId,
  activeSemesterId,
  notify,
}: AssessmentProps) {
  const [students, setStudents] = useState<Student[]>([]);
  const [subjectId, setSubjectId] = useState<number>(0);
  const [classId, setClassId] = useState<string>('');
  const [gradesMap, setGradesMap] = useState<
    Record<number, { daily_score: number; exam_score: number; final_score: number; predicate: string; description: string; status: string }>
  >({});
  const [massScore, setMassScore] = useState<string>('');

  useEffect(() => {
    if (master?.subjects.length && !subjectId) {
      setSubjectId(master.subjects[0].id);
    }
  }, [master, subjectId]);

  const loadData = () => {
    if (!subjectId) return;
    const stUrl = classId ? `/api/students?status=Aktif&classId=${classId}` : '/api/students?status=Aktif';
    Promise.all([
      apiRequest<Student[]>(stUrl),
      apiRequest<Array<Record<string, unknown>>>(
        `/api/grades?academicYearId=${activeYearId}&semesterId=${activeSemesterId}&subjectId=${subjectId}${classId ? `&classId=${classId}` : ''}`
      ),
    ])
      .then(([st, gr]) => {
        setStudents(st);
        const map: typeof gradesMap = {};
        for (const row of gr) {
          map[Number(row.student_id)] = {
            daily_score: Number(row.daily_score),
            exam_score: Number(row.exam_score),
            final_score: Number(row.final_score),
            predicate: String(row.predicate),
            description: String(row.description),
            status: String(row.status),
          };
        }
        setGradesMap(map);
      })
      .catch(() => {});
  };

  useEffect(() => {
    loadData();
  }, [subjectId, classId, activeYearId, activeSemesterId]);

  async function saveGrades(submitToWali: boolean) {
    const entries = students.map((s) => {
      const cur = gradesMap[s.id] || { daily_score: 0, exam_score: 0, description: '' };
      return {
        student_id: s.id,
        daily_score: cur.daily_score,
        exam_score: cur.exam_score,
        description: cur.description,
      };
    });
    try {
      const res = await apiRequest<{ blockedCount: number }>('/api/grades/bulk', {
        method: 'POST',
        body: JSON.stringify({
          subject_id: subjectId,
          academic_year_id: activeYearId,
          semester_id: activeSemesterId,
          submitToWali,
          entries,
        }),
      });
      notify(
        'success',
        submitToWali
          ? 'Nilai berhasil disimpan & dikirim ke Wali Kelas.'
          : `Draft nilai disimpan.${res.blockedCount ? ` (${res.blockedCount} nilai terkunci tidak diubah)` : ''}`
      );
      loadData();
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Gagal menyimpan nilai.');
    }
  }

  async function handleImportExcel(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const rows = await parseExcelFile(file);
      const res = await apiRequest<{ imported: number; errors: Array<{ row: number; message: string }> }>('/api/grades/import', {
        method: 'POST',
        body: JSON.stringify({ mode: 'akademik', academic_year_id: activeYearId, semester_id: activeSemesterId, rows }),
      });
      notify('success', `Impor nilai akademik: ${res.imported} berhasil, ${res.errors.length} gagal.`);
      loadData();
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Gagal impor Excel.');
    } finally {
      e.target.value = '';
    }
  }

  const currentSubject = master?.subjects.find((s) => s.id === subjectId);

  return (
    <div className="space-y-4">
      <div className="rounded-lg border border-slate-200 bg-white p-4 space-y-3">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div className="flex flex-wrap items-end gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">Mata Pelajaran</label>
              <select
                value={subjectId}
                onChange={(e) => setSubjectId(Number(e.target.value))}
                className="rounded-md border border-slate-300 px-3 py-2 text-xs font-semibold"
              >
                {master?.subjects.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name} (KKM {s.kkm})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">Filter Kelas</label>
              <select
                value={classId}
                onChange={(e) => setClassId(e.target.value)}
                className="rounded-md border border-slate-300 px-3 py-2 text-xs"
              >
                <option value="">Semua Kelas</option>
                {master?.classes.filter((c) => c.type === 'sekolah').map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="flex items-end gap-1.5">
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Isi Nilai Massal</label>
                <input
                  type="number"
                  min={0}
                  max={100}
                  placeholder="0-100"
                  value={massScore}
                  onChange={(e) => setMassScore(e.target.value)}
                  className="w-20 rounded-md border border-slate-300 px-2.5 py-2 text-xs font-mono"
                />
              </div>
              <button
                type="button"
                onClick={() => {
                  const val = Number(massScore);
                  if (Number.isNaN(val) || val < 0 || val > 100) return;
                  const next = { ...gradesMap };
                  students.forEach((s) => {
                    if (next[s.id]?.status !== 'locked') {
                      next[s.id] = {
                        daily_score: val,
                        exam_score: next[s.id]?.exam_score || val,
                        final_score: val,
                        predicate: val >= 90 ? 'A' : val >= 80 ? 'B' : val >= 70 ? 'C' : 'D',
                        description: next[s.id]?.description || '',
                        status: next[s.id]?.status || 'draft',
                      };
                    }
                  });
                  setGradesMap(next);
                }}
                className="rounded-md border border-slate-300 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100 cursor-pointer"
              >
                Terapkan Semua
              </button>
            </div>
          </div>

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => downloadOfficialTemplate('nilai_akademik')}
              className="inline-flex items-center gap-1 rounded-md border border-slate-300 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              <FileSpreadsheet className="h-3.5 w-3.5 text-emerald-700" />
              Template
            </button>
            <label className="inline-flex items-center gap-1 rounded-md border border-slate-300 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer">
              <Upload className="h-3.5 w-3.5 text-blue-600" />
              Impor Excel
              <input type="file" accept=".xlsx,.xls" onChange={handleImportExcel} className="hidden" />
            </label>
            <button
              type="button"
              onClick={() =>
                exportRowsToExcel(
                  students.map((s) => {
                    const g = gradesMap[s.id];
                    return {
                      NIS: s.nis,
                      'Nama Santri': s.full_name,
                      Kelas: s.school_class_name,
                      'Mata Pelajaran': currentSubject?.name || '',
                      'Nilai Harian': g?.daily_score ?? 0,
                      'Nilai Ujian Kepesantrenan': g?.exam_score ?? 0,
                      'Nilai Akhir': g?.final_score ?? 0,
                      Predikat: g?.predicate ?? '-',
                      Deskripsi: g?.description ?? '',
                    };
                  }),
                  'Nilai_Akademik',
                  `Nilai_${currentSubject?.name || 'Akademik'}.xlsx`
                )
              }
              className="inline-flex items-center gap-1 rounded-md border border-slate-300 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              <Download className="h-3.5 w-3.5 text-emerald-700" />
              Ekspor
            </button>
            <button
              type="button"
              onClick={() => saveGrades(false)}
              className="inline-flex items-center gap-1 rounded-md bg-[#2563EB] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#1D4ED8] cursor-pointer"
            >
              <Save className="h-3.5 w-3.5" />
              Simpan Nilai
            </button>
            <button
              type="button"
              onClick={() => saveGrades(true)}
              className="inline-flex items-center gap-1 rounded-md bg-[#0B5D3B] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#074229] cursor-pointer"
            >
              <Send className="h-3.5 w-3.5" />
              Kirim ke Wali Kelas
            </button>
          </div>
        </div>
        <p className="text-[11px] text-slate-500">
          Nilai Ujian terhubung otomatis dari modul Penilaian Kepesantrenan &amp; Tahfidz. Bobot saat ini: Harian {currentSubject?.weight_daily || 40}% · Ujian {currentSubject?.weight_exam || 60}%.
        </p>
      </div>

      <div className="rounded-lg border border-slate-200 bg-white overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 uppercase">
              <tr>
                <th className="px-3 py-3">NIS</th>
                <th className="px-3 py-3">Nama Santri</th>
                <th className="px-3 py-3">Kelas</th>
                <th className="px-3 py-3 w-24">Harian</th>
                <th className="px-3 py-3 w-24">Ujian (Auto)</th>
                <th className="px-3 py-3 w-20">Akhir</th>
                <th className="px-3 py-3 w-16">Pred</th>
                <th className="px-3 py-3">Deskripsi Capaian Pembelajaran Otomatis</th>
                <th className="px-3 py-3 w-24">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {students.map((st) => {
                const g = gradesMap[st.id] || {
                  daily_score: 0,
                  exam_score: 0,
                  final_score: 0,
                  predicate: '-',
                  description: '',
                  status: 'draft',
                };
                const locked = g.status === 'locked';
                return (
                  <tr key={st.id} className="hover:bg-slate-50">
                    <td className="px-3 py-2 font-mono">{st.nis}</td>
                    <td className="px-3 py-2 font-semibold text-slate-900">{st.full_name}</td>
                    <td className="px-3 py-2">{st.school_class_name}</td>
                    <td className="px-3 py-2">
                      <input
                        type="number"
                        min={0}
                        max={100}
                        disabled={locked}
                        value={g.daily_score || ''}
                        onChange={(e) =>
                          setGradesMap({
                            ...gradesMap,
                            [st.id]: { ...g, daily_score: Number(e.target.value) },
                          })
                        }
                        className="w-20 rounded border border-slate-300 px-2 py-1 font-mono disabled:bg-slate-100"
                      />
                    </td>
                    <td className="px-3 py-2">
                      <input
                        type="number"
                        min={0}
                        max={100}
                        disabled={locked}
                        value={g.exam_score || ''}
                        onChange={(e) =>
                          setGradesMap({
                            ...gradesMap,
                            [st.id]: { ...g, exam_score: Number(e.target.value) },
                          })
                        }
                        className="w-20 rounded border border-slate-300 px-2 py-1 font-mono disabled:bg-slate-100"
                      />
                    </td>
                    <td className="px-3 py-2 font-mono font-bold text-[#0B5D3B] tabular-nums">{g.final_score}</td>
                    <td className="px-3 py-2 font-bold">{g.predicate}</td>
                    <td className="px-3 py-2">
                      <input
                        type="text"
                        disabled={locked}
                        value={g.description}
                        placeholder="Otomatis terisi saat disimpan"
                        onChange={(e) =>
                          setGradesMap({
                            ...gradesMap,
                            [st.id]: { ...g, description: e.target.value },
                          })
                        }
                        className="w-full min-w-[220px] rounded border border-slate-200 px-2 py-1 text-xs disabled:bg-slate-100"
                      />
                    </td>
                    <td className="px-3 py-2">
                      {locked ? (
                        <span className="inline-flex items-center gap-1 font-semibold text-amber-700">
                          <Lock className="h-3 w-3" />
                          Terkunci
                        </span>
                      ) : g.status === 'submitted' ? (
                        <span className="font-semibold text-emerald-700">Terkirim</span>
                      ) : (
                        <span className="text-slate-500">Draft</span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

// ============================================================================
// 2. PENILAIAN KEPESANTRENAN (KELAS 10, 11, 12 TERPISAH LENGKAP)
// ============================================================================
export function KepesantrenanView({
  master,
  activeYearId,
  activeSemesterId,
  notify,
}: AssessmentProps) {
  const [gradeLevel, setGradeLevel] = useState<10 | 11 | 12>(10);
  const [category, setCategory] = useState<PesantrenSubject['category']>('KEASALAMAN');
  const [students, setStudents] = useState<Student[]>([]);
  const [selectedStudentId, setSelectedStudentId] = useState<number>(0);
  const [scoresMap, setScoresMap] = useState<Record<string, { score: number; predicate: string; description: string; status: string }>>({});

  const load = () => {
    Promise.all([
      apiRequest<Student[]>('/api/students?status=Aktif'),
      apiRequest<Array<Record<string, unknown>>>(
        `/api/pesantren-grades?academicYearId=${activeYearId}&semesterId=${activeSemesterId}&gradeLevel=${gradeLevel}`
      ),
    ])
      .then(([st, pg]) => {
        const levelStudents = st.filter((s) => (s.grade_level || 10) === gradeLevel);
        setStudents(levelStudents);
        if (levelStudents.length > 0 && !levelStudents.some((x) => x.id === selectedStudentId)) {
          setSelectedStudentId(levelStudents[0].id);
        }
        const map: typeof scoresMap = {};
        for (const r of pg) {
          map[`${r.student_id}:${r.pesantren_subject_id}`] = {
            score: Number(r.score),
            predicate: String(r.predicate),
            description: String(r.description),
            status: String(r.status),
          };
        }
        setScoresMap(map);
      })
      .catch(() => {});
  };

  useEffect(() => {
    load();
  }, [gradeLevel, activeYearId, activeSemesterId]);

  const subjectsInCat = (master?.pesantrenSubjects || []).filter(
    (p) => p.grade_level === gradeLevel && p.category === category
  );

  async function handleSaveCategoryMatrix(submitToWali: boolean) {
    const entries: Array<{ student_id: number; pesantren_subject_id: number; score: number; description?: string }> = [];
    for (const st of students) {
      for (const ps of subjectsInCat) {
        const key = `${st.id}:${ps.id}`;
        const cell = scoresMap[key];
        if (cell && cell.score > 0 && cell.status !== 'locked') {
          entries.push({
            student_id: st.id,
            pesantren_subject_id: ps.id,
            score: cell.score,
            description: cell.description,
          });
        }
      }
    }
    if (entries.length === 0) {
      notify('info', 'Isi minimal satu nilai sebelum menyimpan.');
      return;
    }
    try {
      await apiRequest('/api/pesantren-grades/bulk', {
        method: 'POST',
        body: JSON.stringify({
          academic_year_id: activeYearId,
          semester_id: activeSemesterId,
          submitToWali,
          entries,
        }),
      });
      notify('success', `Nilai ${category} Kelas ${gradeLevel} disimpan dan otomatis disinkronkan ke Akademik & Rapor.`);
      load();
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Gagal menyimpan nilai kepesantrenan.');
    }
  }

  async function handleImportExcel(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const rows = await parseExcelFile(file);
      const res = await apiRequest<{ imported: number; errors: Array<{ row: number; message: string }> }>('/api/grades/import', {
        method: 'POST',
        body: JSON.stringify({ mode: 'pesantren', academic_year_id: activeYearId, semester_id: activeSemesterId, rows }),
      });
      notify('success', `Impor nilai kepesantrenan: ${res.imported} berhasil, ${res.errors.length} gagal.`);
      load();
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Gagal impor Excel.');
    } finally {
      e.target.value = '';
    }
  }

  return (
    <div className="space-y-4">
      <div className="rounded-lg border border-slate-200 bg-white p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-semibold text-slate-600">Tingkat Kelas:</span>
            {([10, 11, 12] as const).map((lvl) => (
              <button
                key={lvl}
                type="button"
                onClick={() => setGradeLevel(lvl)}
                className={`rounded-md px-3.5 py-1.5 text-xs font-bold cursor-pointer ${
                  gradeLevel === lvl ? 'bg-[#0B5D3B] text-white' : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                }`}
              >
                KELAS {lvl}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => downloadOfficialTemplate('nilai_pesantren')}
              className="inline-flex items-center gap-1 rounded-md border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              <FileSpreadsheet className="h-3.5 w-3.5 text-emerald-700" />
              Template Excel
            </button>
            <label className="inline-flex items-center gap-1 rounded-md border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer">
              <Upload className="h-3.5 w-3.5 text-blue-600" />
              Impor Excel
              <input type="file" accept=".xlsx,.xls" onChange={handleImportExcel} className="hidden" />
            </label>
            <button
              type="button"
              onClick={() => handleSaveCategoryMatrix(false)}
              className="inline-flex items-center gap-1 rounded-md bg-[#2563EB] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[#1D4ED8] cursor-pointer"
            >
              <Save className="h-3.5 w-3.5" />
              Simpan Nilai
            </button>
            <button
              type="button"
              onClick={() => handleSaveCategoryMatrix(true)}
              className="inline-flex items-center gap-1 rounded-md bg-[#0B5D3B] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[#074229] cursor-pointer"
            >
              <Send className="h-3.5 w-3.5" />
              Kirim ke Wali Kelas
            </button>
          </div>
        </div>

        {/* Category Tabs */}
        <div className="flex flex-wrap gap-1.5 pt-2 border-t border-slate-200">
          {(['KEASALAMAN', 'TAHFIDZ', 'KITAB', 'KITAB UMUM', 'LUGHOH'] as const).map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setCategory(cat)}
              className={`rounded-md px-3 py-1.5 text-xs font-semibold cursor-pointer ${
                category === cat
                  ? 'bg-[#D4A017] text-slate-950'
                  : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
              }`}
            >
              {cat}
            </button>
          ))}
        </div>
      </div>

      {/* Matrix Grid: Rows = Santri, Columns = Items for Selected Grade Level & Category */}
      <div className="rounded-lg border border-slate-200 bg-white overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between">
          <h3 className="text-sm font-bold text-slate-900">
            Matriks Penilaian {category} — Kelas {gradeLevel} ({subjectsInCat.length} Materi)
          </h3>
          <span className="text-xs text-slate-500">Predikat &amp; deskripsi dihitung otomatis saat disimpan</span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 uppercase">
              <tr>
                <th className="px-3 py-3 sticky left-0 bg-slate-50 z-10 min-w-[180px]">Nama Santri</th>
                {subjectsInCat.map((ps) => (
                  <th key={ps.id} className="px-2.5 py-3 text-center min-w-[115px]">
                    {ps.name}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {students.map((st) => (
                <tr key={st.id} className="hover:bg-slate-50">
                  <td className="px-3 py-2 sticky left-0 bg-white z-10 border-r border-slate-100">
                    <div className="font-semibold text-slate-900">{st.full_name}</div>
                    <div className="text-[11px] font-mono text-slate-400">
                      {st.nis} · {st.school_class_name}
                    </div>
                  </td>
                  {subjectsInCat.map((ps) => {
                    const key = `${st.id}:${ps.id}`;
                    const cell = scoresMap[key] || { score: 0, predicate: '-', description: '', status: 'draft' };
                    return (
                      <td key={ps.id} className="px-2 py-2 text-center">
                        <div className="flex items-center justify-center gap-1">
                          <input
                            type="number"
                            min={0}
                            max={100}
                            disabled={cell.status === 'locked'}
                            value={cell.score || ''}
                            onChange={(e) =>
                              setScoresMap({
                                ...scoresMap,
                                [key]: { ...cell, score: Number(e.target.value) },
                              })
                            }
                            className="w-16 rounded border border-slate-300 px-1.5 py-1 text-center font-mono text-xs disabled:bg-slate-100"
                          />
                          <span className="text-[11px] font-bold text-[#0B5D3B] w-4">{cell.predicate}</span>
                        </div>
                      </td>
                    );
                  })}
                </tr>
              ))}
              {students.length === 0 && (
                <tr>
                  <td colSpan={subjectsInCat.length + 1} className="px-4 py-8 text-center text-slate-400">
                    Tidak ada santri aktif pada tingkat kelas {gradeLevel}.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

// ============================================================================
// 3. PENILAIAN TAHFIDZ AL-QUR'AN
// ============================================================================
export function TahfidzView({
  activeYearId,
  activeSemesterId,
  notify,
}: AssessmentProps) {
  const [students, setStudents] = useState<Student[]>([]);
  const [targets, setTargets] = useState<Array<{ grade_level: number; target_juz: number; notes: string }>>([]);
  const [records, setRecords] = useState<Array<Record<string, unknown>>>([]);
  const [selectedStudentId, setSelectedStudentId] = useState<number>(0);

  const [form, setForm] = useState({
    initial_juz: 1,
    added_juz: 1,
    target_juz: 3,
    tasmi_semaan: 'Lulus Semaan Berkala',
    chosen_surah_score: 88,
    tajwid_score: 88,
    yanbua_score: 88,
    supervisor_note: '',
  });

  const load = () => {
    Promise.all([
      apiRequest<Student[]>('/api/students?status=Aktif'),
      apiRequest<{ targets: Array<{ grade_level: number; target_juz: number; notes: string }>; records: Array<Record<string, unknown>> }>(
        `/api/tahfidz?academicYearId=${activeYearId}&semesterId=${activeSemesterId}`
      ),
    ])
      .then(([st, th]) => {
        setStudents(st);
        setTargets(th.targets);
        setRecords(th.records);
        if (st.length > 0 && !selectedStudentId) {
          setSelectedStudentId(st[0].id);
        }
      })
      .catch(() => {});
  };

  useEffect(() => {
    load();
  }, [activeYearId, activeSemesterId]);

  useEffect(() => {
    if (!selectedStudentId) return;
    const rec = records.find((r) => Number(r.student_id) === selectedStudentId);
    const st = students.find((s) => s.id === selectedStudentId);
    const defaultTarget = targets.find((t) => t.grade_level === (st?.grade_level || 10))?.target_juz || 3;
    if (rec) {
      setForm({
        initial_juz: Number(rec.initial_juz),
        added_juz: Number(rec.added_juz),
        target_juz: Number(rec.target_juz),
        tasmi_semaan: String(rec.tasmi_semaan || 'Lulus Semaan Berkala'),
        chosen_surah_score: Number(rec.chosen_surah_score),
        tajwid_score: Number(rec.tajwid_score),
        yanbua_score: Number(rec.yanbua_score),
        supervisor_note: String(rec.supervisor_note || ''),
      });
    } else {
      setForm({
        initial_juz: 0,
        added_juz: 1,
        target_juz: defaultTarget,
        tasmi_semaan: 'Lulus Semaan Berkala',
        chosen_surah_score: 85,
        tajwid_score: 85,
        yanbua_score: 85,
        supervisor_note: '',
      });
    }
  }, [selectedStudentId, records]);

  const finalJuz = Math.round((form.initial_juz + form.added_juz) * 100) / 100;
  const pct = form.target_juz > 0 ? Math.min(100, Math.round((finalJuz / form.target_juz) * 100)) : 0;

  const activeRec = records.find((r) => Number(r.student_id) === selectedStudentId);
  let chartHistory: Array<{ bulan: string; juz: number }> = [];
  try {
    chartHistory = activeRec?.history_json ? JSON.parse(String(activeRec.history_json)) : [];
  } catch {
    chartHistory = [];
  }
  if (chartHistory.length === 0) {
    chartHistory = [
      { bulan: 'Jul', juz: form.initial_juz },
      { bulan: 'Agu', juz: Math.round((form.initial_juz + form.added_juz * 0.25) * 10) / 10 },
      { bulan: 'Sep', juz: Math.round((form.initial_juz + form.added_juz * 0.5) * 10) / 10 },
      { bulan: 'Okt', juz: Math.round((form.initial_juz + form.added_juz * 0.75) * 10) / 10 },
      { bulan: 'Nov', juz: Math.round((form.initial_juz + form.added_juz * 0.9) * 10) / 10 },
      { bulan: 'Des', juz: finalJuz },
    ];
  }

  async function handleSaveTahfidz() {
    if (!selectedStudentId) return;
    try {
      const res = await apiRequest<{ supervisor_note: string }>('/api/tahfidz/records', {
        method: 'POST',
        body: JSON.stringify({
          student_id: selectedStudentId,
          academic_year_id: activeYearId,
          semester_id: activeSemesterId,
          ...form,
        }),
      });
      setForm((prev) => ({ ...prev, supervisor_note: res.supervisor_note }));
      notify('success', 'Capaian Tahfidz Al-Qur\'an berhasil disimpan & disinkronkan ke Rapor.');
      load();
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Gagal menyimpan capaian tahfidz.');
    }
  }

  async function handleImportExcel(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const rows = await parseExcelFile(file);
      const res = await apiRequest<{ imported: number; errors: Array<{ row: number; message: string }> }>('/api/grades/import', {
        method: 'POST',
        body: JSON.stringify({ mode: 'tahfidz', academic_year_id: activeYearId, semester_id: activeSemesterId, rows }),
      });
      notify('success', `Impor tahfidz: ${res.imported} berhasil, ${res.errors.length} gagal.`);
      load();
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Gagal impor Excel.');
    } finally {
      e.target.value = '';
    }
  }

  return (
    <div className="space-y-5">
      <div className="rounded-lg border border-slate-200 bg-white p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <label className="text-xs font-semibold text-slate-700">Pilih Santri:</label>
          <select
            value={selectedStudentId}
            onChange={(e) => setSelectedStudentId(Number(e.target.value))}
            className="rounded-md border border-slate-300 px-3 py-2 text-xs font-semibold min-w-[240px]"
          >
            {students.map((s) => (
              <option key={s.id} value={s.id}>
                {s.full_name} ({s.school_class_name})
              </option>
            ))}
          </select>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => downloadOfficialTemplate('nilai_tahfidz')}
            className="inline-flex items-center gap-1 rounded-md border border-slate-300 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
          >
            <FileSpreadsheet className="h-3.5 w-3.5 text-emerald-700" />
            Template
          </button>
          <label className="inline-flex items-center gap-1 rounded-md border border-slate-300 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer">
            <Upload className="h-3.5 w-3.5 text-blue-600" />
            Impor Excel
            <input type="file" accept=".xlsx,.xls" onChange={handleImportExcel} className="hidden" />
          </label>
          <button
            type="button"
            onClick={() =>
              exportRowsToExcel(
                records.map((r) => ({
                  NIS: r.nis,
                  'Nama Santri': r.student_name,
                  Kelas: r.school_class_name,
                  'Juz Awal': r.initial_juz,
                  'Tambahan Juz': r.added_juz,
                  'Juz Akhir': r.final_juz,
                  'Target Juz': r.target_juz,
                  'Persentase (%)': r.achievement_pct,
                  'Tasmi Semaan': r.tasmi_semaan,
                  'Nilai Akhir': r.final_score,
                })),
                'Tahfidz',
                'Rekap_Tahfidz_MAPQ_Assalaam.xlsx'
              )
            }
            className="inline-flex items-center gap-1 rounded-md border border-slate-300 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
          >
            <Download className="h-3.5 w-3.5 text-emerald-700" />
            Ekspor
          </button>
          <button
            type="button"
            onClick={handleSaveTahfidz}
            className="inline-flex items-center gap-1 rounded-md bg-[#0B5D3B] px-4 py-2 text-xs font-semibold text-white hover:bg-[#074229] cursor-pointer"
          >
            <Save className="h-3.5 w-3.5" />
            Simpan Capaian Tahfidz
          </button>
        </div>
      </div>

      <div className="grid lg:grid-cols-12 gap-5">
        <div className="lg:col-span-7 rounded-lg border border-slate-200 bg-white p-5 space-y-4">
          <h3 className="text-sm font-bold text-slate-900">Input Hafalan, Tasmi &amp; Nilai Tahfidz</h3>

          <div className="grid sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Juz Awal Masuk / Semester</label>
              <input
                type="number"
                step="0.1"
                min={0}
                max={30}
                value={form.initial_juz}
                onChange={(e) => setForm({ ...form, initial_juz: Number(e.target.value) })}
                className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm font-mono"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Tambahan Hafalan (Juz)</label>
              <input
                type="number"
                step="0.1"
                min={0}
                max={30}
                value={form.added_juz}
                onChange={(e) => setForm({ ...form, added_juz: Number(e.target.value) })}
                className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm font-mono"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Target Hafalan Semester (Juz)</label>
              <input
                type="number"
                step="0.5"
                min={0.5}
                max={30}
                value={form.target_juz}
                onChange={(e) => setForm({ ...form, target_juz: Number(e.target.value) })}
                className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm font-mono"
              />
            </div>
          </div>

          <div className="grid grid-cols-3 gap-3 rounded-md border border-emerald-200 bg-emerald-50 p-3 text-center">
            <div>
              <p className="text-[11px] text-slate-600">Hafalan Akhir Semester</p>
              <p className="font-mono text-lg font-bold text-[#0B5D3B] tabular-nums">{finalJuz} Juz</p>
            </div>
            <div>
              <p className="text-[11px] text-slate-600">Persentase Pencapaian</p>
              <p className="font-mono text-lg font-bold text-[#0B5D3B] tabular-nums">{pct}%</p>
            </div>
            <div>
              <p className="text-[11px] text-slate-600">Status Target</p>
              <p className="text-xs font-bold text-slate-900 mt-1">
                {pct >= 100 ? 'Melampaui Target' : pct >= 75 ? 'Tercapai Baik' : 'Dalam Pembinaan'}
              </p>
            </div>
          </div>

          <div className="grid sm:grid-cols-2 gap-3">
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-slate-700 mb-1">Tasmi / Semaan Capaian</label>
              <input
                type="text"
                value={form.tasmi_semaan}
                onChange={(e) => setForm({ ...form, tasmi_semaan: e.target.value })}
                className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Nilai Surat-Surat Pilihan</label>
              <input
                type="number"
                min={0}
                max={100}
                value={form.chosen_surah_score}
                onChange={(e) => setForm({ ...form, chosen_surah_score: Number(e.target.value) })}
                className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm font-mono"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Nilai Tajwid &amp; Yanbu&apos;a</label>
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="number"
                  min={0}
                  max={100}
                  value={form.tajwid_score}
                  onChange={(e) => setForm({ ...form, tajwid_score: Number(e.target.value) })}
                  className="w-full rounded-md border border-slate-300 px-2.5 py-2 text-sm font-mono"
                  title="Tajwid"
                />
                <input
                  type="number"
                  min={0}
                  max={100}
                  value={form.yanbua_score}
                  onChange={(e) => setForm({ ...form, yanbua_score: Number(e.target.value) })}
                  className="w-full rounded-md border border-slate-300 px-2.5 py-2 text-sm font-mono"
                  title="Yanbu'a / Binnadzor"
                />
              </div>
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Catatan Pembimbing Tahfidz (Otomatis dari Nilai · Dapat Diedit)
            </label>
            <textarea
              rows={2}
              value={form.supervisor_note}
              onChange={(e) => setForm({ ...form, supervisor_note: e.target.value })}
              placeholder="Kosongkan agar dibuatkan otomatis saat disimpan"
              className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
        </div>

        {/* Grafik Perkembangan Hafalan Santri */}
        <div className="lg:col-span-5 rounded-lg border border-slate-200 bg-white p-5 flex flex-col justify-between">
          <div>
            <h3 className="text-sm font-bold text-slate-900">Grafik Perkembangan Hafalan Santri</h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Grafik progres bulanan ini otomatis dicantumkan pada lembar Rapor Tahfidz santri.
            </p>
          </div>
          <div className="h-64 my-4">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={chartHistory}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                <XAxis dataKey="bulan" tick={{ fontSize: 12 }} />
                <YAxis tick={{ fontSize: 12 }} />
                <Tooltip />
                <Bar dataKey="juz" name="Jumlah Juz" fill="#0B5D3B" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
          <div className="rounded-md border border-slate-200 bg-slate-50 p-3 text-xs text-slate-600">
            Target Semester Kelas: {targets.map((t) => `Kelas ${t.grade_level}: ${t.target_juz} Juz`).join(' · ')}
          </div>
        </div>
      </div>
    </div>
  );
}

// ============================================================================
// 4. PENILAIAN IBADAH & AKHLAK (SKALA 1-4)
// ============================================================================
export function WorshipCharacterView({ activeYearId, activeSemesterId, notify }: AssessmentProps) {
  const [students, setStudents] = useState<Student[]>([]);
  const [selectedStudentId, setSelectedStudentId] = useState<number>(0);
  const [worshipScores, setWorshipScores] = useState<Record<string, number>>({});
  const [characterScores, setCharacterScores] = useState<Record<string, number>>({});
  const [worshipDesc, setWorshipDesc] = useState('');
  const [characterDesc, setCharacterDesc] = useState('');

  const [allWorship, setAllWorship] = useState<Array<Record<string, unknown>>>([]);
  const [allChar, setAllChar] = useState<Array<Record<string, unknown>>>([]);

  const load = () => {
    Promise.all([
      apiRequest<Student[]>('/api/students?status=Aktif'),
      apiRequest<{ worship: Array<Record<string, unknown>>; character: Array<Record<string, unknown>> }>(
        `/api/worship-character?academicYearId=${activeYearId}&semesterId=${activeSemesterId}`
      ),
    ])
      .then(([st, wc]) => {
        setStudents(st);
        setAllWorship(wc.worship);
        setAllChar(wc.character);
        if (st.length > 0 && !selectedStudentId) setSelectedStudentId(st[0].id);
      })
      .catch(() => {});
  };

  useEffect(() => {
    load();
  }, [activeYearId, activeSemesterId]);

  useEffect(() => {
    if (!selectedStudentId) return;
    const w = allWorship.find((x) => Number(x.student_id) === selectedStudentId);
    const c = allChar.find((x) => Number(x.student_id) === selectedStudentId);

    const wInit: Record<string, number> = {};
    const wParsed = w?.scores_json ? JSON.parse(String(w.scores_json)) : {};
    WORSHIP_ITEMS.forEach((k) => (wInit[k] = Number(wParsed[k] || 3)));
    setWorshipScores(wInit);
    setWorshipDesc(String(w?.description || ''));

    const cInit: Record<string, number> = {};
    const cParsed = c?.scores_json ? JSON.parse(String(c.scores_json)) : {};
    ADAB_ITEMS.forEach((k) => (cInit[k] = Number(cParsed[k] || 3)));
    setCharacterScores(cInit);
    setCharacterDesc(String(c?.description || ''));
  }, [selectedStudentId, allWorship, allChar]);

  async function handleSave() {
    if (!selectedStudentId) return;
    try {
      const res = await apiRequest<{
        worship: { description: string };
        character: { description: string };
      }>('/api/worship-character', {
        method: 'POST',
        body: JSON.stringify({
          student_id: selectedStudentId,
          academic_year_id: activeYearId,
          semester_id: activeSemesterId,
          worship_scores: worshipScores,
          worship_description: worshipDesc,
          character_scores: characterScores,
          character_description: characterDesc,
        }),
      });
      setWorshipDesc(res.worship.description);
      setCharacterDesc(res.character.description);
      notify('success', 'Penilaian Ibadah & Akhlakul Karimah berhasil disimpan.');
      load();
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Gagal menyimpan penilaian ibadah & akhlak.');
    }
  }

  return (
    <div className="space-y-4">
      <div className="rounded-lg border border-slate-200 bg-white p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <label className="text-xs font-semibold text-slate-700">Pilih Santri:</label>
          <select
            value={selectedStudentId}
            onChange={(e) => setSelectedStudentId(Number(e.target.value))}
            className="rounded-md border border-slate-300 px-3 py-2 text-xs font-semibold min-w-[250px]"
          >
            {students.map((s) => (
              <option key={s.id} value={s.id}>
                {s.full_name} ({s.school_class_name})
              </option>
            ))}
          </select>
        </div>
        <div className="flex items-center gap-3">
          <span className="text-xs text-slate-500">Skala: 1 Perlu Pembinaan · 2 Berkembang · 3 Baik · 4 Sangat Baik</span>
          <button
            type="button"
            onClick={handleSave}
            className="inline-flex items-center gap-1.5 rounded-md bg-[#0B5D3B] px-4 py-2 text-xs font-semibold text-white hover:bg-[#074229] cursor-pointer"
          >
            <Save className="h-3.5 w-3.5" />
            Simpan Ibadah &amp; Akhlak
          </button>
        </div>
      </div>

      <div className="grid lg:grid-cols-2 gap-5">
        {/* 1. Sikap Spiritual */}
        <div className="rounded-lg border border-slate-200 bg-white p-5 space-y-4">
          <h3 className="text-sm font-bold text-[#0B5D3B]">1. Sikap Spiritual (7 Aspek Ibadah)</h3>
          <div className="divide-y divide-slate-100">
            {WORSHIP_ITEMS.map((item, idx) => (
              <div key={item} className="flex items-center justify-between gap-3 py-2 text-xs">
                <span className="text-slate-800">
                  {String.fromCharCode(97 + idx)}. {item}
                </span>
                <select
                  value={worshipScores[item] || 3}
                  onChange={(e) => setWorshipScores({ ...worshipScores, [item]: Number(e.target.value) })}
                  className="rounded border border-slate-300 px-2.5 py-1 text-xs font-medium"
                >
                  {[1, 2, 3, 4].map((v) => (
                    <option key={v} value={v}>
                      {SCALE_LABELS[v]}
                    </option>
                  ))}
                </select>
              </div>
            ))}
          </div>
          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="text-xs font-semibold text-slate-700">Deskripsi Sikap Spiritual (Otomatis / Edit Wali Kelas)</label>
              <button
                type="button"
                onClick={() => setWorshipDesc('')}
                className="inline-flex items-center gap-1 text-[11px] text-[#2563EB] hover:underline cursor-pointer"
              >
                <Sparkles className="h-3 w-3" />
                Regenerasi Otomatis
              </button>
            </div>
            <textarea
              rows={2}
              value={worshipDesc}
              onChange={(e) => setWorshipDesc(e.target.value)}
              placeholder="Kosongkan untuk mengisi deskripsi otomatis saat disimpan"
              className="w-full rounded-md border border-slate-300 px-3 py-2 text-xs"
            />
          </div>
        </div>

        {/* 2. Adab / Akhlakul Karimah */}
        <div className="rounded-lg border border-slate-200 bg-white p-5 space-y-4">
          <h3 className="text-sm font-bold text-[#0B5D3B]">2. Adab / Akhlakul Karimah (17 Aspek)</h3>
          <div className="divide-y divide-slate-100 max-h-[380px] overflow-y-auto pr-1">
            {ADAB_ITEMS.map((item, idx) => (
              <div key={item} className="flex items-center justify-between gap-3 py-2 text-xs">
                <span className="text-slate-800">
                  {String.fromCharCode(97 + idx)}. {item}
                </span>
                <select
                  value={characterScores[item] || 3}
                  onChange={(e) => setCharacterScores({ ...characterScores, [item]: Number(e.target.value) })}
                  className="rounded border border-slate-300 px-2.5 py-1 text-xs font-medium"
                >
                  {[1, 2, 3, 4].map((v) => (
                    <option key={v} value={v}>
                      {SCALE_LABELS[v]}
                    </option>
                  ))}
                </select>
              </div>
            ))}
          </div>
          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="text-xs font-semibold text-slate-700">Deskripsi Akhlakul Karimah (Otomatis / Edit Wali Kelas)</label>
              <button
                type="button"
                onClick={() => setCharacterDesc('')}
                className="inline-flex items-center gap-1 text-[11px] text-[#2563EB] hover:underline cursor-pointer"
              >
                <Sparkles className="h-3 w-3" />
                Regenerasi Otomatis
              </button>
            </div>
            <textarea
              rows={2}
              value={characterDesc}
              onChange={(e) => setCharacterDesc(e.target.value)}
              placeholder="Kosongkan untuk mengisi deskripsi otomatis saat disimpan"
              className="w-full rounded-md border border-slate-300 px-3 py-2 text-xs"
            />
          </div>
        </div>
      </div>
    </div>
  );
}

// ============================================================================
// 5. PENILAIAN BAHASA (OTOMATIS MENGAMBIL DARI LUGHOH)
// ============================================================================
export function LanguageView({ activeYearId, activeSemesterId, notify }: AssessmentProps) {
  const [students, setStudents] = useState<Student[]>([]);
  const [rows, setRows] = useState<Array<Record<string, unknown>>>([]);
  const [inputs, setInputs] = useState<Record<number, { mufradat: number; comm: number; desc: string }>>({});

  const load = () => {
    Promise.all([
      apiRequest<Student[]>('/api/students?status=Aktif'),
      apiRequest<Array<Record<string, unknown>>>(`/api/language?academicYearId=${activeYearId}&semesterId=${activeSemesterId}`),
    ])
      .then(([st, lg]) => {
        setStudents(st);
        setRows(lg);
        const map: typeof inputs = {};
        for (const r of lg) {
          map[Number(r.student_id)] = {
            mufradat: Number(r.mufradat_score),
            comm: Number(r.daily_comm_score),
            desc: String(r.description || ''),
          };
        }
        setInputs(map);
      })
      .catch(() => {});
  };

  useEffect(() => {
    load();
  }, [activeYearId, activeSemesterId]);

  async function saveStudentLang(stId: number) {
    const cur = inputs[stId] || { mufradat: 85, comm: 85, desc: '' };
    try {
      await apiRequest('/api/language', {
        method: 'POST',
        body: JSON.stringify({
          student_id: stId,
          academic_year_id: activeYearId,
          semester_id: activeSemesterId,
          mufradat_score: cur.mufradat,
          daily_comm_score: cur.comm,
          description: cur.desc,
        }),
      });
      notify('success', 'Penilaian Bahasa Arab (terhubung otomatis dengan nilai Lughoh) berhasil disimpan.');
      load();
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Gagal menyimpan nilai bahasa.');
    }
  }

  return (
    <div className="space-y-4">
      <div className="rounded-lg border border-slate-200 bg-white p-4">
        <h2 className="text-sm font-bold text-slate-900">Penilaian Bahasa Arab &amp; Lughoh</h2>
        <p className="text-xs text-slate-500 mt-0.5">
          Nilai Bahasa Arab secara otomatis mengambil rata-rata dari modul Lughoh (BAB 1–50) lalu digabungkan dengan Mufradat/Vocabulary dan Praktik Komunikasi Sehari-hari.
        </p>
      </div>

      <div className="rounded-lg border border-slate-200 bg-white overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 uppercase">
              <tr>
                <th className="px-3 py-3">Santri</th>
                <th className="px-3 py-3">Kelas</th>
                <th className="px-3 py-3">Nilai Lughoh (Otomatis)</th>
                <th className="px-3 py-3">Mufradat / Vocabulary</th>
                <th className="px-3 py-3">Praktik Komunikasi</th>
                <th className="px-3 py-3">Nilai Akhir</th>
                <th className="px-3 py-3">Predikat</th>
                <th className="px-3 py-3 text-right">Simpan</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {students.map((st) => {
                const r = rows.find((x) => Number(x.student_id) === st.id);
                const cur = inputs[st.id] || { mufradat: 85, comm: 85, desc: '' };
                return (
                  <tr key={st.id} className="hover:bg-slate-50">
                    <td className="px-3 py-2.5 font-semibold text-slate-900">{st.full_name}</td>
                    <td className="px-3 py-2.5">{st.school_class_name}</td>
                    <td className="px-3 py-2.5 font-mono font-bold text-[#0B5D3B]">{Number(r?.lughoh_avg_score || 0)}</td>
                    <td className="px-3 py-2.5">
                      <input
                        type="number"
                        min={0}
                        max={100}
                        value={cur.mufradat}
                        onChange={(e) => setInputs({ ...inputs, [st.id]: { ...cur, mufradat: Number(e.target.value) } })}
                        className="w-20 rounded border border-slate-300 px-2 py-1 font-mono"
                      />
                    </td>
                    <td className="px-3 py-2.5">
                      <input
                        type="number"
                        min={0}
                        max={100}
                        value={cur.comm}
                        onChange={(e) => setInputs({ ...inputs, [st.id]: { ...cur, comm: Number(e.target.value) } })}
                        className="w-20 rounded border border-slate-300 px-2 py-1 font-mono"
                      />
                    </td>
                    <td className="px-3 py-2.5 font-mono font-bold">{Number(r?.final_score || 0)}</td>
                    <td className="px-3 py-2.5 font-bold">{String(r?.predicate || '-')}</td>
                    <td className="px-3 py-2.5 text-right">
                      <button
                        type="button"
                        onClick={() => saveStudentLang(st.id)}
                        className="rounded bg-[#2563EB] px-3 py-1 text-[11px] font-semibold text-white hover:bg-[#1D4ED8] cursor-pointer"
                      >
                        Simpan
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

// ============================================================================
// 6. KEDISIPLINAN & KEHIDUPAN ASRAMA
// ============================================================================
export function DisciplineDormitoryView({ activeYearId, activeSemesterId, notify }: AssessmentProps) {
  const [students, setStudents] = useState<Student[]>([]);
  const [records, setRecords] = useState<Array<Record<string, unknown>>>([]);
  const [selectedStudentId, setSelectedStudentId] = useState<number>(0);

  const [discScores, setDiscScores] = useState<Record<string, number>>({});
  const [envScores, setEnvScores] = useState<Record<string, number>>({});
  const [socScores, setSocScores] = useState<Record<string, number>>({});
  const [note, setNote] = useState('');

  const load = () => {
    Promise.all([
      apiRequest<Student[]>('/api/students?status=Aktif'),
      apiRequest<Array<Record<string, unknown>>>(`/api/discipline?academicYearId=${activeYearId}&semesterId=${activeSemesterId}`),
    ])
      .then(([st, dr]) => {
        setStudents(st);
        setRecords(dr);
        if (st.length > 0 && !selectedStudentId) setSelectedStudentId(st[0].id);
      })
      .catch(() => {});
  };

  useEffect(() => {
    load();
  }, [activeYearId, activeSemesterId]);

  useEffect(() => {
    if (!selectedStudentId) return;
    const r = records.find((x) => Number(x.student_id) === selectedStudentId);
    const dParsed = r?.discipline_json ? JSON.parse(String(r.discipline_json)) : {};
    const eParsed = r?.environment_json ? JSON.parse(String(r.environment_json)) : {};
    const sParsed = r?.social_json ? JSON.parse(String(r.social_json)) : {};

    const dInit: Record<string, number> = {};
    DISCIPLINE_ITEMS.forEach((k) => (dInit[k] = Number(dParsed[k] || 3)));
    const eInit: Record<string, number> = {};
    ENV_ITEMS.forEach((k) => (eInit[k] = Number(eParsed[k] || 4)));
    const sInit: Record<string, number> = {};
    SOCIAL_ITEMS.forEach((k) => (sInit[k] = Number(sParsed[k] || 4)));

    setDiscScores(dInit);
    setEnvScores(eInit);
    setSocScores(sInit);
    setNote(String(r?.supervisor_note || ''));
  }, [selectedStudentId, records]);

  async function handleSave() {
    if (!selectedStudentId) return;
    try {
      const res = await apiRequest<{ supervisor_note: string }>('/api/discipline', {
        method: 'POST',
        body: JSON.stringify({
          student_id: selectedStudentId,
          academic_year_id: activeYearId,
          semester_id: activeSemesterId,
          discipline_json: discScores,
          environment_json: envScores,
          social_json: socScores,
          supervisor_note: note,
        }),
      });
      setNote(res.supervisor_note);
      notify('success', 'Penilaian Kedisiplinan & Kehidupan Asrama berhasil disimpan.');
      load();
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Gagal menyimpan penilaian asrama.');
    }
  }

  return (
    <div className="space-y-4">
      <div className="rounded-lg border border-slate-200 bg-white p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <label className="text-xs font-semibold text-slate-700">Pilih Santri:</label>
          <select
            value={selectedStudentId}
            onChange={(e) => setSelectedStudentId(Number(e.target.value))}
            className="rounded-md border border-slate-300 px-3 py-2 text-xs font-semibold min-w-[250px]"
          >
            {students.map((s) => (
              <option key={s.id} value={s.id}>
                {s.full_name} ({s.pesantren_class_name})
              </option>
            ))}
          </select>
        </div>
        <button
          type="button"
          onClick={handleSave}
          className="inline-flex items-center gap-1.5 rounded-md bg-[#0B5D3B] px-4 py-2 text-xs font-semibold text-white hover:bg-[#074229] cursor-pointer"
        >
          <Save className="h-3.5 w-3.5" />
          Simpan Kedisiplinan Asrama
        </button>
      </div>

      <div className="grid lg:grid-cols-2 gap-5">
        <div className="rounded-lg border border-slate-200 bg-white p-5 space-y-3">
          <h3 className="text-sm font-bold text-[#0B5D3B]">1. Kedisiplinan &amp; Kemandirian Asrama (14 Aspek)</h3>
          <div className="divide-y divide-slate-100 max-h-[420px] overflow-y-auto pr-1">
            {DISCIPLINE_ITEMS.map((item) => (
              <div key={item} className="flex items-center justify-between gap-3 py-2 text-xs">
                <span className="text-slate-800">{item}</span>
                <select
                  value={discScores[item] || 3}
                  onChange={(e) => setDiscScores({ ...discScores, [item]: Number(e.target.value) })}
                  className="rounded border border-slate-300 px-2 py-1 text-xs"
                >
                  {[1, 2, 3, 4].map((v) => (
                    <option key={v} value={v}>
                      {SCALE_LABELS[v]}
                    </option>
                  ))}
                </select>
              </div>
            ))}
          </div>
        </div>

        <div className="space-y-4">
          <div className="rounded-lg border border-slate-200 bg-white p-5 space-y-3">
            <h3 className="text-sm font-bold text-[#0B5D3B]">2. Peduli Lingkungan</h3>
            {ENV_ITEMS.map((item) => (
              <div key={item} className="flex items-center justify-between gap-3 py-1.5 text-xs">
                <span className="text-slate-800">{item}</span>
                <select
                  value={envScores[item] || 4}
                  onChange={(e) => setEnvScores({ ...envScores, [item]: Number(e.target.value) })}
                  className="rounded border border-slate-300 px-2 py-1 text-xs"
                >
                  {[1, 2, 3, 4].map((v) => (
                    <option key={v} value={v}>
                      {SCALE_LABELS[v]}
                    </option>
                  ))}
                </select>
              </div>
            ))}
          </div>

          <div className="rounded-lg border border-slate-200 bg-white p-5 space-y-3">
            <h3 className="text-sm font-bold text-[#0B5D3B]">3. Sikap Sosial</h3>
            {SOCIAL_ITEMS.map((item) => (
              <div key={item} className="flex items-center justify-between gap-3 py-1.5 text-xs">
                <span className="text-slate-800">{item}</span>
                <select
                  value={socScores[item] || 4}
                  onChange={(e) => setSocScores({ ...socScores, [item]: Number(e.target.value) })}
                  className="rounded border border-slate-300 px-2 py-1 text-xs"
                >
                  {[1, 2, 3, 4].map((v) => (
                    <option key={v} value={v}>
                      {SCALE_LABELS[v]}
                    </option>
                  ))}
                </select>
              </div>
            ))}
          </div>

          <div className="rounded-lg border border-slate-200 bg-white p-5 space-y-2">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-[#0B5D3B]">4. Catatan Guru / Pembimbing Asrama</h3>
              <button
                type="button"
                onClick={() => setNote('')}
                className="text-[11px] text-[#2563EB] hover:underline cursor-pointer"
              >
                Buat Otomatis
              </button>
            </div>
            <textarea
              rows={3}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Kosongkan agar otomatis dibuat dari capaian kedisiplinan santri"
              className="w-full rounded-md border border-slate-300 px-3 py-2 text-xs"
            />
          </div>
        </div>
      </div>
    </div>
  );
}

// ============================================================================
// 7. PANEL WALI KELAS (ABSENSI, CATATAN & MONITORING LENGKAP)
// ============================================================================
export function HomeroomView({ master, activeYearId, activeSemesterId, notify }: AssessmentProps) {
  const [classId, setClassId] = useState<string>('');
  const [students, setStudents] = useState<Student[]>([]);
  const [attendanceMap, setAttendanceMap] = useState<Record<number, { sick: number; permission: number; absent: number }>>({});
  const [notesMap, setNotesMap] = useState<Record<number, { homeroom_note: string; development_note: string; promotion_decision: string }>>({});
  const [reportMap, setReportMap] = useState<Record<number, { overall_average: number; status: string }>>({});

  const load = () => {
    const stUrl = classId ? `/api/students?status=Aktif&classId=${classId}` : '/api/students?status=Aktif';
    Promise.all([
      apiRequest<Student[]>(stUrl),
      apiRequest<{
        attendance: Array<Record<string, unknown>>;
        notes: Array<Record<string, unknown>>;
        reportCards: Array<Record<string, unknown>>;
      }>(`/api/homeroom?academicYearId=${activeYearId}&semesterId=${activeSemesterId}`),
    ])
      .then(([st, hr]) => {
        setStudents(st);
        const aMap: typeof attendanceMap = {};
        for (const a of hr.attendance) {
          aMap[Number(a.student_id)] = {
            sick: Number(a.sick),
            permission: Number(a.permission),
            absent: Number(a.absent),
          };
        }
        setAttendanceMap(aMap);

        const nMap: typeof notesMap = {};
        for (const n of hr.notes) {
          nMap[Number(n.student_id)] = {
            homeroom_note: String(n.homeroom_note || ''),
            development_note: String(n.development_note || ''),
            promotion_decision: String(n.promotion_decision || 'Naik / Lanjut ke Semester Berikutnya'),
          };
        }
        setNotesMap(nMap);

        const rMap: typeof reportMap = {};
        for (const r of hr.reportCards) {
          rMap[Number(r.student_id)] = {
            overall_average: Number(r.overall_average),
            status: String(r.status),
          };
        }
        setReportMap(rMap);
      })
      .catch(() => {});
  };

  useEffect(() => {
    load();
  }, [classId, activeYearId, activeSemesterId]);

  async function saveRow(sid: number) {
    const att = attendanceMap[sid] || { sick: 0, permission: 0, absent: 0 };
    const note = notesMap[sid] || {
      homeroom_note: '',
      development_note: '',
      promotion_decision: 'Naik / Lanjut ke Semester Berikutnya',
    };
    try {
      await apiRequest('/api/homeroom/save', {
        method: 'POST',
        body: JSON.stringify({
          student_id: sid,
          academic_year_id: activeYearId,
          semester_id: activeSemesterId,
          ...att,
          ...note,
        }),
      });
      notify('success', 'Absensi & catatan wali kelas berhasil disimpan.');
      load();
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Gagal menyimpan data wali kelas.');
    }
  }

  async function submitClassToAdmin() {
    if (students.length === 0) return;
    try {
      await apiRequest('/api/rapor/workflow', {
        method: 'POST',
        body: JSON.stringify({
          studentIds: students.map((s) => s.id),
          academic_year_id: activeYearId,
          semester_id: activeSemesterId,
          targetStatus: 'Diperiksa Wali Kelas',
        }),
      });
      notify('success', `${students.length} rapor santri ditandai telah diperiksa Wali Kelas.`);
      load();
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Gagal memperbarui status.');
    }
  }

  return (
    <div className="space-y-4">
      <div className="rounded-lg border border-slate-200 bg-white p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <label className="text-xs font-semibold text-slate-700">Pilih Kelas Perwalian:</label>
          <select
            value={classId}
            onChange={(e) => setClassId(e.target.value)}
            className="rounded-md border border-slate-300 px-3 py-2 text-xs font-semibold"
          >
            <option value="">Semua Kelas</option>
            {master?.classes.filter((c) => c.type === 'sekolah').map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </div>

        <button
          type="button"
          onClick={submitClassToAdmin}
          className="inline-flex items-center gap-1.5 rounded-md bg-[#0B5D3B] px-4 py-2 text-xs font-semibold text-white hover:bg-[#074229] cursor-pointer"
        >
          <Send className="h-3.5 w-3.5" />
          Selesai Periksa Wali Kelas
        </button>
      </div>

      <div className="rounded-lg border border-slate-200 bg-white overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 uppercase">
              <tr>
                <th className="px-3 py-3">Santri</th>
                <th className="px-3 py-3 text-center">Rata2</th>
                <th className="px-2 py-3 w-16 text-center">Sakit</th>
                <th className="px-2 py-3 w-16 text-center">Izin</th>
                <th className="px-2 py-3 w-16 text-center">Alpa</th>
                <th className="px-3 py-3">Catatan Wali Kelas (Otomatis/Edit)</th>
                <th className="px-3 py-3">Keputusan</th>
                <th className="px-3 py-3 text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {students.map((st) => {
                const att = attendanceMap[st.id] || { sick: 0, permission: 0, absent: 0 };
                const note = notesMap[st.id] || {
                  homeroom_note: '',
                  development_note: '',
                  promotion_decision: 'Naik / Lanjut ke Semester Berikutnya',
                };
                const rep = reportMap[st.id];
                return (
                  <tr key={st.id} className="hover:bg-slate-50">
                    <td className="px-3 py-2.5">
                      <div className="font-semibold text-slate-900">{st.full_name}</div>
                      <div className="text-[11px] text-slate-400">
                        {st.school_class_name} · {rep?.status || 'Draft'}
                      </div>
                    </td>
                    <td className="px-3 py-2.5 text-center font-mono font-bold text-[#0B5D3B]">
                      {rep?.overall_average || 0}
                    </td>
                    <td className="px-2 py-2.5 text-center">
                      <input
                        type="number"
                        min={0}
                        value={att.sick}
                        onChange={(e) =>
                          setAttendanceMap({ ...attendanceMap, [st.id]: { ...att, sick: Number(e.target.value) } })
                        }
                        className="w-12 rounded border border-slate-300 px-1.5 py-1 text-center font-mono"
                      />
                    </td>
                    <td className="px-2 py-2.5 text-center">
                      <input
                        type="number"
                        min={0}
                        value={att.permission}
                        onChange={(e) =>
                          setAttendanceMap({ ...attendanceMap, [st.id]: { ...att, permission: Number(e.target.value) } })
                        }
                        className="w-12 rounded border border-slate-300 px-1.5 py-1 text-center font-mono"
                      />
                    </td>
                    <td className="px-2 py-2.5 text-center">
                      <input
                        type="number"
                        min={0}
                        value={att.absent}
                        onChange={(e) =>
                          setAttendanceMap({ ...attendanceMap, [st.id]: { ...att, absent: Number(e.target.value) } })
                        }
                        className="w-12 rounded border border-slate-300 px-1.5 py-1 text-center font-mono"
                      />
                    </td>
                    <td className="px-3 py-2.5">
                      <input
                        type="text"
                        value={note.homeroom_note}
                        placeholder="Kosongkan untuk catatan otomatis"
                        onChange={(e) =>
                          setNotesMap({ ...notesMap, [st.id]: { ...note, homeroom_note: e.target.value } })
                        }
                        className="w-full min-w-[200px] rounded border border-slate-300 px-2 py-1 text-xs"
                      />
                    </td>
                    <td className="px-3 py-2.5">
                      <select
                        value={note.promotion_decision}
                        onChange={(e) =>
                          setNotesMap({ ...notesMap, [st.id]: { ...note, promotion_decision: e.target.value } })
                        }
                        className="rounded border border-slate-300 px-2 py-1 text-xs"
                      >
                        <option value="Naik / Lanjut ke Semester Berikutnya">Naik / Lanjut Semester</option>
                        <option value="Lulus dari MA-PPQ Assalaam">Lulus</option>
                        <option value="Tinggal Kelas / Perlu Pembinaan">Perlu Pembinaan</option>
                      </select>
                    </td>
                    <td className="px-3 py-2.5 text-right">
                      <button
                        type="button"
                        onClick={() => saveRow(st.id)}
                        className="rounded bg-[#2563EB] px-3 py-1 text-[11px] font-semibold text-white hover:bg-[#1D4ED8] cursor-pointer"
                      >
                        Simpan
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
