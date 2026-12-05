import { useEffect, useState, type ChangeEvent, type FormEvent } from 'react';
import {
  ArrowUpRight,
  Download,
  Edit3,
  FileSpreadsheet,
  Plus,
  Search,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import type {
  ClassRoom,
  MasterDataBundle,
  PesantrenSubject,
  Student,
  Subject,
  Teacher,
} from '../types';
import { apiRequest, fileToSafeImageDataUrl } from '../utils/api';
import { downloadOfficialTemplate, exportRowsToExcel, parseExcelFile } from '../utils/excel';
import { ConfirmModal } from '../components/ConfirmModal';

interface CommonProps {
  master: MasterDataBundle | null;
  activeYearId: number;
  activeSemesterId: number;
  onRefreshMaster: () => void;
  notify: (type: 'success' | 'error' | 'info', text: string) => void;
}

// ============================================================================
// 1. DATA GURU & USTADZ
// ============================================================================
export function TeachersView({ onRefreshMaster, notify }: CommonProps) {
  const [teachers, setTeachers] = useState<Teacher[]>([]);
  const [search, setSearch] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Partial<Teacher> & { password?: string; role_name?: string }>({});
  const [deleteTarget, setDeleteTarget] = useState<Teacher | null>(null);
  const [importErrors, setImportErrors] = useState<Array<{ row: number; message: string }>>([]);

  const loadTeachers = () => {
    apiRequest<Teacher[]>('/api/teachers').then(setTeachers).catch(() => {});
  };

  useEffect(() => {
    loadTeachers();
  }, []);

  const filtered = teachers.filter((t) =>
    `${t.full_name} ${t.nik_nip} ${t.subjects_taught} ${t.task_field}`.toLowerCase().includes(search.toLowerCase())
  );

  async function handleSave(e: FormEvent) {
    e.preventDefault();
    try {
      if (editing.id) {
        await apiRequest(`/api/teachers/${editing.id}`, { method: 'PUT', body: JSON.stringify(editing) });
        notify('success', 'Data guru & ustadz berhasil diperbarui.');
      } else {
        await apiRequest('/api/teachers', { method: 'POST', body: JSON.stringify(editing) });
        notify('success', 'Data guru & ustadz baru berhasil ditambahkan.');
      }
      setModalOpen(false);
      loadTeachers();
      onRefreshMaster();
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Gagal menyimpan data guru.');
    }
  }

  async function handleDelete() {
    if (!deleteTarget) return;
    try {
      await apiRequest(`/api/teachers/${deleteTarget.id}`, { method: 'DELETE' });
      notify('success', `Guru ${deleteTarget.full_name} berhasil dihapus.`);
      setDeleteTarget(null);
      loadTeachers();
      onRefreshMaster();
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Gagal menghapus guru.');
    }
  }

  async function handleImportExcel(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const rows = await parseExcelFile(file);
      const res = await apiRequest<{ imported: number; errors: Array<{ row: number; message: string }> }>(
        '/api/teachers/import',
        { method: 'POST', body: JSON.stringify({ rows }) }
      );
      setImportErrors(res.errors);
      notify('success', `Impor selesai: ${res.imported} guru berhasil masuk database.`);
      loadTeachers();
      onRefreshMaster();
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Gagal mengimpor file Excel.');
    } finally {
      e.target.value = '';
    }
  }

  return (
    <div className="space-y-4">
      <div className="rounded-lg border border-slate-200 bg-white p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="relative flex-1 min-w-[240px] max-w-md">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
          <input
            type="text"
            placeholder="Cari nama guru, NIK/NIP, atau mapel..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full rounded-md border border-slate-300 pl-9 pr-3 py-2 text-sm"
          />
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => downloadOfficialTemplate('guru')}
            className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
          >
            <FileSpreadsheet className="h-3.5 w-3.5 text-emerald-700" />
            Template Excel
          </button>
          <label className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer">
            <Upload className="h-3.5 w-3.5 text-blue-600" />
            Impor Excel
            <input type="file" accept=".xlsx,.xls" onChange={handleImportExcel} className="hidden" />
          </label>
          <button
            type="button"
            onClick={() =>
              exportRowsToExcel(
                filtered.map((t) => ({
                  'NIK/NIP': t.nik_nip,
                  'Nama Lengkap': t.full_name,
                  'L/P': t.gender,
                  Pendidikan: t.education,
                  'Mata Pelajaran': t.subjects_taught,
                  'Bidang Tugas': t.task_field,
                  Status: t.is_active ? 'Aktif' : 'Nonaktif',
                })),
                'Data_Guru',
                'Data_Guru_MAPQ_Assalaam.xlsx'
              )
            }
            className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
          >
            <Download className="h-3.5 w-3.5 text-emerald-700" />
            Ekspor Excel
          </button>
          <button
            type="button"
            onClick={() => {
              setEditing({ gender: 'L', education: 'S1', is_active: 1, task_field: 'Guru Mapel', role_name: 'Guru' });
              setModalOpen(true);
            }}
            className="inline-flex items-center gap-1.5 rounded-md bg-[#2563EB] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#1D4ED8] cursor-pointer"
          >
            <Plus className="h-3.5 w-3.5" />
            Tambah Guru
          </button>
        </div>
      </div>

      {importErrors.length > 0 && (
        <div className="rounded-lg border border-amber-300 bg-amber-50 p-4 text-xs">
          <div className="flex items-center justify-between mb-2">
            <span className="font-bold text-amber-900">Laporan Kesalahan Impor Excel ({importErrors.length} baris):</span>
            <button type="button" onClick={() => setImportErrors([])} className="text-amber-700 underline">
              Tutup
            </button>
          </div>
          <ul className="list-disc pl-4 space-y-0.5 text-amber-800">
            {importErrors.map((er, i) => (
              <li key={i}>
                Baris {er.row}: {er.message}
              </li>
            ))}
          </ul>
        </div>
      )}

      <div className="rounded-lg border border-slate-200 bg-white overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 uppercase">
              <tr>
                <th className="px-4 py-3">NIK / NIP</th>
                <th className="px-4 py-3">Nama Lengkap</th>
                <th className="px-4 py-3">L/P</th>
                <th className="px-4 py-3">Pendidikan</th>
                <th className="px-4 py-3">Mapel Diampu</th>
                <th className="px-4 py-3">Bidang Tugas</th>
                <th className="px-4 py-3">Akun</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3 text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {filtered.map((t) => (
                <tr key={t.id} className="hover:bg-slate-50">
                  <td className="px-4 py-2.5 font-mono tabular-nums text-slate-700">{t.nik_nip}</td>
                  <td className="px-4 py-2.5 font-semibold text-slate-900">{t.full_name}</td>
                  <td className="px-4 py-2.5">{t.gender}</td>
                  <td className="px-4 py-2.5">{t.education}</td>
                  <td className="px-4 py-2.5 text-slate-600">{t.subjects_taught || '-'}</td>
                  <td className="px-4 py-2.5 text-slate-600">{t.task_field}</td>
                  <td className="px-4 py-2.5 font-mono text-slate-600">{t.username || '-'}</td>
                  <td className="px-4 py-2.5">
                    <span className={t.is_active ? 'font-semibold text-emerald-700' : 'text-slate-400'}>
                      {t.is_active ? 'Aktif' : 'Nonaktif'}
                    </span>
                  </td>
                  <td className="px-4 py-2.5 text-right whitespace-nowrap">
                    <button
                      type="button"
                      onClick={() => {
                        setEditing(t);
                        setModalOpen(true);
                      }}
                      className="inline-flex items-center gap-1 rounded border border-slate-300 px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-100 mr-1.5 cursor-pointer"
                    >
                      <Edit3 className="h-3 w-3" />
                      Edit
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeleteTarget(t)}
                      className="inline-flex items-center gap-1 rounded border border-red-200 px-2 py-1 text-[11px] font-medium text-red-600 hover:bg-red-50 cursor-pointer"
                    >
                      <Trash2 className="h-3 w-3" />
                      Hapus
                    </button>
                  </td>
                </tr>
              ))}
              {filtered.length === 0 && (
                <tr>
                  <td colSpan={9} className="px-4 py-8 text-center text-slate-400">
                    Tidak ada data guru yang sesuai.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Modal Tambah / Edit Guru */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="w-full max-w-xl rounded-lg border border-slate-200 bg-white p-6 shadow-xl max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between pb-3 border-b border-slate-200">
              <h3 className="text-base font-bold text-slate-900">
                {editing.id ? 'Edit Data Guru & Ustadz' : 'Tambah Guru & Ustadz Baru'}
              </h3>
              <button type="button" onClick={() => setModalOpen(false)} className="rounded p-1 text-slate-400 hover:bg-slate-100">
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={handleSave} className="mt-4 grid sm:grid-cols-2 gap-3.5">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">NIK / NIP</label>
                <input
                  type="text"
                  required
                  value={editing.nik_nip || ''}
                  onChange={(e) => setEditing({ ...editing, nik_nip: e.target.value })}
                  className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm font-mono"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Nama Lengkap &amp; Gelar</label>
                <input
                  type="text"
                  required
                  value={editing.full_name || ''}
                  onChange={(e) => setEditing({ ...editing, full_name: e.target.value })}
                  className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Jenis Kelamin</label>
                <select
                  value={editing.gender || 'L'}
                  onChange={(e) => setEditing({ ...editing, gender: e.target.value as 'L' | 'P' })}
                  className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
                >
                  <option value="L">Laki-laki</option>
                  <option value="P">Perempuan</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Pendidikan Terakhir</label>
                <input
                  type="text"
                  value={editing.education || 'S1'}
                  onChange={(e) => setEditing({ ...editing, education: e.target.value })}
                  className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Mata Pelajaran Diampu</label>
                <input
                  type="text"
                  value={editing.subjects_taught || ''}
                  onChange={(e) => setEditing({ ...editing, subjects_taught: e.target.value })}
                  className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Bidang Tugas</label>
                <input
                  type="text"
                  value={editing.task_field || ''}
                  onChange={(e) => setEditing({ ...editing, task_field: e.target.value })}
                  className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Username Login (Opsional)</label>
                <input
                  type="text"
                  value={editing.username || ''}
                  onChange={(e) => setEditing({ ...editing, username: e.target.value })}
                  className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm font-mono"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  {editing.id ? 'Password Baru (Kosongkan jika tetap)' : 'Password Login'}
                </label>
                <input
                  type="password"
                  value={editing.password || ''}
                  onChange={(e) => setEditing({ ...editing, password: e.target.value })}
                  className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Status Aktif</label>
                <select
                  value={editing.is_active ?? 1}
                  onChange={(e) => setEditing({ ...editing, is_active: Number(e.target.value) })}
                  className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
                >
                  <option value={1}>Aktif</option>
                  <option value={0}>Nonaktif</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Foto Profil</label>
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  onChange={async (e) => {
                    const f = e.target.files?.[0];
                    if (f) {
                      const url = await fileToSafeImageDataUrl(f);
                      setEditing({ ...editing, photo_url: url });
                    }
                  }}
                  className="w-full text-xs"
                />
              </div>

              <div className="sm:col-span-2 pt-3 flex justify-end gap-2 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="rounded-md border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  className="rounded-md bg-[#2563EB] px-4 py-2 text-sm font-semibold text-white hover:bg-[#1D4ED8]"
                >
                  Simpan Guru
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <ConfirmModal
        open={Boolean(deleteTarget)}
        title="Konfirmasi Hapus Data Guru"
        message={`Apakah Anda yakin ingin menghapus data ${deleteTarget?.full_name}?`}
        onConfirm={handleDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}

// ============================================================================
// 2. DATA SANTRI (SISWA), MUTASI, NAIK KELAS & ALUMNI
// ============================================================================
export function StudentsView({ master, onRefreshMaster, notify }: CommonProps) {
  const [students, setStudents] = useState<Student[]>([]);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('Aktif');
  const [classFilter, setClassFilter] = useState('');
  const [selectedIds, setSelectedIds] = useState<number[]>([]);
  const [promoteClassId, setPromoteClassId] = useState<number>(0);

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Partial<Student>>({});
  const [deleteTarget, setDeleteTarget] = useState<Student | null>(null);
  const [importErrors, setImportErrors] = useState<Array<{ row: number; message: string }>>([]);

  const loadStudents = () => {
    const params = new URLSearchParams({ status: statusFilter });
    if (classFilter) params.set('classId', classFilter);
    apiRequest<Student[]>(`/api/students?${params.toString()}`).then(setStudents).catch(() => {});
  };

  useEffect(() => {
    loadStudents();
  }, [statusFilter, classFilter]);

  const filtered = students.filter((s) =>
    `${s.full_name} ${s.nis} ${s.nisn} ${s.school_class_name || ''} ${s.pesantren_class_name || ''}`
      .toLowerCase()
      .includes(search.toLowerCase())
  );

  const schoolClasses = master?.classes.filter((c) => c.type === 'sekolah') || [];
  const pesantrenClasses = master?.classes.filter((c) => c.type === 'pesantren') || [];

  async function handleSave(e: FormEvent) {
    e.preventDefault();
    try {
      if (editing.id) {
        await apiRequest(`/api/students/${editing.id}`, { method: 'PUT', body: JSON.stringify(editing) });
        notify('success', 'Data santri berhasil diperbarui.');
      } else {
        await apiRequest('/api/students', { method: 'POST', body: JSON.stringify(editing) });
        notify('success', 'Santri baru berhasil ditambahkan ke database.');
      }
      setModalOpen(false);
      loadStudents();
      onRefreshMaster();
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Gagal menyimpan data santri.');
    }
  }

  async function handleDelete() {
    if (!deleteTarget) return;
    try {
      await apiRequest(`/api/students/${deleteTarget.id}`, { method: 'DELETE' });
      notify('success', `Santri ${deleteTarget.full_name} dihapus.`);
      setDeleteTarget(null);
      loadStudents();
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Gagal menghapus santri.');
    }
  }

  async function handleBulkAction(action: 'naik_kelas' | 'mutasi' | 'alumni') {
    if (selectedIds.length === 0) {
      notify('info', 'Centang minimal satu santri terlebih dahulu.');
      return;
    }
    if (action === 'naik_kelas' && !promoteClassId) {
      notify('info', 'Pilih kelas tujuan naik kelas terlebih dahulu.');
      return;
    }
    try {
      await apiRequest('/api/students/promote', {
        method: 'POST',
        body: JSON.stringify({
          studentIds: selectedIds,
          action,
          targetSchoolClassId: action === 'naik_kelas' ? promoteClassId : null,
        }),
      });
      notify('success', `Berhasil memproses ${selectedIds.length} santri (${action.replace('_', ' ')}).`);
      setSelectedIds([]);
      loadStudents();
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Gagal memproses aksi massal santri.');
    }
  }

  async function handleImportExcel(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const rows = await parseExcelFile(file);
      const res = await apiRequest<{ imported: number; errors: Array<{ row: number; message: string }> }>(
        '/api/students/import',
        { method: 'POST', body: JSON.stringify({ rows }) }
      );
      setImportErrors(res.errors);
      notify('success', `Impor santri: ${res.imported} berhasil masuk database.`);
      loadStudents();
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Gagal mengimpor Excel santri.');
    } finally {
      e.target.value = '';
    }
  }

  return (
    <div className="space-y-4">
      <div className="rounded-lg border border-slate-200 bg-white p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2 flex-1">
            <div className="relative min-w-[220px] flex-1 max-w-xs">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
              <input
                type="text"
                placeholder="Cari NIS, NISN, nama santri..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="w-full rounded-md border border-slate-300 pl-9 pr-3 py-2 text-xs"
              />
            </div>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="rounded-md border border-slate-300 px-3 py-2 text-xs"
            >
              <option value="Aktif">Status: Aktif</option>
              <option value="Mutasi">Status: Mutasi</option>
              <option value="Alumni">Status: Alumni</option>
              <option value="Semua">Semua Status</option>
            </select>
            <select
              value={classFilter}
              onChange={(e) => setClassFilter(e.target.value)}
              className="rounded-md border border-slate-300 px-3 py-2 text-xs"
            >
              <option value="">Semua Kelas</option>
              {master?.classes.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.type === 'sekolah' ? 'Sekolah: ' : 'Pesantren: '}
                  {c.name}
                </option>
              ))}
            </select>
          </div>

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => downloadOfficialTemplate('santri')}
              className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              <FileSpreadsheet className="h-3.5 w-3.5 text-emerald-700" />
              Template Excel
            </button>
            <label className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer">
              <Upload className="h-3.5 w-3.5 text-blue-600" />
              Impor Excel
              <input type="file" accept=".xlsx,.xls" onChange={handleImportExcel} className="hidden" />
            </label>
            <button
              type="button"
              onClick={() =>
                exportRowsToExcel(
                  filtered.map((s) => ({
                    NIS: s.nis,
                    NISN: s.nisn,
                    NIK: s.nik,
                    'Nama Lengkap': s.full_name,
                    'L/P': s.gender,
                    'Tempat Lahir': s.birth_place,
                    'Tanggal Lahir': s.birth_date,
                    'Nama Orang Tua': s.parent_name,
                    'HP Orang Tua': s.parent_phone,
                    'Kelas Sekolah': s.school_class_name || '',
                    'Kelas Pesantren': s.pesantren_class_name || '',
                    'Tahun Masuk': s.entry_year,
                    Status: s.status,
                  })),
                  'Data_Santri',
                  'Data_Santri_MAPQ_Assalaam.xlsx'
                )
              }
              className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              <Download className="h-3.5 w-3.5 text-emerald-700" />
              Ekspor Excel
            </button>
            <button
              type="button"
              onClick={() => {
                setEditing({
                  gender: 'L',
                  entry_year: 2026,
                  status: 'Aktif',
                  school_class_id: schoolClasses[0]?.id || null,
                  pesantren_class_id: pesantrenClasses[0]?.id || null,
                });
                setModalOpen(true);
              }}
              className="inline-flex items-center gap-1 rounded-md bg-[#2563EB] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#1D4ED8] cursor-pointer"
            >
              <Plus className="h-3.5 w-3.5" />
              Tambah Santri
            </button>
          </div>
        </div>

        {/* Mutasi / Naik Kelas / Alumni Bar */}
        {selectedIds.length > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs">
            <span className="font-semibold text-[#0B5D3B]">{selectedIds.length} santri dipilih</span>
            <div className="flex flex-wrap items-center gap-2">
              <select
                value={promoteClassId}
                onChange={(e) => setPromoteClassId(Number(e.target.value))}
                className="rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
              >
                <option value={0}>Pilih Kelas Tujuan Naik Kelas...</option>
                {schoolClasses.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={() => handleBulkAction('naik_kelas')}
                className="inline-flex items-center gap-1 rounded bg-[#0B5D3B] px-3 py-1.5 font-semibold text-white hover:bg-[#074229] cursor-pointer"
              >
                <ArrowUpRight className="h-3.5 w-3.5" />
                Naik Kelas
              </button>
              <button
                type="button"
                onClick={() => handleBulkAction('mutasi')}
                className="rounded bg-amber-600 px-3 py-1.5 font-semibold text-white hover:bg-amber-700 cursor-pointer"
              >
                Mutasi Keluar
              </button>
              <button
                type="button"
                onClick={() => handleBulkAction('alumni')}
                className="rounded bg-indigo-600 px-3 py-1.5 font-semibold text-white hover:bg-indigo-700 cursor-pointer"
              >
                Jadikan Alumni
              </button>
            </div>
          </div>
        )}
      </div>

      {importErrors.length > 0 && (
        <div className="rounded-lg border border-amber-300 bg-amber-50 p-4 text-xs">
          <div className="flex items-center justify-between mb-1.5">
            <span className="font-bold text-amber-900">Laporan Kesalahan Impor Santri ({importErrors.length} baris):</span>
            <button type="button" onClick={() => setImportErrors([])} className="text-amber-700 underline">
              Tutup
            </button>
          </div>
          <ul className="list-disc pl-4 space-y-0.5 text-amber-800">
            {importErrors.map((er, i) => (
              <li key={i}>
                Baris {er.row}: {er.message}
              </li>
            ))}
          </ul>
        </div>
      )}

      <div className="rounded-lg border border-slate-200 bg-white overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 uppercase">
              <tr>
                <th className="px-3 py-3">
                  <input
                    type="checkbox"
                    checked={filtered.length > 0 && selectedIds.length === filtered.length}
                    onChange={(e) => setSelectedIds(e.target.checked ? filtered.map((s) => s.id) : [])}
                  />
                </th>
                <th className="px-3 py-3">NIS / NISN</th>
                <th className="px-3 py-3">Nama Lengkap</th>
                <th className="px-3 py-3">L/P</th>
                <th className="px-3 py-3">Kelas Sekolah</th>
                <th className="px-3 py-3">Kelas Pesantren</th>
                <th className="px-3 py-3">Orang Tua &amp; HP</th>
                <th className="px-3 py-3">Status</th>
                <th className="px-3 py-3 text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {filtered.map((s) => (
                <tr key={s.id} className="hover:bg-slate-50">
                  <td className="px-3 py-2.5">
                    <input
                      type="checkbox"
                      checked={selectedIds.includes(s.id)}
                      onChange={(e) =>
                        setSelectedIds((prev) =>
                          e.target.checked ? [...prev, s.id] : prev.filter((id) => id !== s.id)
                        )
                      }
                    />
                  </td>
                  <td className="px-3 py-2.5 font-mono tabular-nums">
                    <div className="font-semibold text-slate-800">{s.nis}</div>
                    <div className="text-[11px] text-slate-400">{s.nisn}</div>
                  </td>
                  <td className="px-3 py-2.5 font-semibold text-slate-900">{s.full_name}</td>
                  <td className="px-3 py-2.5">{s.gender}</td>
                  <td className="px-3 py-2.5 font-medium text-[#0B5D3B]">{s.school_class_name || '-'}</td>
                  <td className="px-3 py-2.5 text-slate-700">{s.pesantren_class_name || '-'}</td>
                  <td className="px-3 py-2.5">
                    <div>{s.parent_name || '-'}</div>
                    <div className="font-mono text-[11px] text-slate-400">{s.parent_phone}</div>
                  </td>
                  <td className="px-3 py-2.5">
                    <span
                      className={`font-semibold ${
                        s.status === 'Aktif'
                          ? 'text-emerald-700'
                          : s.status === 'Alumni'
                            ? 'text-indigo-700'
                            : 'text-amber-700'
                      }`}
                    >
                      {s.status}
                    </span>
                  </td>
                  <td className="px-3 py-2.5 text-right whitespace-nowrap">
                    <button
                      type="button"
                      onClick={() => {
                        setEditing(s);
                        setModalOpen(true);
                      }}
                      className="inline-flex items-center gap-1 rounded border border-slate-300 px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-100 mr-1.5 cursor-pointer"
                    >
                      <Edit3 className="h-3 w-3" />
                      Edit
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeleteTarget(s)}
                      className="inline-flex items-center gap-1 rounded border border-red-200 px-2 py-1 text-[11px] font-medium text-red-600 hover:bg-red-50 cursor-pointer"
                    >
                      <Trash2 className="h-3 w-3" />
                      Hapus
                    </button>
                  </td>
                </tr>
              ))}
              {filtered.length === 0 && (
                <tr>
                  <td colSpan={9} className="px-4 py-8 text-center text-slate-400">
                    Tidak ada data santri yang cocok.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Modal Tambah / Edit Santri */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="w-full max-w-2xl rounded-lg border border-slate-200 bg-white p-6 shadow-xl max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between pb-3 border-b border-slate-200">
              <h3 className="text-base font-bold text-slate-900">
                {editing.id ? 'Edit Biodata Santri' : 'Tambah Santri Baru'}
              </h3>
              <button type="button" onClick={() => setModalOpen(false)} className="rounded p-1 text-slate-400 hover:bg-slate-100">
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={handleSave} className="mt-4 grid sm:grid-cols-2 gap-3.5">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">NIS</label>
                <input
                  type="text"
                  required
                  value={editing.nis || ''}
                  onChange={(e) => setEditing({ ...editing, nis: e.target.value })}
                  className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm font-mono"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">NISN</label>
                <input
                  type="text"
                  required
                  value={editing.nisn || ''}
                  onChange={(e) => setEditing({ ...editing, nisn: e.target.value })}
                  className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm font-mono"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">NIK</label>
                <input
                  type="text"
                  value={editing.nik || ''}
                  onChange={(e) => setEditing({ ...editing, nik: e.target.value })}
                  className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm font-mono"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Nama Lengkap</label>
                <input
                  type="text"
                  required
                  value={editing.full_name || ''}
                  onChange={(e) => setEditing({ ...editing, full_name: e.target.value })}
                  className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Jenis Kelamin</label>
                <select
                  value={editing.gender || 'L'}
                  onChange={(e) => setEditing({ ...editing, gender: e.target.value as 'L' | 'P' })}
                  className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
                >
                  <option value="L">Laki-laki</option>
                  <option value="P">Perempuan</option>
                </select>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Tempat Lahir</label>
                  <input
                    type="text"
                    value={editing.birth_place || ''}
                    onChange={(e) => setEditing({ ...editing, birth_place: e.target.value })}
                    className="w-full rounded-md border border-slate-300 px-2.5 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Tgl Lahir</label>
                  <input
                    type="date"
                    value={editing.birth_date || ''}
                    onChange={(e) => setEditing({ ...editing, birth_date: e.target.value })}
                    className="w-full rounded-md border border-slate-300 px-2.5 py-2 text-sm"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Kelas Sekolah</label>
                <select
                  value={editing.school_class_id || ''}
                  onChange={(e) => setEditing({ ...editing, school_class_id: Number(e.target.value) || null })}
                  className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
                >
                  <option value="">-- Pilih Kelas Sekolah --</option>
                  {schoolClasses.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Kelas Pesantren</label>
                <select
                  value={editing.pesantren_class_id || ''}
                  onChange={(e) => setEditing({ ...editing, pesantren_class_id: Number(e.target.value) || null })}
                  className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
                >
                  <option value="">-- Pilih Kelas Pesantren --</option>
                  {pesantrenClasses.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Nama Orang Tua / Wali</label>
                <input
                  type="text"
                  value={editing.parent_name || ''}
                  onChange={(e) => setEditing({ ...editing, parent_name: e.target.value })}
                  className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Nomor HP Orang Tua</label>
                <input
                  type="text"
                  value={editing.parent_phone || ''}
                  onChange={(e) => setEditing({ ...editing, parent_phone: e.target.value })}
                  className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm font-mono"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-slate-700 mb-1">Alamat</label>
                <input
                  type="text"
                  value={editing.address || ''}
                  onChange={(e) => setEditing({ ...editing, address: e.target.value })}
                  className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Tahun Masuk</label>
                <input
                  type="number"
                  value={editing.entry_year || 2026}
                  onChange={(e) => setEditing({ ...editing, entry_year: Number(e.target.value) })}
                  className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm font-mono"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Status Santri</label>
                <select
                  value={editing.status || 'Aktif'}
                  onChange={(e) => setEditing({ ...editing, status: e.target.value as 'Aktif' | 'Mutasi' | 'Alumni' })}
                  className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
                >
                  <option value="Aktif">Aktif</option>
                  <option value="Mutasi">Mutasi</option>
                  <option value="Alumni">Alumni</option>
                </select>
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-slate-700 mb-1">Foto Santri</label>
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  onChange={async (e) => {
                    const f = e.target.files?.[0];
                    if (f) {
                      const url = await fileToSafeImageDataUrl(f);
                      setEditing({ ...editing, photo_url: url });
                    }
                  }}
                  className="w-full text-xs"
                />
              </div>

              <div className="sm:col-span-2 pt-3 flex justify-end gap-2 border-t border-slate-200">
                <button type="button" onClick={() => setModalOpen(false)} className="rounded-md border border-slate-300 px-4 py-2 text-sm">
                  Batal
                </button>
                <button type="submit" className="rounded-md bg-[#2563EB] px-4 py-2 text-sm font-semibold text-white hover:bg-[#1D4ED8]">
                  Simpan Santri
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <ConfirmModal
        open={Boolean(deleteTarget)}
        title="Konfirmasi Hapus Data Santri"
        message={`Hapus santri ${deleteTarget?.full_name} (NIS ${deleteTarget?.nis})? Seluruh nilai terkait santri ini juga akan dihapus.`}
        onConfirm={handleDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}

// ============================================================================
// 3. KELAS SEKOLAH DAN PESANTREN
// ============================================================================
export function ClassesView({ master, onRefreshMaster, notify }: CommonProps) {
  const [form, setForm] = useState<Partial<ClassRoom>>({ type: 'sekolah', grade_level: 10, name: '' });
  const [deleteTarget, setDeleteTarget] = useState<ClassRoom | null>(null);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    try {
      if (form.id) {
        await apiRequest(`/api/classes/${form.id}`, { method: 'PUT', body: JSON.stringify(form) });
        notify('success', 'Data kelas berhasil diperbarui.');
      } else {
        await apiRequest('/api/classes', { method: 'POST', body: JSON.stringify(form) });
        notify('success', 'Kelas baru berhasil ditambahkan.');
      }
      setForm({ type: 'sekolah', grade_level: 10, name: '', homeroom_teacher_id: null });
      onRefreshMaster();
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Gagal menyimpan kelas.');
    }
  }

  async function handleDelete() {
    if (!deleteTarget) return;
    try {
      await apiRequest(`/api/classes/${deleteTarget.id}`, { method: 'DELETE' });
      notify('success', `Kelas ${deleteTarget.name} dihapus.`);
      setDeleteTarget(null);
      onRefreshMaster();
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Gagal menghapus kelas.');
    }
  }

  return (
    <div className="grid lg:grid-cols-12 gap-5">
      <div className="lg:col-span-4 rounded-lg border border-slate-200 bg-white p-5 h-fit">
        <h2 className="text-sm font-bold text-slate-900 mb-3">
          {form.id ? 'Edit Kelas' : 'Tambah Kelas Sekolah / Pesantren'}
        </h2>
        <form onSubmit={handleSubmit} className="space-y-3">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Jenis Kelas</label>
            <select
              value={form.type || 'sekolah'}
              onChange={(e) => setForm({ ...form, type: e.target.value as 'sekolah' | 'pesantren' })}
              className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
            >
              <option value="sekolah">Kelas Sekolah (Madrasah)</option>
              <option value="pesantren">Kelas Pesantren (Kitab / Tahfidz)</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Nama Kelas</label>
            <input
              type="text"
              required
              placeholder="Misal: X-A atau Kitab Ula"
              value={form.name || ''}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Tingkat (Kelas)</label>
            <select
              value={form.grade_level || 10}
              onChange={(e) => setForm({ ...form, grade_level: Number(e.target.value) })}
              className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
            >
              <option value={10}>Kelas X (10)</option>
              <option value={11}>Kelas XI (11)</option>
              <option value={12}>Kelas XII (12)</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Wali Kelas / Pembimbing</label>
            <select
              value={form.homeroom_teacher_id || ''}
              onChange={(e) => setForm({ ...form, homeroom_teacher_id: Number(e.target.value) || null })}
              className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
            >
              <option value="">-- Pilih Guru / Ustadz --</option>
              {master?.teachers.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.full_name}
                </option>
              ))}
            </select>
          </div>
          <div className="flex gap-2 pt-2">
            <button
              type="submit"
              className="flex-1 rounded-md bg-[#2563EB] px-4 py-2 text-xs font-semibold text-white hover:bg-[#1D4ED8] cursor-pointer"
            >
              {form.id ? 'Simpan Perubahan' : 'Tambah Kelas'}
            </button>
            {form.id && (
              <button
                type="button"
                onClick={() => setForm({ type: 'sekolah', grade_level: 10, name: '' })}
                className="rounded-md border border-slate-300 px-3 py-2 text-xs"
              >
                Batal
              </button>
            )}
          </div>
        </form>
      </div>

      <div className="lg:col-span-8 rounded-lg border border-slate-200 bg-white overflow-hidden">
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-200">
          <h2 className="text-sm font-bold text-slate-900">Daftar Kelas Sekolah &amp; Pesantren</h2>
          <button
            type="button"
            onClick={() =>
              exportRowsToExcel(
                (master?.classes || []).map((c) => ({
                  Tipe: c.type,
                  'Nama Kelas': c.name,
                  Tingkat: c.grade_level,
                  'Wali Kelas': c.homeroom_teacher_name || '',
                })),
                'Data_Kelas',
                'Data_Kelas_MAPQ_Assalaam.xlsx'
              )
            }
            className="inline-flex items-center gap-1 rounded border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
          >
            <Download className="h-3.5 w-3.5 text-emerald-700" />
            Ekspor Excel
          </button>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 uppercase">
              <tr>
                <th className="px-4 py-3">Kategori</th>
                <th className="px-4 py-3">Nama Kelas</th>
                <th className="px-4 py-3">Tingkat</th>
                <th className="px-4 py-3">Wali Kelas / Pembimbing</th>
                <th className="px-4 py-3 text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {master?.classes.map((c) => (
                <tr key={c.id} className="hover:bg-slate-50">
                  <td className="px-4 py-2.5 font-semibold text-[#0B5D3B]">
                    {c.type === 'sekolah' ? 'Kelas Sekolah' : 'Kelas Pesantren'}
                  </td>
                  <td className="px-4 py-2.5 font-semibold text-slate-900">{c.name}</td>
                  <td className="px-4 py-2.5 font-mono">Kelas {c.grade_level}</td>
                  <td className="px-4 py-2.5 text-slate-700">{c.homeroom_teacher_name || '-'}</td>
                  <td className="px-4 py-2.5 text-right whitespace-nowrap">
                    <button
                      type="button"
                      onClick={() => setForm(c)}
                      className="rounded border border-slate-300 px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-100 mr-1.5 cursor-pointer"
                    >
                      Edit
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeleteTarget(c)}
                      className="rounded border border-red-200 px-2 py-1 text-[11px] font-medium text-red-600 hover:bg-red-50 cursor-pointer"
                    >
                      Hapus
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <ConfirmModal
        open={Boolean(deleteTarget)}
        title="Konfirmasi Hapus Kelas"
        message={`Hapus kelas ${deleteTarget?.name}?`}
        onConfirm={handleDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}

// ============================================================================
// 4. MATA PELAJARAN & MATERI KEPESANTRENAN
// ============================================================================
export function SubjectsView({ master, onRefreshMaster, notify }: CommonProps) {
  const [tab, setTab] = useState<'akademik' | 'pesantren'>('akademik');
  const [gradeFilter, setGradeFilter] = useState<number>(10);
  const [subjForm, setSubjForm] = useState<Partial<Subject>>({
    code: '',
    name: '',
    category: 'Akademik Pesantren',
    group_name: 'Kepesantrenan Inti',
    kkm: 75,
    target_score: 85,
    weight_daily: 40,
    weight_exam: 60,
  });
  const [pesForm, setPesForm] = useState<Partial<PesantrenSubject>>({
    grade_level: 10,
    category: 'KEASALAMAN',
    name: '',
    kkm: 75,
  });

  async function saveSubject(e: FormEvent) {
    e.preventDefault();
    try {
      if (subjForm.id) {
        await apiRequest(`/api/subjects/${subjForm.id}`, { method: 'PUT', body: JSON.stringify(subjForm) });
      } else {
        await apiRequest('/api/subjects', { method: 'POST', body: JSON.stringify(subjForm) });
      }
      notify('success', 'Mata pelajaran berhasil disimpan.');
      setSubjForm({
        code: '',
        name: '',
        category: 'Akademik Pesantren',
        group_name: 'Kepesantrenan Inti',
        kkm: 75,
        target_score: 85,
        weight_daily: 40,
        weight_exam: 60,
      });
      onRefreshMaster();
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Gagal menyimpan mata pelajaran.');
    }
  }

  async function savePesSubj(e: FormEvent) {
    e.preventDefault();
    try {
      if (pesForm.id) {
        await apiRequest(`/api/pesantren-subjects/${pesForm.id}`, { method: 'PUT', body: JSON.stringify(pesForm) });
      } else {
        await apiRequest('/api/pesantren-subjects', { method: 'POST', body: JSON.stringify(pesForm) });
      }
      notify('success', 'Materi kepesantrenan berhasil disimpan.');
      setPesForm({ grade_level: gradeFilter as 10 | 11 | 12, category: 'KEASALAMAN', name: '', kkm: 75 });
      onRefreshMaster();
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Gagal menyimpan materi kepesantrenan.');
    }
  }

  const pesList = (master?.pesantrenSubjects || []).filter((p) => p.grade_level === gradeFilter);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex rounded-lg bg-slate-200/70 p-1">
          <button
            type="button"
            onClick={() => setTab('akademik')}
            className={`rounded-md px-4 py-1.5 text-xs font-semibold cursor-pointer ${
              tab === 'akademik' ? 'bg-white text-[#0B5D3B] shadow-xs' : 'text-slate-600'
            }`}
          >
            Akademik Pesantren
          </button>
          <button
            type="button"
            onClick={() => setTab('pesantren')}
            className={`rounded-md px-4 py-1.5 text-xs font-semibold cursor-pointer ${
              tab === 'pesantren' ? 'bg-white text-[#0B5D3B] shadow-xs' : 'text-slate-600'
            }`}
          >
            Materi Kepesantrenan (Kelas 10 / 11 / 12)
          </button>
        </div>

        <button
          type="button"
          onClick={() =>
            exportRowsToExcel(
              (master?.subjects || []).map((s) => ({
                Kode: s.code,
                'Nama Mapel': s.name,
                Kategori: s.category,
                KKM: s.kkm,
                Target: s.target_score,
              })),
              'Mata_Pelajaran',
              'Mata_Pelajaran_MAPQ_Assalaam.xlsx'
            )
          }
          className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
        >
          <Download className="h-3.5 w-3.5 text-emerald-700" />
          Ekspor Excel Mapel
        </button>
      </div>

      {tab === 'akademik' ? (
        <div className="grid lg:grid-cols-12 gap-5">
          <form onSubmit={saveSubject} className="lg:col-span-4 rounded-lg border border-slate-200 bg-white p-5 space-y-3 h-fit">
            <h3 className="text-sm font-bold text-slate-900">{subjForm.id ? 'Edit Mapel' : 'Tambah Mata Pelajaran'}</h3>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Kode Mapel</label>
              <input
                type="text"
                required
                value={subjForm.code || ''}
                onChange={(e) => setSubjForm({ ...subjForm, code: e.target.value })}
                className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm font-mono"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Nama Mata Pelajaran</label>
              <input
                type="text"
                required
                value={subjForm.name || ''}
                onChange={(e) => setSubjForm({ ...subjForm, name: e.target.value })}
                className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">KKM</label>
                <input
                  type="number"
                  value={subjForm.kkm ?? 75}
                  onChange={(e) => setSubjForm({ ...subjForm, kkm: Number(e.target.value) })}
                  className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm font-mono"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Target Nilai</label>
                <input
                  type="number"
                  value={subjForm.target_score ?? 85}
                  onChange={(e) => setSubjForm({ ...subjForm, target_score: Number(e.target.value) })}
                  className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm font-mono"
                />
              </div>
            </div>
            <button type="submit" className="w-full rounded-md bg-[#2563EB] py-2 text-xs font-semibold text-white hover:bg-[#1D4ED8] cursor-pointer">
              Simpan Mata Pelajaran
            </button>
          </form>

          <div className="lg:col-span-8 rounded-lg border border-slate-200 bg-white overflow-hidden">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 uppercase">
                <tr>
                  <th className="px-4 py-3">Kode</th>
                  <th className="px-4 py-3">Mata Pelajaran</th>
                  <th className="px-4 py-3">Kelompok</th>
                  <th className="px-4 py-3 text-right">KKM</th>
                  <th className="px-4 py-3 text-right">Target</th>
                  <th className="px-4 py-3 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {master?.subjects.map((s) => (
                  <tr key={s.id} className="hover:bg-slate-50">
                    <td className="px-4 py-2.5 font-mono">{s.code}</td>
                    <td className="px-4 py-2.5 font-semibold text-slate-900">{s.name}</td>
                    <td className="px-4 py-2.5 text-slate-600">{s.group_name}</td>
                    <td className="px-4 py-2.5 text-right font-mono tabular-nums">{s.kkm}</td>
                    <td className="px-4 py-2.5 text-right font-mono tabular-nums">{s.target_score}</td>
                    <td className="px-4 py-2.5 text-right">
                      <button
                        type="button"
                        onClick={() => setSubjForm(s)}
                        className="rounded border border-slate-300 px-2.5 py-1 text-[11px] font-medium hover:bg-slate-100 cursor-pointer"
                      >
                        Edit
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 bg-white p-4">
            <div className="flex items-center gap-2">
              <span className="text-xs font-semibold text-slate-600">Pilih Tingkat Kelas:</span>
              {[10, 11, 12].map((lvl) => (
                <button
                  key={lvl}
                  type="button"
                  onClick={() => {
                    setGradeFilter(lvl);
                    setPesForm((prev) => ({ ...prev, grade_level: lvl as 10 | 11 | 12 }));
                  }}
                  className={`rounded-md px-3.5 py-1.5 text-xs font-semibold cursor-pointer ${
                    gradeFilter === lvl ? 'bg-[#0B5D3B] text-white' : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                  }`}
                >
                  Kelas {lvl}
                </button>
              ))}
            </div>

            <form onSubmit={savePesSubj} className="flex flex-wrap items-center gap-2">
              <select
                value={pesForm.category || 'KEASALAMAN'}
                onChange={(e) => setPesForm({ ...pesForm, category: e.target.value as PesantrenSubject['category'] })}
                className="rounded border border-slate-300 px-2.5 py-1.5 text-xs"
              >
                <option value="KEASALAMAN">KEASALAMAN</option>
                <option value="TAHFIDZ">TAHFIDZ</option>
                <option value="KITAB">KITAB</option>
                <option value="KITAB UMUM">KITAB UMUM</option>
                <option value="LUGHOH">LUGHOH</option>
              </select>
              <input
                type="text"
                required
                placeholder="Nama materi kepesantrenan..."
                value={pesForm.name || ''}
                onChange={(e) => setPesForm({ ...pesForm, name: e.target.value })}
                className="rounded border border-slate-300 px-3 py-1.5 text-xs min-w-[200px]"
              />
              <button type="submit" className="rounded bg-[#2563EB] px-3 py-1.5 text-xs font-semibold text-white cursor-pointer">
                {pesForm.id ? 'Update' : 'Tambah Materi'}
              </button>
            </form>
          </div>

          <div className="rounded-lg border border-slate-200 bg-white overflow-hidden">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 uppercase">
                <tr>
                  <th className="px-4 py-3">No</th>
                  <th className="px-4 py-3">Kategori</th>
                  <th className="px-4 py-3">Nama Materi / Kitab / Hafalan</th>
                  <th className="px-4 py-3 text-right">KKM</th>
                  <th className="px-4 py-3 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {pesList.map((p, i) => (
                  <tr key={p.id} className="hover:bg-slate-50">
                    <td className="px-4 py-2 font-mono">{i + 1}</td>
                    <td className="px-4 py-2 font-semibold text-[#0B5D3B]">{p.category}</td>
                    <td className="px-4 py-2 font-medium text-slate-900">{p.name}</td>
                    <td className="px-4 py-2 text-right font-mono">{p.kkm}</td>
                    <td className="px-4 py-2 text-right">
                      <button
                        type="button"
                        onClick={() => setPesForm(p)}
                        className="rounded border border-slate-300 px-2 py-1 text-[11px] hover:bg-slate-100 cursor-pointer"
                      >
                        Edit
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}

// ============================================================================
// 5. DATA GURU MENGAJAR PESANTREN (PEMBAGIAN TUGAS)
// ============================================================================
export function TeacherAssignmentsView({ master, activeYearId, activeSemesterId, notify }: CommonProps) {
  const [rows, setRows] = useState<Array<Record<string, unknown>>>([]);
  const [teacherId, setTeacherId] = useState<number>(0);
  const [subjectId, setSubjectId] = useState<number>(0);
  const [schoolClassId, setSchoolClassId] = useState<number>(0);
  const [pesantrenClassId, setPesantrenClassId] = useState<number>(0);

  const load = () => {
    apiRequest<Array<Record<string, unknown>>>(
      `/api/teacher-assignments?academicYearId=${activeYearId}&semesterId=${activeSemesterId}`
    )
      .then(setRows)
      .catch(() => {});
  };

  useEffect(() => {
    load();
  }, [activeYearId, activeSemesterId]);

  async function handleAdd(e: FormEvent) {
    e.preventDefault();
    if (!teacherId || !subjectId) {
      notify('error', 'Pilih guru dan mata pelajaran terlebih dahulu.');
      return;
    }
    try {
      await apiRequest('/api/teacher-assignments', {
        method: 'POST',
        body: JSON.stringify({
          teacher_id: teacherId,
          subject_id: subjectId,
          school_class_id: schoolClassId || null,
          pesantren_class_id: pesantrenClassId || null,
          academic_year_id: activeYearId,
          semester_id: activeSemesterId,
        }),
      });
      notify('success', 'Tugas mengajar guru berhasil ditetapkan.');
      load();
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Gagal menambah tugas mengajar.');
    }
  }

  return (
    <div className="space-y-4">
      <form onSubmit={handleAdd} className="rounded-lg border border-slate-200 bg-white p-4 grid sm:grid-cols-2 lg:grid-cols-5 gap-3 items-end">
        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1">Guru / Ustadz</label>
          <select
            value={teacherId}
            onChange={(e) => setTeacherId(Number(e.target.value))}
            className="w-full rounded-md border border-slate-300 px-3 py-2 text-xs"
          >
            <option value={0}>-- Pilih Guru --</option>
            {master?.teachers.map((t) => (
              <option key={t.id} value={t.id}>
                {t.full_name}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1">Mata Pelajaran</label>
          <select
            value={subjectId}
            onChange={(e) => setSubjectId(Number(e.target.value))}
            className="w-full rounded-md border border-slate-300 px-3 py-2 text-xs"
          >
            <option value={0}>-- Pilih Mapel --</option>
            {master?.subjects.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1">Kelas Sekolah</label>
          <select
            value={schoolClassId}
            onChange={(e) => setSchoolClassId(Number(e.target.value))}
            className="w-full rounded-md border border-slate-300 px-3 py-2 text-xs"
          >
            <option value={0}>-- Opsional --</option>
            {master?.classes.filter((c) => c.type === 'sekolah').map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1">Kelas Pesantren</label>
          <select
            value={pesantrenClassId}
            onChange={(e) => setPesantrenClassId(Number(e.target.value))}
            className="w-full rounded-md border border-slate-300 px-3 py-2 text-xs"
          >
            <option value={0}>-- Opsional --</option>
            {master?.classes.filter((c) => c.type === 'pesantren').map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </div>
        <button type="submit" className="rounded-md bg-[#2563EB] px-4 py-2 text-xs font-semibold text-white hover:bg-[#1D4ED8] cursor-pointer">
          Tetapkan Tugas
        </button>
      </form>

      <div className="rounded-lg border border-slate-200 bg-white overflow-hidden">
        <div className="flex items-center justify-between px-4 py-3 border-b border-slate-200">
          <h3 className="text-sm font-bold text-slate-900">Daftar Penugasan Guru Mengajar Pesantren</h3>
          <button
            type="button"
            onClick={() =>
              exportRowsToExcel(
                rows.map((r) => ({
                  Guru: r.teacher_name,
                  Mapel: r.subject_name || r.pesantren_subject_name,
                  'Kelas Sekolah': r.school_class_name || '-',
                  'Kelas Pesantren': r.pesantren_class_name || '-',
                  Status: r.status,
                })),
                'Tugas_Mengajar',
                'Pembagian_Tugas_Mengajar.xlsx'
              )
            }
            className="inline-flex items-center gap-1 rounded border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
          >
            <Download className="h-3.5 w-3.5 text-emerald-700" />
            Ekspor Excel
          </button>
        </div>
        <table className="w-full text-left text-xs">
          <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 uppercase">
            <tr>
              <th className="px-4 py-3">Nama Guru / Ustadz</th>
              <th className="px-4 py-3">Mata Pelajaran</th>
              <th className="px-4 py-3">Kelas Sekolah</th>
              <th className="px-4 py-3">Kelas Pesantren</th>
              <th className="px-4 py-3">Status</th>
              <th className="px-4 py-3 text-right">Hapus</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200">
            {rows.map((r) => (
              <tr key={String(r.id)} className="hover:bg-slate-50">
                <td className="px-4 py-2.5 font-semibold text-slate-900">{String(r.teacher_name)}</td>
                <td className="px-4 py-2.5">{String(r.subject_name || r.pesantren_subject_name || '-')}</td>
                <td className="px-4 py-2.5">{String(r.school_class_name || '-')}</td>
                <td className="px-4 py-2.5">{String(r.pesantren_class_name || '-')}</td>
                <td className="px-4 py-2.5 font-medium text-[#0B5D3B]">{String(r.status)}</td>
                <td className="px-4 py-2.5 text-right">
                  <button
                    type="button"
                    onClick={async () => {
                      await apiRequest(`/api/teacher-assignments/${r.id}`, { method: 'DELETE' });
                      notify('success', 'Tugas mengajar dihapus.');
                      load();
                    }}
                    className="rounded border border-red-200 px-2 py-1 text-[11px] text-red-600 hover:bg-red-50 cursor-pointer"
                  >
                    Hapus
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

// ============================================================================
// 6. KOKURIKULER KEPESANTRENAN
// ============================================================================
export function CocurricularView({ master, activeYearId, activeSemesterId, notify }: CommonProps) {
  const [activities, setActivities] = useState<Array<Record<string, unknown>>>([]);
  const [scores, setScores] = useState<Array<Record<string, unknown>>>([]);
  const [students, setStudents] = useState<Student[]>([]);
  const [selectedActId, setSelectedActId] = useState<number>(0);
  const [scoreInputs, setScoreInputs] = useState<Record<number, number>>({});

  const [newAct, setNewAct] = useState({
    name: '',
    goal: '',
    instructor_id: '',
    school_class_id: '',
    pesantren_class_id: '',
    schedule: '',
    photo_url: '',
  });

  const load = () => {
    Promise.all([
      apiRequest<{ activities: Array<Record<string, unknown>>; scores: Array<Record<string, unknown>> }>(
        `/api/cocurriculars?academicYearId=${activeYearId}&semesterId=${activeSemesterId}`
      ),
      apiRequest<Student[]>('/api/students?status=Aktif'),
    ])
      .then(([co, st]) => {
        setActivities(co.activities);
        setScores(co.scores);
        setStudents(st);
        if (co.activities.length > 0 && !selectedActId) {
          setSelectedActId(Number(co.activities[0].id));
        }
      })
      .catch(() => {});
  };

  useEffect(() => {
    load();
  }, [activeYearId, activeSemesterId]);

  useEffect(() => {
    const map: Record<number, number> = {};
    scores
      .filter((s) => Number(s.cocurricular_id) === selectedActId)
      .forEach((s) => {
        map[Number(s.student_id)] = Number(s.score);
      });
    setScoreInputs(map);
  }, [selectedActId, scores]);

  async function handleCreate(e: FormEvent) {
    e.preventDefault();
    try {
      await apiRequest('/api/cocurriculars', { method: 'POST', body: JSON.stringify(newAct) });
      notify('success', 'Kegiatan kokurikuler berhasil ditambahkan.');
      setNewAct({ name: '', goal: '', instructor_id: '', school_class_id: '', pesantren_class_id: '', schedule: '', photo_url: '' });
      load();
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Gagal menyimpan kokurikuler.');
    }
  }

  async function handleSaveScores() {
    if (!selectedActId) return;
    const entries = Object.entries(scoreInputs).map(([sid, score]) => ({
      student_id: Number(sid),
      score: Number(score),
    }));
    try {
      await apiRequest('/api/cocurricular-scores', {
        method: 'POST',
        body: JSON.stringify({
          cocurricular_id: selectedActId,
          academic_year_id: activeYearId,
          semester_id: activeSemesterId,
          entries,
        }),
      });
      notify('success', 'Nilai & deskripsi otomatis kokurikuler disimpan.');
      load();
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Gagal menyimpan nilai kokurikuler.');
    }
  }

  return (
    <div className="space-y-5">
      <form onSubmit={handleCreate} className="rounded-lg border border-slate-200 bg-white p-5 space-y-3">
        <h3 className="text-sm font-bold text-slate-900">Tambah Kegiatan Kokurikuler Kepesantrenan</h3>
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
          <input
            type="text"
            required
            placeholder="Nama Kegiatan Kokurikuler"
            value={newAct.name}
            onChange={(e) => setNewAct({ ...newAct, name: e.target.value })}
            className="rounded-md border border-slate-300 px-3 py-2 text-xs"
          />
          <input
            type="text"
            placeholder="Tujuan Kegiatan"
            value={newAct.goal}
            onChange={(e) => setNewAct({ ...newAct, goal: e.target.value })}
            className="rounded-md border border-slate-300 px-3 py-2 text-xs"
          />
          <input
            type="text"
            placeholder="Jadwal (Misal: Senin, 16:00 WIB)"
            value={newAct.schedule}
            onChange={(e) => setNewAct({ ...newAct, schedule: e.target.value })}
            className="rounded-md border border-slate-300 px-3 py-2 text-xs"
          />
          <select
            value={newAct.instructor_id}
            onChange={(e) => setNewAct({ ...newAct, instructor_id: e.target.value })}
            className="rounded-md border border-slate-300 px-3 py-2 text-xs"
          >
            <option value="">-- Pengajar / Pembimbing --</option>
            {master?.teachers.map((t) => (
              <option key={t.id} value={t.id}>
                {t.full_name}
              </option>
            ))}
          </select>
          <select
            value={newAct.school_class_id}
            onChange={(e) => setNewAct({ ...newAct, school_class_id: e.target.value })}
            className="rounded-md border border-slate-300 px-3 py-2 text-xs"
          >
            <option value="">-- Kelas Sekolah --</option>
            {master?.classes.filter((c) => c.type === 'sekolah').map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
          <input
            type="file"
            accept="image/png,image/jpeg,image/webp"
            onChange={async (e) => {
              const f = e.target.files?.[0];
              if (f) {
                const url = await fileToSafeImageDataUrl(f);
                setNewAct({ ...newAct, photo_url: url });
              }
            }}
            className="text-xs self-center"
          />
        </div>
        <button type="submit" className="rounded-md bg-[#2563EB] px-4 py-2 text-xs font-semibold text-white hover:bg-[#1D4ED8] cursor-pointer">
          Tambah Kegiatan Kokurikuler
        </button>
      </form>

      {/* Penilaian Kokurikuler */}
      <div className="rounded-lg border border-slate-200 bg-white p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <label className="text-xs font-semibold text-slate-700">Pilih Kegiatan:</label>
            <select
              value={selectedActId}
              onChange={(e) => setSelectedActId(Number(e.target.value))}
              className="rounded-md border border-slate-300 px-3 py-2 text-xs font-medium"
            >
              {activities.map((a) => (
                <option key={String(a.id)} value={Number(a.id)}>
                  {String(a.name)} · {String(a.schedule || '')}
                </option>
              ))}
            </select>
          </div>
          <button
            type="button"
            onClick={handleSaveScores}
            className="rounded-md bg-[#0B5D3B] px-4 py-2 text-xs font-semibold text-white hover:bg-[#074229] cursor-pointer"
          >
            Simpan Nilai &amp; Deskripsi Otomatis
          </button>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 uppercase">
              <tr>
                <th className="px-3 py-2.5">NIS</th>
                <th className="px-3 py-2.5">Nama Santri</th>
                <th className="px-3 py-2.5">Kelas</th>
                <th className="px-3 py-2.5 w-28">Nilai (0-100)</th>
                <th className="px-3 py-2.5">Deskripsi Perkembangan Otomatis</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {students.map((st) => {
                const scRow = scores.find(
                  (r) => Number(r.cocurricular_id) === selectedActId && Number(r.student_id) === st.id
                );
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
                        value={scoreInputs[st.id] ?? ''}
                        onChange={(e) =>
                          setScoreInputs({ ...scoreInputs, [st.id]: Number(e.target.value) })
                        }
                        className="w-20 rounded border border-slate-300 px-2 py-1 text-xs font-mono"
                      />
                    </td>
                    <td className="px-3 py-2 text-slate-600">{String(scRow?.description || '-')}</td>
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
