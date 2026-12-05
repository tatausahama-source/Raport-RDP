import { useState, type ReactNode } from 'react';
import {
  Activity,
  Award,
  BookMarked,
  BookOpen,
  Building2,
  Calculator,
  ChevronDown,
  ChevronRight,
  ClipboardCheck,
  Cloud,
  DatabaseBackup,
  FileCheck2,
  FileSpreadsheet,
  GraduationCap,
  HeartHandshake,
  Home,
  Languages,
  LayoutDashboard,
  LogOut,
  Menu,
  Printer,
  Send,
  Settings,
  Shield,
  SlidersHorizontal,
  UserCheck,
  UserCog,
  Users,
  X,
} from 'lucide-react';
import type { AcademicYear, Institution, Semester, UserProfile } from '../types';
import { resolveAssetUrl } from '../utils/api';

export type NavRoute =
  | 'dashboard'
  | 'profil-madrasah'
  | 'profil-pesantren'
  | 'pengaturan-lembaga'
  | 'pengaturan-mapel'
  | 'pengaturan-kelas'
  | 'pengaturan-guru'
  | 'pengaturan-tugas-guru'
  | 'pengaturan-siswa'
  | 'pengaturan-kokurikuler'
  | 'nilai-akademik'
  | 'nilai-kepesantrenan'
  | 'nilai-tahfidz'
  | 'nilai-ibadah-akhlak'
  | 'nilai-bahasa'
  | 'nilai-asrama'
  | 'wali-kelas'
  | 'rapor-ekstra'
  | 'rapor-kkm'
  | 'rapor-pengaturan-cetak'
  | 'rapor-status-nilai'
  | 'rapor-cetak'
  | 'rapor-rata-rata'
  | 'rapor-kirim-nilai'
  | 'admin-aplikasi'
  | 'admin-impor-nilai'
  | 'admin-backup'
  | 'admin-google-drive'
  | 'admin-audit'
  | 'akun-saya';

interface MenuItem {
  id: NavRoute;
  label: string;
  icon: typeof LayoutDashboard;
  roles?: string[]; // omit = all roles
}

interface MenuGroup {
  id: string;
  label: string;
  icon: typeof LayoutDashboard;
  roles?: string[];
  items: MenuItem[];
}

export const ROUTE_LABELS: Record<NavRoute, { group: string; title: string }> = {
  dashboard: { group: 'Beranda', title: 'Dashboard' },
  'profil-madrasah': { group: 'Profil', title: 'Profil Madrasah' },
  'profil-pesantren': { group: 'Profil', title: 'Profil Pesantren' },
  'pengaturan-lembaga': { group: 'Pengaturan', title: 'Lembaga' },
  'pengaturan-mapel': { group: 'Pengaturan', title: 'Mata Pelajaran' },
  'pengaturan-kelas': { group: 'Pengaturan', title: 'Kelas Sekolah dan Pesantren' },
  'pengaturan-guru': { group: 'Pengaturan', title: 'Data Guru' },
  'pengaturan-tugas-guru': { group: 'Pengaturan', title: 'Data Guru Mengajar Pesantren' },
  'pengaturan-siswa': { group: 'Pengaturan', title: 'Data Siswa' },
  'pengaturan-kokurikuler': { group: 'Pengaturan', title: 'Kokurikuler' },
  'nilai-akademik': { group: 'Penilaian Pesantren', title: 'Akademik Pesantren' },
  'nilai-kepesantrenan': { group: 'Penilaian Pesantren', title: 'Kepesantrenan (X / XI / XII)' },
  'nilai-tahfidz': { group: 'Penilaian Pesantren', title: "Tahfidz Al-Qur'an" },
  'nilai-ibadah-akhlak': { group: 'Penilaian Pesantren', title: 'Ibadah & Akhlak' },
  'nilai-bahasa': { group: 'Penilaian Pesantren', title: 'Bahasa Arab / Lughoh' },
  'nilai-asrama': { group: 'Penilaian Pesantren', title: 'Kedisiplinan & Asrama' },
  'wali-kelas': { group: 'Penilaian Pesantren', title: 'Panel Wali Kelas & Absensi' },
  'rapor-ekstra': { group: 'Rapor', title: 'Ekstra' },
  'rapor-kkm': { group: 'Rapor', title: 'Nilai KKM' },
  'rapor-pengaturan-cetak': { group: 'Rapor', title: 'Pengaturan Cetak' },
  'rapor-status-nilai': { group: 'Rapor', title: 'Status Nilai' },
  'rapor-cetak': { group: 'Rapor', title: 'Cetak Rapor' },
  'rapor-rata-rata': { group: 'Rapor', title: 'Rata-Rata Rapor' },
  'rapor-kirim-nilai': { group: 'Rapor', title: 'Kirim Nilai' },
  'admin-aplikasi': { group: 'Administrasi', title: 'Admin Aplikasi' },
  'admin-impor-nilai': { group: 'Administrasi', title: 'Template & Impor Nilai Kelas' },
  'admin-backup': { group: 'Administrasi', title: 'Backup Restore' },
  'admin-google-drive': { group: 'Administrasi', title: 'Google Drive Berkas & Backup' },
  'admin-audit': { group: 'Administrasi', title: 'Audit Log Keamanan' },
  'akun-saya': { group: 'Akun', title: 'Pengaturan Akun' },
};

