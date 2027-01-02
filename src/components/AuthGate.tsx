import React, { useState } from 'react';
import { ArrowLeft, ArrowDown, ArrowRight, ArrowUp, Check, KeyRound, Lock, Building2, Palette, BookOpen, ShieldCheck, Plus, Trash2 } from 'lucide-react';
import { apiRequest, setAuthToken } from '../lib/api.ts';
import { currentBsYear, NEPAL_PROVINCES } from '../lib/bsDate.ts';
import { FileUploadField, Field, inputCls, btnPrimaryCls, btnSecondaryCls } from './ui/Primitives.tsx';
import type { ApiRole, ApiUser } from '../types.ts';

import { SCHOOLOS_LOGO_URL } from './LoadingScreen.tsx';

const CAMPUS_IMG = '/src/assets/images/nepal_school_campus_1798804821636.jpg';
const CREST_IMG = SCHOOLOS_LOGO_URL;

const CLASS_PRESETS = [
  'Nursery', 'LKG', 'UKG',
  'Grade 1', 'Grade 2', 'Grade 3', 'Grade 4', 'Grade 5',
  'Grade 6', 'Grade 7', 'Grade 8', 'Grade 9', 'Grade 10',
  'Grade 11', 'Grade 12',
];

export function AuthGate({
  setupCompleted,
  hasAnyMpinUser = false,
  schoolName,
  logoUrl,
  primaryColor,
  onAuthenticated,
}: {
  setupCompleted: boolean;
  hasAnyMpinUser?: boolean;
  schoolName: string;
  logoUrl: string;
  primaryColor: string;
  onAuthenticated: (user: ApiUser, role?: ApiRole) => void;
}) {
  if (setupCompleted) {
    return (
      <LoginScreen
        hasAnyMpinUser={hasAnyMpinUser}
        schoolName={schoolName}
        logoUrl={logoUrl}
        primaryColor={primaryColor}
        onAuthenticated={onAuthenticated}
      />
    );
  }
  return <SetupWizard onAuthenticated={onAuthenticated} />;
}

