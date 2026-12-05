import { useEffect, useState, type ChangeEvent, type FormEvent } from 'react';
import {
  Bell,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Download,
  Eye,
  FileDown,
  FileSpreadsheet,
  Lock,
  Plus,
  Printer,
  Save,
  Send,
  Unlock,
  Upload,
} from 'lucide-react';
import type { MasterDataBundle, ReportSettings, Student, Subject, UserProfile } from '../types';
import { apiRequest, resolveAssetUrl } from '../utils/api';
import { downloadOfficialTemplate, exportRowsToExcel, parseExcelFile } from '../utils/excel';
import { generateRaporPdf, type RaporPrintResponse } from '../utils/pdfRapor';

interface RaporProps {
  user: UserProfile;
  master: MasterDataBundle | null;
  activeYearId: number;
  activeSemesterId: number;
  onRefreshMaster: () => void;
  notify: (type: 'success' | 'error' | 'info', text: string) => void;
}

// ============================================================================
// 1. EKSTRAKURIKULER (MUHADHARAH, SENI & BUDAYA, WAJIB SEMUA PESERTA)
// ============================================================================
export function EkstraView({ activeYearId, activeSemesterId, notify }: RaporProps) {
  const [activities, setActivities] = useState<Array<{ id: number; name: string; mandatory_all: number; schedule: string }>>([]);
  const [scores, setScores] = useState<Array<Record<string, unknown>>>([]);
  const [students, setStudents] = useState<Student[]>([]);
  const [selectedId, setSelectedId] = useState<number>(0);
  const [inputs, setInputs] = useState<Record<number, number>>({});
  const [newName, setNewName] = useState('');

  const load = () => {
    Promise.all([
      apiRequest<{ activities: typeof activities; scores: Array<Record<string, unknown>> }>(
        `/api/extracurriculars?academicYearId=${activeYearId}&semesterId=${activeSemesterId}`
      ),
      apiRequest<Student[]>('/api/students?status=Aktif'),
    ])
      .then(([ex, st]) => {
        setActivities(ex.activities);
        setScores(ex.scores);
        setStudents(st);
        if (ex.activities.length > 0 && !selectedId) setSelectedId(ex.activities[0].id);
      })
      .catch(() => {});
  };

  useEffect(() => {
    load();
  }, [activeYearId, activeSemesterId]);

  useEffect(() => {
    const map: Record<number, number> = {};
    scores
      .filter((s) => Number(s.extracurricular_id) === selectedId)
      .forEach((s) => {
        map[Number(s.student_id)] = Number(s.score);
      });
    setInputs(map);
  }, [selectedId, scores]);

  const currentAct = activities.find((a) => a.id === selectedId);

  async function toggleMandatory() {
    if (!currentAct) return;
    try {
      await apiRequest(`/api/extracurriculars/${currentAct.id}`, {
        method: 'PUT',
        body: JSON.stringify({
          ...currentAct,
          mandatory_all: currentAct.mandatory_all === 1 ? false : true,
        }),
      });
      notify('success', 'Status wajib semua peserta diperbarui.');
      load();
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Gagal memperbarui status wajib.');
    }
  }

  async function handleAddActivity(e: FormEvent) {
    e.preventDefault();
    if (!newName.trim()) return;
    try {
      await apiRequest('/api/extracurriculars', {
        method: 'POST',
        body: JSON.stringify({ name: newName.trim(), mandatory_all: true }),
      });
      setNewName('');
      notify('success', 'Ekstrakurikuler baru ditambahkan.');
      load();
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Gagal menambah ekstra.');
    }
  }

  async function handleSaveScores() {
    const entries = students.map((st) => ({
      student_id: st.id,
      score: inputs[st.id] ?? 85,
    }));
    try {
      await apiRequest('/api/extracurricular-scores', {
        method: 'POST',
        body: JSON.stringify({
          extracurricular_id: selectedId,
          academic_year_id: activeYearId,
          semester_id: activeSemesterId,
          entries,
        }),
      });
      notify('success', 'Nilai, predikat, dan deskripsi otomatis ekstrakurikuler berhasil disimpan.');
      load();
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Gagal menyimpan nilai ekstra.');
    }
  }

  async function handleImportExcel(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const rows = await parseExcelFile(file);
      const res = await apiRequest<{ imported: number; errors: Array<{ row: number; message: string }> }>('/api/grades/import', {
        method: 'POST',
        body: JSON.stringify({ mode: 'ekstra', academic_year_id: activeYearId, semester_id: activeSemesterId, rows }),
      });
      notify('success', `Impor ekstra: ${res.imported} berhasil, ${res.errors.length} gagal.`);
      load();
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Gagal impor Excel.');
    } finally {
      e.target.value = '';
    }
  }

  return (
    <div className="space-y-4">
      <div className="rounded-lg border border-slate-200 bg-white p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <select
            value={selectedId}
            onChange={(e) => setSelectedId(Number(e.target.value))}
            className="rounded-md border border-slate-300 px-3 py-2 text-xs font-semibold"
          >
            {activities.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name} ({a.mandatory_all ? 'Wajib Semua Santri' : 'Pilihan'})
              </option>
            ))}
          </select>

          {currentAct && (
            <button
              type="button"
              onClick={toggleMandatory}
              className={`rounded-md border px-3 py-2 text-xs font-semibold cursor-pointer ${
                currentAct.mandatory_all
                  ? 'border-emerald-300 bg-emerald-50 text-[#0B5D3B]'
                  : 'border-slate-300 bg-white text-slate-700'
              }`}
            >
              {currentAct.mandatory_all ? 'Wajib Semua Peserta: Aktif' : 'Wajib Semua Peserta: Nonaktif'}
            </button>
          )}
        </div>

        <div className="flex flex-wrap gap-2">
          <form onSubmit={handleAddActivity} className="flex gap-1.5">
            <input
              type="text"
              placeholder="Tambah ekstra..."
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              className="rounded-md border border-slate-300 px-2.5 py-1.5 text-xs"
            />
            <button type="submit" className="rounded-md border border-slate-300 px-2.5 py-1.5 text-xs font-semibold hover:bg-slate-50 cursor-pointer">
              <Plus className="h-3.5 w-3.5" />
            </button>
          </form>
          <button
            type="button"
            onClick={() => downloadOfficialTemplate('nilai_ekstra')}
            className="inline-flex items-center gap-1 rounded-md border border-slate-300 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
          >
            <FileSpreadsheet className="h-3.5 w-3.5 text-emerald-700" />
            Template
          </button>
          <label className="inline-flex items-center gap-1 rounded-md border border-slate-300 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer">
            <Upload className="h-3.5 w-3.5 text-blue-600" />
            Impor
            <input type="file" accept=".xlsx,.xls" onChange={handleImportExcel} className="hidden" />
          </label>
          <button
            type="button"
            onClick={() =>
              exportRowsToExcel(
                students.map((st) => {
                  const r = scores.find((x) => Number(x.extracurricular_id) === selectedId && Number(x.student_id) === st.id);
                  return {
                    NIS: st.nis,
                    'Nama Santri': st.full_name,
                    Kelas: st.school_class_name,
                    Ekstrakurikuler: currentAct?.name || '',
                    Nilai: r?.score ?? 0,
                    Predikat: r?.predicate ?? '-',
                    Deskripsi: r?.description ?? '-',
                  };
                }),
                'Rekap_Ekstra',
                `Rekap_Ekstra_${currentAct?.name || 'MAPQ'}.xlsx`
              )
            }
            className="inline-flex items-center gap-1 rounded-md border border-slate-300 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
          >
            <Download className="h-3.5 w-3.5 text-emerald-700" />
            Cetak Rekap Excel
          </button>
          <button
            type="button"
            onClick={handleSaveScores}
            className="inline-flex items-center gap-1 rounded-md bg-[#0B5D3B] px-4 py-2 text-xs font-semibold text-white hover:bg-[#074229] cursor-pointer"
          >
            <Save className="h-3.5 w-3.5" />
            Simpan Nilai Ekstra
          </button>
        </div>
      </div>

      <div className="rounded-lg border border-slate-200 bg-white overflow-hidden">
        <table className="w-full text-left text-xs">
          <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 uppercase">
            <tr>
              <th className="px-4 py-3">NIS</th>
              <th className="px-4 py-3">Nama Santri</th>
              <th className="px-4 py-3">Kelas</th>
              <th className="px-4 py-3 w-28">Nilai (0-100)</th>
              <th className="px-4 py-3 w-20">Predikat</th>
              <th className="px-4 py-3">Deskripsi Capaian Otomatis</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200">
            {students.map((st) => {
              const r = scores.find((x) => Number(x.extracurricular_id) === selectedId && Number(x.student_id) === st.id);
              return (
                <tr key={st.id} className="hover:bg-slate-50">
                  <td className="px-4 py-2 font-mono">{st.nis}</td>
                  <td className="px-4 py-2 font-semibold text-slate-900">{st.full_name}</td>
                  <td className="px-4 py-2">{st.school_class_name}</td>
                  <td className="px-4 py-2">
                    <input
                      type="number"
                      min={0}
                      max={100}
                      value={inputs[st.id] ?? 85}
                      onChange={(e) => setInputs({ ...inputs, [st.id]: Number(e.target.value) })}
                      className="w-20 rounded border border-slate-300 px-2 py-1 font-mono"
                    />
                  </td>
                  <td className="px-4 py-2 font-bold text-[#0B5D3B]">{String(r?.predicate || '-')}</td>
                  <td className="px-4 py-2 text-slate-600">{String(r?.description || '-')}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

// ============================================================================
// 2. NILAI KKM & KRITERIA KETUNTASAN
// ============================================================================
export function KkmView({ master, onRefreshMaster, notify }: RaporProps) {
  const [settings, setSettings] = useState<Partial<ReportSettings>>({});
  const [subjects, setSubjects] = useState<Subject[]>([]);

  useEffect(() => {
    if (master?.reportSettings) setSettings(master.reportSettings);
    if (master?.subjects) setSubjects(master.subjects);
  }, [master]);

  async function handleSaveSettings(e: FormEvent) {
    e.preventDefault();
    try {
      await apiRequest('/api/report-settings', { method: 'PUT', body: JSON.stringify(settings) });
      for (const s of subjects) {
        await apiRequest(`/api/subjects/${s.id}`, { method: 'PUT', body: JSON.stringify(s) });
      }
      notify('success', 'Pengaturan KKM, predikat, dan bobot penilaian berhasil disimpan.');
      onRefreshMaster();
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Gagal menyimpan KKM.');
    }
  }

  return (
    <form onSubmit={handleSaveSettings} className="space-y-5">
      <div className="rounded-lg border border-slate-200 bg-white p-5 space-y-4">
        <div className="flex items-center justify-between border-b border-slate-200 pb-3">
          <div>
            <h2 className="text-sm font-bold text-slate-900">Pengaturan KKM, Predikat &amp; Bobot Penilaian</h2>
            <p className="text-xs text-slate-500">Rumus perhitungan nilai rapor dapat dikonfigurasi secara dinamis di sini.</p>
          </div>
          <button
            type="submit"
            className="inline-flex items-center gap-1.5 rounded-md bg-[#2563EB] px-4 py-2 text-xs font-semibold text-white hover:bg-[#1D4ED8] cursor-pointer"
          >
            <Save className="h-3.5 w-3.5" />
            Simpan KKM &amp; Rumus
          </button>
        </div>

        <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">KKM Global Lembaga</label>
            <input
              type="number"
              value={settings.kkm_global ?? 75}
              onChange={(e) => setSettings({ ...settings, kkm_global: Number(e.target.value) })}
              className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm font-mono"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Batas Minimal Predikat A</label>
            <input
              type="number"
              value={settings.predikat_a_min ?? 90}
              onChange={(e) => setSettings({ ...settings, predikat_a_min: Number(e.target.value) })}
              className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm font-mono"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Batas Minimal Predikat B</label>
            <input
              type="number"
              value={settings.predikat_b_min ?? 80}
              onChange={(e) => setSettings({ ...settings, predikat_b_min: Number(e.target.value) })}
              className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm font-mono"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Batas Minimal Predikat C</label>
            <input
              type="number"
              value={settings.predikat_c_min ?? 70}
              onChange={(e) => setSettings({ ...settings, predikat_c_min: Number(e.target.value) })}
              className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm font-mono"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Bobot Kepesantrenan (%)</label>
            <input
              type="number"
              value={settings.weight_pesantren ?? 40}
              onChange={(e) => setSettings({ ...settings, weight_pesantren: Number(e.target.value) })}
              className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm font-mono"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Bobot Tahfidz (%)</label>
            <input
              type="number"
              value={settings.weight_tahfidz ?? 30}
              onChange={(e) => setSettings({ ...settings, weight_tahfidz: Number(e.target.value) })}
              className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm font-mono"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Bobot Akademik / Akhlak (%)</label>
            <input
              type="number"
              value={settings.weight_akhlak ?? 30}
              onChange={(e) => setSettings({ ...settings, weight_akhlak: Number(e.target.value) })}
              className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm font-mono"
            />
          </div>
        </div>
      </div>

      <div className="rounded-lg border border-slate-200 bg-white overflow-hidden">
        <table className="w-full text-left text-xs">
          <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 uppercase">
            <tr>
              <th className="px-4 py-3">Mata Pelajaran</th>
              <th className="px-4 py-3">KKM</th>
              <th className="px-4 py-3">Target Nilai</th>
              <th className="px-4 py-3">Bobot Harian (%)</th>
              <th className="px-4 py-3">Bobot Ujian (%)</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200">
            {subjects.map((s, idx) => (
              <tr key={s.id}>
                <td className="px-4 py-2.5 font-semibold text-slate-900">{s.name}</td>
                <td className="px-4 py-2.5">
                  <input
                    type="number"
                    value={s.kkm}
                    onChange={(e) => {
                      const next = [...subjects];
                      next[idx] = { ...s, kkm: Number(e.target.value) };
                      setSubjects(next);
                    }}
                    className="w-20 rounded border border-slate-300 px-2 py-1 font-mono"
                  />
                </td>
                <td className="px-4 py-2.5">
                  <input
                    type="number"
                    value={s.target_score}
                    onChange={(e) => {
                      const next = [...subjects];
                      next[idx] = { ...s, target_score: Number(e.target.value) };
                      setSubjects(next);
                    }}
                    className="w-20 rounded border border-slate-300 px-2 py-1 font-mono"
                  />
                </td>
                <td className="px-4 py-2.5">
                  <input
                    type="number"
                    value={s.weight_daily}
                    onChange={(e) => {
                      const next = [...subjects];
                      next[idx] = { ...s, weight_daily: Number(e.target.value) };
                      setSubjects(next);
                    }}
                    className="w-20 rounded border border-slate-300 px-2 py-1 font-mono"
                  />
                </td>
                <td className="px-4 py-2.5">
                  <input
                    type="number"
                    value={s.weight_exam}
                    onChange={(e) => {
                      const next = [...subjects];
                      next[idx] = { ...s, weight_exam: Number(e.target.value) };
                      setSubjects(next);
                    }}
                    className="w-20 rounded border border-slate-300 px-2 py-1 font-mono"
                  />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </form>
  );
}

// ============================================================================
// 3. PENGATURAN CETAK RAPOR
// ============================================================================
export function PrintSettingsView({ master, onRefreshMaster, notify }: RaporProps) {
  const [settings, setSettings] = useState<Partial<ReportSettings>>({});

  useEffect(() => {
    if (master?.reportSettings) setSettings(master.reportSettings);
  }, [master]);

  async function handleSave(e: FormEvent) {
    e.preventDefault();
    try {
      await apiRequest('/api/report-settings', { method: 'PUT', body: JSON.stringify(settings) });
      notify('success', 'Pengaturan format cetak rapor A4 berhasil disimpan.');
      onRefreshMaster();
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Gagal menyimpan pengaturan cetak.');
    }
  }

  return (
    <form onSubmit={handleSave} className="rounded-lg border border-slate-200 bg-white p-6 space-y-5">
      <div className="flex items-center justify-between border-b border-slate-200 pb-3">
        <div>
          <h2 className="text-sm font-bold text-slate-900">Pengaturan Format Cetak Rapor PDF</h2>
          <p className="text-xs text-slate-500">Atur ukuran kertas A4, orientasi, watermark logo, halaman lampiran, dan tanda tangan pengesahan.</p>
        </div>
        <button type="submit" className="inline-flex items-center gap-1.5 rounded-md bg-[#2563EB] px-4 py-2 text-xs font-semibold text-white hover:bg-[#1D4ED8] cursor-pointer">
          <Save className="h-3.5 w-3.5" />
          Simpan Pengaturan Cetak
        </button>
      </div>

      <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1">Format Kertas</label>
          <select
            value={settings.paper_size || 'A4'}
            onChange={(e) => setSettings({ ...settings, paper_size: e.target.value })}
            className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
          >
            <option value="A4">A4 (Standar Rapor)</option>
          </select>
        </div>
        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1">Orientasi Halaman</label>
          <select
            value={settings.orientation || 'portrait'}
            onChange={(e) => setSettings({ ...settings, orientation: e.target.value })}
            className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
          >
            <option value="portrait">Portrait (Berdiri)</option>
            <option value="landscape">Landscape (Mendatar)</option>
          </select>
        </div>
        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1">Kota Tanda Tangan Rapor</label>
          <input
            type="text"
            value={settings.report_city || ''}
            onChange={(e) => setSettings({ ...settings, report_city: e.target.value })}
            className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
          />
        </div>
        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1">Tanggal Penerbitan Rapor</label>
          <input
            type="text"
            value={settings.report_date || ''}
            onChange={(e) => setSettings({ ...settings, report_date: e.target.value })}
            className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
          />
        </div>
      </div>

      <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3 pt-2">
        {(
          [
            ['show_watermark', 'Watermark Logo Tengah Halaman'],
            ['show_rank', 'Tampilkan Peringkat Kelas'],
            ['show_pesantren_page', 'Halaman Penilaian Kepesantrenan'],
            ['show_tahfidz_page', 'Halaman & Grafik Tahfidz'],
            ['show_homeroom_page', 'Halaman Catatan Wali Kelas'],
            ['show_parent_sig', 'Tanda Tangan Orang Tua / Wali'],
            ['show_pesantren_sig', 'Tanda Tangan Pimpinan Pesantren'],
            ['show_headmaster_sig', 'Tanda Tangan Kepala Madrasah'],
          ] as const
        ).map(([field, label]) => (
          <label key={field} className="flex items-center gap-2.5 rounded-md border border-slate-200 bg-slate-50 px-3 py-2.5 text-xs font-medium text-slate-800 cursor-pointer">
            <input
              type="checkbox"
              checked={Boolean(settings[field])}
              onChange={(e) => setSettings({ ...settings, [field]: e.target.checked ? 1 : 0 })}
            />
            {label}
          </label>
        ))}
      </div>
    </form>
  );
}

// ============================================================================
// 4. STATUS NILAI GURU
// ============================================================================
export function StatusNilaiView({ activeYearId, activeSemesterId, notify }: RaporProps) {
  const [rows, setRows] = useState<Array<Record<string, unknown>>>([]);

  const load = () => {
    apiRequest<Array<Record<string, unknown>>>(
      `/api/rapor/status-nilai?academicYearId=${activeYearId}&semesterId=${activeSemesterId}`
    )
      .then(setRows)
      .catch(() => {});
  };

  useEffect(() => {
    load();
  }, [activeYearId, activeSemesterId]);

  async function sendReminder(assignmentId: number) {
    try {
      await apiRequest('/api/rapor/remind', {
        method: 'POST',
        body: JSON.stringify({
          assignmentId,
          note: 'Mohon segera melengkapi dan mengirim nilai ke Wali Kelas.',
        }),
      });
      notify('success', 'Pengingat pengisian nilai telah dikirim dan dicatat.');
      load();
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Gagal mengirim pengingat.');
    }
  }

  return (
    <div className="rounded-lg border border-slate-200 bg-white overflow-hidden">
      <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
        <div>
          <h2 className="text-sm font-bold text-slate-900">Monitoring Status Pengisian Nilai Seluruh Guru</h2>
          <p className="text-xs text-slate-500">Pantau progres nilai terisi, nilai kosong, dan kirim pengingat kepada guru.</p>
        </div>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 uppercase">
            <tr>
              <th className="px-4 py-3">Nama Guru</th>
              <th className="px-4 py-3">Mata Pelajaran</th>
              <th className="px-4 py-3">Kelas Sekolah</th>
              <th className="px-4 py-3">Kelas Pesantren</th>
              <th className="px-4 py-3 text-right">Santri</th>
              <th className="px-4 py-3 text-right">Terisi</th>
              <th className="px-4 py-3 text-right">Kosong</th>
              <th className="px-4 py-3">Status Pengisian</th>
              <th className="px-4 py-3">Waktu Terakhir</th>
              <th className="px-4 py-3 text-right">Aksi</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200">
            {rows.map((r) => {
              const st = String(r.status);
              return (
                <tr key={String(r.id)} className="hover:bg-slate-50">
                  <td className="px-4 py-2.5 font-semibold text-slate-900">{String(r.teacher_name)}</td>
                  <td className="px-4 py-2.5">{String(r.subject_name || '-')}</td>
                  <td className="px-4 py-2.5">{String(r.school_class_name || '-')}</td>
                  <td className="px-4 py-2.5">{String(r.pesantren_class_name || '-')}</td>
                  <td className="px-4 py-2.5 text-right font-mono">{String(r.total_santri)}</td>
                  <td className="px-4 py-2.5 text-right font-mono font-semibold text-emerald-700">{String(r.filled_count)}</td>
                  <td className="px-4 py-2.5 text-right font-mono font-semibold text-amber-700">{String(r.empty_count)}</td>
                  <td className="px-4 py-2.5 font-semibold">
                    <span
                      className={
                        st === 'Selesai'
                          ? 'text-emerald-700'
                          : st === 'Dalam Proses'
                            ? 'text-blue-700'
                            : st === 'Terkunci'
                              ? 'text-indigo-700'
                              : 'text-red-600'
                      }
                    >
                      {st}
                    </span>
                  </td>
                  <td className="px-4 py-2.5 font-mono text-[11px] text-slate-500">
                    {r.last_updated_at ? String(r.last_updated_at).slice(0, 16).replace('T', ' ') : '-'}
                  </td>
                  <td className="px-4 py-2.5 text-right">
                    {st !== 'Selesai' && st !== 'Terkunci' && (
                      <button
                        type="button"
                        onClick={() => sendReminder(Number(r.id))}
                        className="inline-flex items-center gap-1 rounded border border-amber-300 bg-amber-50 px-2.5 py-1 text-[11px] font-semibold text-amber-800 hover:bg-amber-100 cursor-pointer"
                      >
                        <Bell className="h-3 w-3" />
                        Ingatkan
                      </button>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

// ============================================================================
// 5. RATA-RATA RAPOR
// ============================================================================
export function RataRataView({ master, activeYearId, activeSemesterId }: RaporProps) {
  const [classId, setClassId] = useState('');
  const [data, setData] = useState<{
    studentAverages: Array<Record<string, unknown>>;
    subjectStats: Array<Record<string, unknown>>;
    classStats: Array<Record<string, unknown>>;
    summary: { highest: number; lowest: number; completionPct: number; kkmGlobal: number };
  } | null>(null);

  useEffect(() => {
    const params = new URLSearchParams({
      academicYearId: String(activeYearId),
      semesterId: String(activeSemesterId),
    });
    if (classId) params.set('classId', classId);
    apiRequest<typeof data>(`/api/rapor/averages?${params.toString()}`).then(setData).catch(() => {});
  }, [activeYearId, activeSemesterId, classId]);

  return (
    <div className="space-y-5">
      <div className="rounded-lg border border-slate-200 bg-white p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <label className="text-xs font-semibold text-slate-700">Filter Kelas:</label>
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

        {data && (
          <div className="flex flex-wrap items-center gap-4 text-xs">
            <span>
              Tertinggi: <strong className="font-mono text-emerald-700">{data.summary.highest}</strong>
            </span>
            <span>
              Terendah: <strong className="font-mono text-amber-700">{data.summary.lowest}</strong>
            </span>
            <span>
              Ketuntasan (KKM {data.summary.kkmGlobal}):{' '}
              <strong className="font-mono text-[#0B5D3B]">{data.summary.completionPct}%</strong>
            </span>
            <button
              type="button"
              onClick={() =>
                exportRowsToExcel(
                  data.studentAverages.map((s) => ({
                    Peringkat: s.class_rank,
                    NIS: s.nis,
                    'Nama Santri': s.full_name,
                    'Kelas Sekolah': s.school_class_name,
                    'Rata2 Akademik': s.average_academic,
                    'Rata2 Kepesantrenan': s.average_pesantren,
                    'Rata2 Akhir': s.overall_average,
                    Status: s.status,
                  })),
                  'Rata_Rata_Rapor',
                  'Rata_Rata_Rapor_MAPQ_Assalaam.xlsx'
                )
              }
              className="inline-flex items-center gap-1 rounded border border-slate-300 px-3 py-1.5 font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              <Download className="h-3.5 w-3.5 text-emerald-700" />
              Ekspor Excel
            </button>
          </div>
        )}
      </div>

      {data && (
        <>
          {/* Rata2 Per Mapel & Per Kelas */}
          <div className="grid lg:grid-cols-2 gap-5">
            <div className="rounded-lg border border-slate-200 bg-white overflow-hidden">
              <div className="px-4 py-3 border-b border-slate-200 font-bold text-xs text-slate-900">
                Rata-Rata per Mata Pelajaran &amp; Ketuntasan
              </div>
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 uppercase">
                  <tr>
                    <th className="px-3 py-2.5">Mapel</th>
                    <th className="px-3 py-2.5 text-right">Rata2</th>
                    <th className="px-3 py-2.5 text-right">Max</th>
                    <th className="px-3 py-2.5 text-right">Min</th>
                    <th className="px-3 py-2.5 text-right">Tuntas</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {data.subjectStats.map((s) => (
                    <tr key={String(s.id)}>
                      <td className="px-3 py-2 font-semibold">{String(s.name)}</td>
                      <td className="px-3 py-2 text-right font-mono">{String(s.avg_score)}</td>
                      <td className="px-3 py-2 text-right font-mono text-emerald-700">{String(s.max_score)}</td>
                      <td className="px-3 py-2 text-right font-mono text-amber-700">{String(s.min_score)}</td>
                      <td className="px-3 py-2 text-right font-mono font-semibold">{String(s.pass_pct)}%</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="rounded-lg border border-slate-200 bg-white overflow-hidden">
              <div className="px-4 py-3 border-b border-slate-200 font-bold text-xs text-slate-900">
                Rata-Rata per Kelas (Akademik vs Kepesantrenan)
              </div>
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 uppercase">
                  <tr>
                    <th className="px-3 py-2.5">Kelas</th>
                    <th className="px-3 py-2.5 text-right">Akademik</th>
                    <th className="px-3 py-2.5 text-right">Pesantren</th>
                    <th className="px-3 py-2.5 text-right">Total Rata2</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {data.classStats.map((c) => (
                    <tr key={String(c.id)}>
                      <td className="px-3 py-2 font-semibold">{String(c.name)}</td>
                      <td className="px-3 py-2 text-right font-mono">{String(c.avg_academic)}</td>
                      <td className="px-3 py-2 text-right font-mono">{String(c.avg_pesantren)}</td>
                      <td className="px-3 py-2 text-right font-mono font-bold text-[#0B5D3B]">{String(c.avg_overall)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Rata2 Setiap Santri + Peringkat */}
          <div className="rounded-lg border border-slate-200 bg-white overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200 font-bold text-xs text-slate-900">
              Peringkat &amp; Rata-Rata Nilai Setiap Santri
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 uppercase">
                  <tr>
                    {master?.reportSettings.show_rank ? <th className="px-4 py-3">Peringkat</th> : null}
                    <th className="px-4 py-3">NIS</th>
                    <th className="px-4 py-3">Nama Santri</th>
                    <th className="px-4 py-3">Kelas Sekolah</th>
                    <th className="px-4 py-3">Kelas Pesantren</th>
                    <th className="px-4 py-3 text-right">Rata2 Akademik</th>
                    <th className="px-4 py-3 text-right">Rata2 Pesantren</th>
                    <th className="px-4 py-3 text-right">Rata2 Akhir</th>
                    <th className="px-4 py-3">Status Rapor</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {data.studentAverages.map((st) => (
                    <tr key={String(st.student_id)} className="hover:bg-slate-50">
                      {master?.reportSettings.show_rank ? (
                        <td className="px-4 py-2 font-mono font-bold text-[#0B5D3B]">#{String(st.class_rank)}</td>
                      ) : null}
                      <td className="px-4 py-2 font-mono">{String(st.nis)}</td>
                      <td className="px-4 py-2 font-semibold text-slate-900">{String(st.full_name)}</td>
                      <td className="px-4 py-2">{String(st.school_class_name || '-')}</td>
                      <td className="px-4 py-2">{String(st.pesantren_class_name || '-')}</td>
                      <td className="px-4 py-2 text-right font-mono">{String(st.average_academic)}</td>
                      <td className="px-4 py-2 text-right font-mono">{String(st.average_pesantren)}</td>
                      <td className="px-4 py-2 text-right font-mono font-bold text-slate-900">{String(st.overall_average)}</td>
                      <td className="px-4 py-2 font-medium text-[#0B5D3B]">{String(st.status)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}
    </div>
  );
}

// ============================================================================
// 6. KIRIM NILAI & FINALISASI RAPOR
// ============================================================================
export function KirimNilaiView({ user, master, activeYearId, activeSemesterId, notify }: RaporProps) {
  const [rows, setRows] = useState<Array<Record<string, unknown>>>([]);
  const [selectedIds, setSelectedIds] = useState<number[]>([]);
  const [classId, setClassId] = useState('');

  const load = () => {
    const params = new URLSearchParams({
      academicYearId: String(activeYearId),
      semesterId: String(activeSemesterId),
    });
    if (classId) params.set('classId', classId);
    apiRequest<{ studentAverages: Array<Record<string, unknown>> }>(`/api/rapor/averages?${params.toString()}`)
      .then((res) => setRows(res.studentAverages))
      .catch(() => {});
  };

  useEffect(() => {
    load();
  }, [activeYearId, activeSemesterId, classId]);

  async function transitionStatus(
    targetStatus: 'Draft' | 'Diajukan Guru' | 'Diperiksa Wali Kelas' | 'Divalidasi Admin' | 'Disetujui Kepala' | 'Final'
  ) {
    if (selectedIds.length === 0) {
      notify('info', 'Centang minimal satu santri terlebih dahulu.');
      return;
    }
    try {
      await apiRequest('/api/rapor/workflow', {
        method: 'POST',
        body: JSON.stringify({
          studentIds: selectedIds,
          academic_year_id: activeYearId,
          semester_id: activeSemesterId,
          targetStatus,
        }),
      });
      notify('success', `${selectedIds.length} rapor santri diperbarui ke status '${targetStatus}'.`);
      setSelectedIds([]);
      load();
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Akses ditolak atau gagal memproses workflow.');
    }
  }

  return (
    <div className="space-y-4">
      <div className="rounded-lg border border-slate-200 bg-white p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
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
            <span className="text-xs text-slate-500">
              {selectedIds.length} santri dipilih · Peran Anda: <strong>{user.role_name}</strong>
            </span>
          </div>

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => transitionStatus('Diajukan Guru')}
              className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              <Send className="h-3.5 w-3.5 text-blue-600" />
              1. Ajukan Guru
            </button>
            <button
              type="button"
              onClick={() => transitionStatus('Diperiksa Wali Kelas')}
              className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              <CheckCircle2 className="h-3.5 w-3.5 text-amber-600" />
              2. Periksa Wali Kelas
            </button>
            <button
              type="button"
              onClick={() => transitionStatus('Divalidasi Admin')}
              className="inline-flex items-center gap-1 rounded-md bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700 cursor-pointer"
            >
              3. Validasi Admin
            </button>
            <button
              type="button"
              onClick={() => transitionStatus('Disetujui Kepala')}
              className="inline-flex items-center gap-1 rounded-md bg-[#2563EB] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#1D4ED8] cursor-pointer"
            >
              4. Setujui Kepala
            </button>
            <button
              type="button"
              onClick={() => transitionStatus('Final')}
              className="inline-flex items-center gap-1 rounded-md bg-[#0B5D3B] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#074229] cursor-pointer"
            >
              <Lock className="h-3.5 w-3.5" />
              5. Final &amp; Kunci Nilai
            </button>
            {user.role_name === 'Super Admin' && (
              <button
                type="button"
                onClick={() => transitionStatus('Draft')}
                className="inline-flex items-center gap-1 rounded-md border border-red-300 bg-red-50 px-3 py-1.5 text-xs font-semibold text-red-700 hover:bg-red-100 cursor-pointer"
              >
                <Unlock className="h-3.5 w-3.5" />
                Buka Kunci (Admin)
              </button>
            )}
          </div>
        </div>
      </div>

      <div className="rounded-lg border border-slate-200 bg-white overflow-hidden">
        <table className="w-full text-left text-xs">
          <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 uppercase">
            <tr>
              <th className="px-3 py-3">
                <input
                  type="checkbox"
                  checked={rows.length > 0 && selectedIds.length === rows.length}
                  onChange={(e) => setSelectedIds(e.target.checked ? rows.map((r) => Number(r.student_id)) : [])}
                />
              </th>
              <th className="px-3 py-3">NIS</th>
              <th className="px-3 py-3">Nama Santri</th>
              <th className="px-3 py-3">Kelas</th>
              <th className="px-3 py-3 text-right">Rata2 Akademik</th>
              <th className="px-3 py-3 text-right">Rata2 Pesantren</th>
              <th className="px-3 py-3 text-right">Rata2 Akhir</th>
              <th className="px-3 py-3">Status Alur Pengesahan</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200">
            {rows.map((r) => {
              const sid = Number(r.student_id);
              const status = String(r.status);
              return (
                <tr key={sid} className="hover:bg-slate-50">
                  <td className="px-3 py-2.5">
                    <input
                      type="checkbox"
                      checked={selectedIds.includes(sid)}
                      onChange={(e) =>
                        setSelectedIds((prev) => (e.target.checked ? [...prev, sid] : prev.filter((x) => x !== sid)))
                      }
                    />
                  </td>
                  <td className="px-3 py-2.5 font-mono">{String(r.nis)}</td>
                  <td className="px-3 py-2.5 font-semibold text-slate-900">{String(r.full_name)}</td>
                  <td className="px-3 py-2.5">{String(r.school_class_name)}</td>
                  <td className="px-3 py-2.5 text-right font-mono">{String(r.average_academic)}</td>
                  <td className="px-3 py-2.5 text-right font-mono">{String(r.average_pesantren)}</td>
                  <td className="px-3 py-2.5 text-right font-mono font-bold text-[#0B5D3B]">{String(r.overall_average)}</td>
                  <td className="px-3 py-2.5">
                    <span
                      className={`font-semibold ${
                        status === 'Final'
                          ? 'text-[#0B5D3B]'
                          : status === 'Draft'
                            ? 'text-slate-500'
                            : 'text-blue-700'
                      }`}
                    >
                      {status === 'Final' ? 'Final (Terkunci)' : status}
                    </span>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

// ============================================================================
// 7. CETAK RAPOR PDF & PREVIEW A4 (SEMUA, PILIH KELAS, PER SANTRI + LIHAT DULU)
// ============================================================================
type PrintScope = 'per_santri' | 'per_kelas' | 'semua';

export function CetakRaporView({ user, master, activeYearId, activeSemesterId, notify }: RaporProps) {
  const isRestrictedRole = user.role_name === 'Santri' || user.role_name === 'Orang Tua/Wali';
  const schoolClasses = (master?.classes || []).filter((c) => c.type === 'sekolah');

  const [printScope, setPrintScope] = useState<PrintScope>('per_santri');
  const [pdfMode, setPdfMode] = useState<'lengkap' | 'pesantren' | 'tahfidz'>('lengkap');
  const [students, setStudents] = useState<Student[]>([]);
  const [classId, setClassId] = useState<string>('');
  const [studentId, setStudentId] = useState<string>('');
  const [bundle, setBundle] = useState<RaporPrintResponse | null>(null);
  const [loadingPreview, setLoadingPreview] = useState(false);
  const [showPreview, setShowPreview] = useState(false);
  const [previewIndex, setPreviewIndex] = useState(0);
  const [generating, setGenerating] = useState(false);

  useEffect(() => {
    if (printScope === 'per_kelas' && !classId && schoolClasses.length > 0) {
      setClassId(String(schoolClasses[0].id));
    }
  }, [printScope, classId, schoolClasses]);

  useEffect(() => {
    const stUrl = classId ? `/api/students?status=Aktif&classId=${classId}` : '/api/students?status=Aktif';
    apiRequest<Student[]>(stUrl)
      .then((list) => {
        setStudents(list);
        if (list.length > 0 && (!studentId || !list.some((s) => String(s.id) === studentId))) {
          setStudentId(String(list[0].id));
        }
      })
      .catch(() => {});
  }, [classId]);

  async function fetchCurrentScopeBundle(): Promise<RaporPrintResponse | null> {
    const params = new URLSearchParams({
      academicYearId: String(activeYearId),
      semesterId: String(activeSemesterId),
    });

    if (!isRestrictedRole) {
      if (printScope === 'per_santri') {
        if (!studentId) {
          notify('info', 'Pilih santri terlebih dahulu.');
          return null;
        }
        params.set('studentId', studentId);
      } else if (printScope === 'per_kelas') {
        if (!classId) {
          notify('info', 'Pilih kelas sekolah terlebih dahulu.');
          return null;
        }
        params.set('classId', classId);
      }
      // printScope === 'semua' omits both studentId and classId so backend returns all active santri
    }

    const res = await apiRequest<RaporPrintResponse>(`/api/rapor/print-data?${params.toString()}`);
    setBundle(res);
    setPreviewIndex(0);
    return res;
  }

  // Keep bundle synced silently whenever filters change so printing or exporting is fast
  useEffect(() => {
    if (!activeYearId || !activeSemesterId) return;
    if (!isRestrictedRole && printScope === 'per_santri' && !studentId) return;
    if (!isRestrictedRole && printScope === 'per_kelas' && !classId) return;
    fetchCurrentScopeBundle().catch(() => {});
  }, [printScope, studentId, classId, activeYearId, activeSemesterId]);

  async function handlePreviewClick() {
    setLoadingPreview(true);
    try {
      const res = await fetchCurrentScopeBundle();
      if (!res || res.reports.length === 0) {
        notify('info', 'Data rapor untuk pilihan ini belum tersedia.');
        setShowPreview(false);
        return;
      }
      setShowPreview(true);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Gagal memuat pratinjau rapor.');
    } finally {
      setLoadingPreview(false);
    }
  }

  async function handleDownloadPdf(modeOverride?: 'lengkap' | 'pesantren' | 'tahfidz') {
    const activeMode = modeOverride || pdfMode;
    setGenerating(true);
    try {
      const targetBundle = await fetchCurrentScopeBundle();
      if (!targetBundle || targetBundle.reports.length === 0) {
        notify('error', 'Data rapor belum tersedia untuk diunduh.');
        return;
      }
      const clsName = schoolClasses.find((c) => String(c.id) === classId)?.name || 'Semua_Kelas';
      const customName =
        printScope === 'semua'
          ? `Rapor_Semua_Santri_${activeMode}.pdf`
          : printScope === 'per_kelas'
            ? `Rapor_Kelas_${clsName.replace(/\s+/g, '_')}_${activeMode}.pdf`
            : undefined;

      await generateRaporPdf(targetBundle, activeMode, customName);
      notify(
        'success',
        `File PDF Rapor (${targetBundle.reports.length} santri · mode ${activeMode}) berhasil diunduh.`
      );
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Gagal membuat PDF Rapor.');
    } finally {
      setGenerating(false);
    }
  }

  async function handlePrintNow() {
    const targetBundle = bundle && bundle.reports.length > 0 ? bundle : await fetchCurrentScopeBundle();
    if (!targetBundle || targetBundle.reports.length === 0) {
      notify('error', 'Data rapor belum tersedia untuk dicetak.');
      return;
    }
    setShowPreview(true);
    setTimeout(() => {
      window.print();
    }, 150);
  }

  const reportsList = bundle?.reports || [];
  const safeIndex = Math.min(previewIndex, Math.max(0, reportsList.length - 1));
  const activePreview = reportsList[safeIndex];
  const inst = bundle?.institution;

  const renderRaporCard = (rep: RaporPrintResponse['reports'][number], keyIdx: number) => {
    if (!inst || !bundle) return null;
    return (
      <div
        key={keyIdx}
        className="rapor-page relative mx-auto max-w-[820px] rounded-lg border border-slate-300 bg-white p-8 shadow-sm overflow-hidden"
      >
        {bundle.reportSettings.show_watermark === 1 && (
          <img
            src={resolveAssetUrl(inst.logo_url)}
            alt=""
            referrerPolicy="no-referrer"
            className="pointer-events-none absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 h-72 w-72 object-contain opacity-[0.06]"
          />
        )}
        <div className="relative z-10">
          {/* Kop Rapor */}
          <div className="flex items-center gap-4 border-b-2 border-[#0B5D3B] pb-3 mb-5">
            <img
              src={resolveAssetUrl(inst.logo_url)}
              alt="Logo"
              referrerPolicy="no-referrer"
              className="h-16 w-16 object-contain shrink-0"
            />
            <div className="text-center flex-1">
              <p className="text-xs font-bold text-[#0B5D3B] uppercase">{inst.foundation_name}</p>
              <h2 className="text-base font-bold text-slate-900 uppercase">{inst.name}</h2>
              <p className="text-[11px] text-slate-600">
                {inst.address}, Desa {inst.village}, Kec. {inst.district}, {inst.regency}, {inst.province}
              </p>
              <p className="text-[11px] font-mono text-slate-500">
                NSM: {inst.nsm} · NSP: {inst.nsp} · NPSN: {inst.npsn}
              </p>
            </div>
          </div>

          {/* Biodata Santri */}
          <div className="grid sm:grid-cols-2 gap-2 text-xs mb-5 bg-slate-50/80 border border-slate-200 rounded p-3">
            <div>
              <span className="text-slate-500">Nama Santri:</span>{' '}
              <strong className="text-slate-900">{String(rep.student.full_name)}</strong>
            </div>
            <div>
              <span className="text-slate-500">Kelas Sekolah:</span>{' '}
              <strong>{String(rep.student.school_class_name || '-')}</strong>
            </div>
            <div>
              <span className="text-slate-500">NIS / NISN:</span>{' '}
              <strong className="font-mono">
                {String(rep.student.nis)} / {String(rep.student.nisn)}
              </strong>
            </div>
            <div>
              <span className="text-slate-500">Kelas Pesantren:</span>{' '}
              <strong>{String(rep.student.pesantren_class_name || '-')}</strong>
            </div>
            <div>
              <span className="text-slate-500">Tahun Pelajaran:</span>{' '}
              <strong>{bundle.academicYear?.name}</strong>
            </div>
            <div>
              <span className="text-slate-500">Semester:</span>{' '}
              <strong>{bundle.semester?.name}</strong>
            </div>
          </div>

          {/* A. Akademik Pesantren */}
          {pdfMode === 'lengkap' && (
            <>
              <h3 className="text-xs font-bold text-[#0B5D3B] uppercase mb-2">A. Hasil Penilaian Akademik Pesantren</h3>
              <table className="w-full border-collapse border border-slate-300 text-xs mb-5">
                <thead className="bg-[#0B5D3B] text-white">
                  <tr>
                    <th className="border border-slate-300 px-2 py-1.5 w-8">No</th>
                    <th className="border border-slate-300 px-2 py-1.5 text-left">Mata Pelajaran</th>
                    <th className="border border-slate-300 px-2 py-1.5 w-14">KKM</th>
                    <th className="border border-slate-300 px-2 py-1.5 w-16">Nilai</th>
                    <th className="border border-slate-300 px-2 py-1.5 w-14">Pred</th>
                    <th className="border border-slate-300 px-2 py-1.5 text-left">Deskripsi</th>
                  </tr>
                </thead>
                <tbody>
                  {rep.academicGrades.map((g, i) => (
                    <tr key={i}>
                      <td className="border border-slate-300 px-2 py-1.5 text-center font-mono">{i + 1}</td>
                      <td className="border border-slate-300 px-2 py-1.5 font-semibold">{String(g.subject_name)}</td>
                      <td className="border border-slate-300 px-2 py-1.5 text-center font-mono">{String(g.kkm)}</td>
                      <td className="border border-slate-300 px-2 py-1.5 text-center font-mono font-bold">{String(g.final_score)}</td>
                      <td className="border border-slate-300 px-2 py-1.5 text-center font-bold">{String(g.predicate)}</td>
                      <td className="border border-slate-300 px-2 py-1.5 text-slate-700">{String(g.description)}</td>
                    </tr>
                  ))}
                  {rep.academicGrades.length === 0 && (
                    <tr>
                      <td colSpan={6} className="border border-slate-300 px-2 py-3 text-center text-slate-400">
                        Belum ada nilai akademik pesantren.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </>
          )}

          {/* B. Tahfidz */}
          {(pdfMode === 'lengkap' || pdfMode === 'tahfidz') && (
            <>
              <h3 className="text-xs font-bold text-[#0B5D3B] uppercase mb-2">B. Capaian Tahfidz Al-Qur&apos;an</h3>
              <div className="grid grid-cols-4 gap-2 text-xs border border-slate-300 rounded p-3 mb-5 bg-emerald-50/40">
                <div>
                  <span className="text-slate-500 block">Hafalan Awal</span>
                  <strong className="font-mono">{String(rep.tahfidz?.initial_juz ?? 0)} Juz</strong>
                </div>
                <div>
                  <span className="text-slate-500 block">Tambahan</span>
                  <strong className="font-mono">{String(rep.tahfidz?.added_juz ?? 0)} Juz</strong>
                </div>
                <div>
                  <span className="text-slate-500 block">Hafalan Akhir</span>
                  <strong className="font-mono text-[#0B5D3B]">{String(rep.tahfidz?.final_juz ?? 0)} Juz</strong>
                </div>
                <div>
                  <span className="text-slate-500 block">Target &amp; Nilai</span>
                  <strong className="font-mono">
                    {String(rep.tahfidz?.achievement_pct ?? 0)}% · {String(rep.tahfidz?.final_score ?? 0)}
                  </strong>
                </div>
                <div className="col-span-4 pt-1 border-t border-slate-200 text-slate-700">
                  <strong>Catatan Pembimbing:</strong> {String(rep.tahfidz?.supervisor_note || '-')}
                </div>
              </div>
            </>
          )}

          {/* C. Kepesantrenan */}
          {(pdfMode === 'lengkap' || pdfMode === 'pesantren') && (
            <>
              <h3 className="text-xs font-bold text-[#0B5D3B] uppercase mb-2">
                C. Penilaian Kepesantrenan (Kelas {String(rep.student.grade_level || 10)})
              </h3>
              <table className="w-full border-collapse border border-slate-300 text-[11px] mb-5">
                <thead className="bg-slate-100">
                  <tr>
                    <th className="border border-slate-300 px-2 py-1 w-8">No</th>
                    <th className="border border-slate-300 px-2 py-1 text-left">Bidang</th>
                    <th className="border border-slate-300 px-2 py-1 text-left">Materi</th>
                    <th className="border border-slate-300 px-2 py-1 w-14">Nilai</th>
                    <th className="border border-slate-300 px-2 py-1 w-12">Pred</th>
                  </tr>
                </thead>
                <tbody>
                  {rep.pesantrenGrades.map((pg, idx) => (
                    <tr key={idx}>
                      <td className="border border-slate-300 px-2 py-1 text-center font-mono">{idx + 1}</td>
                      <td className="border border-slate-300 px-2 py-1 font-semibold">{String(pg.category)}</td>
                      <td className="border border-slate-300 px-2 py-1">{String(pg.subject_name)}</td>
                      <td className="border border-slate-300 px-2 py-1 text-center font-mono">{String(pg.score)}</td>
                      <td className="border border-slate-300 px-2 py-1 text-center font-bold">{String(pg.predicate)}</td>
                    </tr>
                  ))}
                  {rep.pesantrenGrades.length === 0 && (
                    <tr>
                      <td colSpan={5} className="border border-slate-300 px-2 py-3 text-center text-slate-400">
                        Belum ada nilai kepesantrenan.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>

              {/* D. Ibadah, Akhlak, Bahasa & Kedisiplinan */}
              <div className="grid sm:grid-cols-2 gap-3 text-xs mb-5">
                <div className="border border-slate-300 rounded p-2.5">
                  <p className="font-bold text-[#0B5D3B]">Ibadah &amp; Akhlak</p>
                  <p className="mt-1">
                    Spiritual: <strong>{String(rep.worship?.predicate || '-')}</strong> ({String(rep.worship?.average_score ?? '-')}/4) · Adab:{' '}
                    <strong>{String(rep.character?.predicate || '-')}</strong> ({String(rep.character?.average_score ?? '-')}/4)
                  </p>
                  <p className="mt-1 text-slate-600">{String(rep.character?.description || '-')}</p>
                </div>
                <div className="border border-slate-300 rounded p-2.5">
                  <p className="font-bold text-[#0B5D3B]">Kedisiplinan, Bahasa &amp; Kehadiran</p>
                  <p className="mt-1">
                    Asrama: <strong>{String(rep.discipline?.predicate || '-')}</strong> · Bahasa:{' '}
                    <strong>{String(rep.language?.final_score ?? '-')}</strong> ({String(rep.language?.predicate || '-')})
                  </p>
                  <p className="mt-1">
                    Sakit: {String(rep.attendance?.sick ?? 0)} · Izin: {String(rep.attendance?.permission ?? 0)} · Alpa:{' '}
                    {String(rep.attendance?.absent ?? 0)}
                  </p>
                </div>
              </div>
            </>
          )}

          {/* E. Ekstrakurikuler */}
          <h3 className="text-xs font-bold text-[#0B5D3B] uppercase mb-2">D. Kegiatan Ekstrakurikuler</h3>
          <table className="w-full border-collapse border border-slate-300 text-xs mb-4">
            <thead className="bg-slate-100">
              <tr>
                <th className="border border-slate-300 px-2 py-1 w-8">No</th>
                <th className="border border-slate-300 px-2 py-1 text-left">Kegiatan</th>
                <th className="border border-slate-300 px-2 py-1 w-14">Nilai</th>
                <th className="border border-slate-300 px-2 py-1 w-12">Pred</th>
                <th className="border border-slate-300 px-2 py-1 text-left">Deskripsi</th>
              </tr>
            </thead>
            <tbody>
              {rep.extracurriculars.map((ex, idx) => (
                <tr key={idx}>
                  <td className="border border-slate-300 px-2 py-1 text-center font-mono">{idx + 1}</td>
                  <td className="border border-slate-300 px-2 py-1 font-semibold">{String(ex.activity_name)}</td>
                  <td className="border border-slate-300 px-2 py-1 text-center font-mono">{String(ex.score)}</td>
                  <td className="border border-slate-300 px-2 py-1 text-center font-bold">{String(ex.predicate)}</td>
                  <td className="border border-slate-300 px-2 py-1 text-slate-700">{String(ex.description || '-')}</td>
                </tr>
              ))}
              {rep.extracurriculars.length === 0 && (
                <tr>
                  <td colSpan={5} className="border border-slate-300 px-2 py-2 text-center text-slate-400">
                    Belum ada nilai ekstrakurikuler.
                  </td>
                </tr>
              )}
            </tbody>
          </table>

          <div className="border border-slate-300 rounded p-3 text-xs mb-6">
            <p>
              <strong>Catatan Wali Kelas:</strong> {String(rep.homeroomNote?.homeroom_note || '-')}
            </p>
            <p className="mt-1">
              <strong>Peringkat &amp; Rata-Rata:</strong>{' '}
              <span className="font-mono font-semibold text-[#0B5D3B]">
                {String(rep.summary?.overall_average ?? 0)}
              </span>
              {bundle.reportSettings.show_rank === 1 && ` · Peringkat Kelas #${String(rep.summary?.class_rank ?? '-')}`}
              {' · '}
              <strong>Keputusan:</strong> {String(rep.homeroomNote?.promotion_decision || 'Naik Kelas / Lanjut Semester')}
            </p>
          </div>

          {/* Pengesahan */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 text-center text-xs pt-2">
            {bundle.reportSettings.show_parent_sig === 1 && (
              <div>
                <p>Orang Tua / Wali</p>
                <div className="h-14" />
                <p className="font-semibold border-t border-slate-400 pt-1">
                  {String(rep.student.parent_name || 'Orang Tua/Wali')}
                </p>
              </div>
            )}
            <div>
              <p>Wali Kelas</p>
              <div className="h-14" />
              <p className="font-semibold border-t border-slate-400 pt-1">
                {String(rep.student.homeroom_teacher_name || 'Wali Kelas')}
              </p>
            </div>
            {bundle.reportSettings.show_pesantren_sig === 1 && (
              <div>
                <p>Ketua Pesantren</p>
                <div className="h-14 flex items-center justify-center">
                  {inst.pesantren_sig_url && (
                    <img src={resolveAssetUrl(inst.pesantren_sig_url, '')} alt="TTD" className="max-h-12 object-contain" />
                  )}
                </div>
                <p className="font-semibold border-t border-slate-400 pt-1">{inst.pesantren_head_name}</p>
              </div>
            )}
            {bundle.reportSettings.show_headmaster_sig === 1 && (
              <div>
                <p>Kepala Madrasah</p>
                <div className="h-14 flex items-center justify-center relative">
                  {inst.stamp_url && (
                    <img src={resolveAssetUrl(inst.stamp_url, '')} alt="Stempel" className="max-h-12 opacity-80 object-contain mr-1" />
                  )}
                  {inst.headmaster_sig_url && (
                    <img src={resolveAssetUrl(inst.headmaster_sig_url, '')} alt="TTD" className="max-h-12 object-contain" />
                  )}
                </div>
                <p className="font-semibold border-t border-slate-400 pt-1">{inst.headmaster_name}</p>
              </div>
            )}
          </div>
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-5">
      {/* PANEL PILIHAN CETAK RAPOR */}
      <div className="rounded-lg border border-slate-200 bg-white p-4 space-y-4 no-print">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-3">
          <div>
            <h2 className="text-sm font-bold text-slate-900">Cetak &amp; Unduh Rapor Digital Santri</h2>
            <p className="text-xs text-slate-500">
              Pilih mode cetak per santri, per kelas sekolah, atau seluruh santri. Gunakan tombol &quot;Lihat Dulu&quot; untuk pratinjau sebelum mengunduh PDF atau mencetak.
            </p>
          </div>
          {!isRestrictedRole && (
            <div className="inline-flex rounded-md border border-slate-200 bg-slate-100 p-0.5 text-xs font-semibold">
              {[
                { id: 'per_santri' as PrintScope, label: 'Per Santri' },
                { id: 'per_kelas' as PrintScope, label: 'Pilih Kelas' },
                { id: 'semua' as PrintScope, label: 'Semua Santri' },
              ].map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => {
                    setPrintScope(tab.id);
                    setShowPreview(false);
                  }}
                  className={`rounded px-3 py-1.5 transition-colors cursor-pointer ${
                    printScope === tab.id ? 'bg-[#0B5D3B] text-white' : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-end justify-between gap-3">
          <div className="flex flex-wrap items-end gap-3">
            {!isRestrictedRole && (printScope === 'per_santri' || printScope === 'per_kelas') && (
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">
                  {printScope === 'per_kelas' ? 'Pilih Kelas Sekolah' : 'Filter Kelas Sekolah'}
                </label>
                <select
                  value={classId}
                  onChange={(e) => {
                    setClassId(e.target.value);
                    if (printScope === 'per_santri') setStudentId('');
                    setShowPreview(false);
                  }}
                  className="rounded-md border border-slate-300 px-3 py-2 text-xs font-semibold"
                >
                  {printScope === 'per_santri' && <option value="">Semua Kelas</option>}
                  {schoolClasses.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>
            )}

            {!isRestrictedRole && printScope === 'per_santri' && (
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Pilih Santri</label>
                <select
                  value={studentId}
                  onChange={(e) => {
                    setStudentId(e.target.value);
                    setShowPreview(false);
                  }}
                  className="rounded-md border border-slate-300 px-3 py-2 text-xs font-semibold min-w-[240px]"
                >
                  {students.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.full_name} ({s.school_class_name})
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">Jenis Rapor</label>
              <select
                value={pdfMode}
                onChange={(e) => setPdfMode(e.target.value as 'lengkap' | 'pesantren' | 'tahfidz')}
                className="rounded-md border border-slate-300 px-3 py-2 text-xs font-semibold"
              >
                <option value="lengkap">Rapor Lengkap (Akademik + Pesantren + Tahfidz)</option>
                <option value="pesantren">Rapor Kepesantrenan</option>
                <option value="tahfidz">Rapor Tahfidz Al-Qur&apos;an</option>
              </select>
            </div>
          </div>

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={loadingPreview}
              onClick={handlePreviewClick}
              className="inline-flex items-center gap-1.5 rounded-md bg-[#2563EB] px-4 py-2 text-xs font-semibold text-white hover:bg-[#1D4ED8] disabled:opacity-60 cursor-pointer"
            >
              <Eye className="h-3.5 w-3.5" />
              {loadingPreview ? 'Memuat Pratinjau...' : 'Lihat Dulu'}
            </button>
            <button
              type="button"
              disabled={generating}
              onClick={() => handleDownloadPdf()}
              className="inline-flex items-center gap-1.5 rounded-md bg-[#0B5D3B] px-4 py-2 text-xs font-semibold text-white hover:bg-[#074229] disabled:opacity-60 cursor-pointer"
            >
              <FileDown className="h-3.5 w-3.5" />
              {generating
                ? 'Menyusun PDF...'
                : printScope === 'semua'
                  ? `Unduh PDF Semua (${reportsList.length} Santri)`
                  : printScope === 'per_kelas'
                    ? `Unduh PDF Kelas (${reportsList.length} Santri)`
                    : 'Unduh PDF'}
            </button>
            <button
              type="button"
              onClick={handlePrintNow}
              className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              <Printer className="h-3.5 w-3.5" />
              Print
            </button>
          </div>
        </div>
      </div>

      {/* PROMPT PRATINJAU SEBELUM KLIK LIHAT DULU */}
      {!showPreview && (
        <div className="rounded-lg border border-dashed border-slate-300 bg-white px-6 py-10 text-center space-y-3 no-print">
          <Eye className="h-8 w-8 text-[#2563EB] mx-auto" />
          <div>
            <p className="text-sm font-bold text-slate-900">Pratinjau Rapor Siap Ditampilkan</p>
            <p className="text-xs text-slate-500 mt-1">
              {printScope === 'semua'
                ? `Cakupan terpilih: Semua Santri Aktif (${reportsList.length} santri di seluruh kelas).`
                : printScope === 'per_kelas'
                  ? `Cakupan terpilih: Satu Kelas Sekolah (${reportsList.length} santri).`
                  : `Cakupan terpilih: Per Santri.`}
              {' '}Klik tombol <strong>&quot;Lihat Dulu&quot;</strong> untuk memeriksa tampilan halaman rapor A4 sebelum mengunduh PDF atau mencetak.
            </p>
          </div>
          <button
            type="button"
            disabled={loadingPreview}
            onClick={handlePreviewClick}
            className="inline-flex items-center gap-1.5 rounded-md bg-[#2563EB] px-4 py-2 text-xs font-semibold text-white hover:bg-[#1D4ED8] cursor-pointer"
          >
            <Eye className="h-3.5 w-3.5" />
            Lihat Dulu Sekarang
          </button>
        </div>
      )}

      {/* AREA PRATINJAU ON-SCREEN (TIDAK MENCETAK DUPLIKAT SAAT PRINT) */}
      {showPreview && activePreview && inst && (
        <div className="space-y-4 no-print">
          <div className="rounded-lg border border-slate-200 bg-white px-4 py-3 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="font-bold text-[#0B5D3B]">
                Pratinjau Santri {safeIndex + 1} / {reportsList.length}:
              </span>
              {reportsList.length > 1 ? (
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={safeIndex === 0}
                    onClick={() => setPreviewIndex((i) => Math.max(0, i - 1))}
                    className="rounded border border-slate-300 p-1 hover:bg-slate-50 disabled:opacity-40 cursor-pointer"
                    aria-label="Santri sebelumnya"
                  >
                    <ChevronLeft className="h-3.5 w-3.5" />
                  </button>
                  <select
                    value={safeIndex}
                    onChange={(e) => setPreviewIndex(Number(e.target.value))}
                    className="rounded border border-slate-300 px-2.5 py-1 text-xs font-semibold"
                  >
                    {reportsList.map((r, idx) => (
                      <option key={String(r.student.id)} value={idx}>
                        {idx + 1}. {String(r.student.full_name)} ({String(r.student.school_class_name || '-')})
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    disabled={safeIndex >= reportsList.length - 1}
                    onClick={() => setPreviewIndex((i) => Math.min(reportsList.length - 1, i + 1))}
                    className="rounded border border-slate-300 p-1 hover:bg-slate-50 disabled:opacity-40 cursor-pointer"
                    aria-label="Santri berikutnya"
                  >
                    <ChevronRight className="h-3.5 w-3.5" />
                  </button>
                </div>
              ) : (
                <strong className="text-slate-800">
                  {String(activePreview.student.full_name)} ({String(activePreview.student.school_class_name || '-')})
                </strong>
              )}
            </div>

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={generating}
                onClick={() => handleDownloadPdf()}
                className="inline-flex items-center gap-1.5 rounded-md bg-[#0B5D3B] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[#074229] cursor-pointer"
              >
                <FileDown className="h-3.5 w-3.5" />
                Unduh PDF ({reportsList.length} Santri)
              </button>
              <button
                type="button"
                onClick={handlePrintNow}
                className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                <Printer className="h-3.5 w-3.5" />
                Print Sekarang ({reportsList.length} Santri)
              </button>
            </div>
          </div>

          {renderRaporCard(activePreview, safeIndex)}
        </div>
      )}

      {/* AREA KHUSUS CETAK BROWSER (PRINT ALL REPORTS IN SELECTED SCOPE) */}
      {reportsList.length > 0 && inst && (
        <div className="hidden print:block print-only-area space-y-6">
          {reportsList.map((rep, idx) => renderRaporCard(rep, idx))}
        </div>
      )}
    </div>
  );
}

