import { useCallback, useEffect, useState } from 'react';
import type { Institution, MasterDataBundle, ToastMessage, UserProfile } from './types';
import { apiRequest, setAuthToken, setUnauthorizedHandler } from './utils/api';
import { LoginPage } from './components/LoginPage';
import { Layout, type NavRoute } from './components/Layout';
import { ToastStack } from './components/Toast';
import { DashboardView } from './views/DashboardView';
import { InstitutionProfileView } from './views/InstitutionProfileView';
import {
  ClassesView,
  CocurricularView,
  StudentsView,
  SubjectsView,
  TeacherAssignmentsView,
  TeachersView,
} from './views/MasterDataViews';
import {
  AcademicPesantrenView,
  DisciplineDormitoryView,
  HomeroomView,
  KepesantrenanView,
  LanguageView,
  TahfidzView,
  WorshipCharacterView,
} from './views/AssessmentViews';
import {
  CetakRaporView,
  EkstraView,
  KirimNilaiView,
  KkmView,
  PrintSettingsView,
  RataRataView,
  StatusNilaiView,
} from './views/RaporViews';
import {
  AdminTemplateImportView,
  AdminUsersView,
  AuditLogsView,
  BackupRestoreView,
  MyAccountView,
} from './views/AdminViews';
import { GoogleDriveView } from './views/GoogleDriveView';

