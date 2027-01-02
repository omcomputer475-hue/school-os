import React, { useMemo, useState } from 'react';
import {
  Calendar,
  CheckCircle2,
  Clock,
  Crown,
  Eye,
  FileSpreadsheet,
  FileText,
  Printer,
  Search,
  Users,
} from 'lucide-react';
import {
  btnPrimaryCls,
  btnSecondaryCls,
  EmptyState,
  ExportButtons,
  inputCls,
  Modal,
  PageHeader,
  StatCard,
  StatusText,
} from '../ui/Primitives.tsx';
import {
  buildSiblingBillingGroups,
  computeStudentTermSchedule,
  getCurrentBsYearMonth,
  getDefaultExamConfigs,
  getExamProgressByBsMonth,
} from '../../lib/billingHelpers.ts';
import { BS_MONTHS_EN, BS_MONTHS_NE, formatNPR } from '../../lib/bsDate.ts';
import type { ApiStudent, BootstrapData, PrintDocumentRequest } from '../../types.ts';

export function TermBillsModule({
  data,
  onPrint,
}: {
  data: BootstrapData;
  onPrint: (req: PrintDocumentRequest) => void;
}) {
  const nowBs = getCurrentBsYearMonth();
  const [bsYear, setBsYear] = useState(nowBs.bsYear);
  const [bsMonth, setBsMonth] = useState(nowBs.bsMonth);
  const [classFilter, setClassFilter] = useState('ALL');
  const [search, setSearch] = useState('');
  const [viewMode, setViewMode] = useState<'envelopes' | 'all_students'>('envelopes');
  const [onlyWithDue, setOnlyWithDue] = useState(false);
  const [previewGroupId, setPreviewGroupId] = useState<string | null>(null);

  const currentAy = data.academicYears.find((y) => y.isCurrent) || data.academicYears[0];
  const examConfigs = useMemo(
    () => (currentAy?.examConfigs?.length ? currentAy.examConfigs : getDefaultExamConfigs()),
    [currentAy],
  );

  const progress = useMemo(
    () => getExamProgressByBsMonth(examConfigs, bsYear, bsMonth),
    [examConfigs, bsYear, bsMonth],
  );

  const className = (id: string) => data.classes.find((c) => c.id === id)?.name || '-';

  const activeStudents = useMemo(
    () => data.students.filter((s) => s.status === 'Active'),
    [data.students],
  );

  const planByStudent = useMemo(() => {
    const map = new Map<string, (typeof data.studentFeePlans)[number]>();
    for (const p of data.studentFeePlans) {
      if (!currentAy || p.academicYearId === currentAy.id) {
        map.set(p.studentId, p);
      } else if (!map.has(p.studentId)) {
        map.set(p.studentId, p);
      }
    }
    return map;
  }, [data.studentFeePlans, currentAy]);

  const scheduleByStudent = useMemo(() => {
    const map = new Map<string, ReturnType<typeof computeStudentTermSchedule>>();
    for (const st of activeStudents) {
      map.set(
        st.id,
        computeStudentTermSchedule({
          student: st,
          plan: planByStudent.get(st.id),
          examConfigs,
          payments: data.feePayments,
          bsYear,
          bsMonth,
        }),
      );
    }
    return map;
  }, [activeStudents, planByStudent, examConfigs, data.feePayments, bsYear, bsMonth]);

  const { groups, groupByStudentId, recipientByStudentId } = useMemo(
    () => buildSiblingBillingGroups(activeStudents, data.families || [], data.classes),
    [activeStudents, data.families, data.classes],
  );

  const enrichedGroups = useMemo(() => {
    return groups.map((grp) => {
      const memberDetails = grp.members.map((st) => ({
        student: st,
        schedule: scheduleByStudent.get(st.id)!,
      }));
      const totalAnnual = memberDetails.reduce((s, m) => s + m.schedule.annualTarget, 0);
      const totalExpectedUpToMonth = memberDetails.reduce((s, m) => s + m.schedule.totalPayableUpToMonth, 0);
      const totalPreviousDue = memberDetails.reduce((s, m) => s + m.schedule.previousDue, 0);
      const totalPaid = memberDetails.reduce((s, m) => s + m.schedule.paidTotal, 0);
      const totalDueUpToMonth = memberDetails.reduce((s, m) => s + m.schedule.totalDueUpToMonth, 0);
      const totalRemainingAnnual = memberDetails.reduce((s, m) => s + m.schedule.remainingTotal, 0);
      return {
        group: grp,
        memberDetails,
        totalAnnual,
        totalExpectedUpToMonth,
        totalPreviousDue,
        totalPaid,
        totalDueUpToMonth,
        totalRemainingAnnual,
      };
    });
  }, [groups, scheduleByStudent]);

  const filteredGroups = useMemo(() => {
    const q = search.trim().toLowerCase();
    return enrichedGroups.filter((eg) => {
      if (onlyWithDue && eg.totalDueUpToMonth <= 0) return false;
      if (classFilter !== 'ALL') {
        const matchesRecipient = eg.group.recipient.classId === classFilter;
        const matchesAnyMember = eg.group.members.some((m) => m.classId === classFilter);
        if (!matchesRecipient && !matchesAnyMember) return false;
      }
      if (!q) return true;
      return (
        eg.group.parentName.toLowerCase().includes(q) ||
        (eg.group.familyCode || '').toLowerCase().includes(q) ||
        eg.group.contactNumber.includes(q) ||
        eg.group.members.some(
          (m) =>
            m.fullName.toLowerCase().includes(q) ||
            m.studentCode.toLowerCase().includes(q) ||
            className(m.classId).toLowerCase().includes(q),
        )
      );
    });
  }, [enrichedGroups, classFilter, search, onlyWithDue, data.classes]);

  const filteredStudents = useMemo(() => {
    const q = search.trim().toLowerCase();
    return activeStudents.filter((st) => {
      if (classFilter !== 'ALL' && st.classId !== classFilter) return false;
      const sc = scheduleByStudent.get(st.id);
      if (onlyWithDue && (sc?.totalDueUpToMonth || 0) <= 0) return false;
      if (!q) return true;
      return (
        st.fullName.toLowerCase().includes(q) ||
        st.studentCode.toLowerCase().includes(q) ||
        (st.guardianName || '').toLowerCase().includes(q) ||
        (st.guardianPhone || '').includes(q) ||
        className(st.classId).toLowerCase().includes(q)
      );
    });
  }, [activeStudents, classFilter, search, onlyWithDue, scheduleByStudent, data.classes]);

  const stats = useMemo(() => {
    const familyBundles = filteredGroups.filter((g) => g.group.isFamilyBundle).length;
    const totalDueToCollect = filteredGroups.reduce((s, g) => s + g.totalDueUpToMonth, 0);
    const totalPayable = filteredGroups.reduce((s, g) => s + g.totalExpectedUpToMonth, 0);
    const savedBillsCount = filteredGroups.reduce((s, g) => s + g.group.youngerMembers.length, 0);
    return {
      envelopeCount: filteredGroups.length,
      familyBundles,
      totalPayable,
      totalDueToCollect,
      savedBillsCount,
    };
  }, [filteredGroups]);

  const previewEnriched = previewGroupId
    ? enrichedGroups.find((g) => g.group.groupId === previewGroupId) || null
    : null;

  const printAllEnvelopes = () => {
    const recipientIds = filteredGroups.map((g) => g.group.recipient.id);
    if (recipientIds.length === 0) return;
    onPrint({
      type: 'term_bill_bulk',
      studentIds: recipientIds,
      bsYear,
      bsMonth,
      monthLabel: progress.monthLabel,
      familyBundle: true,
    });
  };

  const printSingleEnvelope = (recipient: ApiStudent) => {
    onPrint({
      type: 'term_bill_bulk',
      studentIds: [recipient.id],
      bsYear,
      bsMonth,
      monthLabel: progress.monthLabel,
      familyBundle: true,
    });
  };

  const yearOptions = [bsYear - 1, bsYear, bsYear + 1].filter((y, idx, arr) => arr.indexOf(y) === idx && y >= 2075 && y <= 2090);

  return (
    <div className="space-y-5">
      <PageHeader
        title="Term Bills & Family Distribution"
        subtitle={`Auto-split (Annual + Previous Due) based on Nepali month (${progress.monthLabel}) — A4 Landscape 2 bills/page, siblings bundled ONLY to eldest (Daju).`}
        actions={
          <div className="flex flex-wrap gap-2">
            <ExportButtons
              filename={`term-bills-${bsYear}-${String(bsMonth).padStart(2, '0')}`}
              rows={filteredGroups.map((eg) => ({
                Recipient_Daju: eg.group.recipient.fullName,
                RecipientID: eg.group.recipient.studentCode,
                RecipientClass: className(eg.group.recipient.classId),
                FamilyCode: eg.group.familyCode || 'Single',
                SiblingsBundled: eg.group.members.map((m) => `${m.fullName} (${className(m.classId)})`).join(' + '),
                MonthBS: progress.monthLabel,
                ExamsReached: `${progress.reachedCount}/${progress.totalExams}`,
                PayableUpToMonth: eg.totalExpectedUpToMonth,
                PaidTotal: eg.totalPaid,
                DueUpToMonth: eg.totalDueUpToMonth,
                RemainingAnnual: eg.totalRemainingAnnual,
              }))}
            />
            <button
              type="button"
              onClick={printAllEnvelopes}
              disabled={filteredGroups.length === 0}
              className={btnPrimaryCls}
            >
              <Printer className="h-3.5 w-3.5" />
              Print All Bills (A4 Landscape 2/page · {filteredGroups.length})
            </button>
          </div>
        }
      />

      {/* Nepali Month Selector + Exam Progress Strip */}
      <div className="bg-white border border-blue-200 rounded-2xl p-4 shadow-sm space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="h-10 w-10 rounded-xl bg-blue-700 text-white flex items-center justify-center shrink-0">
              <Calendar className="h-5 w-5" />
            </div>
            <div>
              <p className="text-sm font-bold text-slate-900">
                Current Selected Month: <span className="text-blue-700">{progress.monthNameEn} ({progress.monthNameNe}) {bsYear} BS</span>
              </p>
              <p className="text-xs text-slate-600 mt-0.5">
                Month {bsMonth} of 12 ·{' '}
                <strong className="text-slate-900">{progress.completedCount} completed</strong>
                {progress.currentMonthCount > 0 ? (
                  <> + <strong className="text-amber-700">{progress.currentMonthCount} this month</strong></>
                ) : null}
                {' '}· <strong className="text-blue-700">{progress.reachedCount} of {progress.totalExams} exams reached</strong>
                {' '}· Auto-Split: <strong className="font-mono">{Math.round((progress.reachedCount / Math.max(1, progress.totalExams)) * 100)}%</strong> of annual balance
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <select
              value={bsMonth}
              onChange={(e) => setBsMonth(Number(e.target.value))}
              className={`${inputCls} w-44 font-semibold`}
            >
              {BS_MONTHS_EN.map((m, idx) => (
                <option key={m} value={idx + 1}>
                  {String(idx + 1).padStart(2, '0')} · {m} ({BS_MONTHS_NE[idx]})
                </option>
              ))}
            </select>
            <select
              value={bsYear}
              onChange={(e) => setBsYear(Number(e.target.value))}
              className={`${inputCls} w-28 font-mono`}
            >
              {yearOptions.map((y) => (
                <option key={y} value={y}>{y} BS</option>
              ))}
            </select>
          </div>
        </div>

        {/* Dynamic Exams Timeline for the Selected BS Month */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-2.5">
          {progress.examStatuses.map((es, idx) => {
            const pct = Math.round((100 / Math.max(1, progress.totalExams)) * 10) / 10;
            const style =
              es.state === 'completed'
                ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                : es.state === 'current_month'
                  ? 'bg-amber-50 border-amber-300 text-amber-900'
                  : 'bg-slate-50 border-slate-200 text-slate-600';
            return (
              <div key={es.exam.id} className={`p-3 rounded-xl border text-xs ${style}`}>
                <div className="flex items-center justify-between gap-1">
                  <span className="font-bold truncate">{idx + 1}. {es.exam.name}</span>
                  {es.state === 'completed' ? (
                    <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600 shrink-0" />
                  ) : es.state === 'current_month' ? (
                    <Clock className="h-3.5 w-3.5 text-amber-600 shrink-0" />
                  ) : null}
                </div>
                <p className="text-[10.5px] opacity-80 mt-1 font-mono">
                  {es.exam.startDateBs ? `${es.exam.startDateBs} BS` : BS_MONTHS_EN[es.startMonth - 1]}
                </p>
                <p className="text-[10.5px] font-semibold mt-1">
                  {es.state === 'completed'
                    ? `Completed · Auto ${pct}%`
                    : es.state === 'current_month'
                      ? `This Month · Auto ${pct}%`
                      : `Upcoming · Auto ${pct}%`}
                </p>
              </div>
            );
          })}
        </div>
      </div>

      {/* KPI Summary Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        <StatCard
          label="Bill Envelopes to Print"
          value={String(stats.envelopeCount)}
          subtext={stats.savedBillsCount > 0 ? `${stats.savedBillsCount} duplicate sibling bills merged` : '1 bill per family / student'}
          tone="brand"
        />
        <StatCard
          label="Family Bundles (Daju Bills)"
          value={String(stats.familyBundles)}
          subtext="Combined bills sent only to eldest sibling"
        />
        <StatCard
          label={`Payable Till ${progress.monthNameEn}`}
          value={formatNPR(stats.totalPayable)}
          subtext={`Based on ${progress.reachedCount}/${progress.totalExams} exams auto-split`}
        />
        <StatCard
          label="Total Due to Collect"
          value={formatNPR(stats.totalDueToCollect)}
          subtext="Includes previous year dues"
          tone={stats.totalDueToCollect > 0 ? 'danger' : 'positive'}
        />
      </div>

      {/* Filters & View Toggle */}
      <div className="bg-white border border-slate-200/90 rounded-xl p-3.5 flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-[220px]">
          <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            className={`${inputCls} pl-9`}
            placeholder="Search student ID, name, parent, phone, or family code..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
        <select value={classFilter} onChange={(e) => setClassFilter(e.target.value)} className={`${inputCls} w-44`}>
          <option value="ALL">All Classes</option>
          {data.classes.map((c) => (
            <option key={c.id} value={c.id}>{c.name}</option>
          ))}
        </select>
        <div className="flex gap-1 p-1 bg-slate-100 rounded-lg">
          <button
            type="button"
            onClick={() => setViewMode('envelopes')}
            className={`px-3 py-1.5 text-xs font-semibold rounded-md ${viewMode === 'envelopes' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'}`}
          >
            Daju / Family Bills ({filteredGroups.length})
          </button>
          <button
            type="button"
            onClick={() => setViewMode('all_students')}
            className={`px-3 py-1.5 text-xs font-semibold rounded-md ${viewMode === 'all_students' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'}`}
          >
            All Students ({filteredStudents.length})
          </button>
        </div>
        <label className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-700 cursor-pointer">
          <input type="checkbox" checked={onlyWithDue} onChange={(e) => setOnlyWithDue(e.target.checked)} />
          Due Only
        </label>
      </div>

      {/* Main Table */}
      {viewMode === 'envelopes' ? (
        filteredGroups.length === 0 ? (
          <EmptyState
            icon={<FileSpreadsheet className="h-6 w-6" />}
            title="No term bills match your filter"
            description="Try changing the class filter, search query, or uncheck Due Only."
          />
        ) : (
          <div className="bg-white border border-slate-200/90 rounded-2xl overflow-hidden shadow-sm">
            <div className="px-4 py-3 border-b border-slate-100 bg-blue-50/60 flex flex-wrap items-center justify-between gap-2 text-xs text-blue-950">
              <span className="inline-flex items-center gap-1.5 font-semibold">
                <Crown className="h-4 w-4 text-amber-600" />
                Sibling Rule Active: All brothers/sisters' bills are bundled and sent ONLY to the eldest sibling (Daju).
              </span>
              <span className="text-[11px] font-mono text-blue-800">
                Zero duplicate bills · Auto-split ({progress.reachedCount}/{progress.totalExams} exams)
              </span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 uppercase text-[10.5px]">
                  <tr>
                    <th className="p-3 text-left">Bill Recipient (Eldest / Daju)</th>
                    <th className="p-3 text-left">Bundled Students</th>
                    <th className="p-3 text-right">Annual Total</th>
                    <th className="p-3 text-right">Till {progress.monthNameEn}</th>
                    <th className="p-3 text-right">Paid</th>
                    <th className="p-3 text-right">Due Now</th>
                    <th className="p-3 text-center">Status</th>
                    <th className="p-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredGroups.map((eg) => {
                    const { group } = eg;
                    const rec = group.recipient;
                    return (
                      <tr key={group.groupId} className="hover:bg-blue-50/30">
                        <td className="p-3">
                          <div className="flex items-center gap-1.5">
                            {group.isFamilyBundle && (
                              <span title="Eldest sibling receives combined family bill">
                                <Crown className="h-3.5 w-3.5 text-amber-600 shrink-0" />
                              </span>
                            )}
                            <span className="font-bold text-slate-900">{rec.fullName}</span>
                            <span className="font-mono text-[10.5px] text-blue-700">({rec.studentCode})</span>
                          </div>
                          <p className="text-[11px] text-slate-500 mt-0.5">
                            {className(rec.classId)} · Roll {rec.rollNumber} · Guardian: {group.parentName} ({group.contactNumber})
                          </p>
                        </td>
                        <td className="p-3">
                          {group.isFamilyBundle ? (
                            <div className="space-y-0.5">
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-amber-50 border border-amber-200 text-amber-900 font-semibold text-[10.5px]">
                                <Users className="h-3 w-3" /> {group.members.length} Siblings Combined
                              </span>
                              <p className="text-[10.5px] text-slate-500">
                                + {group.youngerMembers.map((m) => `${m.fullName} (${className(m.classId)})`).join(', ')}
                              </p>
                            </div>
                          ) : (
                            <span className="text-slate-400">Single Student</span>
                          )}
                        </td>
                        <td className="p-3 text-right font-mono tabular-nums text-slate-700">{formatNPR(eg.totalAnnual)}</td>
                        <td className="p-3 text-right font-mono tabular-nums font-semibold text-slate-900">{formatNPR(eg.totalExpectedUpToMonth)}</td>
                        <td className="p-3 text-right font-mono tabular-nums text-emerald-700">{formatNPR(eg.totalPaid)}</td>
                        <td className={`p-3 text-right font-mono tabular-nums font-bold ${eg.totalDueUpToMonth > 0 ? 'text-rose-700' : 'text-emerald-700'}`}>
                          {formatNPR(eg.totalDueUpToMonth)}
                        </td>
                        <td className="p-3 text-center">
                          <StatusText status={eg.totalDueUpToMonth <= 0 ? 'Paid' : eg.totalPaid > 0 ? 'Partial' : 'Unpaid'} />
                        </td>
                        <td className="p-3 text-right whitespace-nowrap space-x-1.5">
                          <button
                            type="button"
                            onClick={() => setPreviewGroupId(group.groupId)}
                            className={btnSecondaryCls}
                          >
                            <Eye className="h-3.5 w-3.5" /> View
                          </button>
                          <button
                            type="button"
                            onClick={() => printSingleEnvelope(rec)}
                            className={btnPrimaryCls}
                          >
                            <Printer className="h-3.5 w-3.5" /> {group.isFamilyBundle ? 'Daju Bill' : 'Bill'}
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )
      ) : (
        <div className="bg-white border border-slate-200/90 rounded-2xl overflow-hidden shadow-sm">
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 uppercase text-[10.5px]">
                <tr>
                  <th className="p-3 text-left">Student</th>
                  <th className="p-3 text-left">Class</th>
                  <th className="p-3 text-left">Bill Hand-Out Rule</th>
                  <th className="p-3 text-right">Annual</th>
                  <th className="p-3 text-right">Till {progress.monthNameEn}</th>
                  <th className="p-3 text-right">Paid</th>
                  <th className="p-3 text-right">Due Now</th>
                  <th className="p-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredStudents.map((st) => {
                  const sc = scheduleByStudent.get(st.id)!;
                  const recipient = recipientByStudentId.get(st.id) || st;
                  const grp = groupByStudentId.get(st.id);
                  const isYounger = recipient.id !== st.id;
                  return (
                    <tr key={st.id} className={isYounger ? 'bg-slate-50/60' : 'hover:bg-blue-50/30'}>
                      <td className="p-3">
                        <p className="font-semibold text-slate-900">{st.fullName}</p>
                        <p className="font-mono text-[10.5px] text-slate-500">{st.studentCode} · Roll {st.rollNumber}</p>
                      </td>
                      <td className="p-3 text-slate-700">{className(st.classId)}</td>
                      <td className="p-3">
                        {isYounger ? (
                          <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-amber-800 bg-amber-50 border border-amber-200 px-2 py-0.5 rounded">
                            <Crown className="h-3 w-3" /> Via Daju: {recipient.fullName} ({className(recipient.classId)})
                          </span>
                        ) : grp?.isFamilyBundle ? (
                          <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-blue-800 bg-blue-50 border border-blue-200 px-2 py-0.5 rounded">
                            <Crown className="h-3 w-3" /> Eldest (Receives {grp.members.length} Siblings' Bill)
                          </span>
                        ) : (
                          <span className="text-slate-500">Own Bill</span>
                        )}
                      </td>
                      <td className="p-3 text-right font-mono tabular-nums">{formatNPR(sc.annualTarget)}</td>
                      <td className="p-3 text-right font-mono tabular-nums font-semibold">{formatNPR(sc.totalPayableUpToMonth)}</td>
                      <td className="p-3 text-right font-mono tabular-nums text-emerald-700">{formatNPR(sc.paidTotal)}</td>
                      <td className={`p-3 text-right font-mono tabular-nums font-bold ${sc.totalDueUpToMonth > 0 ? 'text-rose-700' : 'text-emerald-700'}`}>
                        {formatNPR(sc.totalDueUpToMonth)}
                      </td>
                      <td className="p-3 text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => printSingleEnvelope(recipient)}
                          className={btnSecondaryCls}
                        >
                          <Printer className="h-3.5 w-3.5" /> {isYounger ? 'Print Daju Bill' : 'Print Bill'}
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Envelope / Family Bill Preview Modal */}
      <Modal
        open={Boolean(previewEnriched)}
        title={
          previewEnriched
            ? `${previewEnriched.group.isFamilyBundle ? 'Combined Family Bill (Daju)' : 'Student Term Bill'} — ${previewEnriched.group.recipient.fullName}`
            : ''
        }
        onClose={() => setPreviewGroupId(null)}
        size="xl"
      >
        {previewEnriched && (
          <div className="space-y-4">
            <div className="grid sm:grid-cols-4 gap-3 bg-blue-50/60 border border-blue-200 rounded-xl p-3.5 text-xs">
              <div>
                <p className="text-blue-700 text-[10.5px] uppercase font-semibold">Bill Recipient (Daju)</p>
                <p className="font-bold text-slate-900 mt-0.5">{previewEnriched.group.recipient.fullName}</p>
                <p className="text-slate-600">{className(previewEnriched.group.recipient.classId)}</p>
              </div>
              <div>
                <p className="text-blue-700 text-[10.5px] uppercase font-semibold">Nepali Month</p>
                <p className="font-bold text-slate-900 mt-0.5">{progress.monthLabel}</p>
                <p className="text-slate-600">{progress.reachedCount} of {progress.totalExams} exams reached</p>
              </div>
              <div>
                <p className="text-blue-700 text-[10.5px] uppercase font-semibold">Total Payable (Up to Month)</p>
                <p className="font-mono font-bold text-slate-900 mt-0.5">{formatNPR(previewEnriched.totalExpectedUpToMonth)}</p>
              </div>
              <div>
                <p className="text-blue-700 text-[10.5px] uppercase font-semibold">Total Due Now</p>
                <p className={`font-mono font-bold text-base mt-0.5 ${previewEnriched.totalDueUpToMonth > 0 ? 'text-rose-700' : 'text-emerald-700'}`}>
                  {formatNPR(previewEnriched.totalDueUpToMonth)}
                </p>
              </div>
            </div>

            {previewEnriched.memberDetails.map(({ student, schedule }) => (
              <div key={student.id} className="border border-slate-200 rounded-xl overflow-hidden">
                <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div className="flex items-center gap-2">
                    {student.id === previewEnriched.group.recipient.id && previewEnriched.group.isFamilyBundle && (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-amber-100 text-amber-900 font-bold text-[10px]">
                        <Crown className="h-3 w-3" /> Eldest / Daju
                      </span>
                    )}
                    <span className="font-bold text-slate-900">{student.fullName}</span>
                    <span className="text-slate-500">({className(student.classId)} · {student.studentCode})</span>
                    {schedule.hasDeal && (
                      <span className="text-[10.5px] font-semibold text-blue-700 bg-blue-50 px-1.5 py-0.5 rounded border border-blue-200">
                        Ek Mustha Deal
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-3">
                    <span className="font-mono text-slate-600">Due Now: <strong className="text-rose-700">{formatNPR(schedule.totalDueUpToMonth)}</strong></span>
                    <button
                      type="button"
                      onClick={() => onPrint({ type: 'student_ledger', studentId: student.id })}
                      className="text-blue-700 hover:underline font-semibold inline-flex items-center gap-1"
                    >
                      <FileText className="h-3 w-3" /> Ledger
                    </button>
                  </div>
                </div>
                <table className="w-full text-xs">
                  <thead className="text-slate-500 border-b border-slate-100 text-[10.5px]">
                    <tr>
                      <th className="p-2.5 text-left">Term / Exam (Auto-Split)</th>
                      <th className="p-2.5 text-center">Schedule (BS)</th>
                      <th className="p-2.5 text-right">Term Fee</th>
                      <th className="p-2.5 text-right">Paid</th>
                      <th className="p-2.5 text-right">Due</th>
                      <th className="p-2.5 text-center">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {schedule.terms.map((t) => (
                      <tr key={t.id} className={t.reachedByMonth ? '' : 'opacity-50'}>
                        <td className="p-2.5 font-medium text-slate-900">
                          {t.order}. {t.name} <span className="text-[10px] text-slate-400">({t.autoPct}%)</span>
                        </td>
                        <td className="p-2.5 text-center font-mono text-[10.5px] text-slate-500">{t.startDateBs ? `${t.startDateBs} BS` : '-'}</td>
                        <td className="p-2.5 text-right font-mono">{formatNPR(t.expectedAmount)}</td>
                        <td className="p-2.5 text-right font-mono text-emerald-700">{formatNPR(t.paidAmount)}</td>
                        <td className="p-2.5 text-right font-mono font-bold text-rose-700">{formatNPR(t.dueAmount)}</td>
                        <td className="p-2.5 text-center">
                          <StatusText status={t.status === 'Due' ? 'Unpaid' : t.status === 'Upcoming' ? 'Pending' : t.status} />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ))}

            <div className="flex justify-end gap-2 pt-2 border-t border-slate-200">
              <button type="button" onClick={() => setPreviewGroupId(null)} className={btnSecondaryCls}>Close</button>
              <button
                type="button"
                onClick={() => printSingleEnvelope(previewEnriched.group.recipient)}
                className={btnPrimaryCls}
              >
                <Printer className="h-3.5 w-3.5" /> Print A4 {previewEnriched.group.isFamilyBundle ? 'Combined Daju Bill' : 'Term Bill'}
              </button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
