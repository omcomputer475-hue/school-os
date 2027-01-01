import React, { useMemo } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  UserPlus,
  CalendarCheck,
  Wallet,
  Receipt,
  ScrollText,
  Megaphone,
  Award,
  ArrowRight,
} from 'lucide-react';
import { PageHeader, StatCard, StatusText } from '../ui/Primitives.tsx';
import { formatNPR, formatBsReadable } from '../../lib/bsDate.ts';
import type { BootstrapData, ModuleId } from '../../types.ts';

export function DashboardView({
  data,
  onNavigate,
}: {
  data: BootstrapData;
  onNavigate: (id: ModuleId) => void;
}) {
  const { metrics } = data;
  const attendancePct = metrics.todayAttendanceTotal > 0
    ? `${Math.round((metrics.todayPresent / metrics.todayAttendanceTotal) * 100)}%`
    : 'Not taken';

  const classDistribution = useMemo(() => {
    return data.classes.map((c) => ({
      name: c.name.replace('Grade ', 'G'),
      students: data.students.filter((s) => s.classId === c.id && s.status === 'Active').length,
    }));
  }, [data.classes, data.students]);

  const financeSummary = useMemo(() => [
    { name: 'Billed', amount: metrics.totalBilled },
    { name: 'Collected', amount: metrics.totalCollected },
    { name: 'Outstanding', amount: metrics.totalOutstanding },
    { name: 'Expenses', amount: metrics.totalExpenses },
  ], [metrics]);

  const recentPayments = data.feePayments.slice(0, 5);
  const recentNotices = data.notices.slice(0, 4);

  const quickActions: { label: string; module: ModuleId; icon: React.ComponentType<{ className?: string }> }[] = [
    { label: 'Admit Student', module: 'admissions', icon: UserPlus },
    { label: 'Take Attendance', module: 'attendance', icon: CalendarCheck },
    { label: 'Receive Fee', module: 'fees', icon: Wallet },
    { label: 'Add Expense', module: 'expenses', icon: Receipt },
    { label: 'Issue TC', module: 'certificates', icon: ScrollText },
    { label: 'Results', module: 'results', icon: Award },
    { label: 'Post Notice', module: 'communication', icon: Megaphone },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title={`Welcome back — ${data.school.shortName || data.school.officialName}`}
        subtitle={`${data.academicYears[0]?.name || ''} Academic Session · ${data.school.province}, ${data.school.district}`}
        actions={
          <button
            type="button"
            onClick={() => onNavigate('reports')}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[var(--school-primary)] rounded-lg hover:opacity-92 transition-opacity"
          >
            View Reports
            <ArrowRight className="h-3.5 w-3.5" />
          </button>
        }
      />

      {/* Quick Actions Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2.5">
        {quickActions.map((qa) => {
          const Icon = qa.icon;
          return (
            <button
              key={qa.label}
              type="button"
              onClick={() => onNavigate(qa.module)}
              className="flex items-center gap-2 px-3 py-2.5 bg-white border border-slate-200/90 rounded-xl text-xs font-semibold text-slate-700 hover:border-[var(--school-primary)] hover:text-[var(--school-primary)] transition-colors whitespace-nowrap"
            >
              <Icon className="h-4 w-4 shrink-0" />
              <span className="truncate">{qa.label}</span>
            </button>
          );
        })}
      </div>

      {/* Primary KPI Grid */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5 sm:gap-4">
        <StatCard
          label="Active Students"
          value={String(metrics.activeStudents)}
          subtext={`${metrics.totalClasses} classes · ${metrics.totalStudents} total records`}
          tone="brand"
        />
        <StatCard
          label="Teachers & Staff"
          value={String(metrics.totalTeachers + metrics.totalStaff)}
          subtext={`${metrics.totalTeachers} teachers · ${metrics.totalStaff} staff`}
        />
        <StatCard
          label="Today's Attendance"
          value={attendancePct}
          subtext={metrics.todayAttendanceTotal > 0 ? `${metrics.todayPresent} of ${metrics.todayAttendanceTotal} marked present` : 'No entries saved today'}
          tone={metrics.todayAttendanceTotal > 0 ? 'positive' : 'default'}
        />
        <StatCard
          label="Pending Approvals"
          value={String(metrics.pendingApprovals)}
          subtext="Expenses & leave requests"
          tone={metrics.pendingApprovals > 0 ? 'warning' : 'default'}
        />
      </div>

      {/* Financial KPI Grid */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5 sm:gap-4">
        <StatCard
          label="Fee Collected"
          value={formatNPR(metrics.totalCollected)}
          subtext={`Today: ${formatNPR(metrics.todayCollection)}`}
          tone="positive"
        />
        <StatCard
          label="Outstanding Fees"
          value={formatNPR(metrics.totalOutstanding)}
          subtext={`Total Billed: ${formatNPR(metrics.totalBilled)}`}
          tone={metrics.totalOutstanding > 0 ? 'danger' : 'default'}
        />
        <StatCard
          label="Approved Expenses"
          value={formatNPR(metrics.totalExpenses)}
          subtext="Posted to double-entry ledger"
        />
        <StatCard
          label="Cash & Bank Balance"
          value={formatNPR(metrics.cashBalance + metrics.bankBalance)}
          subtext={`Cash ${formatNPR(metrics.cashBalance)}`}
          tone="brand"
        />
      </div>

      {/* Charts Section */}
      <div className="grid lg:grid-cols-12 gap-5">
        <div className="lg:col-span-7 bg-white border border-slate-200/90 rounded-xl p-5">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-sm font-bold text-slate-900 font-display">Enrollment by Class</h2>
            <span className="text-xs text-slate-500 tabular-nums">{metrics.activeStudents} active</span>
          </div>
          {classDistribution.length > 0 ? (
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={classDistribution}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                  <XAxis dataKey="name" tick={{ fontSize: 11, fill: '#64748B' }} axisLine={false} tickLine={false} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#64748B' }} axisLine={false} tickLine={false} />
                  <Tooltip
                    contentStyle={{ borderRadius: 10, border: '1px solid #E2E8F0', fontSize: 12 }}
                  />
                  <Bar dataKey="students" fill={data.school.primaryColor || '#1D4ED8'} radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <p className="text-sm text-slate-500 py-16 text-center">Create classes in Academics to view enrollment distribution.</p>
          )}
        </div>

        <div className="lg:col-span-5 bg-white border border-slate-200/90 rounded-xl p-5">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-sm font-bold text-slate-900 font-display">Financial Overview (NPR)</h2>
            <button type="button" onClick={() => onNavigate('accounting')} className="text-xs font-semibold text-[var(--school-primary)] hover:underline">
              Ledger
            </button>
          </div>
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={financeSummary}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                <XAxis dataKey="name" tick={{ fontSize: 11, fill: '#64748B' }} axisLine={false} tickLine={false} />
                <YAxis tick={{ fontSize: 11, fill: '#64748B' }} axisLine={false} tickLine={false} />
                <Tooltip
                  formatter={(v) => formatNPR(Number(v))}
                  contentStyle={{ borderRadius: 10, border: '1px solid #E2E8F0', fontSize: 12 }}
                />
                <Bar dataKey="amount" fill={data.school.secondaryColor || '#0284C7'} radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Bottom Split: Recent Payments & Notices */}
      <div className="grid lg:grid-cols-12 gap-5">
        <div className="lg:col-span-7 bg-white border border-slate-200/90 rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
            <h2 className="text-sm font-bold text-slate-900 font-display">Recent Fee Receipts</h2>
            <button type="button" onClick={() => onNavigate('fees')} className="text-xs font-semibold text-[var(--school-primary)] hover:underline">
              Open Fees
            </button>
          </div>
          {recentPayments.length === 0 ? (
            <p className="px-5 py-8 text-sm text-slate-500">No payments recorded yet.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-slate-50 text-xs text-slate-500">
                  <tr>
                    <th className="text-left px-5 py-2.5 font-medium">Receipt</th>
                    <th className="text-left px-4 py-2.5 font-medium">Student</th>
                    <th className="text-left px-4 py-2.5 font-medium">Method</th>
                    <th className="text-right px-5 py-2.5 font-medium">Amount</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {recentPayments.map((p) => {
                    const st = data.students.find((s) => s.id === p.studentId);
                    return (
                      <tr key={p.id} className="hover:bg-slate-50/70">
                        <td className="px-5 py-3 font-mono text-xs text-slate-700">{p.receiptNumber}</td>
                        <td className="px-4 py-3 font-medium text-slate-900">{st?.fullName || 'Student'}</td>
                        <td className="px-4 py-3"><StatusText status={p.paymentMethod} /></td>
                        <td className="px-5 py-3 text-right font-mono text-xs font-semibold tabular-nums text-emerald-700">
                          {formatNPR(p.amount)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <div className="lg:col-span-5 bg-white border border-slate-200/90 rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
            <h2 className="text-sm font-bold text-slate-900 font-display">Recent Notices</h2>
            <button type="button" onClick={() => onNavigate('communication')} className="text-xs font-semibold text-[var(--school-primary)] hover:underline">
              All Notices
            </button>
          </div>
          {recentNotices.length === 0 ? (
            <p className="px-5 py-8 text-sm text-slate-500">No notices published yet.</p>
          ) : (
            <div className="divide-y divide-slate-100">
              {recentNotices.map((n) => (
                <div key={n.id} className="px-5 py-3.5">
                  <p className="text-sm font-semibold text-slate-900">{n.title}</p>
                  <p className="text-xs text-slate-500 mt-0.5 line-clamp-2">{n.body}</p>
                  <p className="text-[11px] text-slate-400 mt-1">
                    {n.audience} · {formatBsReadable(n.publishDateBs)}
                  </p>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