const MENU_GROUPS: MenuGroup[] = [
  {
    id: 'profil',
    label: 'Profil',
    icon: Building2,
    roles: ['Super Admin', 'Kepala Madrasah', 'Pimpinan Pesantren', 'Admin Madrasah', 'Admin Pesantren', 'Wali Kelas', 'Guru', 'Pembimbing'],
    items: [
      { id: 'profil-madrasah', label: 'Profil Madrasah', icon: Building2 },
      { id: 'profil-pesantren', label: 'Profil Pesantren', icon: Home },
    ],
  },
  {
    id: 'pengaturan',
    label: 'Pengaturan',
    icon: Settings,
    roles: ['Super Admin', 'Admin Madrasah', 'Admin Pesantren', 'Guru', 'Pembimbing', 'Wali Kelas'],
    items: [
      { id: 'pengaturan-lembaga', label: 'Lembaga', icon: SlidersHorizontal, roles: ['Super Admin', 'Admin Madrasah', 'Admin Pesantren'] },
      { id: 'pengaturan-mapel', label: 'Mata Pelajaran', icon: BookOpen, roles: ['Super Admin', 'Admin Madrasah', 'Admin Pesantren'] },
      { id: 'pengaturan-kelas', label: 'Kelas Sekolah & Pesantren', icon: GraduationCap, roles: ['Super Admin', 'Admin Madrasah', 'Admin Pesantren'] },
      { id: 'pengaturan-guru', label: 'Data Guru', icon: UserCheck, roles: ['Super Admin', 'Admin Madrasah', 'Admin Pesantren'] },
      { id: 'pengaturan-tugas-guru', label: 'Guru Mengajar Pesantren', icon: ClipboardCheck, roles: ['Super Admin', 'Admin Madrasah', 'Admin Pesantren'] },
      { id: 'pengaturan-siswa', label: 'Data Siswa', icon: Users, roles: ['Super Admin', 'Admin Madrasah', 'Admin Pesantren', 'Wali Kelas'] },
      { id: 'pengaturan-kokurikuler', label: 'Kokurikuler', icon: BookMarked },
    ],
  },
  {
    id: 'penilaian-pesantren',
    label: 'Penilaian Pesantren',
    icon: BookMarked,
    roles: ['Super Admin', 'Kepala Madrasah', 'Pimpinan Pesantren', 'Admin Madrasah', 'Admin Pesantren', 'Guru', 'Wali Kelas', 'Pembimbing'],
    items: [
      { id: 'nilai-akademik', label: 'Akademik Pesantren', icon: BookOpen },
      { id: 'nilai-kepesantrenan', label: 'Kepesantrenan (X/XI/XII)', icon: BookMarked },
      { id: 'nilai-tahfidz', label: "Tahfidz Al-Qur'an", icon: Award },
      { id: 'nilai-ibadah-akhlak', label: 'Ibadah & Akhlak', icon: HeartHandshake },
      { id: 'nilai-bahasa', label: 'Bahasa Arab / Lughoh', icon: Languages },
      { id: 'nilai-asrama', label: 'Kedisiplinan & Asrama', icon: Shield },
      { id: 'wali-kelas', label: 'Wali Kelas & Absensi', icon: UserCheck, roles: ['Super Admin', 'Admin Madrasah', 'Admin Pesantren', 'Wali Kelas'] },
    ],
  },
  {
    id: 'rapor',
    label: 'Rapor',
    icon: FileSpreadsheet,
    items: [
      { id: 'rapor-ekstra', label: 'Ekstra', icon: Award, roles: ['Super Admin', 'Admin Madrasah', 'Admin Pesantren', 'Pembina Ekstrakurikuler', 'Wali Kelas', 'Guru'] },
      { id: 'rapor-kkm', label: 'Nilai KKM', icon: SlidersHorizontal, roles: ['Super Admin', 'Admin Madrasah', 'Admin Pesantren'] },
      { id: 'rapor-pengaturan-cetak', label: 'Pengaturan Cetak', icon: Settings, roles: ['Super Admin', 'Admin Madrasah', 'Admin Pesantren'] },
      { id: 'rapor-status-nilai', label: 'Status Nilai', icon: Activity, roles: ['Super Admin', 'Kepala Madrasah', 'Pimpinan Pesantren', 'Admin Madrasah', 'Admin Pesantren', 'Wali Kelas', 'Guru'] },
      { id: 'rapor-cetak', label: 'Cetak Rapor', icon: Printer },
      { id: 'rapor-rata-rata', label: 'Rata-Rata Rapor', icon: Calculator, roles: ['Super Admin', 'Kepala Madrasah', 'Pimpinan Pesantren', 'Admin Madrasah', 'Admin Pesantren', 'Wali Kelas', 'Guru'] },
      { id: 'rapor-kirim-nilai', label: 'Kirim Nilai', icon: Send, roles: ['Super Admin', 'Kepala Madrasah', 'Pimpinan Pesantren', 'Admin Madrasah', 'Admin Pesantren', 'Wali Kelas', 'Guru', 'Pembimbing'] },
    ],
  },
  {
    id: 'administrasi',
    label: 'Administrasi',
    icon: UserCog,
    roles: ['Super Admin', 'Kepala Madrasah', 'Admin Madrasah', 'Admin Pesantren', 'Wali Kelas'],
    items: [
      { id: 'admin-aplikasi', label: 'Admin Aplikasi', icon: UserCog, roles: ['Super Admin', 'Admin Madrasah', 'Admin Pesantren'] },
      { id: 'admin-impor-nilai', label: 'Template & Impor Nilai', icon: FileSpreadsheet, roles: ['Super Admin', 'Admin Madrasah', 'Admin Pesantren', 'Wali Kelas'] },
      { id: 'admin-google-drive', label: 'Google Drive', icon: Cloud, roles: ['Super Admin', 'Admin Madrasah', 'Admin Pesantren', 'Wali Kelas'] },
      { id: 'admin-backup', label: 'Backup Restore', icon: DatabaseBackup, roles: ['Super Admin', 'Admin Madrasah', 'Admin Pesantren'] },
      { id: 'admin-audit', label: 'Audit Log', icon: FileCheck2, roles: ['Super Admin', 'Kepala Madrasah', 'Admin Madrasah', 'Admin Pesantren'] },
    ],
  },
];

