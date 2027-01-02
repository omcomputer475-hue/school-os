import React, { useMemo, useState } from 'react';
import {
  Crown,
  FileText,
  Pencil,
  Plus,
  Printer,
  Search,
  UsersRound,
  Wallet,
  X,
} from 'lucide-react';
import {
  btnPrimaryCls,
  btnSecondaryCls,
  EmptyState,
  ExportButtons,
  Field,
  inputCls,
  Modal,
  PageHeader,
  StatCard,
  StatusText,
} from '../ui/Primitives.tsx';
import { apiRequest } from '../../lib/api.ts';
import { formatNPR } from '../../lib/bsDate.ts';
import { getCurrentBsYearMonth, sortEldestFirst } from '../../lib/billingHelpers.ts';
import type { ApiFamilyAccount, ApiStudent, BootstrapData, PrintDocumentRequest } from '../../types.ts';

export function FamiliesModule({
  data,
  onRefresh,
  onPrint,
}: {
  data: BootstrapData;
  onRefresh: () => Promise<void>;
  onPrint: (req: PrintDocumentRequest) => void;
}) {
  const [search, setSearch] = useState('');
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<ApiFamilyAccount | null>(null);
  const [selectedFamily, setSelectedFamily] = useState<ApiFamilyAccount | null>(null);
  const [selectedSibling, setSelectedSibling] = useState<ApiStudent | null>(null);
  const [payOpen, setPayOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const [error, setError] = useState('');

  const [familyForm, setFamilyForm] = useState({
    parentName: '',
    contactNumber: '',
    email: '',
    address: '',
    notes: '',
    studentIds: [] as string[],
  });
  const [pickStudentId, setPickStudentId] = useState('');

  const [collectForm, setCollectForm] = useState({
    paymentMethod: 'Cash' as 'Cash' | 'Bank Transfer' | 'Online' | 'Cheque',
    accountId: 'acc-1001',
    referenceNo: '',
    remarks: '',
    allocations: {} as Record<string, { amount: string; discount: string; examName: string }>,
  });

  const className = (id: string) => data.classes.find((c) => c.id === id)?.name || '-';
  const currentAy = data.academicYears.find((a) => a.isCurrent) || data.academicYears[0];
  const cashBankAccounts = data.accounts.filter((a) => a.isCashOrBank);

  const studentFinancials = useMemo(() => {
    const map = new Map<string, { annualFee: number; paid: number; due: number }>();
    for (const s of data.students) {
      const plan = data.studentFeePlans?.find(
        (p) => p.studentId === s.id && (!currentAy || p.academicYearId === currentAy.id),
      );
      const billedInvoices = data.feeInvoices
        .filter((i) => i.studentId === s.id)
        .reduce((acc, i) => acc + i.totalAmount, 0);
      const paid = data.feePayments
        .filter((p) => p.studentId === s.id && !p.isRefund && !p.isReversed)
        .reduce((acc, p) => acc + p.amount, 0);
      const annualFee = plan?.annualTotalFee || billedInvoices || 0;
      map.set(s.id, { annualFee, paid, due: Math.max(0, s.balance) });
    }
    return map;
  }, [data.students, data.studentFeePlans, data.feeInvoices, data.feePayments, currentAy]);

  const enrichedFamilies = useMemo(() => {
    return (data.families || []).map((f) => {
      const rawChildren = f.studentIds
        .map((id) => data.students.find((s) => s.id === id))
        .filter((s): s is ApiStudent => Boolean(s));
      const children = sortEldestFirst(rawChildren, data.classes);
      const eldest = children[0];
      const totalAnnual = children.reduce((acc, c) => acc + (studentFinancials.get(c.id)?.annualFee || 0), 0);
      const totalPaid = children.reduce((acc, c) => acc + (studentFinancials.get(c.id)?.paid || 0), 0);
      const totalDue = children.reduce((acc, c) => acc + (studentFinancials.get(c.id)?.due || 0), 0);
      const payments = data.feePayments.filter(
        (p) => p.familyId === f.id || f.studentIds.includes(p.studentId),
      );
      return { family: f, children, eldest, totalAnnual, totalPaid, totalDue, payments };
    });
  }, [data.families, data.students, data.classes, data.feePayments, studentFinancials]);

  const filteredFamilies = useMemo(() => {
    if (!search.trim()) return enrichedFamilies;
    const q = search.toLowerCase();
    return enrichedFamilies.filter(
      (ef) =>
        ef.family.familyCode.toLowerCase().includes(q) ||
        ef.family.parentName.toLowerCase().includes(q) ||
        ef.family.contactNumber.toLowerCase().includes(q) ||
        ef.children.some((c) => c.fullName.toLowerCase().includes(q) || c.studentCode.toLowerCase().includes(q)),
    );
  }, [enrichedFamilies, search]);

  const totalCombinedDue = enrichedFamilies.reduce((s, f) => s + f.totalDue, 0);
  const totalLinkedStudents = new Set(enrichedFamilies.flatMap((f) => f.family.studentIds)).size;

  function openCreate() {
    setEditing(null);
    setFamilyForm({ parentName: '', contactNumber: '', email: '', address: '', notes: '', studentIds: [] });
    setPickStudentId('');
    setError('');
    setFormOpen(true);
  }

  function openEdit(f: ApiFamilyAccount) {
    setEditing(f);
    setFamilyForm({
      parentName: f.parentName,
      contactNumber: f.contactNumber,
      email: f.email || '',
      address: f.address || '',
      notes: f.notes || '',
      studentIds: [...f.studentIds],
    });
    setPickStudentId('');
    setError('');
    setFormOpen(true);
  }

  function openCollect(f: ApiFamilyAccount) {
    const initial: Record<string, { amount: string; discount: string; examName: string }> = {};
    for (const sid of f.studentIds) {
      const st = data.students.find((s) => s.id === sid);
      if (st) {
        initial[sid] = {
          amount: st.balance > 0 ? String(st.balance) : '',
          discount: '0',
          examName: '',
        };
      }
    }
    setSelectedFamily(f);
    setCollectForm({
      paymentMethod: 'Cash',
      accountId: 'acc-1001',
      referenceNo: '',
      remarks: '',
      allocations: initial,
    });
    setError('');
    setPayOpen(true);
  }

  async function saveFamily(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    if (familyForm.studentIds.length === 0) {
      setError('Please link at least one child to this family account.');
      return;
    }
    setBusy(true);
    try {
      if (editing) {
        await apiRequest(`/api/families/${editing.id}`, {
          method: 'PUT',
          body: JSON.stringify(familyForm),
        });
        setMsg(`Updated family account ${editing.familyCode}.`);
      } else {
        const created = await apiRequest<ApiFamilyAccount>('/api/families', {
          method: 'POST',
          body: JSON.stringify(familyForm),
        });
        setMsg(`Created family account ${created.familyCode} (${created.parentName}).`);
      }
      setFormOpen(false);
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save family account.');
    } finally {
      setBusy(false);
    }
  }

  async function submitFamilyCollection(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedFamily) return;
    setError('');
    const allocations = Object.entries(collectForm.allocations)
      .map(([studentId, v]) => ({
        studentId,
        amount: Math.max(0, Number(v.amount || 0)),
        discount: Math.max(0, Number(v.discount || 0)),
        examName: v.examName || undefined,
      }))
      .filter((a) => a.amount > 0);
    if (allocations.length === 0) {
      setError('Enter an amount for at least one child.');
      return;
    }
    setBusy(true);
    try {
      const res = await apiRequest<{ receipts: Array<{ id: string; receiptNumber: string }>; totalCollected: number }>(
        `/api/families/${selectedFamily.id}/collect`,
        {
          method: 'POST',
          body: JSON.stringify({
            paymentMethod: collectForm.paymentMethod,
            accountId: collectForm.accountId,
            referenceNo: collectForm.referenceNo,
            remarks: collectForm.remarks,
            allocations,
          }),
        },
      );
      setPayOpen(false);
      setMsg(
        `Collected ${formatNPR(res.totalCollected)} across ${res.receipts.length} individual receipt${res.receipts.length === 1 ? '' : 's'} (${res.receipts.map((r) => r.receiptNumber).join(', ')}).`,
      );
      await onRefresh();
      if (res.receipts.length === 1) {
        onPrint({ type: 'receipt', id: res.receipts[0].id });
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Family payment collection failed.');
    } finally {
      setBusy(false);
    }
  }

  const activeEnriched = selectedFamily
    ? enrichedFamilies.find((e) => e.family.id === selectedFamily.id) || null
    : null;

  const totalAllocationNow = Object.values(collectForm.allocations).reduce(
    (s, v) => s + Math.max(0, Number(v.amount || 0)),
    0,
  );

  return (
    <div className="space-y-5">
      <PageHeader
        title="Family & Sibling Accounts"
        subtitle="Link siblings under one parent profile, view combined dues, and allocate multi-child payments while keeping individual student ledgers strictly separate."
        actions={
          <div className="flex flex-wrap gap-2">
            <ExportButtons
              filename="schoolos-families"
              rows={enrichedFamilies.map((ef) => ({
                FamilyID: ef.family.familyCode,
                ParentName: ef.family.parentName,
                Contact: ef.family.contactNumber,
                Children: ef.children.map((c) => `${c.fullName} (${className(c.classId)})`).join('; '),
                CombinedAnnualFee: ef.totalAnnual,
                CombinedPaid: ef.totalPaid,
                CombinedDue: ef.totalDue,
              }))}
            />
            <button type="button" onClick={openCreate} className={btnPrimaryCls} disabled={data.students.length === 0}>
              <Plus className="h-3.5 w-3.5" /> Create Family Account
            </button>
          </div>
        }
      />

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        <StatCard label="Total Families" value={String(enrichedFamilies.length)} tone="brand" />
        <StatCard label="Linked Siblings" value={String(totalLinkedStudents)} />
        <StatCard label="Combined Family Paid" value={formatNPR(enrichedFamilies.reduce((s, f) => s + f.totalPaid, 0))} tone="positive" />
        <StatCard label="Combined Family Due" value={formatNPR(totalCombinedDue)} tone={totalCombinedDue > 0 ? 'danger' : 'default'} />
      </div>

      {msg && (
        <div className="bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs px-4 py-2.5 rounded-xl flex items-center justify-between">
          <span>{msg}</span>
          <button type="button" onClick={() => setMsg('')} className="font-semibold hover:underline">Dismiss</button>
        </div>
      )}
      {error && <div className="bg-rose-50 border border-rose-200 text-rose-800 text-xs px-4 py-2.5 rounded-xl">{error}</div>}

      <div className="bg-white border border-slate-200/90 rounded-xl p-3.5">
        <div className="relative">
          <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            className={`${inputCls} pl-9`}
            placeholder="Search by family ID, parent name, phone, or child name..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
      </div>

      {filteredFamilies.length === 0 ? (
        <EmptyState
          icon={<UsersRound className="h-6 w-6" />}
          title="No family accounts yet"
          description="Group siblings under one parent profile to view combined family fees and collect payments across multiple children at once."
          action={
            data.students.length > 0 ? (
              <button type="button" onClick={openCreate} className={btnPrimaryCls}>
                <Plus className="h-3.5 w-3.5" /> Create First Family
              </button>
            ) : undefined
          }
        />
      ) : (
        <div className="grid md:grid-cols-2 gap-4">
          {filteredFamilies.map((ef) => (
            <div key={ef.family.id} className="bg-white border border-slate-200/90 rounded-xl overflow-hidden flex flex-col">
              <div className="px-5 py-4 bg-slate-50 border-b border-slate-200 flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-[11px] font-bold text-blue-700 bg-blue-50 px-2 py-0.5 rounded">{ef.family.familyCode}</span>
                    <h3 className="text-base font-bold text-slate-900 truncate">{ef.family.parentName}</h3>
                  </div>
                  <p className="text-xs text-slate-500 mt-1 tabular-nums">
                    {ef.family.contactNumber}{ef.family.address ? ` · ${ef.family.address}` : ''}
                  </p>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() => openEdit(ef.family)}
                    className="p-1.5 text-slate-500 hover:text-slate-900 hover:bg-slate-200/60 rounded-lg"
                    title="Edit family"
                  >
                    <Pencil className="h-4 w-4" />
                  </button>
                </div>
              </div>

              <div className="p-4 flex-1">
                <table className="w-full text-xs">
                  <thead className="text-slate-500 border-b border-slate-200">
                    <tr>
                      <th className="pb-2 text-left font-medium">Student</th>
                      <th className="pb-2 text-left font-medium">Class</th>
                      <th className="pb-2 text-right font-medium">Annual Fee</th>
                      <th className="pb-2 text-right font-medium">Paid</th>
                      <th className="pb-2 text-right font-medium">Due</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {ef.children.map((child, idx) => {
                      const fin = studentFinancials.get(child.id) || { annualFee: 0, paid: 0, due: 0 };
                      const isEldest = idx === 0 && ef.children.length > 1;
                      return (
                        <tr key={child.id} className="hover:bg-blue-50/40">
                          <td className="py-2 pr-2">
                            <button
                              type="button"
                              onClick={() => setSelectedSibling(child)}
                              className="font-semibold text-blue-700 hover:underline text-left inline-flex items-center gap-1"
                            >
                              {isEldest && <Crown className="h-3 w-3 text-amber-600 shrink-0" />}
                              {child.fullName}
                            </button>
                            <p className="text-[10px] font-mono text-slate-400">
                              {child.studentCode}{isEldest ? ' · Bill Recipient (Daju)' : ''}
                            </p>
                          </td>
                          <td className="py-2 pr-2 text-slate-600">{className(child.classId)}</td>
                          <td className="py-2 px-1 text-right font-mono tabular-nums text-slate-700">{formatNPR(fin.annualFee)}</td>
                          <td className="py-2 px-1 text-right font-mono tabular-nums text-emerald-700">{formatNPR(fin.paid)}</td>
                          <td className={`py-2 pl-1 text-right font-mono tabular-nums font-semibold ${fin.due > 0 ? 'text-rose-700' : 'text-emerald-700'}`}>
                            {formatNPR(fin.due)}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              <div className="px-5 py-3.5 bg-slate-50 border-t border-slate-200 flex flex-wrap items-center justify-between gap-2">
                <div className="text-xs">
                  <span className="text-slate-500">Family Total Due:</span>{' '}
                  <strong className={`font-mono text-sm tabular-nums ${ef.totalDue > 0 ? 'text-rose-700' : 'text-emerald-700'}`}>
                    {formatNPR(ef.totalDue)}
                  </strong>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {ef.eldest && (
                    <button
                      type="button"
                      onClick={() => {
                        const nowBs = getCurrentBsYearMonth();
                        onPrint({
                          type: 'term_bill_bulk',
                          studentIds: [ef.eldest!.id],
                          bsYear: nowBs.bsYear,
                          bsMonth: nowBs.bsMonth,
                          familyBundle: true,
                        });
                      }}
                      className={btnSecondaryCls}
                      title="Print single combined bill addressed to eldest sibling (Daju)"
                    >
                      <Printer className="h-3.5 w-3.5" /> Daju Bill
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setSelectedFamily(ef.family)}
                    className={btnSecondaryCls}
                  >
                    <FileText className="h-3.5 w-3.5" /> Details
                  </button>
                  <button
                    type="button"
                    onClick={() => openCollect(ef.family)}
                    className={btnPrimaryCls}
                  >
                    <Wallet className="h-3.5 w-3.5" /> Collect Payment
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Create / Edit Family Modal */}
      <Modal
        open={formOpen}
        title={editing ? `Edit Family — ${editing.familyCode}` : 'Create Family Account'}
        onClose={() => setFormOpen(false)}
        size="lg"
      >
        <form onSubmit={saveFamily} className="space-y-4">
          <div className="grid sm:grid-cols-2 gap-3.5">
            <Field label="Parent / Family Name" required>
              <input required className={inputCls} placeholder="e.g. Sharma Family / Ram Sharma" value={familyForm.parentName} onChange={(e) => setFamilyForm({ ...familyForm, parentName: e.target.value })} />
            </Field>
            <Field label="Contact Number" required>
              <input required className={inputCls} placeholder="98XXXXXXXX" value={familyForm.contactNumber} onChange={(e) => setFamilyForm({ ...familyForm, contactNumber: e.target.value })} />
            </Field>
            <Field label="Email (Optional)">
              <input type="email" className={inputCls} value={familyForm.email} onChange={(e) => setFamilyForm({ ...familyForm, email: e.target.value })} />
            </Field>
            <Field label="Address">
              <input className={inputCls} placeholder="Municipality, Ward, District" value={familyForm.address} onChange={(e) => setFamilyForm({ ...familyForm, address: e.target.value })} />
            </Field>
          </div>

          <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-slate-900">Linked Children / Siblings</span>
              <span className="text-[11px] text-slate-500">{familyForm.studentIds.length} selected</span>
            </div>

            {familyForm.studentIds.length > 0 && (
              <div className="flex flex-wrap gap-2">
                {familyForm.studentIds.map((sid) => {
                  const st = data.students.find((s) => s.id === sid);
                  if (!st) return null;
                  return (
                    <span key={sid} className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-white border border-blue-200 text-xs">
                      <span className="font-semibold text-slate-900">{st.fullName}</span>
                      <span className="text-[11px] text-slate-500">{className(st.classId)}</span>
                      <button
                        type="button"
                        onClick={() => setFamilyForm((prev) => ({ ...prev, studentIds: prev.studentIds.filter((x) => x !== sid) }))}
                        className="text-slate-400 hover:text-rose-600"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </span>
                  );
                })}
              </div>
            )}

            <div className="flex gap-2">
              <select
                className={`${inputCls} flex-1`}
                value={pickStudentId}
                onChange={(e) => {
                  const val = e.target.value;
                  if (!val) return;
                  setFamilyForm((prev) => ({
                    ...prev,
                    studentIds: Array.from(new Set([...prev.studentIds, val])),
                  }));
                  setPickStudentId('');
                }}
              >
                <option value="">Select student to add to this family...</option>
                {data.students
                  .filter((s) => !familyForm.studentIds.includes(s.id))
                  .map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.fullName} ({className(s.classId)} · {s.studentCode} · Due: {formatNPR(s.balance)})
                    </option>
                  ))}
              </select>
            </div>
          </div>

          <Field label="Notes (Optional)">
            <input className={inputCls} placeholder="Scholarship agreement, contact preferences..." value={familyForm.notes} onChange={(e) => setFamilyForm({ ...familyForm, notes: e.target.value })} />
          </Field>

          {error && <div className="bg-rose-50 border border-rose-200 text-rose-800 text-xs px-3 py-2 rounded-lg">{error}</div>}

          <div className="flex justify-end gap-2 pt-3 border-t border-slate-200">
            <button type="button" onClick={() => setFormOpen(false)} className={btnSecondaryCls}>Cancel</button>
            <button type="submit" disabled={busy} className={btnPrimaryCls}>{busy ? 'Saving...' : editing ? 'Save Family Changes' : 'Create Family'}</button>
          </div>
        </form>
      </Modal>

      {/* Family Details & Payment History Modal */}
      <Modal
        open={Boolean(activeEnriched && !payOpen)}
        title={activeEnriched ? `${activeEnriched.family.parentName} (${activeEnriched.family.familyCode})` : ''}
        onClose={() => setSelectedFamily(null)}
        size="xl"
      >
        {activeEnriched && (
          <div className="space-y-5">
            <div className="grid grid-cols-3 gap-3">
              <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
                <p className="text-[11px] text-slate-500">Combined Annual Fees</p>
                <p className="font-mono font-bold text-slate-900 mt-0.5 tabular-nums">{formatNPR(activeEnriched.totalAnnual)}</p>
              </div>
              <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200">
                <p className="text-[11px] text-emerald-700">Combined Paid</p>
                <p className="font-mono font-bold text-emerald-800 mt-0.5 tabular-nums">{formatNPR(activeEnriched.totalPaid)}</p>
              </div>
              <div className="p-3 rounded-xl bg-rose-50 border border-rose-200">
                <p className="text-[11px] text-rose-700">Combined Outstanding Due</p>
                <p className="font-mono font-bold text-rose-800 mt-0.5 tabular-nums">{formatNPR(activeEnriched.totalDue)}</p>
              </div>
            </div>

            <div>
              <h4 className="text-xs font-bold text-slate-800 uppercase tracking-wide mb-2">Individual Sibling Ledgers</h4>
              <table className="w-full text-xs border border-slate-200 rounded-lg overflow-hidden">
                <thead className="bg-slate-50 text-slate-500">
                  <tr>
                    <th className="p-2.5 text-left">Student</th>
                    <th className="p-2.5 text-left">Class</th>
                    <th className="p-2.5 text-right">Annual Fee</th>
                    <th className="p-2.5 text-right">Paid</th>
                    <th className="p-2.5 text-right">Due</th>
                    <th className="p-2.5 text-right">Ledger</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {activeEnriched.children.map((c) => {
                    const fin = studentFinancials.get(c.id) || { annualFee: 0, paid: 0, due: 0 };
                    return (
                      <tr key={c.id}>
                        <td className="p-2.5 font-semibold text-slate-900">{c.fullName} <span className="font-mono text-[10px] text-slate-400">({c.studentCode})</span></td>
                        <td className="p-2.5 text-slate-600">{className(c.classId)}</td>
                        <td className="p-2.5 text-right font-mono tabular-nums">{formatNPR(fin.annualFee)}</td>
                        <td className="p-2.5 text-right font-mono tabular-nums text-emerald-700">{formatNPR(fin.paid)}</td>
                        <td className="p-2.5 text-right font-mono tabular-nums font-bold text-rose-700">{formatNPR(fin.due)}</td>
                        <td className="p-2.5 text-right">
                          <button type="button" onClick={() => onPrint({ type: 'student_ledger', studentId: c.id })} className="text-blue-700 hover:underline font-semibold inline-flex items-center gap-1">
                            <Printer className="h-3.5 w-3.5" /> Ledger
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <div>
              <h4 className="text-xs font-bold text-slate-800 uppercase tracking-wide mb-2">Family Payment History</h4>
              {activeEnriched.payments.length === 0 ? (
                <p className="text-xs text-slate-500">No payments recorded for this family yet.</p>
              ) : (
                <table className="w-full text-xs border border-slate-200 rounded-lg overflow-hidden">
                  <thead className="bg-slate-50 text-slate-500">
                    <tr>
                      <th className="p-2.5 text-left">Receipt #</th>
                      <th className="p-2.5 text-left">Student</th>
                      <th className="p-2.5 text-left">Date (BS)</th>
                      <th className="p-2.5 text-left">Method</th>
                      <th className="p-2.5 text-right">Amount</th>
                      <th className="p-2.5 text-right">Print</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {activeEnriched.payments.map((p) => (
                      <tr key={p.id}>
                        <td className="p-2.5 font-mono">{p.receiptNumber}</td>
                        <td className="p-2.5 font-medium">{data.students.find((s) => s.id === p.studentId)?.fullName || '-'}</td>
                        <td className="p-2.5 font-mono text-slate-500">{p.paymentDateBs} BS</td>
                        <td className="p-2.5">{p.paymentMethod}</td>
                        <td className="p-2.5 text-right font-mono font-semibold text-emerald-700">{formatNPR(p.amount)}</td>
                        <td className="p-2.5 text-right">
                          <button type="button" onClick={() => onPrint({ type: 'receipt', id: p.id })} className="text-blue-700 hover:underline font-semibold">A4</button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </div>
        )}
      </Modal>

      {/* Sibling Quick Ledger Preview Modal */}
      <Modal
        open={Boolean(selectedSibling)}
        title={selectedSibling ? `${selectedSibling.fullName} · ${selectedSibling.studentCode}` : ''}
        onClose={() => setSelectedSibling(null)}
        size="lg"
      >
        {selectedSibling && (() => {
          const entries = (data.studentLedger || []).filter((l) => l.studentId === selectedSibling.id);
          return (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs bg-slate-50 p-3.5 rounded-xl border border-slate-200">
                <div>
                  <p className="font-bold text-slate-900">{selectedSibling.fullName} ({className(selectedSibling.classId)})</p>
                  <p className="text-slate-500">Roll {selectedSibling.rollNumber} · Guardian: {selectedSibling.guardianName || selectedSibling.fatherName} ({selectedSibling.guardianPhone})</p>
                </div>
                <div className="text-right">
                  <StatusText status={selectedSibling.balance > 0 ? 'Partial' : 'Paid'} />
                  <p className="font-mono font-bold text-sm mt-0.5">{formatNPR(selectedSibling.balance)}</p>
                </div>
              </div>
              <div className="flex flex-wrap gap-2">
                <button type="button" onClick={() => onPrint({ type: 'student_ledger', studentId: selectedSibling.id })} className={btnPrimaryCls}>
                  <Printer className="h-3.5 w-3.5" /> Print Individual Ledger
                </button>
                <button type="button" onClick={() => onPrint({ type: 'statement', studentId: selectedSibling.id })} className={btnSecondaryCls}>
                  <FileText className="h-3.5 w-3.5" /> Fee Statement
                </button>
              </div>
              {entries.length === 0 ? (
                <p className="text-xs text-slate-500 py-4 text-center">No ledger entries recorded for this student yet.</p>
              ) : (
                <div className="overflow-x-auto border border-slate-200 rounded-lg">
                  <table className="w-full text-xs">
                    <thead className="bg-slate-50 text-slate-500">
                      <tr><th className="p-2 text-left">Date</th><th className="p-2 text-left">Ref</th><th className="p-2 text-left">Particulars</th><th className="p-2 text-right">Debit</th><th className="p-2 text-right">Credit</th><th className="p-2 text-right">Balance</th></tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {entries.slice(0, 20).map((l) => (
                        <tr key={l.id}>
                          <td className="p-2 font-mono">{l.dateBs}</td>
                          <td className="p-2 font-mono">{l.invoiceNumber}</td>
                          <td className="p-2">{l.particulars}</td>
                          <td className="p-2 text-right font-mono text-rose-700">{l.debit > 0 ? formatNPR(l.debit) : '-'}</td>
                          <td className="p-2 text-right font-mono text-emerald-700">{l.credit > 0 ? formatNPR(l.credit) : '-'}</td>
                          <td className="p-2 text-right font-mono font-bold">{formatNPR(l.balanceAfter)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          );
        })()}
      </Modal>

      {/* Collect Multi-Child Family Payment Modal */}
      <Modal
        open={payOpen}
        title={selectedFamily ? `Collect Family Payment — ${selectedFamily.parentName}` : 'Collect Family Payment'}
        onClose={() => setPayOpen(false)}
        size="lg"
      >
        {selectedFamily && (
          <form onSubmit={submitFamilyCollection} className="space-y-4">
            <p className="text-xs text-slate-600">
              Allocate amounts per child below. Each child receives their own separate receipt number and individual student ledger entry — ledgers are never merged.
            </p>
            <div className="border border-slate-200 rounded-xl overflow-hidden">
              <table className="w-full text-xs">
                <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                  <tr>
                    <th className="p-2.5 text-left">Child</th>
                    <th className="p-2.5 text-right">Current Due</th>
                    <th className="p-2.5 text-right w-32">Pay Amount (NPR)</th>
                    <th className="p-2.5 text-right w-28">Discount</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {selectedFamily.studentIds.map((sid) => {
                    const st = data.students.find((s) => s.id === sid);
                    if (!st) return null;
                    const row = collectForm.allocations[sid] || { amount: '', discount: '0', examName: '' };
                    return (
                      <tr key={sid}>
                        <td className="p-2.5">
                          <p className="font-semibold text-slate-900">{st.fullName}</p>
                          <p className="text-[11px] text-slate-500">{className(st.classId)} · {st.studentCode}</p>
                        </td>
                        <td className="p-2.5 text-right font-mono font-semibold text-rose-700">{formatNPR(st.balance)}</td>
                        <td className="p-2.5">
                          <input
                            type="number"
                            min="0"
                            step="0.01"
                            className={`${inputCls} text-right font-mono py-1.5`}
                            value={row.amount}
                            onChange={(e) =>
                              setCollectForm((prev) => ({
                                ...prev,
                                allocations: { ...prev.allocations, [sid]: { ...row, amount: e.target.value } },
                              }))
                            }
                          />
                        </td>
                        <td className="p-2.5">
                          <input
                            type="number"
                            min="0"
                            step="0.01"
                            className={`${inputCls} text-right font-mono py-1.5`}
                            value={row.discount}
                            onChange={(e) =>
                              setCollectForm((prev) => ({
                                ...prev,
                                allocations: { ...prev.allocations, [sid]: { ...row, discount: e.target.value } },
                              }))
                            }
                          />
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <div className="grid sm:grid-cols-3 gap-3">
              <Field label="Payment Method">
                <select
                  className={inputCls}
                  value={collectForm.paymentMethod}
                  onChange={(e) => {
                    const method = e.target.value as 'Cash' | 'Bank Transfer' | 'Online' | 'Cheque';
                    setCollectForm({ ...collectForm, paymentMethod: method, accountId: method === 'Cash' ? 'acc-1001' : 'acc-1010' });
                  }}
                >
                  <option>Cash</option>
                  <option>Bank Transfer</option>
                  <option>Online</option>
                  <option>Cheque</option>
                </select>
              </Field>
              <Field label="Deposit Account">
                <select className={inputCls} value={collectForm.accountId} onChange={(e) => setCollectForm({ ...collectForm, accountId: e.target.value })}>
                  {cashBankAccounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
                </select>
              </Field>
              <Field label="Reference No.">
                <input className={inputCls} placeholder="eSewa / Bank Ref" value={collectForm.referenceNo} onChange={(e) => setCollectForm({ ...collectForm, referenceNo: e.target.value })} />
              </Field>
            </div>
            <Field label="Remarks">
              <input className={inputCls} placeholder="Paid by parent for siblings" value={collectForm.remarks} onChange={(e) => setCollectForm({ ...collectForm, remarks: e.target.value })} />
            </Field>

            <div className="flex items-center justify-between pt-3 border-t border-slate-200">
              <span className="text-xs text-slate-600">
                Total Allocation: <strong className="font-mono text-sm text-emerald-700">{formatNPR(totalAllocationNow)}</strong>
              </span>
              <div className="flex gap-2">
                <button type="button" onClick={() => setPayOpen(false)} className={btnSecondaryCls}>Cancel</button>
                <button type="submit" disabled={busy || totalAllocationNow <= 0} className={btnPrimaryCls}>
                  {busy ? 'Posting...' : 'Confirm & Issue Receipts'}
                </button>
              </div>
            </div>
          </form>
        )}
      </Modal>
    </div>
  );
}
