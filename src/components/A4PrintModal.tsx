import React from 'react';
import { Printer, X } from 'lucide-react';
import { formatNPR, formatBsReadable, nebGradeFromPercentage, todayKathmanduAd, todayKathmanduBs } from '../lib/bsDate.ts';
import type { BootstrapData, PrintDocumentRequest } from '../types.ts';

const CREST_IMG = '/src/assets/images/school_crest_emblem_1798804821206.jpg';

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
  const isLandscape = req.orientation === 'landscape';
  const className = (id: string) => data.classes.find((c) => c.id === id)?.name || '-';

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
          <p className="text-[11px] text-slate-500 mt-1">{formatBsReadable(todayKathmanduBs())} ({todayKathmanduAd()})</p>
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
    if (req!.type === 'invoice') {
      const inv = data.feeInvoices.find((i) => i.id === req!.id);
      const st = data.students.find((s) => s.id === inv?.studentId);
      if (!inv || !st) return <p className="text-sm text-slate-500">Invoice not found.</p>;
      return (
        <div className="p-[16mm]">
          <SchoolHeader title="Fee Invoice" subtitle={inv.invoiceNumber} />
          <div className="grid grid-cols-2 gap-4 text-xs mb-6 bg-slate-50 p-4 rounded-lg border border-slate-200">
            <div><p className="text-slate-500">Student Name</p><p className="font-bold text-slate-900 text-sm">{st.fullName}</p><p className="text-slate-600 mt-0.5">ID: {st.studentCode} · Class: {className(st.classId)} · Roll: {st.rollNumber}</p></div>
            <div className="text-right"><p className="text-slate-500">Billing Period</p><p className="font-bold text-slate-900 text-sm">{inv.billingPeriod}</p><p className="text-slate-600 mt-0.5">Due: {inv.dueDateBs} BS ({inv.dueDateAd})</p></div>
          </div>
          <table className="w-full text-xs border border-slate-300">
            <thead className="bg-slate-100">
              <tr><th className="p-2.5 text-left border-b border-slate-300">#</th><th className="p-2.5 text-left border-b border-slate-300">Fee Particular</th><th className="p-2.5 text-right border-b border-slate-300">Amount (NPR)</th></tr>
            </thead>
            <tbody>
              {inv.items.map((item, idx) => (
                <tr key={idx} className="border-b border-slate-200"><td className="p-2.5">{idx + 1}</td><td className="p-2.5">{item.name}</td><td className="p-2.5 text-right font-mono tabular-nums">{formatNPR(item.amount)}</td></tr>
              ))}
              {inv.discount > 0 && <tr className="border-b border-slate-200"><td colSpan={2} className="p-2.5 text-right">Discount</td><td className="p-2.5 text-right font-mono">- {formatNPR(inv.discount)}</td></tr>}
              {inv.fine > 0 && <tr className="border-b border-slate-200"><td colSpan={2} className="p-2.5 text-right">Late Fine</td><td className="p-2.5 text-right font-mono">+ {formatNPR(inv.fine)}</td></tr>}
              <tr className="bg-slate-50 font-bold"><td colSpan={2} className="p-2.5 text-right">Total Invoice Amount</td><td className="p-2.5 text-right font-mono">{formatNPR(inv.totalAmount)}</td></tr>
              <tr><td colSpan={2} className="p-2.5 text-right text-emerald-700">Paid Amount</td><td className="p-2.5 text-right font-mono text-emerald-700">{formatNPR(inv.paidAmount)}</td></tr>
              <tr className="bg-slate-100 font-bold"><td colSpan={2} className="p-2.5 text-right">Remaining Balance</td><td className="p-2.5 text-right font-mono">{formatNPR(Math.max(0, inv.totalAmount - inv.paidAmount))}</td></tr>
            </tbody>
          </table>
          <SignatureFooter />
        </div>
      );
    }

    if (req!.type === 'receipt') {
      const p = data.feePayments.find((x) => x.id === req!.id);
      const st = data.students.find((s) => s.id === p?.studentId);
      if (!p || !st) return <p className="text-sm text-slate-500">Receipt not found.</p>;
      return (
        <div className="p-[16mm]">
          <SchoolHeader title="Payment Receipt" subtitle={p.receiptNumber} />
          <div className="border border-slate-300 rounded-lg p-5 text-sm space-y-3">
            <div className="flex justify-between"><span className="text-slate-500">Received From:</span><strong>{st.fullName} ({st.studentCode})</strong></div>
            <div className="flex justify-between"><span className="text-slate-500">Class / Roll:</span><span>{className(st.classId)} · Roll {st.rollNumber}</span></div>
            <div className="flex justify-between"><span className="text-slate-500">Payment Date:</span><span>{p.paymentDateBs} BS ({p.paymentDateAd})</span></div>
            <div className="flex justify-between"><span className="text-slate-500">Payment Method:</span><span>{p.paymentMethod} {p.referenceNo ? `(${p.referenceNo})` : ''}</span></div>
            {p.discount > 0 && <div className="flex justify-between"><span className="text-slate-500">Discount Allowed:</span><span className="font-mono">{formatNPR(p.discount)}</span></div>}
            <div className="flex justify-between pt-3 border-t border-slate-200 text-base font-bold"><span>Amount Received:</span><span className="font-mono text-emerald-700">{formatNPR(p.amount)}</span></div>
            <div className="flex justify-between text-xs text-slate-600"><span>Current Closing Balance:</span><span className="font-mono">{formatNPR(st.balance)}</span></div>
            {p.remarks && <p className="text-xs text-slate-500 pt-2">Remarks: {p.remarks}</p>}
          </div>
          <SignatureFooter preparedBy={p.receivedBy} />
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
            <div className="flex justify-between"><span className="text-slate-500">Date (BS / AD):</span><span>{ex.expenseDateBs} BS ({ex.expenseDateAd})</span></div>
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
                    <p><strong>DOB:</strong> {st.dobBs ? `${st.dobBs} BS` : ''}{st.dobAd ? ` (${st.dobAd})` : (!st.dobBs ? '-' : '')}</p>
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
                <p><strong>Exam Start:</strong> {exam?.startDateBs || exam?.startDateAd || '-'}</p>
                <p><strong>Exam End:</strong> {exam?.endDateBs || exam?.endDateAd || '-'}</p>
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

    if (req!.type === 'marksheet') {
      const st = data.students.find((s) => s.id === req!.studentId);
      const exam = data.examinations.find((e) => e.id === req!.examinationId);
      if (!st || !exam) return <p className="text-sm text-slate-500">Select a student and examination.</p>;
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

      // Yearly Guardian Deal check based on exam type
      const deal = st.yearlyGuardianDeal;
      const paidTotal = data.feePayments
        .filter((p) => p.studentId === st.id && !p.isRefund)
        .reduce((sum, p) => sum + p.amount, 0);
      const milestonePct = deal
        ? exam.examType === 'First Terminal'
          ? deal.examMilestones.firstTermPct
          : exam.examType === 'Second Terminal'
            ? deal.examMilestones.secondTermPct
            : exam.examType === 'Third Terminal'
              ? deal.examMilestones.thirdTermPct
              : deal.examMilestones.finalPct
        : 0;
      const expectedByExam = deal ? Math.round((deal.agreedAmount * milestonePct) / 100) : 0;

      return (
        <div className="p-[14mm] border-4 border-double border-slate-400 m-3">
          <SchoolHeader title="GRADE SHEET / MARKSHEET" subtitle={exam.name} />
          <div className="flex gap-4 items-center mb-5 bg-slate-50 p-3.5 rounded-lg border border-slate-200">
            {st.photoUrl && (
              <img src={st.photoUrl} alt={st.fullName} referrerPolicy="no-referrer" className="h-16 w-14 rounded object-cover border border-slate-300 shrink-0" />
            )}
            <div className="grid grid-cols-3 gap-x-4 gap-y-1.5 text-xs flex-1">
              <p><strong>Student Name:</strong> {st.fullName}</p>
              <p><strong>Student ID:</strong> <span className="font-mono">{st.studentCode}</span></p>
              <p><strong>Class / Roll:</strong> {className(st.classId)} / {st.rollNumber}</p>
              <p><strong>DOB (BS / AD):</strong> {st.dobBs || '-'} {st.dobAd ? `(${st.dobAd})` : ''}</p>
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
                    <p><strong>Date of Birth (BS):</strong> {st.dobBs || '-'}</p>
                    <p><strong>Date of Birth (AD):</strong> {st.dobAd || '-'}</p>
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
      <div className="sticky top-0 z-10 bg-[#0B1F3A] text-white px-5 py-3 flex items-center justify-between no-print shadow-lg">
        <p className="text-sm font-semibold font-display">A4 Print Preview (210 × 297 mm)</p>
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
        <div className={`${isLandscape ? 'a4-sheet-landscape' : 'a4-sheet'} shadow-2xl`}>
          {renderContent()}
        </div>
      </div>
    </div>
  );
}
