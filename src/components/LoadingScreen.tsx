import { useEffect, useState } from 'react';

export const SCHOOLOS_LOGO_URL = '/src/assets/images/schoolos_brand_logo_1798805681461.jpg';

export function LoadingScreen({
  visible,
  schoolName,
  logoUrl,
  message = 'Preparing your workspace...',
}: {
  visible: boolean;
  schoolName?: string;
  logoUrl?: string;
  message?: string;
}) {
  const [rendered, setRendered] = useState(visible);

  useEffect(() => {
    if (visible) {
      setRendered(true);
      return;
    }
    const timer = window.setTimeout(() => setRendered(false), 380);
    return () => window.clearTimeout(timer);
  }, [visible]);

  if (!rendered) return null;

  return (
    <div
      className={`fixed inset-0 z-[100] flex flex-col items-center justify-center bg-[#0B1F3A] text-white transition-opacity duration-300 ${visible ? 'opacity-100' : 'opacity-0 pointer-events-none'}`}
      role="status"
      aria-live="polite"
      aria-label="Loading SchoolOS"
    >
      {/* Subtle radial glow behind emblem */}
      <div
        className="pointer-events-none absolute inset-0"
        style={{
          background:
            'radial-gradient(circle at 50% 44%, rgba(29, 78, 216, 0.28) 0%, rgba(2, 132, 199, 0.12) 28%, rgba(11, 31, 58, 0) 62%)',
        }}
      />

      <div className="relative z-10 flex flex-col items-center px-6 text-center">
        {/* SchoolOS Brand Icon */}
        <div className="relative mb-6">
          <div className="h-24 w-24 sm:h-28 sm:w-28 rounded-[26px] overflow-hidden border border-sky-400/25 shadow-2xl shadow-blue-950/70 bg-[#0B1F3A] loading-logo-enter">
            <img
              src={logoUrl || SCHOOLOS_LOGO_URL}
              alt={schoolName || 'SchoolOS'}
              referrerPolicy="no-referrer"
              className="h-full w-full object-cover"
            />
          </div>
        </div>

        {/* Brand Wordmark */}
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
        <div className="mt-8 w-52 sm:w-60 h-1 rounded-full bg-white/10 overflow-hidden">
          <div className="h-full rounded-full bg-gradient-to-r from-blue-500 via-sky-400 to-cyan-300 loading-progress-bar" />
        </div>

        <p className="mt-3 text-xs text-slate-400">{message}</p>
      </div>
    </div>
  );
}
