import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Calendar,
  CheckCircle2,
  Columns2,
  FileText,
  Handshake,
  Printer,
  Receipt,
  Search,
  Sparkles,
  Users,
  Wallet,
  Zap,
} from 'lucide-react';
import {
  btnPrimaryCls,
  btnSecondaryCls,
  Field,
  inputCls,
  Modal,
  PageHeader,
  StatusText,
} from '../ui/Primitives.tsx';
import { apiRequest } from '../../lib/api.ts';
import {
  BS_MONTHS_EN,
  formatBsReadable,
  formatNPR,
  todayKathmanduBs,
} from '../../lib/bsDate.ts';
import {
  buildAutoMilestonesPayload,
  buildSiblingBillingGroups,
  computeAutoExamSplit,
  computeStudentTermSchedule,
  getDefaultExamConfigs,
  getExamProgressByBsMonth,
} from '../../lib/billingHelpers.ts';
import { Crown } from 'lucide-react';
import type { ApiStudent, BootstrapData, PrintDocumentRequest } from '../../types.ts';

interface TermRow {
  id: string;
  examConfigId: string;
  order: number;
  name: string;
  expectedAmount: number;
  paidAmount: number;
  dueAmount: number;
  status: 'Paid' | 'Partial' | 'Due' | 'Upcoming';
  source: 'deal' | 'plan';
}

