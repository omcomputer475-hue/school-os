import { useCallback, useEffect, useState } from 'react';
import { ApiError, apiRequest, getAuthToken, setAuthToken } from './lib/api.ts';
import type { Lang } from './lib/i18n.ts';
import { AuthGate } from './components/AuthGate.tsx';
import { AppShell } from './components/AppShell.tsx';
import { A4PrintModal } from './components/A4PrintModal.tsx';
import { MasterSearch, MasterSearchTrigger } from './components/MasterSearch.tsx';
import { LoadingScreen } from './components/LoadingScreen.tsx';
import { DashboardView } from './components/modules/DashboardView.tsx';
import { StudentsModule } from './components/modules/StudentsModule.tsx';
import { FamiliesModule } from './components/modules/FamiliesModule.tsx';
import { StaffModule } from './components/modules/StaffModule.tsx';
import { AcademicsModule } from './components/modules/AcademicsModule.tsx';
import { AttendanceModule, ExaminationsModule } from './components/modules/AttendanceExamsModule.tsx';
import { QuickBillModule } from './components/modules/QuickBillModule.tsx';
import { TermBillsModule } from './components/modules/TermBillsModule.tsx';
import { FeesModule } from './components/modules/FeesModule.tsx';
import { ExpensesModule } from './components/modules/ExpensesModule.tsx';
import { AccountingModule, PayrollModule } from './components/modules/AccountingPayrollModule.tsx';
import { DocumentsCertificatesModule } from './components/modules/DocumentsCertificatesModule.tsx';
import { InventoryModule, LibraryModule, NoticesModule, ReportsModule, TransportModule } from './components/modules/OperationsModule.tsx';
import { AuditModule, SettingsModule, UsersModule } from './components/modules/AdminModule.tsx';
import type { ApiRole, ApiUser, BootstrapData, ModuleId, PrintDocumentRequest } from './types.ts';

interface PublicStatus {
  setupCompleted: boolean;
  schoolName: string;
  shortName: string;
  logoUrl: string;
  primaryColor: string;
  secondaryColor: string;
  language: 'en' | 'ne';
  calendarPreference: 'BS' | 'AD';
  hasAnyMpinUser?: boolean;
}

