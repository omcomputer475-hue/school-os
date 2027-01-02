import React, { useEffect, useMemo, useState } from 'react';
import { Columns2, Copy, LayoutGrid, List, Pencil, Plus, Printer, RefreshCw, RotateCcw, Save, Trash2, Wallet } from 'lucide-react';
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
import { BS_MONTHS_EN, currentBsYear, formatNPR } from '../../lib/bsDate.ts';
import type { BootstrapData, PrintDocumentRequest } from '../../types.ts';

export function FeesModule({
  data,
  onRefresh,
  onPrint,
}: {
  data: BootstrapData;
  onRefresh: () => Promise<void>;
  onPrint: (req: PrintDocumentRequest) => void;
}) {
  const [tab, setTab] = useState<'invoices' | 'payments' | 'ledger' | 'structures'>('invoices');
  const [billingOpen, setBillingOpen] = useState(false);
  const [customInvOpen, setCustomInvOpen] = useState(false);
  const [payOpen, setPayOpen] = useState(false);
  const [dualOpen, setDualOpen] = useState(false);
  const [dualForm, setDualForm] = useState({
    studentId1: data.students[0]?.id || '',
    invoiceId1: '',
    studentId2: data.students[1]?.id || data.students[0]?.id || '',
    invoiceId2: '',
  });
  const [ledgerStudentId, setLedgerStudentId] = useState(data.students[0]?.id || '');
  const [ledgerScope, setLedgerScope] = useState<'all' | 'daily' | 'monthly' | 'year' | 'exam'>('all');
  const [ledgerExam, setLedgerExam] = useState('ALL');
  const [reverseTarget, setReverseTarget] = useState<{ id: string; receiptNumber: string } | null>(null);
  const [reverseReason, setReverseReason] = useState('');
  const [catOpen, setCatOpen] = useState(false);
  const [editingCatId, setEditingCatId] = useState<string | null>(null);
  const [confirmDeleteCat, setConfirmDeleteCat] = useState<{ id: string; name: string } | null>(null);
  const [confirmCopyOpen, setConfirmCopyOpen] = useState(false);
  const [structureView, setStructureView] = useState<'by-class' | 'matrix'>('by-class');
  const [selectedClassId, setSelectedClassId] = useState<string>('');
  const [msg, setMsg] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const bsYear = currentBsYear();
  const [billingPeriod, setBillingPeriod] = useState(`${bsYear}-${BS_MONTHS_EN[new Date().getMonth() % 12]}`);
  const [billingClassId, setBillingClassId] = useState('ALL');

  const [invForm, setInvForm] = useState({
    studentId: data.students[0]?.id || '',
    billingPeriod: 'Additional Charges',
    itemName: 'Examination Fee',
    amount: '1500',
    discount: '0',
    fine: '0',
  });

  const [payForm, setPayForm] = useState({
    studentId: data.students[0]?.id || '',
    invoiceId: '',
    examinationId: '',
    examName: '',
    amount: '',
    discount: '0',
    paymentMethod: 'Cash',
    accountId: 'acc-1001',
    referenceNo: '',
    remarks: '',
    isAdvance: false,
  });

  const currentAy = data.academicYears.find((a) => a.isCurrent) || data.academicYears[0];
  const activeExams = currentAy?.examConfigs && currentAy.examConfigs.length > 0
    ? [...currentAy.examConfigs].sort((a, b) => a.order - b.order)
    : [];

  const [catForm, setCatForm] = useState({
    name: '',
    frequency: 'Monthly' as 'Monthly' | 'One-Time' | 'Annual' | 'Per-Exam',
    isMandatory: true,
  });

  // Sparse map of unsaved edits: key = `${classId}::${categoryId}` -> input string
  const [dirtyEdits, setDirtyEdits] = useState<Record<string, string>>({});

  const sortedClasses = useMemo(
    () => [...data.classes].sort((a, b) => (a.order ?? 0) - (b.order ?? 0)),
    [data.classes],
  );

  useEffect(() => {
    if (!sortedClasses.length) {
      setSelectedClassId('');
      return;
    }
    if (!selectedClassId || !sortedClasses.some((c) => c.id === selectedClassId)) {
      setSelectedClassId(sortedClasses[0].id);
    }
  }, [sortedClasses, selectedClassId]);

  const activeClass = sortedClasses.find((c) => c.id === selectedClassId) || sortedClasses[0] || null;

  const studentName = (id: string) => data.students.find((s) => s.id === id)?.fullName || 'Student';
  const cashBankAccounts = data.accounts.filter((a) => a.isCashOrBank);
  const selectedPayStudent = data.students.find((s) => s.id === payForm.studentId);
  const selectedPayOpenInvoices = useMemo(
    () => data.feeInvoices.filter((i) => i.studentId === payForm.studentId && i.totalAmount - i.paidAmount > 0.01),
    [data.feeInvoices, payForm.studentId],
  );

  const getSavedNumber = (classId: string, categoryId: string): number => {
    const found = data.feeStructures.find((f) => f.classId === classId && f.categoryId === categoryId);
    return found ? Number(found.amount || 0) : 0;
  };

  const getInputValue = (classId: string, categoryId: string): string => {
    const key = `${classId}::${categoryId}`;
    if (key in dirtyEdits) return dirtyEdits[key];
    const saved = getSavedNumber(classId, categoryId);
    return saved > 0 ? String(saved) : '';
  };

  const getEffectiveNumber = (classId: string, categoryId: string): number => {
    const raw = getInputValue(classId, categoryId).trim();
    if (!raw) return 0;
    const num = Number(raw);
    return Number.isFinite(num) && num >= 0 ? num : 0;
  };

  const handleCellChange = (classId: string, categoryId: string, rawVal: string) => {
    const cleaned = rawVal === '' ? '' : rawVal.replace(/[^0-9.]/g, '');
    const key = `${classId}::${categoryId}`;
    const saved = getSavedNumber(classId, categoryId);
    const nextNum = cleaned === '' ? 0 : Number(cleaned);
    setDirtyEdits((prev) => {
      const next = { ...prev };
      if (Number.isFinite(nextNum) && nextNum === saved && (cleaned === '' ? saved === 0 : true)) {
        delete next[key];
      } else {
        next[key] = cleaned;
      }
      return next;
    });
  };

  const isRowDirty = (classId: string): boolean => {
    return data.feeCategories.some((cat) => `${classId}::${cat.id}` in dirtyEdits);
  };

  const hasAnyDirtyFee = sortedClasses.some((c) => isRowDirty(c.id));

  const classTotals = (classId: string) => {
    let monthly = 0;
    let oneTime = 0;
    let annual = 0;
    let perExam = 0;
    let configured = 0;
    for (const cat of data.feeCategories) {
      const amt = getEffectiveNumber(classId, cat.id);
      if (amt > 0) configured++;
      if (cat.frequency === 'Monthly') monthly += amt;
      else if (cat.frequency === 'One-Time') oneTime += amt;
      else if (cat.frequency === 'Annual') annual += amt;
      else if (cat.frequency === 'Per-Exam') perExam += amt;
    }
    return { monthly, oneTime, annual, perExam, other: oneTime + annual + perExam, configured };
  };

  async function runAutoBilling(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError('');
    setMsg('');
    try {
      const res = await apiRequest<{ created: number; skipped: number }>('/api/fee-invoices/generate-monthly', {
        method: 'POST',
        body: JSON.stringify({ billingPeriod, classId: billingClassId, includeOneTime: false }),
      });
      setMsg(`Generated ${res.created} invoices for ${billingPeriod} (${res.skipped} skipped to prevent duplicates).`);
      setBillingOpen(false);
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Billing failed.');
    } finally {
      setBusy(false);
    }
  }

  async function createCustomInvoice(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      await apiRequest('/api/fee-invoices', {
        method: 'POST',
        body: JSON.stringify({
          studentId: invForm.studentId,
          billingPeriod: invForm.billingPeriod,
          items: [{ name: invForm.itemName, amount: Number(invForm.amount), categoryId: 'custom' }],
          discount: Number(invForm.discount || 0),
          fine: Number(invForm.fine || 0),
        }),
      });
      setCustomInvOpen(false);
      setMsg('Invoice created and posted to Student Fee Receivable.');
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create invoice.');
    } finally {
      setBusy(false);
    }
  }

  async function receivePayment(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      const idempotencyKey = typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : `pay-${Date.now()}-${Math.random()}`;
      const res = await apiRequest<{ payment: { receiptNumber: string; id: string } }>('/api/fee-payments', {
        method: 'POST',
        body: JSON.stringify({
          ...payForm,
          invoiceId: payForm.invoiceId || undefined,
          examinationId: payForm.examinationId || undefined,
          examName: payForm.examName || undefined,
          academicYearId: currentAy?.id,
          idempotencyKey,
          amount: Number(payForm.amount),
          discount: Number(payForm.discount || 0),
        }),
      });
      setPayOpen(false);
      setMsg(`Payment received! Receipt ${res.payment.receiptNumber} posted to ledger.`);
      setPayForm({ ...payForm, amount: '', discount: '0', referenceNo: '', remarks: '', invoiceId: '', examinationId: '', examName: '' });
      await onRefresh();
      onPrint({ type: 'receipt', id: res.payment.id });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Payment failed.');
    } finally {
      setBusy(false);
    }
  }

  async function confirmReversePayment(e: React.FormEvent) {
    e.preventDefault();
    if (!reverseTarget) return;
    setBusy(true);
    setError('');
    try {
      await apiRequest(`/api/fee-payments/${reverseTarget.id}/reverse`, {
        method: 'POST',
        body: JSON.stringify({ reason: reverseReason || 'Authorized reversal' }),
      });
      setMsg(`Reversed payment ${reverseTarget.receiptNumber} with audit trail.`);
      setReverseTarget(null);
      setReverseReason('');
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to reverse payment.');
    } finally {
      setBusy(false);
    }
  }

  function openAddCategory() {
    setEditingCatId(null);
    setCatForm({ name: '', frequency: 'Monthly', isMandatory: true });
    setCatOpen(true);
  }

  function openEditCategory(cat: BootstrapData['feeCategories'][number]) {
    setEditingCatId(cat.id);
    setCatForm({ name: cat.name, frequency: cat.frequency, isMandatory: cat.isMandatory });
    setCatOpen(true);
  }

  async function saveFeeCategory(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError('');
    setMsg('');
    try {
      if (editingCatId) {
        await apiRequest(`/api/fee-categories/${editingCatId}`, {
          method: 'PUT',
          body: JSON.stringify(catForm),
        });
        setMsg(`Updated fee category "${catForm.name}".`);
      } else {
        await apiRequest('/api/fee-categories', {
          method: 'POST',
          body: JSON.stringify(catForm),
        });
        setMsg(`Added fee category "${catForm.name}". Enter amounts below and save.`);
      }
      setCatOpen(false);
      setEditingCatId(null);
      setCatForm({ name: '', frequency: 'Monthly', isMandatory: true });
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save fee category.');
    } finally {
      setBusy(false);
    }
  }

  async function deleteFeeCategory(id: string, name: string) {
    setBusy(true);
    setError('');
    setMsg('');
    try {
      await apiRequest(`/api/fee-categories/${id}`, { method: 'DELETE' });
      setDirtyEdits((prev) => {
        const next: Record<string, string> = {};
        for (const [k, v] of Object.entries(prev)) {
          if (!k.endsWith(`::${id}`)) next[k] = v;
        }
        return next;
      });
      setConfirmDeleteCat(null);
      setMsg(`Removed fee category "${name}".`);
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to remove fee category.');
    } finally {
      setBusy(false);
    }
  }

  async function saveClassRow(classId: string, label: string) {
    setBusy(true);
    setError('');
    setMsg('');
    try {
      const items = data.feeCategories.map((cat) => ({
        classId,
        categoryId: cat.id,
        amount: getEffectiveNumber(classId, cat.id),
        dueDay: 15,
      }));
      const res = await apiRequest<{ updated: number; cleared?: number }>('/api/fee-structures/batch', {
        method: 'POST',
        body: JSON.stringify({ items }),
      });
      setDirtyEdits((prev) => {
        const next = { ...prev };
        for (const cat of data.feeCategories) {
          delete next[`${classId}::${cat.id}`];
        }
        return next;
      });
      setMsg(`Saved fees for ${label} (${res.updated} active fee item${res.updated === 1 ? '' : 's'}).`);
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save class fees.');
    } finally {
      setBusy(false);
    }
  }

  async function copyActiveClassToAll() {
    if (!activeClass || !data.feeCategories.length) return;
    setBusy(true);
    setError('');
    setMsg('');
    try {
      const items: Array<{ classId: string; categoryId: string; amount: number; dueDay: number }> = [];
      for (const cls of sortedClasses) {
        for (const cat of data.feeCategories) {
          items.push({
            classId: cls.id,
            categoryId: cat.id,
            amount: getEffectiveNumber(activeClass.id, cat.id),
            dueDay: 15,
          });
        }
      }
      await apiRequest('/api/fee-structures/batch', {
        method: 'POST',
        body: JSON.stringify({ items }),
      });
      setDirtyEdits({});
      setConfirmCopyOpen(false);
      setMsg(`Copied ${activeClass.name}'s fee structure to all ${sortedClasses.length} classes.`);
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to copy fees to all classes.');
    } finally {
      setBusy(false);
    }
  }

  async function saveAllClassFees() {
    if (!sortedClasses.length || !data.feeCategories.length) return;
    setBusy(true);
    setError('');
    setMsg('');
    try {
      const items: Array<{ classId: string; categoryId: string; amount: number; dueDay: number }> = [];
      for (const cls of sortedClasses) {
        for (const cat of data.feeCategories) {
          items.push({
            classId: cls.id,
            categoryId: cat.id,
            amount: getEffectiveNumber(cls.id, cat.id),
            dueDay: 15,
          });
        }
      }
      const res = await apiRequest<{ updated: number; cleared?: number }>('/api/fee-structures/batch', {
        method: 'POST',
        body: JSON.stringify({ items }),
      });
      setDirtyEdits({});
      setMsg(`Saved all class-wise fees (${res.updated} active entries).`);
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save class fees.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-5">
      <PageHeader
        title="Fee Management"
        subtitle="Automated monthly billing, duplicate prevention, partial & advance payments, and A4 receipts."
        actions={
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={() => setDualOpen(true)} className={btnSecondaryCls} disabled={data.students.length === 0}>
              <Columns2 className="h-3.5 w-3.5" />
              Dual Bill (A4 Landscape)
            </button>
            <button type="button" onClick={() => setBillingOpen(true)} className={btnSecondaryCls} disabled={!data.students.length}>
              <RefreshCw className="h-3.5 w-3.5" />
              Auto Monthly Billing
            </button>
            <button type="button" onClick={() => setCustomInvOpen(true)} className={btnSecondaryCls} disabled={!data.students.length}>
              <Plus className="h-3.5 w-3.5" />
              New Invoice
            </button>
            <button type="button" onClick={() => setPayOpen(true)} className={btnPrimaryCls} disabled={!data.students.length}>
              <Wallet className="h-3.5 w-3.5" />
              Receive Payment
            </button>
          </div>
        }
      />

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        <StatCard label="Total Billed" value={formatNPR(data.metrics.totalBilled)} />
        <StatCard label="Total Collected" value={formatNPR(data.metrics.totalCollected)} tone="positive" />
        <StatCard label="Outstanding Dues" value={formatNPR(data.metrics.totalOutstanding)} tone={data.metrics.totalOutstanding > 0 ? 'danger' : 'default'} />
        <StatCard label="Today's Collection" value={formatNPR(data.metrics.todayCollection)} tone="brand" />
      </div>

      {msg && <div className="bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs px-4 py-2.5 rounded-xl">{msg}</div>}
      {error && <div className="bg-rose-50 border border-rose-200 text-rose-800 text-xs px-4 py-2.5 rounded-xl">{error}</div>}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex gap-1 p-1 bg-slate-200/60 rounded-xl">
          {(['invoices', 'payments', 'ledger', 'structures'] as const).map((t) => (
            <button key={t} type="button" onClick={() => setTab(t)} className={`px-3.5 py-1.5 text-xs font-semibold rounded-lg capitalize ${tab === t ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'}`}>
              {t === 'structures' ? 'Fee Structures' : t === 'ledger' ? 'Student Ledger' : t}
            </button>
          ))}
        </div>
        {tab === 'invoices' && (
          <ExportButtons
            filename="schoolos-invoices"
            rows={data.feeInvoices.map((i) => ({
              Invoice: i.invoiceNumber, Student: studentName(i.studentId), Period: i.billingPeriod,
              DateBS: i.issueDateBs, Total: i.totalAmount, Paid: i.paidAmount, Due: i.totalAmount - i.paidAmount, Status: i.status,
            }))}
          />
        )}
        {tab === 'structures' && (
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex gap-0.5 p-0.5 bg-slate-200/70 rounded-lg">
              <button
                type="button"
                onClick={() => setStructureView('by-class')}
                className={`px-2.5 py-1 text-xs font-semibold rounded-md flex items-center gap-1 ${
                  structureView === 'by-class' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
                }`}
              >
                <List className="h-3.5 w-3.5" /> By Class
              </button>
              <button
                type="button"
                onClick={() => setStructureView('matrix')}
                className={`px-2.5 py-1 text-xs font-semibold rounded-md flex items-center gap-1 ${
                  structureView === 'matrix' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
                }`}
              >
                <LayoutGrid className="h-3.5 w-3.5" /> Full Table
              </button>
            </div>
            <button type="button" onClick={openAddCategory} className={btnSecondaryCls}>
              <Plus className="h-3.5 w-3.5" /> Add Category
            </button>
            {structureView === 'matrix' && (
              <button
                type="button"
                disabled={busy || !sortedClasses.length || !data.feeCategories.length}
                onClick={() => void saveAllClassFees()}
                className={btnPrimaryCls}
              >
                <Save className="h-3.5 w-3.5" />
                {busy ? 'Saving...' : hasAnyDirtyFee ? 'Save All Changes' : 'Save All'}
              </button>
            )}
          </div>
        )}
      </div>

      {tab === 'invoices' && (
        data.feeInvoices.length === 0 ? (
          <EmptyState icon={<Wallet className="h-6 w-6" />} title="No fee invoices yet" description="Admit a student (auto-invoice) or run Auto Monthly Billing to generate bills without duplicates." />
        ) : (
          <div className="bg-white border border-slate-200/90 rounded-xl overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-slate-50 border-b border-slate-200 text-xs text-slate-500">
                  <tr>
                    <th className="px-4 py-3 text-left">Invoice #</th>
                    <th className="px-3 py-3 text-left">Student</th>
                    <th className="px-3 py-3 text-left">Period</th>
                    <th className="px-3 py-3 text-right">Total</th>
                    <th className="px-3 py-3 text-right">Paid</th>
                    <th className="px-3 py-3 text-right">Due</th>
                    <th className="px-3 py-3 text-left">Status</th>
                    <th className="px-4 py-3 text-right">Print / Pay</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {data.feeInvoices.map((inv) => {
                    const due = Math.max(0, inv.totalAmount - inv.paidAmount);
                    return (
                      <tr key={inv.id} className="hover:bg-slate-50/70">
                        <td className="px-4 py-2.5 font-mono text-xs">{inv.invoiceNumber}</td>
                        <td className="px-3 py-2.5 font-medium text-slate-900">{studentName(inv.studentId)}</td>
                        <td className="px-3 py-2.5 text-xs text-slate-600">{inv.billingPeriod}</td>
                        <td className="px-3 py-2.5 text-right font-mono text-xs tabular-nums">{formatNPR(inv.totalAmount)}</td>
                        <td className="px-3 py-2.5 text-right font-mono text-xs tabular-nums text-emerald-700">{formatNPR(inv.paidAmount)}</td>
                        <td className="px-3 py-2.5 text-right font-mono text-xs tabular-nums text-rose-700 font-semibold">{formatNPR(due)}</td>
                        <td className="px-3 py-2.5"><StatusText status={inv.status} /></td>
                        <td className="px-4 py-2.5 text-right whitespace-nowrap space-x-1">
                          {due > 0 && (
                            <button
                              type="button"
                              onClick={() => {
                                setPayForm({ ...payForm, studentId: inv.studentId, invoiceId: inv.id, amount: String(due), isAdvance: false });
                                setPayOpen(true);
                              }}
                              className="px-2.5 py-1 text-xs font-semibold text-white bg-[var(--school-primary)] rounded-md"
                            >
                              Collect
                            </button>
                          )}
                          <button type="button" onClick={() => onPrint({ type: 'invoice', id: inv.id })} className="p-1.5 text-slate-500 hover:text-[var(--school-primary)] hover:bg-blue-50 rounded-lg inline-flex">
                            <Printer className="h-4 w-4" />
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
      )}

      {tab === 'payments' && (
        data.feePayments.length === 0 ? (
          <EmptyState icon={<Wallet className="h-6 w-6" />} title="No payments recorded" description="Record full, partial, or advance student fee payments to issue A4 receipts." />
        ) : (
          <div className="bg-white border border-slate-200/90 rounded-xl overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-slate-50 border-b border-slate-200 text-xs text-slate-500">
                  <tr>
                    <th className="px-4 py-3 text-left">Receipt #</th>
                    <th className="px-3 py-3 text-left">Student</th>
                    <th className="px-3 py-3 text-left">Date (BS)</th>
                    <th className="px-3 py-3 text-left">Method</th>
                    <th className="px-3 py-3 text-right">Amount</th>
                    <th className="px-4 py-3 text-right">Receipt</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {data.feePayments.map((p) => (
                    <tr key={p.id} className="hover:bg-slate-50/70">
                      <td className="px-4 py-2.5 font-mono text-xs">{p.receiptNumber}</td>
                      <td className="px-3 py-2.5 font-medium">{studentName(p.studentId)} {p.isAdvance && <span className="text-[11px] text-amber-700 font-semibold">(Advance)</span>}</td>
                      <td className="px-3 py-2.5 font-mono text-xs text-slate-600">{p.paymentDateBs} BS</td>
                      <td className="px-3 py-2.5 text-xs">{p.paymentMethod}</td>
                      <td className="px-3 py-2.5 text-right font-mono text-xs font-semibold tabular-nums text-emerald-700">{formatNPR(p.amount)}</td>
                      <td className="px-4 py-2.5 text-right whitespace-nowrap space-x-1">
                        {!p.isReversed && !p.isRefund && (
                          <button
                            type="button"
                            onClick={() => { setReverseTarget({ id: p.id, receiptNumber: p.receiptNumber }); setReverseReason(''); }}
                            className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold text-amber-700 bg-amber-50 hover:bg-amber-100 rounded-lg"
                          >
                            <RotateCcw className="h-3 w-3" /> Reverse
                          </button>
                        )}
                        <button type="button" onClick={() => onPrint({ type: 'receipt', id: p.id })} className={btnSecondaryCls}><Printer className="h-3.5 w-3.5" /> A4</button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )
      )}

      {tab === 'ledger' && (() => {
        const st = data.students.find((s) => s.id === ledgerStudentId) || data.students[0];
        const allEntries = st ? (data.studentLedger || []).filter((l) => l.studentId === st.id) : [];
        const todayStr = new Date().toISOString().slice(0, 10);
        const monthStr = todayStr.slice(0, 7);
        const entries = allEntries.filter((l) => {
          if (ledgerScope === 'daily') return l.dateAd === todayStr;
          if (ledgerScope === 'monthly') return l.dateAd.startsWith(monthStr);
          if (ledgerScope === 'year' && currentAy) return l.academicYearId === currentAy.id;
          if (ledgerScope === 'exam' && ledgerExam !== 'ALL') return l.examName === ledgerExam;
          return true;
        });
        const totalDr = entries.reduce((s, l) => s + l.debit, 0);
        const totalCr = entries.reduce((s, l) => s + l.credit, 0);
        return (
          <div className="space-y-4">
            <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap items-center gap-3 justify-between">
              <div className="flex flex-wrap items-center gap-2.5 flex-1">
                <select className={`${inputCls} sm:w-64`} value={st?.id || ''} onChange={(e) => setLedgerStudentId(e.target.value)}>
                  {data.students.map((s) => (
                    <option key={s.id} value={s.id}>{s.fullName} ({s.studentCode}) — Due: {formatNPR(s.balance)}</option>
                  ))}
                </select>
                <select className={`${inputCls} sm:w-40`} value={ledgerScope} onChange={(e) => setLedgerScope(e.target.value as 'all' | 'daily' | 'monthly' | 'year' | 'exam')}>
                  <option value="all">Complete History</option>
                  <option value="year">Current Year</option>
                  <option value="monthly">This Month</option>
                  <option value="daily">Today</option>
                  <option value="exam">Examination-wise</option>
                </select>
                {ledgerScope === 'exam' && (
                  <select className={`${inputCls} sm:w-44`} value={ledgerExam} onChange={(e) => setLedgerExam(e.target.value)}>
                    <option value="ALL">All Exams</option>
                    {Array.from(new Set(allEntries.map((l) => l.examName).filter(Boolean))).map((name) => (
                      <option key={name} value={name}>{name}</option>
                    ))}
                  </select>
                )}
              </div>
              {st && (
                <div className="flex flex-wrap gap-2">
                  <ExportButtons
                    filename={`student-ledger-${st.studentCode}`}
                    rows={entries.map((l) => ({
                      DateBS: l.dateBs, InvoiceNo: l.invoiceNumber, Exam: l.examName || '', Particulars: l.particulars,
                      Debit: l.debit, Credit: l.credit, Balance: l.balanceAfter, Method: l.paymentMethod || '', Ref: l.referenceNo || '',
                    }))}
                  />
                  <button type="button" onClick={() => onPrint({ type: 'student_ledger', studentId: st.id })} className={btnPrimaryCls}>
                    <Printer className="h-3.5 w-3.5" /> Print / PDF Ledger
                  </button>
                </div>
              )}
            </div>

            {!st || entries.length === 0 ? (
              <EmptyState icon={<Wallet className="h-6 w-6" />} title="No ledger entries found" description="Fee charges, payments, discounts, and adjustments for the selected student appear automatically here." />
            ) : (
              <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full text-xs">
                    <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                      <tr>
                        <th className="px-3 py-2.5 text-left">Date (BS)</th>
                        <th className="px-3 py-2.5 text-left">Invoice / Ref</th>
                        <th className="px-3 py-2.5 text-left">Exam</th>
                        <th className="px-3 py-2.5 text-left">Particulars</th>
                        <th className="px-3 py-2.5 text-right">Debit</th>
                        <th className="px-3 py-2.5 text-right">Credit</th>
                        <th className="px-3 py-2.5 text-right">Balance</th>
                        <th className="px-3 py-2.5 text-left">Method</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {entries.map((l) => (
                        <tr key={l.id} className="hover:bg-slate-50/70">
                          <td className="px-3 py-2 font-mono whitespace-nowrap">{l.dateBs}</td>
                          <td className="px-3 py-2 font-mono whitespace-nowrap">{l.invoiceNumber}</td>
                          <td className="px-3 py-2 text-slate-600">{l.examName || '-'}</td>
                          <td className="px-3 py-2">{l.particulars}</td>
                          <td className="px-3 py-2 text-right font-mono text-rose-700">{l.debit > 0 ? formatNPR(l.debit) : '-'}</td>
                          <td className="px-3 py-2 text-right font-mono text-emerald-700">{l.credit > 0 ? formatNPR(l.credit) : '-'}</td>
                          <td className="px-3 py-2 text-right font-mono font-bold">{formatNPR(l.balanceAfter)}</td>
                          <td className="px-3 py-2 text-slate-600">{l.paymentMethod || '-'}</td>
                        </tr>
                      ))}
                      <tr className="bg-slate-50 font-bold border-t-2 border-slate-200">
                        <td colSpan={4} className="px-3 py-2.5 text-right">Totals</td>
                        <td className="px-3 py-2.5 text-right font-mono text-rose-700">{formatNPR(totalDr)}</td>
                        <td className="px-3 py-2.5 text-right font-mono text-emerald-700">{formatNPR(totalCr)}</td>
                        <td className="px-3 py-2.5 text-right font-mono">{formatNPR(st.balance)}</td>
                        <td />
                      </tr>
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </div>
        );
      })()}

      {tab === 'structures' && (
        sortedClasses.length === 0 ? (
          <EmptyState
            icon={<Wallet className="h-6 w-6" />}
            title="No classes configured yet"
            description="Create classes in Academics first, then configure class-wise fees here."
          />
        ) : data.feeCategories.length === 0 ? (
          <EmptyState
            icon={<Wallet className="h-6 w-6" />}
            title="No fee categories yet"
            description="Add a fee category such as Monthly Tuition Fee, Admission Fee, or Computer Fee."
            action={
              <button type="button" onClick={openAddCategory} className={btnPrimaryCls}>
                <Plus className="h-3.5 w-3.5" /> Add Fee Category
              </button>
            }
          />
        ) : structureView === 'by-class' && activeClass ? (
          <div className="space-y-5">
            <div className="grid lg:grid-cols-12 gap-4 items-start">
              {/* Left: Class selector list */}
              <div className="lg:col-span-4 bg-white border border-slate-200/90 rounded-xl overflow-hidden">
                <div className="px-4 py-3 bg-slate-50 border-b border-slate-200">
                  <h3 className="text-xs font-bold text-slate-900 uppercase tracking-wide">Select Class</h3>
                  <p className="text-[11px] text-slate-500 mt-0.5">{sortedClasses.length} classes configured</p>
                </div>
                <div className="max-h-[520px] overflow-y-auto divide-y divide-slate-100">
                  {sortedClasses.map((cls) => {
                    const t = classTotals(cls.id);
                    const dirty = isRowDirty(cls.id);
                    const isActive = cls.id === activeClass.id;
                    return (
                      <button
                        key={cls.id}
                        type="button"
                        onClick={() => setSelectedClassId(cls.id)}
                        className={`w-full px-4 py-3 text-left flex items-center justify-between gap-2 transition-colors ${
                          isActive
                            ? 'bg-blue-50/80 border-l-4 border-l-[var(--school-primary)]'
                            : 'hover:bg-slate-50 border-l-4 border-l-transparent'
                        }`}
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <span className={`text-sm font-semibold truncate ${isActive ? 'text-blue-950' : 'text-slate-900'}`}>
                              {cls.name}
                            </span>
                            {dirty && <span className="h-2 w-2 rounded-full bg-amber-500 shrink-0" title="Unsaved changes" />}
                          </div>
                          <p className="text-[11px] text-slate-500 mt-0.5">
                            {t.configured} fee item{t.configured === 1 ? '' : 's'} set
                          </p>
                        </div>
                        <div className="text-right shrink-0">
                          <p className="font-mono text-xs font-bold tabular-nums text-slate-900">{formatNPR(t.monthly)}</p>
                          <p className="text-[10px] text-slate-500">per month</p>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Right: Clean vertical editor for active class */}
              {(() => {
                const t = classTotals(activeClass.id);
                const dirty = isRowDirty(activeClass.id);
                const activeStudents = data.students.filter((s) => s.classId === activeClass.id && s.status === 'Active').length;
                return (
                  <div className="lg:col-span-8 bg-white border border-slate-200/90 rounded-xl overflow-hidden">
                    <div className="px-4 sm:px-5 py-3.5 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
                          {activeClass.name} — Fee Structure
                          {dirty && <span className="text-[11px] font-semibold text-amber-700">• Unsaved</span>}
                        </h3>
                        <p className="text-xs text-slate-500 mt-0.5">
                          {activeStudents} active student{activeStudents === 1 ? '' : 's'} · Leave blank or 0 if a fee does not apply to this class.
                        </p>
                      </div>
                      <div className="flex flex-wrap gap-2">
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => setConfirmCopyOpen(true)}
                          className={btnSecondaryCls}
                        >
                          <Copy className="h-3.5 w-3.5" /> Copy to All
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void saveClassRow(activeClass.id, activeClass.name)}
                          className={btnPrimaryCls}
                        >
                          <Save className="h-3.5 w-3.5" />
                          {busy ? 'Saving...' : `Save ${activeClass.name}`}
                        </button>
                      </div>
                    </div>

                    <div className="px-4 sm:px-5 py-3 bg-blue-50/40 border-b border-slate-100 grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                      <div>
                        <p className="text-slate-500">Monthly Total</p>
                        <p className="font-mono font-bold text-blue-900 tabular-nums mt-0.5">{formatNPR(t.monthly)}</p>
                      </div>
                      <div>
                        <p className="text-slate-500">Admission (One-Time)</p>
                        <p className="font-mono font-semibold text-slate-800 tabular-nums mt-0.5">{formatNPR(t.oneTime)}</p>
                      </div>
                      <div>
                        <p className="text-slate-500">Annual Total</p>
                        <p className="font-mono font-semibold text-slate-800 tabular-nums mt-0.5">{formatNPR(t.annual)}</p>
                      </div>
                      <div>
                        <p className="text-slate-500">Per-Exam Total</p>
                        <p className="font-mono font-semibold text-slate-800 tabular-nums mt-0.5">{formatNPR(t.perExam)}</p>
                      </div>
                    </div>

                    <div className="divide-y divide-slate-100">
                      {data.feeCategories.map((cat) => {
                        const key = `${activeClass.id}::${cat.id}`;
                        const isDirty = key in dirtyEdits;
                        const val = getInputValue(activeClass.id, cat.id);
                        return (
                          <div
                            key={cat.id}
                            className={`px-4 sm:px-5 py-3 flex flex-wrap sm:flex-nowrap items-center justify-between gap-3 ${
                              isDirty ? 'bg-amber-50/50' : 'hover:bg-slate-50/60'
                            }`}
                          >
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center gap-2">
                                <span className="text-sm font-semibold text-slate-900 truncate">{cat.name}</span>
                                <span className="text-[11px] font-medium text-slate-500 shrink-0">
                                  ({cat.frequency})
                                </span>
                                {isDirty && (
                                  <span className="text-[10px] font-semibold text-amber-700 shrink-0">Edited</span>
                                )}
                              </div>
                            </div>
                            <div className="flex items-center gap-2 w-full sm:w-auto justify-end">
                              <div className="relative w-36 sm:w-40">
                                <span className="absolute left-3 top-1/2 -translate-y-1/2 text-[11px] font-semibold text-slate-400">
                                  NPR
                                </span>
                                <input
                                  type="text"
                                  inputMode="decimal"
                                  placeholder="0"
                                  value={val}
                                  onFocus={(e) => e.currentTarget.select()}
                                  onChange={(e) => handleCellChange(activeClass.id, cat.id, e.target.value)}
                                  className="w-full pl-11 pr-3 py-2 text-right font-mono text-sm tabular-nums border border-slate-200 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-[var(--school-primary)]/20 focus:border-[var(--school-primary)]"
                                />
                              </div>
                              <button
                                type="button"
                                title="Edit category"
                                onClick={() => openEditCategory(cat)}
                                className="p-2 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-lg"
                              >
                                <Pencil className="h-3.5 w-3.5" />
                              </button>
                              <button
                                type="button"
                                title="Delete category"
                                onClick={() => setConfirmDeleteCat({ id: cat.id, name: cat.name })}
                                className="p-2 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>

                    <div className="px-4 sm:px-5 py-3.5 bg-slate-50 border-t border-slate-200 flex flex-wrap items-center justify-between gap-2">
                      <button type="button" onClick={openAddCategory} className={btnSecondaryCls}>
                        <Plus className="h-3.5 w-3.5" /> Add Another Fee Category
                      </button>
                      <div className="flex items-center gap-2">
                        {hasAnyDirtyFee && (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void saveAllClassFees()}
                            className={btnSecondaryCls}
                          >
                            Save All Unsaved Classes
                          </button>
                        )}
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void saveClassRow(activeClass.id, activeClass.name)}
                          className={btnPrimaryCls}
                        >
                          <Save className="h-3.5 w-3.5" />
                          {busy ? 'Saving...' : `Save ${activeClass.name} Fees`}
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })()}
            </div>

            {/* Clean All Classes Summary Table */}
            <div className="bg-white border border-slate-200/90 rounded-xl overflow-hidden">
              <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
                <h3 className="text-sm font-bold text-slate-900">All Classes Fee Overview</h3>
                <span className="text-xs text-slate-500">Click any class to edit</span>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead className="bg-slate-50/70 border-b border-slate-200 text-xs text-slate-600">
                    <tr>
                      <th className="px-4 py-2.5 text-left font-semibold">Class</th>
                      <th className="px-3 py-2.5 text-right font-semibold">Monthly Total</th>
                      <th className="px-3 py-2.5 text-right font-semibold">Admission</th>
                      <th className="px-3 py-2.5 text-right font-semibold">Annual</th>
                      <th className="px-3 py-2.5 text-right font-semibold">Per-Exam</th>
                      <th className="px-3 py-2.5 text-center font-semibold">Items Set</th>
                      <th className="px-4 py-2.5 text-right font-semibold">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {sortedClasses.map((cls) => {
                      const t = classTotals(cls.id);
                      return (
                        <tr
                          key={cls.id}
                          className={`hover:bg-slate-50/80 cursor-pointer ${cls.id === activeClass.id ? 'bg-blue-50/30' : ''}`}
                          onClick={() => setSelectedClassId(cls.id)}
                        >
                          <td className="px-4 py-2.5 font-semibold text-slate-900">{cls.name}</td>
                          <td className="px-3 py-2.5 text-right font-mono text-xs font-bold tabular-nums text-blue-900">{formatNPR(t.monthly)}</td>
                          <td className="px-3 py-2.5 text-right font-mono text-xs tabular-nums text-slate-700">{formatNPR(t.oneTime)}</td>
                          <td className="px-3 py-2.5 text-right font-mono text-xs tabular-nums text-slate-700">{formatNPR(t.annual)}</td>
                          <td className="px-3 py-2.5 text-right font-mono text-xs tabular-nums text-slate-700">{formatNPR(t.perExam)}</td>
                          <td className="px-3 py-2.5 text-center text-xs text-slate-600 tabular-nums">{t.configured} / {data.feeCategories.length}</td>
                          <td className="px-4 py-2.5 text-right">
                            <span className="text-xs font-semibold text-[var(--school-primary)]">Edit</span>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        ) : (
          <div className="bg-white border border-slate-200/90 rounded-xl overflow-hidden">
            <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-bold text-slate-900">Class-wise Fee Matrix (NPR)</h3>
                <p className="text-xs text-slate-500">
                  Leave blank if a fee does not apply. Scroll horizontally to view all categories, then click Save All above.
                </p>
              </div>
              <button
                type="button"
                disabled={busy}
                onClick={() => void saveAllClassFees()}
                className={btnPrimaryCls}
              >
                <Save className="h-3.5 w-3.5" />
                {busy ? 'Saving...' : hasAnyDirtyFee ? 'Save All Changes' : 'Save All'}
              </button>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-slate-50/70 border-b border-slate-200 text-xs text-slate-600">
                  <tr>
                    <th className="px-4 py-3 text-left font-semibold sticky left-0 bg-slate-50 z-10 min-w-[125px] border-r border-slate-200">Class</th>
                    <th className="px-3 py-3 text-right font-semibold min-w-[110px] bg-blue-50/60 text-blue-900">
                      <div>Monthly</div>
                      <div className="text-[10px] font-normal text-blue-700">Total</div>
                    </th>
                    {data.feeCategories.map((cat) => (
                      <th key={cat.id} className="px-2.5 py-3 text-right font-semibold min-w-[118px]">
                        <div className="text-slate-800">{cat.name}</div>
                        <div className="text-[10px] font-normal text-slate-500">{cat.frequency}</div>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {sortedClasses.map((cls) => {
                    const t = classTotals(cls.id);
                    const dirty = isRowDirty(cls.id);
                    return (
                      <tr key={cls.id} className={dirty ? 'bg-amber-50/40' : 'hover:bg-slate-50/60'}>
                        <td className={`px-4 py-2 sticky left-0 z-10 border-r border-slate-100 ${dirty ? 'bg-amber-50' : 'bg-white'}`}>
                          <div className="font-semibold text-slate-900">{cls.name}</div>
                        </td>
                        <td className="px-3 py-2 text-right font-mono text-xs font-bold tabular-nums text-blue-900 bg-blue-50/30">
                          {formatNPR(t.monthly)}
                        </td>
                        {data.feeCategories.map((cat) => (
                          <td key={cat.id} className="px-2 py-2">
                            <input
                              type="text"
                              inputMode="decimal"
                              placeholder="0"
                              value={getInputValue(cls.id, cat.id)}
                              onFocus={(e) => e.currentTarget.select()}
                              onChange={(e) => handleCellChange(cls.id, cat.id, e.target.value)}
                              className="w-full min-w-[88px] px-2.5 py-1.5 text-right font-mono text-xs tabular-nums border border-slate-200 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-[var(--school-primary)]/20 focus:border-[var(--school-primary)]"
                            />
                          </td>
                        ))}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )
      )}

      {/* Modals */}
      <Modal open={billingOpen} title="Automatic Monthly Billing" onClose={() => setBillingOpen(false)} size="md">
        <form onSubmit={runAutoBilling} className="space-y-4">
          <p className="text-xs text-slate-600">Generates invoices for all active students based on class-wise monthly fee structures. Uses idempotency keys to guarantee zero duplicates.</p>
          <Field label="Billing Period Label" required><input required className={inputCls} value={billingPeriod} onChange={(e) => setBillingPeriod(e.target.value)} /></Field>
          <Field label="Target Class">
            <select className={inputCls} value={billingClassId} onChange={(e) => setBillingClassId(e.target.value)}>
              <option value="ALL">All Classes</option>
              {data.classes.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </Field>
          <div className="flex justify-end gap-2"><button type="button" onClick={() => setBillingOpen(false)} className={btnSecondaryCls}>Cancel</button><button type="submit" disabled={busy} className={btnPrimaryCls}>{busy ? 'Generating...' : 'Generate Invoices'}</button></div>
        </form>
      </Modal>

      <Modal open={customInvOpen} title="Create Custom Fee Invoice" onClose={() => setCustomInvOpen(false)} size="md">
        <form onSubmit={createCustomInvoice} className="space-y-4">
          <Field label="Student" required><select required className={inputCls} value={invForm.studentId} onChange={(e) => setInvForm({ ...invForm, studentId: e.target.value })}>{data.students.map((s) => <option key={s.id} value={s.id}>{s.fullName} ({s.studentCode})</option>)}</select></Field>
          <Field label="Billing Period" required><input required className={inputCls} value={invForm.billingPeriod} onChange={(e) => setInvForm({ ...invForm, billingPeriod: e.target.value })} /></Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Fee Particular" required><input required className={inputCls} value={invForm.itemName} onChange={(e) => setInvForm({ ...invForm, itemName: e.target.value })} /></Field>
            <Field label="Amount (NPR)" required><input type="number" min="1" required className={`${inputCls} tabular-nums`} value={invForm.amount} onChange={(e) => setInvForm({ ...invForm, amount: e.target.value })} /></Field>
            <Field label="Discount (NPR)"><input type="number" min="0" className={`${inputCls} tabular-nums`} value={invForm.discount} onChange={(e) => setInvForm({ ...invForm, discount: e.target.value })} /></Field>
            <Field label="Fine (NPR)"><input type="number" min="0" className={`${inputCls} tabular-nums`} value={invForm.fine} onChange={(e) => setInvForm({ ...invForm, fine: e.target.value })} /></Field>
          </div>
          <div className="flex justify-end gap-2"><button type="button" onClick={() => setCustomInvOpen(false)} className={btnSecondaryCls}>Cancel</button><button type="submit" disabled={busy} className={btnPrimaryCls}>Create & Post Invoice</button></div>
        </form>
      </Modal>

      <Modal open={payOpen} title="Receive Fee Payment" onClose={() => setPayOpen(false)} size="md">
        <form onSubmit={receivePayment} className="space-y-4">
          <Field label="Student" required>
            <select required className={inputCls} value={payForm.studentId} onChange={(e) => setPayForm({ ...payForm, studentId: e.target.value, invoiceId: '' })}>
              {data.students.map((s) => <option key={s.id} value={s.id}>{s.fullName} (Due: {formatNPR(s.balance)})</option>)}
            </select>
          </Field>
          {selectedPayStudent && (
            <div className={`px-3.5 py-2.5 rounded-xl border text-xs flex items-center justify-between ${selectedPayStudent.balance > 0 ? 'bg-rose-50 border-rose-200 text-rose-800' : 'bg-emerald-50 border-emerald-200 text-emerald-800'}`}>
              <span>
                Current Total Due ({selectedPayOpenInvoices.length} open invoice{selectedPayOpenInvoices.length === 1 ? '' : 's'})
              </span>
              <span className="font-mono font-bold tabular-nums">{formatNPR(selectedPayStudent.balance)}</span>
            </div>
          )}
          <div className="grid grid-cols-2 gap-3">
            <Field label="Amount Received (NPR)" required><input type="number" min="1" step="0.01" required className={`${inputCls} tabular-nums`} value={payForm.amount} onChange={(e) => setPayForm({ ...payForm, amount: e.target.value })} /></Field>
            <Field label="Discount / Scholarship"><input type="number" min="0" step="0.01" className={`${inputCls} tabular-nums`} value={payForm.discount} onChange={(e) => setPayForm({ ...payForm, discount: e.target.value })} /></Field>
            <Field label="Payment Method">
              <select className={inputCls} value={payForm.paymentMethod} onChange={(e) => setPayForm({ ...payForm, paymentMethod: e.target.value, accountId: e.target.value === 'Cash' ? 'acc-1001' : 'acc-1010' })}>
                <option>Cash</option><option>Bank Transfer</option><option>Online</option><option>Cheque</option>
              </select>
            </Field>
            <Field label="Deposit Account">
              <select className={inputCls} value={payForm.accountId} onChange={(e) => setPayForm({ ...payForm, accountId: e.target.value })}>
                {cashBankAccounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
              </select>
            </Field>
          </div>
          {activeExams.length > 0 && (
            <Field label="Allocate to Examination (Optional)">
              <select
                className={inputCls}
                value={payForm.examinationId}
                onChange={(e) => {
                  const found = activeExams.find((ex) => ex.id === e.target.value);
                  setPayForm({ ...payForm, examinationId: e.target.value, examName: found?.name || '' });
                }}
              >
                <option value="">General / Auto-allocate oldest due</option>
                {activeExams.map((ex) => <option key={ex.id} value={ex.id}>{ex.name}</option>)}
              </select>
            </Field>
          )}
          <Field label="Reference / Remarks"><input className={inputCls} value={payForm.remarks} onChange={(e) => setPayForm({ ...payForm, remarks: e.target.value })} placeholder="Cheque no. / eSewa / bank ref" /></Field>
          <label className="flex items-center gap-2 text-xs text-slate-700"><input type="checkbox" checked={payForm.isAdvance} onChange={(e) => setPayForm({ ...payForm, isAdvance: e.target.checked })} /> Record as Advance Fee Liability</label>
          <div className="flex justify-end gap-2"><button type="button" onClick={() => setPayOpen(false)} className={btnSecondaryCls}>Cancel</button><button type="submit" disabled={busy} className={btnPrimaryCls}>{busy ? 'Posting...' : 'Receive & Print Receipt'}</button></div>
        </form>
      </Modal>

      {/* Dual-Student A4 Landscape Invoice Modal */}
      <Modal open={dualOpen} title="Dual-Student Invoice (A4 Landscape)" onClose={() => setDualOpen(false)} size="lg">
        <div className="space-y-4">
          <p className="text-xs text-slate-600">
            Select two different students to print two independent invoices side-by-side on a single A4 Landscape sheet with a center cutting line and verification QR codes.
          </p>
          <div className="grid sm:grid-cols-2 gap-4">
            <div className="p-3.5 rounded-xl border border-blue-200 bg-blue-50/40 space-y-2.5">
              <p className="text-xs font-bold text-blue-950">Left Bill — Student 1</p>
              <Field label="Student">
                <select className={inputCls} value={dualForm.studentId1} onChange={(e) => setDualForm({ ...dualForm, studentId1: e.target.value, invoiceId1: '' })}>
                  {data.students.map((s) => <option key={s.id} value={s.id}>{s.fullName} ({s.studentCode})</option>)}
                </select>
              </Field>
              <Field label="Invoice (Optional)">
                <select className={inputCls} value={dualForm.invoiceId1} onChange={(e) => setDualForm({ ...dualForm, invoiceId1: e.target.value })}>
                  <option value="">Latest / Account Summary</option>
                  {data.feeInvoices.filter((i) => i.studentId === dualForm.studentId1).map((i) => (
                    <option key={i.id} value={i.id}>{i.invoiceNumber} — {i.billingPeriod}</option>
                  ))}
                </select>
              </Field>
            </div>
            <div className="p-3.5 rounded-xl border border-blue-200 bg-blue-50/40 space-y-2.5">
              <p className="text-xs font-bold text-blue-950">Right Bill — Student 2</p>
              <Field label="Student">
                <select className={inputCls} value={dualForm.studentId2} onChange={(e) => setDualForm({ ...dualForm, studentId2: e.target.value, invoiceId2: '' })}>
                  {data.students.map((s) => <option key={s.id} value={s.id}>{s.fullName} ({s.studentCode})</option>)}
                </select>
              </Field>
              <Field label="Invoice (Optional)">
                <select className={inputCls} value={dualForm.invoiceId2} onChange={(e) => setDualForm({ ...dualForm, invoiceId2: e.target.value })}>
                  <option value="">Latest / Account Summary</option>
                  {data.feeInvoices.filter((i) => i.studentId === dualForm.studentId2).map((i) => (
                    <option key={i.id} value={i.id}>{i.invoiceNumber} — {i.billingPeriod}</option>
                  ))}
                </select>
              </Field>
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setDualOpen(false)} className={btnSecondaryCls}>Cancel</button>
            <button
              type="button"
              onClick={() => {
                setDualOpen(false);
                onPrint({
                  type: 'dual_invoice_landscape',
                  studentId: dualForm.studentId1,
                  id: dualForm.invoiceId1 || undefined,
                  studentId2: dualForm.studentId2,
                  invoiceId2: dualForm.invoiceId2 || undefined,
                  orientation: 'landscape',
                });
              }}
              className={btnPrimaryCls}
            >
              <Printer className="h-3.5 w-3.5" /> Open Dual A4 Landscape Preview
            </button>
          </div>
        </div>
      </Modal>

      {/* Reverse Payment Modal */}
      <Modal open={Boolean(reverseTarget)} title={`Reverse Payment ${reverseTarget?.receiptNumber || ''}`} onClose={() => setReverseTarget(null)} size="md">
        <form onSubmit={confirmReversePayment} className="space-y-4">
          <p className="text-xs text-slate-600">
            Reversing creates an immutable reversal entry in the student ledger, receipt history, and general ledger without deleting historical records.
          </p>
          <Field label="Reason for Reversal" required>
            <input required className={inputCls} placeholder="e.g. Duplicate entry / bounced cheque" value={reverseReason} onChange={(e) => setReverseReason(e.target.value)} />
          </Field>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setReverseTarget(null)} className={btnSecondaryCls}>Cancel</button>
            <button type="submit" disabled={busy} className="px-3.5 py-2 text-xs font-semibold rounded-lg bg-amber-600 text-white hover:bg-amber-700">
              {busy ? 'Reversing...' : 'Confirm Reversal'}
            </button>
          </div>
        </form>
      </Modal>

      <Modal
        open={catOpen}
        title={editingCatId ? 'Edit Fee Category' : 'Add Fee Category'}
        onClose={() => { setCatOpen(false); setEditingCatId(null); }}
        size="md"
      >
        <form onSubmit={saveFeeCategory} className="space-y-4">
          <Field label="Category Name" required>
            <input required className={inputCls} placeholder="e.g. Tuition Fee, Computer Fee, Bus Fee" value={catForm.name} onChange={(e) => setCatForm({ ...catForm, name: e.target.value })} />
          </Field>
          <Field label="Billing Frequency" required>
            <select className={inputCls} value={catForm.frequency} onChange={(e) => setCatForm({ ...catForm, frequency: e.target.value as 'Monthly' | 'One-Time' | 'Annual' | 'Per-Exam' })}>
              <option value="Monthly">Monthly</option>
              <option value="One-Time">One-Time (Admission)</option>
              <option value="Annual">Annual</option>
              <option value="Per-Exam">Per-Exam</option>
            </select>
          </Field>
          <label className="flex items-center gap-2 text-xs text-slate-700">
            <input type="checkbox" checked={catForm.isMandatory} onChange={(e) => setCatForm({ ...catForm, isMandatory: e.target.checked })} />
            Mandatory for all students in the class
          </label>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => { setCatOpen(false); setEditingCatId(null); }} className={btnSecondaryCls}>Cancel</button>
            <button type="submit" disabled={busy} className={btnPrimaryCls}>
              {busy ? 'Saving...' : editingCatId ? 'Save Changes' : 'Add Category'}
            </button>
          </div>
        </form>
      </Modal>

      <Modal
        open={Boolean(confirmDeleteCat)}
        title="Delete Fee Category"
        onClose={() => setConfirmDeleteCat(null)}
        size="md"
      >
        {confirmDeleteCat && (
          <div className="space-y-4">
            <p className="text-xs text-slate-600">
              Remove <strong>{confirmDeleteCat.name}</strong> and its configured amounts from all classes? Existing issued invoices will remain unchanged.
            </p>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setConfirmDeleteCat(null)} className={btnSecondaryCls}>Cancel</button>
              <button
                type="button"
                disabled={busy}
                onClick={() => void deleteFeeCategory(confirmDeleteCat.id, confirmDeleteCat.name)}
                className="px-3.5 py-2 text-xs font-semibold rounded-lg bg-rose-600 text-white hover:bg-rose-700 disabled:opacity-60"
              >
                {busy ? 'Removing...' : 'Delete'}
              </button>
            </div>
          </div>
        )}
      </Modal>

      <Modal
        open={confirmCopyOpen}
        title={activeClass ? `Copy ${activeClass.name} Fees to All Classes` : 'Copy Fees'}
        onClose={() => setConfirmCopyOpen(false)}
        size="md"
      >
        {activeClass && (
          <div className="space-y-4">
            <p className="text-xs text-slate-600">
              This will apply <strong>{activeClass.name}</strong>&apos;s current fee amounts to all <strong>{sortedClasses.length}</strong> classes (overwriting existing class amounts). You can fine-tune any class afterwards.
            </p>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setConfirmCopyOpen(false)} className={btnSecondaryCls}>Cancel</button>
              <button
                type="button"
                disabled={busy}
                onClick={() => void copyActiveClassToAll()}
                className={btnPrimaryCls}
              >
                {busy ? 'Copying...' : 'Apply to All Classes'}
              </button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
