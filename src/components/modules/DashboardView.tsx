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
  UsersRound,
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
  const currentAy = data.academicYears.find((a) => a.isCurrent) || data.academicYears[0];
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
    { name: 'Annual Fees', amount: metrics.totalAnnualFees || metrics.totalBilled },
    { name: 'Collected', amount: metrics.totalCollected },
    { name: 'Due', amount: metrics.totalOutstanding },
    { name: 'Other Inc', amount: metrics.totalOtherIncome || 0 },
    { name: 'Expenses', amount: metrics.totalExpenses },
    { name: 'Salary Paid', amount: metrics.totalSalaryPaid || 0 },
  ], [metrics]);

  const examCollection = useMemo(() => {
    const cfgs = currentAy?.examConfigs || [];
    if (cfgs.length === 0) return [];
    return [...cfgs].sort((a, b) => a.order - b.order).map((cfg) => {
      const collected = data.feePayments
        .filter((p) => !p.isRefund && !p.isReversed && (p.examinationId === cfg.id || p.examName === cfg.name))
        .reduce((s, p) => s + p.amount, 0);
      const expected = (data.studentFeePlans || [])
        .filter((p) => p.academicYearId === currentAy?.id)
        .flatMap((p) => p.installments)
        .filter((i) => i.examConfigId === cfg.id)
        .reduce((s, i) => s + i.amount, 0);
      return { name: cfg.name, status: cfg.status, collected, expected };
    });
  }, [currentAy, data.feePayments, data.studentFeePlans]);

  // Unified recent financial transactions from real DB records
  const recentTransactions = useMemo(() => {
    const items: Array<{ id: string; date: string; ref: string; type: string; label: string; amount: number; isInflow: boolean; target: ModuleId }> = [];
    for (const p of data.feePayments.slice(0, 6)) {
      if (p.isReversed) continue;
      const st = data.students.find((s) => s.id === p.studentId);
      items.push({
        id: `fee-${p.id}`,
        date: p.paymentDateBs,
        ref: p.receiptNumber,
        type: p.isRefund ? 'Fee Reversal' : 'Fee Receipt',
        label: st?.fullName || 'Student',
        amount: p.amount,
        isInflow: !p.isRefund,
        target: 'fees',
      });
    }
    for (const sal of (data.teacherSalaryLedger || []).filter((s) => s.entryType === 'SALARY_PAYMENT' || s.entryType === 'ADVANCE').slice(0, 4)) {
      const t = data.staff.find((m) => m.id === sal.staffId);
      items.push({
        id: `sal-${sal.id}`,
        date: sal.entryDateBs,
        ref: sal.voucherNumber || 'SAL',
        type: sal.entryType === 'ADVANCE' ? 'Salary Advance' : 'Salary Paid',
        label: t?.fullName || 'Employee',
        amount: sal.debit,
        isInflow: false,
        target: 'payroll',
      });
    }
    for (const inc of (data.otherIncomes || []).slice(0, 4)) {
      items.push({
        id: `inc-${inc.id}`,
        date: inc.incomeDateBs,
        ref: inc.incomeNumber,
        type: 'Other Income',
        label: inc.title,
        amount: inc.amount,
        isInflow: true,
        target: 'accounting',
      });
    }
    for (const ex of data.expenses.filter((e) => e.approvalStatus === 'Approved').slice(0, 4)) {
      items.push({
        id: `exp-${ex.id}`,
        date: ex.expenseDateBs,
        ref: ex.expenseNumber,
        type: 'Expense',
        label: ex.title,
        amount: ex.amount,
        isInflow: false,
        target: 'expenses',
      });
    }
    return items.slice(0, 8);
  }, [data.feePayments, data.teacherSalaryLedger, data.otherIncomes, data.expenses, data.students, data.staff]);

  const recentNotices = data.notices.slice(0, 4);

  const quickActions: { label: string; module: ModuleId; icon: React.ComponentType<{ className?: string }> }[] = [
    { label: 'Admit Student', module: 'admissions', icon: UserPlus },
    { label: 'Families', module: 'families', icon: UsersRound },
    { label: 'Take Attendance', module: 'attendance', icon: CalendarCheck },
    { label: 'Receive Fee', module: 'fees', icon: Wallet },
    { label: 'Add Expense', module: 'expenses', icon: Receipt },
    { label: 'Issue TC', module: 'certificates', icon: ScrollText },
    { label: 'Results', module: 'results', icon: Award },
    { label: 'Post Notice', module: 'communication', icon: Megaphone },
  ];

  const financialCards: Array<{
    label: string;
    value: string;
    subtext: string;
    tone?: 'default' | 'brand' | 'positive' | 'warning' | 'danger';
    target: ModuleId;
  }> = [
    {
      label: '1. Total Annual Student Fees',
      value: formatNPR(metrics.totalAnnualFees || metrics.totalBilled),
      subtext: `Total Billed: ${formatNPR(metrics.totalBilled)}`,
      tone: 'brand',
      target: 'fees',
    },
    {
      label: '2. Total Fee Collection',
      value: formatNPR(metrics.totalCollected),
      subtext: `Today: ${formatNPR(metrics.todayCollection)}`,
      tone: 'positive',
      target: 'fees',
    },
    {
      label: '3. Total Student Due',
      value: formatNPR(metrics.totalOutstanding),
      subtext: `${data.students.filter((s) => s.balance > 0).length} students pending`,
      tone: metrics.totalOutstanding > 0 ? 'danger' : 'default',
      target: 'fees',
    },
    {
      label: '4. Current Exam Collection',
      value: formatNPR(metrics.currentExamCollection || 0),
      subtext: `${currentAy?.examConfigs?.[0]?.name || 'Active session'}`,
      tone: 'brand',
      target: 'fees',
    },
    {
      label: '5. Teacher Salary Payable',
      value: formatNPR(metrics.totalSalaryPayable || 0),
      subtext: `${metrics.totalTeachers + metrics.totalStaff} staff profiles`,
      tone: (metrics.totalSalaryPayable || 0) > 0 ? 'warning' : 'default',
      target: 'teachers',
    },
    {
      label: '6. Teacher Salary Paid',
      value: formatNPR(metrics.totalSalaryPaid || 0),
      subtext: 'Disbursed & posted to GL',
      tone: 'default',
      target: 'payroll',
    },
    {
      label: '7. Other School Income',
      value: formatNPR(metrics.totalOtherIncome || 0),
      subtext: `${(data.otherIncomes || []).length} entries`,
      tone: 'positive',
      target: 'accounting',
    },
    {
      label: '8. Total School Expenses',
      value: formatNPR(metrics.totalExpenses),
      subtext: 'Approved & posted',
      tone: 'danger',
      target: 'expenses',
    },
    {
      label: '9. Cash Balance',
      value: formatNPR(metrics.cashBalance),
      subtext: 'Cash in Hand (1001)',
      tone: 'positive',
      target: 'accounting',
    },
    {
      label: '10. Bank Balance',
      value: formatNPR(metrics.bankBalance),
      subtext: 'Bank Account (1010)',
      tone: 'brand',
      target: 'accounting',
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title={`Welcome back — ${data.school.shortName || data.school.officialName}`}
        subtitle={`${currentAy?.name || ''} Academic Session · ${data.school.province}, ${data.school.district}`}
        actions={
          <button
            type="button"
            onClick={() => onNavigate('reports')}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[var(--school-primary)] rounded-lg hover:opacity-92 transition-opacity"
          >
            View Financial Reports
            <ArrowRight className="h-3.5 w-3.5" />
          </button>
        }
      />

      {/* Quick Actions Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-2.5">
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

      {/* Primary Operational KPI Row */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        <button type="button" onClick={() => onNavigate('students')} className="text-left">
          <StatCard label="Active Students" value={String(metrics.activeStudents)} subtext={`${metrics.totalClasses} classes · ${metrics.totalStudents} total`} tone="brand" />
        </button>
        <button type="button" onClick={() => onNavigate('teachers')} className="text-left">
          <StatCard label="Teachers & Staff" value={String(metrics.totalTeachers + metrics.totalStaff)} subtext={`${metrics.totalTeachers} teachers · ${metrics.totalStaff} staff`} />
        </button>
        <button type="button" onClick={() => onNavigate('attendance')} className="text-left">
          <StatCard label="Today's Attendance" value={attendancePct} subtext={metrics.todayAttendanceTotal > 0 ? `${metrics.todayPresent} / ${metrics.todayAttendanceTotal} present` : 'No entries today'} tone={metrics.todayAttendanceTotal > 0 ? 'positive' : 'default'} />
        </button>
        <button type="button" onClick={() => onNavigate('expenses')} className="text-left">
          <StatCard label="Pending Approvals" value={String(metrics.pendingApprovals)} subtext="Expenses & leave requests" tone={metrics.pendingApprovals > 0 ? 'warning' : 'default'} />
        </button>
      </div>

      {/* 10 Clickable Financial Summary Cards */}
      <div className="space-y-2.5">
        <div className="flex items-center justify-between">
          <h2 className="text-xs font-bold uppercase tracking-wider text-slate-500">Accounting &amp; Financial Summary (Click any card)</h2>
          <button type="button" onClick={() => onNavigate('accounting')} className="text-xs font-semibold text-[var(--school-primary)] hover:underline">Open Cash Book →</button>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
          {financialCards.map((c) => (
            <button
              key={c.label}
              type="button"
              onClick={() => onNavigate(c.target)}
              className="text-left rounded-xl transition-transform hover:-translate-y-0.5 focus:outline-none focus:ring-2 focus:ring-[var(--school-primary)]/30"
            >
              <StatCard label={c.label} value={c.value} subtext={c.subtext} tone={c.tone} />
            </button>
          ))}
        </div>
      </div>

      {/* Examination-wise Collection Summary */}
      {examCollection.length > 0 && (
        <div className="bg-white border border-slate-200/90 rounded-xl p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold text-slate-900 font-display">Examination-wise Fee Collection ({currentAy?.name})</h2>
            <button type="button" onClick={() => onNavigate('fees')} className="text-xs font-semibold text-[var(--school-primary)] hover:underline">View Fee Ledger</button>
          </div>
          <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3">
            {examCollection.map((ec) => {
              const pct = ec.expected > 0 ? Math.min(100, Math.round((ec.collected / ec.expected) * 100)) : 0;
              return (
                <div key={ec.name} className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-xs font-bold text-slate-900 truncate">{ec.name}</p>
                    <StatusText status={ec.status} />
                  </div>
                  <p className="font-mono text-sm font-bold text-emerald-700 tabular-nums">{formatNPR(ec.collected)}</p>
                  <p className="text-[11px] text-slate-500">Expected: <span className="font-mono">{formatNPR(ec.expected)}</span> ({pct}%)</p>
                  <div className="h-1.5 rounded-full bg-slate-200 overflow-hidden">
                    <div className="h-full bg-emerald-600 rounded-full" style={{ width: `${pct}%` }} />
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Charts Section */}
      <div className="grid lg:grid-cols-12 gap-5">
        <div className="lg:col-span-6 bg-white border border-slate-200/90 rounded-xl p-5">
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
                  <Tooltip contentStyle={{ borderRadius: 10, border: '1px solid #E2E8F0', fontSize: 12 }} />
                  <Bar dataKey="students" fill={data.school.primaryColor || '#1D4ED8'} radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <p className="text-sm text-slate-500 py-16 text-center">Create classes in Academics to view enrollment distribution.</p>
          )}
        </div>

        <div className="lg:col-span-6 bg-white border border-slate-200/90 rounded-xl p-5">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-sm font-bold text-slate-900 font-display">Financial Overview (NPR)</h2>
            <button type="button" onClick={() => onNavigate('accounting')} className="text-xs font-semibold text-[var(--school-primary)] hover:underline">Ledger</button>
          </div>
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={financeSummary}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                <XAxis dataKey="name" tick={{ fontSize: 11, fill: '#64748B' }} axisLine={false} tickLine={false} />
                <YAxis tick={{ fontSize: 11, fill: '#64748B' }} axisLine={false} tickLine={false} />
                <Tooltip formatter={(v) => formatNPR(Number(v))} contentStyle={{ borderRadius: 10, border: '1px solid #E2E8F0', fontSize: 12 }} />
                <Bar dataKey="amount" fill={data.school.secondaryColor || '#0284C7'} radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Bottom Split: Recent Financial Transactions & Notices */}
      <div className="grid lg:grid-cols-12 gap-5">
        <div className="lg:col-span-7 bg-white border border-slate-200/90 rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
            <h2 className="text-sm font-bold text-slate-900 font-display">Recent Financial Transactions</h2>
            <button type="button" onClick={() => onNavigate('accounting')} className="text-xs font-semibold text-[var(--school-primary)] hover:underline">Cash Book</button>
          </div>
          {recentTransactions.length === 0 ? (
            <p className="px-5 py-8 text-sm text-slate-500">No financial transactions recorded yet.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead className="bg-slate-50 text-slate-500">
                  <tr>
                    <th className="text-left px-4 py-2.5 font-medium">Date</th>
                    <th className="text-left px-3 py-2.5 font-medium">Ref #</th>
                    <th className="text-left px-3 py-2.5 font-medium">Type</th>
                    <th className="text-left px-3 py-2.5 font-medium">Particulars</th>
                    <th className="text-right px-4 py-2.5 font-medium">Amount</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {recentTransactions.map((tx) => (
                    <tr key={tx.id} className="hover:bg-slate-50/70 cursor-pointer" onClick={() => onNavigate(tx.target)}>
                      <td className="px-4 py-2.5 font-mono text-slate-500">{tx.date}</td>
                      <td className="px-3 py-2.5 font-mono text-slate-700">{tx.ref}</td>
                      <td className="px-3 py-2.5 text-slate-600">{tx.type}</td>
                      <td className="px-3 py-2.5 font-medium text-slate-900">{tx.label}</td>
                      <td className={`px-4 py-2.5 text-right font-mono font-semibold tabular-nums ${tx.isInflow ? 'text-emerald-700' : 'text-rose-700'}`}>
                        {tx.isInflow ? '+' : '-'} {formatNPR(tx.amount)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <div className="lg:col-span-5 bg-white border border-slate-200/90 rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
            <h2 className="text-sm font-bold text-slate-900 font-display">Recent Notices</h2>
            <button type="button" onClick={() => onNavigate('communication')} className="text-xs font-semibold text-[var(--school-primary)] hover:underline">All Notices</button>
          </div>
          {recentNotices.length === 0 ? (
            <p className="px-5 py-8 text-sm text-slate-500">No notices published yet.</p>
          ) : (
            <div className="divide-y divide-slate-100">
              {recentNotices.map((n) => (
                <div key={n.id} className="px-5 py-3.5">
                  <p className="text-sm font-semibold text-slate-900">{n.title}</p>
                  <p className="text-xs text-slate-500 mt-0.5 line-clamp-2">{n.body}</p>
                  <p className="text-[11px] text-slate-400 mt-1">{n.audience} · {formatBsReadable(n.publishDateBs)}</p>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
