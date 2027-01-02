import React, { useMemo, useState } from 'react';
import { Check, Plus, Printer, Receipt, X } from 'lucide-react';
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
  StatCard,
  StatusText,
} from '../ui/Primitives.tsx';
import { apiRequest } from '../../lib/api.ts';
import { DEFAULT_EXPENSE_CATEGORIES, formatNPR, todayKathmanduAd } from '../../lib/bsDate.ts';
import { NepaliDatePicker } from '../NepaliDatePicker.tsx';
import type { BootstrapData, PrintDocumentRequest } from '../../types.ts';

export function ExpensesModule({
  data,
  onRefresh,
  onPrint,
}: {
  data: BootstrapData;
  onRefresh: () => Promise<void>;
  onPrint: (req: PrintDocumentRequest) => void;
}) {
  const [addOpen, setAddOpen] = useState(false);
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [catFilter, setCatFilter] = useState('ALL');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const [form, setForm] = useState({
    title: '',
    category: 'Electricity',
    amount: '',
    expenseDateAd: todayKathmanduAd(),
    vendor: '',
    paymentMethod: 'Cash',
    paymentAccountId: 'acc-1001',
    billNumber: '',
    receiptUrl: '',
    description: '',
    submitStatus: 'Approved',
  });

  const cashBankAccounts = data.accounts.filter((a) => a.isCashOrBank);

  const filtered = useMemo(() => {
    return data.expenses.filter((e) => {
      if (statusFilter !== 'ALL' && e.approvalStatus !== statusFilter) return false;
      if (catFilter !== 'ALL' && e.category !== catFilter) return false;
      return true;
    });
  }, [data.expenses, statusFilter, catFilter]);

  const approvedSum = data.expenses.filter((e) => e.approvalStatus === 'Approved').reduce((s, e) => s + e.amount, 0);
  const pendingSum = data.expenses.filter((e) => e.approvalStatus === 'Pending').reduce((s, e) => s + e.amount, 0);
  const cashSum = data.expenses.filter((e) => e.approvalStatus === 'Approved' && e.paymentMethod === 'Cash').reduce((s, e) => s + e.amount, 0);
  const bankSum = approvedSum - cashSum;

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      await apiRequest('/api/expenses', {
        method: 'POST',
        body: JSON.stringify({ ...form, amount: Number(form.amount) }),
      });
      setAddOpen(false);
      setForm({ ...form, title: '', amount: '', vendor: '', billNumber: '', receiptUrl: '', description: '' });
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to record expense.');
    } finally {
      setBusy(false);
    }
  }

  async function decide(id: string, decision: 'Approved' | 'Rejected') {
    await apiRequest(`/api/expenses/${id}/decision`, { method: 'PUT', body: JSON.stringify({ decision }) });
    await onRefresh();
  }

  return (
    <div className="space-y-5">
      <PageHeader
        title="Expense Management"
        subtitle="Record school expenses with approval workflow, receipt uploads, and automatic ledger posting."
        actions={
          <>
            <ExportButtons
              filename="schoolos-expenses"
              rows={filtered.map((e) => ({
                ExpenseNo: e.expenseNumber, Title: e.title, Category: e.category, Vendor: e.vendor,
                DateBS: e.expenseDateBs, Method: e.paymentMethod, Amount_NPR: e.amount, Status: e.approvalStatus,
              }))}
            />
            <button type="button" onClick={() => setAddOpen(true)} className={btnPrimaryCls}>
              <Plus className="h-3.5 w-3.5" />
              Record Expense
            </button>
          </>
        }
      />

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        <StatCard label="Approved Expenses" value={formatNPR(approvedSum)} tone="danger" />
        <StatCard label="Pending Approvals" value={formatNPR(pendingSum)} tone={pendingSum > 0 ? 'warning' : 'default'} />
        <StatCard label="Paid via Cash" value={formatNPR(cashSum)} />
        <StatCard label="Paid via Bank" value={formatNPR(bankSum)} />
      </div>

      {error && <div className="bg-rose-50 border border-rose-200 text-rose-800 text-xs px-4 py-2.5 rounded-xl">{error}</div>}

      <div className="bg-white border border-slate-200/90 rounded-xl p-3.5 flex flex-wrap gap-3">
        <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className={`${inputCls} w-40`}>
          <option value="ALL">All Statuses</option>
          <option>Draft</option><option>Pending</option><option>Approved</option><option>Rejected</option>
        </select>
        <select value={catFilter} onChange={(e) => setCatFilter(e.target.value)} className={`${inputCls} w-52`}>
          <option value="ALL">All Categories</option>
          {DEFAULT_EXPENSE_CATEGORIES.map((c) => <option key={c}>{c}</option>)}
        </select>
      </div>

      {filtered.length === 0 ? (
        <EmptyState icon={<Receipt className="h-6 w-6" />} title="No expenses recorded" description="Draft and rejected expenses never affect posted financial statements." action={<button type="button" onClick={() => setAddOpen(true)} className={btnPrimaryCls}>Record First Expense</button>} />
      ) : (
        <div className="bg-white border border-slate-200/90 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 border-b border-slate-200 text-xs text-slate-500">
                <tr>
                  <th className="px-4 py-3 text-left">Voucher #</th>
                  <th className="px-3 py-3 text-left">Title / Vendor</th>
                  <th className="px-3 py-3 text-left">Category</th>
                  <th className="px-3 py-3 text-left">Date (BS)</th>
                  <th className="px-3 py-3 text-right">Amount</th>
                  <th className="px-3 py-3 text-left">Status</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.map((ex) => (
                  <tr key={ex.id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-2.5 font-mono text-xs">{ex.expenseNumber}</td>
                    <td className="px-3 py-2.5"><p className="font-semibold text-slate-900">{ex.title}</p><p className="text-xs text-slate-500">{ex.vendor || '-'}</p></td>
                    <td className="px-3 py-2.5 text-xs text-slate-600">{ex.category}</td>
                    <td className="px-3 py-2.5 font-mono text-xs text-slate-600">{ex.expenseDateBs} BS</td>
                    <td className="px-3 py-2.5 text-right font-mono text-xs font-semibold tabular-nums">{formatNPR(ex.amount)}</td>
                    <td className="px-3 py-2.5"><StatusText status={ex.approvalStatus} /></td>
                    <td className="px-4 py-2.5 text-right whitespace-nowrap space-x-1">
                      {ex.approvalStatus === 'Pending' && (
                        <>
                          <button type="button" onClick={() => decide(ex.id, 'Approved')} className="p-1.5 bg-emerald-50 text-emerald-700 rounded-lg hover:bg-emerald-100 inline-flex" title="Approve & Post"><Check className="h-3.5 w-3.5" /></button>
                          <button type="button" onClick={() => decide(ex.id, 'Rejected')} className="p-1.5 bg-rose-50 text-rose-700 rounded-lg hover:bg-rose-100 inline-flex" title="Reject"><X className="h-3.5 w-3.5" /></button>
                        </>
                      )}
                      <button type="button" onClick={() => onPrint({ type: 'expense_voucher', id: ex.id })} className="p-1.5 text-slate-500 hover:text-[var(--school-primary)] hover:bg-blue-50 rounded-lg inline-flex" title="Print A4 Voucher">
                        <Printer className="h-4 w-4" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <Modal open={addOpen} title="Record Expense" onClose={() => setAddOpen(false)}>
        <form onSubmit={handleSave} className="space-y-4">
          <div className="grid sm:grid-cols-2 gap-3">
            <div className="sm:col-span-2"><Field label="Expense Title" required><input required className={inputCls} value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} placeholder="e.g. Jestha Electricity Bill" /></Field></div>
            <Field label="Category"><select className={inputCls} value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })}>{DEFAULT_EXPENSE_CATEGORIES.map((c) => <option key={c}>{c}</option>)}</select></Field>
            <Field label="Amount (NPR)" required><input type="number" min="1" step="0.01" required className={`${inputCls} tabular-nums`} value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value })} /></Field>
            <Field label="Vendor / Paid To"><input className={inputCls} value={form.vendor} onChange={(e) => setForm({ ...form, vendor: e.target.value })} placeholder="NEA / Supplier Name" /></Field>
            <Field label="Bill Number"><input className={inputCls} value={form.billNumber} onChange={(e) => setForm({ ...form, billNumber: e.target.value })} /></Field>
            <Field label="Expense Date (BS)"><NepaliDatePicker valueAd={form.expenseDateAd} onChangeAd={(ad) => setForm({ ...form, expenseDateAd: ad })} /></Field>
            <Field label="Payment Account">
              <select className={inputCls} value={form.paymentAccountId} onChange={(e) => setForm({ ...form, paymentAccountId: e.target.value, paymentMethod: e.target.value === 'acc-1001' ? 'Cash' : 'Bank Transfer' })}>
                {cashBankAccounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
              </select>
            </Field>
            <Field label="Workflow Action">
              <select className={inputCls} value={form.submitStatus} onChange={(e) => setForm({ ...form, submitStatus: e.target.value })}>
                <option value="Approved">Approve &amp; Post Immediately</option>
                <option value="Pending">Submit for Approval</option>
                <option value="Draft">Save as Draft</option>
              </select>
            </Field>
          </div>
          <FileUploadField label="Receipt / Bill Scan (Image or PDF)" value={form.receiptUrl} category="receipt" accept="image/png,image/jpeg,image/webp,application/pdf" onChange={(url) => setForm({ ...form, receiptUrl: url })} />
          <Field label="Description"><textarea rows={2} className={inputCls} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} /></Field>
          <div className="flex justify-end gap-2"><button type="button" onClick={() => setAddOpen(false)} className={btnSecondaryCls}>Cancel</button><button type="submit" disabled={busy} className={btnPrimaryCls}>{busy ? 'Saving...' : 'Save Expense'}</button></div>
        </form>
      </Modal>
    </div>
  );
}