interface LayoutProps {
  user: UserProfile;
  institution: Institution | null;
  academicYears: AcademicYear[];
  semesters: Semester[];
  activeYearId: number;
  activeSemesterId: number;
  onChangeYear: (id: number) => void;
  onChangeSemester: (id: number) => void;
  activeRoute: NavRoute;
  onNavigate: (route: NavRoute) => void;
  onLogout: () => void;
  children: ReactNode;
}

export function Layout({
  user,
  institution,
  academicYears,
  semesters,
  activeYearId,
  activeSemesterId,
  onChangeYear,
  onChangeSemester,
  activeRoute,
  onNavigate,
  onLogout,
  children,
}: LayoutProps) {
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [mobileDrawer, setMobileDrawer] = useState(false);
  const [openGroups, setOpenGroups] = useState<Record<string, boolean>>({
    profil: false,
    pengaturan: true,
    'penilaian-pesantren': true,
    rapor: true,
    administrasi: true,
  });

  const isAllowed = (roles?: string[]) => {
    if (!roles || roles.length === 0) return true;
    if (user.role_name === 'Super Admin') return true;
    return roles.includes(user.role_name);
  };

  const toggleGroup = (id: string) => {
    setOpenGroups((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const handleSelectRoute = (route: NavRoute) => {
    onNavigate(route);
    setMobileDrawer(false);
  };

  const routeMeta = ROUTE_LABELS[activeRoute] || { group: 'Beranda', title: 'Dashboard' };

  const sidebarContent = (
    <div className="flex h-full flex-col bg-white border-r border-slate-200 select-none">
      {/* Sidebar User Summary */}
      <div className="border-b border-slate-200 px-4 py-3.5 bg-slate-50/70">
        <p className="text-xs font-semibold text-slate-900 truncate">{user.full_name}</p>
        <p className="text-[11px] font-medium text-[#0B5D3B] mt-0.5">{user.role_name}</p>
      </div>

      {/* Navigation Links */}
      <nav className="flex-1 overflow-y-auto px-2.5 py-3 space-y-1 text-[13px]">
        <button
          type="button"
          onClick={() => handleSelectRoute('dashboard')}
          className={`flex w-full items-center gap-2.5 rounded-md px-3 py-2 font-medium transition-colors cursor-pointer ${
            activeRoute === 'dashboard'
              ? 'bg-[#0B5D3B] text-white'
              : 'text-slate-700 hover:bg-slate-100 hover:text-slate-900'
          }`}
        >
          <LayoutDashboard className="h-4 w-4 shrink-0" />
          <span className="truncate">Dashboard</span>
        </button>

        {MENU_GROUPS.filter((g) => isAllowed(g.roles)).map((group) => {
          const visibleItems = group.items.filter((it) => isAllowed(it.roles));
          if (visibleItems.length === 0) return null;
          const GroupIcon = group.icon;
          const isOpen = openGroups[group.id] ?? false;
          const hasActiveChild = visibleItems.some((it) => it.id === activeRoute);

          return (
            <div key={group.id} className="pt-0.5">
              <button
                type="button"
                onClick={() => toggleGroup(group.id)}
                className={`flex w-full items-center justify-between rounded-md px-3 py-2 font-medium transition-colors cursor-pointer ${
                  hasActiveChild ? 'bg-emerald-50 text-[#0B5D3B]' : 'text-slate-700 hover:bg-slate-100'
                }`}
              >
                <span className="flex items-center gap-2.5 min-w-0">
                  <GroupIcon className="h-4 w-4 shrink-0" />
                  <span className="truncate">{group.label}</span>
                </span>
                {isOpen ? (
                  <ChevronDown className="h-3.5 w-3.5 shrink-0 opacity-70" />
                ) : (
                  <ChevronRight className="h-3.5 w-3.5 shrink-0 opacity-70" />
                )}
              </button>

              {isOpen && (
                <div className="mt-0.5 ml-3 space-y-0.5 border-l border-slate-200 pl-2.5">
                  {visibleItems.map((item) => {
                    const ItemIcon = item.icon;
                    const active = activeRoute === item.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => handleSelectRoute(item.id)}
                        className={`flex w-full items-center gap-2 rounded-md px-2.5 py-1.5 text-left transition-colors cursor-pointer ${
                          active
                            ? 'bg-[#0B5D3B] font-semibold text-white'
                            : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                        }`}
                      >
                        <ItemIcon className="h-3.5 w-3.5 shrink-0" />
                        <span className="truncate">{item.label}</span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          );
        })}

        <div className="pt-2 border-t border-slate-200 space-y-1">
          <button
            type="button"
            onClick={() => handleSelectRoute('akun-saya')}
            className={`flex w-full items-center gap-2.5 rounded-md px-3 py-2 font-medium transition-colors cursor-pointer ${
              activeRoute === 'akun-saya' ? 'bg-[#0B5D3B] text-white' : 'text-slate-700 hover:bg-slate-100'
            }`}
          >
            <UserCog className="h-4 w-4 shrink-0" />
            <span className="truncate">Akun</span>
          </button>

          <button
            type="button"
            onClick={onLogout}
            className="flex w-full items-center gap-2.5 rounded-md px-3 py-2 font-medium text-red-700 hover:bg-red-50 transition-colors cursor-pointer"
          >
            <LogOut className="h-4 w-4 shrink-0" />
            <span className="truncate">Logout</span>
          </button>
        </div>
      </nav>
    </div>
  );

  return (
    <div className="min-h-screen flex flex-col bg-[#F1F4F7]">
      {/* TOP HORIZONTAL NAVBAR WARNA HIJAU */}
      <header className="sticky top-0 z-30 h-14 bg-[#0B5D3B] text-white shadow-sm no-print">
        <div className="flex h-full items-center justify-between gap-4 px-3 sm:px-5">
          {/* Kiri: Toggle + Logo */}
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => {
                if (window.innerWidth < 1024) {
                  setMobileDrawer((v) => !v);
                } else {
                  setSidebarOpen((v) => !v);
                }
              }}
              className="rounded-md p-1.5 text-emerald-100 hover:bg-white/10 cursor-pointer"
              aria-label="Buka atau tutup menu sidebar"
            >
              <Menu className="h-5 w-5" />
            </button>

            <div className="flex items-center gap-2.5 min-w-0">
              <img
                src={resolveAssetUrl(institution?.logo_url)}
                alt="Logo"
                referrerPolicy="no-referrer"
                className="h-8 w-8 rounded-md bg-white p-0.5 object-contain shrink-0"
              />
              <span className="font-display text-sm sm:text-base font-bold tracking-tight whitespace-nowrap truncate">
                Rapor Digital Pesantren
              </span>
            </div>
          </div>

          {/* Kanan: Tahun/Semester + MA-PPQ ASSALAAM */}
          <div className="flex items-center gap-2.5 sm:gap-4 shrink-0">
            <div className="hidden md:flex items-center gap-2">
              <select
                value={activeYearId}
                onChange={(e) => onChangeYear(Number(e.target.value))}
                aria-label="Pilih Tahun Pelajaran"
                className="rounded border border-white/25 bg-[#074229] px-2.5 py-1 text-xs font-medium text-white focus:outline-none"
              >
                {academicYears.map((y) => (
                  <option key={y.id} value={y.id}>
                    TA {y.name}
                  </option>
                ))}
              </select>
              <select
                value={activeSemesterId}
                onChange={(e) => onChangeSemester(Number(e.target.value))}
                aria-label="Pilih Semester"
                className="rounded border border-white/25 bg-[#074229] px-2.5 py-1 text-xs font-medium text-white focus:outline-none"
              >
                {semesters.map((s) => (
                  <option key={s.id} value={s.id}>
                    Semester {s.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="text-right">
              <p className="text-xs sm:text-sm font-bold text-[#F5D061] whitespace-nowrap">MA-PPQ ASSALAAM</p>
              <p className="hidden sm:block text-[11px] text-emerald-100/80 whitespace-nowrap">
                {user.role_name}
              </p>
            </div>
          </div>
        </div>
      </header>

      {/* BODY: Sidebar + Main Content */}
      <div className="flex flex-1 min-h-0">
        {/* Desktop Sidebar */}
        {sidebarOpen && (
          <aside className="hidden lg:block w-64 shrink-0 no-print">
            <div className="sticky top-14 h-[calc(100vh-3.5rem)]">{sidebarContent}</div>
          </aside>
        )}

        {/* Mobile Drawer */}
        {mobileDrawer && (
          <div className="fixed inset-0 z-40 lg:hidden flex no-print">
            <div className="w-72 max-w-[85vw] h-full bg-white shadow-2xl relative">
              <button
                type="button"
                onClick={() => setMobileDrawer(false)}
                className="absolute right-2.5 top-2.5 rounded p-1 text-slate-500 hover:bg-slate-100"
                aria-label="Tutup menu"
              >
                <X className="h-4 w-4" />
              </button>
              {sidebarContent}
            </div>
            <div className="flex-1 bg-slate-900/40" onClick={() => setMobileDrawer(false)} />
          </div>
        )}

        {/* Main Workspace */}
        <main className="flex-1 min-w-0 flex flex-col">
          {/* Breadcrumb Bar */}
          <div className="bg-white border-b border-slate-200 px-4 sm:px-6 py-3 flex flex-wrap items-center justify-between gap-2 no-print">
            <div>
              <div className="flex items-center gap-1.5 text-xs text-slate-500">
                <span>Beranda</span>
                <span>/</span>
                <span>{routeMeta.group}</span>
                <span>/</span>
                <span className="font-medium text-[#0B5D3B]">{routeMeta.title}</span>
              </div>
              <h1 className="text-lg font-bold text-slate-900 mt-0.5">{routeMeta.title}</h1>
            </div>

            <div className="flex md:hidden items-center gap-2">
              <select
                value={activeYearId}
                onChange={(e) => onChangeYear(Number(e.target.value))}
                className="rounded border border-slate-300 bg-white px-2 py-1 text-xs"
              >
                {academicYears.map((y) => (
                  <option key={y.id} value={y.id}>
                    {y.name}
                  </option>
                ))}
              </select>
              <select
                value={activeSemesterId}
                onChange={(e) => onChangeSemester(Number(e.target.value))}
                className="rounded border border-slate-300 bg-white px-2 py-1 text-xs"
              >
                {semesters.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Content Area */}
          <div className="flex-1 p-4 sm:p-6 space-y-5">{children}</div>
        </main>
      </div>
    </div>
  );
}
