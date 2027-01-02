import React, { useState } from 'react';
import {
  BadgeDollarSign,
  Briefcase,
  Check,
  FileText,
  GraduationCap,
  Plus,
  Printer,
  RotateCcw,
  X,
} from 'lucide-react';
import {
  btnPrimaryCls,
  btnSecondaryCls,
  EmptyState,
  ExportButtons,
  Field,
  FileUploadField,
  inputCls,
  Modal,
  PageHeader,
  StatusText,
} from '../ui/Primitives.tsx';
import { apiRequest } from '../../lib/api.ts';
import { BS_MONTHS_EN, currentBsYear, formatNPR, todayKathmanduAd } from '../../lib/bsDate.ts';
import { NepaliDatePicker } from '../NepaliDatePicker.tsx';
import type { ApiStaff, BootstrapData, PrintDocumentRequest } from '../../types.ts';

export function StaffModule({
  data,
  kind,
  onRefresh,
  onPrint,
}: {
  data: BootstrapData;
  kind: 'teacher' | 'staff';
  onRefresh: () => Promise<void>;
  onPrint?: (req: PrintDocumentRequest) => void;
}) {
  const [addOpen, setAddOpen] = useState(false);
  const [leaveOpen, setLeaveOpen] = useState(false);
  const [profileMember, setProfileMember] = useState<ApiStaff | null>(null);
  const [payTarget, setPayTarget] = useState<ApiStaff | null>(null);
  const [accrueTarget, setAccrueTarget] = useState<ApiStaff | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const [error, setError] = useState('');

  const defaultMonth = `${BS_MONTHS_EN[new Date().getMonth() % 12]} ${currentBsYear()} BS`;

  const [form, setForm] = useState({
    fullName: '',
    gender: 'Male',
    phone: '',
    email: '',
    address: '',
    photoUrl: '',
    qualification: '',
    specialization: '',
    department: kind === 'teacher' ? 'Academics' : 'Administration',
    position: kind === 'teacher' ? 'Teacher' : 'Accountant',
    employmentType: 'Full-Time',
    basicSalary: '25000',
    allowances: '3000',
    previousSalaryDue: '0',
  });

  const [payForm, setPayForm] = useState({
    salaryMonth: defaultMonth,
    paymentDateAd: todayKathmanduAd(),
    amountToPay: '',
    advanceAmount: '0',
    adjustmentAmount: '0',
    adjustmentNote: '',
    paymentMethod: 'Cash' as 'Cash' | 'Bank Transfer' | 'Online' | 'Cheque',
    accountId: 'acc-1001',
    referenceNo: '',
    remarks: '',
    isAdvance: false,
    accrueIfMissing: true,
  });

  const [accrueForm, setAccrueForm] = useState({
    salaryMonth: defaultMonth,
    amount: '',
    remarks: '',
  });

  const [leaveForm, setLeaveForm] = useState({
    staffId: '',
    fromDateAd: todayKathmanduAd(),
    toDateAd: todayKathmanduAd(),
    reason: '',
  });

  const members = data.staff.filter((s) => s.kind === kind);
  const activeProfile = profileMember
    ? data.staff.find((s) => s.id === profileMember.id) || profileMember
    : null;
  const cashBankAccounts = data.accounts.filter((a) => a.isCashOrBank);
  const leaves = data.leaves;

  function openPaySalary(m: ApiStaff) {
    const monthly = (m.basicSalary || 0) + (m.allowances || 0);
    const payable = m.salarySummary?.remainingPayable || 0;
    setPayTarget(m);
    setPayForm({
      salaryMonth: defaultMonth,
      paymentDateAd: todayKathmanduAd(),
      amountToPay: String(payable > 0 ? payable : monthly),
      advanceAmount: '0',
      adjustmentAmount: '0',
      adjustmentNote: '',
      paymentMethod: 'Cash',
      accountId: 'acc-1001',
      referenceNo: '',
      remarks: '',
      isAdvance: false,
      accrueIfMissing: true,
    });
    setError('');
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      await apiRequest('/api/staff', {
        method: 'POST',
        body: JSON.stringify({
          ...form,
          kind,
          basicSalary: Number(form.basicSalary || 0),
          allowances: Number(form.allowances || 0),
          previousSalaryDue: Number(form.previousSalaryDue || 0),
        }),
      });
      setAddOpen(false);
      setForm({ ...form, fullName: '', phone: '', email: '', address: '', photoUrl: '', qualification: '', specialization: '', previousSalaryDue: '0' });
      setMsg(`Added ${kind === 'teacher' ? 'teacher' : 'staff member'} successfully.`);
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save employee.');
    } finally {
      setBusy(false);
    }
  }

  async function submitPaySalary(e: React.FormEvent) {
    e.preventDefault();
    if (!payTarget) return;
    setError('');
    setBusy(true);
    try {
      const res = await apiRequest<{ entry: { id: string; voucherNumber?: string }; salarySummary: { remainingPayable: number } }>(
        `/api/staff/${payTarget.id}/pay-salary`,
        {
          method: 'POST',
          body: JSON.stringify({
            salaryMonth: payForm.salaryMonth,
            paymentDateAd: payForm.paymentDateAd,
            amountToPay: Number(payForm.amountToPay),
            advanceAmount: Number(payForm.advanceAmount || 0),
            adjustmentAmount: Number(payForm.adjustmentAmount || 0),
            adjustmentNote: payForm.adjustmentNote,
            paymentMethod: payForm.paymentMethod,
            accountId: payForm.accountId,
            referenceNo: payForm.referenceNo,
            remarks: payForm.remarks,
            isAdvance: payForm.isAdvance,
            accrueIfMissing: payForm.accrueIfMissing,
          }),
        },
      );
      setPayTarget(null);
      setMsg(`Salary paid (${res.entry.voucherNumber || 'Voucher'}) — Remaining payable: ${formatNPR(res.salarySummary.remainingPayable)}.`);
      await onRefresh();
      if (onPrint) {
        onPrint({ type: 'salary_voucher', id: res.entry.id, staffId: payTarget.id });
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to process salary payment.');
    } finally {
      setBusy(false);
    }
  }

  async function submitAccrue(e: React.FormEvent) {
    e.preventDefault();
    if (!accrueTarget) return;
    setBusy(true);
    setError('');
    try {
      await apiRequest(`/api/staff/${accrueTarget.id}/accrue-salary`, {
        method: 'POST',
        body: JSON.stringify({
          salaryMonth: accrueForm.salaryMonth,
          amount: accrueForm.amount ? Number(accrueForm.amount) : undefined,
          remarks: accrueForm.remarks,
        }),
      });
      setAccrueTarget(null);
      setMsg(`Accrued salary for ${accrueTarget.fullName} (${accrueForm.salaryMonth}).`);
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to accrue salary.');
    } finally {
      setBusy(false);
    }
  }

  async function reverseSalaryEntry(entryId: string) {
    setBusy(true);
    setError('');
    try {
      await apiRequest(`/api/teacher-salary/${entryId}/reverse`, {
        method: 'POST',
        body: JSON.stringify({ reason: 'Authorized reversal from profile' }),
      });
      setMsg('Salary transaction reversed safely with audit record.');
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to reverse salary entry.');
    } finally {
      setBusy(false);
    }
  }

  async function handleLeave(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      await apiRequest('/api/leaves', { method: 'POST', body: JSON.stringify(leaveForm) });
      setLeaveOpen(false);
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to submit leave.');
    } finally {
      setBusy(false);
    }
  }

  async function decideLeave(id: string, status: 'Approved' | 'Rejected') {
    await apiRequest(`/api/leaves/${id}`, { method: 'PUT', body: JSON.stringify({ status }) });
    await onRefresh();
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title={kind === 'teacher' ? 'Teachers & Salary Profiles' : 'Non-Teaching Staff & HR'}
        subtitle={kind === 'teacher' ? 'Manage teaching faculty, financial profiles, salary accruals, advances, and vouchers.' : 'Manage support staff, departments, contracts, salaries, and leave approvals.'}
        actions={
          <>
            <ExportButtons
              filename={`schoolos-${kind}`}
              rows={members.map((m) => ({
                Code: m.employeeCode, Name: m.fullName, Position: m.position, Department: m.department,
                Phone: m.phone, MonthlySalary: m.basicSalary + m.allowances,
                TotalEarned: m.salarySummary?.totalEarned || 0,
                TotalPaid: m.salarySummary?.totalPaid || 0,
                RemainingPayable: m.salarySummary?.remainingPayable || 0,
                Status: m.status,
              }))}
            />
            {members.length > 0 && (
              <button type="button" onClick={() => { setLeaveForm({ ...leaveForm, staffId: members[0].id }); setLeaveOpen(true); }} className={btnSecondaryCls}>
                Request Leave
              </button>
            )}
            <button type="button" onClick={() => setAddOpen(true)} className={btnPrimaryCls}>
              <Plus className="h-3.5 w-3.5" />
              Add {kind === 'teacher' ? 'Teacher' : 'Staff'}
            </button>
          </>
        }
      />

      {msg && (
        <div className="bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs px-4 py-2.5 rounded-xl flex items-center justify-between">
          <span>{msg}</span>
          <button type="button" onClick={() => setMsg('')} className="font-semibold hover:underline">Dismiss</button>
        </div>
      )}
      {error && <div className="bg-rose-50 border border-rose-200 text-rose-800 text-xs px-4 py-2.5 rounded-xl">{error}</div>}

      {members.length === 0 ? (
        <EmptyState
          icon={kind === 'teacher' ? <GraduationCap className="h-6 w-6" /> : <Briefcase className="h-6 w-6" />}
          title={`No ${kind === 'teacher' ? 'teachers' : 'staff members'} added yet`}
          description="Add employees to enable attendance, timetable scheduling, and monthly payroll."
          action={<button type="button" onClick={() => setAddOpen(true)} className={btnPrimaryCls}><Plus className="h-3.5 w-3.5" />Add First {kind === 'teacher' ? 'Teacher' : 'Staff'}</button>}
        />
      ) : (
        <div className="bg-white border border-slate-200/90 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 border-b border-slate-200 text-xs text-slate-500">
                <tr>
                  <th className="px-4 py-3 text-left font-medium">Employee</th>
                  <th className="px-3 py-3 text-left font-medium">ID</th>
                  <th className="px-3 py-3 text-left font-medium">Contact</th>
                  <th className="px-3 py-3 text-right font-medium">Monthly Salary</th>
                  <th className="px-3 py-3 text-right font-medium">Paid</th>
                  <th className="px-3 py-3 text-right font-medium">Payable Due</th>
                  <th className="px-3 py-3 text-left font-medium">Status</th>
                  <th className="px-4 py-3 text-right font-medium">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {members.map((m) => {
                  const summary = m.salarySummary;
                  return (
                    <tr key={m.id} className="hover:bg-slate-50/70">
                      <td className="px-4 py-3">
                        <button type="button" onClick={() => setProfileMember(m)} className="flex items-center gap-2.5 text-left group">
                          {m.photoUrl ? (
                            <img src={m.photoUrl} alt={m.fullName} referrerPolicy="no-referrer" className="h-9 w-9 rounded-lg object-cover border border-slate-200 shrink-0" />
                          ) : (
                            <div className="h-9 w-9 rounded-lg bg-slate-100 flex items-center justify-center text-xs font-bold text-slate-600 shrink-0">{m.fullName.slice(0, 2).toUpperCase()}</div>
                          )}
                          <div>
                            <p className="font-semibold text-slate-900 group-hover:text-[var(--school-primary)]">{m.fullName}</p>
                            <p className="text-xs text-slate-500">{m.position} · {m.qualification || m.employmentType}</p>
                          </div>
                        </button>
                      </td>
                      <td className="px-3 py-3 font-mono text-xs text-slate-600">{m.employeeCode}</td>
                      <td className="px-3 py-3 text-xs text-slate-600 tabular-nums">{m.phone}<br />{m.email}</td>
                      <td className="px-3 py-3 text-right font-mono text-xs font-semibold tabular-nums">{formatNPR(m.basicSalary + m.allowances)}</td>
                      <td className="px-3 py-3 text-right font-mono text-xs tabular-nums text-emerald-700">{formatNPR(summary?.totalPaid || 0)}</td>
                      <td className={`px-3 py-3 text-right font-mono text-xs font-bold tabular-nums ${(summary?.remainingPayable || 0) > 0 ? 'text-rose-700' : 'text-slate-600'}`}>
                        {formatNPR(summary?.remainingPayable || 0)}
                      </td>
                      <td className="px-3 py-3"><StatusText status={m.status} /></td>
                      <td className="px-4 py-3 text-right whitespace-nowrap space-x-1.5">
                        <button type="button" onClick={() => setProfileMember(m)} className={btnSecondaryCls}>
                          <FileText className="h-3.5 w-3.5" /> Profile
                        </button>
                        <button type="button" onClick={() => openPaySalary(m)} className={btnPrimaryCls}>
                          <BadgeDollarSign className="h-3.5 w-3.5" /> PAY SALARY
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

      {/* Leave Requests */}
      {leaves.length > 0 && (
        <div className="bg-white border border-slate-200/90 rounded-xl overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-100">
            <h2 className="text-sm font-bold text-slate-900 font-display">Leave Requests</h2>
          </div>
          <div className="divide-y divide-slate-100">
            {leaves.map((l) => (
              <div key={l.id} className="px-5 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
                <div>
                  <p className="font-semibold text-slate-900">{l.staffName} · <span className="font-mono font-normal text-slate-500">{l.fromDateBs} → {l.toDateBs} BS</span></p>
                  <p className="text-slate-500 mt-0.5">{l.reason}</p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <StatusText status={l.status} />
                  {l.status === 'Pending' && (
                    <>
                      <button type="button" onClick={() => decideLeave(l.id, 'Approved')} className="p-1.5 rounded-lg bg-emerald-50 text-emerald-700 hover:bg-emerald-100"><Check className="h-3.5 w-3.5" /></button>
                      <button type="button" onClick={() => decideLeave(l.id, 'Rejected')} className="p-1.5 rounded-lg bg-rose-50 text-rose-700 hover:bg-rose-100"><X className="h-3.5 w-3.5" /></button>
                    </>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Teacher/Staff Financial Profile Modal */}
      <Modal
        open={Boolean(activeProfile)}
        title={activeProfile ? `${activeProfile.fullName} · ${activeProfile.employeeCode}` : ''}
        onClose={() => setProfileMember(null)}
        size="xl"
      >
        {activeProfile && (() => {
          const sum = activeProfile.salarySummary || {
            monthlySalary: activeProfile.basicSalary + activeProfile.allowances,
            previousDue: activeProfile.previousSalaryDue || 0,
            totalEarned: 0,
            totalPaid: 0,
            totalAdvance: activeProfile.openingAdvance || 0,
            remainingPayable: activeProfile.previousSalaryDue || 0,
          };
          const history = (data.teacherSalaryLedger || []).filter((e) => e.staffId === activeProfile.id);
          return (
            <div className="space-y-5">
              <div className="flex flex-wrap items-start justify-between gap-4 pb-4 border-b border-slate-100">
                <div className="flex items-center gap-4">
                  {activeProfile.photoUrl ? (
                    <img src={activeProfile.photoUrl} alt={activeProfile.fullName} referrerPolicy="no-referrer" className="h-20 w-20 rounded-xl object-cover border border-slate-200" />
                  ) : (
                    <div className="h-20 w-20 rounded-xl bg-slate-100 flex items-center justify-center text-xl font-bold text-slate-600">{activeProfile.fullName.slice(0, 2).toUpperCase()}</div>
                  )}
                  <div className="text-xs space-y-0.5">
                    <h3 className="text-lg font-bold text-slate-900">{activeProfile.fullName}</h3>
                    <p className="text-slate-600">{activeProfile.position} · {activeProfile.department} · {activeProfile.qualification || activeProfile.employmentType}</p>
                    <p className="text-slate-500 tabular-nums">{activeProfile.phone}{activeProfile.email ? ` · ${activeProfile.email}` : ''}</p>
                    <p className="text-slate-500">Joined: {activeProfile.joiningDateBs} BS ({activeProfile.joiningDateAd}) · {activeProfile.address || '-'}</p>
                  </div>
                </div>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setAccrueTarget(activeProfile);
                      setAccrueForm({ salaryMonth: defaultMonth, amount: String(sum.monthlySalary), remarks: '' });
                    }}
                    className={btnSecondaryCls}
                  >
                    + Accrue Salary
                  </button>
                  {onPrint && (
                    <button type="button" onClick={() => onPrint({ type: 'teacher_salary_ledger', staffId: activeProfile.id })} className={btnSecondaryCls}>
                      <Printer className="h-3.5 w-3.5" /> Print Ledger
                    </button>
                  )}
                  <button type="button" onClick={() => openPaySalary(activeProfile)} className={btnPrimaryCls}>
                    <BadgeDollarSign className="h-3.5 w-3.5" /> PAY SALARY
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5 text-xs">
                <div className="p-3 rounded-xl bg-slate-50 border border-slate-200"><p className="text-slate-500">Monthly Salary</p><p className="font-mono font-bold text-slate-900 text-sm mt-0.5">{formatNPR(sum.monthlySalary)}</p></div>
                <div className="p-3 rounded-xl bg-amber-50/70 border border-amber-200"><p className="text-amber-800">Previous Due</p><p className="font-mono font-bold text-amber-900 text-sm mt-0.5">{formatNPR(sum.previousDue)}</p></div>
                <div className="p-3 rounded-xl bg-blue-50/70 border border-blue-200"><p className="text-blue-800">Total Earned</p><p className="font-mono font-bold text-blue-900 text-sm mt-0.5">{formatNPR(sum.totalEarned)}</p></div>
                <div className="p-3 rounded-xl bg-emerald-50/70 border border-emerald-200"><p className="text-emerald-800">Total Paid</p><p className="font-mono font-bold text-emerald-900 text-sm mt-0.5">{formatNPR(sum.totalPaid)}</p></div>
                <div className="p-3 rounded-xl bg-slate-50 border border-slate-200"><p className="text-slate-500">Advances</p><p className="font-mono font-bold text-slate-900 text-sm mt-0.5">{formatNPR(sum.totalAdvance)}</p></div>
                <div className="p-3 rounded-xl bg-rose-50/70 border border-rose-200"><p className="text-rose-800">Remaining Payable</p><p className="font-mono font-bold text-rose-900 text-sm mt-0.5">{formatNPR(sum.remainingPayable)}</p></div>
              </div>

              <div>
                <h4 className="text-xs font-bold text-slate-800 uppercase tracking-wide mb-2">Salary Ledger &amp; Payment History</h4>
                {history.length === 0 ? (
                  <p className="text-xs text-slate-500 py-4 text-center border border-slate-200 rounded-lg">No salary transactions yet. Click <strong>PAY SALARY</strong> or <strong>Accrue Salary</strong>.</p>
                ) : (
                  <div className="overflow-x-auto border border-slate-200 rounded-lg">
                    <table className="w-full text-xs">
                      <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
                        <tr>
                          <th className="p-2 text-left">Date</th>
                          <th className="p-2 text-left">Voucher</th>
                          <th className="p-2 text-left">Month</th>
                          <th className="p-2 text-left">Description</th>
                          <th className="p-2 text-right">Earned (Cr)</th>
                          <th className="p-2 text-right">Paid (Dr)</th>
                          <th className="p-2 text-right">Payable</th>
                          <th className="p-2 text-right">Actions</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {history.map((h) => (
                          <tr key={h.id}>
                            <td className="p-2 font-mono whitespace-nowrap">{h.entryDateBs}</td>
                            <td className="p-2 font-mono whitespace-nowrap">{h.voucherNumber || '-'}</td>
                            <td className="p-2">{h.salaryMonth}</td>
                            <td className="p-2">{h.description}</td>
                            <td className="p-2 text-right font-mono text-blue-700">{h.credit > 0 ? formatNPR(h.credit) : '-'}</td>
                            <td className="p-2 text-right font-mono text-emerald-700">{h.debit > 0 ? formatNPR(h.debit) : '-'}</td>
                            <td className="p-2 text-right font-mono font-bold">{formatNPR(h.payableAfter)}</td>
                            <td className="p-2 text-right whitespace-nowrap space-x-1">
                              {onPrint && (h.entryType === 'SALARY_PAYMENT' || h.entryType === 'ADVANCE') && (
                                <button type="button" onClick={() => onPrint({ type: 'salary_voucher', id: h.id, staffId: activeProfile.id })} className="text-blue-700 hover:underline font-semibold">
                                  Voucher
                                </button>
                              )}
                              {!h.isReversed && h.entryType !== 'REVERSAL' && (
                                <button type="button" onClick={() => void reverseSalaryEntry(h.id)} className="text-amber-700 hover:underline font-semibold inline-flex items-center gap-0.5">
                                  <RotateCcw className="h-3 w-3" />Rev
                                </button>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>
          );
        })()}
      </Modal>

      {/* PAY SALARY Modal */}
      <Modal
        open={Boolean(payTarget)}
        title={payTarget ? `Pay Salary — ${payTarget.fullName} (${payTarget.employeeCode})` : 'Pay Salary'}
        onClose={() => setPayTarget(null)}
        size="lg"
      >
        {payTarget && (
          <form onSubmit={submitPaySalary} className="space-y-4">
            <div className="grid grid-cols-3 gap-3 text-xs bg-slate-50 border border-slate-200 rounded-xl p-3">
              <div><p className="text-slate-500">Monthly Salary</p><p className="font-mono font-bold text-slate-900">{formatNPR(payTarget.basicSalary + payTarget.allowances)}</p></div>
              <div><p className="text-slate-500">Previous Outstanding</p><p className="font-mono font-bold text-rose-700">{formatNPR(payTarget.salarySummary?.remainingPayable || 0)}</p></div>
              <div><p className="text-slate-500">Total Paid So Far</p><p className="font-mono font-bold text-emerald-700">{formatNPR(payTarget.salarySummary?.totalPaid || 0)}</p></div>
            </div>

            <div className="grid sm:grid-cols-2 gap-3.5">
              <Field label="Salary Month" required>
                <input required className={inputCls} value={payForm.salaryMonth} onChange={(e) => setPayForm({ ...payForm, salaryMonth: e.target.value })} />
              </Field>
              <Field label="Payment Date (BS)" required>
                <NepaliDatePicker valueAd={payForm.paymentDateAd} onChangeAd={(ad) => setPayForm({ ...payForm, paymentDateAd: ad })} />
              </Field>
              <Field label="Amount to Pay (NPR)" required>
                <input type="number" min="1" step="0.01" required className={`${inputCls} font-mono font-bold`} value={payForm.amountToPay} onChange={(e) => setPayForm({ ...payForm, amountToPay: e.target.value })} />
              </Field>
              <Field label="Advance Portion (Optional)">
                <input type="number" min="0" step="0.01" className={`${inputCls} font-mono`} value={payForm.advanceAmount} onChange={(e) => setPayForm({ ...payForm, advanceAmount: e.target.value })} />
              </Field>
              <Field label="Adjustment (+Bonus / -Deduction)">
                <input type="number" step="0.01" className={`${inputCls} font-mono`} value={payForm.adjustmentAmount} onChange={(e) => setPayForm({ ...payForm, adjustmentAmount: e.target.value })} />
              </Field>
              <Field label="Adjustment Note">
                <input className={inputCls} placeholder="e.g. Festival bonus / absent deduction" value={payForm.adjustmentNote} onChange={(e) => setPayForm({ ...payForm, adjustmentNote: e.target.value })} />
              </Field>
              <Field label="Payment Method">
                <select
                  className={inputCls}
                  value={payForm.paymentMethod}
                  onChange={(e) => {
                    const m = e.target.value as 'Cash' | 'Bank Transfer' | 'Online' | 'Cheque';
                    setPayForm({ ...payForm, paymentMethod: m, accountId: m === 'Cash' ? 'acc-1001' : 'acc-1010' });
                  }}
                >
                  <option>Cash</option><option>Bank Transfer</option><option>Online</option><option>Cheque</option>
                </select>
              </Field>
              <Field label="Pay From Account">
                <select className={inputCls} value={payForm.accountId} onChange={(e) => setPayForm({ ...payForm, accountId: e.target.value })}>
                  {cashBankAccounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
                </select>
              </Field>
              <Field label="Transaction Reference">
                <input className={inputCls} placeholder="Cheque / bank transfer ref" value={payForm.referenceNo} onChange={(e) => setPayForm({ ...payForm, referenceNo: e.target.value })} />
              </Field>
              <Field label="Remarks">
                <input className={inputCls} value={payForm.remarks} onChange={(e) => setPayForm({ ...payForm, remarks: e.target.value })} />
              </Field>
            </div>

            <div className="flex flex-wrap gap-4 text-xs text-slate-700">
              <label className="flex items-center gap-2"><input type="checkbox" checked={payForm.isAdvance} onChange={(e) => setPayForm({ ...payForm, isAdvance: e.target.checked })} /> Record as Salary Advance</label>
              <label className="flex items-center gap-2"><input type="checkbox" checked={payForm.accrueIfMissing} onChange={(e) => setPayForm({ ...payForm, accrueIfMissing: e.target.checked })} /> Auto-accrue monthly salary if not accrued yet</label>
            </div>

            <div className="flex justify-end gap-2 pt-3 border-t border-slate-200">
              <button type="button" onClick={() => setPayTarget(null)} className={btnSecondaryCls}>Cancel</button>
              <button type="submit" disabled={busy} className={btnPrimaryCls}>{busy ? 'Processing...' : 'Confirm Payment & Print Voucher'}</button>
            </div>
          </form>
        )}
      </Modal>

      {/* Accrue Salary Modal */}
      <Modal open={Boolean(accrueTarget)} title={`Accrue Monthly Salary — ${accrueTarget?.fullName || ''}`} onClose={() => setAccrueTarget(null)} size="md">
        <form onSubmit={submitAccrue} className="space-y-4">
          <Field label="Salary Month" required><input required className={inputCls} value={accrueForm.salaryMonth} onChange={(e) => setAccrueForm({ ...accrueForm, salaryMonth: e.target.value })} /></Field>
          <Field label="Amount (NPR)" required><input type="number" min="1" step="0.01" required className={`${inputCls} font-mono`} value={accrueForm.amount} onChange={(e) => setAccrueForm({ ...accrueForm, amount: e.target.value })} /></Field>
          <Field label="Remarks"><input className={inputCls} value={accrueForm.remarks} onChange={(e) => setAccrueForm({ ...accrueForm, remarks: e.target.value })} /></Field>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setAccrueTarget(null)} className={btnSecondaryCls}>Cancel</button>
            <button type="submit" disabled={busy} className={btnPrimaryCls}>Post Accrual</button>
          </div>
        </form>
      </Modal>

      <Modal open={addOpen} title={`Add ${kind === 'teacher' ? 'Teacher' : 'Staff Member'}`} onClose={() => setAddOpen(false)}>
        <form onSubmit={handleSave} className="space-y-4">
          <div className="grid sm:grid-cols-2 gap-4">
            <Field label="Full Name" required><input required className={inputCls} value={form.fullName} onChange={(e) => setForm({ ...form, fullName: e.target.value })} /></Field>
            <Field label="Phone" required><input required className={inputCls} value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} /></Field>
            <Field label="Email"><input type="email" className={inputCls} value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} /></Field>
            <Field label="Position"><input className={inputCls} value={form.position} onChange={(e) => setForm({ ...form, position: e.target.value })} /></Field>
            <Field label="Department"><input className={inputCls} value={form.department} onChange={(e) => setForm({ ...form, department: e.target.value })} /></Field>
            <Field label="Qualification"><input className={inputCls} value={form.qualification} onChange={(e) => setForm({ ...form, qualification: e.target.value })} placeholder="e.g. M.Ed / B.Sc" /></Field>
            <Field label="Basic Salary (NPR)"><input type="number" min="0" className={`${inputCls} tabular-nums`} value={form.basicSalary} onChange={(e) => setForm({ ...form, basicSalary: e.target.value })} /></Field>
            <Field label="Allowances (NPR)"><input type="number" min="0" className={`${inputCls} tabular-nums`} value={form.allowances} onChange={(e) => setForm({ ...form, allowances: e.target.value })} /></Field>
            <Field label="Previous Salary Due (NPR)"><input type="number" min="0" className={`${inputCls} tabular-nums`} value={form.previousSalaryDue} onChange={(e) => setForm({ ...form, previousSalaryDue: e.target.value })} /></Field>
            <Field label="Address"><input className={inputCls} value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} /></Field>
          </div>
          <FileUploadField label="Employee Photo" value={form.photoUrl} category="staff" onChange={(url) => setForm({ ...form, photoUrl: url })} />
          <div className="flex justify-end gap-2 pt-3 border-t border-slate-200">
            <button type="button" onClick={() => setAddOpen(false)} className={btnSecondaryCls}>Cancel</button>
            <button type="submit" disabled={busy} className={btnPrimaryCls}>{busy ? 'Saving...' : 'Save Employee'}</button>
          </div>
        </form>
      </Modal>

      <Modal open={leaveOpen} title="Submit Leave Request" onClose={() => setLeaveOpen(false)} size="md">
        <form onSubmit={handleLeave} className="space-y-4">
          <Field label="Employee">
            <select required className={inputCls} value={leaveForm.staffId} onChange={(e) => setLeaveForm({ ...leaveForm, staffId: e.target.value })}>
              {data.staff.map((s) => <option key={s.id} value={s.id}>{s.fullName} ({s.position})</option>)}
            </select>
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="From (BS)"><NepaliDatePicker valueAd={leaveForm.fromDateAd} onChangeAd={(ad) => setLeaveForm({ ...leaveForm, fromDateAd: ad })} /></Field>
            <Field label="To (BS)"><NepaliDatePicker valueAd={leaveForm.toDateAd} onChangeAd={(ad) => setLeaveForm({ ...leaveForm, toDateAd: ad })} /></Field>
          </div>
          <Field label="Reason" required><textarea required rows={3} className={inputCls} value={leaveForm.reason} onChange={(e) => setLeaveForm({ ...leaveForm, reason: e.target.value })} /></Field>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setLeaveOpen(false)} className={btnSecondaryCls}>Cancel</button>
            <button type="submit" disabled={busy} className={btnPrimaryCls}>Submit</button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