export default function App() {
  const [user, setUser] = useState<UserProfile | null>(null);
  const [institution, setInstitution] = useState<Institution | null>(null);
  const [master, setMaster] = useState<MasterDataBundle | null>(null);
  const [activeYearId, setActiveYearId] = useState<number>(0);
  const [activeSemesterId, setActiveSemesterId] = useState<number>(0);
  const [activeRoute, setActiveRoute] = useState<NavRoute>('dashboard');
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  const notify = useCallback((type: 'success' | 'error' | 'info', text: string) => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    setToasts((prev) => [...prev, { id, type, text }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4500);
  }, []);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const handleLogout = useCallback(async () => {
    try {
      await apiRequest('/api/auth/logout', { method: 'POST' });
    } catch {
      // ignore
    }
    setAuthToken(null);
    setUser(null);
    setMaster(null);
    setActiveRoute('dashboard');
  }, []);

  useEffect(() => {
    setUnauthorizedHandler(() => {
      setAuthToken(null);
      setUser(null);
      notify('error', 'Sesi Anda telah berakhir. Silakan login kembali.');
    });
  }, [notify]);

  const loadWorkspaceData = useCallback(async () => {
    try {
      const [inst, m] = await Promise.all([
        apiRequest<Institution>('/api/institution'),
        apiRequest<MasterDataBundle>('/api/master'),
      ]);
      setInstitution(inst);
      setMaster(m);
      setActiveYearId((prev) => prev || m.academicYears.find((y) => y.is_active === 1)?.id || m.academicYears[0]?.id || 1);
      setActiveSemesterId((prev) => prev || m.semesters.find((s) => s.is_active === 1)?.id || m.semesters[0]?.id || 1);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Gagal memuat data master.');
    }
  }, [notify]);

  useEffect(() => {
    if (user) {
      loadWorkspaceData();
    }
  }, [user, loadWorkspaceData]);

  if (!user) {
    return (
      <>
        <LoginPage
          notify={notify}
          onLoginSuccess={({ user: loggedInUser, academicYearId, semesterId }) => {
            setUser(loggedInUser);
            if (academicYearId) setActiveYearId(academicYearId);
            if (semesterId) setActiveSemesterId(semesterId);
            setActiveRoute('dashboard');
          }}
        />
        <ToastStack toasts={toasts} onDismiss={dismissToast} />
      </>
    );
  }

  const renderView = () => {
    switch (activeRoute) {
      case 'dashboard':
        return (
          <DashboardView
            user={user}
            master={master}
            activeYearId={activeYearId}
            activeSemesterId={activeSemesterId}
            onChangeYear={setActiveYearId}
            onChangeSemester={setActiveSemesterId}
            onNavigate={setActiveRoute}
          />
        );
      case 'profil-madrasah':
        return (
          <InstitutionProfileView
            mode="madrasah"
            institution={institution}
            master={master}
            onRefresh={loadWorkspaceData}
            notify={notify}
          />
        );
      case 'profil-pesantren':
        return (
          <InstitutionProfileView
            mode="pesantren"
            institution={institution}
            master={master}
            onRefresh={loadWorkspaceData}
            notify={notify}
          />
        );
      case 'pengaturan-lembaga':
        return (
          <InstitutionProfileView
            mode="lembaga"
            institution={institution}
            master={master}
            onRefresh={loadWorkspaceData}
            notify={notify}
          />
        );
      case 'pengaturan-mapel':
        return (
          <SubjectsView
            master={master}
            activeYearId={activeYearId}
            activeSemesterId={activeSemesterId}
            onRefreshMaster={loadWorkspaceData}
            notify={notify}
          />
        );
      case 'pengaturan-kelas':
        return (
          <ClassesView
            master={master}
            activeYearId={activeYearId}
            activeSemesterId={activeSemesterId}
            onRefreshMaster={loadWorkspaceData}
            notify={notify}
          />
        );
      case 'pengaturan-guru':
        return (
          <TeachersView
            master={master}
            activeYearId={activeYearId}
            activeSemesterId={activeSemesterId}
            onRefreshMaster={loadWorkspaceData}
            notify={notify}
          />
        );
      case 'pengaturan-tugas-guru':
        return (
          <TeacherAssignmentsView
            master={master}
            activeYearId={activeYearId}
            activeSemesterId={activeSemesterId}
            onRefreshMaster={loadWorkspaceData}
            notify={notify}
          />
        );
      case 'pengaturan-siswa':
        return (
          <StudentsView
            master={master}
            activeYearId={activeYearId}
            activeSemesterId={activeSemesterId}
            onRefreshMaster={loadWorkspaceData}
            notify={notify}
          />
        );
      case 'pengaturan-kokurikuler':
        return (
          <CocurricularView
            master={master}
            activeYearId={activeYearId}
            activeSemesterId={activeSemesterId}
            onRefreshMaster={loadWorkspaceData}
            notify={notify}
          />
        );
      case 'nilai-akademik':
        return (
          <AcademicPesantrenView
            user={user}
            master={master}
            activeYearId={activeYearId}
            activeSemesterId={activeSemesterId}
            notify={notify}
          />
        );
      case 'nilai-kepesantrenan':
        return (
          <KepesantrenanView
            user={user}
            master={master}
            activeYearId={activeYearId}
            activeSemesterId={activeSemesterId}
            notify={notify}
          />
        );
      case 'nilai-tahfidz':
        return (
          <TahfidzView
            user={user}
            master={master}
            activeYearId={activeYearId}
            activeSemesterId={activeSemesterId}
            notify={notify}
          />
        );
      case 'nilai-ibadah-akhlak':
        return (
          <WorshipCharacterView
            user={user}
            master={master}
            activeYearId={activeYearId}
            activeSemesterId={activeSemesterId}
            notify={notify}
          />
        );
      case 'nilai-bahasa':
        return (
          <LanguageView
            user={user}
            master={master}
            activeYearId={activeYearId}
            activeSemesterId={activeSemesterId}
            notify={notify}
          />
        );
      case 'nilai-asrama':
        return (
          <DisciplineDormitoryView
            user={user}
            master={master}
            activeYearId={activeYearId}
            activeSemesterId={activeSemesterId}
            notify={notify}
          />
        );
      case 'wali-kelas':
        return (
          <HomeroomView
            user={user}
            master={master}
            activeYearId={activeYearId}
            activeSemesterId={activeSemesterId}
            notify={notify}
          />
        );
      case 'rapor-ekstra':
        return (
          <EkstraView
            user={user}
            master={master}
            activeYearId={activeYearId}
            activeSemesterId={activeSemesterId}
            onRefreshMaster={loadWorkspaceData}
            notify={notify}
          />
        );
      case 'rapor-kkm':
        return (
          <KkmView
            user={user}
            master={master}
            activeYearId={activeYearId}
            activeSemesterId={activeSemesterId}
            onRefreshMaster={loadWorkspaceData}
            notify={notify}
          />
        );
      case 'rapor-pengaturan-cetak':
        return (
          <PrintSettingsView
            user={user}
            master={master}
            activeYearId={activeYearId}
            activeSemesterId={activeSemesterId}
            onRefreshMaster={loadWorkspaceData}
            notify={notify}
          />
        );
      case 'rapor-status-nilai':
        return (
          <StatusNilaiView
            user={user}
            master={master}
            activeYearId={activeYearId}
            activeSemesterId={activeSemesterId}
            onRefreshMaster={loadWorkspaceData}
            notify={notify}
          />
        );
      case 'rapor-cetak':
        return (
          <CetakRaporView
            user={user}
            master={master}
            activeYearId={activeYearId}
            activeSemesterId={activeSemesterId}
            onRefreshMaster={loadWorkspaceData}
            notify={notify}
          />
        );
      case 'rapor-rata-rata':
        return (
          <RataRataView
            user={user}
            master={master}
            activeYearId={activeYearId}
            activeSemesterId={activeSemesterId}
            onRefreshMaster={loadWorkspaceData}
            notify={notify}
          />
        );
      case 'rapor-kirim-nilai':
        return (
          <KirimNilaiView
            user={user}
            master={master}
            activeYearId={activeYearId}
            activeSemesterId={activeSemesterId}
            onRefreshMaster={loadWorkspaceData}
            notify={notify}
          />
        );
      case 'admin-aplikasi':
        return <AdminUsersView user={user} notify={notify} />;
      case 'admin-impor-nilai':
        return (
          <AdminTemplateImportView
            master={master}
            activeYearId={activeYearId}
            activeSemesterId={activeSemesterId}
            onRefreshMaster={loadWorkspaceData}
            notify={notify}
          />
        );
      case 'admin-backup':
        return <BackupRestoreView user={user} notify={notify} />;
      case 'admin-google-drive':
        return (
          <GoogleDriveView
            user={user}
            master={master}
            activeYearId={activeYearId}
            activeSemesterId={activeSemesterId}
            notify={notify}
          />
        );
      case 'admin-audit':
        return <AuditLogsView />;
      case 'akun-saya':
        return <MyAccountView user={user} notify={notify} />;
      default:
        return null;
    }
  };

  return (
    <>
      <Layout
        user={user}
        institution={institution}
        academicYears={master?.academicYears || []}
        semesters={master?.semesters || []}
        activeYearId={activeYearId}
        activeSemesterId={activeSemesterId}
        onChangeYear={setActiveYearId}
        onChangeSemester={setActiveSemesterId}
        activeRoute={activeRoute}
        onNavigate={setActiveRoute}
        onLogout={handleLogout}
      >
        {renderView()}
      </Layout>
      <ToastStack toasts={toasts} onDismiss={dismissToast} />
    </>
  );
}
