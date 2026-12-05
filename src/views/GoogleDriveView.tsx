import { useEffect, useState } from 'react';
import {
  Cloud,
  DatabaseBackup,
  ExternalLink,
  FileText,
  FolderOpen,
  LogOut,
  RefreshCw,
  Search,
  Trash2,
  Upload,
  UserCheck,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import type { MasterDataBundle, UserProfile } from '../types';
import { apiRequest } from '../utils/api';
import {
  deleteDriveFile,
  getDriveAccessToken,
  initDriveAuth,
  listDriveFiles,
  signInWithGoogleDrive,
  signOutGoogleDrive,
  uploadJsonToDrive,
  type DriveFileItem,
} from '../utils/googleDrive';
import { ConfirmModal } from '../components/ConfirmModal';

interface GoogleDriveProps {
  user: UserProfile;
  master: MasterDataBundle | null;
  activeYearId: number;
  activeSemesterId: number;
  notify: (type: 'success' | 'error' | 'info', text: string) => void;
}

export function GoogleDriveView({ notify }: GoogleDriveProps) {
  const [needsAuth, setNeedsAuth] = useState(true);
  const [currentUser, setCurrentUser] = useState<User | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [loadingLogin, setLoadingLogin] = useState(false);
  const [files, setFiles] = useState<DriveFileItem[]>([]);
  const [loadingFiles, setLoadingFiles] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [uploading, setUploading] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<DriveFileItem | null>(null);

  useEffect(() => {
    const unsubscribe = initDriveAuth(
      async (u, t) => {
        setCurrentUser(u);
        setToken(t);
        setNeedsAuth(false);
        loadFiles(t);
      },
      () => {
        setCurrentUser(null);
        setToken(null);
        setNeedsAuth(true);
        setFiles([]);
      }
    );
    return () => unsubscribe();
  }, []);

  async function handleLogin() {
    setLoadingLogin(true);
    try {
      const res = await signInWithGoogleDrive();
      if (res) {
        setCurrentUser(res.user);
        setToken(res.accessToken);
        setNeedsAuth(false);
        notify('success', `Berhasil masuk dengan akun Google: ${res.user.email}`);
        loadFiles(res.accessToken);
      }
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Gagal masuk dengan Google Drive.');
    } finally {
      setLoadingLogin(false);
    }
  }

  async function handleLogout() {
    try {
      await signOutGoogleDrive();
      setCurrentUser(null);
      setToken(null);
      setNeedsAuth(true);
      setFiles([]);
      notify('info', 'Berhasil keluar dari akun Google Drive.');
    } catch {
      // ignore
    }
  }

  async function loadFiles(accessToken?: string) {
    const currentToken = accessToken || (await getDriveAccessToken());
    if (!currentToken) return;

    setLoadingFiles(true);
    try {
      const q = searchQuery.trim() ? `name contains '${searchQuery.replace(/'/g, "\\'")}'` : undefined;
      const list = await listDriveFiles(currentToken, q);
      setFiles(list);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Gagal memuat file Google Drive.');
    } finally {
      setLoadingFiles(false);
    }
  }

  async function handleUploadDatabaseBackup() {
    const currentToken = await getDriveAccessToken();
    if (!currentToken) {
      notify('error', 'Sesi Google Drive telah berakhir. Silakan login kembali.');
      return;
    }

    setUploading(true);
    try {
      // 1. Fetch entire database backup payload from server
      const backupRes = await apiRequest<{ id: number; file_name: string; record_count: number }>(
        '/api/admin/backups',
        {
          method: 'POST',
          body: JSON.stringify({ scope: 'Seluruh Database', schedule_auto: 'Manual Drive' }),
        }
      );

      const jsonText = await apiRequest<string>(`/api/admin/backups/${backupRes.id}/download`);
      const driveFileName = `Backup_MA_PPQ_Assalaam_${new Date().toISOString().slice(0, 10)}.json`;

      await uploadJsonToDrive(currentToken, driveFileName, typeof jsonText === 'string' ? jsonText : JSON.stringify(jsonText));
      notify('success', `Database berhasil diunggah ke Google Drive sebagai '${driveFileName}'.`);
      loadFiles(currentToken);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Gagal mengunggah backup ke Google Drive.');
    } finally {
      setUploading(false);
    }
  }

  async function handleDeleteFile() {
    if (!deleteTarget) return;
    const currentToken = await getDriveAccessToken();
    if (!currentToken) {
      notify('error', 'Sesi Google Drive telah berakhir.');
      return;
    }

    try {
      await deleteDriveFile(currentToken, deleteTarget.id);
      notify('success', `File '${deleteTarget.name}' berhasil dihapus dari Google Drive.`);
      setDeleteTarget(null);
      loadFiles(currentToken);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Gagal menghapus file.');
    }
  }

  if (needsAuth) {
    return (
      <div className="mx-auto max-w-xl rounded-xl border border-slate-200 bg-white p-8 text-center shadow-sm space-y-5 my-12">
        <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-emerald-50 text-[#0B5D3B]">
          <Cloud className="h-8 w-8" />
        </div>
        <div className="space-y-1">
          <h2 className="text-lg font-bold text-slate-900">Integrasi Google Drive MA-PPQ Assalaam</h2>
          <p className="text-xs text-slate-500 max-w-sm mx-auto leading-relaxed">
            Hubungkan akun Google Anda untuk mengakses, mencadangkan data rapor, dan mengelola berkas pesantren langsung di Google Drive.
          </p>
        </div>

        {/* Official Google Sign-In Button */}
        <div className="pt-2 flex justify-center">
          <button
            type="button"
            disabled={loadingLogin}
            onClick={handleLogin}
            className="gsi-material-button inline-flex items-center gap-3 rounded-md border border-slate-300 bg-white px-5 py-2.5 text-xs font-semibold text-slate-700 shadow-sm hover:bg-slate-50 cursor-pointer disabled:opacity-60"
          >
            <div className="gsi-material-button-icon h-5 w-5 shrink-0">
              <svg version="1.1" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48">
                <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"></path>
                <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"></path>
                <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"></path>
                <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"></path>
                <path fill="none" d="M0 0h48v48H0z"></path>
              </svg>
            </div>
            <span className="gsi-material-button-contents">
              {loadingLogin ? 'Menghubungkan ke Google...' : 'Sign in with Google Drive'}
            </span>
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* Header Profile + Actions */}
      <div className="rounded-lg border border-slate-200 bg-white p-5 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-full bg-emerald-50 text-[#0B5D3B]">
            <UserCheck className="h-5 w-5" />
          </div>
          <div>
            <h2 className="text-sm font-bold text-slate-900">Terhubung ke Google Drive</h2>
            <p className="text-xs text-slate-500 font-medium">{currentUser?.email || currentUser?.displayName}</p>
          </div>
        </div>

        <div className="flex flex-wrap gap-2.5">
          <button
            type="button"
            disabled={uploading}
            onClick={handleUploadDatabaseBackup}
            className="inline-flex items-center gap-1.5 rounded-md bg-[#0B5D3B] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#074229] disabled:opacity-60 cursor-pointer"
          >
            <Upload className="h-3.5 w-3.5" />
            {uploading ? 'Mengunggah Backup...' : 'Backup Database ke Drive'}
          </button>
          <button
            type="button"
            onClick={handleLogout}
            className="inline-flex items-center gap-1.5 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs font-semibold text-red-700 hover:bg-red-100 cursor-pointer"
          >
            <LogOut className="h-3.5 w-3.5" />
            Keluar Google
          </button>
        </div>
      </div>

      {/* File Explorer & Search */}
      <div className="rounded-lg border border-slate-200 bg-white overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <FolderOpen className="h-4 w-4 text-[#0B5D3B]" />
            <h3 className="text-xs font-bold text-slate-900 uppercase">Berkas Google Drive (MA-PPQ Assalaam)</h3>
          </div>
          <div className="flex items-center gap-2">
            <div className="relative">
              <Search className="absolute left-2.5 top-2.5 h-3.5 w-3.5 text-slate-400" />
              <input
                type="text"
                placeholder="Cari file di Drive..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && token) loadFiles(token);
                }}
                className="rounded-md border border-slate-300 pl-8 pr-3 py-1.5 text-xs w-56"
              />
            </div>
            <button
              type="button"
              onClick={() => token && loadFiles(token)}
              className="inline-flex items-center gap-1 rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Muat Ulang
            </button>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 uppercase">
              <tr>
                <th className="px-4 py-3">Nama Berkas</th>
                <th className="px-4 py-3">Tipe MIME</th>
                <th className="px-4 py-3">Terakhir Diubah</th>
                <th className="px-4 py-3 text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {files.map((file) => (
                <tr key={file.id} className="hover:bg-slate-50">
                  <td className="px-4 py-3 font-semibold text-slate-900 flex items-center gap-2">
                    <FileText className="h-4 w-4 text-[#0B5D3B] shrink-0" />
                    <span className="truncate max-w-xs">{file.name}</span>
                  </td>
                  <td className="px-4 py-3 font-mono text-[11px] text-slate-500">{file.mimeType}</td>
                  <td className="px-4 py-3 font-mono text-[11px] text-slate-500">
                    {file.modifiedTime ? file.modifiedTime.slice(0, 16).replace('T', ' ') : '-'}
                  </td>
                  <td className="px-4 py-3 text-right whitespace-nowrap space-x-2">
                    {file.webViewLink && (
                      <a
                        href={file.webViewLink}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 rounded border border-slate-300 px-2 py-1 text-[11px] text-slate-700 hover:bg-slate-100"
                      >
                        <ExternalLink className="h-3 w-3" />
                        Buka
                      </a>
                    )}
                    <button
                      type="button"
                      onClick={() => setDeleteTarget(file)}
                      className="inline-flex items-center gap-1 rounded border border-red-200 bg-red-50 px-2 py-1 text-[11px] text-red-700 hover:bg-red-100 cursor-pointer"
                    >
                      <Trash2 className="h-3 w-3" />
                      Hapus
                    </button>
                  </td>
                </tr>
              ))}
              {files.length === 0 && !loadingFiles && (
                <tr>
                  <td colSpan={4} className="px-4 py-12 text-center text-slate-400">
                    Belum ada file di Google Drive atau tidak ditemukan pencarian yang cocok.
                  </td>
                </tr>
              )}
              {loadingFiles && (
                <tr>
                  <td colSpan={4} className="px-4 py-12 text-center text-slate-500">
                    Memuat daftar file Google Drive...
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Confirmation Modal for Deleting Drive File */}
      <ConfirmModal
        open={deleteTarget !== null}
        title="Hapus File dari Google Drive"
        message={`Apakah Anda yakin ingin menghapus file '${deleteTarget?.name}' dari Google Drive? Tindakan ini tidak dapat dibatalkan.`}
        confirmLabel="Ya, Hapus File"
        danger={true}
        onConfirm={handleDeleteFile}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
