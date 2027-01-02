import React, { useState } from 'react';
import {
  LayoutDashboard,
  Users,
  UsersRound,
  UserPlus,
  GraduationCap,
  Briefcase,
  BookOpen,
  CalendarCheck,
  Clock,
  FileSpreadsheet,
  Award,
  Wallet,
  Receipt,
  Landmark,
  BadgeDollarSign,
  Library,
  Bus,
  Package,
  IdCard,
  ScrollText,
  Megaphone,
  BarChart3,
  Shield,
  Settings,
  History,
  LogOut,
  PanelLeftOpen,
  PanelLeftClose,
  Menu,
  X,
  Zap,
} from 'lucide-react';
import { t, type Lang } from '../lib/i18n.ts';
import { formatBsReadable, todayKathmanduAd, todayKathmanduBs } from '../lib/bsDate.ts';
import type { ApiRole, ApiSchool, ApiUser, ModuleId } from '../types.ts';

import { SCHOOLOS_LOGO_URL } from './LoadingScreen.tsx';

const CREST_IMG = SCHOOLOS_LOGO_URL;

interface NavGroup {
  label: string;
  items: { id: ModuleId; icon: React.ComponentType<{ className?: string }> }[];
}

const NAV_GROUPS: NavGroup[] = [
  {
    label: 'Overview',
    items: [
      { id: 'dashboard', icon: LayoutDashboard },
      { id: 'communication', icon: Megaphone },
    ],
  },
  {
    label: 'Academics & People',
    items: [
      { id: 'students', icon: Users },
      { id: 'admissions', icon: UserPlus },
      { id: 'families', icon: UsersRound },
      { id: 'teachers', icon: GraduationCap },
      { id: 'staff', icon: Briefcase },
      { id: 'academics', icon: BookOpen },
      { id: 'attendance', icon: CalendarCheck },
      { id: 'timetable', icon: Clock },
      { id: 'examinations', icon: FileSpreadsheet },
      { id: 'results', icon: Award },
    ],
  },
  {
    label: 'Finance & Accounting',
    items: [
      { id: 'quickbill', icon: Zap },
      { id: 'termbills', icon: FileSpreadsheet },
      { id: 'fees', icon: Wallet },
      { id: 'expenses', icon: Receipt },
      { id: 'accounting', icon: Landmark },
      { id: 'payroll', icon: BadgeDollarSign },
    ],
  },
  {
    label: 'Documents & Operations',
    items: [
      { id: 'documents', icon: IdCard },
      { id: 'certificates', icon: ScrollText },
      { id: 'library', icon: Library },
      { id: 'transport', icon: Bus },
      { id: 'inventory', icon: Package },
      { id: 'reports', icon: BarChart3 },
    ],
  },
  {
    label: 'Administration',
    items: [
      { id: 'users', icon: Shield },
      { id: 'settings', icon: Settings },
      { id: 'audit', icon: History },
    ],
  },
];

