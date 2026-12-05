import { useEffect, useState, type ChangeEvent, type FormEvent } from 'react';
import {
  CheckCircle2,
  DatabaseBackup,
  Download,
  FileSpreadsheet,
  Key,
  Plus,
  RotateCcw,
  Save,
  ShieldCheck,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import type { MasterDataBundle, UserProfile } from '../types';
import { apiRequest } from '../utils/api';
import {
  exportRowsToExcel,
  exportUnifiedClassTemplate,
  parseMultiSheetExcelFile,
  type UnifiedClassTemplatePayload,
} from '../utils/excel';
import { ConfirmModal } from '../components/ConfirmModal';

interface AdminProps {
  user: UserProfile;
  notify: (type: 'success' | 'error' | 'info', text: string) => void;
}

// ============================================================================
// 1. ADMIN APLIKASI (AKUN & HAK AKSES RBAC 11 PERAN)
// ============================================================================
export function AdminUsersView({ notify }: AdminProps) {
  const [users, setUsers] = useState<Array<Record<string, unknown>>>([]);
  const [roles, setRoles] = useState<Array<{ id: number; name: string; description: string }>>([]);
  const [permissions, setPermissions] = useState<Array<{ id: number; code: string; label: string; module: string }>>([]);
  const [rolePerms, setRolePerms] = useState<Array<{ role_id: number; permission_id: number }>>([]);
  const [selectedRoleId, setSelectedRoleId] = useState<number>(0);

  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState<{
    id?: number;
    username: string;
    email: string;
    full_name: string;
    password: string;
    role_id: number;
    is_active: boolean;
  }>({
    username: '',
    email: '',
    full_name: '',
    password: '',
    role_id: 1,
    is_active: true,
  });
  const [deleteTarget, setDeleteTarget] = useState<Record<string, unknown> | null>(null);

  const load = () => {
    apiRequest<{
      users: Array<Record<string, unknown>>;
      roles: typeof roles;
      permissions: typeof permissions;
      rolePermissions: typeof rolePerms;
    }>('/api/admin/users')
      .then((res) => {
        setUsers(res.users);
        setRoles(res.roles);
        setPermissions(res.permissions);
        setRolePerms(res.rolePermissions);
        if (res.roles.length > 0 && !selectedRoleId) setSelectedRoleId(res.roles[0].id);
      })
      .catch(() => {});
  };

  useEffect(() => {
    load();
  }, []);

  async function handleSaveUser(e: FormEvent) {
    e.preventDefault();
    try {
      if (form.id) {
        await apiRequest(`/api/admin/users/${form.id}`, { method: 'PUT', body: JSON.stringify(form) });
        notify('success', 'Akun pengguna berhasil diperbarui.');
      } else {
        await apiRequest('/api/admin/users', { method: 'POST', body: JSON.stringify(form) });
        notify('success', 'Akun pengguna baru berhasil dibuat.');
      }
      setModalOpen(false);
      load();
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Gagal menyimpan akun.');
    }
  }

  async function handleDelete() {
    if (!deleteTarget) return;
    try {
      await apiRequest(`/api/admin/users/${deleteTarget.id}`, { method: 'DELETE' });
      notify('success', `Akun ${deleteTarget.username} dihapus.`);
      setDeleteTarget(null);
      load();
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Gagal menghapus akun.');
    }
  }

  const activePermsForRole = new Set(
    rolePerms.filter((rp) => rp.role_id === selectedRoleId).map((rp) => rp.permission_id)
  );

  async function togglePermission(permId: number) {
    const next = new Set(activePermsForRole);
    if (next.has(permId)) next.delete(permId);
    else next.add(permId);
    try {
      await apiRequest(`/api/admin/roles/${selectedRoleId}/permissions`, {
        method: 'PUT',
        body: JSON.stringify({ permissionIds: Array.from(next) }),
      });
      notify('success', 'Matriks hak akses peran diperbarui.');
      load();
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Gagal mengubah izin.');
    }
  }

  return (
    <div className="space-y-5">
      <div className="rounded-lg border border-slate-200 bg-white overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
          <div>
            <h2 className="text-sm font-bold text-slate-900">Manajemen Akun Pengguna Aplikasi</h2>
            <p className="text-xs text-slate-500">Pengaturan akun Super Admin, Kepala Madrasah, Pimpinan Pesantren, Guru, Wali Kelas, Santri &amp; Orang Tua.</p>
          </div>
          <button
            type="button"
            onClick={() => {
              setForm({
                username: '',
                email: '',
                full_name: '',
                password: '',
                role_id: roles[0]?.id || 1,
                is_active: true,
              });
              setModalOpen(true);
            }}
            className="inline-flex items-center gap-1.5 rounded-md bg-[#2563EB] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#1D4ED8] cursor-pointer"
          >
            <Plus className="h-3.5 w-3.5" />
            Tambah Akun
          </button>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 uppercase">
              <tr>
                <th className="px-4 py-3">Username</th>
                <th className="px-4 py-3">Nama Lengkap</th>
                <th className="px-4 py-3">Email</th>
                <th className="px-4 py-3">Peran / Hak Akses</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3 text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {users.map((u) => (
                <tr key={String(u.id)} className="hover:bg-slate-50">
                  <td className="px-4 py-2.5 font-mono font-semibold text-slate-900">{String(u.username)}</td>
                  <td className="px-4 py-2.5">{String(u.full_name)}</td>
                  <td className="px-4 py-2.5 text-slate-500">{String(u.email || '-')}</td>
                  <td className="px-4 py-2.5 font-semibold text-[#0B5D3B]">{String(u.role_name)}</td>
                  <td className="px-4 py-2.5">{u.is_active ? 'Aktif' : 'Nonaktif'}</td>
                  <td className="px-4 py-2.5 text-right whitespace-nowrap">
                    <button
                      type="button"
                      onClick={() => {
                        setForm({
                          id: Number(u.id),
                          username: String(u.username),
                          email: String(u.email || ''),
                          full_name: String(u.full_name),
                          password: '',
                          role_id: Number(u.role_id),
                          is_active: Boolean(u.is_active),
                        });
                        setModalOpen(true);
                      }}
                      className="rounded border border-slate-300 px-2.5 py-1 text-[11px] font-medium hover:bg-slate-100 mr-1.5 cursor-pointer"
                    >
                      Edit
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeleteTarget(u)}
                      className="rounded border border-red-200 px-2.5 py-1 text-[11px] font-medium text-red-600 hover:bg-red-50 cursor-pointer"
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

      {/* RBAC Matrix */}
      <div className="rounded-lg border border-slate-200 bg-white p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-3">
          <div>
            <h3 className="text-sm font-bold text-slate-900">Matriks Hak Akses Peran (RBAC)</h3>
            <p className="text-xs text-slate-500">Atur kewenangan masing-masing peran sesuai struktur tugas madrasah dan pesantren.</p>
          </div>
          <select
            value={selectedRoleId}
            onChange={(e) => setSelectedRoleId(Number(e.target.value))}
            className="rounded-md border border-slate-300 px-3 py-2 text-xs font-semibold"
          >
            {roles.map((r) => (
              <option key={r.id} value={r.id}>
                {r.name}
              </option>
            ))}
          </select>
        </div>

        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
          {permissions.map((p) => (
            <label
              key={p.id}
              className="flex items-start gap-2.5 rounded-md border border-slate-200 bg-slate-50 px-3 py-2.5 text-xs cursor-pointer"
            >
              <input
                type="checkbox"
                checked={activePermsForRole.has(p.id)}
                onChange={() => togglePermission(p.id)}
                className="mt-0.5"
              />
              <div>
                <p className="font-semibold text-slate-900">{p.label}</p>
                <p className="text-[11px] text-slate-500">
                  {p.module} · <span className="font-mono">{p.code}</span>
                </p>
              </div>
            </label>
          ))}
        </div>
      </div>

      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="w-full max-w-md rounded-lg border border-slate-200 bg-white p-6 shadow-xl">
            <div className="flex items-center justify-between pb-3 border-b border-slate-200">
              <h3 className="text-base font-bold text-slate-900">{form.id ? 'Edit Akun' : 'Buat Akun Baru'}</h3>
              <button type="button" onClick={() => setModalOpen(false)} className="rounded p-1 text-slate-400">
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={handleSaveUser} className="mt-4 space-y-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Username</label>
                <input
                  type="text"
                  required
                  value={form.username}
                  onChange={(e) => setForm({ ...form, username: e.target.value })}
                  className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm font-mono"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Nama Lengkap</label>
                <input
                  type="text"
                  required
                  value={form.full_name}
                  onChange={(e) => setForm({ ...form, full_name: e.target.value })}
                  className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Email</label>
                <input
                  type="email"
                  value={form.email}
                  onChange={(e) => setForm({ ...form, email: e.target.value })}
                  className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Peran</label>
                <select
                  value={form.role_id}
                  onChange={(e) => setForm({ ...form, role_id: Number(e.target.value) })}
                  className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
                >
                  {roles.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  {form.id ? 'Password Baru (Kosongkan jika tetap)' : 'Password (Min 6 karakter)'}
                </label>
                <input
                  type="password"
                  required={!form.id}
                  minLength={6}
                  value={form.password}
                  onChange={(e) => setForm({ ...form, password: e.target.value })}
                  className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <label className="flex items-center gap-2 text-xs font-medium">
                <input
                  type="checkbox"
                  checked={form.is_active}
                  onChange={(e) => setForm({ ...form, is_active: e.target.checked })}
                />
                Akun Aktif
              </label>
              <div className="pt-3 flex justify-end gap-2 border-t border-slate-200">
                <button type="button" onClick={() => setModalOpen(false)} className="rounded border border-slate-300 px-4 py-2 text-xs">
                  Batal
                </button>
                <button type="submit" className="rounded bg-[#2563EB] px-4 py-2 text-xs font-semibold text-white">
                  Simpan Akun
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <ConfirmModal
        open={Boolean(deleteTarget)}
        title="Konfirmasi Hapus Akun"
        message={`Hapus akun '${deleteTarget?.username}' dari sistem?`}
        onConfirm={handleDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}

// ============================================================================
// 2. BACKUP & RESTORE DATABASE
// ============================================================================
export function BackupRestoreView({ notify }: AdminProps) {
  const [backups, setBackups] = useState<Array<Record<string, unknown>>>([]);
  const [scope, setScope] = useState('Seluruh Database');
  const [schedule, setSchedule] = useState('Mingguan');
  const [restoreConfirmId, setRestoreConfirmId] = useState<number | null>(null);
  const [deleteTargetId, setDeleteTargetId] = useState<number | null>(null);

  const load = () => {
    apiRequest<Array<Record<string, unknown>>>('/api/admin/backups').then(setBackups).catch(() => {});
  };

  useEffect(() => {
    load();
  }, []);

  async function handleCreateBackup() {
    try {
      const res = await apiRequest<{ file_name: string; record_count: number }>('/api/admin/backups', {
        method: 'POST',
        body: JSON.stringify({ scope, schedule_auto: schedule }),
      });
      notify('success', `Backup '${res.file_name}' dibuat (${res.record_count} baris data).`);
      load();
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Gagal membuat backup.');
    }
  }

  async function handleDownloadBackup(id: number, fileName: string) {
    try {
      const text = await apiRequest<string>(`/api/admin/backups/${id}/download`);
      const blob = new Blob([typeof text === 'string' ? text : JSON.stringify(text, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = fileName;
      a.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Gagal mengunduh backup.');
    }
  }

  async function handleRestoreFromFile(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const payload = JSON.parse(text);
      const res = await apiRequest<{ restoredRows: number }>('/api/admin/backups/restore', {
        method: 'POST',
        body: JSON.stringify({ payload }),
      });
      notify('success', `Pemulihan database selesai: ${res.restoredRows} baris data dipulihkan.`);
      load();
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'File backup gagal divalidasi.');
    } finally {
      e.target.value = '';
    }
  }

  async function handleExportSpreadsheetBackup() {
    try {
      const [students, teachers, grades] = await Promise.all([
        apiRequest<Array<Record<string, unknown>>>('/api/students?status=Semua'),
        apiRequest<Array<Record<string, unknown>>>('/api/teachers'),
        apiRequest<Array<Record<string, unknown>>>('/api/grades'),
      ]);
      exportRowsToExcel(
        [
          ...students.map((s) => ({ Tipe: 'Santri', Kode: s.nis, Nama: s.full_name, Kelas: s.school_class_name, Status: s.status })),
          ...teachers.map((t) => ({ Tipe: 'Guru', Kode: t.nik_nip, Nama: t.full_name, Kelas: t.task_field, Status: t.is_active ? 'Aktif' : 'Nonaktif' })),
          ...grades.map((g) => ({ Tipe: 'Nilai', Kode: g.nis, Nama: g.student_name, Kelas: g.subject_name, Status: g.final_score })),
        ],
        'Backup_Spreadsheet',
        `Backup_Spreadsheet_MAPQ_Assalaam_${new Date().toISOString().slice(0, 10)}.xlsx`
      );
      notify('success', 'Backup spreadsheet Excel berhasil diunduh.');
    } catch {
      notify('error', 'Gagal mengekspor spreadsheet backup.');
    }
  }

  return (
    <div className="space-y-5">
      <div className="rounded-lg border border-slate-200 bg-white p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-3">
          <div>
            <h2 className="text-sm font-bold text-slate-900">Backup &amp; Restore Database</h2>
            <p className="text-xs text-slate-500">Cadangkan seluruh database, data santri, guru, nilai, tahfidz, rapor, serta pulihkan dengan validasi.</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={handleExportSpreadsheetBackup}
              className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              <FileSpreadsheet className="h-3.5 w-3.5 text-emerald-700" />
              Backup Excel
            </button>
            <label className="inline-flex items-center gap-1.5 rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-800 hover:bg-amber-100 cursor-pointer">
              <Upload className="h-3.5 w-3.5" />
              Restore dari File JSON
              <input type="file" accept=".json" onChange={handleRestoreFromFile} className="hidden" />
            </label>
          </div>
        </div>

        <div className="grid sm:grid-cols-3 gap-3 items-end">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Cakupan Backup</label>
            <select
              value={scope}
              onChange={(e) => setScope(e.target.value)}
              className="w-full rounded-md border border-slate-300 px-3 py-2 text-xs font-medium"
            >
              <option value="Seluruh Database">Seluruh Database</option>
              <option value="Data Santri">Data Santri</option>
              <option value="Data Guru">Data Guru</option>
              <option value="Data Nilai">Data Nilai</option>
              <option value="Data Tahfidz">Data Tahfidz</option>
              <option value="Data Rapor">Data Rapor</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Jadwal Backup Otomatis</label>
            <select
              value={schedule}
              onChange={(e) => setSchedule(e.target.value)}
              className="w-full rounded-md border border-slate-300 px-3 py-2 text-xs font-medium"
            >
              <option value="Harian">Harian</option>
              <option value="Mingguan">Mingguan</option>
              <option value="Bulanan">Bulanan</option>
            </select>
          </div>
          <button
            type="button"
            onClick={handleCreateBackup}
            className="inline-flex items-center justify-center gap-1.5 rounded-md bg-[#0B5D3B] px-4 py-2 text-xs font-semibold text-white hover:bg-[#074229] cursor-pointer"
          >
            <DatabaseBackup className="h-3.5 w-3.5" />
            Buat Backup Sekarang
          </button>
        </div>
      </div>

      <div className="rounded-lg border border-slate-200 bg-white overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-200 font-bold text-xs text-slate-900">Riwayat File Backup</div>
        <table className="w-full text-left text-xs">
          <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 uppercase">
            <tr>
              <th className="px-4 py-3">Cakupan</th>
              <th className="px-4 py-3">Nama File</th>
              <th className="px-4 py-3 text-right">Jumlah Baris</th>
              <th className="px-4 py-3">Jadwal</th>
              <th className="px-4 py-3">Dibuat Oleh</th>
              <th className="px-4 py-3">Waktu</th>
              <th className="px-4 py-3 text-right">Aksi</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200">
            {backups.map((b) => (
              <tr key={String(b.id)} className="hover:bg-slate-50">
                <td className="px-4 py-2.5 font-semibold text-[#0B5D3B]">{String(b.scope)}</td>
                <td className="px-4 py-2.5 font-mono text-[11px]">{String(b.file_name)}</td>
                <td className="px-4 py-2.5 text-right font-mono">{String(b.record_count)}</td>
                <td className="px-4 py-2.5">{String(b.schedule_auto)}</td>
                <td className="px-4 py-2.5">{String(b.created_by)}</td>
                <td className="px-4 py-2.5 font-mono text-[11px]">{String(b.created_at).slice(0, 16).replace('T', ' ')}</td>
                <td className="px-4 py-2.5 text-right whitespace-nowrap space-x-1.5">
                  <button
                    type="button"
                    onClick={() => handleDownloadBackup(Number(b.id), String(b.file_name))}
                    className="inline-flex items-center gap-1 rounded border border-slate-300 px-2 py-1 text-[11px] hover:bg-slate-100 cursor-pointer"
                  >
                    <Download className="h-3 w-3" />
                    Unduh
                  </button>
                  <button
                    type="button"
                    onClick={() => setRestoreConfirmId(Number(b.id))}
                    className="inline-flex items-center gap-1 rounded border border-amber-300 bg-amber-50 px-2 py-1 text-[11px] text-amber-800 hover:bg-amber-100 cursor-pointer"
                  >
                    <RotateCcw className="h-3 w-3" />
                    Restore
                  </button>
                  <button
                    type="button"
                    onClick={() => setDeleteTargetId(Number(b.id))}
                    className="inline-flex items-center gap-1 rounded border border-red-200 px-2 py-1 text-[11px] text-red-600 hover:bg-red-50 cursor-pointer"
                  >
                    <Trash2 className="h-3 w-3" />
                  </button>
                </td>
              </tr>
            ))}
            {backups.length === 0 && (
              <tr>
                <td colSpan={7} className="px-4 py-8 text-center text-slate-400">
                  Belum ada file backup. Klik &quot;Buat Backup Sekarang&quot; untuk mencadangkan database.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      <ConfirmModal
        open={restoreConfirmId !== null}
        title="Konfirmasi Pemulihan Database (Restore)"
        message="Proses restore akan mengganti data tabel terkait dengan salinan dari file backup ini. Lanjutkan?"
        confirmLabel="Ya, Pulihkan Data"
        danger={false}
        onConfirm={async () => {
          if (restoreConfirmId === null) return;
          try {
            const res = await apiRequest<{ restoredRows: number }>('/api/admin/backups/restore', {
              method: 'POST',
              body: JSON.stringify({ backupId: restoreConfirmId }),
            });
            notify('success', `Restore berhasil: ${res.restoredRows} baris data dipulihkan.`);
            setRestoreConfirmId(null);
            load();
          } catch (err) {
            notify('error', err instanceof Error ? err.message : 'Gagal restore.');
          }
        }}
        onCancel={() => setRestoreConfirmId(null)}
      />

      <ConfirmModal
        open={deleteTargetId !== null}
        title="Hapus Riwayat Backup"
        message="Apakah Anda yakin ingin menghapus arsip backup ini?"
        onConfirm={async () => {
          if (deleteTargetId === null) return;
          await apiRequest(`/api/admin/backups/${deleteTargetId}`, { method: 'DELETE' });
          notify('success', 'Arsip backup dihapus.');
          setDeleteTargetId(null);
          load();
        }}
        onCancel={() => setDeleteTargetId(null)}
      />
    </div>
  );
}

// ============================================================================
// 3. AUDIT LOG AKTIVITAS
// ============================================================================
export function AuditLogsView() {
  const [logs, setLogs] = useState<Array<Record<string, unknown>>>([]);
  useEffect(() => {
    apiRequest<Array<Record<string, unknown>>>('/api/admin/audit-logs').then(setLogs).catch(() => {});
  }, []);

  return (
    <div className="rounded-lg border border-slate-200 bg-white overflow-hidden">
      <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
        <div>
          <h2 className="text-sm font-bold text-slate-900">Audit Log Keamanan &amp; Aktivitas Sistem</h2>
          <p className="text-xs text-slate-500">Rekam jejak seluruh login, perubahan nilai, validasi rapor, impor Excel, dan backup.</p>
        </div>
        <ShieldCheck className="h-5 w-5 text-[#0B5D3B]" />
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 uppercase">
            <tr>
              <th className="px-4 py-3">Waktu</th>
              <th className="px-4 py-3">Pengguna</th>
              <th className="px-4 py-3">Aksi</th>
              <th className="px-4 py-3">Modul</th>
              <th className="px-4 py-3">Keterangan</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200">
            {logs.map((l) => (
              <tr key={String(l.id)} className="hover:bg-slate-50">
                <td className="px-4 py-2 font-mono text-[11px] text-slate-500">{String(l.created_at).slice(0, 19).replace('T', ' ')}</td>
                <td className="px-4 py-2 font-semibold text-slate-900">{String(l.username)}</td>
                <td className="px-4 py-2 font-mono text-[#0B5D3B]">{String(l.action)}</td>
                <td className="px-4 py-2">{String(l.module)}</td>
                <td className="px-4 py-2 text-slate-700">{String(l.detail)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

// ============================================================================
// 4. AKUN SAYA
// ============================================================================
export function MyAccountView({ user, notify }: AdminProps) {
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');

  async function handleChangePassword(e: FormEvent) {
    e.preventDefault();
    try {
      const res = await apiRequest<{ message: string }>('/api/auth/change-password', {
        method: 'POST',
        body: JSON.stringify({ currentPassword, newPassword }),
      });
      notify('success', res.message);
      setCurrentPassword('');
      setNewPassword('');
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Gagal mengubah password.');
    }
  }

  return (
    <div className="grid lg:grid-cols-12 gap-5">
      <div className="lg:col-span-6 rounded-lg border border-slate-200 bg-white p-5 space-y-3">
        <h2 className="text-sm font-bold text-slate-900">Informasi Akun Pengguna</h2>
        <div className="divide-y divide-slate-100 text-xs">
          <div className="py-2 flex justify-between">
            <span className="text-slate-500">Nama Lengkap</span>
            <strong className="text-slate-900">{user.full_name}</strong>
          </div>
          <div className="py-2 flex justify-between">
            <span className="text-slate-500">Username</span>
            <strong className="font-mono text-slate-900">{user.username}</strong>
          </div>
          <div className="py-2 flex justify-between">
            <span className="text-slate-500">Email</span>
            <strong>{user.email || '-'}</strong>
          </div>
          <div className="py-2 flex justify-between">
            <span className="text-slate-500">Peran Aktif</span>
            <strong className="text-[#0B5D3B]">{user.role_name}</strong>
          </div>
        </div>
        <div className="pt-2">
          <p className="text-xs font-semibold text-slate-700 mb-1.5">Hak Akses Aktif:</p>
          <p className="text-xs text-slate-600 leading-relaxed">{user.permissions.join(' · ') || 'Standar'}</p>
        </div>
      </div>

      <form onSubmit={handleChangePassword} className="lg:col-span-6 rounded-lg border border-slate-200 bg-white p-5 space-y-3">
        <div className="flex items-center gap-2">
          <Key className="h-4 w-4 text-[#0B5D3B]" />
          <h2 className="text-sm font-bold text-slate-900">Ubah Password Akun</h2>
        </div>
        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1">Password Saat Ini</label>
          <input
            type="password"
            required
            value={currentPassword}
            onChange={(e) => setCurrentPassword(e.target.value)}
            className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
          />
        </div>
        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1">Password Baru (Minimal 6 Karakter)</label>
          <input
            type="password"
            required
            minLength={6}
            value={newPassword}
            onChange={(e) => setNewPassword(e.target.value)}
            className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
          />
        </div>
        <button
          type="submit"
          className="inline-flex items-center gap-1.5 rounded-md bg-[#0B5D3B] px-4 py-2 text-xs font-semibold text-white hover:bg-[#074229] cursor-pointer"
        >
          <Save className="h-3.5 w-3.5" />
          Simpan Password Baru
        </button>
      </form>
    </div>
  );
}

// ============================================================================
// 5. TEMPLATE & IMPOR PENILAIAN TERPADU PER KELAS SEKOLAH (ADMIN)
// ============================================================================
interface TemplateImportProps {
  master: MasterDataBundle | null;
  activeYearId: number;
  activeSemesterId: number;
  onRefreshMaster?: () => void;
  notify: (type: 'success' | 'error' | 'info', text: string) => void;
}

export function AdminTemplateImportView({
  master,
  activeYearId,
  activeSemesterId,
  onRefreshMaster,
  notify,
}: TemplateImportProps) {
  const schoolClasses = (master?.classes || []).filter((c) => c.type === 'sekolah');
  const [selectedClassId, setSelectedClassId] = useState<string>('');
  const [downloading, setDownloading] = useState(false);
  const [importing, setImporting] = useState(false);
  const [importResult, setImportResult] = useState<{
    className: string;
    summary: {
      studentsUpdated: number;
      academicSaved: number;
      pesantrenSaved: number;
      tahfidzSaved: number;
      ekstraSaved: number;
      pembinaanSaved: number;
    };
    errors: string[];
  } | null>(null);

  useEffect(() => {
    if (!selectedClassId && schoolClasses.length > 0) {
      setSelectedClassId(String(schoolClasses[0].id));
    }
  }, [schoolClasses, selectedClassId]);

  const selectedClass = schoolClasses.find((c) => String(c.id) === selectedClassId);
  const activeYearName = master?.academicYears.find((y) => y.id === activeYearId)?.name || '-';
  const activeSemName = master?.semesters.find((s) => s.id === activeSemesterId)?.name || '-';

  async function handleDownloadUnifiedTemplate() {
    if (!selectedClassId) {
      notify('info', 'Pilih Kelas Sekolah terlebih dahulu.');
      return;
    }
    setDownloading(true);
    try {
      const params = new URLSearchParams({
        schoolClassId: selectedClassId,
        academicYearId: String(activeYearId),
        semesterId: String(activeSemesterId),
      });
      const payload = await apiRequest<UnifiedClassTemplatePayload>(`/api/admin/template-penilaian-kelas?${params.toString()}`);
      if (payload.students.length === 0) {
        notify('info', `Belum ada santri aktif pada kelas ${payload.schoolClass.name}.`);
        return;
      }
      exportUnifiedClassTemplate(payload);
      notify(
        'success',
        `Template terpadu kelas ${payload.schoolClass.name} (${payload.students.length} santri) berhasil diunduh.`
      );
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Gagal mengunduh template penilaian.');
    } finally {
      setDownloading(false);
    }
  }

  async function handleUploadUnifiedTemplate(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!selectedClassId) {
      notify('error', 'Pilih Kelas Sekolah tujuan terlebih dahulu sebelum mengunggah.');
      e.target.value = '';
      return;
    }

    setImporting(true);
    setImportResult(null);
    try {
      const parsed = await parseMultiSheetExcelFile(file);
      const totalRows =
        parsed.akademik.length +
        parsed.kepesantrenan.length +
        parsed.tahfidz.length +
        parsed.ekstra.length +
        parsed.pembinaan.length;

      if (totalRows === 0) {
        notify('error', 'Tidak ditemukan sheet penilaian yang sesuai pada file Excel.');
        return;
      }

      const res = await apiRequest<{
        ok: boolean;
        className: string;
        summary: {
          studentsUpdated: number;
          academicSaved: number;
          pesantrenSaved: number;
          tahfidzSaved: number;
          ekstraSaved: number;
          pembinaanSaved: number;
        };
        errors: string[];
      }>('/api/admin/import-penilaian-kelas', {
        method: 'POST',
        body: JSON.stringify({
          school_class_id: Number(selectedClassId),
          academic_year_id: activeYearId,
          semester_id: activeSemesterId,
          sheets: {
            akademik: parsed.akademik,
            kepesantrenan: parsed.kepesantrenan,
            tahfidz: parsed.tahfidz,
            ekstra: parsed.ekstra,
            pembinaan: parsed.pembinaan,
          },
        }),
      });

      setImportResult(res);
      onRefreshMaster?.();
      if (res.errors.length > 0 && res.summary.studentsUpdated === 0) {
        notify('error', `Impor kelas ${res.className} tidak menyimpan data. Periksa catatan validasi.`);
      } else {
        notify(
          'success',
          `Impor kelas ${res.className} selesai: ${res.summary.studentsUpdated} santri otomatis diperbarui di seluruh modul.`
        );
      }
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Gagal membaca atau mengimpor template Excel.');
    } finally {
      setImporting(false);
      e.target.value = '';
    }
  }

  return (
    <div className="space-y-5">
      <div className="rounded-lg border border-slate-200 bg-white p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-3">
          <div>
            <h2 className="text-sm font-bold text-slate-900">
              Template &amp; Impor Semua Isian Penilaian per Kelas Sekolah
            </h2>
            <p className="text-xs text-slate-500">
              Unduh satu file Excel berisi seluruh format nilai (Akademik Pesantren, Kepesantrenan, Tahfidz, Ibadah/Akhlak/Bahasa/Asrama, Ekstrakurikuler, Absensi &amp; Catatan Wali), lalu unggah kembali sesuai Kelas Sekolah agar seluruh nilai terisi otomatis.
            </p>
          </div>
          <div className="rounded border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-medium text-[#0B5D3B]">
            TA {activeYearName} · Semester {activeSemName}
          </div>
        </div>

        <div className="grid md:grid-cols-12 gap-4 items-end">
          <div className="md:col-span-4">
            <label className="block text-xs font-semibold text-slate-700 mb-1">Pilih Kelas Sekolah</label>
            <select
              value={selectedClassId}
              onChange={(e) => {
                setSelectedClassId(e.target.value);
                setImportResult(null);
              }}
              className="w-full rounded-md border border-slate-300 px-3 py-2 text-xs font-semibold text-slate-800"
            >
              {schoolClasses.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} (Tingkat Kelas {c.grade_level})
                </option>
              ))}
            </select>
          </div>

          <div className="md:col-span-4">
            <button
              type="button"
              disabled={downloading || !selectedClassId}
              onClick={handleDownloadUnifiedTemplate}
              className="w-full inline-flex items-center justify-center gap-2 rounded-md bg-[#0B5D3B] px-4 py-2.5 text-xs font-semibold text-white hover:bg-[#074229] disabled:opacity-60 cursor-pointer"
            >
              <Download className="h-4 w-4" />
              {downloading ? 'Menyiapkan Template...' : `Unduh Template Kelas ${selectedClass?.name || ''}`}
            </button>
          </div>

          <div className="md:col-span-4">
            <label className="w-full inline-flex items-center justify-center gap-2 rounded-md bg-[#2563EB] px-4 py-2.5 text-xs font-semibold text-white hover:bg-[#1D4ED8] cursor-pointer">
              <Upload className="h-4 w-4" />
              {importing ? 'Memproses & Menghitung Nilai...' : `Upload Template Terisi (${selectedClass?.name || ''})`}
              <input
                type="file"
                accept=".xlsx,.xls"
                disabled={importing || !selectedClassId}
                onChange={handleUploadUnifiedTemplate}
                className="hidden"
              />
            </label>
          </div>
        </div>

        <div className="grid sm:grid-cols-2 lg:grid-cols-5 gap-3 pt-2">
          {[
            { title: '1. Akademik_Pesantren', desc: 'Nilai Harian & Ujian mapel pesantren' },
            { title: `2. Kepesantrenan_Kls_${selectedClass?.grade_level || '10'}`, desc: 'Seluruh item Keasalaman, Kitab, Tahfidz, Lughoh' },
            { title: '3. Tahfidz_AlQuran', desc: 'Juz awal, tambahan, target, tasmi & skor tajwid' },
            { title: '4. Ekstrakurikuler', desc: 'Muhadharah, Seni & Budaya, serta ekstra lain' },
            { title: '5. Pembinaan_Absen_Wali', desc: 'Ibadah, Adab, Bahasa, Asrama, Absen & Catatan Wali' },
          ].map((item) => (
            <div key={item.title} className="rounded-md border border-slate-200 bg-slate-50 p-3">
              <div className="flex items-center gap-1.5 text-xs font-bold text-[#0B5D3B]">
                <FileSpreadsheet className="h-3.5 w-3.5 shrink-0" />
                <span className="truncate">{item.title}</span>
              </div>
              <p className="mt-1 text-[11px] text-slate-600 leading-snug">{item.desc}</p>
            </div>
          ))}
        </div>
      </div>

      {importResult && (
        <div className="rounded-lg border border-slate-200 bg-white p-5 space-y-4">
          <div className="flex items-center gap-2 border-b border-slate-200 pb-3">
            <CheckCircle2 className="h-5 w-5 text-[#0B5D3B]" />
            <div>
              <h3 className="text-sm font-bold text-slate-900">
                Hasil Impor Otomatis Kelas {importResult.className}
              </h3>
              <p className="text-xs text-slate-500">
                Seluruh nilai yang terbaca langsung direkam ke database beserta predikat, deskripsi capaian, dan peringkat kelas otomatis.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
            {[
              { label: 'Santri Diperbarui', val: importResult.summary.studentsUpdated },
              { label: 'Nilai Akademik', val: importResult.summary.academicSaved },
              { label: 'Nilai Kepesantrenan', val: importResult.summary.pesantrenSaved },
              { label: 'Capaian Tahfidz', val: importResult.summary.tahfidzSaved },
              { label: 'Nilai Ekstra', val: importResult.summary.ekstraSaved },
              { label: 'Pembinaan & Wali', val: importResult.summary.pembinaanSaved },
            ].map((s) => (
              <div key={s.label} className="rounded-md border border-slate-200 bg-slate-50 px-3 py-2.5">
                <p className="text-[11px] text-slate-500">{s.label}</p>
                <p className="text-lg font-bold font-mono tabular-nums text-[#0B5D3B]">{s.val}</p>
              </div>
            ))}
          </div>

          {importResult.errors.length > 0 && (
            <div className="rounded-md border border-amber-200 bg-amber-50 p-3 space-y-1">
              <p className="text-xs font-bold text-amber-900">
                Catatan Validasi ({importResult.errors.length} baris dilewati):
              </p>
              <ul className="list-disc pl-4 text-xs text-amber-800 space-y-0.5 max-h-40 overflow-y-auto">
                {importResult.errors.map((errMsg, idx) => (
                  <li key={idx}>{errMsg}</li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

