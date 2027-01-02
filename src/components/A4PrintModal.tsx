import React, { useEffect, useState } from 'react';
import { Printer, Scissors, X } from 'lucide-react';
import QRCode from 'qrcode';
import { adToBs, formatNPR, formatBsReadable, nebGradeFromPercentage, todayKathmanduBs } from '../lib/bsDate.ts';
import {
  buildSiblingBillingGroups,
  computeAutoExamSplit,
  computeStudentTermSchedule,
  getCurrentBsYearMonth,
  getDefaultExamConfigs,
} from '../lib/billingHelpers.ts';
import type { ApiExam, ApiFeeInvoice, ApiStudent, BootstrapData, PrintDocumentRequest } from '../types.ts';

const CREST_IMG = '/src/assets/images/school_crest_emblem_1798804821206.jpg';

function QrBadge({ value, size = 60, label }: { value: string; size?: number; label?: string }) {
  const [src, setSrc] = useState<string>('');
  useEffect(() => {
    let active = true;
    QRCode.toDataURL(value || 'ORLIXA-VERIFY', {
      width: Math.max(96, size * 2),
      margin: 1,
      color: { dark: '#0B1F3A', light: '#FFFFFF' },
    })
      .then((url) => {
        if (active) setSrc(url);
      })
      .catch(() => {
        if (active) setSrc('');
      });
    return () => {
      active = false;
    };
  }, [value, size]);

  if (!src) {
    return (
      <div
        className="border border-dashed border-slate-300 rounded bg-slate-50 flex items-center justify-center text-[8px] text-slate-400 shrink-0"
        style={{ width: size, height: size }}
      >
        QR
      </div>
    );
  }
  return (
    <div className="text-center shrink-0">
      <img
        src={src}
        alt="Verification QR Code"
        className="border border-slate-200 rounded bg-white p-0.5 mx-auto"
        style={{ width: size, height: size }}
      />
      {label && <p className="text-[7.5px] font-mono text-slate-500 mt-0.5">{label}</p>}
    </div>
  );
}