function LoginScreen({
  hasAnyMpinUser,
  schoolName,
  logoUrl,
  primaryColor,
  onAuthenticated,
}: {
  hasAnyMpinUser: boolean;
  schoolName: string;
  logoUrl: string;
  primaryColor: string;
  onAuthenticated: (user: ApiUser, role?: ApiRole) => void;
}) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [stage, setStage] = useState<'mpin_only' | 'credentials' | 'mpin_verify' | 'mpin_setup'>(
    hasAnyMpinUser ? 'mpin_only' : 'credentials',
  );
  const [challengeToken, setChallengeToken] = useState('');
  const [userPreview, setUserPreview] = useState<{ fullName: string; email: string } | null>(null);
  const [mpin, setMpin] = useState('');
  const [confirmMpin, setConfirmMpin] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function handleMpinOnlyLogin(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    if (!/^\d{4,6}$/.test(mpin)) {
      setError('Enter your 4 to 6 digit numeric MPIN.');
      return;
    }
    setBusy(true);
    try {
      const res = await apiRequest<{ token: string; user: ApiUser; role: ApiRole }>('/api/auth/mpin/login', {
        method: 'POST',
        body: JSON.stringify({ mpin }),
      });
      setAuthToken(res.token);
      onAuthenticated(res.user, res.role);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Incorrect MPIN.');
    } finally {
      setBusy(false);
    }
  }

  async function handleCredentials(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      const res = await apiRequest<{
        requiresMpin: boolean;
        mpinSetupRequired: boolean;
        challengeToken: string;
        userPreview: { fullName: string; email: string };
      }>('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({ email, password }),
      });
      setChallengeToken(res.challengeToken);
      setUserPreview(res.userPreview);
      setMpin('');
      setConfirmMpin('');
      setStage(res.mpinSetupRequired ? 'mpin_setup' : 'mpin_verify');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Sign in failed.');
    } finally {
      setBusy(false);
    }
  }

  async function handleMpinSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    if (!/^\d{4,6}$/.test(mpin)) {
      setError('MPIN must be 4 to 6 numeric digits.');
      return;
    }
    if (stage === 'mpin_setup' && mpin !== confirmMpin) {
      setError('MPIN and confirmation do not match.');
      return;
    }
    setBusy(true);
    try {
      const endpoint = stage === 'mpin_setup' ? '/api/auth/mpin/setup' : '/api/auth/mpin/verify';
      const res = await apiRequest<{ token: string; user: ApiUser; role: ApiRole }>(endpoint, {
        method: 'POST',
        body: JSON.stringify({ challengeToken, mpin }),
      });
      setAuthToken(res.token);
      onAuthenticated(res.user, res.role);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'MPIN verification failed.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="min-h-screen grid lg:grid-cols-12 bg-[#F4F7FB]">
      <div className="hidden lg:block lg:col-span-5 relative overflow-hidden bg-[#0B1F3A]">
        <img
          src={CAMPUS_IMG}
          alt="Modern school campus in Nepal"
          referrerPolicy="no-referrer"
          className="h-full w-full object-cover opacity-80"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-[#0B1F3A] via-[#0B1F3A]/40 to-transparent" />
        <div className="absolute inset-x-0 bottom-0 p-10 text-white">
          <p className="text-xs font-semibold tracking-wider text-sky-300 uppercase">SchoolOS · Orlixa Labs</p>
          <h2 className="mt-2 text-3xl font-bold font-display leading-tight text-balance">
            Unified academic, fee, and double-entry school administration.
          </h2>
          <p className="mt-3 text-sm text-slate-200 max-w-md">
            Built for Nepal with Bikram Sambat &amp; Gregorian calendars, NPR billing, and print-ready A4 records.
          </p>
        </div>
      </div>

      <div className="lg:col-span-7 flex items-center justify-center p-6 sm:p-12">
        <div className="w-full max-w-md bg-white border border-slate-200 rounded-2xl p-7 sm:p-9">
          <div className="flex items-center gap-3 mb-7">
            <img
              src={logoUrl || CREST_IMG}
              alt={schoolName}
              referrerPolicy="no-referrer"
              className="h-12 w-12 rounded-xl object-contain border border-slate-200 bg-white p-1"
            />
            <div className="min-w-0">
              <h1 className="text-xl font-bold font-display text-slate-900 truncate">{schoolName || 'SchoolOS'}</h1>
              <p className="text-xs text-slate-500">
                {stage === 'mpin_only'
                  ? 'Enter your MPIN to sign in'
                  : stage === 'credentials'
                    ? 'Sign in with email & password'
                    : stage === 'mpin_setup'
                      ? 'Create your personal login MPIN'
                      : 'Enter your MPIN to unlock'}
              </p>
            </div>
          </div>

          {stage === 'mpin_only' ? (
            <form onSubmit={handleMpinOnlyLogin} className="space-y-4">
              <Field label="Enter Your MPIN (4–6 digits)" required>
                <input
                  type="password"
                  inputMode="numeric"
                  pattern="\d{4,6}"
                  maxLength={6}
                  required
                  autoFocus
                  value={mpin}
                  onChange={(e) => setMpin(e.target.value.replace(/\D/g, '').slice(0, 6))}
                  placeholder="••••"
                  className={`${inputCls} font-mono tracking-[0.55em] text-center text-xl py-3`}
                  autoComplete="one-time-code"
                />
              </Field>
              <p className="text-[11px] text-slate-500 text-center">
                You stay signed in on this device until you manually click Logout.
              </p>

              {error && (
                <div className="text-xs text-rose-700 bg-rose-50 border border-rose-200 rounded-lg px-3 py-2.5">
                  {error}
                </div>
              )}

              <button
                type="submit"
                disabled={busy}
                style={{ backgroundColor: primaryColor }}
                className="w-full py-2.5 px-4 text-sm font-semibold text-white rounded-lg hover:opacity-92 transition-opacity inline-flex items-center justify-center gap-2 disabled:opacity-50"
              >
                <KeyRound className="h-4 w-4" />
                {busy ? 'Unlocking...' : 'Login with MPIN'}
              </button>

              <button
                type="button"
                onClick={() => { setStage('credentials'); setMpin(''); setError(''); }}
                className="w-full py-2 text-xs font-medium text-slate-500 hover:text-slate-800"
              >
                First-time setup or forgot MPIN? Use Email &amp; Password
              </button>
            </form>
          ) : stage === 'credentials' ? (
            <form onSubmit={handleCredentials} className="space-y-4">
              <Field label="Email Address" required>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="admin@yourschool.edu.np"
                  className={inputCls}
                  autoComplete="email"
                />
              </Field>
              <Field label="Password" required>
                <input
                  type="password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter your password"
                  className={inputCls}
                  autoComplete="current-password"
                />
              </Field>

              {error && (
                <div className="text-xs text-rose-700 bg-rose-50 border border-rose-200 rounded-lg px-3 py-2.5">
                  {error}
                </div>
              )}

              <button
                type="submit"
                disabled={busy}
                style={{ backgroundColor: primaryColor }}
                className="w-full py-2.5 px-4 text-sm font-semibold text-white rounded-lg hover:opacity-92 transition-opacity inline-flex items-center justify-center gap-2 disabled:opacity-50"
              >
                <Lock className="h-4 w-4" />
                {busy ? 'Checking account...' : 'Continue'}
              </button>

              {hasAnyMpinUser && (
                <button
                  type="button"
                  onClick={() => { setStage('mpin_only'); setError(''); }}
                  className="w-full py-2 text-xs font-medium text-slate-500 hover:text-slate-800"
                >
                  ← Back to MPIN Login
                </button>
              )}
            </form>
          ) : (
            <form onSubmit={handleMpinSubmit} className="space-y-4">
              <div className="bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2.5 text-xs">
                <p className="font-semibold text-slate-900">{userPreview?.fullName}</p>
                <p className="text-slate-500">{userPreview?.email}</p>
              </div>
              <p className="text-xs text-slate-600">
                {stage === 'mpin_setup'
                  ? 'Set a unique 4–6 digit numeric MPIN. Next time you can log in with just this MPIN.'
                  : 'Enter your 4–6 digit numeric MPIN to complete sign in.'}
              </p>

              <Field label={stage === 'mpin_setup' ? 'Create MPIN (4–6 digits)' : 'Enter MPIN'} required>
                <input
                  type="password"
                  inputMode="numeric"
                  pattern="\d{4,6}"
                  maxLength={6}
                  required
                  autoFocus
                  value={mpin}
                  onChange={(e) => setMpin(e.target.value.replace(/\D/g, '').slice(0, 6))}
                  placeholder="••••"
                  className={`${inputCls} font-mono tracking-[0.45em] text-center text-lg`}
                  autoComplete="one-time-code"
                />
              </Field>

              {stage === 'mpin_setup' && (
                <Field label="Confirm MPIN" required>
                  <input
                    type="password"
                    inputMode="numeric"
                    pattern="\d{4,6}"
                    maxLength={6}
                    required
                    value={confirmMpin}
                    onChange={(e) => setConfirmMpin(e.target.value.replace(/\D/g, '').slice(0, 6))}
                    placeholder="••••"
                    className={`${inputCls} font-mono tracking-[0.45em] text-center text-lg`}
                    autoComplete="one-time-code"
                  />
                </Field>
              )}

              {error && (
                <div className="text-xs text-rose-700 bg-rose-50 border border-rose-200 rounded-lg px-3 py-2.5">
                  {error}
                </div>
              )}

              <button
                type="submit"
                disabled={busy}
                style={{ backgroundColor: primaryColor }}
                className="w-full py-2.5 px-4 text-sm font-semibold text-white rounded-lg hover:opacity-92 transition-opacity inline-flex items-center justify-center gap-2 disabled:opacity-50"
              >
                <KeyRound className="h-4 w-4" />
                {busy
                  ? 'Verifying MPIN...'
                  : stage === 'mpin_setup'
                    ? 'Save MPIN & Sign In'
                    : 'Verify MPIN & Sign In'}
              </button>

              <button
                type="button"
                onClick={() => { setStage(hasAnyMpinUser ? 'mpin_only' : 'credentials'); setChallengeToken(''); setMpin(''); setConfirmMpin(''); setError(''); }}
                className="w-full py-2 text-xs font-medium text-slate-500 hover:text-slate-800"
              >
                ← Back
              </button>
            </form>
          )}

          <p className="mt-6 text-center text-xs text-slate-400">
            SchoolOS by Orlixa Labs · Asia/Kathmandu (NPR)
          </p>
        </div>
      </div>
    </div>
  );
}

