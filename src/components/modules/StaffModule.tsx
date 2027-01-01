import React, { useState } from 'react';
import { Plus, GraduationCap, Briefcase, Check, X } from 'lucide-react';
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
import { formatNPR, todayKathmanduAd } from '../../lib/bsDate.ts';
import type { BootstrapData } from '../../types.ts';

export function StaffModule({
  data,
  kind,
  onRefresh,
}: {
  data: BootstrapData;
  kind: 'teacher' | 'staff';
  onRefresh: () => Promise<void>;
}) {
  const [addOpen, setAddOpen] = useState(false);
  const [leaveOpen, setLeaveOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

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
  });

  const [leaveForm, setLeaveForm] = useState({
    staffId: '',
    fromDateAd: todayKathmanduAd(),
    toDateAd: todayKathmanduAd(),
    reason: '',
  });

  const members = data.staff.filter((s) => s.kind === kind);
  const leaves = data.leaves;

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
        }),
      });
      setAddOpen(false);
      setForm({ ...form, fullName: '', phone: '', email: '', address: '', photoUrl: '', qualification: '', specialization: '' });
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save employee.');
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
        title={kind === 'teacher' ? 'Teachers' : 'Non-Teaching Staff & HR'}
        subtitle={kind === 'teacher' ? 'Manage teaching faculty, qualifications, subjects, and salaries.' : 'Manage support staff, departments, contracts, and leave approvals.'}
        actions={
          <>
            <ExportButtons
              filename={`schoolos-${kind}`}
              rows={members.map((m) => ({
                Code: m.employeeCode, Name: m.fullName, Position: m.position, Department: m.department,
                Phone: m.phone, BasicSalary: m.basicSalary, Allowances: m.allowances, Status: m.status,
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
                  <th className="px-3 py-3 text-left font-medium">Position / Dept</th>
                  <th className="px-3 py-3 text-left font-medium">Contact</th>
                  <th className="px-3 py-3 text-right font-medium">Monthly Salary</th>
                  <th className="px-4 py-3 text-left font-medium">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {members.map((m) => (
                  <tr key={m.id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-2.5">
                        {m.photoUrl ? (
                          <img src={m.photoUrl} alt={m.fullName} referrerPolicy="no-referrer" className="h-9 w-9 rounded-lg object-cover border border-slate-200" />
                        ) : (
                          <div className="h-9 w-9 rounded-lg bg-slate-100 flex items-center justify-center text-xs font-bold text-slate-600">{m.fullName.slice(0, 2).toUpperCase()}</div>
                        )}
                        <div>
                          <p className="font-semibold text-slate-900">{m.fullName}</p>
                          <p className="text-xs text-slate-500">{m.qualification || m.employmentType}</p>
                        </div>
                      </div>
                    </td>
                    <td className="px-3 py-3 font-mono text-xs text-slate-600">{m.employeeCode}</td>
                    <td className="px-3 py-3 text-xs text-slate-700">{m.position} · {m.department}</td>
                    <td className="px-3 py-3 text-xs text-slate-600 tabular-nums">{m.phone}<br />{m.email}</td>
                    <td className="px-3 py-3 text-right font-mono text-xs font-semibold tabular-nums">{formatNPR(m.basicSalary + m.allowances)}</td>
                    <td className="px-4 py-3"><StatusText status={m.status} /></td>
                  </tr>
                ))}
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
            <Field label="From (AD)"><input type="date" required className={inputCls} value={leaveForm.fromDateAd} onChange={(e) => setLeaveForm({ ...leaveForm, fromDateAd: e.target.value })} /></Field>
            <Field label="To (AD)"><input type="date" required className={inputCls} value={leaveForm.toDateAd} onChange={(e) => setLeaveForm({ ...leaveForm, toDateAd: e.target.value })} /></Field>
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
