import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Plus,
  Search,
  Upload,
  IdCard,
  FileText,
  ArrowUpRight,
  Users,
  ScrollText,
  Handshake,
  Link2,
  CheckCircle2,
  AlertCircle,
  Save,
  X,
} from 'lucide-react';
import * as XLSX from 'xlsx';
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
import { adToBs, bsToAd, currentBsYear, formatNPR, NEPAL_PROVINCES } from '../../lib/bsDate.ts';
import type { ApiStudent, BootstrapData, PrintDocumentRequest } from '../../types.ts';

const MAX_SIBLINGS = 5;

function normalizePhone(phone: string): string {
  return (phone || '').replace(/\D/g, '').slice(-10);
}

function getStudentSiblings(student: ApiStudent, all: ApiStudent[]): ApiStudent[] {
  const explicitIds = new Set(student.siblingIds || []);
  const phone = normalizePhone(student.guardianPhone);
  return all.filter((other) => {
    if (other.id === student.id) return false;
    if (explicitIds.has(other.id)) return true;
    const otherExplicit = other.siblingIds || [];
    if (otherExplicit.includes(student.id)) return true;
    if (phone.length >= 7 && normalizePhone(other.guardianPhone) === phone) return true;
    return false;
  });
}

function getSiblingLabel(
  student: ApiStudent,
  sibling: ApiStudent,
  classes: BootstrapData['classes'],
): string {
  const stClass = classes.find((c) => c.id === student.classId)?.order ?? 0;
  const sibClass = classes.find((c) => c.id === sibling.classId)?.order ?? 0;
  const sibMale = sibling.gender === 'Male';
  const sibFemale = sibling.gender === 'Female';
  if (sibClass > stClass || (sibClass === stClass && sibling.dobAd && student.dobAd && sibling.dobAd < student.dobAd)) {
    return sibMale ? 'Dai (Elder Brother)' : sibFemale ? 'Didi (Elder Sister)' : 'Elder Sibling';
  }
  if (sibClass < stClass || (sibClass === stClass && sibling.dobAd && student.dobAd && sibling.dobAd > student.dobAd)) {
    return sibMale ? 'Bhai (Younger Brother)' : sibFemale ? 'Bahini (Younger Sister)' : 'Younger Sibling';
  }
  return sibMale ? 'Brother' : sibFemale ? 'Sister' : 'Sibling';
}