export function QuickBillModule({
  data,
  onRefresh,
  onPrint,
}: {
  data: BootstrapData;
  onRefresh: () => Promise<void>;
  onPrint: (req: PrintDocumentRequest) => void;
}) {
  const searchRef = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState('');
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [selectedId, setSelectedId] = useState<string>(data.students[0]?.id || '');

  // Payment counter form
  const [selectedExamKey, setSelectedExamKey] = useState<string>('ALL');
  const [payAmount, setPayAmount] = useState('');
  const [discount, setDiscount] = useState('0');
  const [payMethod, setPayMethod] = useState<'Cash' | 'Bank Transfer' | 'Online' | 'Cheque'>('Cash');
  const [referenceNo, setReferenceNo] = useState('');
  const [remarks, setRemarks] = useState('');
  const [autoPrint, setAutoPrint] = useState(true);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);

  // Lump-sum Guardian Deal editor (NOT class-wise!)
  const [dealOpen, setDealOpen] = useState(false);
  const [dealForm, setDealForm] = useState({
    agreedAmount: '',
    notes: '',
  });

  // Dual Landscape Bill selector
  const [dualOpen, setDualOpen] = useState(false);
  const [secondStudentId, setSecondStudentId] = useState('');

  useEffect(() => {
    searchRef.current?.focus();
  }, []);

  const currentAy = data.academicYears.find((y) => y.isCurrent) || data.academicYears[0];
  const todayBs = todayKathmanduBs();
  const bsParts = todayBs.split('-').map(Number);
  const bsMonthIndex = Math.max(1, Math.min(12, bsParts[1] || 1)); // 1..12 (Baishakh=1 .. Chaitra=12)
  const bsYearStr = String(bsParts[0] || 2083);
  const currentMonthLabel = `${BS_MONTHS_EN[bsMonthIndex - 1] || 'Baishakh'} ${bsYearStr} BS`;

  const className = (id: string) => data.classes.find((c) => c.id === id)?.name || '-';

  const searchResults = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = data.students.filter((st) => {
      if (!q) return true;
      const cls = className(st.classId).toLowerCase();
      return (
        st.fullName.toLowerCase().includes(q) ||
        st.studentCode.toLowerCase().includes(q) ||
        st.admissionNumber.toLowerCase().includes(q) ||
        (st.guardianName || '').toLowerCase().includes(q) ||
        (st.guardianPhone || '').includes(q) ||
        cls.includes(q)
      );
    });
    return list.slice(0, 12);
  }, [query, data.students, data.classes]);

  const student: ApiStudent | undefined = useMemo(
    () => data.students.find((s) => s.id === selectedId) || data.students[0],
    [data.students, selectedId],
  );

  const studentPlan = useMemo(() => {
    if (!student) return undefined;
    return (
      data.studentFeePlans.find((p) => p.studentId === student.id && (!currentAy || p.academicYearId === currentAy.id)) ||
      data.studentFeePlans.find((p) => p.studentId === student.id)
    );
  }, [student, data.studentFeePlans, currentAy]);

  const studentPayments = useMemo(() => {
    if (!student) return [];
    return data.feePayments
      .filter((p) => p.studentId === student.id)
      .slice()
      .sort((a, b) => (b.paymentDateAd || '').localeCompare(a.paymentDateAd || ''));
  }, [student, data.feePayments]);

  const activePaidTotal = useMemo(
    () =>
      studentPayments
        .filter((p) => !p.isReversed && !p.isRefund)
        .reduce((sum, p) => sum + Number(p.amount || 0), 0),
    [studentPayments],
  );

  const family = useMemo(() => {
    if (!student) return undefined;
    return data.families.find((f) => f.studentIds.includes(student.id));
  }, [student, data.families]);

  const siblings = useMemo(() => {
    if (!student) return [];
    const ids = new Set<string>(student.siblingIds || []);
    if (family) family.studentIds.forEach((id) => ids.add(id));
    ids.delete(student.id);
    return data.students.filter((s) => ids.has(s.id));
  }, [student, family, data.students]);

  const examConfigs = useMemo(
    () => (currentAy?.examConfigs?.length ? currentAy.examConfigs : getDefaultExamConfigs()),
    [currentAy],
  );
  const examProgress = useMemo(
    () => getExamProgressByBsMonth(examConfigs, Number(bsYearStr), bsMonthIndex),
    [examConfigs, bsYearStr, bsMonthIndex],
  );
  const { groupByStudentId, recipientByStudentId } = useMemo(
    () => buildSiblingBillingGroups(data.students, data.families || [], data.classes),
    [data.students, data.families, data.classes],
  );
  const activeGroup = student ? groupByStudentId.get(student.id) : undefined;
  const activeRecipient = student ? recipientByStudentId.get(student.id) || student : undefined;
  const isYoungerSibling = Boolean(student && activeRecipient && activeRecipient.id !== student.id);

  // Lump-sum Guardian Deal takes priority over class-wise standard fees!
  const hasDeal = Boolean(student?.yearlyGuardianDeal && student.yearlyGuardianDeal.agreedAmount > 0);
  const lumpSumAnnual = hasDeal
    ? student!.yearlyGuardianDeal!.agreedAmount
    : Math.max(0, (studentPlan?.annualTotalFee || 0) - (studentPlan?.discount || 0));

  const previousDue = studentPlan?.previousYearDue || 0;
  const totalDiscount = studentPlan?.discount || 0;
  const effectiveAnnualTarget = lumpSumAnnual;
  const totalExpectedWithPrev = effectiveAnnualTarget + previousDue;
  const remainingDue = Math.max(0, Math.round((totalExpectedWithPrev - activePaidTotal) * 100) / 100);
  const ledgerBalance = Math.max(0, student?.balance || 0);

  // Current Nepali Month calculation (Ek Mustha / 12 months of BS session)
  const monthlyShare = Math.round((effectiveAnnualTarget / 12) * 100) / 100;
  const expectedByCurrentMonth = Math.round(monthlyShare * bsMonthIndex);
  const currentMonthDue = Math.max(0, expectedByCurrentMonth - activePaidTotal);

  // Dynamic Auto-Split Term-by-Term breakdown (purely automatic from balance & exam count — no manual %)
  const termRows: TermRow[] = useMemo(() => {
    if (!student) return [];
    const sc = computeStudentTermSchedule({
      student,
      plan: studentPlan,
      examConfigs,
      payments: data.feePayments,
      bsYear: Number(bsYearStr),
      bsMonth: bsMonthIndex,
    });
    return sc.terms.map((t) => ({
      id: t.id,
      examConfigId: t.examConfigId,
      order: t.order,
      name: t.name,
      expectedAmount: t.expectedAmount,
      paidAmount: t.paidAmount,
      dueAmount: t.dueAmount,
      status: t.status,
      source: hasDeal ? 'deal' : 'plan',
    }));
  }, [student, studentPlan, examConfigs, data.feePayments, bsYearStr, bsMonthIndex, hasDeal]);

  const currentTerm = termRows.find((t) => t.dueAmount > 0) || termRows[0];

  const todayCollectedTotal = useMemo(() => {
    return data.feePayments
      .filter((p) => !p.isReversed && !p.isRefund && (p.paymentDateBs || '') === todayBs)
      .reduce((s, p) => s + Number(p.amount || 0), 0);
  }, [data.feePayments, todayBs]);

  const openDealEditor = () => {
    if (!student) return;
    const d = student.yearlyGuardianDeal;
    setDealForm({
      agreedAmount: String(d?.agreedAmount || studentPlan?.annualTotalFee || ''),
      notes: d?.notes || '',
    });
    setDealOpen(true);
  };

  const saveLumpSumDeal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!student) return;
    setBusy(true);
    setFeedback(null);
    try {
      await apiRequest(`/api/students/${student.id}/guardian-deal`, {
        method: 'PUT',
        body: JSON.stringify({
          academicYear: currentAy?.name || `${bsYearStr}/${Number(bsYearStr) + 1}`,
          agreedAmount: Number(dealForm.agreedAmount || 0),
          notes: dealForm.notes.trim(),
          examMilestones: buildAutoMilestonesPayload(examConfigs.length),
        }),
      });
      setDealOpen(false);
      setFeedback({ kind: 'ok', text: `Saved lump-sum guardian deal (${formatNPR(Number(dealForm.agreedAmount || 0))}) for ${student.fullName} — auto-split equally across ${examConfigs.length} exams.` });
      await onRefresh();
    } catch (err) {
      setFeedback({ kind: 'err', text: (err as Error).message || 'Could not save guardian deal.' });
    } finally {
      setBusy(false);
    }
  };

  const handleQuickPay = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!student) return;
    const amt = Number(payAmount);
    const disc = Number(discount || 0);
    if (!Number.isFinite(amt) || amt <= 0) {
      setFeedback({ kind: 'err', text: 'Enter a valid payment amount greater than zero.' });
      return;
    }
    setBusy(true);
    setFeedback(null);
    try {
      const matchedTerm = termRows.find((t) => t.examConfigId === selectedExamKey);
      const idempotencyKey = `qb-${student.id}-${Date.now()}`;
      const res = await apiRequest<{ payment?: { id: string; receiptNumber: string } }>('/api/fee-payments', {
        method: 'POST',
        body: JSON.stringify({
          studentId: student.id,
          examinationId: matchedTerm?.examConfigId,
          examName: matchedTerm?.name || (selectedExamKey === 'CURRENT_MONTH' ? currentMonthLabel : 'General / Lump-Sum'),
          amount: amt,
          discount: disc,
          paymentMethod: payMethod,
          accountId: payMethod === 'Cash' ? 'acc-1001' : 'acc-1010',
          referenceNo: referenceNo.trim(),
          remarks: remarks.trim() || `Quick Bill Counter — ${matchedTerm?.name || currentMonthLabel}`,
          idempotencyKey,
        }),
      });
      setPayAmount('');
      setDiscount('0');
      setReferenceNo('');
      setRemarks('');
      await onRefresh();
      const rcptNo = res?.payment?.receiptNumber || '';
      setFeedback({
        kind: 'ok',
        text: `Bill cut & received ${formatNPR(amt)} from ${student.fullName}${rcptNo ? ` (${rcptNo})` : ''}.`,
      });
      if (autoPrint && res?.payment?.id) {
        onPrint({ type: 'receipt', id: res.payment.id });
      }
    } catch (err) {
      setFeedback({ kind: 'err', text: (err as Error).message || 'Payment failed.' });
    } finally {
      setBusy(false);
    }
  };

  const selectStudent = (st: ApiStudent) => {
    setSelectedId(st.id);
    setQuery(`${st.studentCode} — ${st.fullName}`);
    setDropdownOpen(false);
    setSelectedExamKey('ALL');
    setFeedback(null);
  };

  const familyCombinedDue = useMemo(() => {
    if (!student) return 0;
    return [student, ...siblings].reduce((sum, s) => sum + Math.max(0, s.balance || 0), 0);
  }, [student, siblings]);

  const familyCombinedDeal = useMemo(() => {
    if (!student) return 0;
    return [student, ...siblings].reduce((sum, s) => {
      if (s.yearlyGuardianDeal?.agreedAmount) return sum + s.yearlyGuardianDeal.agreedAmount;
      const pl = data.studentFeePlans.find((p) => p.studentId === s.id);
      return sum + Math.max(0, (pl?.annualTotalFee || 0) - (pl?.discount || 0));
    }, 0);
  }, [student, siblings, data.studentFeePlans]);

  return (
    <div className="space-y-5">
      <PageHeader
        title="Quick Bill & POS Counter"
        subtitle={`Fast student billing, lump-sum guardian deals, term bills & Nepali month summary · ${formatBsReadable(todayBs)}`}
        actions={
          <div className="flex items-center gap-2 text-xs bg-emerald-50 border border-emerald-200 text-emerald-800 px-3 py-1.5 rounded-lg font-semibold">
            <Wallet className="h-3.5 w-3.5" />
            Today Counter: <span className="font-mono tabular-nums">{formatNPR(todayCollectedTotal)}</span>
          </div>
        }
      />

      {/* Instant Student ID / Name Search Bar */}
      <div className="relative bg-white border border-blue-200 rounded-2xl p-4 shadow-sm">
        <label className="block text-[11px] font-bold uppercase tracking-wider text-blue-700 mb-2">
          Search Student by ID, Name, Phone or Class
        </label>
        <div className="relative flex items-center gap-2">
          <Search className="h-4 w-4 text-slate-400 absolute left-3.5 pointer-events-none" />
          <input
            ref={searchRef}
            type="text"
            className="w-full h-11 pl-10 pr-28 text-sm font-medium bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-500 focus:bg-white"
            placeholder="Type e.g. STU-2083-0001, Aarav, Sharma, or 98520..."
            value={query}
            onFocus={() => setDropdownOpen(true)}
            onChange={(e) => {
              setQuery(e.target.value);
              setDropdownOpen(true);
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && searchResults[0]) {
                e.preventDefault();
                selectStudent(searchResults[0]);
              }
              if (e.key === 'Escape') setDropdownOpen(false);
            }}
          />
          {query && (
            <button
              type="button"
              onClick={() => {
                setQuery('');
                setDropdownOpen(true);
                searchRef.current?.focus();
              }}
              className="absolute right-3 text-xs font-semibold text-slate-500 hover:text-slate-800 px-2 py-1 rounded bg-slate-200/70"
            >
              Clear
            </button>
          )}
        </div>

        {dropdownOpen && (
          <div className="absolute left-4 right-4 top-[calc(100%-6px)] z-30 bg-white border border-slate-200 rounded-xl shadow-xl max-h-72 overflow-y-auto divide-y divide-slate-100">
            {searchResults.length === 0 ? (
              <div className="p-4 text-xs text-slate-500 text-center">No student matched your search.</div>
            ) : (
              searchResults.map((st) => (
                <button
                  key={st.id}
                  type="button"
                  onClick={() => selectStudent(st)}
                  className="w-full px-4 py-2.5 flex items-center justify-between gap-3 text-left hover:bg-blue-50/70 transition-colors"
                >
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-slate-900 truncate">
                      {st.fullName}{' '}
                      <span className="text-xs font-mono font-normal text-blue-700 ml-1">{st.studentCode}</span>
                    </p>
                    <p className="text-[11px] text-slate-500 truncate">
                      {className(st.classId)} · Roll {st.rollNumber} · Guardian: {st.guardianName || '-'} ({st.guardianPhone || '-'})
                    </p>
                  </div>
                  <div className="text-right shrink-0">
                    <p className={`text-xs font-mono font-bold tabular-nums ${st.balance > 0 ? 'text-rose-700' : 'text-emerald-700'}`}>
                      {st.balance > 0 ? `Due ${formatNPR(st.balance)}` : 'Cleared'}
                    </p>
                    {st.yearlyGuardianDeal?.agreedAmount ? (
                      <p className="text-[10px] text-blue-700 font-semibold">Lump-Sum Deal</p>
                    ) : null}
                  </div>
                </button>
              ))
            )}
          </div>
        )}
      </div>

      {feedback && (
        <div
          className={`px-4 py-3 rounded-xl text-xs font-semibold flex items-center justify-between border ${
            feedback.kind === 'ok'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : 'bg-rose-50 border-rose-200 text-rose-800'
          }`}
        >
          <span>{feedback.text}</span>
          <button type="button" onClick={() => setFeedback(null)} className="underline ml-3">Dismiss</button>
        </div>
      )}

      {!student ? (
        <div className="bg-white border border-slate-200 rounded-xl p-10 text-center text-sm text-slate-500">
          Search and select a student above to start quick billing.
        </div>
      ) : (
        <div className="grid xl:grid-cols-12 gap-5 items-start">
          {/* LEFT 7 COLS: Student Summary, Lump-Sum Deal, Current Month & All Terms Table */}
          <div className="xl:col-span-7 space-y-4">
            {/* Student Header & Action Buttons */}
            <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-sm">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <h2 className="text-lg font-bold font-display text-slate-900">{student.fullName}</h2>
                    <span className="font-mono text-xs px-2 py-0.5 rounded bg-blue-50 border border-blue-200 text-blue-800">
                      {student.studentCode}
                    </span>
                    <StatusText status={remainingDue <= 0 ? 'Paid' : activePaidTotal > 0 ? 'Partial' : 'Unpaid'} />
                  </div>
                  <p className="text-xs text-slate-600 mt-1">
                    {className(student.classId)} · Roll {student.rollNumber} · Guardian: <strong>{student.guardianName || '-'}</strong> ({student.guardianPhone || '-'})
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => onPrint({ type: 'all_terms_bill', studentId: student.id, monthLabel: currentMonthLabel })}
                    className={btnPrimaryCls}
                  >
                    <Printer className="h-3.5 w-3.5" />
                    Print All Terms Bill
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setSecondStudentId(siblings[0]?.id || data.students.find((s) => s.id !== student.id)?.id || '');
                      setDualOpen(true);
                    }}
                    className={btnSecondaryCls}
                  >
                    <Columns2 className="h-3.5 w-3.5" />
                    Dual Bill (A4)
                  </button>
                  <button
                    type="button"
                    onClick={() => onPrint({ type: 'student_ledger', studentId: student.id })}
                    className={btnSecondaryCls}
                  >
                    <FileText className="h-3.5 w-3.5" />
                    Ledger
                  </button>
                </div>
              </div>

              {/* Lump-Sum Guardian Deal Banner (NOT Class-wise!) */}
              <div className="mt-4 p-3.5 rounded-xl bg-gradient-to-r from-blue-50 to-sky-50 border border-blue-200 flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-start gap-2.5">
                  <Handshake className="h-5 w-5 text-blue-700 mt-0.5 shrink-0" />
                  <div>
                    <p className="text-xs font-bold text-blue-950">
                      {hasDeal ? 'Guardian Lump-Sum Deal (Ek Mustha — Not Class-wise)' : 'Set Guardian Lump-Sum Deal (Ek Mustha)'}
                    </p>
                    <p className="text-[11px] text-blue-800 mt-0.5">
                      {hasDeal
                        ? `Agreed Annual Total: ${formatNPR(student.yearlyGuardianDeal!.agreedAmount)} (${student.yearlyGuardianDeal!.academicYear}) ${student.yearlyGuardianDeal!.notes ? `· ${student.yearlyGuardianDeal!.notes}` : ''}`
                        : `Currently using annual plan (${formatNPR(lumpSumAnnual)}). Click to set a fixed lump-sum agreement independent of class fee structure.`}
                    </p>
                  </div>
                </div>
                <button type="button" onClick={openDealEditor} className="px-3 py-1.5 text-xs font-semibold rounded-lg bg-white border border-blue-300 text-blue-800 hover:bg-blue-100">
                  {hasDeal ? 'Edit Lump-Sum Deal' : 'Set Deal'}
                </button>
              </div>

              {/* 5 Key Metrics */}
              <div className="mt-4 grid grid-cols-2 sm:grid-cols-5 gap-2.5 text-xs">
                <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200">
                  <p className="text-[10px] text-slate-500 uppercase">{hasDeal ? 'Lump-Sum Deal' : 'Annual Fee'}</p>
                  <p className="font-mono font-bold text-slate-900 mt-0.5 tabular-nums">{formatNPR(effectiveAnnualTarget)}</p>
                </div>
                <div className="p-2.5 rounded-lg bg-amber-50 border border-amber-200">
                  <p className="text-[10px] text-amber-700 uppercase">Previous Due</p>
                  <p className="font-mono font-bold text-amber-900 mt-0.5 tabular-nums">{formatNPR(previousDue)}</p>
                </div>
                <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200">
                  <p className="text-[10px] text-slate-500 uppercase">Discount</p>
                  <p className="font-mono font-bold text-slate-800 mt-0.5 tabular-nums">{formatNPR(totalDiscount)}</p>
                </div>
                <div className="p-2.5 rounded-lg bg-emerald-50 border border-emerald-200">
                  <p className="text-[10px] text-emerald-700 uppercase">Total Paid</p>
                  <p className="font-mono font-bold text-emerald-800 mt-0.5 tabular-nums">{formatNPR(activePaidTotal)}</p>
                </div>
                <div className="p-2.5 rounded-lg bg-blue-700 text-white col-span-2 sm:col-span-1">
                  <p className="text-[10px] opacity-85 uppercase">Total Due</p>
                  <p className="font-mono font-bold mt-0.5 tabular-nums">{formatNPR(remainingDue || ledgerBalance)}</p>
                </div>
              </div>
            </div>

            {/* Current Nepali Month Calculation Card */}
            <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-sm flex flex-wrap items-center justify-between gap-4">
              <div className="flex items-center gap-3">
                <div className="h-10 w-10 rounded-xl bg-blue-100 text-blue-700 flex items-center justify-center shrink-0">
                  <Calendar className="h-5 w-5" />
                </div>
                <div>
                  <p className="text-xs font-bold text-slate-900">
                    Current Nepali Month: {currentMonthLabel} · {examProgress.reachedCount} of {examProgress.totalExams} Exams Reached
                  </p>
                  <p className="text-[11px] text-slate-500">
                    Month {bsMonthIndex} of 12 · Monthly Rate: <span className="font-mono font-semibold text-slate-800">{formatNPR(monthlyShare)}</span> · Expected till {BS_MONTHS_EN[bsMonthIndex - 1]}: <span className="font-mono font-semibold text-slate-800">{formatNPR(expectedByCurrentMonth)}</span>
                  </p>
                </div>
              </div>
              <div className="text-right">
                <p className="text-[10px] text-slate-500 uppercase font-semibold">Current Month Balance</p>
                <p className={`text-sm font-mono font-bold tabular-nums ${currentMonthDue > 0 ? 'text-rose-700' : 'text-emerald-700'}`}>
                  {currentMonthDue > 0 ? `Due ${formatNPR(currentMonthDue)}` : 'Cleared Up To Date'}
                </p>
              </div>
            </div>

            {/* Sibling / Daju Bill Notice */}
            {activeGroup?.isFamilyBundle && activeRecipient && (
              <div className={`px-4 py-3 rounded-xl border text-xs flex flex-wrap items-center justify-between gap-2 ${isYoungerSibling ? 'bg-amber-50 border-amber-200 text-amber-950' : 'bg-blue-50 border-blue-200 text-blue-950'}`}>
                <span className="inline-flex items-center gap-1.5 font-semibold">
                  <Crown className="h-4 w-4 text-amber-600 shrink-0" />
                  {isYoungerSibling
                    ? `Combined bill goes ONLY to Elder Sibling (Daju): ${activeRecipient.fullName} (${className(activeRecipient.classId)})`
                    : `Eldest Sibling (Daju): Combined family bill for all ${activeGroup.members.length} siblings is addressed to ${student.fullName}.`}
                </span>
                <button
                  type="button"
                  onClick={() =>
                    onPrint({
                      type: 'term_bill_bulk',
                      studentIds: [activeRecipient.id],
                      bsYear: Number(bsYearStr),
                      bsMonth: bsMonthIndex,
                      monthLabel: currentMonthLabel,
                      familyBundle: true,
                    })
                  }
                  className="px-2.5 py-1 rounded-lg bg-white border border-blue-300 text-blue-800 font-semibold hover:bg-blue-100 inline-flex items-center gap-1"
                >
                  <Printer className="h-3 w-3" /> Print Daju Bill
                </button>
              </div>
            )}

            {/* Term-by-Term Breakdown Table with Print Term Bill button */}
            <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-sm">
              <div className="px-4 py-3 border-b border-slate-100 flex items-center justify-between">
                <div>
                  <h3 className="text-sm font-bold text-slate-900">Examination / Term-wise Fee Breakdown</h3>
                  <p className="text-[11px] text-slate-500">
                    Auto-split equally from total balance across {termRows.length} exams (read-only check — no manual %)
                  </p>
                </div>
                <span className="text-[11px] font-semibold text-blue-700">{termRows.length} Terms (Auto)</span>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead className="bg-slate-50 text-slate-600 uppercase text-[10.5px]">
                    <tr>
                      <th className="p-3 text-left">Term / Exam</th>
                      <th className="p-3 text-right">Term Fee</th>
                      <th className="p-3 text-right">Paid</th>
                      <th className="p-3 text-right">Due</th>
                      <th className="p-3 text-center">Status</th>
                      <th className="p-3 text-right">Quick Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {termRows.map((term) => (
                      <tr key={term.id} className="hover:bg-blue-50/40">
                        <td className="p-3 font-semibold text-slate-900">
                          {term.order}. {term.name}
                        </td>
                        <td className="p-3 text-right font-mono tabular-nums">{formatNPR(term.expectedAmount)}</td>
                        <td className="p-3 text-right font-mono tabular-nums text-emerald-700">{formatNPR(term.paidAmount)}</td>
                        <td className="p-3 text-right font-mono tabular-nums font-bold text-rose-700">{formatNPR(term.dueAmount)}</td>
                        <td className="p-3 text-center">
                          <StatusText status={term.status === 'Due' ? 'Unpaid' : term.status === 'Upcoming' ? 'Pending' : term.status} />
                        </td>
                        <td className="p-3 text-right whitespace-nowrap space-x-1.5">
                          {term.dueAmount > 0 && (
                            <button
                              type="button"
                              onClick={() => {
                                setSelectedExamKey(term.examConfigId);
                                setPayAmount(String(term.dueAmount));
                                setRemarks(`${term.name} fee payment`);
                              }}
                              className="px-2.5 py-1 text-[11px] font-semibold rounded-md bg-blue-600 text-white hover:bg-blue-700"
                            >
                              Pay
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() =>
                              onPrint({
                                type: 'term_bill',
                                studentId: student.id,
                                examinationId: term.examConfigId,
                                termLabel: term.name,
                                termAmount: term.expectedAmount,
                                monthLabel: currentMonthLabel,
                              })
                            }
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold rounded-md border border-slate-200 text-slate-700 hover:bg-slate-100"
                          >
                            <Printer className="h-3 w-3" />
                            Bill
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Siblings / Family Combined Lump-Sum Strip */}
            {siblings.length > 0 && (
              <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-sm">
                <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                  <div className="flex items-center gap-2">
                    <Users className="h-4 w-4 text-blue-700" />
                    <h3 className="text-xs font-bold text-slate-900">
                      {family ? `${family.parentName} Family` : 'Linked Siblings'} ({siblings.length + 1} Students)
                    </h3>
                  </div>
                  <div className="text-xs text-slate-600">
                    Combined Annual: <strong className="font-mono text-slate-900">{formatNPR(familyCombinedDeal)}</strong> · Combined Due: <strong className="font-mono text-rose-700">{formatNPR(familyCombinedDue)}</strong>
                  </div>
                </div>
                <div className="flex flex-wrap gap-2">
                  {siblings.map((sib) => (
                    <button
                      key={sib.id}
                      type="button"
                      onClick={() => selectStudent(sib)}
                      className="px-3 py-1.5 rounded-lg bg-slate-50 border border-slate-200 hover:border-blue-400 hover:bg-blue-50 text-xs flex items-center gap-2"
                    >
                      <span className="font-semibold text-slate-900">{sib.fullName}</span>
                      <span className="text-[10.5px] text-slate-500">({className(sib.classId)})</span>
                      <span className={`font-mono text-[10.5px] font-bold ${sib.balance > 0 ? 'text-rose-700' : 'text-emerald-700'}`}>
                        {sib.balance > 0 ? formatNPR(sib.balance) : 'Paid'}
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* RIGHT 5 COLS: Fast POS Payment Counter & Recent Receipts */}
          <div className="xl:col-span-5 space-y-4">
            <form onSubmit={handleQuickPay} className="bg-white border-2 border-blue-200 rounded-2xl p-5 shadow-sm space-y-4">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <div className="h-8 w-8 rounded-lg bg-blue-700 text-white flex items-center justify-center">
                    <Zap className="h-4 w-4" />
                  </div>
                  <div>
                    <h3 className="text-sm font-bold text-slate-900">Quick Bill &amp; Receive Payment</h3>
                    <p className="text-[11px] text-slate-500">Instant ledger entry &amp; QR receipt</p>
                  </div>
                </div>
              </div>

              {/* 1-Click Quick Amount Buttons */}
              <div className="grid grid-cols-3 gap-2">
                <button
                  type="button"
                  onClick={() => {
                    if (currentTerm) {
                      setSelectedExamKey(currentTerm.examConfigId);
                      setPayAmount(String(Math.max(0, currentTerm.dueAmount || currentTerm.expectedAmount)));
                      setRemarks(`${currentTerm.name} payment`);
                    }
                  }}
                  className="p-2 rounded-lg border border-blue-200 bg-blue-50/70 hover:bg-blue-100 text-left"
                >
                  <p className="text-[9.5px] font-semibold text-blue-700 uppercase">Current Term</p>
                  <p className="text-xs font-mono font-bold text-slate-900 tabular-nums mt-0.5">
                    {formatNPR(currentTerm?.dueAmount || 0)}
                  </p>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setSelectedExamKey('CURRENT_MONTH');
                    setPayAmount(String(Math.max(0, currentMonthDue || monthlyShare)));
                    setRemarks(`${currentMonthLabel} fee payment`);
                  }}
                  className="p-2 rounded-lg border border-sky-200 bg-sky-50/70 hover:bg-sky-100 text-left"
                >
                  <p className="text-[9.5px] font-semibold text-sky-700 uppercase">This Month</p>
                  <p className="text-xs font-mono font-bold text-slate-900 tabular-nums mt-0.5">
                    {formatNPR(currentMonthDue || monthlyShare)}
                  </p>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setSelectedExamKey('ALL');
                    setPayAmount(String(Math.max(0, remainingDue || ledgerBalance)));
                    setRemarks('Full remaining balance clearance');
                  }}
                  className="p-2 rounded-lg border border-emerald-200 bg-emerald-50/70 hover:bg-emerald-100 text-left"
                >
                  <p className="text-[9.5px] font-semibold text-emerald-700 uppercase">Full Due</p>
                  <p className="text-xs font-mono font-bold text-slate-900 tabular-nums mt-0.5">
                    {formatNPR(remainingDue || ledgerBalance)}
                  </p>
                </button>
              </div>

              <Field label="Bill For (Term / Month / Lump-Sum)">
                <select className={inputCls} value={selectedExamKey} onChange={(e) => setSelectedExamKey(e.target.value)}>
                  <option value="ALL">All Terms / Lump-Sum Payment</option>
                  <option value="CURRENT_MONTH">Current Month ({currentMonthLabel})</option>
                  {termRows.map((t) => (
                    <option key={t.examConfigId} value={t.examConfigId}>
                      {t.order}. {t.name} (Due {formatNPR(t.dueAmount)})
                    </option>
                  ))}
                </select>
              </Field>

              <div className="grid grid-cols-2 gap-3">
                <Field label="Amount Received (NPR)" required>
                  <input
                    type="number"
                    min="1"
                    step="0.01"
                    required
                    className={`${inputCls} font-mono text-base font-bold text-blue-900`}
                    placeholder="0.00"
                    value={payAmount}
                    onChange={(e) => setPayAmount(e.target.value)}
                  />
                </Field>
                <Field label="Discount (Optional)">
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    className={`${inputCls} font-mono`}
                    value={discount}
                    onChange={(e) => setDiscount(e.target.value)}
                  />
                </Field>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <Field label="Payment Method">
                  <select className={inputCls} value={payMethod} onChange={(e) => setPayMethod(e.target.value as typeof payMethod)}>
                    <option value="Cash">Cash</option>
                    <option value="Bank Transfer">Bank Transfer</option>
                    <option value="Online">Online / QR</option>
                    <option value="Cheque">Cheque</option>
                  </select>
                </Field>
                <Field label="Reference # (Optional)">
                  <input className={inputCls} placeholder="e.g. eSewa / Bank Ref" value={referenceNo} onChange={(e) => setReferenceNo(e.target.value)} />
                </Field>
              </div>

              <Field label="Remarks">
                <input className={inputCls} placeholder="Paid by parent at counter" value={remarks} onChange={(e) => setRemarks(e.target.value)} />
              </Field>

              <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                <input type="checkbox" checked={autoPrint} onChange={(e) => setAutoPrint(e.target.checked)} />
                <Sparkles className="h-3.5 w-3.5 text-blue-600" />
                Automatically open printable QR Receipt after cutting bill
              </label>

              <button
                type="submit"
                disabled={busy}
                className="w-full h-11 rounded-xl bg-blue-700 hover:bg-blue-800 text-white font-bold text-sm inline-flex items-center justify-center gap-2 shadow-sm disabled:opacity-50"
              >
                <CheckCircle2 className="h-4 w-4" />
                {busy ? 'Cutting Bill...' : 'Cut Bill & Collect Payment'}
              </button>
            </form>

            {/* Recent Receipts for Instant Reprint */}
            <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-sm">
              <div className="px-4 py-3 border-b border-slate-100 flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Receipt className="h-4 w-4 text-slate-500" />
                  <h3 className="text-xs font-bold text-slate-900">Recent Receipts ({studentPayments.length})</h3>
                </div>
              </div>
              <div className="divide-y divide-slate-100 max-h-64 overflow-y-auto">
                {studentPayments.length === 0 ? (
                  <p className="p-4 text-xs text-slate-500 text-center">No payments recorded yet for this student.</p>
                ) : (
                  studentPayments.slice(0, 8).map((p) => (
                    <div key={p.id} className={`px-4 py-2.5 flex items-center justify-between text-xs ${p.isReversed ? 'opacity-50 line-through' : ''}`}>
                      <div>
                        <p className="font-mono font-semibold text-slate-900">{p.receiptNumber}</p>
                        <p className="text-[10.5px] text-slate-500">{p.paymentDateBs} BS · {p.paymentMethod}{p.examName ? ` · ${p.examName}` : ''}</p>
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="font-mono font-bold text-emerald-700 tabular-nums">{formatNPR(p.amount)}</span>
                        <button
                          type="button"
                          onClick={() => onPrint({ type: 'receipt', id: p.id })}
                          className="p-1.5 rounded border border-slate-200 hover:bg-slate-100 text-slate-600"
                          title="Print QR Receipt"
                        >
                          <Printer className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Lump-Sum Guardian Deal Modal (NOT Class-wise! Auto-split preview only) */}
      <Modal open={dealOpen} title={`Guardian Lump-Sum Deal — ${student?.fullName || ''}`} onClose={() => setDealOpen(false)} size="md">
        <form onSubmit={saveLumpSumDeal} className="space-y-4">
          <div className="p-3 rounded-lg bg-blue-50 border border-blue-200 text-xs text-blue-900">
            This is a <strong>one-time negotiated annual lump-sum ("Ek Mustha") agreement</strong> — <strong>NOT tied to class-wise fee structure</strong>. Balance is <strong>auto-split equally</strong> across all {examConfigs.length} configured exams (no manual %).
          </div>
          <Field label="Agreed Annual Lump-Sum Total (NPR)" required>
            <input
              type="number"
              min="0"
              step="1"
              required
              className={`${inputCls} font-mono text-base font-bold`}
              value={dealForm.agreedAmount}
              onChange={(e) => setDealForm({ ...dealForm, agreedAmount: e.target.value })}
            />
          </Field>
          <div className="border border-slate-200 rounded-xl overflow-hidden bg-slate-50/70">
            <div className="px-3 py-2 border-b border-slate-200 flex items-center justify-between text-[11px] font-bold text-slate-700">
              <span>Auto-Split Preview (Annual + Prev Due: {formatNPR(Number(dealForm.agreedAmount || 0) + previousDue)})</span>
              <span className="font-mono text-blue-700">{examConfigs.length} Terms</span>
            </div>
            <div className="divide-y divide-slate-200/70 text-xs">
              {computeAutoExamSplit(Number(dealForm.agreedAmount || 0) + previousDue, examConfigs).map((row) => (
                <div key={row.examConfigId} className="px-3 py-2 flex items-center justify-between">
                  <span className="text-slate-700">{row.order}. {row.name}</span>
                  <span className="font-mono font-semibold text-slate-900">
                    {formatNPR(row.amount)} <span className="text-[10px] text-slate-400">({row.sharePct}%)</span>
                  </span>
                </div>
              ))}
            </div>
          </div>
          <Field label="Agreement Notes">
            <textarea rows={2} className={inputCls} placeholder="e.g. Fixed lump-sum deal agreed with father" value={dealForm.notes} onChange={(e) => setDealForm({ ...dealForm, notes: e.target.value })} />
          </Field>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setDealOpen(false)} className={btnSecondaryCls}>Cancel</button>
            <button type="submit" disabled={busy} className={btnPrimaryCls}>Save Lump-Sum Deal</button>
          </div>
        </form>
      </Modal>

      {/* Dual Landscape Bill Modal */}
      <Modal open={dualOpen} title="Print Dual Student Bill (A4 Landscape)" onClose={() => setDualOpen(false)} size="md">
        <div className="space-y-4">
          <p className="text-xs text-slate-600">
            Left bill: <strong>{student?.fullName}</strong> ({student?.studentCode}). Choose the second student (or sibling) for the right half of the A4 Landscape page:
          </p>
          <Field label="Second Student (Right Bill)">
            <select className={inputCls} value={secondStudentId} onChange={(e) => setSecondStudentId(e.target.value)}>
              {data.students.filter((s) => s.id !== student?.id).map((s) => (
                <option key={s.id} value={s.id}>
                  {s.studentCode} — {s.fullName} ({className(s.classId)})
                </option>
              ))}
            </select>
          </Field>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setDualOpen(false)} className={btnSecondaryCls}>Cancel</button>
            <button
              type="button"
              disabled={!student || !secondStudentId}
              onClick={() => {
                if (!student) return;
                setDualOpen(false);
                onPrint({
                  type: 'dual_invoice_landscape',
                  studentId: student.id,
                  studentId2: secondStudentId,
                  orientation: 'landscape',
                });
              }}
              className={btnPrimaryCls}
            >
              <Printer className="h-3.5 w-3.5" /> Open Dual A4 Preview
            </button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
