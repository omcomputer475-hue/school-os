import React, { useState } from 'react';
import { IdCard, Plus, Printer, ScrollText, Ban } from 'lucide-react';
import {
  btnPrimaryCls,
  btnSecondaryCls,
  EmptyState,
  Field,
  inputCls,
  Modal,
  PageHeader,
  StatusText,
} from '../ui/Primitives.tsx';
import { apiRequest } from '../../lib/api.ts';
import type { BootstrapData, PrintDocumentRequest } from '../../types.ts';

export function DocumentsCertificatesModule({
  data,
  mode,
  onRefresh,
  onPrint,
}: {
  data: BootstrapData;
  mode: 'documents' | 'certificates';
  onRefresh: () => Promise<void>;
  onPrint: (req: PrintDocumentRequest) => void;
}) {
  const [classId, setClassId] = useState(data.classes[0]?.id || 'ALL');
  const [examId, setExamId] = useState(data.examinations[0]?.id || '');
  const [issueOpen, setIssueOpen] = useState(false);
  const [cancelTarget, setCancelTarget] = useState<string | null>(null);
  const [cancelReason, setCancelReason] = useState('');
  const [error, setError] = useState('');

  const [form, setForm] = useState({
    certificateType: 'TC',
    studentId: data.students[0]?.id || '',
    conduct: 'Good & Satisfactory',
    reason: 'Guardian Request / Relocation',
    lastExam: '',
    remarks: '',
    markStudentTransferred: true,
    isDuplicate: false,
  });

  const studentName = (id: string) => data.students.find((s) => s.id === id)?.fullName || 'Student';

  async function issueCert(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    try {
      const cert = await apiRequest<{ id: string }>('/api/certificates', {
        method: 'POST',
        body: JSON.stringify({
          certificateType: form.certificateType,
          studentId: form.studentId,
          markStudentTransferred: form.certificateType === 'TC' && form.markStudentTransferred,
          isDuplicate: form.isDuplicate,
          payload: {
            conduct: form.conduct,
            reason: form.reason,
            lastExam: form.lastExam,
            remarks: form.remarks,
          },
        }),
      });
      setIssueOpen(false);
      await onRefresh();
      onPrint({ type: form.certificateType === 'TC' ? 'tc' : 'certificate', id: cert.id });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to issue certificate.');
    }
  }

  async function confirmCancel() {
    if (!cancelTarget || !cancelReason.trim()) return;
    await apiRequest(`/api/certificates/${cancelTarget}/cancel`, {
      method: 'PUT',
      body: JSON.stringify({ reason: cancelReason }),
    });
    setCancelTarget(null);
    setCancelReason('');
    await onRefresh();
  }

  if (mode === 'documents') {
    return (
      <div className="space-y-5">
        <PageHeader
          title="ID Cards & Admit Cards Generator"
          subtitle="Generate bulk A4 printable Student ID cards and Examination Admit cards using saved photos."
        />
        <div className="grid md:grid-cols-2 gap-5">
          <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
            <div className="h-10 w-10 rounded-xl bg-blue-50 text-blue-700 flex items-center justify-center"><IdCard className="h-5 w-5" /></div>
            <div>
              <h3 className="text-base font-bold font-display text-slate-900">Bulk Student ID Cards (A4)</h3>
              <p className="text-xs text-slate-500 mt-1">Prints multiple cards per A4 sheet with complete school details (address, phone, email, code, PAN, stamp &amp; signature), photo, class, blood group, and guardian contact.</p>
            </div>
            <Field label="Select Class">
              <select value={classId} onChange={(e) => setClassId(e.target.value)} className={inputCls}>
                <option value="ALL">All Active Students</option>
                {data.classes.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
            </Field>
            <button type="button" disabled={data.students.length === 0} onClick={() => onPrint({ type: 'id_cards_bulk', classId })} className={btnPrimaryCls}>
              <Printer className="h-3.5 w-3.5" /> Preview &amp; Print ID Cards
            </button>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
            <div className="h-10 w-10 rounded-xl bg-sky-50 text-sky-700 flex items-center justify-center"><ScrollText className="h-5 w-5" /></div>
            <div>
              <h3 className="text-base font-bold font-display text-slate-900">Examination Admit Cards (A4)</h3>
              <p className="text-xs text-slate-500 mt-1">Class-wise bulk admit cards with full school header, student photo, roll/symbol number, exam dates, instructions, and signatures (no subject list).</p>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Examination">
                <select value={examId} onChange={(e) => setExamId(e.target.value)} className={inputCls}>
                  <option value="">Select exam</option>
                  {data.examinations.map((e) => <option key={e.id} value={e.id}>{e.name}</option>)}
                </select>
              </Field>
              <Field label="Class">
                <select value={classId} onChange={(e) => setClassId(e.target.value)} className={inputCls}>
                  {data.classes.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                </select>
              </Field>
            </div>
            <button type="button" disabled={!examId || data.students.length === 0} onClick={() => onPrint({ type: 'admit_cards_bulk', examinationId: examId, classId: classId === 'ALL' ? data.classes[0]?.id : classId })} className={btnPrimaryCls}>
              <Printer className="h-3.5 w-3.5" /> Preview &amp; Print Admit Cards
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <PageHeader
        title="Transfer Certificate (TC) & Certificates"
        subtitle="Immutable issued register with automatic numbering, duplicate watermarks, and reason-tracked cancellations."
        actions={
          <button type="button" onClick={() => setIssueOpen(true)} className={btnPrimaryCls} disabled={data.students.length === 0}>
            <Plus className="h-3.5 w-3.5" /> Issue TC / Certificate
          </button>
        }
      />

      {error && <div className="bg-rose-50 border border-rose-200 text-rose-800 text-xs px-4 py-2.5 rounded-xl">{error}</div>}

      {data.certificates.length === 0 ? (
        <EmptyState icon={<ScrollText className="h-6 w-6" />} title="No certificates issued yet" description="Issue Transfer Certificates (TC), Character, Study, Bonafide, or Achievement certificates." action={data.students.length > 0 ? <button type="button" onClick={() => setIssueOpen(true)} className={btnPrimaryCls}>Issue First Certificate</button> : undefined} />
      ) : (
        <div className="bg-white border border-slate-200/90 rounded-xl overflow-hidden">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 border-b border-slate-200 text-xs text-slate-500">
              <tr><th className="px-4 py-3 text-left">Number</th><th className="px-3 py-3 text-left">Type</th><th className="px-3 py-3 text-left">Student</th><th className="px-3 py-3 text-left">Issued (BS)</th><th className="px-3 py-3 text-left">Status</th><th className="px-4 py-3 text-right">Actions</th></tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {data.certificates.map((c) => (
                <tr key={c.id} className="hover:bg-slate-50/70">
                  <td className="px-4 py-2.5 font-mono text-xs">{c.certificateNumber} {c.isDuplicate && <span className="text-[11px] text-amber-700 font-semibold">(DUP)</span>}</td>
                  <td className="px-3 py-2.5 font-semibold text-xs">{c.certificateType}</td>
                  <td className="px-3 py-2.5 font-medium">{studentName(c.studentId)}</td>
                  <td className="px-3 py-2.5 font-mono text-xs text-slate-600">{c.issueDateBs} BS</td>
                  <td className="px-3 py-2.5"><StatusText status={c.status} /></td>
                  <td className="px-4 py-2.5 text-right space-x-1 whitespace-nowrap">
                    <button type="button" onClick={() => onPrint({ type: c.certificateType === 'TC' ? 'tc' : 'certificate', id: c.id })} className={btnSecondaryCls}><Printer className="h-3.5 w-3.5" /> Reprint A4</button>
                    {c.status !== 'Cancelled' && (
                      <button type="button" onClick={() => setCancelTarget(c.id)} className="p-1.5 text-rose-600 hover:bg-rose-50 rounded-lg inline-flex" title="Cancel with Reason"><Ban className="h-4 w-4" /></button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <Modal open={issueOpen} title="Issue TC or Official Certificate" onClose={() => setIssueOpen(false)} size="md">
        <form onSubmit={issueCert} className="space-y-4">
          <Field label="Certificate Type">
            <select className={inputCls} value={form.certificateType} onChange={(e) => setForm({ ...form, certificateType: e.target.value })}>
              <option value="TC">Transfer Certificate (TC)</option>
              <option value="Character">Character Certificate</option>
              <option value="Study">Study Certificate</option>
              <option value="Bonafide">Bonafide Certificate</option>
              <option value="Achievement">Academic Achievement Certificate</option>
              <option value="Participation">Participation Certificate</option>
            </select>
          </Field>
          <Field label="Student" required>
            <select required className={inputCls} value={form.studentId} onChange={(e) => setForm({ ...form, studentId: e.target.value })}>
              {data.students.map((s) => <option key={s.id} value={s.id}>{s.fullName} ({s.studentCode})</option>)}
            </select>
          </Field>
          {form.certificateType === 'TC' ? (
            <>
              <Field label="Conduct / Character"><input className={inputCls} value={form.conduct} onChange={(e) => setForm({ ...form, conduct: e.target.value })} /></Field>
              <Field label="Reason for Leaving"><input className={inputCls} value={form.reason} onChange={(e) => setForm({ ...form, reason: e.target.value })} /></Field>
              <Field label="Last Examination Attended"><input className={inputCls} value={form.lastExam} onChange={(e) => setForm({ ...form, lastExam: e.target.value })} placeholder="e.g. Annual Exam 2083" /></Field>
              <label className="flex items-center gap-2 text-xs text-slate-700"><input type="checkbox" checked={form.markStudentTransferred} onChange={(e) => setForm({ ...form, markStudentTransferred: e.target.checked })} /> Update student status to Transferred (preserves all academic &amp; fee history)</label>
            </>
          ) : (
            <Field label="Certificate Body Remarks"><textarea rows={3} className={inputCls} value={form.remarks} onChange={(e) => setForm({ ...form, remarks: e.target.value })} placeholder="Optional custom wording..." /></Field>
          )}
          <label className="flex items-center gap-2 text-xs text-slate-700"><input type="checkbox" checked={form.isDuplicate} onChange={(e) => setForm({ ...form, isDuplicate: e.target.checked })} /> Mark as Duplicate copy</label>
          <div className="flex justify-end gap-2"><button type="button" onClick={() => setIssueOpen(false)} className={btnSecondaryCls}>Cancel</button><button type="submit" className={btnPrimaryCls}>Issue &amp; Print A4</button></div>
        </form>
      </Modal>

      <Modal open={Boolean(cancelTarget)} title="Cancel Issued Certificate" onClose={() => setCancelTarget(null)} size="md">
        <div className="space-y-4">
          <p className="text-xs text-slate-600">Issued records are permanently retained for audit integrity. Enter a cancellation reason to mark this certificate as CANCELLED.</p>
          <Field label="Cancellation Reason" required><input className={inputCls} value={cancelReason} onChange={(e) => setCancelReason(e.target.value)} /></Field>
          <div className="flex justify-end gap-2"><button type="button" onClick={() => setCancelTarget(null)} className={btnSecondaryCls}>Close</button><button type="button" onClick={confirmCancel} className="px-4 py-2 text-xs font-semibold text-white bg-rose-600 rounded-lg">Confirm Cancel</button></div>
        </div>
      </Modal>
    </div>
  );
}
