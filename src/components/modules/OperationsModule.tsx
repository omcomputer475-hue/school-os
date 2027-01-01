import React, { useState } from 'react';
import { BarChart3, Bus, Library, Megaphone, Package, Plus, Printer, Trash2 } from 'lucide-react';
import {
  btnPrimaryCls,
  btnSecondaryCls,
  EmptyState,
  ExportButtons,
  Field,
  inputCls,
  Modal,
  PageHeader,
  StatusText,
} from '../ui/Primitives.tsx';
import { apiRequest } from '../../lib/api.ts';
import { formatNPR } from '../../lib/bsDate.ts';
import type { BootstrapData, PrintDocumentRequest } from '../../types.ts';

export function LibraryModule({ data, onRefresh }: { data: BootstrapData; onRefresh: () => Promise<void> }) {
  const [addOpen, setAddOpen] = useState(false);
  const [issueOpen, setIssueOpen] = useState(false);
  const [bookForm, setBookForm] = useState({ title: '', author: '', isbn: '', category: 'Textbook', quantity: '5', shelfLocation: 'Rack A1' });
  const [issueForm, setIssueForm] = useState({ bookId: '', studentId: data.students[0]?.id || '', days: '14' });

  return (
    <div className="space-y-5">
      <PageHeader
        title="Library Management"
        subtitle="Catalog books, track issued copies, returns, and overdue fines."
        actions={
          <div className="flex gap-2">
            {data.libraryBooks.length > 0 && data.students.length > 0 && (
              <button type="button" onClick={() => { setIssueForm({ ...issueForm, bookId: data.libraryBooks[0].id }); setIssueOpen(true); }} className={btnSecondaryCls}>Issue Book</button>
            )}
            <button type="button" onClick={() => setAddOpen(true)} className={btnPrimaryCls}><Plus className="h-3.5 w-3.5" />Add Book</button>
          </div>
        }
      />
      {data.libraryBooks.length === 0 ? (
        <EmptyState icon={<Library className="h-6 w-6" />} title="Library catalog empty" description="Add books to start issuing and tracking returns." />
      ) : (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-xs text-slate-500"><tr><th className="p-3 text-left">Code</th><th className="p-3 text-left">Title / Author</th><th className="p-3 text-left">Shelf</th><th className="p-3 text-right">Available / Total</th></tr></thead>
            <tbody className="divide-y divide-slate-100">
              {data.libraryBooks.map((b) => (
                <tr key={b.id}><td className="p-3 font-mono text-xs">{b.bookCode}</td><td className="p-3"><p className="font-semibold">{b.title}</p><p className="text-xs text-slate-500">{b.author}</p></td><td className="p-3 text-xs">{b.shelfLocation}</td><td className="p-3 text-right font-mono text-xs">{b.availableCopies} / {b.quantity}</td></tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {data.bookIssues.length > 0 && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-100 font-bold text-sm">Active &amp; Returned Issues</div>
          <div className="divide-y divide-slate-100">
            {data.bookIssues.map((i) => (
              <div key={i.id} className="px-4 py-2.5 flex items-center justify-between text-xs">
                <span><strong>{data.libraryBooks.find((b) => b.id === i.bookId)?.title}</strong> → {data.students.find((s) => s.id === i.studentId)?.fullName} (Due: {i.dueDateAd})</span>
                <div className="flex items-center gap-2">
                  <StatusText status={i.status} />
                  {i.status === 'Issued' && <button type="button" onClick={async () => { await apiRequest(`/api/library/issues/${i.id}/return`, { method: 'PUT' }); await onRefresh(); }} className={btnSecondaryCls}>Return</button>}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
      <Modal open={addOpen} title="Add Book" onClose={() => setAddOpen(false)} size="md">
        <form onSubmit={async (e) => { e.preventDefault(); await apiRequest('/api/library/books', { method: 'POST', body: JSON.stringify({ ...bookForm, quantity: Number(bookForm.quantity) }) }); setAddOpen(false); await onRefresh(); }} className="space-y-3">
          <Field label="Title" required><input required className={inputCls} value={bookForm.title} onChange={(e) => setBookForm({ ...bookForm, title: e.target.value })} /></Field>
          <Field label="Author" required><input required className={inputCls} value={bookForm.author} onChange={(e) => setBookForm({ ...bookForm, author: e.target.value })} /></Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Quantity"><input type="number" min="1" className={inputCls} value={bookForm.quantity} onChange={(e) => setBookForm({ ...bookForm, quantity: e.target.value })} /></Field>
            <Field label="Shelf"><input className={inputCls} value={bookForm.shelfLocation} onChange={(e) => setBookForm({ ...bookForm, shelfLocation: e.target.value })} /></Field>
          </div>
          <div className="flex justify-end gap-2 pt-2"><button type="button" onClick={() => setAddOpen(false)} className={btnSecondaryCls}>Cancel</button><button type="submit" className={btnPrimaryCls}>Save Book</button></div>
        </form>
      </Modal>
      <Modal open={issueOpen} title="Issue Book" onClose={() => setIssueOpen(false)} size="md">
        <form onSubmit={async (e) => { e.preventDefault(); await apiRequest('/api/library/issues', { method: 'POST', body: JSON.stringify({ ...issueForm, days: Number(issueForm.days) }) }); setIssueOpen(false); await onRefresh(); }} className="space-y-3">
          <Field label="Book"><select className={inputCls} value={issueForm.bookId} onChange={(e) => setIssueForm({ ...issueForm, bookId: e.target.value })}>{data.libraryBooks.filter((b) => b.availableCopies > 0).map((b) => <option key={b.id} value={b.id}>{b.title} ({b.availableCopies} avail)</option>)}</select></Field>
          <Field label="Student"><select className={inputCls} value={issueForm.studentId} onChange={(e) => setIssueForm({ ...issueForm, studentId: e.target.value })}>{data.students.map((s) => <option key={s.id} value={s.id}>{s.fullName}</option>)}</select></Field>
          <div className="flex justify-end gap-2 pt-2"><button type="button" onClick={() => setIssueOpen(false)} className={btnSecondaryCls}>Cancel</button><button type="submit" className={btnPrimaryCls}>Issue</button></div>
        </form>
      </Modal>
    </div>
  );
}

export function TransportModule({ data, onRefresh }: { data: BootstrapData; onRefresh: () => Promise<void> }) {
  const [addOpen, setAddOpen] = useState(false);
  const [form, setForm] = useState({ routeName: '', vehicleNumber: '', driverName: '', driverPhone: '', monthlyFee: '1200', stops: '' });

  return (
    <div className="space-y-5">
      <PageHeader title="Transport Management" subtitle="Vehicles, drivers, routes, stops, and student bus assignments." actions={<button type="button" onClick={() => setAddOpen(true)} className={btnPrimaryCls}><Plus className="h-3.5 w-3.5" />Add Route</button>} />
      {data.transportRoutes.length === 0 ? (
        <EmptyState icon={<Bus className="h-6 w-6" />} title="No transport routes configured" description="Register school buses, vans, drivers, and route fees." />
      ) : (
        <div className="grid sm:grid-cols-2 gap-4">
          {data.transportRoutes.map((r) => (
            <div key={r.id} className="bg-white border border-slate-200 rounded-xl p-5 space-y-2">
              <div className="flex justify-between items-start"><h3 className="font-bold text-slate-900">{r.routeName}</h3><span className="font-mono text-xs text-slate-500">{r.vehicleNumber}</span></div>
              <p className="text-xs text-slate-600">Driver: {r.driverName} ({r.driverPhone}) · Fee: <strong className="font-mono">{formatNPR(r.monthlyFee)}/mo</strong></p>
              <p className="text-xs text-slate-500">Stops: {r.stops.join(' → ') || '-'} · {r.assignedStudentIds.length} students</p>
            </div>
          ))}
        </div>
      )}
      <Modal open={addOpen} title="Add Transport Route" onClose={() => setAddOpen(false)} size="md">
        <form onSubmit={async (e) => { e.preventDefault(); await apiRequest('/api/transport/routes', { method: 'POST', body: JSON.stringify({ ...form, monthlyFee: Number(form.monthlyFee), stops: form.stops.split(',').map((s) => s.trim()).filter(Boolean) }) }); setAddOpen(false); await onRefresh(); }} className="space-y-3">
          <Field label="Route Name" required><input required className={inputCls} value={form.routeName} onChange={(e) => setForm({ ...form, routeName: e.target.value })} placeholder="Route 1 — Baneshwor" /></Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Vehicle Number" required><input required className={inputCls} value={form.vehicleNumber} onChange={(e) => setForm({ ...form, vehicleNumber: e.target.value })} placeholder="BA 2 KHA 1234" /></Field>
            <Field label="Monthly Fee (NPR)"><input type="number" className={inputCls} value={form.monthlyFee} onChange={(e) => setForm({ ...form, monthlyFee: e.target.value })} /></Field>
            <Field label="Driver Name" required><input required className={inputCls} value={form.driverName} onChange={(e) => setForm({ ...form, driverName: e.target.value })} /></Field>
            <Field label="Driver Phone"><input className={inputCls} value={form.driverPhone} onChange={(e) => setForm({ ...form, driverPhone: e.target.value })} /></Field>
          </div>
          <Field label="Stops (comma-separated)"><input className={inputCls} value={form.stops} onChange={(e) => setForm({ ...form, stops: e.target.value })} placeholder="Koteshwor, Baneshwor, Maitighar" /></Field>
          <div className="flex justify-end gap-2 pt-2"><button type="button" onClick={() => setAddOpen(false)} className={btnSecondaryCls}>Cancel</button><button type="submit" className={btnPrimaryCls}>Save Route</button></div>
        </form>
      </Modal>
    </div>
  );
}

export function InventoryModule({ data, onRefresh }: { data: BootstrapData; onRefresh: () => Promise<void> }) {
  const [addOpen, setAddOpen] = useState(false);
  const [form, setForm] = useState({ name: '', category: 'Stationery', unit: 'pcs', quantity: '10', minStock: '5', unitPrice: '100', location: 'Main Store' });

  return (
    <div className="space-y-5">
      <PageHeader title="Inventory Management" subtitle="School supplies, stock in/out adjustments, and low-stock alerts." actions={<button type="button" onClick={() => setAddOpen(true)} className={btnPrimaryCls}><Plus className="h-3.5 w-3.5" />Add Item</button>} />
      {data.inventoryItems.length === 0 ? (
        <EmptyState icon={<Package className="h-6 w-6" />} title="Inventory is empty" description="Track stationery, furniture, lab gear, sports items, and cleaning supplies." />
      ) : (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-xs text-slate-500"><tr><th className="p-3 text-left">Item</th><th className="p-3 text-left">Category</th><th className="p-3 text-right">Stock</th><th className="p-3 text-right">Unit Value</th><th className="p-3 text-right">Adjust</th></tr></thead>
            <tbody className="divide-y divide-slate-100">
              {data.inventoryItems.map((i) => (
                <tr key={i.id}>
                  <td className="p-3"><p className="font-semibold">{i.name}</p><p className="text-xs font-mono text-slate-400">{i.itemCode}</p></td>
                  <td className="p-3 text-xs">{i.category}</td>
                  <td className={`p-3 text-right font-mono text-xs font-semibold ${i.quantity <= i.minStock ? 'text-rose-700' : 'text-slate-800'}`}>{i.quantity} {i.unit}{i.quantity <= i.minStock ? ' (Low)' : ''}</td>
                  <td className="p-3 text-right font-mono text-xs">{formatNPR(i.unitPrice)}</td>
                  <td className="p-3 text-right space-x-1">
                    <button type="button" onClick={async () => { await apiRequest(`/api/inventory/${i.id}/adjust`, { method: 'POST', body: JSON.stringify({ kind: 'IN', quantity: 5, reason: 'Quick restock' }) }); await onRefresh(); }} className={btnSecondaryCls}>+5</button>
                    <button type="button" onClick={async () => { await apiRequest(`/api/inventory/${i.id}/adjust`, { method: 'POST', body: JSON.stringify({ kind: 'OUT', quantity: 1, reason: 'Issued' }) }); await onRefresh(); }} className={btnSecondaryCls}>-1</button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <Modal open={addOpen} title="Add Inventory Item" onClose={() => setAddOpen(false)} size="md">
        <form onSubmit={async (e) => { e.preventDefault(); await apiRequest('/api/inventory', { method: 'POST', body: JSON.stringify({ ...form, quantity: Number(form.quantity), minStock: Number(form.minStock), unitPrice: Number(form.unitPrice) }) }); setAddOpen(false); await onRefresh(); }} className="space-y-3">
          <Field label="Item Name" required><input required className={inputCls} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Category"><input className={inputCls} value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })} /></Field>
            <Field label="Unit"><input className={inputCls} value={form.unit} onChange={(e) => setForm({ ...form, unit: e.target.value })} /></Field>
            <Field label="Opening Stock"><input type="number" className={inputCls} value={form.quantity} onChange={(e) => setForm({ ...form, quantity: e.target.value })} /></Field>
            <Field label="Unit Price (NPR)"><input type="number" className={inputCls} value={form.unitPrice} onChange={(e) => setForm({ ...form, unitPrice: e.target.value })} /></Field>
          </div>
          <div className="flex justify-end gap-2 pt-2"><button type="button" onClick={() => setAddOpen(false)} className={btnSecondaryCls}>Cancel</button><button type="submit" className={btnPrimaryCls}>Save Item</button></div>
        </form>
      </Modal>
    </div>
  );
}

export function NoticesModule({ data, onRefresh }: { data: BootstrapData; onRefresh: () => Promise<void> }) {
  const [addOpen, setAddOpen] = useState(false);
  const [form, setForm] = useState({ title: '', body: '', audience: 'All' });

  return (
    <div className="space-y-5">
      <PageHeader title="Notices & Communication" subtitle="Publish school announcements for students, parents, teachers, and staff." actions={<button type="button" onClick={() => setAddOpen(true)} className={btnPrimaryCls}><Plus className="h-3.5 w-3.5" />Publish Notice</button>} />
      {data.notices.length === 0 ? (
        <EmptyState icon={<Megaphone className="h-6 w-6" />} title="No notices published" description="Announcements created here appear immediately on the dashboard." />
      ) : (
        <div className="space-y-3">
          {data.notices.map((n) => (
            <div key={n.id} className="bg-white border border-slate-200 rounded-xl p-5 flex justify-between gap-4">
              <div>
                <h3 className="text-base font-bold text-slate-900">{n.title}</h3>
                <p className="text-sm text-slate-600 mt-1 whitespace-pre-line">{n.body}</p>
                <p className="text-xs text-slate-400 mt-2">Audience: {n.audience} · {n.publishDateBs} BS · By {n.createdBy}</p>
              </div>
              <button type="button" onClick={async () => { await apiRequest(`/api/notices/${n.id}`, { method: 'DELETE' }); await onRefresh(); }} className="text-slate-400 hover:text-rose-600 h-fit p-1"><Trash2 className="h-4 w-4" /></button>
            </div>
          ))}
        </div>
      )}
      <Modal open={addOpen} title="Publish Notice" onClose={() => setAddOpen(false)} size="md">
        <form onSubmit={async (e) => { e.preventDefault(); await apiRequest('/api/notices', { method: 'POST', body: JSON.stringify(form) }); setAddOpen(false); setForm({ title: '', body: '', audience: 'All' }); await onRefresh(); }} className="space-y-3">
          <Field label="Title" required><input required className={inputCls} value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} /></Field>
          <Field label="Audience"><select className={inputCls} value={form.audience} onChange={(e) => setForm({ ...form, audience: e.target.value })}><option>All</option><option>Students</option><option>Parents</option><option>Teachers</option><option>Staff</option></select></Field>
          <Field label="Message" required><textarea required rows={4} className={inputCls} value={form.body} onChange={(e) => setForm({ ...form, body: e.target.value })} /></Field>
          <div className="flex justify-end gap-2 pt-2"><button type="button" onClick={() => setAddOpen(false)} className={btnSecondaryCls}>Cancel</button><button type="submit" className={btnPrimaryCls}>Publish</button></div>
        </form>
      </Modal>
    </div>
  );
}

export function ReportsModule({ data, onPrint }: { data: BootstrapData; onPrint: (req: PrintDocumentRequest) => void }) {
  const reports = [
    {
      title: 'Student Master Register',
      desc: `${data.students.length} enrolled & historical students.`,
      rows: data.students.map((s) => ({ StudentID: s.studentCode, Name: s.fullName, Gender: s.gender, Class: data.classes.find((c) => c.id === s.classId)?.name || '', Phone: s.guardianPhone, Balance: s.balance, Status: s.status })),
      filename: 'schoolos-student-register',
    },
    {
      title: 'Outstanding Fee Report',
      desc: 'Students with unpaid or partial balances.',
      rows: data.students.filter((s) => s.balance > 0).map((s) => ({ StudentID: s.studentCode, Name: s.fullName, Phone: s.guardianPhone, OutstandingNPR: s.balance })),
      filename: 'schoolos-outstanding-fees',
    },
    {
      title: 'Expense Ledger Report',
      desc: `${data.expenses.length} recorded expenses.`,
      rows: data.expenses.map((e) => ({ ExpenseNo: e.expenseNumber, Title: e.title, Category: e.category, Vendor: e.vendor, DateBS: e.expenseDateBs, Amount: e.amount, Status: e.approvalStatus })),
      filename: 'schoolos-expense-ledger',
    },
    {
      title: 'TC & Certificate Register',
      desc: `${data.certificates.length} issued certificates.`,
      rows: data.certificates.map((c) => ({ Number: c.certificateNumber, Type: c.certificateType, Student: data.students.find((s) => s.id === c.studentId)?.fullName || '', IssueBS: c.issueDateBs, Status: c.status })),
      filename: 'schoolos-certificate-register',
    },
  ];

  return (
    <div className="space-y-5">
      <PageHeader title="Reports & Exports Center" subtitle="Download Excel/CSV datasets or print official A4 financial statements directly." />
      <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
        {[
          { title: 'Trial Balance (A4)', type: 'trial_balance' as const },
          { title: 'Income Statement (A4)', type: 'income_statement' as const },
          { title: 'Balance Sheet (A4)', type: 'balance_sheet' as const },
        ].map((r) => (
          <div key={r.type} className="bg-white border border-slate-200 rounded-xl p-5 flex items-center justify-between gap-3">
            <div className="flex items-center gap-3"><BarChart3 className="h-5 w-5 text-[var(--school-primary)]" /><span className="text-sm font-bold text-slate-900">{r.title}</span></div>
            <button type="button" onClick={() => onPrint({ type: r.type })} className={btnSecondaryCls}><Printer className="h-3.5 w-3.5" /> A4</button>
          </div>
        ))}
      </div>
      <div className="grid sm:grid-cols-2 gap-4">
        {reports.map((r) => (
          <div key={r.title} className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between gap-4">
            <div><h3 className="font-bold text-slate-900">{r.title}</h3><p className="text-xs text-slate-500 mt-1">{r.desc}</p></div>
            <ExportButtons filename={r.filename} rows={r.rows} />
          </div>
        ))}
      </div>
    </div>
  );
}