export function StudentsModule({
  data,
  mode = 'students',
  onRefresh,
  onPrint,
}: {
  data: BootstrapData;
  mode?: 'students' | 'admissions';
  onRefresh: () => Promise<void>;
  onPrint: (req: PrintDocumentRequest) => void;
}) {
  const [search, setSearch] = useState('');
  const [classFilter, setClassFilter] = useState('ALL');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [addOpen, setAddOpen] = useState(mode === 'admissions');
  const [selectedStudent, setSelectedStudent] = useState<ApiStudent | null>(null);
  const [profileTab, setProfileTab] = useState<'info' | 'deal' | 'fees' | 'attendance' | 'results'>('info');
  const [promoteOpen, setPromoteOpen] = useState(false);
  const [checkedIds, setCheckedIds] = useState<string[]>([]);
  const [targetClassId, setTargetClassId] = useState(data.classes[0]?.id || '');
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState('');
  const [error, setError] = useState('');
  const importRef = useRef<HTMLInputElement>(null);

  // Sibling linking state inside profile modal & new admission modal
  const [siblingDraftIds, setSiblingDraftIds] = useState<string[]>([]);
  const [siblingDraftNote, setSiblingDraftNote] = useState('');
  const [siblingPickId, setSiblingPickId] = useState('');
  const [admissionSiblingPickId, setAdmissionSiblingPickId] = useState('');

  // Yearly guardian deal state inside profile modal
  const [dealForm, setDealForm] = useState({
    academicYear: data.academicYears[0]?.name || currentBsYear(),
    agreedAmount: '',
    notes: '',
    firstTermPct: '25',
    secondTermPct: '50',
    thirdTermPct: '75',
    finalPct: '100',
  });

  const [form, setForm] = useState({
    fullName: '',
    gender: 'Male' as 'Male' | 'Female' | 'Other',
    dobAd: '2016-05-12',
    dobBs: adToBs('2016-05-12'),
    bloodGroup: '',
    photoUrl: '',
    province: data.school.province || 'Bagmati Province',
    district: data.school.district || 'Kathmandu',
    municipality: '',
    address: '',
    fatherName: '',
    motherName: '',
    guardianName: '',
    guardianPhone: '',
    guardianEmail: '',
    previousSchool: '',
    classId: data.classes[0]?.id || '',
    sectionId: '',
    siblingIds: [] as string[],
    siblingRelationNote: '',
    yearlyGuardianDealAmount: '',
    yearlyGuardianDealNotes: '',
    openingDueAmount: '',
    openingDueNote: '',
    autoInvoice: true,
  });

  // Sync selectedStudent when data refreshes
  useEffect(() => {
    if (!selectedStudent) return;
    const latest = data.students.find((s) => s.id === selectedStudent.id);
    if (latest) setSelectedStudent(latest);
  }, [data.students]);

  useEffect(() => {
    if (!selectedStudent) return;
    setSiblingDraftIds(selectedStudent.siblingIds || []);
    setSiblingDraftNote(selectedStudent.siblingRelationNote || '');
    setSiblingPickId('');
    const d = selectedStudent.yearlyGuardianDeal;
    setDealForm({
      academicYear: d?.academicYear || data.academicYears[0]?.name || currentBsYear(),
      agreedAmount: d ? String(d.agreedAmount) : '',
      notes: d?.notes || '',
      firstTermPct: String(d?.examMilestones.firstTermPct ?? 25),
      secondTermPct: String(d?.examMilestones.secondTermPct ?? 50),
      thirdTermPct: String(d?.examMilestones.thirdTermPct ?? 75),
      finalPct: String(d?.examMilestones.finalPct ?? 100),
    });
  }, [selectedStudent?.id, selectedStudent?.updatedAt]);

  const filtered = useMemo(() => {
    return data.students.filter((s) => {
      if (classFilter !== 'ALL' && s.classId !== classFilter) return false;
      if (statusFilter !== 'ALL' && s.status !== statusFilter) return false;
      if (search.trim()) {
        const q = search.toLowerCase();
        return (
          s.fullName.toLowerCase().includes(q) ||
          s.studentCode.toLowerCase().includes(q) ||
          s.guardianPhone.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [data.students, classFilter, statusFilter, search]);

  const className = (id: string) => data.classes.find((c) => c.id === id)?.name || '-';

  const exportRows = filtered.map((s) => {
    const sibs = getStudentSiblings(s, data.students);
    return {
      StudentID: s.studentCode,
      AdmissionNo: s.admissionNumber,
      Roll: s.rollNumber,
      FullName: s.fullName,
      Class: className(s.classId),
      Gender: s.gender,
      DOB_BS: s.dobBs,
      DOB_AD: s.dobAd,
      Guardian: s.guardianName,
      Phone: s.guardianPhone,
      Siblings: sibs.map((x) => `${x.fullName} (${className(x.classId)})`).join('; '),
      YearlyDeal_NPR: s.yearlyGuardianDeal?.agreedAmount || 0,
      Balance_NPR: s.balance,
      Status: s.status,
    };
  });

  const selectedClassFees = useMemo(() => {
    if (!form.classId) return [];
    return data.feeStructures
      .filter((fs) => fs.classId === form.classId && fs.amount > 0)
      .map((fs) => {
        const cat = data.feeCategories.find((c) => c.id === fs.categoryId);
        return {
          id: fs.id,
          name: cat?.name || fs.categoryId,
          frequency: cat?.frequency || 'Monthly',
          amount: Number(fs.amount || 0),
        };
      });
  }, [data.feeStructures, data.feeCategories, form.classId]);

  const classFeeSubtotal = form.autoInvoice
    ? selectedClassFees.reduce((sum, item) => sum + item.amount, 0)
    : 0;
  const openingDueNumeric = Math.max(0, Number(form.openingDueAmount || 0));
  const totalInitialDuePreview = classFeeSubtotal + openingDueNumeric;

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      const payload = {
        ...form,
        yearlyGuardianDealAmount: form.yearlyGuardianDealAmount ? Number(form.yearlyGuardianDealAmount) : undefined,
        openingDueAmount: openingDueNumeric,
        openingDueNote: form.openingDueNote,
      };
      const res = await apiRequest<{
        student: ApiStudent;
        initialInvoice: { invoiceNumber: string; totalAmount: number } | null;
        openingDueInvoice: { invoiceNumber: string; totalAmount: number } | null;
      }>('/api/students', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      setAddOpen(false);
      const totalDue = Number(res.student.balance || 0);
      if (totalDue > 0) {
        setToast(
          `Registered ${res.student.fullName} (${res.student.studentCode}) — Total Initial Due: ${formatNPR(totalDue)}.`,
        );
      } else {
        setToast(`Registered ${res.student.fullName} (${res.student.studentCode}).`);
      }
      setForm({
        ...form,
        fullName: '',
        photoUrl: '',
        fatherName: '',
        motherName: '',
        guardianName: '',
        guardianPhone: '',
        previousSchool: '',
        address: '',
        siblingIds: [],
        siblingRelationNote: '',
        yearlyGuardianDealAmount: '',
        yearlyGuardianDealNotes: '',
        openingDueAmount: '',
        openingDueNote: '',
      });
      setAdmissionSiblingPickId('');
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to admit student.');
    } finally {
      setBusy(false);
    }
  }

  async function handleBulkFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!data.classes.length) { setError('Create a class first.'); return; }
    setBusy(true);
    setError('');
    try {
      const buf = await file.arrayBuffer();
      const wb = XLSX.read(buf);
      const ws = wb.Sheets[wb.SheetNames[0]];
      const rows = XLSX.utils.sheet_to_json(ws);
      const destClass = classFilter !== 'ALL' ? classFilter : data.classes[0].id;
      const res = await apiRequest<{ created: number; errors: string[] }>('/api/students/bulk-import', {
        method: 'POST',
        body: JSON.stringify({ rows, classId: destClass }),
      });
      setToast(`Imported ${res.created} students.${res.errors.length ? ` ${res.errors.length} rows skipped.` : ''}`);
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Bulk import failed.');
    } finally {
      setBusy(false);
      if (importRef.current) importRef.current.value = '';
    }
  }

  async function handlePromote() {
    if (!checkedIds.length || !targetClassId) return;
    setBusy(true);
    try {
      const res = await apiRequest<{ promoted: number }>('/api/students/promote', {
        method: 'POST',
        body: JSON.stringify({ studentIds: checkedIds, targetClassId }),
      });
      setToast(`Promoted ${res.promoted} students to ${className(targetClassId)}.`);
      setCheckedIds([]);
      setPromoteOpen(false);
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Promotion failed.');
    } finally {
      setBusy(false);
    }
  }

  async function handleUpdatePhoto(studentId: string, url: string) {
    await apiRequest(`/api/students/${studentId}`, {
      method: 'PUT',
      body: JSON.stringify({ photoUrl: url }),
    });
    await onRefresh();
    if (selectedStudent && selectedStudent.id === studentId) {
      setSelectedStudent({ ...selectedStudent, photoUrl: url });
    }
  }

  async function saveSiblings() {
    if (!selectedStudent) return;
    setBusy(true);
    setError('');
    try {
      const updated = await apiRequest<ApiStudent>(`/api/students/${selectedStudent.id}/siblings`, {
        method: 'PUT',
        body: JSON.stringify({
          siblingIds: siblingDraftIds,
          siblingRelationNote: siblingDraftNote,
        }),
      });
      setSelectedStudent(updated);
      setToast(`Updated brother/sister links for ${selectedStudent.fullName}.`);
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save sibling links.');
    } finally {
      setBusy(false);
    }
  }

  async function saveGuardianDeal(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedStudent) return;
    setBusy(true);
    setError('');
    try {
      const updated = await apiRequest<ApiStudent>(`/api/students/${selectedStudent.id}/guardian-deal`, {
        method: 'PUT',
        body: JSON.stringify({
          academicYear: dealForm.academicYear,
          agreedAmount: Number(dealForm.agreedAmount || 0),
          notes: dealForm.notes,
          examMilestones: {
            firstTermPct: Number(dealForm.firstTermPct || 25),
            secondTermPct: Number(dealForm.secondTermPct || 50),
            thirdTermPct: Number(dealForm.thirdTermPct || 75),
            finalPct: Number(dealForm.finalPct || 100),
          },
        }),
      });
      setSelectedStudent(updated);
      setToast(`Saved yearly guardian deal for ${selectedStudent.fullName}.`);
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save guardian deal.');
    } finally {
      setBusy(false);
    }
  }

  const paidForStudent = (studentId: string) =>
    data.feePayments.filter((p) => p.studentId === studentId && !p.isRefund).reduce((sum, p) => sum + p.amount, 0);

  return (
    <div className="space-y-5">
      <PageHeader
        title={mode === 'admissions' ? 'Student Admissions' : 'Students Directory'}
        subtitle="Manage student profiles, brother/sister links, yearly guardian deals, photos, bulk import, promotions, and ID cards."
        actions={
          <>
            <input ref={importRef} type="file" accept=".xlsx,.xls,.csv" onChange={handleBulkFile} className="hidden" />
            <button type="button" onClick={() => importRef.current?.click()} className={btnSecondaryCls}>
              <Upload className="h-3.5 w-3.5" />
              Import Excel/CSV
            </button>
            <ExportButtons filename="schoolos-students" rows={exportRows} />
            {checkedIds.length > 0 && (
              <button type="button" onClick={() => setPromoteOpen(true)} className={btnSecondaryCls}>
                <ArrowUpRight className="h-3.5 w-3.5" />
                Promote ({checkedIds.length})
              </button>
            )}
            <button type="button" onClick={() => setAddOpen(true)} className={btnPrimaryCls} disabled={data.classes.length === 0}>
              <Plus className="h-3.5 w-3.5" />
              New Admission
            </button>
          </>
        }
      />

      {toast && (
        <div className="bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs px-4 py-2.5 rounded-xl flex items-center justify-between">
          <span>{toast}</span>
          <button type="button" onClick={() => setToast('')} className="font-semibold hover:underline">Dismiss</button>
        </div>
      )}
      {error && (
        <div className="bg-rose-50 border border-rose-200 text-rose-800 text-xs px-4 py-2.5 rounded-xl">{error}</div>
      )}

      {/* Filters */}
      <div className="bg-white border border-slate-200/90 rounded-xl p-3.5 flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by student name, ID, or guardian phone..."
            className={`${inputCls} pl-9`}
          />
        </div>
        <select value={classFilter} onChange={(e) => setClassFilter(e.target.value)} className={`${inputCls} sm:w-44`}>
          <option value="ALL">All Classes</option>
          {data.classes.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
        <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className={`${inputCls} sm:w-36`}>
          <option value="ALL">All Statuses</option>
          <option>Active</option>
          <option>Inactive</option>
          <option>Transferred</option>
          <option>Graduated</option>
          <option>Withdrawn</option>
        </select>
      </div>

      {filtered.length === 0 ? (
        <EmptyState
          icon={<Users className="h-6 w-6" />}
          title="No students found"
          description={data.classes.length === 0 ? 'Add classes in Academics first, then register students.' : 'Register your first student or import a CSV/Excel roster.'}
          action={
            data.classes.length > 0 ? (
              <button type="button" onClick={() => setAddOpen(true)} className={btnPrimaryCls}>
                <Plus className="h-3.5 w-3.5" />
                Admit First Student
              </button>
            ) : undefined
          }
        />
      ) : (
        <div className="bg-white border border-slate-200/90 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 border-b border-slate-200 text-xs text-slate-500">
                <tr>
                  <th className="w-10 px-4 py-3 text-left">
                    <input
                      type="checkbox"
                      checked={checkedIds.length === filtered.length && filtered.length > 0}
                      onChange={(e) => setCheckedIds(e.target.checked ? filtered.map((s) => s.id) : [])}
                    />
                  </th>
                  <th className="px-3 py-3 text-left font-medium">Student &amp; Siblings</th>
                  <th className="px-3 py-3 text-left font-medium">Student ID</th>
                  <th className="px-3 py-3 text-left font-medium">Class</th>
                  <th className="px-3 py-3 text-left font-medium">Guardian</th>
                  <th className="px-3 py-3 text-right font-medium">Yearly Deal</th>
                  <th className="px-3 py-3 text-right font-medium">Fee Balance</th>
                  <th className="px-3 py-3 text-left font-medium">Status</th>
                  <th className="px-4 py-3 text-right font-medium">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.map((s) => {
                  const sibs = getStudentSiblings(s, data.students);
                  return (
                    <tr key={s.id} className="hover:bg-slate-50/70">
                      <td className="px-4 py-2.5">
                        <input
                          type="checkbox"
                          checked={checkedIds.includes(s.id)}
                          onChange={(e) =>
                            setCheckedIds((prev) =>
                              e.target.checked ? [...prev, s.id] : prev.filter((id) => id !== s.id),
                            )
                          }
                        />
                      </td>
                      <td className="px-3 py-2.5">
                        <button
                          type="button"
                          onClick={() => { setSelectedStudent(s); setProfileTab('info'); }}
                          className="flex items-center gap-2.5 text-left group"
                        >
                          {s.photoUrl ? (
                            <img src={s.photoUrl} alt={s.fullName} referrerPolicy="no-referrer" className="h-9 w-9 rounded-lg object-cover border border-slate-200 shrink-0" />
                          ) : (
                            <div className="h-9 w-9 rounded-lg bg-slate-100 text-slate-600 flex items-center justify-center text-xs font-bold shrink-0">
                              {s.fullName.slice(0, 2).toUpperCase()}
                            </div>
                          )}
                          <div className="min-w-0">
                            <p className="font-semibold text-slate-900 group-hover:text-[var(--school-primary)] truncate">{s.fullName}</p>
                            <p className="text-xs text-slate-500">Roll {s.rollNumber} · {s.gender}</p>
                            {sibs.length > 0 && (
                              <p className="text-[11px] text-blue-700 font-medium truncate">
                                Sibling: {sibs.map((x) => `${x.fullName} (${className(x.classId)})`).join(', ')}
                              </p>
                            )}
                          </div>
                        </button>
                      </td>
                      <td className="px-3 py-2.5 font-mono text-xs text-slate-600">{s.studentCode}</td>
                      <td className="px-3 py-2.5 text-slate-700">{className(s.classId)}</td>
                      <td className="px-3 py-2.5">
                        <p className="text-xs font-medium text-slate-800">{s.guardianName || '-'}</p>
                        <p className="text-xs text-slate-500 tabular-nums">{s.guardianPhone || '-'}</p>
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono text-xs tabular-nums text-slate-700">
                        {s.yearlyGuardianDeal?.agreedAmount ? formatNPR(s.yearlyGuardianDeal.agreedAmount) : '-'}
                      </td>
                      <td className={`px-3 py-2.5 text-right font-mono text-xs font-semibold tabular-nums ${s.balance > 0 ? 'text-rose-700' : 'text-emerald-700'}`}>
                        {formatNPR(s.balance)}
                      </td>
                      <td className="px-3 py-2.5"><StatusText status={s.status} /></td>
                      <td className="px-4 py-2.5 text-right whitespace-nowrap space-x-1">
                        <button
                          type="button"
                          title="Print ID Card"
                          onClick={() => onPrint({ type: 'id_card', studentId: s.id })}
                          className="p-1.5 text-slate-500 hover:text-[var(--school-primary)] hover:bg-blue-50 rounded-lg inline-flex"
                        >
                          <IdCard className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          title="Fee Statement"
                          onClick={() => onPrint({ type: 'statement', studentId: s.id })}
                          className="p-1.5 text-slate-500 hover:text-[var(--school-primary)] hover:bg-blue-50 rounded-lg inline-flex"
                        >
                          <FileText className="h-4 w-4" />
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

      {/* New Admission Modal */}
      <Modal open={addOpen} title="New Student Admission" onClose={() => setAddOpen(false)} size="xl">
        <form onSubmit={handleCreate} className="space-y-5">
          <div className="grid sm:grid-cols-3 gap-4">
            <div className="sm:col-span-2">
              <Field label="Student Full Name" required>
                <input required className={inputCls} value={form.fullName} onChange={(e) => setForm({ ...form, fullName: e.target.value })} placeholder="Full legal name" />
              </Field>
            </div>
            <Field label="Gender">
              <select className={inputCls} value={form.gender} onChange={(e) => setForm({ ...form, gender: e.target.value as 'Male' | 'Female' | 'Other' })}>
                <option>Male</option>
                <option>Female</option>
                <option>Other</option>
              </select>
            </Field>
            <Field label="Class" required>
              <select required className={inputCls} value={form.classId} onChange={(e) => setForm({ ...form, classId: e.target.value })}>
                {data.classes.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
            </Field>
            <Field label="Date of Birth (AD)">
              <input
                type="date"
                className={inputCls}
                value={form.dobAd}
                onChange={(e) => setForm({ ...form, dobAd: e.target.value, dobBs: adToBs(e.target.value) })}
              />
            </Field>
            <Field label="Date of Birth (BS)">
              <input
                className={`${inputCls} font-mono`}
                value={form.dobBs}
                placeholder="2073-01-29"
                onChange={(e) => setForm({ ...form, dobBs: e.target.value, dobAd: bsToAd(e.target.value) || form.dobAd })}
              />
            </Field>
            <Field label="Blood Group">
              <select className={inputCls} value={form.bloodGroup} onChange={(e) => setForm({ ...form, bloodGroup: e.target.value })}>
                <option value="">Optional</option>
                {['A+', 'A-', 'B+', 'B-', 'O+', 'O-', 'AB+', 'AB-'].map((bg) => <option key={bg}>{bg}</option>)}
              </select>
            </Field>
            <Field label="Province">
              <select className={inputCls} value={form.province} onChange={(e) => setForm({ ...form, province: e.target.value })}>
                {NEPAL_PROVINCES.map((p) => <option key={p}>{p}</option>)}
              </select>
            </Field>
            <Field label="District">
              <input className={inputCls} value={form.district} onChange={(e) => setForm({ ...form, district: e.target.value })} />
            </Field>
            <div className="sm:col-span-2">
              <Field label="Full Address">
                <input className={inputCls} value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} placeholder="Municipality, Ward, Tole" />
              </Field>
            </div>
            <Field label="Previous School">
              <input className={inputCls} value={form.previousSchool} onChange={(e) => setForm({ ...form, previousSchool: e.target.value })} />
            </Field>
          </div>

          <div className="pt-4 border-t border-slate-100 grid sm:grid-cols-3 gap-4">
            <Field label="Father's Name">
              <input className={inputCls} value={form.fatherName} onChange={(e) => setForm({ ...form, fatherName: e.target.value })} />
            </Field>
            <Field label="Mother's Name">
              <input className={inputCls} value={form.motherName} onChange={(e) => setForm({ ...form, motherName: e.target.value })} />
            </Field>
            <Field label="Guardian Phone" required>
              <input required className={inputCls} value={form.guardianPhone} onChange={(e) => setForm({ ...form, guardianPhone: e.target.value })} placeholder="98XXXXXXXX" />
            </Field>
          </div>

          {/* Optional Sibling Links (Up to 5) & Yearly Guardian Deal on Admission */}
          <div className="pt-4 border-t border-slate-100 space-y-4">
            <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
                  <Link2 className="h-3.5 w-3.5 text-[var(--school-primary)]" />
                  Brothers / Sisters (Optional — Up to {MAX_SIBLINGS})
                </span>
                <span className="text-[11px] font-semibold text-slate-600 tabular-nums">
                  {form.siblingIds.length} / {MAX_SIBLINGS} added
                </span>
              </div>

              {form.siblingIds.length > 0 && (
                <div className="flex flex-wrap gap-2">
                  {form.siblingIds.map((sid) => {
                    const sib = data.students.find((x) => x.id === sid);
                    if (!sib) return null;
                    return (
                      <div
                        key={sid}
                        className="inline-flex items-center gap-2 px-2.5 py-1.5 rounded-lg bg-white border border-blue-200 text-xs text-slate-800"
                      >
                        <span className="font-semibold">{sib.fullName}</span>
                        <span className="text-[11px] text-slate-500">
                          {className(sib.classId)} · {sib.studentCode}
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            setForm((prev) => ({
                              ...prev,
                              siblingIds: prev.siblingIds.filter((id) => id !== sid),
                            }))
                          }
                          className="text-slate-400 hover:text-rose-600"
                          aria-label={`Remove ${sib.fullName}`}
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}

              {form.siblingIds.length < MAX_SIBLINGS ? (
                <div className="flex flex-wrap gap-2">
                  <select
                    className={`${inputCls} flex-1 min-w-[200px]`}
                    value={admissionSiblingPickId}
                    onChange={(e) => {
                      const val = e.target.value;
                      if (!val) {
                        setAdmissionSiblingPickId('');
                        return;
                      }
                      if (form.siblingIds.length >= MAX_SIBLINGS) return;
                      setForm((prev) => ({
                        ...prev,
                        siblingIds: Array.from(new Set([...prev.siblingIds, val])).slice(0, MAX_SIBLINGS),
                      }));
                      setAdmissionSiblingPickId('');
                    }}
                  >
                    <option value="">Select brother or sister to add...</option>
                    {data.students
                      .filter((st) => !form.siblingIds.includes(st.id))
                      .map((st) => (
                        <option key={st.id} value={st.id}>
                          {st.fullName} ({className(st.classId)} · {st.studentCode})
                        </option>
                      ))}
                  </select>
                </div>
              ) : (
                <p className="text-[11px] text-amber-700 font-medium">
                  Maximum {MAX_SIBLINGS} brothers/sisters added. Remove one to choose another.
                </p>
              )}

              {(() => {
                const phone = normalizePhone(form.guardianPhone);
                if (phone.length < 7 || form.siblingIds.length >= MAX_SIBLINGS) return null;
                const matches = data.students.filter(
                  (st) => !form.siblingIds.includes(st.id) && normalizePhone(st.guardianPhone) === phone,
                );
                if (matches.length === 0) return null;
                return (
                  <div className="flex flex-wrap items-center gap-1.5 pt-1 text-[11px] text-blue-800">
                    <span className="font-medium">Same guardian phone found:</span>
                    {matches.map((m) => (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() =>
                          setForm((prev) => ({
                            ...prev,
                            siblingIds:
                              prev.siblingIds.length >= MAX_SIBLINGS
                                ? prev.siblingIds
                                : Array.from(new Set([...prev.siblingIds, m.id])).slice(0, MAX_SIBLINGS),
                          }))
                        }
                        className="px-2 py-0.5 rounded-md bg-blue-100 hover:bg-blue-200 text-blue-900 font-semibold"
                      >
                        + {m.fullName} ({className(m.classId)})
                      </button>
                    ))}
                  </div>
                );
              })()}
            </div>

            <div className="grid sm:grid-cols-2 gap-4">
              <Field label="Yearly Guardian Deal (NPR)">
                <input
                  type="number"
                  min="0"
                  className={`${inputCls} tabular-nums`}
                  placeholder="e.g. 36000"
                  value={form.yearlyGuardianDealAmount}
                  onChange={(e) => setForm({ ...form, yearlyGuardianDealAmount: e.target.value })}
                />
              </Field>
              <Field label="Deal Note">
                <input
                  className={inputCls}
                  placeholder="e.g. Pay per terminal exam"
                  value={form.yearlyGuardianDealNotes}
                  onChange={(e) => setForm({ ...form, yearlyGuardianDealNotes: e.target.value })}
                />
              </Field>
            </div>
          </div>

          {/* Previous / Opening Due & Live Fee Due Preview */}
          <div className="pt-4 border-t border-slate-100 space-y-3">
            <div className="grid sm:grid-cols-2 gap-4">
              <Field label="Previous / Opening Due (NPR)">
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  className={`${inputCls} font-mono tabular-nums`}
                  placeholder="0 (if no old due)"
                  value={form.openingDueAmount}
                  onChange={(e) => setForm({ ...form, openingDueAmount: e.target.value })}
                />
              </Field>
              <Field label="Opening Due Note">
                <input
                  className={inputCls}
                  placeholder="e.g. Last year pending balance"
                  value={form.openingDueNote}
                  onChange={(e) => setForm({ ...form, openingDueNote: e.target.value })}
                />
              </Field>
            </div>

            <div className="rounded-xl border border-slate-200 bg-slate-50/80 p-3.5 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-bold text-slate-800">
                  Initial Fee &amp; Due Preview — {className(form.classId)}
                </span>
                <span className={`font-mono text-sm font-bold tabular-nums ${totalInitialDuePreview > 0 ? 'text-rose-700' : 'text-emerald-700'}`}>
                  Total Initial Due: {formatNPR(totalInitialDuePreview)}
                </span>
              </div>

              {selectedClassFees.length === 0 ? (
                <p className="text-[11px] text-amber-700">
                  No class-wise fee configured for {className(form.classId)} yet. Set it in <strong>Fees → Fee Structures</strong>.
                </p>
              ) : (
                <div className="space-y-1 text-xs text-slate-600">
                  {form.autoInvoice ? (
                    <div className="grid sm:grid-cols-2 gap-x-4 gap-y-1">
                      {selectedClassFees.map((f) => (
                        <div key={f.id} className="flex items-center justify-between">
                          <span className="truncate">{f.name} <span className="text-[11px] text-slate-400">({f.frequency})</span></span>
                          <span className="font-mono tabular-nums text-slate-800">{formatNPR(f.amount)}</span>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p className="text-[11px] text-slate-500">Auto-generate class fee invoice is unchecked.</p>
                  )}
                  <div className="pt-1.5 mt-1.5 border-t border-slate-200 flex flex-wrap gap-x-6 gap-y-1 text-[11px]">
                    <span>Class Fees Subtotal: <strong className="font-mono text-slate-900">{formatNPR(classFeeSubtotal)}</strong></span>
                    <span>Previous / Opening Due: <strong className="font-mono text-slate-900">{formatNPR(openingDueNumeric)}</strong></span>
                  </div>
                </div>
              )}
            </div>
          </div>

          <div className="grid sm:grid-cols-2 gap-4 items-center pt-2">
            <FileUploadField label="Student Photo (Camera / Gallery)" value={form.photoUrl} category="student" onChange={(url) => setForm({ ...form, photoUrl: url })} />
            <label className="flex items-start gap-2.5 p-3 rounded-xl border border-slate-200 bg-slate-50 cursor-pointer">
              <input type="checkbox" checked={form.autoInvoice} onChange={(e) => setForm({ ...form, autoInvoice: e.target.checked })} className="mt-0.5" />
              <span className="text-xs text-slate-700">
                <strong>Auto-generate initial fee invoice</strong> using the configured fee structure for this class (prevents duplicate billing).
              </span>
            </label>
          </div>

          <div className="flex justify-end gap-2 pt-4 border-t border-slate-200">
            <button type="button" onClick={() => setAddOpen(false)} className={btnSecondaryCls}>Cancel</button>
            <button type="submit" disabled={busy} className={btnPrimaryCls}>{busy ? 'Saving...' : 'Complete Admission'}</button>
          </div>
        </form>
      </Modal>

      {/* Bulk Promotion Modal */}
      <Modal open={promoteOpen} title={`Promote ${checkedIds.length} Selected Students`} onClose={() => setPromoteOpen(false)} size="md">
        <div className="space-y-4">
          <Field label="Destination Class">
            <select value={targetClassId} onChange={(e) => setTargetClassId(e.target.value)} className={inputCls}>
              {data.classes.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </Field>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setPromoteOpen(false)} className={btnSecondaryCls}>Cancel</button>
            <button type="button" onClick={handlePromote} disabled={busy} className={btnPrimaryCls}>Promote Students</button>
          </div>
        </div>
      </Modal>

      {/* Student Profile Modal */}
      <Modal
        open={Boolean(selectedStudent)}
        title={selectedStudent ? `${selectedStudent.fullName} · ${selectedStudent.studentCode}` : ''}
        onClose={() => setSelectedStudent(null)}
        size="xl"
      >
        {selectedStudent && (() => {
          const siblings = getStudentSiblings(selectedStudent, data.students);
          const paid = paidForStudent(selectedStudent.id);
          const deal = selectedStudent.yearlyGuardianDeal;
          const milestones = deal
            ? [
                { label: 'First Terminal', pct: deal.examMilestones.firstTermPct },
                { label: 'Second Terminal', pct: deal.examMilestones.secondTermPct },
                { label: 'Third Terminal', pct: deal.examMilestones.thirdTermPct },
                { label: 'Final Examination', pct: deal.examMilestones.finalPct },
              ]
            : [];
          return (
            <div className="space-y-5">
              <div className="flex flex-col sm:flex-row gap-4 items-start sm:items-center justify-between pb-4 border-b border-slate-100">
                <div className="flex items-center gap-4">
                  {selectedStudent.photoUrl ? (
                    <img src={selectedStudent.photoUrl} alt={selectedStudent.fullName} referrerPolicy="no-referrer" className="h-20 w-20 rounded-xl object-cover border border-slate-200" />
                  ) : (
                    <div className="h-20 w-20 rounded-xl bg-slate-100 flex items-center justify-center text-xl font-bold text-slate-600">
                      {selectedStudent.fullName.slice(0, 2).toUpperCase()}
                    </div>
                  )}
                  <div>
                    <h3 className="text-lg font-bold text-slate-900">{selectedStudent.fullName}</h3>
                    <p className="text-xs text-slate-500">
                      {className(selectedStudent.classId)} · Roll {selectedStudent.rollNumber} · Adm {selectedStudent.admissionNumber}
                    </p>
                    <p className="text-xs mt-1">
                      <StatusText status={selectedStudent.status} /> · Balance: <strong className="font-mono">{formatNPR(selectedStudent.balance)}</strong>
                      {deal?.agreedAmount ? <> · Yearly Deal: <strong className="font-mono text-blue-700">{formatNPR(deal.agreedAmount)}</strong></> : null}
                    </p>
                  </div>
                </div>
                <div className="flex flex-wrap gap-2">
                  <button type="button" onClick={() => onPrint({ type: 'id_card', studentId: selectedStudent.id })} className={btnSecondaryCls}>
                    <IdCard className="h-3.5 w-3.5" /> ID Card
                  </button>
                  <button type="button" onClick={() => onPrint({ type: 'statement', studentId: selectedStudent.id })} className={btnSecondaryCls}>
                    <FileText className="h-3.5 w-3.5" /> Statement
                  </button>
                  <button type="button" onClick={() => onPrint({ type: 'tc', studentId: selectedStudent.id })} className={btnSecondaryCls}>
                    <ScrollText className="h-3.5 w-3.5" /> Preview TC
                  </button>
                </div>
              </div>

              <div className="flex flex-wrap gap-1 p-1 bg-slate-100 rounded-lg w-fit">
                {([
                  { id: 'info', label: 'Family & Siblings' },
                  { id: 'deal', label: 'Yearly Guardian Deal' },
                  { id: 'fees', label: 'Fees' },
                  { id: 'attendance', label: 'Attendance' },
                  { id: 'results', label: 'Results' },
                ] as const).map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setProfileTab(tab.id)}
                    className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors ${profileTab === tab.id ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'}`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>

              {profileTab === 'info' && (
                <div className="space-y-4">
                  <div className="grid sm:grid-cols-3 gap-3 text-sm">
                    <div className="p-3 bg-slate-50 rounded-lg"><p className="text-xs text-slate-500">DOB (BS / AD)</p><p className="font-medium mt-0.5 tabular-nums">{selectedStudent.dobBs || '-'} / {selectedStudent.dobAd || '-'}</p></div>
                    <div className="p-3 bg-slate-50 rounded-lg"><p className="text-xs text-slate-500">Blood Group</p><p className="font-medium mt-0.5">{selectedStudent.bloodGroup || '-'}</p></div>
                    <div className="p-3 bg-slate-50 rounded-lg"><p className="text-xs text-slate-500">Admission Date</p><p className="font-medium mt-0.5 tabular-nums">{selectedStudent.admissionDateBs} BS</p></div>
                    <div className="p-3 bg-slate-50 rounded-lg"><p className="text-xs text-slate-500">Father's Name</p><p className="font-medium mt-0.5">{selectedStudent.fatherName || '-'}</p></div>
                    <div className="p-3 bg-slate-50 rounded-lg"><p className="text-xs text-slate-500">Mother's Name</p><p className="font-medium mt-0.5">{selectedStudent.motherName || '-'}</p></div>
                    <div className="p-3 bg-slate-50 rounded-lg"><p className="text-xs text-slate-500">Guardian Phone</p><p className="font-medium mt-0.5 tabular-nums">{selectedStudent.guardianPhone || '-'}</p></div>
                  </div>

                  {/* Brothers & Sisters (Siblings) Section */}
                  <div className="border border-slate-200 rounded-xl p-4 space-y-3 bg-white">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
                        <Link2 className="h-3.5 w-3.5 text-[var(--school-primary)]" />
                        Brothers &amp; Sisters (Dai / Didi / Bhai / Bahini)
                      </p>
                      <span className="text-[11px] font-semibold text-slate-600 tabular-nums">
                        {siblingDraftIds.length} / {MAX_SIBLINGS} manually linked
                      </span>
                    </div>

                    {siblings.length === 0 ? (
                      <p className="text-xs text-slate-500">No linked brothers or sisters found yet.</p>
                    ) : (
                      <div className="space-y-2">
                        {siblings.map((sib) => (
                          <div key={sib.id} className="flex flex-wrap items-center justify-between gap-2 p-2.5 bg-blue-50/60 border border-blue-100 rounded-lg text-xs">
                            <button
                              type="button"
                              onClick={() => setSelectedStudent(sib)}
                              className="text-left group"
                            >
                              <p className="font-semibold text-slate-900 group-hover:text-[var(--school-primary)]">
                                {sib.fullName} <span className="text-[11px] font-normal text-blue-700">· {getSiblingLabel(selectedStudent, sib, data.classes)}</span>
                              </p>
                              <p className="text-slate-600">
                                {className(sib.classId)} · Roll {sib.rollNumber} · ID <span className="font-mono">{sib.studentCode}</span> · Balance: <strong className="font-mono">{formatNPR(sib.balance)}</strong>
                              </p>
                            </button>
                            {siblingDraftIds.includes(sib.id) && (
                              <button
                                type="button"
                                onClick={() => setSiblingDraftIds((prev) => prev.filter((id) => id !== sib.id))}
                                className="text-[11px] text-rose-600 hover:underline font-medium"
                              >
                                Unlink
                              </button>
                            )}
                          </div>
                        ))}
                        <p className="text-[11px] text-slate-600 pt-1">
                          Combined Family Balance (incl. {selectedStudent.fullName}):{' '}
                          <strong className="font-mono text-slate-900">
                            {formatNPR(selectedStudent.balance + siblings.reduce((acc, s) => acc + s.balance, 0))}
                          </strong>
                        </p>
                      </div>
                    )}

                    {/* Show newly staged draft links not yet saved */}
                    {siblingDraftIds.some((id) => !siblings.some((s) => s.id === id)) && (
                      <div className="flex flex-wrap gap-2 pt-1">
                        {siblingDraftIds
                          .filter((id) => !siblings.some((s) => s.id === id))
                          .map((id) => {
                            const st = data.students.find((x) => x.id === id);
                            if (!st) return null;
                            return (
                              <span
                                key={id}
                                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-900"
                              >
                                <span>{st.fullName} ({className(st.classId)}) — unsaved</span>
                                <button
                                  type="button"
                                  onClick={() => setSiblingDraftIds((prev) => prev.filter((x) => x !== id))}
                                  className="text-amber-700 hover:text-rose-600"
                                >
                                  <X className="h-3 w-3" />
                                </button>
                              </span>
                            );
                          })}
                      </div>
                    )}

                    <div className="flex flex-wrap gap-2 pt-2 border-t border-slate-100 items-end">
                      <div className="flex-1 min-w-[200px]">
                        <select
                          value={siblingPickId}
                          disabled={siblingDraftIds.length >= MAX_SIBLINGS}
                          onChange={(e) => setSiblingPickId(e.target.value)}
                          className={inputCls}
                        >
                          <option value="">
                            {siblingDraftIds.length >= MAX_SIBLINGS
                              ? `Maximum ${MAX_SIBLINGS} brothers/sisters linked`
                              : 'Select brother/sister to link...'}
                          </option>
                          {data.students
                            .filter((x) => x.id !== selectedStudent.id && !siblingDraftIds.includes(x.id))
                            .map((x) => (
                              <option key={x.id} value={x.id}>
                                {x.fullName} ({className(x.classId)} · {x.studentCode})
                              </option>
                            ))}
                        </select>
                      </div>
                      <button
                        type="button"
                        disabled={!siblingPickId || siblingDraftIds.length >= MAX_SIBLINGS}
                        onClick={() => {
                          if (!siblingPickId || siblingDraftIds.length >= MAX_SIBLINGS) return;
                          setSiblingDraftIds((prev) =>
                            Array.from(new Set([...prev, siblingPickId])).slice(0, MAX_SIBLINGS),
                          );
                          setSiblingPickId('');
                        }}
                        className={btnSecondaryCls}
                      >
                        + Add Link
                      </button>
                      <button type="button" disabled={busy} onClick={() => void saveSiblings()} className={btnPrimaryCls}>
                        <Save className="h-3.5 w-3.5" /> Save Siblings
                      </button>
                    </div>
                  </div>

                  <FileUploadField
                    label="Update Student Photo"
                    value={selectedStudent.photoUrl}
                    category="student"
                    onChange={(url) => handleUpdatePhoto(selectedStudent.id, url)}
                    compact
                  />
                </div>
              )}

              {profileTab === 'deal' && (
                <div className="space-y-4">
                  <div className="border border-slate-200 rounded-xl p-4 bg-white space-y-3">
                    <div className="flex items-center justify-between">
                      <h4 className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
                        <Handshake className="h-4 w-4 text-[var(--school-primary)]" />
                        Yearly Guardian Deal Based on Examinations
                      </h4>
                      <span className="text-xs font-mono font-semibold text-emerald-700">Paid: {formatNPR(paid)}</span>
                    </div>
                    <form onSubmit={saveGuardianDeal} className="space-y-3">
                      <div className="grid sm:grid-cols-3 gap-3">
                        <Field label="Academic Year">
                          <input className={inputCls} value={dealForm.academicYear} onChange={(e) => setDealForm({ ...dealForm, academicYear: e.target.value })} />
                        </Field>
                        <Field label="Agreed Yearly Deal (NPR)" required>
                          <input type="number" min="0" required className={`${inputCls} font-mono`} value={dealForm.agreedAmount} onChange={(e) => setDealForm({ ...dealForm, agreedAmount: e.target.value })} />
                        </Field>
                        <Field label="Agreement Note">
                          <input className={inputCls} placeholder="e.g. Discount agreed with father" value={dealForm.notes} onChange={(e) => setDealForm({ ...dealForm, notes: e.target.value })} />
                        </Field>
                      </div>
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-1">
                        <Field label="1st Term Due (%)"><input type="number" min="0" max="100" className={`${inputCls} font-mono`} value={dealForm.firstTermPct} onChange={(e) => setDealForm({ ...dealForm, firstTermPct: e.target.value })} /></Field>
                        <Field label="2nd Term Due (%)"><input type="number" min="0" max="100" className={`${inputCls} font-mono`} value={dealForm.secondTermPct} onChange={(e) => setDealForm({ ...dealForm, secondTermPct: e.target.value })} /></Field>
                        <Field label="3rd Term Due (%)"><input type="number" min="0" max="100" className={`${inputCls} font-mono`} value={dealForm.thirdTermPct} onChange={(e) => setDealForm({ ...dealForm, thirdTermPct: e.target.value })} /></Field>
                        <Field label="Final Exam Due (%)"><input type="number" min="0" max="100" className={`${inputCls} font-mono`} value={dealForm.finalPct} onChange={(e) => setDealForm({ ...dealForm, finalPct: e.target.value })} /></Field>
                      </div>
                      <div className="flex justify-end">
                        <button type="submit" disabled={busy} className={btnPrimaryCls}><Save className="h-3.5 w-3.5" />Save Yearly Deal</button>
                      </div>
                    </form>
                  </div>

                  {deal && deal.agreedAmount > 0 && (
                    <div className="grid sm:grid-cols-2 gap-3">
                      {milestones.map((m) => {
                        const target = Math.round((deal.agreedAmount * m.pct) / 100);
                        const cleared = paid >= target;
                        const remaining = Math.max(0, target - paid);
                        return (
                          <div key={m.label} className={`p-3.5 rounded-xl border ${cleared ? 'bg-emerald-50/70 border-emerald-200' : 'bg-amber-50/70 border-amber-200'}`}>
                            <div className="flex items-center justify-between">
                              <p className="text-xs font-bold text-slate-900">{m.label} ({m.pct}%)</p>
                              {cleared ? <CheckCircle2 className="h-4 w-4 text-emerald-600" /> : <AlertCircle className="h-4 w-4 text-amber-600" />}
                            </div>
                            <p className="text-xs text-slate-600 mt-1">
                              Expected by exam: <strong className="font-mono text-slate-900">{formatNPR(target)}</strong>
                            </p>
                            <p className={`text-xs font-semibold mt-0.5 ${cleared ? 'text-emerald-700' : 'text-amber-800'}`}>
                              {cleared ? 'Cleared for this exam' : `Remaining due: ${formatNPR(remaining)}`}
                            </p>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}

              {profileTab === 'fees' && (
                <div className="space-y-3">
                  <p className="text-xs font-semibold text-slate-500">Invoices</p>
                  {data.feeInvoices.filter((i) => i.studentId === selectedStudent.id).length === 0 ? (
                    <p className="text-sm text-slate-500">No invoices yet.</p>
                  ) : (
                    <table className="w-full text-xs">
                      <thead className="bg-slate-50 text-slate-500">
                        <tr><th className="p-2 text-left">Invoice</th><th className="p-2 text-left">Period</th><th className="p-2 text-right">Total</th><th className="p-2 text-right">Paid</th><th className="p-2 text-left">Status</th></tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {data.feeInvoices.filter((i) => i.studentId === selectedStudent.id).map((i) => (
                          <tr key={i.id}>
                            <td className="p-2 font-mono">{i.invoiceNumber}</td>
                            <td className="p-2">{i.billingPeriod}</td>
                            <td className="p-2 text-right font-mono">{formatNPR(i.totalAmount)}</td>
                            <td className="p-2 text-right font-mono">{formatNPR(i.paidAmount)}</td>
                            <td className="p-2"><StatusText status={i.status} /></td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  )}
                </div>
              )}

              {profileTab === 'attendance' && (
                <div className="space-y-2">
                  {data.attendance.filter((a) => a.entityType === 'student' && a.entityId === selectedStudent.id).length === 0 ? (
                    <p className="text-sm text-slate-500">No attendance history yet.</p>
                  ) : (
                    data.attendance.filter((a) => a.entityType === 'student' && a.entityId === selectedStudent.id).slice(0, 20).map((a) => (
                      <div key={a.id} className="flex justify-between py-1.5 border-b border-slate-100 text-xs">
                        <span className="font-mono">{a.dateBs} BS ({a.dateAd})</span>
                        <StatusText status={a.status} />
                      </div>
                    ))
                  )}
                </div>
              )}

              {profileTab === 'results' && (
                <div className="space-y-2">
                  {data.marks.filter((m) => m.studentId === selectedStudent.id).length === 0 ? (
                    <p className="text-sm text-slate-500">No marks recorded yet.</p>
                  ) : (
                    data.marks.filter((m) => m.studentId === selectedStudent.id).map((m) => {
                      const subj = data.subjects.find((s) => s.id === m.subjectId);
                      const exam = data.examinations.find((e) => e.id === m.examinationId);
                      return (
                        <div key={m.id} className="flex justify-between py-2 border-b border-slate-100 text-xs">
                          <span>{exam?.name || 'Exam'} · <strong>{subj?.name || 'Subject'}</strong></span>
                          <span className="font-mono">{m.totalObtained} / {subj?.fullMarks || 100} ({m.remarks})</span>
                        </div>
                      );
                    })
                  )}
                </div>
              )}
            </div>
          );
        })()}
      </Modal>
    </div>
  );
}