function SetupWizard({
  onAuthenticated,
}: {
  onAuthenticated: (user: ApiUser, role?: ApiRole) => void;
}) {
  const bsY = currentBsYear();
  const [step, setStep] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const [school, setSchool] = useState({
    officialName: '',
    shortName: '',
    registrationNumber: '',
    schoolCode: '',
    panNumber: '',
    schoolType: 'Institutional / Private',
    schoolLevel: 'Nursery – Grade 12',
    province: 'Bagmati Province',
    district: 'Kathmandu',
    municipality: '',
    wardNumber: '',
    fullAddress: '',
    phone: '',
    altPhone: '',
    email: '',
    website: '',
    establishedDate: '',
    principalName: '',
    description: '',
    logoUrl: '',
    principalSignatureUrl: '',
    stampUrl: '',
    primaryColor: '#1D4ED8',
    secondaryColor: '#0284C7',
    calendarPreference: 'BS' as 'BS' | 'AD',
    language: 'en' as 'en' | 'ne',
    openingTime: '09:30',
    closingTime: '16:00',
  });

  const [academicYearName, setAcademicYearName] = useState(`${bsY}/${Number(bsY) + 1}`);
  const [academicYearStartDate, setAcademicYearStartDate] = useState(`${bsY}-01-01`);
  const [academicYearEndDate, setAcademicYearEndDate] = useState(`${bsY}-12-30`);
  const [examConfigs, setExamConfigs] = useState<Array<{
    id: string;
    name: string;
    order: number;
    startDateBs: string;
    endDateBs: string;
    resultPublishDateBs: string;
    status: 'Scheduled' | 'Ongoing' | 'Completed' | 'Published';
  }>>([
    { id: 'exam-cfg-1', name: 'First Terminal Examination', order: 1, startDateBs: `${bsY}-03-15`, endDateBs: `${bsY}-03-25`, resultPublishDateBs: `${bsY}-04-05`, status: 'Scheduled' },
    { id: 'exam-cfg-2', name: 'Second Terminal Examination', order: 2, startDateBs: `${bsY}-06-15`, endDateBs: `${bsY}-06-25`, resultPublishDateBs: `${bsY}-07-05`, status: 'Scheduled' },
    { id: 'exam-cfg-3', name: 'Third Terminal Examination', order: 3, startDateBs: `${bsY}-09-15`, endDateBs: `${bsY}-09-25`, resultPublishDateBs: `${bsY}-10-05`, status: 'Scheduled' },
    { id: 'exam-cfg-4', name: 'Final Examination', order: 4, startDateBs: `${bsY}-12-01`, endDateBs: `${bsY}-12-12`, resultPublishDateBs: `${bsY}-12-25`, status: 'Scheduled' },
  ]);
  const [selectedClasses, setSelectedClasses] = useState<string[]>([
    'Nursery', 'LKG', 'UKG', 'Grade 1', 'Grade 2', 'Grade 3', 'Grade 4', 'Grade 5', 'Grade 6', 'Grade 7', 'Grade 8', 'Grade 9', 'Grade 10',
  ]);
  const [defaultTuitionFee, setDefaultTuitionFee] = useState('2500');
  const [defaultAdmissionFee, setDefaultAdmissionFee] = useState('5000');

  const [admin, setAdmin] = useState({
    fullName: '',
    email: '',
    phone: '',
    password: '',
    confirmPassword: '',
    mpin: '',
    confirmMpin: '',
  });

  const steps = [
    { label: 'School Info', icon: Building2 },
    { label: 'Branding', icon: Palette },
    { label: 'Academics & Fees', icon: BookOpen },
    { label: 'Admin Account', icon: ShieldCheck },
  ];

  function toggleClass(name: string) {
    setSelectedClasses((prev) =>
      prev.includes(name) ? prev.filter((c) => c !== name) : [...prev, name],
    );
  }

  function validateStep(): string | null {
    if (step === 0 && school.officialName.trim().length < 2) return 'Enter your official school name.';
    if (step === 2) {
      if (selectedClasses.length === 0) return 'Select at least one class to initialize.';
      if (examConfigs.length === 0) return 'Configure at least one examination for the academic year.';
      if (examConfigs.some((e) => !e.name.trim())) return 'Every examination must have a name.';
    }
    if (step === 3) {
      if (admin.fullName.trim().length < 2) return 'Enter the administrator full name.';
      if (!admin.email.includes('@')) return 'Enter a valid administrator email.';
      if (admin.password.length < 6) return 'Password must be at least 6 characters.';
      if (admin.password !== admin.confirmPassword) return 'Passwords do not match.';
      if (!/^\d{4,6}$/.test(admin.mpin)) return 'Create a 4 to 6 digit numeric MPIN.';
      if (admin.mpin !== admin.confirmMpin) return 'MPIN and confirmation do not match.';
    }
    return null;
  }

  function applyExamCount(countRaw: number) {
    const count = Math.max(1, Math.min(12, Math.floor(countRaw || 1)));
    const defaultLabels = [
      'First Terminal Examination',
      'Second Terminal Examination',
      'Third Terminal Examination',
      'Fourth Terminal Examination',
      'Fifth Terminal Examination',
      'Sixth Terminal Examination',
    ];
    setExamConfigs((prev) => {
      const next = prev.slice(0, count);
      while (next.length < count) {
        const idx = next.length;
        const isLast = idx === count - 1 && count > 1;
        next.push({
          id: `exam-cfg-${Date.now()}-${idx}`,
          name: isLast ? 'Final Examination' : (defaultLabels[idx] || `Examination ${idx + 1}`),
          order: idx + 1,
          startDateBs: '',
          endDateBs: '',
          resultPublishDateBs: '',
          status: 'Scheduled',
        });
      }
      return next.map((e, i) => ({ ...e, order: i + 1 }));
    });
  }

  function moveExam(idx: number, dir: -1 | 1) {
    setExamConfigs((prev) => {
      const target = idx + dir;
      if (target < 0 || target >= prev.length) return prev;
      const copy = [...prev];
      const [item] = copy.splice(idx, 1);
      copy.splice(target, 0, item);
      return copy.map((e, i) => ({ ...e, order: i + 1 }));
    });
  }

  async function finishSetup() {
    const err = validateStep();
    if (err) { setError(err); return; }
    setError('');
    setBusy(true);
    try {
      const res = await apiRequest<{ token: string; user: ApiUser }>('/api/auth/setup', {
        method: 'POST',
        body: JSON.stringify({
          school,
          academicYearName,
          academicYearStartDate,
          academicYearEndDate,
          examConfigs: examConfigs.map((e, i) => ({
            id: e.id,
            name: e.name.trim(),
            order: i + 1,
            startDateBs: e.startDateBs,
            endDateBs: e.endDateBs,
            resultPublishDateBs: e.resultPublishDateBs,
            status: e.status,
          })),
          classes: selectedClasses,
          defaultTuitionFee: Number(defaultTuitionFee || 0),
          defaultAdmissionFee: Number(defaultAdmissionFee || 0),
          admin: {
            fullName: admin.fullName,
            email: admin.email,
            phone: admin.phone,
            password: admin.password,
            mpin: admin.mpin,
          },
        }),
      });
      setAuthToken(res.token);
      onAuthenticated(res.user);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Setup failed.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="min-h-screen grid lg:grid-cols-12 bg-[#F4F7FB]">
      {/* Left Architectural Panel */}
      <div className="hidden lg:flex lg:col-span-4 relative flex-col justify-between overflow-hidden bg-[#0B1F3A] text-white p-10">
        <img
          src={CAMPUS_IMG}
          alt="School campus in Kathmandu valley"
          referrerPolicy="no-referrer"
          className="absolute inset-0 h-full w-full object-cover opacity-35"
        />
        <div className="absolute inset-0 bg-gradient-to-b from-[#0B1F3A]/85 via-[#0B1F3A]/75 to-[#0B1F3A]" />
        <div className="relative z-10 flex items-center gap-3">
          <img
            src={school.logoUrl || CREST_IMG}
            alt="SchoolOS"
            referrerPolicy="no-referrer"
            className="h-11 w-11 rounded-xl bg-white p-1 object-contain"
          />
          <div>
            <p className="font-display font-bold text-lg leading-none">SchoolOS</p>
            <p className="text-xs text-sky-300 mt-1">by Orlixa Labs</p>
          </div>
        </div>

        <div className="relative z-10 space-y-5 my-12">
          <h1 className="text-3xl font-bold font-display leading-tight text-balance">
            Initial School Setup Wizard
          </h1>
          <p className="text-sm text-slate-200 leading-relaxed">
            Configure your school identity, branding, academic calendar, classes, fee structure, and administrator account. Everything stays editable later in Settings.
          </p>

          <div className="space-y-3 pt-4">
            {steps.map((s, idx) => {
              const Icon = s.icon;
              const active = idx === step;
              const done = idx < step;
              return (
                <div
                  key={s.label}
                  className={`flex items-center gap-3 px-3 py-2.5 rounded-xl transition-colors ${active ? 'bg-white/15 text-white' : done ? 'text-sky-200' : 'text-slate-400'}`}
                >
                  <div className={`h-7 w-7 rounded-lg flex items-center justify-center shrink-0 ${done ? 'bg-sky-500 text-white' : active ? 'bg-white text-[#0B1F3A]' : 'bg-white/10'}`}>
                    {done ? <Check className="h-4 w-4" /> : <Icon className="h-4 w-4" />}
                  </div>
                  <span className="text-sm font-medium">{idx + 1}. {s.label}</span>
                </div>
              );
            })}
          </div>
        </div>

        <p className="relative z-10 text-xs text-slate-400">
          Single-School Cloud ERP · NPR · Bikram Sambat &amp; AD
        </p>
      </div>

      {/* Right Wizard Form */}
      <div className="lg:col-span-8 flex items-center justify-center p-4 sm:p-8 lg:p-12">
        <div className="w-full max-w-2xl bg-white border border-slate-200 rounded-2xl p-6 sm:p-8">
          <div className="flex items-center justify-between border-b border-slate-200 pb-4 mb-6">
            <div>
              <p className="text-xs font-medium text-slate-500">Step {step + 1} of {steps.length}</p>
              <h2 className="text-xl font-bold font-display text-slate-900">{steps[step].label}</h2>
            </div>
            <div className="flex gap-1.5 lg:hidden">
              {steps.map((s, idx) => (
                <span key={s.label} className={`h-1.5 w-6 rounded-full ${idx <= step ? 'bg-blue-600' : 'bg-slate-200'}`} />
              ))}
            </div>
          </div>

          {step === 0 && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="sm:col-span-2">
                <Field label="Official School Name" required>
                  <input
                    className={inputCls}
                    placeholder="e.g. Everest Model Secondary School"
                    value={school.officialName}
                    onChange={(e) => setSchool({ ...school, officialName: e.target.value })}
                  />
                </Field>
              </div>
              <Field label="Short Name">
                <input
                  className={inputCls}
                  placeholder="e.g. EMSS"
                  value={school.shortName}
                  onChange={(e) => setSchool({ ...school, shortName: e.target.value })}
                />
              </Field>
              <Field label="School Code / Registration No.">
                <input
                  className={inputCls}
                  placeholder="e.g. REG-2080-112"
                  value={school.schoolCode}
                  onChange={(e) => setSchool({ ...school, schoolCode: e.target.value, registrationNumber: e.target.value })}
                />
              </Field>
              <Field label="School Type">
                <select className={inputCls} value={school.schoolType} onChange={(e) => setSchool({ ...school, schoolType: e.target.value })}>
                  <option>Institutional / Private</option>
                  <option>Community / Public</option>
                  <option>Trust / Guthi</option>
                </select>
              </Field>
              <Field label="School Level">
                <select className={inputCls} value={school.schoolLevel} onChange={(e) => setSchool({ ...school, schoolLevel: e.target.value })}>
                  <option>Nursery – Grade 12</option>
                  <option>Nursery – Grade 10</option>
                  <option>Primary (Grade 1–5)</option>
                  <option>Basic (Grade 1–8)</option>
                  <option>Secondary (Grade 9–12)</option>
                </select>
              </Field>
              <Field label="Province">
                <select className={inputCls} value={school.province} onChange={(e) => setSchool({ ...school, province: e.target.value })}>
                  {NEPAL_PROVINCES.map((p) => <option key={p}>{p}</option>)}
                </select>
              </Field>
              <Field label="District">
                <input className={inputCls} value={school.district} onChange={(e) => setSchool({ ...school, district: e.target.value })} placeholder="Kathmandu" />
              </Field>
              <Field label="Municipality / Rural Mun.">
                <input className={inputCls} value={school.municipality} onChange={(e) => setSchool({ ...school, municipality: e.target.value })} placeholder="Kathmandu Metropolitan City" />
              </Field>
              <Field label="Ward &amp; Full Address">
                <input className={inputCls} value={school.fullAddress} onChange={(e) => setSchool({ ...school, fullAddress: e.target.value })} placeholder="Ward 10, Baneshwor, Kathmandu" />
              </Field>
              <Field label="Phone Number">
                <input className={inputCls} value={school.phone} onChange={(e) => setSchool({ ...school, phone: e.target.value })} placeholder="+977-01-4400000" />
              </Field>
              <Field label="Official Email">
                <input type="email" className={inputCls} value={school.email} onChange={(e) => setSchool({ ...school, email: e.target.value })} placeholder="info@school.edu.np" />
              </Field>
              <Field label="Principal Name">
                <input className={inputCls} value={school.principalName} onChange={(e) => setSchool({ ...school, principalName: e.target.value })} placeholder="Principal full name" />
              </Field>
              <Field label="PAN Number (Optional)">
                <input className={inputCls} value={school.panNumber} onChange={(e) => setSchool({ ...school, panNumber: e.target.value })} placeholder="e.g. 601234567" />
              </Field>
            </div>
          )}

          {step === 1 && (
            <div className="space-y-5">
              <div className="grid sm:grid-cols-2 gap-4">
                <FileUploadField
                  label="School Logo (appears on sidebar & all A4 documents)"
                  value={school.logoUrl}
                  category="logo"
                  onChange={(url) => setSchool({ ...school, logoUrl: url })}
                />
                <FileUploadField
                  label="School Stamp / Official Seal"
                  value={school.stampUrl}
                  category="stamp"
                  onChange={(url) => setSchool({ ...school, stampUrl: url })}
                />
                <FileUploadField
                  label="Principal Signature"
                  value={school.principalSignatureUrl}
                  category="signature"
                  onChange={(url) => setSchool({ ...school, principalSignatureUrl: url })}
                />
                <div className="space-y-3">
                  <Field label="Primary Brand Color">
                    <div className="flex items-center gap-2">
                      <input type="color" value={school.primaryColor} onChange={(e) => setSchool({ ...school, primaryColor: e.target.value })} className="h-9 w-12 rounded border border-slate-200 cursor-pointer" />
                      <input className={`${inputCls} font-mono`} value={school.primaryColor} onChange={(e) => setSchool({ ...school, primaryColor: e.target.value })} />
                    </div>
                  </Field>
                  <Field label="Secondary Accent Color">
                    <div className="flex items-center gap-2">
                      <input type="color" value={school.secondaryColor} onChange={(e) => setSchool({ ...school, secondaryColor: e.target.value })} className="h-9 w-12 rounded border border-slate-200 cursor-pointer" />
                      <input className={`${inputCls} font-mono`} value={school.secondaryColor} onChange={(e) => setSchool({ ...school, secondaryColor: e.target.value })} />
                    </div>
                  </Field>
                </div>
              </div>
              <div className="grid sm:grid-cols-2 gap-4 pt-2 border-t border-slate-100">
                <Field label="Default Calendar Preference">
                  <select className={inputCls} value={school.calendarPreference} onChange={(e) => setSchool({ ...school, calendarPreference: e.target.value as 'BS' | 'AD' })}>
                    <option value="BS">Bikram Sambat (BS) Primary + AD</option>
                    <option value="AD">Gregorian (AD) Primary + BS</option>
                  </select>
                </Field>
                <Field label="Default Display Language">
                  <select className={inputCls} value={school.language} onChange={(e) => setSchool({ ...school, language: e.target.value as 'en' | 'ne' })}>
                    <option value="en">English</option>
                    <option value="ne">नेपाली (Nepali)</option>
                  </select>
                </Field>
              </div>
            </div>
          )}

          {step === 2 && (
            <div className="space-y-5">
              <div className="grid sm:grid-cols-3 gap-3.5">
                <Field label="Academic Year (BS)" required>
                  <input className={inputCls} value={academicYearName} onChange={(e) => setAcademicYearName(e.target.value)} />
                </Field>
                <Field label="Year Start Date (BS)">
                  <input className={`${inputCls} font-mono`} placeholder="2083-01-01" value={academicYearStartDate} onChange={(e) => setAcademicYearStartDate(e.target.value)} />
                </Field>
                <Field label="Year End Date (BS)">
                  <input className={`${inputCls} font-mono`} placeholder="2083-12-30" value={academicYearEndDate} onChange={(e) => setAcademicYearEndDate(e.target.value)} />
                </Field>
                <Field label="Default Monthly Tuition (NPR)">
                  <input type="number" min="0" className={`${inputCls} tabular-nums`} value={defaultTuitionFee} onChange={(e) => setDefaultTuitionFee(e.target.value)} />
                </Field>
                <Field label="Default Admission Fee (NPR)">
                  <input type="number" min="0" className={`${inputCls} tabular-nums`} value={defaultAdmissionFee} onChange={(e) => setDefaultAdmissionFee(e.target.value)} />
                </Field>
                <Field label="Total Examinations (Dynamic)">
                  <input
                    type="number"
                    min="1"
                    max="12"
                    className={`${inputCls} font-mono tabular-nums`}
                    value={examConfigs.length}
                    onChange={(e) => applyExamCount(Number(e.target.value))}
                  />
                </Field>
              </div>

              {/* Dynamic Academic & Examination Configuration */}
              <div className="rounded-xl border border-blue-200 bg-blue-50/40 p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="text-xs font-bold text-slate-900">Academic &amp; Examination Configuration</p>
                    <p className="text-[11px] text-slate-600">
                      Student annual fees automatically split across these {examConfigs.length} examinations.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => applyExamCount(examConfigs.length + 1)}
                    className={btnSecondaryCls}
                  >
                    <Plus className="h-3.5 w-3.5" /> Add Exam
                  </button>
                </div>

                <div className="space-y-2 max-h-60 overflow-y-auto pr-1">
                  {examConfigs.map((ex, idx) => (
                    <div key={ex.id} className="bg-white border border-slate-200 rounded-lg p-2.5 grid sm:grid-cols-12 gap-2 items-center">
                      <div className="sm:col-span-4 flex items-center gap-1.5">
                        <span className="h-6 w-6 rounded bg-blue-100 text-blue-800 text-[11px] font-bold flex items-center justify-center shrink-0 tabular-nums">
                          {idx + 1}
                        </span>
                        <input
                          className={`${inputCls} py-1.5 text-xs`}
                          placeholder="Examination name"
                          value={ex.name}
                          onChange={(e) => {
                            const val = e.target.value;
                            setExamConfigs((prev) => prev.map((x, i) => (i === idx ? { ...x, name: val } : x)));
                          }}
                        />
                      </div>
                      <input
                        className={`${inputCls} sm:col-span-2 py-1.5 text-[11px] font-mono`}
                        placeholder="Start BS"
                        value={ex.startDateBs}
                        onChange={(e) => {
                          const val = e.target.value;
                          setExamConfigs((prev) => prev.map((x, i) => (i === idx ? { ...x, startDateBs: val } : x)));
                        }}
                      />
                      <input
                        className={`${inputCls} sm:col-span-2 py-1.5 text-[11px] font-mono`}
                        placeholder="Result BS"
                        value={ex.resultPublishDateBs}
                        onChange={(e) => {
                          const val = e.target.value;
                          setExamConfigs((prev) => prev.map((x, i) => (i === idx ? { ...x, resultPublishDateBs: val } : x)));
                        }}
                      />
                      <select
                        className={`${inputCls} sm:col-span-2 py-1.5 text-[11px]`}
                        value={ex.status}
                        onChange={(e) => {
                          const val = e.target.value as 'Scheduled' | 'Ongoing' | 'Completed' | 'Published';
                          setExamConfigs((prev) => prev.map((x, i) => (i === idx ? { ...x, status: val } : x)));
                        }}
                      >
                        <option>Scheduled</option>
                        <option>Ongoing</option>
                        <option>Completed</option>
                        <option>Published</option>
                      </select>
                      <div className="sm:col-span-2 flex items-center justify-end gap-0.5">
                        <button type="button" onClick={() => moveExam(idx, -1)} disabled={idx === 0} className="p-1 text-slate-500 hover:bg-slate-100 rounded disabled:opacity-30" title="Move up"><ArrowUp className="h-3.5 w-3.5" /></button>
                        <button type="button" onClick={() => moveExam(idx, 1)} disabled={idx === examConfigs.length - 1} className="p-1 text-slate-500 hover:bg-slate-100 rounded disabled:opacity-30" title="Move down"><ArrowDown className="h-3.5 w-3.5" /></button>
                        <button
                          type="button"
                          onClick={() => setExamConfigs((prev) => prev.length > 1 ? prev.filter((_, i) => i !== idx).map((item, i) => ({ ...item, order: i + 1 })) : prev)}
                          disabled={examConfigs.length <= 1}
                          className="p-1 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded disabled:opacity-30"
                          title="Remove exam"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              <div className="space-y-2">
                <p className="text-xs font-medium text-slate-700">Select Initial Classes (editable later in Academics)</p>
                <div className="grid grid-cols-3 sm:grid-cols-5 gap-2">
                  {CLASS_PRESETS.map((cls) => {
                    const active = selectedClasses.includes(cls);
                    return (
                      <button
                        key={cls}
                        type="button"
                        onClick={() => toggleClass(cls)}
                        className={`px-3 py-2 text-xs font-semibold rounded-lg border transition-colors ${active ? 'bg-blue-50 border-blue-600 text-blue-700' : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'}`}
                      >
                        {cls}
                      </button>
                    );
                  })}
                </div>
                <p className="text-xs text-slate-500">{selectedClasses.length} classes selected. Fee structures can be customized per class anytime.</p>
              </div>
            </div>
          )}

          {step === 3 && (
            <div className="grid sm:grid-cols-2 gap-4">
              <Field label="Admin Full Name" required>
                <input className={inputCls} placeholder="e.g. Rajesh Sharma" value={admin.fullName} onChange={(e) => setAdmin({ ...admin, fullName: e.target.value })} />
              </Field>
              <Field label="Admin Phone">
                <input className={inputCls} placeholder="98XXXXXXXX" value={admin.phone} onChange={(e) => setAdmin({ ...admin, phone: e.target.value })} />
              </Field>
              <div className="sm:col-span-2">
                <Field label="Admin Email (Sign-in ID)" required>
                  <input type="email" className={inputCls} placeholder="admin@yourschool.edu.np" value={admin.email} onChange={(e) => setAdmin({ ...admin, email: e.target.value })} />
                </Field>
              </div>
              <Field label="Password (min. 6 chars)" required>
                <input type="password" className={inputCls} value={admin.password} onChange={(e) => setAdmin({ ...admin, password: e.target.value })} />
              </Field>
              <Field label="Confirm Password" required>
                <input type="password" className={inputCls} value={admin.confirmPassword} onChange={(e) => setAdmin({ ...admin, confirmPassword: e.target.value })} />
              </Field>
              <Field label="Login MPIN (4–6 digits)" required>
                <input
                  type="password"
                  inputMode="numeric"
                  maxLength={6}
                  placeholder="e.g. 1234"
                  className={`${inputCls} font-mono tracking-widest`}
                  value={admin.mpin}
                  onChange={(e) => setAdmin({ ...admin, mpin: e.target.value.replace(/\D/g, '').slice(0, 6) })}
                />
              </Field>
              <Field label="Confirm MPIN" required>
                <input
                  type="password"
                  inputMode="numeric"
                  maxLength={6}
                  placeholder="Repeat MPIN"
                  className={`${inputCls} font-mono tracking-widest`}
                  value={admin.confirmMpin}
                  onChange={(e) => setAdmin({ ...admin, confirmMpin: e.target.value.replace(/\D/g, '').slice(0, 6) })}
                />
              </Field>
              <div className="sm:col-span-2 text-xs text-slate-500 bg-slate-50 border border-slate-200 rounded-lg p-3">
                Completing setup initializes your school profile, Chart of Accounts, document numbering series (INV/RCP/EXP/VCH/TC), roles, and secure scrypt-hashed Super Admin account with mandatory MPIN login.
              </div>
            </div>
          )}

          {error && (
            <div className="mt-4 text-xs text-rose-700 bg-rose-50 border border-rose-200 rounded-lg px-3 py-2.5">
              {error}
            </div>
          )}

          <div className="mt-7 pt-4 border-t border-slate-200 flex items-center justify-between">
            <button
              type="button"
              onClick={() => { setError(''); setStep((s) => Math.max(0, s - 1)); }}
              disabled={step === 0 || busy}
              className={btnSecondaryCls}
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Back
            </button>
            {step < steps.length - 1 ? (
              <button
                type="button"
                onClick={() => {
                  const err = validateStep();
                  if (err) { setError(err); return; }
                  setError('');
                  setStep((s) => s + 1);
                }}
                className={btnPrimaryCls}
              >
                Continue
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            ) : (
              <button type="button" onClick={finishSetup} disabled={busy} className={btnPrimaryCls}>
                <Check className="h-3.5 w-3.5" />
                {busy ? 'Initializing SchoolOS...' : 'Complete Setup & Open Dashboard'}
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
