import React, { useMemo, useState } from 'react';
import { ArrowLeftRight, BadgeDollarSign, Landmark, Plus, Printer, RotateCcw } from 'lucide-react';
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
import { adToBs, BS_MONTHS_EN, currentBsYear, formatNPR, todayKathmanduAd, todayKathmanduBs } from '../../lib/bsDate.ts';
import type { ApiStaff, BootstrapData, PrintDocumentRequest } from '../../types.ts';

export function AccountingModule({
  data,
  onRefresh,
  onPrint,
}: {
  data: BootstrapData;
  onRefresh: () => Promise<void>;
  onPrint: (req: PrintDocumentRequest) => void;
}) {
  const [tab, setTab] = useState<'cashbook' | 'income' | 'ledger' | 'coa' | 'statements' | 'suppliers' | 'assets'>('cashbook');
  const [cbScope, setCbScope] = useState<'all' | 'daily' | 'monthly' | 'yearly'>('all');
  const [cbAccount, setCbAccount] = useState<'ALL' | 'acc-1001' | 'acc-1010'>('ALL');
  const [jeOpen, setJeOpen] = useState(false);
  const [incOpen, setIncOpen] = useState(false);
  const [contraOpen, setContraOpen] = useState(false);
  const [supOpen, setSupOpen] = useState(false);
  const [assetOpen, setAssetOpen] = useState(false);
  const [msg, setMsg] = useState('');
  const [error, setError] = useState('');

  const [jeForm, setJeForm] = useState({
    voucherType: 'Journal',
    description: '',
    debitAccountId: 'acc-1001',
    creditAccountId: 'acc-3001',
    amount: '',
  });
  const [incForm, setIncForm] = useState({
    title: '',
    category: 'Donation / Grant',
    amount: '',
    receivedFrom: '',
    paymentMethod: 'Cash' as 'Cash' | 'Bank Transfer' | 'Online' | 'Cheque',
    accountId: 'acc-1001',
    referenceNo: '',
    description: '',
  });
  const [contraForm, setContraForm] = useState({
    fromAccountId: 'acc-1001',
    toAccountId: 'acc-1010',
    amount: '',
    description: 'Cash deposit into bank account',
  });
  const [supForm, setSupForm] = useState({ name: '', contact: '', panNumber: '', address: '', category: 'Stationery' });
  const [assetForm, setAssetForm] = useState({ name: '', category: 'Furniture', cost: '', depreciationRate: '10', location: 'Main Campus' });

  const totalIncome = data.accounts.filter((a) => a.accountType === 'Income').reduce((s, a) => s + a.balance, 0);
  const totalExpense = data.accounts.filter((a) => a.accountType === 'Expense').reduce((s, a) => s + a.balance, 0);
  const totalDebit = data.accounts.reduce((s, a) => s + a.debit, 0);
  const totalCredit = data.accounts.reduce((s, a) => s + a.credit, 0);
  const cashBankAccounts = data.accounts.filter((a) => a.isCashOrBank);

  // Unified Cash Book register built strictly from real posted Journal Entries touching Cash/Bank
  const cashBookRows = useMemo(() => {
    const todayBsStr = todayKathmanduBs();
    const monthBsStr = todayBsStr.slice(0, 7);
    const yearBsStr = todayBsStr.slice(0, 4);
    const rows: Array<{
      id: string;
      dateAd: string;
      dateBs: string;
      txId: string;
      type: string;
      description: string;
      debit: number;
      credit: number;
      accountName: string;
      accountId: string;
      createdBy: string;
    }> = [];
    for (const je of data.journalEntries) {
      if (je.status === 'Reversed') continue;
      const entryBs = je.entryDateBs || adToBs(je.entryDateAd);
      if (cbScope === 'daily' && entryBs !== todayBsStr) continue;
      if (cbScope === 'monthly' && !entryBs.startsWith(monthBsStr)) continue;
      if (cbScope === 'yearly' && !entryBs.startsWith(yearBsStr)) continue;
      for (const line of je.lines) {
        if (line.accountId !== 'acc-1001' && line.accountId !== 'acc-1010') continue;
        if (cbAccount !== 'ALL' && line.accountId !== cbAccount) continue;
        rows.push({
          id: `${je.id}-${line.accountId}-${line.debit}-${line.credit}`,
          dateAd: je.entryDateAd,
          dateBs: je.entryDateBs,
          txId: je.voucherNumber,
          type: je.voucherType,
          description: je.description,
          debit: line.debit,
          credit: line.credit,
          accountName: line.accountId === 'acc-1001' ? 'Cash' : 'Bank',
          accountId: line.accountId,
          createdBy: je.createdBy,
        });
      }
    }
    return rows;
  }, [data.journalEntries, cbScope, cbAccount]);

  const cbTotalIn = cashBookRows.reduce((s, r) => s + r.debit, 0);
  const cbTotalOut = cashBookRows.reduce((s, r) => s + r.credit, 0);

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
      setMsg('Journal voucher posted.');
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to post entry.');
    }
  }

  async function recordOtherIncome(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    try {
      await apiRequest('/api/other-incomes', {
        method: 'POST',
        body: JSON.stringify({
          ...incForm,
          amount: Number(incForm.amount),
        }),
      });
      setIncOpen(false);
      setIncForm({ title: '', category: 'Donation / Grant', amount: '', receivedFrom: '', paymentMethod: 'Cash', accountId: 'acc-1001', referenceNo: '', description: '' });
      setMsg('Other school income recorded and posted to Cash Book & Ledger.');
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to record income.');
    }
  }

  async function postContra(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    try {
      await apiRequest('/api/contra-transfer', {
        method: 'POST',
        body: JSON.stringify({
          ...contraForm,
          amount: Number(contraForm.amount),
        }),
      });
      setContraOpen(false);
      setContraForm({ ...contraForm, amount: '' });
      setMsg('Contra transfer recorded between Cash and Bank.');
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Contra transfer failed.');
    }
  }

  async function reverseEntry(id: string) {
    await apiRequest(`/api/journal-entries/${id}/reverse`, { method: 'POST' });
    await onRefresh();
  }

  return (
    <div className="space-y-5">
      <PageHeader
        title="Accounting, Cash Book & Income"
        subtitle="Unified Cash & Bank register, other income, contra transfers, balanced journal vouchers, and A4 statements."
        actions={
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={() => setIncOpen(true)} className={btnSecondaryCls}><Plus className="h-3.5 w-3.5" />Other Income</button>
            <button type="button" onClick={() => setContraOpen(true)} className={btnSecondaryCls}><ArrowLeftRight className="h-3.5 w-3.5" />Bank / Cash Transfer</button>
            <button type="button" onClick={() => onPrint({ type: 'cash_book' })} className={btnSecondaryCls}><Printer className="h-3.5 w-3.5" />Cash Book A4</button>
            <button type="button" onClick={() => setJeOpen(true)} className={btnPrimaryCls}><Plus className="h-3.5 w-3.5" />Journal Voucher</button>
          </div>
        }
      />

      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3.5">
        <StatCard label="Cash Balance" value={formatNPR(data.metrics.cashBalance)} tone="positive" />
        <StatCard label="Bank Balance" value={formatNPR(data.metrics.bankBalance)} tone="brand" />
        <StatCard label="Total Income" value={formatNPR(totalIncome)} tone="positive" />
        <StatCard label="Total Expenses" value={formatNPR(totalExpense)} tone="danger" />
        <StatCard label="Trial Balance Check" value={Math.abs(totalDebit - totalCredit) < 0.01 ? 'Balanced' : 'Unbalanced'} subtext={`Dr ${formatNPR(totalDebit)}`} tone="positive" />
      </div>

      {msg && (
        <div className="bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs px-4 py-2.5 rounded-xl flex items-center justify-between">
          <span>{msg}</span>
          <button type="button" onClick={() => setMsg('')} className="font-semibold hover:underline">Dismiss</button>
        </div>
      )}
      {error && <div className="bg-rose-50 border border-rose-200 text-rose-800 text-xs px-4 py-2.5 rounded-xl">{error}</div>}

      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap gap-1 p-1 bg-slate-200/60 rounded-xl">
          {([
            { id: 'cashbook', label: 'Cash Book' },
            { id: 'income', label: 'Other Income' },
            { id: 'ledger', label: 'Journal Entries' },
            { id: 'coa', label: 'Chart of Accounts' },
            { id: 'statements', label: 'Statements' },
            { id: 'suppliers', label: 'Suppliers' },
            { id: 'assets', label: 'Assets' },
          ] as const).map((t) => (
            <button key={t.id} type="button" onClick={() => setTab(t.id)} className={`px-3 py-1.5 text-xs font-semibold rounded-lg ${tab === t.id ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'}`}>
              {t.label}
            </button>
          ))}
        </div>
        {tab === 'suppliers' && <button type="button" onClick={() => setSupOpen(true)} className={btnPrimaryCls}><Plus className="h-3.5 w-3.5" />Add Supplier</button>}
        {tab === 'assets' && <button type="button" onClick={() => setAssetOpen(true)} className={btnPrimaryCls}><Plus className="h-3.5 w-3.5" />Register Asset</button>}
      </div>

      {tab === 'cashbook' && (
        <div className="space-y-4">
          <div className="bg-white border border-slate-200 rounded-xl p-3.5 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <select className={`${inputCls} sm:w-36`} value={cbScope} onChange={(e) => setCbScope(e.target.value as 'all' | 'daily' | 'monthly' | 'yearly')}>
                <option value="all">All Time</option>
                <option value="daily">Today</option>
                <option value="monthly">This Month</option>
                <option value="yearly">This Year</option>
              </select>
              <select className={`${inputCls} sm:w-44`} value={cbAccount} onChange={(e) => setCbAccount(e.target.value as 'ALL' | 'acc-1001' | 'acc-1010')}>
                <option value="ALL">Cash + Bank</option>
                <option value="acc-1001">Cash in Hand Only</option>
                <option value="acc-1010">Bank Account Only</option>
              </select>
            </div>
            <div className="flex flex-wrap items-center gap-3 text-xs">
              <span>Inflow: <strong className="font-mono text-emerald-700">{formatNPR(cbTotalIn)}</strong></span>
              <span>Outflow: <strong className="font-mono text-rose-700">{formatNPR(cbTotalOut)}</strong></span>
              <ExportButtons
                filename="schoolos-cashbook"
                rows={cashBookRows.map((r) => ({
                  DateBS: r.dateBs, VoucherNo: r.txId, Type: r.type, Account: r.accountName,
                  Description: r.description, DebitIn: r.debit, CreditOut: r.credit, CreatedBy: r.createdBy,
                }))}
              />
            </div>
          </div>

          {cashBookRows.length === 0 ? (
            <EmptyState icon={<Landmark className="h-6 w-6" />} title="No cash or bank transactions in this range" description="Fee collections, salary payouts, other income, expenses, and contra transfers appear automatically here." />
          ) : (
            <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                    <tr>
                      <th className="px-4 py-2.5 text-left">Date (BS)</th>
                      <th className="px-3 py-2.5 text-left">Voucher #</th>
                      <th className="px-3 py-2.5 text-left">Type</th>
                      <th className="px-3 py-2.5 text-left">Account</th>
                      <th className="px-3 py-2.5 text-left">Description</th>
                      <th className="px-3 py-2.5 text-right">Debit (In)</th>
                      <th className="px-3 py-2.5 text-right">Credit (Out)</th>
                      <th className="px-4 py-2.5 text-left">By</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {cashBookRows.map((r) => (
                      <tr key={r.id} className="hover:bg-slate-50/70">
                        <td className="px-4 py-2.5 font-mono whitespace-nowrap">{r.dateBs}</td>
                        <td className="px-3 py-2.5 font-mono whitespace-nowrap">{r.txId}</td>
                        <td className="px-3 py-2.5">{r.type}</td>
                        <td className="px-3 py-2.5 font-semibold">{r.accountName}</td>
                        <td className="px-3 py-2.5 text-slate-800">{r.description}</td>
                        <td className="px-3 py-2.5 text-right font-mono text-emerald-700 font-semibold">{r.debit > 0 ? formatNPR(r.debit) : '-'}</td>
                        <td className="px-3 py-2.5 text-right font-mono text-rose-700 font-semibold">{r.credit > 0 ? formatNPR(r.credit) : '-'}</td>
                        <td className="px-4 py-2.5 text-slate-500">{r.createdBy}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}

      {tab === 'income' && (
        (data.otherIncomes || []).length === 0 ? (
          <EmptyState
            icon={<Landmark className="h-6 w-6" />}
            title="No other income recorded yet"
            description="Record donations, grants, admission form sales, bus/canteen rent, or miscellaneous school income."
            action={<button type="button" onClick={() => setIncOpen(true)} className={btnPrimaryCls}><Plus className="h-3.5 w-3.5" />Record Income</button>}
          />
        ) : (
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <table className="w-full text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                <tr><th className="p-3 text-left">Income #</th><th className="p-3 text-left">Date (BS)</th><th className="p-3 text-left">Title</th><th className="p-3 text-left">Category</th><th className="p-3 text-left">From</th><th className="p-3 text-left">Method</th><th className="p-3 text-right">Amount</th></tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {(data.otherIncomes || []).map((inc) => (
                  <tr key={inc.id}>
                    <td className="p-3 font-mono">{inc.incomeNumber}</td>
                    <td className="p-3 font-mono">{inc.incomeDateBs}</td>
                    <td className="p-3 font-semibold text-slate-900">{inc.title}</td>
                    <td className="p-3">{inc.category}</td>
                    <td className="p-3">{inc.receivedFrom || '-'}</td>
                    <td className="p-3">{inc.paymentMethod}</td>
                    <td className="p-3 text-right font-mono font-bold text-emerald-700">{formatNPR(inc.amount)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )
      )}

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
        <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {[
            { title: 'Trial Balance', desc: 'Debit and credit verification across all ledger accounts.', type: 'trial_balance' as const },
            { title: 'Income Statement', desc: 'Revenue, expenses, and net surplus/deficit summary.', type: 'income_statement' as const },
            { title: 'Balance Sheet', desc: 'Assets, liabilities, and school equity fund position.', type: 'balance_sheet' as const },
            { title: 'Annual Summary', desc: 'Fees, salaries, other income, expenses, Cash & Bank.', type: 'annual_financial_summary' as const },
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

      {/* Modals */}
      <Modal open={incOpen} title="Record Other School Income" onClose={() => setIncOpen(false)} size="md">
        <form onSubmit={recordOtherIncome} className="space-y-3.5">
          <Field label="Income Title" required><input required className={inputCls} placeholder="e.g. Local Grant / Canteen Rent / Donation" value={incForm.title} onChange={(e) => setIncForm({ ...incForm, title: e.target.value })} /></Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Category"><input className={inputCls} value={incForm.category} onChange={(e) => setIncForm({ ...incForm, category: e.target.value })} /></Field>
            <Field label="Amount (NPR)" required><input type="number" min="1" step="0.01" required className={`${inputCls} font-mono`} value={incForm.amount} onChange={(e) => setIncForm({ ...incForm, amount: e.target.value })} /></Field>
            <Field label="Received From"><input className={inputCls} value={incForm.receivedFrom} onChange={(e) => setIncForm({ ...incForm, receivedFrom: e.target.value })} /></Field>
            <Field label="Payment Method">
              <select
                className={inputCls}
                value={incForm.paymentMethod}
                onChange={(e) => {
                  const m = e.target.value as 'Cash' | 'Bank Transfer' | 'Online' | 'Cheque';
                  setIncForm({ ...incForm, paymentMethod: m, accountId: m === 'Cash' ? 'acc-1001' : 'acc-1010' });
                }}
              >
                <option>Cash</option><option>Bank Transfer</option><option>Online</option><option>Cheque</option>
              </select>
            </Field>
          </div>
          <Field label="Deposit Account">
            <select className={inputCls} value={incForm.accountId} onChange={(e) => setIncForm({ ...incForm, accountId: e.target.value })}>
              {cashBankAccounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
            </select>
          </Field>
          <Field label="Reference / Notes"><input className={inputCls} value={incForm.referenceNo} onChange={(e) => setIncForm({ ...incForm, referenceNo: e.target.value })} /></Field>
          <div className="flex justify-end gap-2 pt-2"><button type="button" onClick={() => setIncOpen(false)} className={btnSecondaryCls}>Cancel</button><button type="submit" className={btnPrimaryCls}>Record Income</button></div>
        </form>
      </Modal>

      <Modal open={contraOpen} title="Bank Deposit / Cash Withdrawal (Contra)" onClose={() => setContraOpen(false)} size="md">
        <form onSubmit={postContra} className="space-y-3.5">
          <div className="grid grid-cols-2 gap-3">
            <Field label="From Account">
              <select className={inputCls} value={contraForm.fromAccountId} onChange={(e) => setContraForm({ ...contraForm, fromAccountId: e.target.value })}>
                {cashBankAccounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
              </select>
            </Field>
            <Field label="To Account">
              <select className={inputCls} value={contraForm.toAccountId} onChange={(e) => setContraForm({ ...contraForm, toAccountId: e.target.value })}>
                {cashBankAccounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
              </select>
            </Field>
          </div>
          <Field label="Amount (NPR)" required><input type="number" min="1" step="0.01" required className={`${inputCls} font-mono`} value={contraForm.amount} onChange={(e) => setContraForm({ ...contraForm, amount: e.target.value })} /></Field>
          <Field label="Description" required><input required className={inputCls} value={contraForm.description} onChange={(e) => setContraForm({ ...contraForm, description: e.target.value })} /></Field>
          <div className="flex justify-end gap-2 pt-2"><button type="button" onClick={() => setContraOpen(false)} className={btnSecondaryCls}>Cancel</button><button type="submit" className={btnPrimaryCls}>Post Contra Transfer</button></div>
        </form>
      </Modal>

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
  const defaultMonth = `${BS_MONTHS_EN[new Date().getMonth() % 12]} ${currentBsYear()} BS`;
  const [monthLabel, setMonthLabel] = useState(defaultMonth);
  const [payTarget, setPayTarget] = useState<ApiStaff | null>(null);
  const [payForm, setPayForm] = useState({
    salaryMonth: defaultMonth,
    amountToPay: '',
    paymentMethod: 'Cash' as 'Cash' | 'Bank Transfer' | 'Online' | 'Cheque',
    accountId: 'acc-1001',
    referenceNo: '',
    remarks: '',
    adjustmentAmount: '0',
    isAdvance: false,
  });
  const [msg, setMsg] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const cashBankAccounts = data.accounts.filter((a) => a.isCashOrBank);

  async function generate() {
    setBusy(true);
    setError('');
    try {
      await apiRequest('/api/payroll/generate', { method: 'POST', body: JSON.stringify({ monthLabel }) });
      setMsg(`Generated payroll run for ${monthLabel}.`);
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

  async function submitIndividualPay(e: React.FormEvent) {
    e.preventDefault();
    if (!payTarget) return;
    setBusy(true);
    setError('');
    try {
      const res = await apiRequest<{ entry: { id: string; voucherNumber?: string }; salarySummary: { remainingPayable: number } }>(
        `/api/staff/${payTarget.id}/pay-salary`,
        {
          method: 'POST',
          body: JSON.stringify({
            salaryMonth: payForm.salaryMonth,
            amountToPay: Number(payForm.amountToPay),
            adjustmentAmount: Number(payForm.adjustmentAmount || 0),
            paymentMethod: payForm.paymentMethod,
            accountId: payForm.accountId,
            referenceNo: payForm.referenceNo,
            remarks: payForm.remarks,
            isAdvance: payForm.isAdvance,
            accrueIfMissing: true,
          }),
        },
      );
      setPayTarget(null);
      setMsg(`Paid ${payTarget.fullName} (${res.entry.voucherNumber}) — Remaining payable: ${formatNPR(res.salarySummary.remainingPayable)}.`);
      await onRefresh();
      onPrint({ type: 'salary_voucher', id: res.entry.id, staffId: payTarget.id });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Salary payment failed.');
    } finally {
      setBusy(false);
    }
  }

  const totalPayable = data.staff.reduce((s, m) => s + (m.salarySummary?.remainingPayable || 0), 0);
  const totalPaid = data.staff.reduce((s, m) => s + (m.salarySummary?.totalPaid || 0), 0);

  return (
    <div className="space-y-5">
      <PageHeader
        title="Payroll & Teacher Salary Ledger"
        subtitle="Pay individual teachers/staff (partial, full, advance, or adjustments) or run monthly bulk payroll."
        actions={
          <div className="flex items-center gap-2">
            <input value={monthLabel} onChange={(e) => setMonthLabel(e.target.value)} className={`${inputCls} w-44`} />
            <button type="button" onClick={generate} disabled={busy} className={btnPrimaryCls}>
              <Plus className="h-3.5 w-3.5" /> Generate Bulk Payroll
            </button>
          </div>
        }
      />

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        <StatCard label="Total Employees" value={String(data.staff.length)} tone="brand" />
        <StatCard label="Monthly Salary Roll" value={formatNPR(data.staff.reduce((s, m) => s + m.basicSalary + m.allowances, 0))} />
        <StatCard label="Total Salary Paid" value={formatNPR(totalPaid)} tone="positive" />
        <StatCard label="Remaining Payable" value={formatNPR(totalPayable)} tone={totalPayable > 0 ? 'warning' : 'default'} />
      </div>

      {msg && <div className="bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs px-4 py-2.5 rounded-xl">{msg}</div>}
      {error && <div className="bg-rose-50 border border-rose-200 text-rose-800 text-xs px-4 py-2.5 rounded-xl">{error}</div>}

      {/* Individual Teacher & Staff Salary Ledger */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-3.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
          <h3 className="text-sm font-bold text-slate-900">Employee Salary Accounts</h3>
          <span className="text-xs text-slate-500">Click PAY SALARY to issue a voucher</span>
        </div>
        {data.staff.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500">Add teachers or staff first to process salaries.</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-slate-50/70 border-b border-slate-200 text-slate-600">
                <tr>
                  <th className="p-3 text-left">Employee</th>
                  <th className="p-3 text-right">Monthly Salary</th>
                  <th className="p-3 text-right">Total Earned</th>
                  <th className="p-3 text-right">Total Paid</th>
                  <th className="p-3 text-right">Payable Due</th>
                  <th className="p-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {data.staff.map((m) => (
                  <tr key={m.id} className="hover:bg-slate-50/70">
                    <td className="p-3">
                      <p className="font-semibold text-slate-900">{m.fullName}</p>
                      <p className="text-[11px] text-slate-500 font-mono">{m.employeeCode} · {m.position}</p>
                    </td>
                    <td className="p-3 text-right font-mono">{formatNPR(m.basicSalary + m.allowances)}</td>
                    <td className="p-3 text-right font-mono text-blue-700">{formatNPR(m.salarySummary?.totalEarned || 0)}</td>
                    <td className="p-3 text-right font-mono text-emerald-700">{formatNPR(m.salarySummary?.totalPaid || 0)}</td>
                    <td className="p-3 text-right font-mono font-bold text-rose-700">{formatNPR(m.salarySummary?.remainingPayable || 0)}</td>
                    <td className="p-3 text-right whitespace-nowrap space-x-1.5">
                      <button type="button" onClick={() => onPrint({ type: 'teacher_salary_ledger', staffId: m.id })} className={btnSecondaryCls}>
                        <Printer className="h-3.5 w-3.5" /> Ledger
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setPayTarget(m);
                          setPayForm({
                            salaryMonth: monthLabel,
                            amountToPay: String((m.salarySummary?.remainingPayable || 0) > 0 ? m.salarySummary!.remainingPayable : (m.basicSalary + m.allowances)),
                            paymentMethod: 'Cash',
                            accountId: 'acc-1001',
                            referenceNo: '',
                            remarks: '',
                            adjustmentAmount: '0',
                            isAdvance: false,
                          });
                        }}
                        className={btnPrimaryCls}
                      >
                        <BadgeDollarSign className="h-3.5 w-3.5" /> PAY SALARY
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Bulk Payroll Runs */}
      {data.payrollRuns.length > 0 && (
        <div className="space-y-3">
          <h3 className="text-sm font-bold text-slate-900">Bulk Monthly Payroll Runs</h3>
          {data.payrollRuns.map((run) => (
            <div key={run.id} className="bg-white border border-slate-200 rounded-xl p-5 flex flex-wrap items-center justify-between gap-2">
              <div>
                <h4 className="font-bold text-slate-900 font-display">{run.monthLabel} · <span className="font-mono text-xs text-slate-500">{run.payrollNumber}</span></h4>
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
          ))}
        </div>
      )}

      <Modal open={Boolean(payTarget)} title={payTarget ? `Pay Salary — ${payTarget.fullName}` : 'Pay Salary'} onClose={() => setPayTarget(null)} size="md">
        <form onSubmit={submitIndividualPay} className="space-y-3.5">
          <Field label="Salary Month" required><input required className={inputCls} value={payForm.salaryMonth} onChange={(e) => setPayForm({ ...payForm, salaryMonth: e.target.value })} /></Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Amount to Pay (NPR)" required><input type="number" min="1" step="0.01" required className={`${inputCls} font-mono font-bold`} value={payForm.amountToPay} onChange={(e) => setPayForm({ ...payForm, amountToPay: e.target.value })} /></Field>
            <Field label="Adjustment (+/-)"><input type="number" step="0.01" className={`${inputCls} font-mono`} value={payForm.adjustmentAmount} onChange={(e) => setPayForm({ ...payForm, adjustmentAmount: e.target.value })} /></Field>
            <Field label="Payment Method">
              <select className={inputCls} value={payForm.paymentMethod} onChange={(e) => { const m = e.target.value as 'Cash' | 'Bank Transfer' | 'Online' | 'Cheque'; setPayForm({ ...payForm, paymentMethod: m, accountId: m === 'Cash' ? 'acc-1001' : 'acc-1010' }); }}>
                <option>Cash</option><option>Bank Transfer</option><option>Online</option><option>Cheque</option>
              </select>
            </Field>
            <Field label="Pay From">
              <select className={inputCls} value={payForm.accountId} onChange={(e) => setPayForm({ ...payForm, accountId: e.target.value })}>
                {cashBankAccounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
              </select>
            </Field>
          </div>
          <Field label="Reference / Remarks"><input className={inputCls} value={payForm.remarks} onChange={(e) => setPayForm({ ...payForm, remarks: e.target.value })} /></Field>
          <label className="flex items-center gap-2 text-xs"><input type="checkbox" checked={payForm.isAdvance} onChange={(e) => setPayForm({ ...payForm, isAdvance: e.target.checked })} /> Record as Salary Advance</label>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setPayTarget(null)} className={btnSecondaryCls}>Cancel</button>
            <button type="submit" disabled={busy} className={btnPrimaryCls}>{busy ? 'Paying...' : 'Pay & Print Voucher'}</button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