export function A4PrintModal({
  req,
  data,
  onClose,
}: {
  req: PrintDocumentRequest | null;
  data: BootstrapData;
  onClose: () => void;
}) {
  if (!req) return null;
  const { school } = data;
  const isLandscape =
    req.orientation === 'landscape' ||
    req.type === 'dual_invoice_landscape' ||
    req.type === 'term_bill_bulk';
  const className = (id: string) => data.classes.find((c) => c.id === id)?.name || '-';
  const yearName = (id?: string) => data.academicYears.find((y) => y.id === id)?.name || '-';

  function SchoolHeader({ title, subtitle }: { title: string; subtitle?: string }) {
    return (
      <div className="border-b-2 pb-4 mb-5 flex items-center justify-between gap-4" style={{ borderColor: school.primaryColor || '#1D4ED8' }}>
        <div className="flex items-center gap-4">
          <img
            src={school.logoUrl || CREST_IMG}
            alt={school.officialName}
            referrerPolicy="no-referrer"
            className="h-16 w-16 object-contain border border-slate-200 rounded-lg p-1 bg-white"
          />
          <div>
            <h1 className="text-xl font-bold font-display tracking-tight" style={{ color: school.primaryColor || '#0B1F3A' }}>
              {school.officialName}
            </h1>
            <p className="text-xs text-slate-600 mt-0.5">
              {school.fullAddress || `${school.municipality ? school.municipality + ', ' : ''}${school.district}, ${school.province}`}
            </p>
            <p className="text-[11px] text-slate-500 mt-0.5">
              {school.phone && `Tel: ${school.phone}`}{school.email && ` · ${school.email}`}{school.panNumber && ` · PAN: ${school.panNumber}`}
            </p>
          </div>
        </div>
        <div className="text-right shrink-0">
          <p className="text-xs font-bold uppercase tracking-wider text-slate-900">{title}</p>
          {subtitle && <p className="text-[11px] font-mono text-slate-500 mt-0.5">{subtitle}</p>}
          <p className="text-[11px] text-slate-500 mt-1">{formatBsReadable(todayKathmanduBs())}</p>
        </div>
      </div>
    );
  }

  function SignatureFooter({ preparedBy }: { preparedBy?: string }) {
    return (
      <div className="mt-14 pt-6 flex items-end justify-between text-xs text-slate-700">
        <div className="text-center w-44">
          <div className="h-10 border-b border-slate-400 mb-1.5 flex items-end justify-center pb-1 font-medium">
            {preparedBy || ''}
          </div>
          <p className="font-semibold">Prepared By</p>
        </div>
        <div className="text-center">
          {school.stampUrl ? (
            <img src={school.stampUrl} alt="School Stamp" referrerPolicy="no-referrer" className="h-16 w-16 object-contain mx-auto opacity-85" />
          ) : (
            <div className="h-16 w-16 rounded-full border border-dashed border-slate-300 mx-auto flex items-center justify-center text-[9px] text-slate-400">
              Official Seal
            </div>
          )}
        </div>
        <div className="text-center w-44">
          <div className="h-10 border-b border-slate-400 mb-1.5 flex items-end justify-center">
            {school.principalSignatureUrl && (
              <img src={school.principalSignatureUrl} alt="Principal Signature" referrerPolicy="no-referrer" className="max-h-10 object-contain" />
            )}
          </div>
          <p className="font-semibold">Principal / Authorized</p>
          {school.principalName && <p className="text-[11px] text-slate-500">{school.principalName}</p>}
        </div>
      </div>
    );
  }

  function renderContent() {
    if (req!.type === 'term_bill_bulk') {
      const currentAy = data.academicYears.find((y) => y.isCurrent) || data.academicYears[0];
      const examConfigs = currentAy?.examConfigs?.length ? currentAy.examConfigs : getDefaultExamConfigs();
      const nowBs = getCurrentBsYearMonth();
      const bsYear = req!.bsYear ?? nowBs.bsYear;
      const bsMonth = req!.bsMonth ?? nowBs.bsMonth;
      const { groups, groupByStudentId } = buildSiblingBillingGroups(
        data.students.filter((s) => s.status === 'Active'),
        data.families || [],
        data.classes,
      );

      // Deduplicate by family group so siblings never get duplicate bills — only Eldest ("Daju") receives it!
      const requestedIds = req!.studentIds || [];
      const seenGroups = new Set<string>();
      const targetGroups = requestedIds.length > 0
        ? requestedIds
            .map((id) => groupByStudentId.get(id))
            .filter((g): g is NonNullable<typeof g> => {
              if (!g || seenGroups.has(g.groupId)) return false;
              seenGroups.add(g.groupId);
              return true;
            })
        : groups.filter((g) => !req!.classId || g.recipient.classId === req!.classId);

      if (targetGroups.length === 0) {
        return <p className="p-8 text-sm text-slate-500">No term bills selected to print.</p>;
      }

      const todayBs = todayKathmanduBs();

      // Chunk envelopes into pairs of 2 per A4 Landscape sheet!
      const pairs: Array<Array<(typeof targetGroups)[number]>> = [];
      for (let i = 0; i < targetGroups.length; i += 2) {
        pairs.push(targetGroups.slice(i, i + 2));
      }

      const renderHalfTermBill = (grp: (typeof targetGroups)[number]) => {
        const rec = grp.recipient;
        const memberRows = grp.members.map((m) => {
          const plan =
            data.studentFeePlans.find((p) => p.studentId === m.id && (!currentAy || p.academicYearId === currentAy.id)) ||
            data.studentFeePlans.find((p) => p.studentId === m.id);
          const sc = computeStudentTermSchedule({
            student: m,
            plan,
            examConfigs,
            payments: data.feePayments,
            bsYear,
            bsMonth,
          });
          return { student: m, schedule: sc };
        });

        const prog = memberRows[0].schedule.progress;
        const totalAnnual = memberRows.reduce((s, r) => s + r.schedule.annualTarget, 0);
        const totalPrevDue = memberRows.reduce((s, r) => s + r.schedule.previousDue, 0);
        const totalWithPrev = Math.round((totalAnnual + totalPrevDue) * 100) / 100;
        const totalPayableTillMonth = memberRows.reduce((s, r) => s + r.schedule.totalPayableUpToMonth, 0);
        const totalPaid = memberRows.reduce((s, r) => s + r.schedule.paidTotal, 0);
        const totalDueNow = memberRows.reduce((s, r) => s + r.schedule.totalDueUpToMonth, 0);
        const qrPayload = `SCHOOLOS|TERMBILL|DAJU:${rec.studentCode}|MEMBERS:${grp.members.length}|MONTH:${prog.bsYear}-${prog.bsMonth}|DUE:${totalDueNow}`;

        return (
          <div className="h-full flex flex-col justify-between p-[8mm] bg-white text-slate-900">
            <div>
              {/* Compact Blue Header */}
              <div className="border-b-2 pb-2.5 mb-2.5 flex items-center justify-between gap-2" style={{ borderColor: school.primaryColor || '#1D4ED8' }}>
                <div className="flex items-center gap-2 min-w-0">
                  <img
                    src={school.logoUrl || CREST_IMG}
                    alt={school.officialName}
                    referrerPolicy="no-referrer"
                    className="h-10 w-10 object-contain border border-slate-200 rounded p-0.5 bg-white shrink-0"
                  />
                  <div className="min-w-0">
                    <h2 className="text-[13px] font-bold font-display leading-tight truncate" style={{ color: school.primaryColor || '#0B1F3A' }}>
                      {school.officialName}
                    </h2>
                    <p className="text-[8.5px] text-slate-600 truncate">
                      {school.fullAddress || `${school.district}, ${school.province}`}
                      {school.phone ? ` · Tel: ${school.phone}` : ''}
                    </p>
                  </div>
                </div>
                <div className="text-right shrink-0">
                  <p className="text-[9.5px] font-bold uppercase tracking-wide text-blue-800">
                    {grp.isFamilyBundle ? 'FAMILY TERM BILL' : 'TERM FEE BILL'}
                  </p>
                  <p className="text-[8.5px] font-mono text-slate-500">{prog.monthNameEn} {prog.bsYear} BS</p>
                  <p className="text-[8px] text-slate-500">Exams: {prog.reachedCount}/{prog.totalExams}</p>
                </div>
              </div>

              {/* Recipient / Student Box */}
              <div className="grid grid-cols-2 gap-2 text-[9.5px] bg-blue-50/70 border border-blue-200 rounded p-2 mb-2.5">
                <div className="min-w-0">
                  <p className="text-[8px] font-bold uppercase text-blue-700">
                    {grp.isFamilyBundle ? 'Bill Recipient (Daju / Eldest)' : 'Student'}
                  </p>
                  <p className="font-bold text-slate-900 truncate">{rec.fullName}</p>
                  <p className="text-slate-600 font-mono text-[8.5px]">{rec.studentCode} · {className(rec.classId)} · Roll {rec.rollNumber}</p>
                </div>
                <div className="text-right min-w-0">
                  <p className="text-[8px] font-bold uppercase text-blue-700">Guardian / Session</p>
                  <p className="font-semibold text-slate-800 truncate">{grp.parentName}</p>
                  <p className="text-slate-600 text-[8.5px]">{grp.contactNumber} · {currentAy?.name || '-'}</p>
                </div>
              </div>

              {grp.isFamilyBundle && (
                <div className="mb-2 px-2 py-1 rounded bg-amber-50 border border-amber-200 text-[8.5px] text-amber-950">
                  <strong>Combined Bill ({grp.members.length} Siblings):</strong> Handed ONLY to eldest sibling <strong>{rec.fullName}</strong>.
                </div>
              )}

              {/* Student / Family Summary Table */}
              <table className="w-full text-[9px] border border-blue-200 mb-2">
                <thead className="bg-blue-700 text-white">
                  <tr>
                    <th className="p-1.5 text-left">Student (Class)</th>
                    <th className="p-1.5 text-right">Annual</th>
                    <th className="p-1.5 text-right">Prev Due</th>
                    <th className="p-1.5 text-right">Paid</th>
                    <th className="p-1.5 text-right">Due Now</th>
                  </tr>
                </thead>
                <tbody>
                  {memberRows.map((mr, idx) => (
                    <tr key={mr.student.id} className="border-b border-slate-200">
                      <td className="p-1.5">
                        <span className="font-semibold text-slate-900">{mr.student.fullName}</span>{' '}
                        <span className="text-[8px] text-slate-500">({className(mr.student.classId)})</span>
                        {idx === 0 && grp.isFamilyBundle && <span className="ml-1 text-[7.5px] font-bold text-amber-700">[Daju]</span>}
                      </td>
                      <td className="p-1.5 text-right font-mono">{formatNPR(mr.schedule.annualTarget)}</td>
                      <td className="p-1.5 text-right font-mono text-amber-800">{formatNPR(mr.schedule.previousDue)}</td>
                      <td className="p-1.5 text-right font-mono text-emerald-700">{formatNPR(mr.schedule.paidTotal)}</td>
                      <td className="p-1.5 text-right font-mono font-bold text-rose-700">{formatNPR(mr.schedule.totalDueUpToMonth)}</td>
                    </tr>
                  ))}
                  <tr className="bg-blue-50 font-bold border-t border-blue-300">
                    <td className="p-1.5 text-right">Total (Annual + Due: {formatNPR(totalWithPrev)})</td>
                    <td className="p-1.5 text-right font-mono">{formatNPR(totalAnnual)}</td>
                    <td className="p-1.5 text-right font-mono text-amber-800">{formatNPR(totalPrevDue)}</td>
                    <td className="p-1.5 text-right font-mono text-emerald-700">{formatNPR(totalPaid)}</td>
                    <td className="p-1.5 text-right font-mono text-blue-900">{formatNPR(totalDueNow)}</td>
                  </tr>
                </tbody>
              </table>

              {/* Auto-Split Term Breakdown (Annual + Prev Due equally split) */}
              {!grp.isFamilyBundle && (
                <table className="w-full text-[8.5px] border border-slate-200 mb-2">
                  <thead className="bg-slate-100 text-slate-700">
                    <tr>
                      <th className="p-1 text-left">Term / Exam (Auto-Split: Annual + Due)</th>
                      <th className="p-1 text-right">Share</th>
                      <th className="p-1 text-right">Paid</th>
                      <th className="p-1 text-right">Due</th>
                      <th className="p-1 text-center">Stage</th>
                    </tr>
                  </thead>
                  <tbody>
                    {memberRows[0].schedule.terms.map((t) => (
                      <tr key={t.id} className={`border-b border-slate-100 ${t.reachedByMonth ? '' : 'text-slate-400'}`}>
                        <td className="p-1 font-medium">{t.order}. {t.name}</td>
                        <td className="p-1 text-right font-mono">{formatNPR(t.expectedAmount)}</td>
                        <td className="p-1 text-right font-mono text-emerald-700">{formatNPR(t.paidAmount)}</td>
                        <td className="p-1 text-right font-mono font-semibold text-rose-700">{formatNPR(t.dueAmount)}</td>
                        <td className="p-1 text-center text-[8px]">
                          {t.monthState === 'completed' ? 'Done' : t.monthState === 'current_month' ? 'Now' : 'Next'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}

              {/* Prominent Payable Summary Box */}
              <div className="bg-blue-700 text-white rounded px-3 py-2 flex items-center justify-between text-[10px]">
                <div>
                  <p className="opacity-85 text-[8px] uppercase font-semibold">Payable Till {prog.monthNameEn} ({prog.reachedCount}/{prog.totalExams} Exams)</p>
                  <p className="font-mono font-semibold text-[9.5px]">{formatNPR(totalPayableTillMonth)} − Paid {formatNPR(totalPaid)}</p>
                </div>
                <div className="text-right">
                  <p className="opacity-85 text-[8px] uppercase font-semibold">Net Due Now</p>
                  <p className="font-mono font-bold text-sm">{formatNPR(totalDueNow)}</p>
                </div>
              </div>
            </div>

            {/* Footer with QR & Signatures */}
            <div className="mt-3 pt-2 border-t border-slate-200">
              <div className="flex items-center justify-between gap-2 mb-3">
                <div className="text-[8px] text-slate-600 leading-snug">
                  <p className="font-bold text-slate-800">Bring this bill when paying at the school counter.</p>
                  <p>Issued: {formatBsReadable(todayBs)} · Auto-split (Annual + Prev Due)</p>
                </div>
                <QrBadge value={qrPayload} size={46} label={rec.studentCode} />
              </div>
              <div className="flex items-end justify-between text-[8.5px] text-slate-600 pt-2">
                <div className="w-28 text-center">
                  <div className="h-5 border-b border-slate-400 mb-0.5" />
                  <p className="font-semibold">Accountant</p>
                </div>
                <div className="w-28 text-center">
                  <div className="h-5 border-b border-slate-400 mb-0.5 flex items-end justify-center">
                    {school.principalSignatureUrl && (
                      <img src={school.principalSignatureUrl} alt="Principal" referrerPolicy="no-referrer" className="max-h-5 object-contain" />
                    )}
                  </div>
                  <p className="font-semibold">Principal / Seal</p>
                </div>
              </div>
            </div>
          </div>
        );
      };

      return (
        <div>
          {pairs.map((pair, pIdx) => (
            <div
              key={`pair-${pIdx}`}
              className={`w-[297mm] h-[206mm] bg-white grid grid-cols-2 relative overflow-hidden ${pIdx < pairs.length - 1 ? 'print-page-break' : ''}`}
            >
              {/* Left Bill */}
              <div className="h-full border-r border-dashed border-slate-400 relative">
                {renderHalfTermBill(pair[0])}
              </div>
              {/* Scissors Cut Markers on Center Line */}
              <div className="absolute left-1/2 top-2 -translate-x-1/2 bg-white px-0.5 text-slate-400 z-10">
                <Scissors className="h-3.5 w-3.5 rotate-90" />
              </div>
              <div className="absolute left-1/2 bottom-2 -translate-x-1/2 bg-white px-0.5 text-slate-400 z-10">
                <Scissors className="h-3.5 w-3.5 -rotate-90" />
              </div>
              {/* Right Bill */}
              <div className="h-full">
                {pair[1] ? (
                  renderHalfTermBill(pair[1])
                ) : (
                  <div className="h-full flex items-center justify-center text-xs text-slate-300 border border-dashed border-slate-200 m-[8mm] rounded-lg">
                    Blank / Reserve Half-Sheet
                  </div>
                )}
              </div>
            </div>
          ))}
        </div>
      );
    }

    if (req!.type === 'all_terms_bill' || req!.type === 'term_bill') {
      const st = data.students.find((s) => s.id === req!.studentId);
      if (!st) return <p className="text-sm text-slate-500">Student not found.</p>;
      const currentAy = data.academicYears.find((y) => y.isCurrent) || data.academicYears[0];
      const examConfigs = currentAy?.examConfigs?.length ? currentAy.examConfigs : getDefaultExamConfigs();
      const plan =
        data.studentFeePlans.find((p) => p.studentId === st.id && (!currentAy || p.academicYearId === currentAy.id)) ||
        data.studentFeePlans.find((p) => p.studentId === st.id);
      const todayBs = todayKathmanduBs();
      const nowBs = getCurrentBsYearMonth();
      const sc = computeStudentTermSchedule({
        student: st,
        plan,
        examConfigs,
        payments: data.feePayments,
        bsYear: req!.bsYear ?? nowBs.bsYear,
        bsMonth: req!.bsMonth ?? nowBs.bsMonth,
      });
      const deal = st.yearlyGuardianDeal;
      const hasDeal = sc.hasDeal;
      const annualTarget = sc.annualTarget;
      const previousDue = sc.previousDue;
      const discount = sc.discount;
      const paidTotal = sc.paidTotal;
      const remainingTotal = sc.remainingTotal;
      const bsMonthNum = sc.progress.bsMonth;
      const monthlyRate = sc.monthlyRate;
      const expectedByMonth = sc.expectedByMonth;
      const monthDue = sc.currentMonthDue;
      const monthLabel = req!.monthLabel || sc.progress.monthLabel;

      const terms = sc.terms.map((t) => ({
        id: t.examConfigId,
        order: t.order,
        name: t.name,
        expected: t.expectedAmount,
        paid: t.paidAmount,
        due: t.dueAmount,
        status: t.status,
      }));

      const isSingleTerm = req!.type === 'term_bill';
      const focusedTerm = isSingleTerm
        ? terms.find((t) => t.id === req!.examinationId || t.name === req!.termLabel) || {
            id: req!.examinationId || 'term',
            order: 1,
            name: req!.termLabel || 'Current Term Examination',
            expected: req!.termAmount ?? annualTarget,
            paid: 0,
            due: req!.termAmount ?? remainingTotal,
            status: 'Due',
          }
        : null;
      const qrPayload = `SCHOOLOS|${isSingleTerm ? 'TERM' : 'ALLTERMS'}|STU:${st.studentCode}|ANNUAL:${annualTarget}|PAID:${paidTotal}|DUE:${remainingTotal}|DATE:${todayBs}BS`;

      return (
        <div className="p-[16mm]">
          <SchoolHeader
            title={isSingleTerm ? `${focusedTerm!.name} — Fee Bill` : 'All Terms Annual Fee Bill'}
            subtitle={`${st.studentCode} · ${yearName(currentAy?.id)}`}
          />
          <div className="grid grid-cols-2 gap-4 text-xs mb-5 bg-blue-50/70 p-4 rounded-lg border border-blue-200">
            <div className="space-y-0.5">
              <p className="text-blue-700 font-semibold uppercase text-[10px]">Student Details</p>
              <p className="font-bold text-slate-900 text-sm">{st.fullName}</p>
              <p className="text-slate-600">ID: <span className="font-mono">{st.studentCode}</span> · Class: {className(st.classId)} · Roll: {st.rollNumber}</p>
              <p className="text-slate-600">Guardian: {st.guardianName || '-'} {st.guardianPhone ? `(${st.guardianPhone})` : ''}</p>
            </div>
            <div className="text-right space-y-0.5">
              <p className="text-blue-700 font-semibold uppercase text-[10px]">Billing Basis</p>
              <p className="font-bold text-slate-900 text-sm">
                {hasDeal ? 'Guardian Lump-Sum Deal' : 'Annual Fee Plan'}
              </p>
              <p className="text-slate-600">Session: {currentAy?.name || '-'}</p>
              <p className="text-slate-600">Nepali Month: {monthLabel}</p>
            </div>
          </div>

          {hasDeal && (
            <div className="mb-4 px-3.5 py-2.5 rounded-lg bg-sky-50 border border-sky-200 text-[11px] text-sky-950 flex justify-between items-center">
              <span><strong>Ek Mustha Guardian Agreement:</strong> {formatNPR(deal!.agreedAmount)} {deal!.notes ? `— ${deal!.notes}` : ''}</span>
              <span className="font-mono text-[10px] text-sky-800">Not Class-wise</span>
            </div>
          )}

          {isSingleTerm && focusedTerm ? (
            <table className="w-full text-xs border border-blue-200 mb-5">
              <thead className="bg-blue-700 text-white">
                <tr>
                  <th className="p-2.5 text-left">Fee Particular</th>
                  <th className="p-2.5 text-right">Amount (NPR)</th>
                </tr>
              </thead>
              <tbody>
                <tr className="border-b border-slate-200"><td className="p-2.5 font-semibold">{focusedTerm.name} Fee Share (Auto-Split: Annual + Due)</td><td className="p-2.5 text-right font-mono">{formatNPR(focusedTerm.expected)}</td></tr>
                <tr className="border-b border-slate-200"><td className="p-2.5 text-emerald-700">Paid Against This Term</td><td className="p-2.5 text-right font-mono text-emerald-700">- {formatNPR(focusedTerm.paid)}</td></tr>
                <tr className="bg-blue-50 font-bold"><td className="p-2.5">This Term Balance Due</td><td className="p-2.5 text-right font-mono text-blue-900">{formatNPR(focusedTerm.due)}</td></tr>
                {previousDue > 0 && <tr className="border-b border-slate-200 bg-amber-50/60"><td className="p-2.5 text-amber-800">Previous Year Due (Included in Auto-Split)</td><td className="p-2.5 text-right font-mono text-amber-800">{formatNPR(previousDue)}</td></tr>}
                <tr className="border-b border-slate-200"><td className="p-2.5 text-slate-600">Total Paid This Year (All Terms)</td><td className="p-2.5 text-right font-mono">{formatNPR(paidTotal)}</td></tr>
                <tr className="bg-blue-700 text-white font-bold"><td className="p-2.5">Total Remaining Annual + Due Account Balance</td><td className="p-2.5 text-right font-mono">{formatNPR(remainingTotal)}</td></tr>
              </tbody>
            </table>
          ) : (
            <table className="w-full text-xs border border-blue-200 mb-5">
              <thead className="bg-blue-700 text-white">
                <tr>
                  <th className="p-2.5 text-left">#</th>
                  <th className="p-2.5 text-left">Term / Examination (Auto-Split: Annual + Due)</th>
                  <th className="p-2.5 text-right">Term Fee</th>
                  <th className="p-2.5 text-right">Paid</th>
                  <th className="p-2.5 text-right">Due</th>
                  <th className="p-2.5 text-center">Status</th>
                </tr>
              </thead>
              <tbody>
                {terms.map((t) => (
                  <tr key={t.id} className="border-b border-slate-200">
                    <td className="p-2.5">{t.order}</td>
                    <td className="p-2.5 font-medium">{t.name}</td>
                    <td className="p-2.5 text-right font-mono tabular-nums">{formatNPR(t.expected)}</td>
                    <td className="p-2.5 text-right font-mono tabular-nums text-emerald-700">{formatNPR(t.paid)}</td>
                    <td className="p-2.5 text-right font-mono tabular-nums font-semibold text-rose-700">{formatNPR(t.due)}</td>
                    <td className="p-2.5 text-center font-semibold">{t.status}</td>
                  </tr>
                ))}
                {previousDue > 0 && (
                  <tr className="border-b border-slate-200 bg-amber-50/60">
                    <td colSpan={2} className="p-2.5 font-semibold text-amber-800">Note: Includes Previous Year Due</td>
                    <td className="p-2.5 text-right font-mono text-amber-800">{formatNPR(previousDue)}</td>
                    <td colSpan={3} className="p-2.5 text-right text-[10px] text-amber-700">Already auto-split across terms above</td>
                  </tr>
                )}
                {discount > 0 && !hasDeal && (
                  <tr className="border-b border-slate-200">
                    <td colSpan={2} className="p-2.5 text-right text-slate-600">Discount / Concession Allowed</td>
                    <td className="p-2.5 text-right font-mono">- {formatNPR(discount)}</td>
                    <td colSpan={3}></td>
                  </tr>
                )}
                <tr className="bg-blue-50 font-bold border-t-2 border-blue-300">
                  <td colSpan={2} className="p-2.5 text-right">Total Annual + Previous Due</td>
                  <td className="p-2.5 text-right font-mono">{formatNPR(annualTarget + previousDue)}</td>
                  <td className="p-2.5 text-right font-mono text-emerald-700">{formatNPR(paidTotal)}</td>
                  <td className="p-2.5 text-right font-mono text-blue-900">{formatNPR(remainingTotal)}</td>
                  <td></td>
                </tr>
              </tbody>
            </table>
          )}

          <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 text-[11px] flex flex-wrap justify-between gap-2 mb-5">
            <span><strong>Current Month ({monthLabel}):</strong> Monthly Share {formatNPR(monthlyRate)}</span>
            <span><strong>Expected Till Month {bsMonthNum}/12:</strong> {formatNPR(expectedByMonth)}</span>
            <span className={`font-bold ${monthDue > 0 ? 'text-rose-700' : 'text-emerald-700'}`}>
              {monthDue > 0 ? `Month Due: ${formatNPR(monthDue)}` : 'Current Month Cleared'}
            </span>
          </div>

          <div className="flex items-center justify-between gap-4 border-t border-slate-200 pt-4">
            <div className="text-[10px] text-slate-500 space-y-0.5">
              <p className="font-semibold text-slate-700">Please bring this bill while submitting fees at the school counter.</p>
              <p>Scan QR code to verify student fee balance · Issued on {formatBsReadable(todayBs)}.</p>
            </div>
            <QrBadge value={qrPayload} size={64} label={st.studentCode} />
          </div>
          <SignatureFooter />
        </div>
      );
    }

    if (req!.type === 'invoice') {
      const inv = data.feeInvoices.find((i) => i.id === req!.id);
      const st = data.students.find((s) => s.id === inv?.studentId);
      if (!inv || !st) return <p className="text-sm text-slate-500">Invoice not found.</p>;
      const plan = data.studentFeePlans.find((p) => p.studentId === st.id);
      const qrPayload = `SCHOOLOS|INV:${inv.invoiceNumber}|STU:${st.studentCode}|AMT:${inv.totalAmount}|PAID:${inv.paidAmount}|BAL:${Math.max(0, inv.totalAmount - inv.paidAmount)}`;
      return (
        <div className="p-[16mm]">
          <SchoolHeader title="Fee Invoice" subtitle={inv.invoiceNumber} />
          <div className="grid grid-cols-2 gap-4 text-xs mb-6 bg-blue-50/70 p-4 rounded-lg border border-blue-200">
            <div>
              <p className="text-blue-700 font-semibold uppercase text-[10px]">Student Details</p>
              <p className="font-bold text-slate-900 text-sm mt-0.5">{st.fullName}</p>
              <p className="text-slate-600 mt-0.5">ID: <span className="font-mono">{st.studentCode}</span> · Class: {className(st.classId)} · Roll: {st.rollNumber}</p>
              {st.guardianName && <p className="text-slate-600">Guardian: {st.guardianName} {st.guardianPhone ? `(${st.guardianPhone})` : ''}</p>}
            </div>
            <div className="text-right">
              <p className="text-blue-700 font-semibold uppercase text-[10px]">Billing Period</p>
              <p className="font-bold text-slate-900 text-sm mt-0.5">{inv.billingPeriod}</p>
              <p className="text-slate-600 mt-0.5">Due: {inv.dueDateBs || adToBs(inv.dueDateAd)} BS</p>
              <p className="text-slate-600">Year: {yearName(plan?.academicYearId || st.academicYearId)}</p>
            </div>
          </div>
          <table className="w-full text-xs border border-blue-200">
            <thead className="bg-blue-700 text-white">
              <tr><th className="p-2.5 text-left">#</th><th className="p-2.5 text-left">Fee Particular</th><th className="p-2.5 text-right">Amount (NPR)</th></tr>
            </thead>
            <tbody>
              {inv.items.map((item, idx) => (
                <tr key={idx} className="border-b border-slate-200"><td className="p-2.5">{idx + 1}</td><td className="p-2.5">{item.name}</td><td className="p-2.5 text-right font-mono tabular-nums">{formatNPR(item.amount)}</td></tr>
              ))}
              {plan && plan.previousYearDue > 0 && (
                <tr className="border-b border-slate-200 bg-amber-50/50"><td colSpan={2} className="p-2.5 text-right text-amber-800">Previous Year Due (Memo)</td><td className="p-2.5 text-right font-mono text-amber-800">{formatNPR(plan.previousYearDue)}</td></tr>
              )}
              {inv.discount > 0 && <tr className="border-b border-slate-200"><td colSpan={2} className="p-2.5 text-right">Discount</td><td className="p-2.5 text-right font-mono">- {formatNPR(inv.discount)}</td></tr>}
              {inv.fine > 0 && <tr className="border-b border-slate-200"><td colSpan={2} className="p-2.5 text-right">Late Fine</td><td className="p-2.5 text-right font-mono">+ {formatNPR(inv.fine)}</td></tr>}
              <tr className="bg-blue-50 font-bold"><td colSpan={2} className="p-2.5 text-right">Total Invoice Amount</td><td className="p-2.5 text-right font-mono">{formatNPR(inv.totalAmount)}</td></tr>
              <tr><td colSpan={2} className="p-2.5 text-right text-emerald-700">Paid Amount</td><td className="p-2.5 text-right font-mono text-emerald-700">{formatNPR(inv.paidAmount)}</td></tr>
              <tr className="bg-slate-100 font-bold"><td colSpan={2} className="p-2.5 text-right">Remaining Balance (Invoice)</td><td className="p-2.5 text-right font-mono">{formatNPR(Math.max(0, inv.totalAmount - inv.paidAmount))}</td></tr>
              <tr className="bg-blue-700/10 font-bold text-blue-900"><td colSpan={2} className="p-2.5 text-right">Total Account Due (Closing)</td><td className="p-2.5 text-right font-mono">{formatNPR(st.balance)}</td></tr>
            </tbody>
          </table>
          <div className="mt-5 flex items-center justify-between gap-4 border-t border-slate-200 pt-4">
            <div className="text-[10px] text-slate-500 space-y-0.5">
              <p className="font-semibold text-slate-700">Verify this invoice by scanning the QR code.</p>
              <p>Issued by {school.officialName} · Computer-generated financial document.</p>
              {school.footerText && <p className="italic">{school.footerText}</p>}
            </div>
            <QrBadge value={qrPayload} size={68} label={inv.invoiceNumber} />
          </div>
          <SignatureFooter />
        </div>
      );
    }

    if (req!.type === 'dual_invoice_landscape') {
      const resolvePanel = (studentId?: string, invoiceId?: string) => {
        const inv = invoiceId ? data.feeInvoices.find((i) => i.id === invoiceId) : undefined;
        const st =
          (studentId ? data.students.find((s) => s.id === studentId) : undefined) ||
          (inv ? data.students.find((s) => s.id === inv.studentId) : undefined);
        return { st, inv };
      };
      const left = resolvePanel(req!.studentId, req!.id);
      const right = resolvePanel(req!.studentId2, req!.invoiceId2);

      const renderHalfBill = (
        slot: { st?: ApiStudent; inv?: ApiFeeInvoice },
        copyLabel: string
      ) => {
        const { st, inv } = slot;
        if (!st) {
          return (
            <div className="p-6 flex items-center justify-center text-xs text-slate-400 h-full">
              Select a student for {copyLabel}
            </div>
          );
        }
        const plan = data.studentFeePlans.find((p) => p.studentId === st.id);
        const studentInvoices = data.feeInvoices.filter((i) => i.studentId === st.id);
        const activeInv = inv || studentInvoices[studentInvoices.length - 1];
        const totalPaid = data.feePayments
          .filter((p) => p.studentId === st.id && !p.isReversed && !p.isRefund)
          .reduce((sum, p) => sum + p.amount, 0);
        const previousDue = plan?.previousYearDue ?? 0;
        const currentTotal = activeInv ? activeInv.totalAmount : Math.max(0, (plan?.annualTotalFee ?? 0) - (plan?.discount ?? 0));
        const paidShown = activeInv ? activeInv.paidAmount : totalPaid;
        const remainingDue = Math.max(0, st.balance);
        const refCode = activeInv ? activeInv.invoiceNumber : `ACC-${st.studentCode}`;
        const qrPayload = `SCHOOLOS|BILL:${refCode}|STU:${st.studentCode}|NAME:${st.fullName}|DUE:${remainingDue}|DATE:${todayKathmanduBs()}BS`;

        return (
          <div className="p-[8mm] flex flex-col justify-between h-full text-[10.5px]">
            <div>
              {/* Blue & White Compact Header */}
              <div className="rounded-lg bg-gradient-to-r from-[#0B1F3A] to-blue-700 text-white px-3 py-2.5 flex items-center justify-between gap-2 mb-3">
                <div className="flex items-center gap-2 min-w-0">
                  <img
                    src={school.logoUrl || CREST_IMG}
                    alt={school.officialName}
                    referrerPolicy="no-referrer"
                    className="h-10 w-10 rounded bg-white p-0.5 object-contain shrink-0"
                  />
                  <div className="min-w-0 leading-tight">
                    <p className="font-bold text-xs truncate">{school.officialName}</p>
                    <p className="text-[8.5px] opacity-90 truncate">
                      {school.fullAddress || [school.municipality, school.district].filter(Boolean).join(', ')}
                    </p>
                    <p className="text-[8px] opacity-85 truncate">
                      {[school.phone ? `Tel: ${school.phone}` : '', school.panNumber ? `PAN: ${school.panNumber}` : ''].filter(Boolean).join(' · ')}
                    </p>
                  </div>
                </div>
                <div className="text-right shrink-0">
                  <p className="text-[9px] font-bold uppercase tracking-wider bg-white/15 px-1.5 py-0.5 rounded">{copyLabel}</p>
                  <p className="text-[9px] font-mono mt-0.5">{refCode}</p>
                </div>
              </div>

              {/* Student Meta */}
              <div className="grid grid-cols-2 gap-2 bg-blue-50/70 border border-blue-200 rounded-lg p-2.5 mb-3 text-[10px]">
                <div className="space-y-0.5">
                  <p className="font-bold text-slate-900 text-[11px]">{st.fullName}</p>
                  <p className="text-slate-600">ID: <span className="font-mono">{st.studentCode}</span></p>
                  <p className="text-slate-600">Class: {className(st.classId)} · Roll: {st.rollNumber}</p>
                </div>
                <div className="text-right space-y-0.5">
                  <p className="text-slate-600">Date: {todayKathmanduBs()} BS</p>
                  <p className="text-slate-600">{formatBsReadable(todayKathmanduBs())}</p>
                  <p className="text-slate-600">Year: {yearName(plan?.academicYearId || st.academicYearId)}</p>
                </div>
              </div>

              {/* Fee Particulars Table */}
              <table className="w-full border border-blue-200 text-[10px]">
                <thead className="bg-blue-700 text-white">
                  <tr>
                    <th className="p-1.5 text-left w-7">#</th>
                    <th className="p-1.5 text-left">Fee Particulars</th>
                    <th className="p-1.5 text-right w-24">Amount (NPR)</th>
                  </tr>
                </thead>
                <tbody>
                  {activeInv && activeInv.items.length > 0 ? (
                    activeInv.items.map((item, idx) => (
                      <tr key={idx} className="border-b border-slate-200">
                        <td className="p-1.5">{idx + 1}</td>
                        <td className="p-1.5">{item.name}</td>
                        <td className="p-1.5 text-right font-mono tabular-nums">{formatNPR(item.amount)}</td>
                      </tr>
                    ))
                  ) : plan && plan.installments.length > 0 ? (
                    plan.installments.map((inst, idx) => (
                      <tr key={inst.id} className="border-b border-slate-200">
                        <td className="p-1.5">{idx + 1}</td>
                        <td className="p-1.5">{inst.examName} ({inst.status})</td>
                        <td className="p-1.5 text-right font-mono tabular-nums">{formatNPR(inst.amount)}</td>
                      </tr>
                    ))
                  ) : (
                    <tr className="border-b border-slate-200">
                      <td className="p-1.5">1</td>
                      <td className="p-1.5">Annual Tuition &amp; Academic Fee Account</td>
                      <td className="p-1.5 text-right font-mono tabular-nums">{formatNPR(currentTotal)}</td>
                    </tr>
                  )}
                  {previousDue > 0 && (
                    <tr className="border-b border-slate-200 bg-amber-50/60">
                      <td colSpan={2} className="p-1.5 text-right text-amber-800">Previous Year Due</td>
                      <td className="p-1.5 text-right font-mono text-amber-800">{formatNPR(previousDue)}</td>
                    </tr>
                  )}
                  {activeInv && activeInv.discount > 0 && (
                    <tr className="border-b border-slate-200">
                      <td colSpan={2} className="p-1.5 text-right">Discount</td>
                      <td className="p-1.5 text-right font-mono">- {formatNPR(activeInv.discount)}</td>
                    </tr>
                  )}
                  {activeInv && activeInv.fine > 0 && (
                    <tr className="border-b border-slate-200">
                      <td colSpan={2} className="p-1.5 text-right">Late Fine</td>
                      <td className="p-1.5 text-right font-mono">+ {formatNPR(activeInv.fine)}</td>
                    </tr>
                  )}
                  <tr className="bg-blue-50 font-semibold border-b border-blue-200">
                    <td colSpan={2} className="p-1.5 text-right">Current Billed / Plan</td>
                    <td className="p-1.5 text-right font-mono">{formatNPR(currentTotal)}</td>
                  </tr>
                  <tr className="border-b border-slate-200">
                    <td colSpan={2} className="p-1.5 text-right text-emerald-700 font-semibold">Paid Amount</td>
                    <td className="p-1.5 text-right font-mono text-emerald-700 font-semibold">{formatNPR(paidShown)}</td>
                  </tr>
                  <tr className="bg-blue-700 text-white font-bold">
                    <td colSpan={2} className="p-1.5 text-right">Remaining Account Due</td>
                    <td className="p-1.5 text-right font-mono">{formatNPR(remainingDue)}</td>
                  </tr>
                </tbody>
              </table>

              <p className="text-[9px] text-slate-500 mt-2">
                {activeInv ? `Period: ${activeInv.billingPeriod} · Due: ${activeInv.dueDateBs} BS` : `Guardian: ${st.guardianName || '-'} (${st.guardianPhone || '-'})`}
              </p>
            </div>

            {/* Footer with QR + Signatures */}
            <div className="mt-4 pt-3 border-t border-slate-200 flex items-end justify-between gap-2">
              <QrBadge value={qrPayload} size={52} label="VERIFY" />
              <div className="flex items-end gap-5 text-[9px] text-slate-700">
                <div className="text-center w-24">
                  <div className="h-7 border-b border-slate-400 mb-1" />
                  <p className="font-semibold">Accountant</p>
                </div>
                <div className="text-center w-24">
                  <div className="h-7 border-b border-slate-400 mb-1 flex items-end justify-center">
                    {school.principalSignatureUrl && (
                      <img src={school.principalSignatureUrl} alt="Principal" referrerPolicy="no-referrer" className="max-h-6 object-contain" />
                    )}
                  </div>
                  <p className="font-semibold">Authorized</p>
                </div>
              </div>
            </div>
          </div>
        );
      };

      return (
        <div className="relative h-full min-h-[205mm] grid grid-cols-2 divide-x-2 divide-dashed divide-slate-400 bg-white">
          <div className="pointer-events-none absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 bg-white px-1 py-1.5 rounded-full border border-slate-300 text-slate-500 z-10 flex flex-col items-center">
            <Scissors className="h-3.5 w-3.5 rotate-90" />
          </div>
          {renderHalfBill(left, 'Student Bill 1')}
          {renderHalfBill(right, 'Student Bill 2')}
        </div>
      );
    }

    if (req!.type === 'receipt') {
      const p = data.feePayments.find((x) => x.id === req!.id);
      const st = data.students.find((s) => s.id === p?.studentId);
      if (!p || !st) return <p className="text-sm text-slate-500">Receipt not found.</p>;
      const plan = data.studentFeePlans.find((pl) => pl.studentId === st.id);
      const qrPayload = `SCHOOLOS|RCPT:${p.receiptNumber}|STU:${st.studentCode}|AMT:${p.amount}|BAL:${st.balance}|DATE:${p.paymentDateBs || adToBs(p.paymentDateAd)}BS`;
      return (
        <div className="p-[16mm]">
          <SchoolHeader title="Payment Receipt" subtitle={p.receiptNumber} />
          <div className="border border-blue-200 rounded-lg p-5 text-sm space-y-3 bg-blue-50/30">
            <div className="flex justify-between"><span className="text-slate-500">Received From:</span><strong>{st.fullName} ({st.studentCode})</strong></div>
            <div className="flex justify-between"><span className="text-slate-500">Class / Roll:</span><span>{className(st.classId)} · Roll {st.rollNumber}</span></div>
            <div className="flex justify-between"><span className="text-slate-500">Academic Year:</span><span>{yearName(plan?.academicYearId || st.academicYearId)}</span></div>
            <div className="flex justify-between"><span className="text-slate-500">Payment Date:</span><span>{formatBsReadable(p.paymentDateBs || adToBs(p.paymentDateAd))}</span></div>
            <div className="flex justify-between"><span className="text-slate-500">Payment Method:</span><span>{p.paymentMethod} {p.referenceNo ? `(${p.referenceNo})` : ''}</span></div>
            {p.isReversed && (
              <div className="p-2 rounded bg-rose-50 border border-rose-200 text-rose-700 text-xs font-semibold">
                REVERSED PAYMENT — {p.remarks || 'Reversed by authorized administrator'}
              </div>
            )}
            {p.discount > 0 && <div className="flex justify-between"><span className="text-slate-500">Discount Allowed:</span><span className="font-mono">{formatNPR(p.discount)}</span></div>}
            <div className="flex justify-between pt-3 border-t border-blue-200 text-base font-bold"><span>Amount Received:</span><span className="font-mono text-emerald-700">{formatNPR(p.amount)}</span></div>
            <div className="flex justify-between text-xs text-slate-600"><span>Current Closing Balance:</span><span className="font-mono font-semibold">{formatNPR(st.balance)}</span></div>
            {p.remarks && <p className="text-xs text-slate-500 pt-2">Remarks: {p.remarks}</p>}
          </div>
          <div className="mt-5 flex items-center justify-between gap-4 border-t border-slate-200 pt-4">
            <div className="text-[10px] text-slate-500">
              <p className="font-semibold text-slate-700">Official Fee Payment Receipt</p>
              <p>Scan the QR code to verify receipt reference <span className="font-mono">{p.receiptNumber}</span>.</p>
            </div>
            <QrBadge value={qrPayload} size={64} label={p.receiptNumber} />
          </div>
          <SignatureFooter preparedBy={p.receivedBy} />
        </div>
      );
    }

    if (req!.type === 'student_ledger') {
      const st = data.students.find((s) => s.id === req!.studentId);
      if (!st) return <p className="text-sm text-slate-500">Student not found.</p>;
      const entries = (data.studentLedger || [])
        .filter((e) => e.studentId === st.id)
        .filter((e) => !req!.academicYearId || req!.academicYearId === 'ALL' || e.academicYearId === req!.academicYearId)
        .filter((e) => !req!.dateFilter || (e.dateBs || adToBs(e.dateAd)) === req!.dateFilter || e.dateAd === req!.dateFilter)
        .filter((e) => !req!.monthFilter || (e.dateBs || adToBs(e.dateAd)).startsWith(req!.monthFilter) || e.dateAd.startsWith(req!.monthFilter));
      const totalDebit = entries.reduce((s, e) => s + e.debit, 0);
      const totalCredit = entries.reduce((s, e) => s + e.credit, 0);
      const closingBalance = totalDebit - totalCredit;
      const qrPayload = `SCHOOLOS|LEDGER:${st.studentCode}|DR:${totalDebit}|CR:${totalCredit}|BAL:${closingBalance}`;
      return (
        <div className="p-[14mm]">
          <SchoolHeader title="Student Individual Fee Ledger" subtitle={st.studentCode} />
          <div className="mb-4 text-xs bg-blue-50/70 p-3.5 rounded-lg border border-blue-200 flex justify-between items-center gap-4">
            <div>
              <p className="font-bold text-sm text-slate-900">{st.fullName}</p>
              <p className="text-slate-600">Class: {className(st.classId)} · Roll: {st.rollNumber} · Guardian: {st.guardianName || '-'} ({st.guardianPhone || '-'})</p>
              {(req!.academicYearId || req!.dateFilter || req!.monthFilter) && (
                <p className="text-[10px] text-blue-700 mt-0.5">
                  Filter: {req!.academicYearId && req!.academicYearId !== 'ALL' ? `Year ${yearName(req!.academicYearId)}` : 'All Years'}
                  {req!.monthFilter ? ` · Month ${req!.monthFilter}` : ''}
                  {req!.dateFilter ? ` · Date ${req!.dateFilter}` : ''}
                </p>
              )}
            </div>
            <div className="text-right">
              <p className="text-[10px] text-slate-500 uppercase">Closing Balance Due</p>
              <p className="text-base font-bold font-mono text-blue-900">{formatNPR(closingBalance)}</p>
            </div>
          </div>
          <table className="w-full text-[10.5px] border border-blue-200">
            <thead className="bg-blue-700 text-white">
              <tr>
                <th className="p-2 text-left">Date (BS)</th>
                <th className="p-2 text-left">Invoice / Ref</th>
                <th className="p-2 text-left">Year</th>
                <th className="p-2 text-left">Exam</th>
                <th className="p-2 text-left">Particulars</th>
                <th className="p-2 text-right">Debit</th>
                <th className="p-2 text-right">Credit</th>
                <th className="p-2 text-right">Balance</th>
                <th className="p-2 text-left">Method</th>
              </tr>
            </thead>
            <tbody>
              {entries.length === 0 ? (
                <tr><td colSpan={9} className="p-4 text-center text-slate-500">No ledger entries found for selected filters.</td></tr>
              ) : (
                entries.map((e) => (
                  <tr key={e.id} className={`border-t border-slate-200 ${e.isReversed ? 'line-through text-slate-400 bg-rose-50/40' : ''}`}>
                    <td className="p-1.5 whitespace-nowrap">{e.dateBs}</td>
                    <td className="p-1.5 font-mono text-[10px]">{e.invoiceNumber || e.referenceNo || '-'}</td>
                    <td className="p-1.5 whitespace-nowrap">{yearName(e.academicYearId)}</td>
                    <td className="p-1.5">{e.examName || '-'}</td>
                    <td className="p-1.5">{e.particulars}</td>
                    <td className="p-1.5 text-right font-mono">{e.debit > 0 ? formatNPR(e.debit) : '-'}</td>
                    <td className="p-1.5 text-right font-mono text-emerald-700">{e.credit > 0 ? formatNPR(e.credit) : '-'}</td>
                    <td className="p-1.5 text-right font-mono font-semibold">{formatNPR(e.balanceAfter)}</td>
                    <td className="p-1.5">{e.paymentMethod || '-'}</td>
                  </tr>
                ))
              )}
              <tr className="bg-blue-50 font-bold border-t-2 border-blue-300">
                <td colSpan={5} className="p-2 text-right">Totals</td>
                <td className="p-2 text-right font-mono">{formatNPR(totalDebit)}</td>
                <td className="p-2 text-right font-mono text-emerald-700">{formatNPR(totalCredit)}</td>
                <td className="p-2 text-right font-mono text-blue-900">{formatNPR(closingBalance)}</td>
                <td className="p-2"></td>
              </tr>
            </tbody>
          </table>
          <div className="mt-4 flex justify-end">
            <QrBadge value={qrPayload} size={56} label={st.studentCode} />
          </div>
          <SignatureFooter />
        </div>
      );
    }

    if (req!.type === 'salary_voucher') {
      const entry = (data.teacherSalaryLedger || []).find((x) => x.id === req!.id);
      const staff = data.staff.find((s) => s.id === (entry?.staffId || req!.staffId));
      if (!entry || !staff) return <p className="text-sm text-slate-500">Salary voucher not found.</p>;
      const voucherNo = entry.voucherNumber || entry.id;
      const qrPayload = `SCHOOLOS|SAL:${voucherNo}|EMP:${staff.employeeCode}|MONTH:${entry.salaryMonth}|PAID:${entry.debit}|DUE:${entry.payableAfter}`;
      return (
        <div className="p-[16mm]">
          <SchoolHeader title="Teacher / Staff Salary Voucher" subtitle={voucherNo} />
          <div className="border-2 border-blue-200 rounded-xl overflow-hidden mb-5">
            <div className="bg-blue-700 text-white px-4 py-2.5 flex justify-between items-center text-xs font-semibold">
              <span>Employee Financial Details</span>
              <span className="font-mono">Voucher: {voucherNo}</span>
            </div>
            <div className="p-4 grid grid-cols-2 gap-3 text-xs bg-blue-50/40">
              <p><strong>Employee Name:</strong> {staff.fullName}</p>
              <p><strong>Employee ID:</strong> <span className="font-mono">{staff.employeeCode}</span></p>
              <p><strong>Position / Dept:</strong> {staff.position} ({staff.department || staff.kind})</p>
              <p><strong>Salary Month:</strong> {entry.salaryMonth}</p>
              <p><strong>Payment Date:</strong> {formatBsReadable(entry.entryDateBs || adToBs(entry.entryDateAd))}</p>
              <p><strong>Payment Method:</strong> {entry.paymentMethod || '-'} {entry.referenceNo ? `(${entry.referenceNo})` : ''}</p>
            </div>
            <table className="w-full text-xs border-t border-blue-200">
              <tbody>
                <tr className="border-b border-slate-200">
                  <td className="p-2.5 text-slate-600">Monthly Salary (Snapshot)</td>
                  <td className="p-2.5 text-right font-mono">{formatNPR(entry.monthlySalarySnapshot ?? staff.salarySummary?.monthlySalary ?? staff.basicSalary + staff.allowances)}</td>
                </tr>
                <tr className="border-b border-slate-200">
                  <td className="p-2.5 text-slate-600">Previous Outstanding Salary (Snapshot)</td>
                  <td className="p-2.5 text-right font-mono">{formatNPR(entry.previousDueSnapshot ?? 0)}</td>
                </tr>
                {entry.advanceAmount ? (
                  <tr className="border-b border-slate-200">
                    <td className="p-2.5 text-slate-600">Advance Component</td>
                    <td className="p-2.5 text-right font-mono">{formatNPR(entry.advanceAmount)}</td>
                  </tr>
                ) : null}
                {entry.adjustmentAmount ? (
                  <tr className="border-b border-slate-200">
                    <td className="p-2.5 text-slate-600">Adjustments</td>
                    <td className="p-2.5 text-right font-mono">{formatNPR(entry.adjustmentAmount)}</td>
                  </tr>
                ) : null}
                <tr className="bg-emerald-50 font-bold text-emerald-900 border-b border-slate-200">
                  <td className="p-3 text-sm">Amount Paid ({entry.entryType.replace('_', ' ')})</td>
                  <td className="p-3 text-right font-mono text-base">{formatNPR(entry.debit)}</td>
                </tr>
                <tr className="bg-blue-50 font-bold text-blue-900">
                  <td className="p-2.5">Remaining Salary Payable</td>
                  <td className="p-2.5 text-right font-mono">{formatNPR(entry.payableAfter)}</td>
                </tr>
              </tbody>
            </table>
          </div>
          {entry.isReversed && (
            <div className="mb-4 p-3 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 text-xs font-semibold">
              This salary entry has been reversed and is preserved strictly for audit history.
            </div>
          )}
          <p className="text-xs text-slate-600"><strong>Description:</strong> {entry.description}</p>
          {entry.remarks && <p className="text-xs text-slate-600 mt-1"><strong>Remarks:</strong> {entry.remarks}</p>}
          <div className="mt-5 flex items-center justify-between border-t border-slate-200 pt-4">
            <div className="text-[10px] text-slate-500">
              <p className="font-semibold text-slate-700">Official Salary Disbursement Voucher</p>
              <p>Scan QR code to verify voucher <span className="font-mono">{voucherNo}</span>.</p>
            </div>
            <QrBadge value={qrPayload} size={64} label={voucherNo} />
          </div>
          <div className="mt-10 flex items-end justify-between text-xs text-slate-700">
            <div className="text-center w-44">
              <div className="h-10 border-b border-slate-400 mb-1.5" />
              <p className="font-semibold">Received By ({staff.fullName})</p>
            </div>
            <div className="text-center w-44">
              <div className="h-10 border-b border-slate-400 mb-1.5 flex items-end justify-center pb-1">{entry.createdBy}</div>
              <p className="font-semibold">Accountant / Prepared By</p>
            </div>
            <div className="text-center w-44">
              <div className="h-10 border-b border-slate-400 mb-1.5 flex items-end justify-center">
                {school.principalSignatureUrl && (
                  <img src={school.principalSignatureUrl} alt="Principal Signature" referrerPolicy="no-referrer" className="max-h-10 object-contain" />
                )}
              </div>
              <p className="font-semibold">Principal / Authorized</p>
            </div>
          </div>
        </div>
      );
    }

    if (req!.type === 'teacher_salary_ledger') {
      const staff = data.staff.find((s) => s.id === (req!.staffId || req!.id));
      if (!staff) return <p className="text-sm text-slate-500">Teacher / staff member not found.</p>;
      const entries = (data.teacherSalaryLedger || []).filter((e) => e.staffId === staff.id);
      const summary = staff.salarySummary || {
        monthlySalary: staff.basicSalary + staff.allowances,
        previousDue: staff.previousSalaryDue || 0,
        totalEarned: entries.reduce((s, e) => s + e.credit, 0),
        totalPaid: entries.reduce((s, e) => s + e.debit, 0),
        totalAdvance: entries.filter((e) => e.entryType === 'ADVANCE' && !e.isReversed).reduce((s, e) => s + e.debit, 0),
        remainingPayable: entries.length ? entries[entries.length - 1].payableAfter : 0,
      };
      return (
        <div className="p-[14mm]">
          <SchoolHeader title="Teacher Salary Ledger" subtitle={staff.employeeCode} />
          <div className="mb-4 p-4 bg-blue-50/70 border border-blue-200 rounded-lg text-xs">
            <div className="flex justify-between items-start mb-3">
              <div>
                <p className="text-sm font-bold text-slate-900">{staff.fullName}</p>
                <p className="text-slate-600">{staff.position} · {staff.qualification || '-'} · Tel: {staff.phone || '-'}</p>
              </div>
              <p className="font-mono text-slate-600">ID: {staff.employeeCode}</p>
            </div>
            <div className="grid grid-cols-6 gap-2 text-center">
              <div className="bg-white rounded border border-blue-100 p-2"><p className="text-[9px] text-slate-500">Monthly Salary</p><p className="font-bold font-mono">{formatNPR(summary.monthlySalary)}</p></div>
              <div className="bg-white rounded border border-blue-100 p-2"><p className="text-[9px] text-slate-500">Previous Due</p><p className="font-bold font-mono">{formatNPR(summary.previousDue)}</p></div>
              <div className="bg-white rounded border border-blue-100 p-2"><p className="text-[9px] text-slate-500">Total Earned</p><p className="font-bold font-mono">{formatNPR(summary.totalEarned)}</p></div>
              <div className="bg-white rounded border border-blue-100 p-2"><p className="text-[9px] text-slate-500">Total Paid</p><p className="font-bold font-mono text-emerald-700">{formatNPR(summary.totalPaid)}</p></div>
              <div className="bg-white rounded border border-blue-100 p-2"><p className="text-[9px] text-slate-500">Advances</p><p className="font-bold font-mono">{formatNPR(summary.totalAdvance)}</p></div>
              <div className="bg-blue-700 text-white rounded p-2"><p className="text-[9px] opacity-85">Payable Due</p><p className="font-bold font-mono">{formatNPR(summary.remainingPayable)}</p></div>
            </div>
          </div>
          <table className="w-full text-[10.5px] border border-blue-200">
            <thead className="bg-blue-700 text-white">
              <tr>
                <th className="p-2 text-left">Date (BS)</th>
                <th className="p-2 text-left">Voucher #</th>
                <th className="p-2 text-left">Month</th>
                <th className="p-2 text-left">Type / Description</th>
                <th className="p-2 text-right">Earned (Cr)</th>
                <th className="p-2 text-right">Paid (Dr)</th>
                <th className="p-2 text-right">Payable</th>
                <th className="p-2 text-left">Method</th>
              </tr>
            </thead>
            <tbody>
              {entries.length === 0 ? (
                <tr><td colSpan={8} className="p-4 text-center text-slate-500">No salary history recorded yet.</td></tr>
              ) : (
                entries.map((e) => (
                  <tr key={e.id} className={`border-t border-slate-200 ${e.isReversed ? 'line-through text-slate-400 bg-rose-50/40' : ''}`}>
                    <td className="p-1.5 whitespace-nowrap">{e.entryDateBs}</td>
                    <td className="p-1.5 font-mono text-[10px]">{e.voucherNumber || '-'}</td>
                    <td className="p-1.5">{e.salaryMonth}</td>
                    <td className="p-1.5">{e.description}</td>
                    <td className="p-1.5 text-right font-mono">{e.credit > 0 ? formatNPR(e.credit) : '-'}</td>
                    <td className="p-1.5 text-right font-mono text-emerald-700">{e.debit > 0 ? formatNPR(e.debit) : '-'}</td>
                    <td className="p-1.5 text-right font-mono font-semibold">{formatNPR(e.payableAfter)}</td>
                    <td className="p-1.5">{e.paymentMethod || '-'}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
          <SignatureFooter />
        </div>
      );
    }

    if (req!.type === 'cash_book') {
      const cashAccId = 'acc-1001';
      const bankAccId = 'acc-1010';
      const rows = data.journalEntries
        .filter((j) => j.status !== 'Reversed')
        .filter((j) => !req!.dateFilter || (j.entryDateBs || adToBs(j.entryDateAd)) === req!.dateFilter || j.entryDateAd === req!.dateFilter)
        .filter((j) => !req!.monthFilter || (j.entryDateBs || adToBs(j.entryDateAd)).startsWith(req!.monthFilter) || j.entryDateAd.startsWith(req!.monthFilter))
        .flatMap((j) =>
          j.lines
            .filter((l) => l.accountId === cashAccId || l.accountId === bankAccId)
            .map((l, idx) => ({
              key: `${j.id}-${idx}`,
              dateBs: j.entryDateBs,
              dateAd: j.entryDateAd,
              voucherNumber: j.voucherNumber,
              type: j.voucherType,
              accountLabel: l.accountId === cashAccId ? 'Cash' : 'Bank',
              description: l.memo || j.description,
              inflow: l.debit,
              outflow: l.credit,
              createdBy: j.createdBy,
            }))
        );
      const totalIn = rows.reduce((s, r) => s + r.inflow, 0);
      const totalOut = rows.reduce((s, r) => s + r.outflow, 0);
      return (
        <div className="p-[14mm]">
          <SchoolHeader
            title="Unified Cash & Bank Book"
            subtitle={req!.dateFilter ? `Date: ${req!.dateFilter}` : req!.monthFilter ? `Month: ${req!.monthFilter}` : 'All Posted Entries'}
          />
          <div className="grid grid-cols-4 gap-3 mb-4 text-xs">
            <div className="p-3 rounded-lg bg-blue-50 border border-blue-200"><p className="text-[10px] text-blue-700 uppercase">Cash Balance</p><p className="text-sm font-bold font-mono">{formatNPR(data.metrics.cashBalance)}</p></div>
            <div className="p-3 rounded-lg bg-blue-50 border border-blue-200"><p className="text-[10px] text-blue-700 uppercase">Bank Balance</p><p className="text-sm font-bold font-mono">{formatNPR(data.metrics.bankBalance)}</p></div>
            <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200"><p className="text-[10px] text-emerald-700 uppercase">Total Inflow (Dr)</p><p className="text-sm font-bold font-mono text-emerald-800">{formatNPR(totalIn)}</p></div>
            <div className="p-3 rounded-lg bg-rose-50 border border-rose-200"><p className="text-[10px] text-rose-700 uppercase">Total Outflow (Cr)</p><p className="text-sm font-bold font-mono text-rose-800">{formatNPR(totalOut)}</p></div>
          </div>
          <table className="w-full text-[10.5px] border border-blue-200">
            <thead className="bg-blue-700 text-white">
              <tr>
                <th className="p-2 text-left">Date (BS)</th>
                <th className="p-2 text-left">Voucher #</th>
                <th className="p-2 text-left">Account</th>
                <th className="p-2 text-left">Type</th>
                <th className="p-2 text-left">Description</th>
                <th className="p-2 text-right">Inflow (Dr)</th>
                <th className="p-2 text-right">Outflow (Cr)</th>
                <th className="p-2 text-left">By</th>
              </tr>
            </thead>
            <tbody>
              {rows.length === 0 ? (
                <tr><td colSpan={8} className="p-4 text-center text-slate-500">No cash or bank transactions found.</td></tr>
              ) : (
                rows.map((r) => (
                  <tr key={r.key} className="border-t border-slate-200">
                    <td className="p-1.5 whitespace-nowrap">{r.dateBs}</td>
                    <td className="p-1.5 font-mono text-[10px]">{r.voucherNumber}</td>
                    <td className="p-1.5 font-semibold">{r.accountLabel}</td>
                    <td className="p-1.5">{r.type}</td>
                    <td className="p-1.5">{r.description}</td>
                    <td className="p-1.5 text-right font-mono text-emerald-700">{r.inflow > 0 ? formatNPR(r.inflow) : '-'}</td>
                    <td className="p-1.5 text-right font-mono text-rose-700">{r.outflow > 0 ? formatNPR(r.outflow) : '-'}</td>
                    <td className="p-1.5">{r.createdBy}</td>
                  </tr>
                ))
              )}
              <tr className="bg-blue-50 font-bold border-t-2 border-blue-300">
                <td colSpan={5} className="p-2 text-right">Period Totals</td>
                <td className="p-2 text-right font-mono text-emerald-700">{formatNPR(totalIn)}</td>
                <td className="p-2 text-right font-mono text-rose-700">{formatNPR(totalOut)}</td>
                <td className="p-2"></td>
              </tr>
            </tbody>
          </table>
          <SignatureFooter />
        </div>
      );
    }

    if (req!.type === 'annual_financial_summary') {
      const m = data.metrics;
      const totalEarnedSalary = data.staff.reduce((s, st) => s + (st.salarySummary?.totalEarned ?? 0), 0);
      const netCashBank = m.cashBalance + m.bankBalance;
      const totalIncome = m.totalCollected + (m.totalOtherIncome ?? 0);
      const totalOut = m.totalExpenses + (m.totalSalaryPaid ?? 0);
      return (
        <div className="p-[16mm]">
          <SchoolHeader title="Annual Financial Summary Statement" subtitle={yearName(req!.academicYearId || data.academicYears[0]?.id)} />
          <div className="grid grid-cols-2 gap-4 text-xs mb-6">
            <div className="border border-blue-200 rounded-lg overflow-hidden">
              <div className="bg-blue-700 text-white px-3 py-2 font-bold">Student Fee Accounts</div>
              <table className="w-full">
                <tbody>
                  <tr className="border-b border-slate-200"><td className="p-2.5">Total Annual Student Fees</td><td className="p-2.5 text-right font-mono">{formatNPR(m.totalAnnualFees ?? m.totalBilled)}</td></tr>
                  <tr className="border-b border-slate-200"><td className="p-2.5">Total Billed Invoices</td><td className="p-2.5 text-right font-mono">{formatNPR(m.totalBilled)}</td></tr>
                  <tr className="border-b border-slate-200"><td className="p-2.5 text-emerald-700">Total Fee Collection</td><td className="p-2.5 text-right font-mono text-emerald-700 font-semibold">{formatNPR(m.totalCollected)}</td></tr>
                  <tr className="border-b border-slate-200"><td className="p-2.5">Current Examination Collection</td><td className="p-2.5 text-right font-mono">{formatNPR(m.currentExamCollection ?? 0)}</td></tr>
                  <tr className="bg-blue-50 font-bold"><td className="p-2.5">Total Student Outstanding Due</td><td className="p-2.5 text-right font-mono">{formatNPR(m.totalOutstanding)}</td></tr>
                </tbody>
              </table>
            </div>
            <div className="border border-blue-200 rounded-lg overflow-hidden">
              <div className="bg-blue-700 text-white px-3 py-2 font-bold">Teacher Payroll &amp; Treasury</div>
              <table className="w-full">
                <tbody>
                  <tr className="border-b border-slate-200"><td className="p-2.5">Total Teacher Salary Earned</td><td className="p-2.5 text-right font-mono">{formatNPR(totalEarnedSalary)}</td></tr>
                  <tr className="border-b border-slate-200"><td className="p-2.5">Total Teacher Salary Paid</td><td className="p-2.5 text-right font-mono">{formatNPR(m.totalSalaryPaid ?? 0)}</td></tr>
                  <tr className="border-b border-slate-200"><td className="p-2.5">Total Salary Payable</td><td className="p-2.5 text-right font-mono font-semibold text-amber-800">{formatNPR(m.totalSalaryPayable ?? 0)}</td></tr>
                  <tr className="border-b border-slate-200"><td className="p-2.5">Other School Income</td><td className="p-2.5 text-right font-mono text-emerald-700">{formatNPR(m.totalOtherIncome ?? 0)}</td></tr>
                  <tr className="border-b border-slate-200"><td className="p-2.5">Total School Expenses</td><td className="p-2.5 text-right font-mono text-rose-700">{formatNPR(m.totalExpenses)}</td></tr>
                </tbody>
              </table>
            </div>
          </div>
          <table className="w-full text-xs border border-blue-200 mb-4">
            <thead className="bg-blue-700 text-white">
              <tr><th className="p-2.5 text-left">Liquidity &amp; Operating Position</th><th className="p-2.5 text-right">Amount (NPR)</th></tr>
            </thead>
            <tbody>
              <tr className="border-b border-slate-200"><td className="p-2.5">Cash Balance (Cash in Hand)</td><td className="p-2.5 text-right font-mono">{formatNPR(m.cashBalance)}</td></tr>
              <tr className="border-b border-slate-200"><td className="p-2.5">Bank Balance (School Bank Accounts)</td><td className="p-2.5 text-right font-mono">{formatNPR(m.bankBalance)}</td></tr>
              <tr className="bg-blue-50 font-bold border-b border-blue-200"><td className="p-2.5">Total Cash &amp; Bank Holdings</td><td className="p-2.5 text-right font-mono">{formatNPR(netCashBank)}</td></tr>
              <tr className="border-b border-slate-200"><td className="p-2.5">Total Inflows (Fees + Other Income)</td><td className="p-2.5 text-right font-mono text-emerald-700">{formatNPR(totalIncome)}</td></tr>
              <tr className="border-b border-slate-200"><td className="p-2.5">Total Outflows (Expenses + Salary Paid)</td><td className="p-2.5 text-right font-mono text-rose-700">{formatNPR(totalOut)}</td></tr>
              <tr className="bg-slate-100 font-bold"><td className="p-2.5">Net Operating Cash Surplus / (Deficit)</td><td className="p-2.5 text-right font-mono">{formatNPR(totalIncome - totalOut)}</td></tr>
            </tbody>
          </table>
          <SignatureFooter />
        </div>
      );
    }

    if (req!.type === 'statement') {
      const st = data.students.find((s) => s.id === req!.studentId);
      if (!st) return <p className="text-sm text-slate-500">Student not found.</p>;
      const invs = data.feeInvoices.filter((i) => i.studentId === st.id);
      const pays = data.feePayments.filter((p) => p.studentId === st.id);
      return (
        <div className="p-[16mm]">
          <SchoolHeader title="Complete Fee Ledger Statement" subtitle={st.studentCode} />
          <div className="mb-5 text-xs bg-slate-50 p-4 rounded-lg border border-slate-200 flex justify-between">
            <div><p className="font-bold text-sm text-slate-900">{st.fullName}</p><p>Class: {className(st.classId)} · Guardian: {st.guardianName} ({st.guardianPhone})</p></div>
            <div className="text-right"><p className="text-slate-500">Net Balance Due</p><p className="text-base font-bold font-mono">{formatNPR(st.balance)}</p></div>
          </div>
          <h3 className="text-xs font-bold uppercase tracking-wider mb-2">Invoices Billed</h3>
          <table className="w-full text-xs border border-slate-300 mb-6">
            <thead className="bg-slate-100"><tr><th className="p-2 text-left">Invoice #</th><th className="p-2 text-left">Period</th><th className="p-2 text-left">Date (BS)</th><th className="p-2 text-right">Total</th><th className="p-2 text-right">Paid</th></tr></thead>
            <tbody>{invs.map((i) => <tr key={i.id} className="border-t border-slate-200"><td className="p-2 font-mono">{i.invoiceNumber}</td><td className="p-2">{i.billingPeriod}</td><td className="p-2">{i.issueDateBs}</td><td className="p-2 text-right font-mono">{formatNPR(i.totalAmount)}</td><td className="p-2 text-right font-mono">{formatNPR(i.paidAmount)}</td></tr>)}</tbody>
          </table>
          <h3 className="text-xs font-bold uppercase tracking-wider mb-2">Payments Received</h3>
          <table className="w-full text-xs border border-slate-300">
            <thead className="bg-slate-100"><tr><th className="p-2 text-left">Receipt #</th><th className="p-2 text-left">Date (BS)</th><th className="p-2 text-left">Method</th><th className="p-2 text-right">Amount</th></tr></thead>
            <tbody>{pays.map((p) => <tr key={p.id} className="border-t border-slate-200"><td className="p-2 font-mono">{p.receiptNumber}</td><td className="p-2">{p.paymentDateBs}</td><td className="p-2">{p.paymentMethod}</td><td className="p-2 text-right font-mono">{formatNPR(p.amount)}</td></tr>)}</tbody>
          </table>
          <SignatureFooter />
        </div>
      );
    }

    if (req!.type === 'expense_voucher') {
      const ex = data.expenses.find((x) => x.id === req!.id);
      if (!ex) return <p className="text-sm text-slate-500">Expense not found.</p>;
      return (
        <div className="p-[16mm]">
          <SchoolHeader title="Expense Payment Voucher" subtitle={ex.expenseNumber} />
          <div className="border border-slate-300 rounded-lg p-5 text-sm space-y-3">
            <div className="flex justify-between"><span className="text-slate-500">Expense Title:</span><strong>{ex.title}</strong></div>
            <div className="flex justify-between"><span className="text-slate-500">Category:</span><span>{ex.category}</span></div>
            <div className="flex justify-between"><span className="text-slate-500">Paid To / Vendor:</span><span>{ex.vendor || '-'}</span></div>
            <div className="flex justify-between"><span className="text-slate-500">Bill Reference:</span><span>{ex.billNumber || '-'}</span></div>
            <div className="flex justify-between"><span className="text-slate-500">Date (BS):</span><span>{formatBsReadable(ex.expenseDateBs || adToBs(ex.expenseDateAd))}</span></div>
            <div className="flex justify-between"><span className="text-slate-500">Payment Method:</span><span>{ex.paymentMethod}</span></div>
            <div className="flex justify-between"><span className="text-slate-500">Approval Status:</span><strong>{ex.approvalStatus}</strong></div>
            <div className="flex justify-between pt-3 border-t border-slate-200 text-base font-bold"><span>Total Amount:</span><span className="font-mono">{formatNPR(ex.amount)}</span></div>
            {ex.description && <p className="text-xs text-slate-600 pt-1">Details: {ex.description}</p>}
          </div>
          <SignatureFooter preparedBy={ex.createdBy} />
        </div>
      );
    }

    if (req!.type === 'journal_voucher') {
      const je = data.journalEntries.find((j) => j.id === req!.id);
      if (!je) return <p className="text-sm text-slate-500">Voucher not found.</p>;
      return (
        <div className="p-[16mm]">
          <SchoolHeader title={`${je.voucherType} Voucher`} subtitle={je.voucherNumber} />
          <p className="text-xs mb-4"><strong>Narration:</strong> {je.description} · <strong>Status:</strong> {je.status}</p>
          <table className="w-full text-xs border border-slate-300">
            <thead className="bg-slate-100"><tr><th className="p-2.5 text-left">Account</th><th className="p-2.5 text-left">Memo</th><th className="p-2.5 text-right">Debit (NPR)</th><th className="p-2.5 text-right">Credit (NPR)</th></tr></thead>
            <tbody>{je.lines.map((l, idx) => <tr key={idx} className="border-t border-slate-200"><td className="p-2.5 font-medium">{data.accounts.find((a) => a.id === l.accountId)?.name || l.accountId}</td><td className="p-2.5 text-slate-600">{l.memo}</td><td className="p-2.5 text-right font-mono">{l.debit > 0 ? formatNPR(l.debit) : '-'}</td><td className="p-2.5 text-right font-mono">{l.credit > 0 ? formatNPR(l.credit) : '-'}</td></tr>)}</tbody>
          </table>
          <SignatureFooter preparedBy={je.createdBy} />
        </div>
      );
    }

    if (req!.type === 'payslip') {
      const run = data.payrollRuns.find((p) => p.id === req!.id);
      if (!run) return <p className="text-sm text-slate-500">Payroll run not found.</p>;
      return (
        <div className="p-[16mm]">
          <SchoolHeader title={`Payroll Statement — ${run.monthLabel}`} subtitle={run.payrollNumber} />
          <table className="w-full text-xs border border-slate-300">
            <thead className="bg-slate-100"><tr><th className="p-2 text-left">Code</th><th className="p-2 text-left">Employee</th><th className="p-2 text-right">Basic</th><th className="p-2 text-right">Allowances</th><th className="p-2 text-right">Net Salary</th></tr></thead>
            <tbody>
              {run.items.map((i) => <tr key={i.staffId} className="border-t border-slate-200"><td className="p-2 font-mono">{i.employeeCode}</td><td className="p-2">{i.staffName} ({i.position})</td><td className="p-2 text-right font-mono">{formatNPR(i.basicSalary)}</td><td className="p-2 text-right font-mono">{formatNPR(i.allowances)}</td><td className="p-2 text-right font-mono font-bold">{formatNPR(i.netSalary)}</td></tr>)}
              <tr className="bg-slate-50 font-bold border-t-2 border-slate-300"><td colSpan={4} className="p-2.5 text-right">Total Payroll Net</td><td className="p-2.5 text-right font-mono">{formatNPR(run.totalNet)}</td></tr>
            </tbody>
          </table>
          <SignatureFooter />
        </div>
      );
    }

    if (req!.type === 'id_card' || req!.type === 'id_cards_bulk') {
      const list = req!.type === 'id_card'
        ? data.students.filter((s) => s.id === req!.studentId)
        : data.students.filter((s) => (!req!.classId || req!.classId === 'ALL' || s.classId === req!.classId) && s.status === 'Active');
      const fullSchoolAddress =
        school.fullAddress ||
        [school.municipality, school.wardNumber ? `Ward ${school.wardNumber}` : '', school.district, school.province]
          .filter(Boolean)
          .join(', ');
      return (
        <div className="p-[10mm]">
          <SchoolHeader title="Student Identity Cards Sheet (A4)" />
          <div className="grid grid-cols-2 gap-5">
            {list.map((st) => (
              <div key={st.id} className="border-2 rounded-xl overflow-hidden bg-white break-inside-avoid flex flex-col justify-between" style={{ borderColor: school.primaryColor || '#1D4ED8' }}>
                {/* Complete School Header */}
                <div className="px-3.5 py-2.5 text-white" style={{ backgroundColor: school.primaryColor || '#0B1F3A' }}>
                  <div className="flex items-start gap-2.5">
                    <img src={school.logoUrl || CREST_IMG} alt="Logo" referrerPolicy="no-referrer" className="h-11 w-11 bg-white rounded-md p-0.5 object-contain shrink-0" />
                    <div className="min-w-0 leading-tight space-y-0.5">
                      <p className="text-xs font-bold leading-snug">{school.officialName}</p>
                      {fullSchoolAddress && (
                        <p className="text-[9.5px] opacity-90">{fullSchoolAddress}</p>
                      )}
                      <p className="text-[9px] opacity-90">
                        {[
                          school.phone ? `Tel: ${school.phone}` : '',
                          school.altPhone ? school.altPhone : '',
                        ].filter(Boolean).join(' / ')}
                      </p>
                      {(school.email || school.website) && (
                        <p className="text-[8.5px] opacity-85 truncate">
                          {[school.email, school.website].filter(Boolean).join(' · ')}
                        </p>
                      )}
                    </div>
                  </div>
                  {(school.schoolCode || school.registrationNumber || school.panNumber) && (
                    <div className="mt-1.5 pt-1 border-t border-white/25 flex flex-wrap gap-x-3 text-[8.5px] opacity-90 font-mono">
                      {school.schoolCode && <span>Code: {school.schoolCode}</span>}
                      {school.registrationNumber && school.registrationNumber !== school.schoolCode && <span>Reg: {school.registrationNumber}</span>}
                      {school.panNumber && <span>PAN: {school.panNumber}</span>}
                      {school.establishedDate && <span>Est: {school.establishedDate}</span>}
                    </div>
                  )}
                </div>

                {/* Student Body */}
                <div className="px-3.5 py-3 flex gap-3 items-start flex-1">
                  {st.photoUrl ? (
                    <img src={st.photoUrl} alt={st.fullName} referrerPolicy="no-referrer" className="h-20 w-16 rounded-lg object-cover border border-slate-300 shrink-0" />
                  ) : (
                    <div className="h-20 w-16 rounded-lg bg-slate-100 border border-slate-300 flex items-center justify-center text-sm font-bold text-slate-500 shrink-0">
                      {st.fullName.slice(0, 2).toUpperCase()}
                    </div>
                  )}
                  <div className="text-[10.5px] space-y-0.5 min-w-0 leading-snug">
                    <p className="text-[9px] font-bold uppercase tracking-wider" style={{ color: school.primaryColor || '#1D4ED8' }}>Student Identity Card</p>
                    <p className="text-sm font-bold text-slate-900 truncate">{st.fullName}</p>
                    <p><strong>ID:</strong> <span className="font-mono">{st.studentCode}</span></p>
                    <p><strong>Class / Roll:</strong> {className(st.classId)} · Roll {st.rollNumber}</p>
                    <p><strong>DOB:</strong> {st.dobBs ? `${st.dobBs} BS` : st.dobAd ? `${adToBs(st.dobAd)} BS` : '-'}</p>
                    {st.bloodGroup && <p><strong>Blood Group:</strong> <span className="text-rose-700 font-semibold">{st.bloodGroup}</span></p>}
                    <p><strong>Guardian:</strong> {st.guardianName || st.fatherName || '-'} {st.guardianPhone ? `(${st.guardianPhone})` : ''}</p>
                    {st.address && <p className="text-[9.5px] text-slate-600 truncate"><strong>Address:</strong> {st.address}</p>}
                  </div>
                </div>

                {/* Card Footer with Seal & Signature */}
                <div className="px-3.5 py-2 bg-slate-50 border-t border-slate-200 flex items-end justify-between text-[9px] text-slate-600">
                  <div>
                    <p className="font-semibold text-slate-800">{school.schoolLevel || 'Academic Session'}</p>
                    <p className="text-[8.5px] text-slate-500">{data.academicYears[0]?.name ? `Session: ${data.academicYears[0].name}` : ''}</p>
                  </div>
                  <div className="flex items-end gap-2">
                    {school.stampUrl && (
                      <img src={school.stampUrl} alt="Seal" referrerPolicy="no-referrer" className="h-8 w-8 object-contain opacity-80" />
                    )}
                    <div className="text-center">
                      {school.principalSignatureUrl && (
                        <img src={school.principalSignatureUrl} alt="Signature" referrerPolicy="no-referrer" className="h-6 object-contain mx-auto" />
                      )}
                      <p className="border-t border-slate-400 px-2 pt-0.5 font-semibold text-slate-700">Principal</p>
                    </div>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      );
    }

    if (req!.type === 'admit_card' || req!.type === 'admit_cards_bulk') {
      const exam = data.examinations.find((e) => e.id === req!.examinationId);
      const list = req!.type === 'admit_card'
        ? data.students.filter((s) => s.id === req!.studentId)
        : data.students.filter((s) => (!req!.classId || s.classId === req!.classId) && s.status === 'Active');
      const fullSchoolAddress =
        school.fullAddress ||
        [school.municipality, school.district, school.province].filter(Boolean).join(', ');
      return (
        <div className="p-[12mm] space-y-6">
          {list.map((st) => (
            <div key={st.id} className="border-2 border-slate-800 rounded-xl p-5 break-inside-avoid">
              <div className="flex items-start justify-between border-b-2 pb-3 mb-4" style={{ borderColor: school.primaryColor || '#0B1F3A' }}>
                <div className="flex items-center gap-3">
                  <img src={school.logoUrl || CREST_IMG} alt="Logo" referrerPolicy="no-referrer" className="h-14 w-14 object-contain border border-slate-200 rounded-lg p-1 bg-white" />
                  <div>
                    <p className="font-bold text-base font-display" style={{ color: school.primaryColor || '#0B1F3A' }}>{school.officialName}</p>
                    {fullSchoolAddress && <p className="text-[10.5px] text-slate-600">{fullSchoolAddress}</p>}
                    <p className="text-[10px] text-slate-500">
                      {[school.phone ? `Tel: ${school.phone}` : '', school.email, school.schoolCode ? `Code: ${school.schoolCode}` : ''].filter(Boolean).join(' · ')}
                    </p>
                    <p className="text-xs font-bold uppercase tracking-wider text-slate-900 mt-1">
                      {exam?.name || 'Examination'} — Admit Card
                    </p>
                  </div>
                </div>
                {st.photoUrl ? (
                  <img src={st.photoUrl} alt={st.fullName} referrerPolicy="no-referrer" className="h-16 w-14 object-cover border border-slate-300 rounded shrink-0" />
                ) : (
                  <div className="h-16 w-14 bg-slate-100 border border-slate-300 rounded flex items-center justify-center text-xs font-bold text-slate-500 shrink-0">
                    {st.fullName.slice(0, 2).toUpperCase()}
                  </div>
                )}
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 gap-y-2 gap-x-4 text-xs bg-slate-50 border border-slate-200 rounded-lg p-3.5 mb-3">
                <p><strong>Student Name:</strong> {st.fullName}</p>
                <p><strong>Student ID:</strong> <span className="font-mono">{st.studentCode}</span></p>
                <p><strong>Admission No.:</strong> <span className="font-mono">{st.admissionNumber}</span></p>
                <p><strong>Class / Section:</strong> {className(st.classId)}</p>
                <p><strong>Roll / Symbol No.:</strong> <span className="font-mono font-bold">{st.rollNumber}</span></p>
                <p><strong>Exam Type:</strong> {exam?.examType || '-'}</p>
                <p><strong>Exam Start:</strong> {exam?.startDateBs ? `${exam.startDateBs} BS` : exam?.startDateAd ? `${adToBs(exam.startDateAd)} BS` : '-'}</p>
                <p><strong>Exam End:</strong> {exam?.endDateBs ? `${exam.endDateBs} BS` : exam?.endDateAd ? `${adToBs(exam.endDateAd)} BS` : '-'}</p>
                <p><strong>Guardian Phone:</strong> <span className="font-mono">{st.guardianPhone || '-'}</span></p>
              </div>

              {exam?.instructions && (
                <div className="text-[10.5px] text-slate-600 border border-slate-200 rounded-lg px-3 py-2 bg-white">
                  <strong>Instructions:</strong> {exam.instructions}
                </div>
              )}

              <div className="mt-8 flex items-end justify-between text-[11px] font-semibold">
                <span className="border-t border-slate-400 px-4 pt-1">Student Signature</span>
                <span className="border-t border-slate-400 px-4 pt-1">Exam Controller</span>
                <div className="flex items-end gap-2">
                  {school.stampUrl && <img src={school.stampUrl} alt="Seal" referrerPolicy="no-referrer" className="h-10 w-10 object-contain opacity-80" />}
                  <div className="text-center">
                    {school.principalSignatureUrl && <img src={school.principalSignatureUrl} alt="Principal Signature" referrerPolicy="no-referrer" className="h-7 object-contain mx-auto" />}
                    <span className="border-t border-slate-400 px-4 pt-1 block">Principal &amp; Seal</span>
                  </div>
                </div>
              </div>
            </div>
          ))}
        </div>
      );
    }

    const renderSingleMarksheet = (st: ApiStudent, exam: ApiExam, addPageBreak = false) => {
      const classSubjects = data.subjects.filter((sub) => sub.classId === st.classId);
      const rows = classSubjects.map((sub) => {
        const m = data.marks.find((x) => x.examinationId === exam.id && x.studentId === st.id && x.subjectId === sub.id);
        const total = m?.totalObtained ?? 0;
        const pct = sub.fullMarks > 0 ? (total / sub.fullMarks) * 100 : 0;
        const passed = m ? total >= sub.passMarks : false;
        return { sub, m, total, passed, ...nebGradeFromPercentage(pct) };
      });
      const fullSum = rows.reduce((s, r) => s + r.sub.fullMarks, 0);
      const passSum = rows.reduce((s, r) => s + r.sub.passMarks, 0);
      const obtSum = rows.reduce((s, r) => s + r.total, 0);
      const overallPct = fullSum > 0 ? Math.round((obtSum / fullSum) * 1000) / 10 : 0;
      const overall = nebGradeFromPercentage(overallPct);
      const anyFailed = rows.some((r) => r.m && !r.passed);
      const allMarked = rows.length > 0 && rows.every((r) => Boolean(r.m));

      // Compute class rank for this exam
      const peers = data.students.filter((s) => s.classId === st.classId && s.status === 'Active');
      const peerTotals = peers.map((peer) => {
        const total = data.marks
          .filter((m) => m.examinationId === exam.id && m.studentId === peer.id)
          .reduce((acc, m) => acc + m.totalObtained, 0);
        return { id: peer.id, total };
      }).sort((a, b) => b.total - a.total);
      const rankIdx = peerTotals.findIndex((p) => p.id === st.id);
      const rank = rankIdx >= 0 && obtSum > 0 ? rankIdx + 1 : null;

      // Attendance summary
      const stAtt = data.attendance.filter((a) => a.entityType === 'student' && a.entityId === st.id);
      const attPresent = stAtt.filter((a) => a.status === 'Present' || a.status === 'Late').length;

      // Auto-split Guardian Deal check based on exam position (no manual %)
      const deal = st.yearlyGuardianDeal;
      const paidTotal = data.feePayments
        .filter((p) => p.studentId === st.id && !p.isRefund && !p.isReversed)
        .reduce((sum, p) => sum + p.amount, 0);
      const ay = data.academicYears.find((y) => y.id === exam.academicYearId) || data.academicYears.find((y) => y.isCurrent) || data.academicYears[0];
      const splits = deal ? computeAutoExamSplit(deal.agreedAmount, ay?.examConfigs || []) : [];
      const matchIdx = splits.findIndex((s) => s.name.toLowerCase().includes(exam.examType.toLowerCase().split(' ')[0]));
      const splitRow = matchIdx >= 0 ? splits[matchIdx] : splits[splits.length - 1];
      const milestonePct = splitRow?.cumulativePct ?? 100;
      const expectedByExam = splitRow ? Math.round(splitRow.cumulativeAmount) : 0;

      return (
        <div
          key={`${st.id}-${exam.id}`}
          className={`p-[12mm] border-4 border-double border-slate-400 m-2 ${addPageBreak ? 'print-page-break' : ''}`}
        >
          <SchoolHeader title="GRADE SHEET / MARKSHEET" subtitle={exam.name} />
          <div className="flex gap-4 items-center mb-5 bg-slate-50 p-3.5 rounded-lg border border-slate-200">
            <div className="h-[26mm] w-[21mm] rounded border-2 border-slate-400 bg-white overflow-hidden shrink-0 flex flex-col items-center justify-center">
              {st.photoUrl ? (
                <img
                  src={st.photoUrl}
                  alt={st.fullName}
                  referrerPolicy="no-referrer"
                  className="h-full w-full object-cover"
                />
              ) : (
                <div className="h-full w-full flex flex-col items-center justify-center bg-slate-100 text-slate-500 p-1 text-center">
                  <span className="text-base font-bold font-display text-slate-700 leading-none">
                    {st.fullName.split(' ').slice(0, 2).map((w) => w[0]).join('').toUpperCase()}
                  </span>
                  <span className="text-[7px] uppercase tracking-wider mt-1 font-semibold text-slate-400">
                    PP Photo
                  </span>
                </div>
              )}
            </div>
            <div className="grid grid-cols-3 gap-x-4 gap-y-1.5 text-xs flex-1">
              <p><strong>Student Name:</strong> {st.fullName}</p>
              <p><strong>Student ID:</strong> <span className="font-mono">{st.studentCode}</span></p>
              <p><strong>Class / Roll:</strong> {className(st.classId)} / {st.rollNumber}</p>
              <p><strong>DOB (BS):</strong> {st.dobBs ? `${st.dobBs} BS` : st.dobAd ? `${adToBs(st.dobAd)} BS` : '-'}</p>
              <p><strong>Exam Term:</strong> {exam.examType}</p>
              <p><strong>Session:</strong> {data.academicYears[0]?.name || '-'}</p>
              <p><strong>Guardian:</strong> {st.guardianName || st.fatherName || '-'}</p>
              <p><strong>Attendance:</strong> {stAtt.length > 0 ? `${attPresent} / ${stAtt.length} days` : '-'}</p>
              <p><strong>Class Rank:</strong> {rank ? `${rank} / ${peers.length}` : '-'}</p>
            </div>
          </div>

          <table className="w-full text-xs border border-slate-400">
            <thead className="bg-slate-100">
              <tr>
                <th className="p-2 text-left border border-slate-300">Code</th>
                <th className="p-2 text-left border border-slate-300">Subject</th>
                <th className="p-2 text-right border border-slate-300">Full</th>
                <th className="p-2 text-right border border-slate-300">Pass</th>
                <th className="p-2 text-right border border-slate-300">Theory</th>
                <th className="p-2 text-right border border-slate-300">Practical</th>
                <th className="p-2 text-right border border-slate-300">Total</th>
                <th className="p-2 text-center border border-slate-300">Grade</th>
                <th className="p-2 text-center border border-slate-300">GPA</th>
                <th className="p-2 text-center border border-slate-300">Status</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.sub.id}>
                  <td className="p-2 border border-slate-300 font-mono text-[10.5px] text-slate-600">{r.sub.code}</td>
                  <td className="p-2 border border-slate-300 font-medium">{r.sub.name}</td>
                  <td className="p-2 border border-slate-300 text-right font-mono">{r.sub.fullMarks}</td>
                  <td className="p-2 border border-slate-300 text-right font-mono">{r.sub.passMarks}</td>
                  <td className="p-2 border border-slate-300 text-right font-mono">{r.m?.theoryObtained ?? '-'}</td>
                  <td className="p-2 border border-slate-300 text-right font-mono">{r.m?.practicalObtained ?? '-'}</td>
                  <td className="p-2 border border-slate-300 text-right font-mono font-bold">{r.m ? r.total : '-'}</td>
                  <td className="p-2 border border-slate-300 text-center font-bold">{r.m ? r.grade : '-'}</td>
                  <td className="p-2 border border-slate-300 text-center font-mono">{r.m ? r.gpa.toFixed(2) : '-'}</td>
                  <td className={`p-2 border border-slate-300 text-center font-semibold ${!r.m ? 'text-slate-400' : r.passed ? 'text-emerald-700' : 'text-rose-700'}`}>
                    {!r.m ? '-' : r.passed ? 'PASS' : 'NG'}
                  </td>
                </tr>
              ))}
              <tr className="bg-slate-50 font-bold border-t-2 border-slate-400">
                <td colSpan={2} className="p-2 border border-slate-300 text-right">Grand Total</td>
                <td className="p-2 border border-slate-300 text-right font-mono">{fullSum}</td>
                <td className="p-2 border border-slate-300 text-right font-mono">{passSum}</td>
                <td colSpan={2} className="p-2 border border-slate-300"></td>
                <td className="p-2 border border-slate-300 text-right font-mono">{obtSum}</td>
                <td className="p-2 border border-slate-300 text-center">{overall.grade}</td>
                <td className="p-2 border border-slate-300 text-center font-mono">{overall.gpa.toFixed(2)}</td>
                <td className={`p-2 border border-slate-300 text-center ${anyFailed ? 'text-rose-700' : 'text-emerald-700'}`}>
                  {!allMarked ? 'INCOMPLETE' : anyFailed ? 'FAIL / NG' : 'PASS'}
                </td>
              </tr>
            </tbody>
          </table>

          <div className="mt-4 grid grid-cols-4 gap-3 text-xs bg-slate-50 p-3.5 rounded-lg border border-slate-200">
            <p><strong>Percentage:</strong> <span className="font-mono font-bold">{overallPct}%</span></p>
            <p><strong>Overall Grade:</strong> <span className="font-bold">{overall.grade}</span></p>
            <p><strong>GPA:</strong> <span className="font-mono font-bold">{overall.gpa.toFixed(2)}</span></p>
            <p><strong>Result Remark:</strong> <span className="font-semibold">{anyFailed ? 'Needs Improvement' : overall.remark}</span></p>
          </div>

          {deal && deal.agreedAmount > 0 && (
            <div className="mt-3 text-[11px] bg-blue-50/60 border border-blue-200 rounded-lg px-3.5 py-2.5 flex flex-wrap justify-between gap-2 text-slate-700">
              <span><strong>Yearly Guardian Deal ({deal.academicYear}):</strong> {formatNPR(deal.agreedAmount)}</span>
              <span><strong>Due by {exam.examType} ({milestonePct}%):</strong> {formatNPR(expectedByExam)}</span>
              <span><strong>Paid So Far:</strong> <span className="font-mono font-semibold text-emerald-700">{formatNPR(paidTotal)}</span></span>
              <span>
                <strong>Status:</strong>{' '}
                <strong className={paidTotal >= expectedByExam ? 'text-emerald-700' : 'text-amber-700'}>
                  {paidTotal >= expectedByExam ? 'Cleared for Exam' : `Due ${formatNPR(expectedByExam - paidTotal)}`}
                </strong>
              </span>
            </div>
          )}

          <div className="mt-3 text-[9.5px] text-slate-500">
            Grading Scale (NEB): A+ (90–100%, 4.0) · A (80–89%, 3.6) · B+ (70–79%, 3.2) · B (60–69%, 2.8) · C+ (50–59%, 2.4) · C (40–49%, 2.0) · D (35–39%, 1.6) · NG (&lt;35%).
          </div>

          <SignatureFooter />
        </div>
      );
    };

    if (req!.type === 'marksheet') {
      const st = data.students.find((s) => s.id === req!.studentId);
      const exam = data.examinations.find((e) => e.id === req!.examinationId);
      if (!st || !exam) return <p className="text-sm text-slate-500">Select a student and examination.</p>;
      return renderSingleMarksheet(st, exam, false);
    }

    if (req!.type === 'marksheets_bulk') {
      const exam = data.examinations.find((e) => e.id === req!.examinationId);
      const list = data.students.filter((s) => s.status === 'Active' && (!req!.classId || s.classId === req!.classId));
      if (!exam || list.length === 0) return <p className="p-8 text-sm text-slate-500">Select an examination and class with active students.</p>;
      return (
        <div>
          {list.map((st, idx) => renderSingleMarksheet(st, exam, idx < list.length - 1))}
        </div>
      );
    }

    if (req!.type === 'tc' || req!.type === 'certificate') {
      const cert = req!.id ? data.certificates.find((c) => c.id === req!.id) : null;
      const st = data.students.find((s) => s.id === (cert?.studentId || req!.studentId));
      if (!st) return <p className="text-sm text-slate-500">Student not found.</p>;
      const certType = cert?.certificateType || 'TC';
      const title = certType === 'TC' ? 'TRANSFER CERTIFICATE (TC)' : `${certType.toUpperCase()} CERTIFICATE`;
      return (
        <div className="p-[18mm] relative border-8 border-double border-slate-800 m-3 min-h-[275mm] flex flex-col justify-between">
          {cert?.isDuplicate && <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 -rotate-45 text-7xl font-bold text-slate-200/60 pointer-events-none select-none">DUPLICATE</div>}
          {cert?.status === 'Cancelled' && <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 -rotate-45 text-7xl font-bold text-rose-200/80 pointer-events-none select-none">CANCELLED</div>}
          <div>
            <SchoolHeader title={title} subtitle={cert?.certificateNumber || 'DRAFT PREVIEW'} />
            <div className="mt-8 space-y-4 text-sm leading-8 text-slate-800">
              {certType === 'TC' ? (
                <>
                  <p>This is to certify that <strong>{st.fullName}</strong> (Student ID: <span className="font-mono">{st.studentCode}</span>, Admission No.: <span className="font-mono">{st.admissionNumber}</span>), son/daughter of Mr. <strong>{st.fatherName || '________________'}</strong> and Mrs. <strong>{st.motherName || '________________'}</strong>, permanent resident of <strong>{st.address || `${st.district}, ${st.province}`}</strong>, was a bonafide student of this institution.</p>
                  <div className="grid grid-cols-2 gap-3 text-xs border border-slate-300 rounded-lg p-4 bg-slate-50/70 leading-6">
                    <p><strong>Date of Birth (BS):</strong> {st.dobBs ? `${st.dobBs} BS` : '-'}</p>
                    <p><strong>Date of Birth (Nepali):</strong> {st.dobBs ? formatBsReadable(st.dobBs) : '-'}</p>
                    <p><strong>Date of Admission:</strong> {st.admissionDateBs} BS</p>
                    <p><strong>Last Class Attended:</strong> {className(st.classId)}</p>
                    <p><strong>Conduct / Character:</strong> {cert?.payload?.conduct || 'Good & Satisfactory'}</p>
                    <p><strong>Reason for Leaving:</strong> {cert?.payload?.reason || st.leavingReason || 'Guardian Request'}</p>
                    <p><strong>Last Examination:</strong> {cert?.payload?.lastExam || '-'}</p>
                    <p><strong>Date of Issue:</strong> {cert?.issueDateBs || todayKathmanduBs()} BS</p>
                  </div>
                  <p className="text-xs text-slate-600 pt-2">All school records are preserved in the permanent register. We wish the student every success in future academic endeavors.</p>
                </>
              ) : (
                <p>This is to certify that <strong>{st.fullName}</strong> (Student ID: <span className="font-mono">{st.studentCode}</span>), son/daughter of Mr. <strong>{st.fatherName || '________________'}</strong> and Mrs. <strong>{st.motherName || '________________'}</strong>, is/was a bonafide student of <strong>{className(st.classId)}</strong> at <strong>{school.officialName}</strong>. {cert?.payload?.remarks || 'During their tenure at this school, their conduct and character have been found good and satisfactory.'}</p>
              )}
            </div>
          </div>
          <SignatureFooter />
        </div>
      );
    }

    // Financial Statements (Trial Balance / Income Statement / Balance Sheet)
    if (req!.type === 'trial_balance') {
      const drSum = data.accounts.reduce((s, a) => s + a.debit, 0);
      const crSum = data.accounts.reduce((s, a) => s + a.credit, 0);
      return (
        <div className="p-[16mm]">
          <SchoolHeader title="Trial Balance" subtitle="Posted Double-Entry Ledger" />
          <table className="w-full text-xs border border-slate-300">
            <thead className="bg-slate-100"><tr><th className="p-2 text-left">Code</th><th className="p-2 text-left">Account Name</th><th className="p-2 text-left">Type</th><th className="p-2 text-right">Debit (NPR)</th><th className="p-2 text-right">Credit (NPR)</th></tr></thead>
            <tbody>
              {data.accounts.map((a) => <tr key={a.id} className="border-t border-slate-200"><td className="p-2 font-mono">{a.code}</td><td className="p-2">{a.name}</td><td className="p-2">{a.accountType}</td><td className="p-2 text-right font-mono">{formatNPR(a.debit)}</td><td className="p-2 text-right font-mono">{formatNPR(a.credit)}</td></tr>)}
              <tr className="bg-slate-100 font-bold border-t-2 border-slate-400"><td colSpan={3} className="p-2.5 text-right">Totals</td><td className="p-2.5 text-right font-mono">{formatNPR(drSum)}</td><td className="p-2.5 text-right font-mono">{formatNPR(crSum)}</td></tr>
            </tbody>
          </table>
          <SignatureFooter />
        </div>
      );
    }

    if (req!.type === 'income_statement') {
      const incomes = data.accounts.filter((a) => a.accountType === 'Income');
      const expenses = data.accounts.filter((a) => a.accountType === 'Expense');
      const incTotal = incomes.reduce((s, a) => s + a.balance, 0);
      const expTotal = expenses.reduce((s, a) => s + a.balance, 0);
      return (
        <div className="p-[16mm]">
          <SchoolHeader title="Income & Expenditure Statement" />
          <h3 className="text-xs font-bold uppercase mb-2">Income Accounts</h3>
          <table className="w-full text-xs border border-slate-300 mb-5"><tbody>{incomes.map((a) => <tr key={a.id} className="border-t border-slate-200"><td className="p-2">{a.code} — {a.name}</td><td className="p-2 text-right font-mono">{formatNPR(a.balance)}</td></tr>)}<tr className="bg-slate-100 font-bold"><td className="p-2">Total Income</td><td className="p-2 text-right font-mono">{formatNPR(incTotal)}</td></tr></tbody></table>
          <h3 className="text-xs font-bold uppercase mb-2">Expense Accounts</h3>
          <table className="w-full text-xs border border-slate-300 mb-5"><tbody>{expenses.map((a) => <tr key={a.id} className="border-t border-slate-200"><td className="p-2">{a.code} — {a.name}</td><td className="p-2 text-right font-mono">{formatNPR(a.balance)}</td></tr>)}<tr className="bg-slate-100 font-bold"><td className="p-2">Total Expenses</td><td className="p-2 text-right font-mono">{formatNPR(expTotal)}</td></tr></tbody></table>
          <div className="p-4 bg-slate-50 border border-slate-300 rounded-lg flex justify-between font-bold text-sm"><span>Net Surplus / (Deficit)</span><span className="font-mono">{formatNPR(incTotal - expTotal)}</span></div>
          <SignatureFooter />
        </div>
      );
    }

    if (req!.type === 'balance_sheet') {
      const assets = data.accounts.filter((a) => a.accountType === 'Asset');
      const liabilities = data.accounts.filter((a) => a.accountType === 'Liability' || a.accountType === 'Equity');
      const inc = data.accounts.filter((a) => a.accountType === 'Income').reduce((s, a) => s + a.balance, 0);
      const exp = data.accounts.filter((a) => a.accountType === 'Expense').reduce((s, a) => s + a.balance, 0);
      const surplus = inc - exp;
      const assetTotal = assets.reduce((s, a) => s + a.balance, 0);
      const liabTotal = liabilities.reduce((s, a) => s + a.balance, 0) + surplus;
      return (
        <div className="p-[16mm]">
          <SchoolHeader title="Balance Sheet" />
          <div className="grid grid-cols-2 gap-6 text-xs">
            <div>
              <h3 className="font-bold uppercase mb-2">Assets</h3>
              <table className="w-full border border-slate-300"><tbody>{assets.map((a) => <tr key={a.id} className="border-t border-slate-200"><td className="p-2">{a.name}</td><td className="p-2 text-right font-mono">{formatNPR(a.balance)}</td></tr>)}<tr className="bg-slate-100 font-bold"><td className="p-2">Total Assets</td><td className="p-2 text-right font-mono">{formatNPR(assetTotal)}</td></tr></tbody></table>
            </div>
            <div>
              <h3 className="font-bold uppercase mb-2">Liabilities &amp; Fund Equity</h3>
              <table className="w-full border border-slate-300"><tbody>{liabilities.map((a) => <tr key={a.id} className="border-t border-slate-200"><td className="p-2">{a.name}</td><td className="p-2 text-right font-mono">{formatNPR(a.balance)}</td></tr>)}<tr className="border-t border-slate-200"><td className="p-2">Current Surplus / (Deficit)</td><td className="p-2 text-right font-mono">{formatNPR(surplus)}</td></tr><tr className="bg-slate-100 font-bold"><td className="p-2">Total Liabilities &amp; Equity</td><td className="p-2 text-right font-mono">{formatNPR(liabTotal)}</td></tr></tbody></table>
            </div>
          </div>
          <SignatureFooter />
        </div>
      );
    }

    return null;
  }

  return (
    <div className="fixed inset-0 z-[70] bg-slate-900/80 overflow-y-auto print-only-container">
      <style media="print">
        {isLandscape
          ? '@page { size: A4 landscape; margin: 0; }'
          : '@page { size: A4 portrait; margin: 0; }'}
      </style>
      <div className="sticky top-0 z-10 bg-[#0B1F3A] text-white px-5 py-3 flex items-center justify-between no-print shadow-lg">
        <p className="text-sm font-semibold font-display">
          {isLandscape ? 'A4 Landscape Print Preview (297 × 210 mm)' : 'A4 Print Preview (210 × 297 mm)'}
        </p>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 px-4 py-1.5 text-xs font-semibold bg-white text-[#0B1F3A] rounded-lg hover:bg-slate-100"
          >
            <Printer className="h-3.5 w-3.5" />
            Print / Save as PDF
          </button>
          <button type="button" onClick={onClose} className="p-1.5 rounded-lg text-slate-300 hover:bg-white/10">
            <X className="h-5 w-5" />
          </button>
        </div>
      </div>
      <div className="py-6 px-3 flex justify-center print-only-container">
        <div
          className={`${
            isLandscape
              ? 'a4-sheet-landscape w-[297mm] min-h-[210mm] bg-white text-slate-900'
              : 'a4-sheet'
          } shadow-2xl`}
        >
          {renderContent()}
        </div>
      </div>
    </div>
  );
}