export function AppShell({
  active,
  onNavigate,
  school,
  user,
  role,
  pendingCount,
  lang,
  calendarPref,
  onToggleLang,
  onToggleCalendar,
  onLogout,
  headerCenter,
  children,
}: {
  active: ModuleId;
  onNavigate: (id: ModuleId) => void;
  school: ApiSchool;
  user: ApiUser;
  role?: ApiRole;
  pendingCount: number;
  lang: Lang;
  calendarPref: 'BS' | 'AD';
  onToggleLang: () => void;
  onToggleCalendar: () => void;
  onLogout: () => void;
  headerCenter?: React.ReactNode;
  children: React.ReactNode;
}) {
  const [expanded, setExpanded] = useState(true);
  const [mobileMoreOpen, setMobileMoreOpen] = useState(false);

  const canSee = (id: ModuleId) => {
    if (!role || role.slug === 'admin') return true;
    return role.modules.includes(id);
  };

  const todayDisplay = calendarPref === 'BS' ? formatBsReadable(todayKathmanduBs(), lang) : todayKathmanduAd();

  const mobileTabs: { id: ModuleId | 'more'; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
    { id: 'dashboard', label: t('home', lang), icon: LayoutDashboard },
    { id: 'students', label: t('students', lang), icon: Users },
    { id: 'attendance', label: t('attendance', lang), icon: CalendarCheck },
    { id: 'fees', label: t('fees', lang), icon: Wallet },
    { id: 'more', label: t('more', lang), icon: Menu },
  ];

  return (
    <div className="min-h-screen flex bg-[#F4F7FB]">
      {/* Desktop & Tablet Floating macOS Dock-Style Sidebar */}
      <aside
        className={`hidden md:flex flex-col shrink-0 fixed left-3 top-3 bottom-3 z-30 rounded-2xl bg-[#0B1F3A] text-slate-200 border border-slate-800/80 shadow-xl transition-[width] duration-200 ease-out no-print ${expanded ? 'w-60' : 'w-[70px]'}`}
      >
        {/* Brand Header */}
        <div className={`flex items-center gap-3 px-3.5 py-4 border-b border-white/10 ${expanded ? 'justify-between' : 'justify-center'}`}>
          <div className="flex items-center gap-2.5 min-w-0">
            <img
              src={school.logoUrl || CREST_IMG}
              alt={school.officialName}
              referrerPolicy="no-referrer"
              className="h-9 w-9 rounded-xl bg-white p-0.5 object-contain shrink-0"
            />
            {expanded && (
              <div className="min-w-0">
                <p className="text-sm font-bold font-display text-white truncate">
                  {school.shortName || school.officialName || 'SchoolOS'}
                </p>
                <p className="text-[11px] text-sky-300 truncate">SchoolOS · Orlixa</p>
              </div>
            )}
          </div>
          {expanded && (
            <button
              type="button"
              onClick={() => setExpanded(false)}
              className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-white/10 transition-colors"
              title="Collapse Dock"
            >
              <PanelLeftClose className="h-4 w-4" />
            </button>
          )}
        </div>

        {!expanded && (
          <button
            type="button"
            onClick={() => setExpanded(true)}
            className="mx-auto mt-2 p-2 rounded-lg text-slate-400 hover:text-white hover:bg-white/10 transition-colors"
            title="Expand Dock"
          >
            <PanelLeftOpen className="h-4 w-4" />
          </button>
        )}

        {/* Scrollable Nav Items */}
        <nav className="flex-1 overflow-y-auto thin-scroll px-2.5 py-3 space-y-4">
          {NAV_GROUPS.map((group) => {
            const visibleItems = group.items.filter((i) => canSee(i.id));
            if (visibleItems.length === 0) return null;
            return (
              <div key={group.label} className="space-y-1">
                {expanded && (
                  <p className="px-2.5 pb-1 text-[11px] font-medium text-slate-400/90">
                    {group.label}
                  </p>
                )}
                {visibleItems.map((item) => {
                  const Icon = item.icon;
                  const isActive = active === item.id;
                  const showCount = item.id === 'expenses' && pendingCount > 0;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => onNavigate(item.id)}
                      title={!expanded ? t(item.id, lang) : undefined}
                      className={`dock-item group relative w-full flex items-center gap-2.5 rounded-xl text-left ${expanded ? 'px-2.5 py-2' : 'justify-center p-2.5'} ${isActive ? 'bg-[var(--school-primary)] text-white shadow-sm' : 'text-slate-300 hover:bg-white/10 hover:text-white'}`}
                    >
                      <Icon className="h-[18px] w-[18px] shrink-0" />
                      {expanded && (
                        <span className="text-[13px] font-medium truncate flex-1">{t(item.id, lang)}</span>
                      )}
                      {expanded && showCount && (
                        <span className="text-[11px] font-mono tabular-nums px-1.5 py-0.5 rounded bg-amber-400/20 text-amber-200">
                          {pendingCount}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            );
          })}
        </nav>

        {/* User Footer */}
        <div className="p-2.5 border-t border-white/10">
          <div className={`flex items-center gap-2.5 p-2 rounded-xl bg-white/5 ${expanded ? '' : 'justify-center'}`}>
            <div className="h-8 w-8 rounded-lg bg-sky-500/25 text-sky-200 flex items-center justify-center text-xs font-bold shrink-0">
              {user.fullName.slice(0, 2).toUpperCase()}
            </div>
            {expanded && (
              <div className="min-w-0 flex-1">
                <p className="text-xs font-semibold text-white truncate">{user.fullName}</p>
                <p className="text-[11px] text-slate-400 truncate">{role?.name || user.roleSlug}</p>
              </div>
            )}
            {expanded && (
              <button
                type="button"
                onClick={onLogout}
                title={t('logout', lang)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-rose-300 hover:bg-white/10 transition-colors"
              >
                <LogOut className="h-4 w-4" />
              </button>
            )}
          </div>
          {!expanded && (
            <button
              type="button"
              onClick={onLogout}
              title={t('logout', lang)}
              className="mt-2 w-full p-2 flex items-center justify-center rounded-lg text-slate-400 hover:text-rose-300 hover:bg-white/10"
            >
              <LogOut className="h-4 w-4" />
            </button>
          )}
        </div>
      </aside>

      {/* Main Content Area */}
      <div className={`flex-1 min-w-0 flex flex-col transition-[margin] duration-200 ease-out ${expanded ? 'md:ml-[264px]' : 'md:ml-[94px]'}`}>
        {/* Top Bar (Clean single-row) */}
        <header className="sticky top-0 z-20 bg-white/90 backdrop-blur-md border-b border-slate-200/80 px-4 sm:px-6 h-14 flex items-center justify-between gap-4 no-print">
          <div className="flex items-center gap-2.5 min-w-0">
            <img
              src={school.logoUrl || CREST_IMG}
              alt={school.officialName}
              referrerPolicy="no-referrer"
              className="h-8 w-8 rounded-lg object-contain border border-slate-200 bg-white p-0.5 md:hidden shrink-0"
            />
            <span className="text-sm font-semibold text-slate-900 truncate whitespace-nowrap">
              {school.officialName}
            </span>
            <span className="hidden sm:inline text-slate-300">/</span>
            <span className="hidden sm:inline text-sm font-medium text-slate-500 whitespace-nowrap">
              {t(active, lang)}
            </span>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {headerCenter}
            <button
              type="button"
              onClick={onToggleCalendar}
              className="hidden sm:inline-flex px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200/80 rounded-lg transition-colors whitespace-nowrap tabular-nums"
              title="Toggle BS / AD date preference"
            >
              {todayDisplay}
            </button>
            <button
              type="button"
              onClick={onToggleLang}
              className="px-2.5 py-1.5 text-xs font-semibold text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap"
            >
              {lang === 'en' ? 'नेपाली' : 'EN'}
            </button>
          </div>
        </header>

        {/* Viewport Content */}
        <main className="flex-1 p-4 sm:p-6 pb-24 md:pb-8 max-w-[1440px] w-full mx-auto">
          {children}
        </main>
      </div>

      {/* Mobile Bottom Navigation Bar */}
      <nav className="md:hidden fixed bottom-0 inset-x-0 z-30 bg-white/95 backdrop-blur-md border-t border-slate-200 px-2 py-1.5 flex items-center justify-around no-print">
        {mobileTabs.map((tab) => {
          const Icon = tab.icon;
          const isActive = tab.id !== 'more' && active === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => {
                if (tab.id === 'more') setMobileMoreOpen(true);
                else onNavigate(tab.id);
              }}
              className={`flex flex-col items-center justify-center gap-0.5 py-1 px-3 rounded-xl min-w-[56px] min-h-[44px] transition-colors ${isActive ? 'text-[var(--school-primary)] bg-blue-50/70' : 'text-slate-500'}`}
            >
              <Icon className="h-5 w-5" />
              <span className="text-[11px] font-medium whitespace-nowrap">{tab.label}</span>
            </button>
          );
        })}
      </nav>

      {/* Mobile More Modules Drawer */}
      {mobileMoreOpen && (
        <div className="md:hidden fixed inset-0 z-50 bg-slate-950/50 flex items-end no-print">
          <div className="w-full max-h-[82vh] bg-white rounded-t-2xl overflow-hidden flex flex-col">
            <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200">
              <div>
                <p className="font-display font-bold text-slate-900">All Modules</p>
                <p className="text-xs text-slate-500">{user.fullName} · {role?.name || user.roleSlug}</p>
              </div>
              <button type="button" onClick={() => setMobileMoreOpen(false)} className="p-2 rounded-lg text-slate-500 hover:bg-slate-100">
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="p-4 overflow-y-auto grid grid-cols-3 gap-2.5">
              {NAV_GROUPS.flatMap((g) => g.items).filter((i) => canSee(i.id)).map((item) => {
                const Icon = item.icon;
                const isActive = active === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      onNavigate(item.id);
                      setMobileMoreOpen(false);
                    }}
                    className={`flex flex-col items-center justify-center gap-1.5 p-3 rounded-xl border text-center min-h-[72px] ${isActive ? 'bg-blue-50 border-blue-600 text-blue-700' : 'bg-slate-50/60 border-slate-200 text-slate-700'}`}
                  >
                    <Icon className="h-5 w-5" />
                    <span className="text-[11px] font-medium leading-tight">{t(item.id, lang)}</span>
                  </button>
                );
              })}
            </div>
            <div className="p-4 border-t border-slate-200">
              <button
                type="button"
                onClick={onLogout}
                className="w-full py-2.5 text-sm font-semibold text-rose-700 bg-rose-50 rounded-xl flex items-center justify-center gap-2"
              >
                <LogOut className="h-4 w-4" />
                {t('logout', lang)}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