export default function App() {
  const [status, setStatus] = useState<PublicStatus | null>(null);
  const [bootError, setBootError] = useState('');
  const [splashActive, setSplashActive] = useState(false);
  const [welcomeDone, setWelcomeDone] = useState(false);
  const [loadingMsg, setLoadingMsg] = useState('Initializing SchoolOS...');
  const [user, setUser] = useState<ApiUser | null>(null);
  const [role, setRole] = useState<ApiRole | undefined>(undefined);
  const [data, setData] = useState<BootstrapData | null>(null);
  const [active, setActive] = useState<ModuleId>('dashboard');
  const [lang, setLang] = useState<Lang>('en');
  const [calendarPref, setCalendarPref] = useState<'BS' | 'AD'>('BS');
  const [printReq, setPrintReq] = useState<PrintDocumentRequest | null>(null);
  const [searchOpen, setSearchOpen] = useState(false);

  const [restoringSession, setRestoringSession] = useState(Boolean(getAuthToken()));

  const loadStatus = useCallback(async () => {
    try {
      const s = await apiRequest<PublicStatus>('/api/status');
      setStatus(s);
      setLang(s.language || 'en');
      setCalendarPref(s.calendarPreference || 'BS');
      document.documentElement.style.setProperty('--school-primary', s.primaryColor || '#1D4ED8');
      document.documentElement.style.setProperty('--school-secondary', s.secondaryColor || '#0284C7');

      // Auto-restore persistent login session so user is never auto-logged out
      const savedToken = getAuthToken();
      if (savedToken) {
        try {
          const me = await apiRequest<{ user: ApiUser; role: ApiRole }>('/api/auth/me');
          const snap = await apiRequest<BootstrapData>('/api/bootstrap');
          setUser(me.user);
          setRole(me.role || snap.roles.find((r) => r.slug === me.user.roleSlug));
          setData(snap);
        } catch (authErr) {
          if (authErr instanceof ApiError && authErr.status === 401) {
            setAuthToken(null);
            setUser(null);
            setRole(undefined);
            setData(null);
          }
        }
      }
    } catch (err) {
      setBootError(err instanceof Error ? err.message : 'Unable to reach SchoolOS server.');
    } finally {
      setRestoringSession(false);
    }
  }, []);

  const refreshData = useCallback(async () => {
    const snap = await apiRequest<BootstrapData>('/api/bootstrap');
    setData(snap);
    setStatus({
      setupCompleted: snap.school.setupCompleted,
      schoolName: snap.school.officialName,
      shortName: snap.school.shortName,
      logoUrl: snap.school.logoUrl,
      primaryColor: snap.school.primaryColor,
      secondaryColor: snap.school.secondaryColor,
      language: snap.school.language,
      calendarPreference: snap.school.calendarPreference,
    });
    document.documentElement.style.setProperty('--school-primary', snap.school.primaryColor || '#1D4ED8');
    document.documentElement.style.setProperty('--school-secondary', snap.school.secondaryColor || '#0284C7');
    if (user) {
      const foundRole = snap.roles.find((r) => r.slug === user.roleSlug);
      if (foundRole) setRole(foundRole);
    }
  }, [user]);

  useEffect(() => {
    loadStatus();
  }, [loadStatus]);

  async function handleAuthenticated(authedUser: ApiUser, authedRole?: ApiRole) {
    setLoadingMsg('Opening your school dashboard...');
    setSplashActive(true);
    setUser(authedUser);
    if (authedRole) setRole(authedRole);
    try {
      const snap = await apiRequest<BootstrapData>('/api/bootstrap');
      setData(snap);
      setLang(snap.school.language || 'en');
      setCalendarPref(snap.school.calendarPreference || 'BS');
      document.documentElement.style.setProperty('--school-primary', snap.school.primaryColor || '#1D4ED8');
      document.documentElement.style.setProperty('--school-secondary', snap.school.secondaryColor || '#0284C7');
      if (!authedRole) {
        setRole(snap.roles.find((r) => r.slug === authedUser.roleSlug));
      }
    } finally {
      window.setTimeout(() => setSplashActive(false), 350);
    }
  }

  function handleLogout() {
    setAuthToken(null);
    setUser(null);
    setRole(undefined);
    setData(null);
    setActive('dashboard');
    loadStatus();
  }

  if (bootError) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#F4F7FB] p-6">
        <div className="bg-white border border-slate-200 rounded-2xl p-6 max-w-md text-center space-y-3">
          <h1 className="font-display font-bold text-lg text-slate-900">Connection Error</h1>
          <p className="text-sm text-slate-600">{bootError}</p>
          <button
            type="button"
            onClick={() => { setBootError(''); loadStatus(); }}
            className="px-4 py-2 text-xs font-semibold text-white bg-blue-700 rounded-lg"
          >
            Retry
          </button>
        </div>
      </div>
    );
  }

  // 10-second startup splash -> "Welcome to SchoolOS" -> "Get Started"
  if (!welcomeDone) {
    return (
      <LoadingScreen
        visible
        durationMs={10000}
        ready={Boolean(status) && !restoringSession}
        setupCompleted={Boolean(status?.setupCompleted)}
        schoolName={status?.schoolName}
        logoUrl={status?.logoUrl}
        onGetStarted={() => setWelcomeDone(true)}
      />
    );
  }

  if (!status || restoringSession) {
    return (
      <LoadingScreen
        visible
        schoolName={status?.schoolName}
        logoUrl={status?.logoUrl}
        message={restoringSession ? 'Restoring your session...' : 'Connecting to SchoolOS...'}
      />
    );
  }

  if (!user || !data) {
    return (
      <>
        <LoadingScreen
          visible={splashActive}
          schoolName={status.schoolName}
          logoUrl={status.logoUrl}
          message={loadingMsg}
        />
        <AuthGate
          setupCompleted={status.setupCompleted}
          hasAnyMpinUser={Boolean(status.hasAnyMpinUser)}
          schoolName={status.schoolName}
          logoUrl={status.logoUrl}
          primaryColor={status.primaryColor}
          onAuthenticated={handleAuthenticated}
        />
      </>
    );
  }

  function renderModule() {
    if (!data) return null;
    switch (active) {
      case 'dashboard':
        return <DashboardView data={data} onNavigate={setActive} />;
      case 'students':
        return <StudentsModule data={data} mode="students" onRefresh={refreshData} onPrint={setPrintReq} />;
      case 'admissions':
        return <StudentsModule data={data} mode="admissions" onRefresh={refreshData} onPrint={setPrintReq} />;
      case 'families':
        return <FamiliesModule data={data} onRefresh={refreshData} onPrint={setPrintReq} />;
      case 'teachers':
        return <StaffModule data={data} kind="teacher" onRefresh={refreshData} onPrint={setPrintReq} />;
      case 'staff':
        return <StaffModule data={data} kind="staff" onRefresh={refreshData} onPrint={setPrintReq} />;
      case 'academics':
        return <AcademicsModule data={data} mode="academics" onRefresh={refreshData} />;
      case 'timetable':
        return <AcademicsModule data={data} mode="timetable" onRefresh={refreshData} />;
      case 'attendance':
        return <AttendanceModule data={data} onRefresh={refreshData} />;
      case 'examinations':
        return <ExaminationsModule data={data} mode="examinations" onRefresh={refreshData} onPrint={setPrintReq} />;
      case 'results':
        return <ExaminationsModule data={data} mode="results" onRefresh={refreshData} onPrint={setPrintReq} />;
      case 'quickbill':
        return <QuickBillModule data={data} onRefresh={refreshData} onPrint={setPrintReq} />;
      case 'termbills':
        return <TermBillsModule data={data} onPrint={setPrintReq} />;
      case 'fees':
        return <FeesModule data={data} onRefresh={refreshData} onPrint={setPrintReq} />;
      case 'expenses':
        return <ExpensesModule data={data} onRefresh={refreshData} onPrint={setPrintReq} />;
      case 'accounting':
        return <AccountingModule data={data} onRefresh={refreshData} onPrint={setPrintReq} />;
      case 'payroll':
        return <PayrollModule data={data} onRefresh={refreshData} onPrint={setPrintReq} />;
      case 'documents':
        return <DocumentsCertificatesModule data={data} mode="documents" onRefresh={refreshData} onPrint={setPrintReq} />;
      case 'certificates':
        return <DocumentsCertificatesModule data={data} mode="certificates" onRefresh={refreshData} onPrint={setPrintReq} />;
      case 'library':
        return <LibraryModule data={data} onRefresh={refreshData} />;
      case 'transport':
        return <TransportModule data={data} onRefresh={refreshData} />;
      case 'inventory':
        return <InventoryModule data={data} onRefresh={refreshData} />;
      case 'communication':
        return <NoticesModule data={data} onRefresh={refreshData} />;
      case 'reports':
        return <ReportsModule data={data} onPrint={setPrintReq} />;
      case 'users':
        return <UsersModule data={data} onRefresh={refreshData} />;
      case 'settings':
        return <SettingsModule data={data} onRefresh={refreshData} />;
      case 'audit':
        return <AuditModule data={data} />;
      default:
        return <DashboardView data={data} onNavigate={setActive} />;
    }
  }

  return (
    <>
      <div className={printReq ? 'no-print' : undefined}>
        <AppShell
          active={active}
          onNavigate={setActive}
          school={data.school}
          user={user}
          role={role}
          pendingCount={data.metrics.pendingApprovals}
          lang={lang}
          calendarPref={calendarPref}
          onToggleLang={() => setLang((prev) => (prev === 'en' ? 'ne' : 'en'))}
          onToggleCalendar={() => setCalendarPref((prev) => (prev === 'BS' ? 'AD' : 'BS'))}
          onLogout={handleLogout}
          headerCenter={<MasterSearchTrigger onOpen={() => setSearchOpen(true)} />}
        >
          {renderModule()}
        </AppShell>
        <MasterSearch
          data={data}
          role={role}
          open={searchOpen}
          onOpenChange={setSearchOpen}
          onNavigate={setActive}
          onPrint={setPrintReq}
        />
      </div>
      <A4PrintModal req={printReq} data={data} onClose={() => setPrintReq(null)} />
    </>
  );
}
