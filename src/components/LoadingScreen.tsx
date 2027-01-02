import { useEffect, useState } from 'react';
import { ArrowRight, CalendarDays, FileSpreadsheet, Printer } from 'lucide-react';
import schoolOsLogo from '../assets/images/schoolos_brand_logo_1798805681461.jpg';

export const SCHOOLOS_LOGO_URL = schoolOsLogo;

const BOOT_MESSAGES = [
  'Initializing SchoolOS...',
  'Loading Nepali BS calendar engine...',
  'Preparing fee billing & term ledgers...',
  'Configuring accounting & payroll core...',
  'Ready to launch your school workspace...',
];

export function LoadingScreen({
  visible,
  schoolName,
  logoUrl,
  message = 'Preparing your workspace...',
  durationMs,
  onGetStarted,
  ready = true,
  setupCompleted = false,
}: {
  visible: boolean;
  schoolName?: string;
  logoUrl?: string;
  message?: string;
  /** When set (e.g. 10000), runs a timed progress bar and transitions to Welcome + Get Started screen */
  durationMs?: number;
  onGetStarted?: () => void;
  ready?: boolean;
  setupCompleted?: boolean;
}) {
  const isWelcomeFlow = Boolean(durationMs && onGetStarted);
  const [rendered, setRendered] = useState(visible);
  const [progress, setProgress] = useState(0);
  const [phase, setPhase] = useState<'loading' | 'welcome'>('loading');

  useEffect(() => {
    if (visible) {
      setRendered(true);
      return;
    }
    const timer = window.setTimeout(() => setRendered(false), 380);
    return () => window.clearTimeout(timer);
  }, [visible]);

  useEffect(() => {
    if (!isWelcomeFlow || !durationMs) return;
    setPhase('loading');
    setProgress(0);
    const start = performance.now();
    let rafId = 0;

    const tick = (now: number) => {
      const elapsed = now - start;
      const pct = Math.min(100, (elapsed / durationMs) * 100);
      setProgress(pct);
      if (pct < 100) {
        rafId = window.requestAnimationFrame(tick);
      } else {
        setPhase('welcome');
      }
    };

    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
  }, [isWelcomeFlow, durationMs]);

  if (!rendered) return null;

  const roundedPct = Math.round(progress);
  const msgIdx = Math.min(
    BOOT_MESSAGES.length - 1,
    Math.floor((progress / 100) * BOOT_MESSAGES.length),
  );
  const activeMessage = isWelcomeFlow ? BOOT_MESSAGES[msgIdx] : message;

  return (
    <div
      className={`fixed inset-0 z-[100] flex flex-col items-center justify-center bg-[#0B1F3A] text-white transition-opacity duration-400 ${visible ? 'opacity-100' : 'opacity-0 pointer-events-none'}`}
      role={phase === 'welcome' ? 'dialog' : 'status'}
      aria-live="polite"
      aria-label={phase === 'welcome' ? 'Welcome to SchoolOS' : 'Loading SchoolOS'}
    >
      {/* Subtle layered atmospheric background */}
      <div
        className="pointer-events-none absolute inset-0"
        style={{
          background:
            'radial-gradient(circle at 50% 38%, rgba(29, 78, 216, 0.34) 0%, rgba(2, 132, 199, 0.14) 30%, rgba(11, 31, 58, 0) 64%)',
        }}
      />
      <div
        className="pointer-events-none absolute inset-0 opacity-[0.04]"
        style={{
          backgroundImage:
            'linear-gradient(to right, #93C5FD 1px, transparent 1px), linear-gradient(to bottom, #93C5FD 1px, transparent 1px)',
          backgroundSize: '48px 48px',
        }}
      />

      <div className="relative z-10 flex flex-col items-center px-6 text-center max-w-xl w-full">
        {/* SchoolOS Brand Icon with subtle ambient ring */}
        <div className="relative mb-6">
          <div className="absolute -inset-3 rounded-[34px] border border-sky-400/25 loading-pulse-ring pointer-events-none" />
          <div className="relative h-24 w-24 sm:h-28 sm:w-28 rounded-[26px] overflow-hidden border border-sky-300/30 shadow-2xl shadow-blue-950/80 bg-[#0B1F3A] loading-logo-enter">
            <img
              src={SCHOOLOS_LOGO_URL}
              alt="SchoolOS"
              referrerPolicy="no-referrer"
              className="h-full w-full object-cover"
            />
          </div>
        </div>

        {isWelcomeFlow && phase === 'welcome' ? (
          <div className="welcome-fade-up flex flex-col items-center w-full">
            <h1 className="text-3xl sm:text-5xl font-bold font-display tracking-tight text-white">
              Welcome to SchoolOS
            </h1>
            <p className="mt-2.5 text-sm sm:text-base text-sky-200/85 max-w-md leading-relaxed">
              {schoolName && schoolName !== 'SchoolOS'
                ? `${schoolName} · Complete school accounting, billing & Nepali BS calendar system.`
                : 'Complete school management, accounting, term billing & Nepali BS calendar system.'}
            </p>

            {/* Minimal clean feature highlights */}
            <div className="mt-8 grid grid-cols-1 sm:grid-cols-3 gap-4 w-full border-y border-white/10 py-4 text-xs text-slate-200/90">
              <div className="flex items-center justify-center gap-2">
                <FileSpreadsheet className="h-4 w-4 text-sky-300 shrink-0" />
                <span>Smart Billing &amp; Ledgers</span>
              </div>
              <div className="flex items-center justify-center gap-2">
                <CalendarDays className="h-4 w-4 text-sky-300 shrink-0" />
                <span>Nepali BS Calendar</span>
              </div>
              <div className="flex items-center justify-center gap-2">
                <Printer className="h-4 w-4 text-sky-300 shrink-0" />
                <span>A4 Ready-to-Print</span>
              </div>
            </div>

            <button
              type="button"
              disabled={!ready}
              onClick={onGetStarted}
              className="mt-8 inline-flex items-center justify-center gap-2.5 px-8 py-3.5 rounded-xl bg-gradient-to-r from-blue-600 to-sky-500 hover:from-blue-500 hover:to-sky-400 active:scale-[0.98] text-white text-sm font-bold tracking-wide shadow-lg shadow-blue-950/60 transition-all cursor-pointer disabled:opacity-60 disabled:cursor-wait"
            >
              <span>{ready ? 'Get Started' : 'Connecting...'}</span>
              <ArrowRight className="h-4 w-4" />
            </button>

            <p className="mt-3 text-[11px] text-slate-400">
              {setupCompleted ? 'Proceed to administrator sign in' : 'Proceed to school initial setup'}
            </p>
          </div>
        ) : (
          <div className="flex flex-col items-center w-full">
            <h1 className="text-3xl sm:text-4xl font-bold font-display tracking-tight text-white">
              SchoolOS
            </h1>
            <p className="mt-1.5 text-xs font-medium tracking-wider text-sky-300/90">
              by Orlixa Labs
            </p>

            {schoolName && schoolName !== 'SchoolOS' && (
              <p className="mt-3 text-sm font-medium text-slate-200 max-w-xs truncate">
                {schoolName}
              </p>
            )}

            {/* Smooth Progress Bar */}
            {isWelcomeFlow ? (
              <div className="mt-8 w-full max-w-xs space-y-2.5">
                <div className="h-1.5 w-full rounded-full bg-white/10 overflow-hidden">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-blue-500 via-sky-400 to-cyan-300 transition-[width] duration-100 ease-linear"
                    style={{ width: `${roundedPct}%` }}
                  />
                </div>
                <div className="flex items-center justify-between text-[11px]">
                  <span className="text-slate-300/90 truncate pr-2">{activeMessage}</span>
                  <span className="font-mono font-semibold text-sky-300 tabular-nums shrink-0">
                    {roundedPct}%
                  </span>
                </div>
              </div>
            ) : (
              <>
                <div className="mt-8 w-52 sm:w-60 h-1 rounded-full bg-white/10 overflow-hidden">
                  <div className="h-full rounded-full bg-gradient-to-r from-blue-500 via-sky-400 to-cyan-300 loading-progress-bar" />
                </div>
                <p className="mt-3 text-xs text-slate-400">{activeMessage}</p>
              </>
            )}
          </div>
        )}
      </div>

      {/* Subtle footer credit */}
      <div className="absolute bottom-6 left-0 right-0 text-center text-[11px] text-slate-400/80">
        Developed by <span className="text-slate-300 font-medium">Orlixa Labs</span>
      </div>
    </div>
  );
}
