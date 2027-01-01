import React, { useState } from 'react';
import { BadgeDollarSign, Landmark, Plus, Printer, RotateCcw } from 'lucide-react';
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

export function AccountingModule({
  data,
  onRefresh,
  onPrint,
}: {
  data: BootstrapData;
  onRefresh: () => Promise<void>;
  onPrint: (req: PrintDocumentRequest) => void;
}) {
  const [tab, setTab] = useState<'ledger' | 'coa' | 'statements' | 'suppliers' | 'assets'>('ledger');
  const [jeOpen, setJeOpen] = useState(false);
  const [supOpen, setSupOpen] = useState(false);
  const [assetOpen, setAssetOpen] = useState(false);
  const [error, setError] = useState('');

  const [jeForm, setJeForm] = useState({
    voucherType: 'Journal',
    description: '',
    debitAccountId: 'acc-1001',
    creditAccountId: 'acc-3001',
    amount: '',
  });
  const [supForm, setSupForm] = useState({ name: '', contact: '', panNumber: '', address: '', category: 'Stationery' });
  const [assetForm, setAssetForm] = useState({ name: '', category: 'Furniture', cost: '', depreciationRate: '10', location: 'Main Campus' });

  const totalIncome = data.accounts.filter((a) => a.accountType === 'Income').reduce((s, a) => s + a.balance, 0);
  const totalExpense = data.accounts.filter((a) => a.accountType === 'Expense').reduce((s, a) => s + a.balance, 0);
  const totalDebit = data.accounts.reduce((s, a) => s + a.debit, 0);
  const totalCredit = data.accounts.reduce((s, a) => s + a.credit, 0);

  async function postJournal(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    try {
      await apiRequest('/api/journal-entries', {
        method: 'POST',
        body: JSON.stringify({
          voucherType: jeForm.voucherType,
          description: jeForm.description,
          lines: [
            { accountId: jeForm.debitAccountId, debit: Number(jeForm.amount), credit: 0, memo: jeForm.description },
            { accountId: jeForm.creditAccountId, debit: 0, credit: Number(jeForm.amount), memo: jeForm.description },
          ],
        }),
      });
      setJeOpen(false);
      setJeForm({ ...jeForm, description: '', amount: '' });
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to post entry.');
    }
  }

  async function reverseEntry(id: string) {
    await apiRequest(`/api/journal-entries/${id}/reverse`, { method: 'POST' });
    await onRefresh();
  }

  return (
    <div className="space-y-5">
      <PageHeader
        title="Double-Entry Accounting"
        subtitle="Balanced journal vouchers, immutable posted entries, reversals, Chart of Accounts, and A4 statements."
        actions={
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={() => onPrint({ type: 'trial_balance' })} className={btnSecondaryCls}><Printer className="h-3.5 w-3.5" />Trial Balance</button>
            <button type="button" onClick={() => onPrint({ type: 'income_statement' })} className={btnSecondaryCls}><Printer className="h-3.5 w-3.5" />Income Statement</button>
            <button type="button" onClick={() => onPrint({ type: 'balance_sheet' })} className={btnSecondaryCls}><Printer className="h-3.5 w-3.5" />Balance Sheet</button>
            <button type="button" onClick={() => setJeOpen(true)} className={btnPrimaryCls}><Plus className="h-3.5 w-3.5" />Journal Voucher</button>
          </div>
        }
      />

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        <StatCard label="Total Income" value={formatNPR(totalIncome)} tone="positive" />
        <StatCard label="Total Expenses" value={formatNPR(totalExpense)} tone="danger" />
        <StatCard label="Net Surplus / (Deficit)" value={formatNPR(totalIncome - totalExpense)} tone={totalIncome >= totalExpense ? 'brand' : 'danger'} />
        <StatCard label="Trial Balance Check" value={Math.abs(totalDebit - totalCredit) < 0.01 ? 'Balanced' : 'Unbalanced'} subtext={`Dr ${formatNPR(totalDebit)}`} tone="positive" />
      </div>

      {error && <div className="bg-rose-50 border border-rose-200 text-rose-800 text-xs px-4 py-2.5 rounded-xl">{error}</div>}

      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex gap-1 p-1 bg-slate-200/60 rounded-xl">
          {(['ledger', 'coa', 'statements', 'suppliers', 'assets'] as const).map((t) => (
            <button key={t} type="button" onClick={() => setTab(t)} className={`px-3 py-1.5 text-xs font-semibold rounded-lg capitalize ${tab === t ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'}`}>
              {t === 'coa' ? 'Chart of Accounts' : t === 'ledger' ? 'Journal Entries' : t}
            </button>
          ))}
        </div>
        {tab === 'suppliers' && <button type="button" onClick={() => setSupOpen(true)} className={btnPrimaryCls}><Plus className="h-3.5 w-3.5" />Add Supplier</button>}
        {tab === 'assets' && <button type="button" onClick={() => setAssetOpen(true)} className={btnPrimaryCls}><Plus className="h-3.5 w-3.5" />Register Asset</button>}
      </div>

      {tab === 'ledger' && (
        data.journalEntries.length === 0 ? (
          <EmptyState icon={<Landmark className="h-6 w-6" />} title="No journal entries yet" description="Invoices, payments, approved expenses, payroll, and manual vouchers automatically post balanced debit/credit entries here." />
        ) : (
          <div className="bg-white border border-slate-200/90 rounded-xl divide-y divide-slate-100">
            {data.journalEntries.map((je) => (
              <div key={je.id} className="p-4 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <span className="font-mono text-xs font-semibold text-slate-900">{je.voucherNumber}</span>
                    <span className="mx-2 text-slate-300">·</span>
                    <span className="text-xs font-semibold text-slate-700">{je.voucherType}</span>
                    <span className="mx-2 text-slate-300">·</span>
                    <span className="text-xs text-slate-500">{je.entryDateBs} BS</span>
                    <p className="text-sm text-slate-800 mt-0.5">{je.description}</p>
                  </div>
                  <div className="flex items-center gap-2">
                    <StatusText status={je.status} />
                    <button type="button" onClick={() => onPrint({ type: 'journal_voucher', id: je.id })} className="p-1.5 text-slate-500 hover:bg-slate-100 rounded-lg" title="Print Voucher"><Printer className="h-3.5 w-3.5" /></button>
                    {je.status === 'Posted' && (
                      <button type="button" onClick={() => reverseEntry(je.id)} className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold text-amber-700 bg-amber-50 rounded-lg hover:bg-amber-100">
                        <RotateCcw className="h-3 w-3" /> Reverse
                      </button>
                    )}
                  </div>
                </div>
                <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-2 pt-1">
                  {je.lines.map((l, i) => (
                    <div key={i} className="text-xs bg-slate-50 rounded-lg px-3 py-1.5 flex justify-between gap-2">
                      <span className="truncate text-slate-700">{data.accounts.find((a) => a.id === l.accountId)?.name || l.accountId}</span>
                      <span className="font-mono tabular-nums whitespace-nowrap font-semibold">
                        {l.debit > 0 ? `Dr ${formatNPR(l.debit)}` : `Cr ${formatNPR(l.credit)}`}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        )
      )}

      {tab === 'coa' && (
        <div className="bg-white border border-slate-200/90 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 border-b border-slate-200 text-xs text-slate-500">
                <tr><th className="px-4 py-3 text-left">Code</th><th className="px-3 py-3 text-left">Account Name</th><th className="px-3 py-3 text-left">Type</th><th className="px-3 py-3 text-right">Debit</th><th className="px-3 py-3 text-right">Credit</th><th className="px-4 py-3 text-right">Balance</th></tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {data.accounts.map((a) => (
                  <tr key={a.id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-2.5 font-mono text-xs text-slate-500">{a.code}</td>
                    <td className="px-3 py-2.5 font-medium text-slate-900">{a.name}</td>
                    <td className="px-3 py-2.5 text-xs text-slate-600">{a.accountType}</td>
                    <td className="px-3 py-2.5 text-right font-mono text-xs tabular-nums">{formatNPR(a.debit)}</td>
                    <td className="px-3 py-2.5 text-right font-mono text-xs tabular-nums">{formatNPR(a.credit)}</td>
                    <td className="px-4 py-2.5 text-right font-mono text-xs font-semibold tabular-nums">{formatNPR(a.balance)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === 'statements' && (
        <div className="grid sm:grid-cols-3 gap-4">
          {[
            { title: 'Trial Balance', desc: 'Debit and credit verification across all ledger accounts.', type: 'trial_balance' as const },
            { title: 'Income Statement', desc: 'Revenue, expenses, and net surplus/deficit summary.', type: 'income_statement' as const },
            { title: 'Balance Sheet', desc: 'Assets, liabilities, and school equity fund position.', type: 'balance_sheet' as const },
          ].map((s) => (
            <div key={s.type} className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between gap-4">
              <div>
                <h3 className="text-base font-bold font-display text-slate-900">{s.title}</h3>
                <p className="text-xs text-slate-500 mt-1">{s.desc}</p>
              </div>
              <button type="button" onClick={() => onPrint({ type: s.type })} className={btnPrimaryCls}><Printer className="h-3.5 w-3.5" />Open A4 Report</button>
            </div>
          ))}
        </div>
      )}

      {tab === 'suppliers' && (
        data.suppliers.length === 0 ? (
          <EmptyState icon={<Landmark className="h-6 w-6" />} title="No suppliers added" description="Register vendors for stationery, fuel, maintenance, and purchases." />
        ) : (
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 text-xs text-slate-500"><tr><th className="p-3 text-left">Code</th><th className="p-3 text-left">Supplier</th><th className="p-3 text-left">PAN</th><th className="p-3 text-left">Contact</th></tr></thead>
              <tbody className="divide-y divide-slate-100">{data.suppliers.map((s) => <tr key={s.id}><td className="p-3 font-mono text-xs">{s.supplierCode}</td><td className="p-3 font-semibold">{s.name}</td><td className="p-3 font-mono text-xs">{s.panNumber || '-'}</td><td className="p-3 text-xs">{s.contact}</td></tr>)}</tbody>
            </table>
          </div>
        )
      )}

      {tab === 'assets' && (
        data.assets.length === 0 ? (
          <EmptyState icon={<Landmark className="h-6 w-6" />} title="Asset register is empty" description="Track land, buildings, furniture, computers, laboratory gear, and vehicles." />
        ) : (
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 text-xs text-slate-500"><tr><th className="p-3 text-left">Code</th><th className="p-3 text-left">Asset</th><th className="p-3 text-left">Category</th><th className="p-3 text-right">Cost</th><th className="p-3 text-right">Dep %</th></tr></thead>
              <tbody className="divide-y divide-slate-100">{data.assets.map((a) => <tr key={a.id}><td className="p-3 font-mono text-xs">{a.assetCode}</td><td className="p-3 font-semibold">{a.name}</td><td className="p-3 text-xs">{a.category}</td><td className="p-3 text-right font-mono text-xs">{formatNPR(a.cost)}</td><td className="p-3 text-right font-mono text-xs">{a.depreciationRate}%</td></tr>)}</tbody>
            </table>
          </div>
        )
      )}

      <Modal open={jeOpen} title="Post Balanced Journal Voucher" onClose={() => setJeOpen(false)} size="md">
        <form onSubmit={postJournal} className="space-y-4">
          <Field label="Voucher Type"><select className={inputCls} value={jeForm.voucherType} onChange={(e) => setJeForm({ ...jeForm, voucherType: e.target.value })}><option>Journal</option><option>Receipt</option><option>Payment</option><option>Contra</option></select></Field>
          <Field label="Debit Account (Dr)"><select className={inputCls} value={jeForm.debitAccountId} onChange={(e) => setJeForm({ ...jeForm, debitAccountId: e.target.value })}>{data.accounts.map((a) => <option key={a.id} value={a.id}>{a.code} — {a.name}</option>)}</select></Field>
          <Field label="Credit Account (Cr)"><select className={inputCls} value={jeForm.creditAccountId} onChange={(e) => setJeForm({ ...jeForm, creditAccountId: e.target.value })}>{data.accounts.map((a) => <option key={a.id} value={a.id}>{a.code} — {a.name}</option>)}</select></Field>
          <Field label="Amount (NPR)" required><input type="number" min="1" step="0.01" required className={`${inputCls} tabular-nums`} value={jeForm.amount} onChange={(e) => setJeForm({ ...jeForm, amount: e.target.value })} /></Field>
          <Field label="Narration / Description" required><input required className={inputCls} value={jeForm.description} onChange={(e) => setJeForm({ ...jeForm, description: e.target.value })} placeholder="e.g. Opening cash deposit from School Fund" /></Field>
          <div className="flex justify-end gap-2"><button type="button" onClick={() => setJeOpen(false)} className={btnSecondaryCls}>Cancel</button><button type="submit" className={btnPrimaryCls}>Post Entry</button></div>
        </form>
      </Modal>

      <Modal open={supOpen} title="Add Supplier" onClose={() => setSupOpen(false)} size="md">
        <form onSubmit={async (e) => { e.preventDefault(); await apiRequest('/api/suppliers', { method: 'POST', body: JSON.stringify(supForm) }); setSupOpen(false); await onRefresh(); }} className="space-y-3">
          <Field label="Supplier Name" required><input required className={inputCls} value={supForm.name} onChange={(e) => setSupForm({ ...supForm, name: e.target.value })} /></Field>
          <Field label="Contact"><input className={inputCls} value={supForm.contact} onChange={(e) => setSupForm({ ...supForm, contact: e.target.value })} /></Field>
          <Field label="PAN Number"><input className={inputCls} value={supForm.panNumber} onChange={(e) => setSupForm({ ...supForm, panNumber: e.target.value })} /></Field>
          <div className="flex justify-end gap-2 pt-2"><button type="button" onClick={() => setSupOpen(false)} className={btnSecondaryCls}>Cancel</button><button type="submit" className={btnPrimaryCls}>Save Supplier</button></div>
        </form>
      </Modal>

      <Modal open={assetOpen} title="Register Fixed Asset" onClose={() => setAssetOpen(false)} size="md">
        <form onSubmit={async (e) => { e.preventDefault(); await apiRequest('/api/assets', { method: 'POST', body: JSON.stringify({ ...assetForm, cost: Number(assetForm.cost), depreciationRate: Number(assetForm.depreciationRate) }) }); setAssetOpen(false); await onRefresh(); }} className="space-y-3">
          <Field label="Asset Name" required><input required className={inputCls} value={assetForm.name} onChange={(e) => setAssetForm({ ...assetForm, name: e.target.value })} /></Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Category"><input className={inputCls} value={assetForm.category} onChange={(e) => setAssetForm({ ...assetForm, category: e.target.value })} /></Field>
            <Field label="Cost (NPR)" required><input type="number" min="1" required className={inputCls} value={assetForm.cost} onChange={(e) => setAssetForm({ ...assetForm, cost: e.target.value })} /></Field>
          </div>
          <div className="flex justify-end gap-2 pt-2"><button type="button" onClick={() => setAssetOpen(false)} className={btnSecondaryCls}>Cancel</button><button type="submit" className={btnPrimaryCls}>Save Asset</button></div>
        </form>
      </Modal>
    </div>
  );
}

export function PayrollModule({
  data,
  onRefresh,
  onPrint,
}: {
  data: BootstrapData;
  onRefresh: () => Promise<void>;
  onPrint: (req: PrintDocumentRequest) => void;
}) {
  const [monthLabel, setMonthLabel] = useState(`${BS_MONTHS_EN[new Date().getMonth() % 12]} ${currentBsYear()} BS`);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function generate() {
    setBusy(true);
    setError('');
    try {
      await apiRequest('/api/payroll/generate', { method: 'POST', body: JSON.stringify({ monthLabel }) });
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Payroll generation failed.');
    } finally {
      setBusy(false);
    }
  }

  async function payRun(id: string) {
    await apiRequest(`/api/payroll/${id}/pay`, { method: 'POST', body: JSON.stringify({ paymentAccountId: 'acc-1010' }) });
    await onRefresh();
  }

  return (
    <div className="space-y-5">
      <PageHeader
        title="Payroll & Salary Management"
        subtitle="Generate monthly payroll runs, disburse salaries to double-entry accounting, and print A4 payslips."
        actions={
          <div className="flex items-center gap-2">
            <input value={monthLabel} onChange={(e) => setMonthLabel(e.target.value)} className={`${inputCls} w-44`} />
            <button type="button" onClick={generate} disabled={busy} className={btnPrimaryCls}>
              <Plus className="h-3.5 w-3.5" /> Generate Payroll
            </button>
          </div>
        }
      />
      {error && <div className="bg-rose-50 border border-rose-200 text-rose-800 text-xs px-4 py-2.5 rounded-xl">{error}</div>}
      {data.payrollRuns.length === 0 ? (
        <EmptyState icon={<BadgeDollarSign className="h-6 w-6" />} title="No payroll runs generated" description="Add teachers/staff with salary amounts first, then generate a monthly payroll run." />
      ) : (
        <div className="space-y-4">
          {data.payrollRuns.map((run) => (
            <div key={run.id} className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="font-bold text-slate-900 font-display">{run.monthLabel} · <span className="font-mono text-xs text-slate-500">{run.payrollNumber}</span></h3>
                  <p className="text-xs text-slate-500">{run.items.length} employees · Total Net: <strong className="font-mono">{formatNPR(run.totalNet)}</strong></p>
                </div>
                <div className="flex items-center gap-2">
                  <StatusText status={run.status} />
                  {run.status !== 'Paid' && (
                    <button type="button" onClick={() => payRun(run.id)} className={btnPrimaryCls}>Disburse &amp; Post</button>
                  )}
                  <button type="button" onClick={() => onPrint({ type: 'payslip', id: run.id })} className={btnSecondaryCls}><Printer className="h-3.5 w-3.5" /> A4 Statement</button>
                  <ExportButtons filename={`payroll-${run.payrollNumber}`} rows={run.items.map((i) => ({ ...i }))} />
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
