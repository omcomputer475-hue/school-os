import React, { useEffect, useMemo, useState } from 'react';
import { CalendarCheck, Eye, Plus, Printer, Save } from 'lucide-react';
import {
  btnPrimaryCls,
  btnSecondaryCls,
  EmptyState,
  Field,
  inputCls,
  Modal,
  PageHeader,
  StatCard,
  StatusText,
} from '../ui/Primitives.tsx';
import { apiRequest } from '../../lib/api.ts';
import { adToBs, formatNPR, nebGradeFromPercentage, todayKathmanduAd } from '../../lib/bsDate.ts';
import { NepaliDatePicker } from '../NepaliDatePicker.tsx';
import { computeAutoExamSplit } from '../../lib/billingHelpers.ts';
import type { ApiExam, ApiExamConfig, ApiStudent, BootstrapData, PrintDocumentRequest } from '../../types.ts';

function getDealStatusForExam(student: ApiStudent, exam: ApiExam, paidTotal: number, examConfigs: ApiExamConfig[]) {
  const deal = student.yearlyGuardianDeal;
  if (!deal || deal.agreedAmount <= 0) return null;
  const splits = computeAutoExamSplit(deal.agreedAmount, examConfigs);
  const idx =
    splits.findIndex((s) => s.name.toLowerCase().includes(exam.examType.toLowerCase().split(' ')[0])) >= 0
      ? splits.findIndex((s) => s.name.toLowerCase().includes(exam.examType.toLowerCase().split(' ')[0]))
      : Math.max(0, splits.length - 1);
  const row = splits[idx];
  const expected = Math.round(row?.cumulativeAmount ?? deal.agreedAmount);
  const pct = row?.cumulativePct ?? 100;
  return {
    agreed: deal.agreedAmount,
    pct,
    expected,
    paid: paidTotal,
    remaining: Math.max(0, expected - paidTotal),
    cleared: paidTotal >= expected,
  };
}

export function AttendanceModule({
  data,
  onRefresh,
}: {
  data: BootstrapData;
  onRefresh: () => Promise<void>;
}) {
  const [entityType, setEntityType] = useState<'student' | 'teacher'>('student');
  const [dateAd, setDateAd] = useState(todayKathmanduAd());
  const [classId, setClassId] = useState(data.classes[0]?.id || '');
  const [draft, setDraft] = useState<Record<string, 'Present' | 'Absent' | 'Late' | 'Leave'>>({});
  const [savedMsg, setSavedMsg] = useState('');
  const [busy, setBusy] = useState(false);

  const list = entityType === 'student'
    ? data.students.filter((s) => s.classId === classId && s.status === 'Active').map((s) => ({ id: s.id, name: s.fullName, meta: `Roll ${s.rollNumber} · ${s.studentCode}` }))
    : data.staff.filter((s) => s.kind === 'teacher' && s.status === 'Active').map((t) => ({ id: t.id, name: t.fullName, meta: t.employeeCode }));

  useEffect(() => {
    const next: Record<string, 'Present' | 'Absent' | 'Late' | 'Leave'> = {};
    for (const row of list) {
      const existing = data.attendance.find((a) => a.entityType === entityType && a.entityId === row.id && a.dateAd === dateAd);
      next[row.id] = (existing?.status as 'Present' | 'Absent' | 'Late' | 'Leave') || 'Present';
    }
    setDraft(next);
  }, [entityType, classId, dateAd, data.attendance.length, data.students.length, data.staff.length]);

  async function saveAttendance() {
    if (list.length === 0) return;
    setBusy(true);
    setSavedMsg('');
    try {
      await apiRequest('/api/attendance/batch', {
        method: 'POST',
        body: JSON.stringify({
          entityType,
          classId: entityType === 'student' ? classId : undefined,
          dateAd,
          entries: list.map((r) => ({ entityId: r.id, status: draft[r.id] || 'Present' })),
        }),
      });
      setSavedMsg(`Saved attendance for ${list.length} records (${adToBs(dateAd)} BS).`);
      await onRefresh();
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-5">
      <PageHeader
        title="Attendance Management"
        subtitle={`Daily attendance tracking with automatic BS date conversion · ${adToBs(dateAd)} BS`}
        actions={
          <button type="button" onClick={saveAttendance} disabled={busy || list.length === 0} className={btnPrimaryCls}>
            <Save className="h-3.5 w-3.5" />
            {busy ? 'Saving...' : 'Save Attendance'}
          </button>
        }
      />

      {savedMsg && <div className="bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs px-4 py-2.5 rounded-xl">{savedMsg}</div>}

      <div className="bg-white border border-slate-200/90 rounded-xl p-4 flex flex-wrap items-center gap-3">
        <div className="flex gap-1 p-1 bg-slate-100 rounded-lg">
          {(['student', 'teacher'] as const).map((t) => (
            <button key={t} type="button" onClick={() => setEntityType(t)} className={`px-3 py-1.5 text-xs font-semibold rounded-md capitalize ${entityType === t ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'}`}>
              {t}s
            </button>
          ))}
        </div>
        {entityType === 'student' && (
          <select value={classId} onChange={(e) => setClassId(e.target.value)} className={`${inputCls} w-44`}>
            {data.classes.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        )}
        <NepaliDatePicker compact valueAd={dateAd} onChangeAd={(ad) => setDateAd(ad)} />
        <button
          type="button"
          onClick={() => {
            const all: Record<string, 'Present'> = {};
            list.forEach((r) => { all[r.id] = 'Present'; });
            setDraft(all);
          }}
          className={btnSecondaryCls}
        >
          Mark All Present
        </button>
      </div>

      {list.length === 0 ? (
        <EmptyState icon={<CalendarCheck className="h-6 w-6" />} title="No records to mark" description="Add students to this class or teachers before recording attendance." />
      ) : (
        <div className="bg-white border border-slate-200/90 rounded-xl divide-y divide-slate-100">
          {list.map((row) => (
            <div key={row.id} className="px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <p className="text-sm font-semibold text-slate-900">{row.name}</p>
                <p className="text-xs text-slate-500 font-mono">{row.meta}</p>
              </div>
              <div className="flex gap-1.5">
                {(['Present', 'Absent', 'Late', 'Leave'] as const).map((st) => {
                  const active = (draft[row.id] || 'Present') === st;
                  const cls = active
                    ? st === 'Present' ? 'bg-emerald-600 text-white' : st === 'Absent' ? 'bg-rose-600 text-white' : 'bg-amber-500 text-white'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200';
                  return (
                    <button key={st} type="button" onClick={() => setDraft({ ...draft, [row.id]: st })} className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors min-h-[36px] ${cls}`}>
                      {st}
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export function ExaminationsModule({
  data,
  mode = 'examinations',
  onRefresh,
  onPrint,
}: {
  data: BootstrapData;
  mode?: 'examinations' | 'results';
  onRefresh: () => Promise<void>;
  onPrint: (req: PrintDocumentRequest) => void;
}) {
  const [createOpen, setCreateOpen] = useState(false);
  const [selectedExamId, setSelectedExamId] = useState(data.examinations[0]?.id || '');
  const [selectedClassId, setSelectedClassId] = useState(data.classes[0]?.id || '');
  const [selectedSubjectId, setSelectedSubjectId] = useState('');
  const [marksDraft, setMarksDraft] = useState<Record<string, { th: string; pr: string }>>({});
  const [previewStudent, setPreviewStudent] = useState<ApiStudent | null>(null);
  const [msg, setMsg] = useState('');
  const [error, setError] = useState('');

  const [examForm, setExamForm] = useState({
    name: '',
    examType: 'First Terminal',
    startDateAd: todayKathmanduAd(),
    endDateAd: todayKathmanduAd(),
    instructions: 'Bring this admit card to every paper. Electronic devices are prohibited.',
  });

  const classSubjects = data.subjects.filter((s) => s.classId === selectedClassId);
  const activeSubject = classSubjects.find((s) => s.id === selectedSubjectId) || classSubjects[0];
  const classStudents = data.students.filter((s) => s.classId === selectedClassId && s.status === 'Active');
  const activeExam = data.examinations.find((e) => e.id === selectedExamId);
  const className = (id: string) => data.classes.find((c) => c.id === id)?.name || '-';

  useEffect(() => {
    if (!activeSubject || !selectedExamId) return;
    const next: Record<string, { th: string; pr: string }> = {};
    for (const st of classStudents) {
      const m = data.marks.find((x) => x.examinationId === selectedExamId && x.studentId === st.id && x.subjectId === activeSubject.id);
      next[st.id] = { th: m ? String(m.theoryObtained) : '', pr: m ? String(m.practicalObtained) : '' };
    }
    setMarksDraft(next);
  }, [selectedExamId, activeSubject?.id, classStudents.length, data.marks.length]);

  const paidByStudent = useMemo(() => {
    const map: Record<string, number> = {};
    for (const p of data.feePayments) {
      if (p.isRefund) continue;
      map[p.studentId] = (map[p.studentId] || 0) + p.amount;
    }
    return map;
  }, [data.feePayments]);

  const validationErrors = useMemo(() => {
    const map: Record<string, string> = {};
    if (!activeSubject) return map;
    for (const st of classStudents) {
      const thRaw = marksDraft[st.id]?.th;
      const prRaw = marksDraft[st.id]?.pr;
      const th = thRaw === '' || thRaw === undefined ? 0 : Number(thRaw);
      const pr = prRaw === '' || prRaw === undefined ? 0 : Number(prRaw);
      if (Number.isNaN(th) || Number.isNaN(pr) || th < 0 || pr < 0) {
        map[st.id] = 'Marks cannot be negative.';
      } else if (th > activeSubject.theoryMarks) {
        map[st.id] = `Theory cannot exceed max ${activeSubject.theoryMarks}.`;
      } else if (pr > activeSubject.practicalMarks) {
        map[st.id] = `Practical cannot exceed max ${activeSubject.practicalMarks}.`;
      } else if (th + pr > activeSubject.fullMarks) {
        map[st.id] = `Total cannot exceed full marks ${activeSubject.fullMarks}.`;
      }
    }
    return map;
  }, [activeSubject, classStudents, marksDraft]);

  const hasInvalidMarks = Object.keys(validationErrors).length > 0;

  function updateMarkField(studentId: string, field: 'th' | 'pr', rawValue: string) {
    if (!activeSubject) return;
    if (rawValue === '') {
      setMarksDraft((prev) => ({
        ...prev,
        [studentId]: { th: prev[studentId]?.th || '', pr: prev[studentId]?.pr || '', [field]: '' },
      }));
      return;
    }
    const num = Number(rawValue);
    if (Number.isNaN(num)) return;
    if (num < 0) {
      setError('Negative marks are not allowed.');
      return;
    }
    const maxVal = field === 'th' ? activeSubject.theoryMarks : activeSubject.practicalMarks;
    if (num > maxVal) {
      setError(`Cannot enter more than max ${field === 'th' ? 'Theory' : 'Practical'} marks (${maxVal}) for ${activeSubject.name}.`);
      return;
    }
    const otherVal = Number(field === 'th' ? marksDraft[studentId]?.pr || 0 : marksDraft[studentId]?.th || 0);
    if (num + otherVal > activeSubject.fullMarks) {
      setError(`Total marks cannot exceed Full Marks (${activeSubject.fullMarks}) for ${activeSubject.name}.`);
      return;
    }
    setError('');
    setMarksDraft((prev) => ({
      ...prev,
      [studentId]: {
        th: prev[studentId]?.th || '',
        pr: prev[studentId]?.pr || '',
        [field]: rawValue,
      },
    }));
  }

  async function createExam(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    try {
      const created = await apiRequest<{ id: string }>('/api/examinations', {
        method: 'POST',
        body: JSON.stringify({ ...examForm, classIds: data.classes.map((c) => c.id) }),
      });
      setSelectedExamId(created.id);
      setCreateOpen(false);
      setMsg(`Created examination "${examForm.name}".`);
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create examination.');
    }
  }

  async function saveMarks() {
    if (!selectedExamId || !activeSubject) return;
    if (hasInvalidMarks) {
      setError('Please fix marks that exceed the maximum allowed before saving.');
      return;
    }
    setError('');
    setMsg('');
    try {
      await apiRequest('/api/marks/batch', {
        method: 'POST',
        body: JSON.stringify({
          examinationId: selectedExamId,
          subjectId: activeSubject.id,
          entries: classStudents.map((st) => ({
            studentId: st.id,
            theoryObtained: Number(marksDraft[st.id]?.th || 0),
            practicalObtained: Number(marksDraft[st.id]?.pr || 0),
          })),
        }),
      });
      setMsg(`Marks saved cleanly for ${activeSubject.name} (Max: ${activeSubject.fullMarks}).`);
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Marks validation failed.');
    }
  }

  async function updateStatus(status: string) {
    if (!selectedExamId) return;
    await apiRequest(`/api/examinations/${selectedExamId}/status`, { method: 'PUT', body: JSON.stringify({ status }) });
    await onRefresh();
  }

  // Computed class results summary with ranking
  const rankedResults = useMemo(() => {
    if (!activeExam) return [];
    const rows = classStudents.map((st) => {
      const stMarks = data.marks.filter((m) => m.examinationId === activeExam.id && m.studentId === st.id);
      const subjectRows = classSubjects.map((sub) => {
        const m = stMarks.find((x) => x.subjectId === sub.id);
        const total = m?.totalObtained ?? 0;
        const passed = m ? total >= sub.passMarks : false;
        const pct = sub.fullMarks > 0 ? (total / sub.fullMarks) * 100 : 0;
        return { sub, m, total, passed, ...nebGradeFromPercentage(pct) };
      });
      const full = subjectRows.reduce((s, r) => s + r.sub.fullMarks, 0);
      const obtained = subjectRows.reduce((s, r) => s + r.total, 0);
      const markedCount = subjectRows.filter((r) => Boolean(r.m)).length;
      const passedCount = subjectRows.filter((r) => r.m && r.passed).length;
      const anyFailed = subjectRows.some((r) => r.m && !r.passed);
      const pct = full > 0 ? Math.round((obtained / full) * 1000) / 10 : 0;
      const gradeInfo = nebGradeFromPercentage(pct);
      const currentAy = data.academicYears.find((y) => y.id === activeExam.academicYearId) || data.academicYears.find((y) => y.isCurrent) || data.academicYears[0];
      const dealStatus = getDealStatusForExam(st, activeExam, paidByStudent[st.id] || 0, currentAy?.examConfigs || []);
      return {
        student: st,
        subjectRows,
        full,
        obtained,
        markedCount,
        passedCount,
        anyFailed,
        pct,
        gradeInfo,
        dealStatus,
        rank: 0,
      };
    });
    const sorted = [...rows].sort((a, b) => b.obtained - a.obtained);
    let currentRank = 0;
    let lastScore = -1;
    sorted.forEach((row, idx) => {
      if (row.markedCount === 0) return;
      if (row.obtained !== lastScore) {
        currentRank = idx + 1;
        lastScore = row.obtained;
      }
      row.rank = currentRank;
    });
    return sorted;
  }, [activeExam, classStudents, classSubjects, data.marks, paidByStudent]);

  const markedResults = rankedResults.filter((r) => r.markedCount > 0);
  const classAvg = markedResults.length > 0
    ? Math.round((markedResults.reduce((s, r) => s + r.pct, 0) / markedResults.length) * 10) / 10
    : 0;
  const passCount = markedResults.filter((r) => !r.anyFailed).length;
  const failCount = markedResults.filter((r) => r.anyFailed).length;
  const topper = markedResults[0];

  return (
    <div className="space-y-5">
      <PageHeader
        title={mode === 'results' ? 'Examination Results & Marksheets' : 'Examinations & Marks Entry'}
        subtitle="Strict max-mark protection, NEB GPA & letter grades, class ranking, guardian deal tracking, and A4 marksheets."
        actions={
          <div className="flex flex-wrap gap-2">
            {selectedExamId && selectedClassId && mode === 'results' && (
              <button
                type="button"
                onClick={() =>
                  onPrint({
                    type: 'marksheets_bulk',
                    examinationId: selectedExamId,
                    classId: selectedClassId,
                  })
                }
                className={btnPrimaryCls}
              >
                <Printer className="h-3.5 w-3.5" />
                Print All Marksheets (A4)
              </button>
            )}
            {selectedExamId && selectedClassId && (
              <button type="button" onClick={() => onPrint({ type: 'admit_cards_bulk', examinationId: selectedExamId, classId: selectedClassId })} className={btnSecondaryCls}>
                <Printer className="h-3.5 w-3.5" />
                Admit Cards (A4)
              </button>
            )}
            <button type="button" onClick={() => setCreateOpen(true)} className={mode === 'results' ? btnSecondaryCls : btnPrimaryCls}>
              <Plus className="h-3.5 w-3.5" />
              New Examination
            </button>
          </div>
        }
      />

      {msg && <div className="bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs px-4 py-2.5 rounded-xl">{msg}</div>}
      {error && <div className="bg-rose-50 border border-rose-200 text-rose-800 text-xs px-4 py-2.5 rounded-xl font-medium">{error}</div>}

      <div className="bg-white border border-slate-200/90 rounded-xl p-4 flex flex-wrap items-center gap-3">
        <select value={selectedExamId} onChange={(e) => setSelectedExamId(e.target.value)} className={`${inputCls} w-64`}>
          <option value="">Select examination...</option>
          {data.examinations.map((e) => <option key={e.id} value={e.id}>{e.name} ({e.status})</option>)}
        </select>
        <select value={selectedClassId} onChange={(e) => setSelectedClassId(e.target.value)} className={`${inputCls} w-44`}>
          {data.classes.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
        {mode === 'examinations' && (
          <select value={activeSubject?.id || ''} onChange={(e) => setSelectedSubjectId(e.target.value)} className={`${inputCls} w-52`}>
            {classSubjects.map((s) => <option key={s.id} value={s.id}>{s.name} (Max {s.fullMarks})</option>)}
          </select>
        )}
        {activeExam && (
          <div className="ml-auto flex items-center gap-2">
            <StatusText status={activeExam.status} />
            {activeExam.status !== 'Published' && (
              <button type="button" onClick={() => updateStatus('Published')} className={btnSecondaryCls}>Publish Results</button>
            )}
          </div>
        )}
      </div>

      {!activeExam ? (
        <EmptyState icon={<CalendarCheck className="h-6 w-6" />} title="No examinations created" description="Create a terminal or final examination to enter marks and print admit cards or marksheets." action={<button type="button" onClick={() => setCreateOpen(true)} className={btnPrimaryCls}>Create Examination</button>} />
      ) : mode === 'examinations' ? (
        activeSubject ? (
          <div className="bg-white border border-slate-200/90 rounded-xl overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-100 flex flex-wrap items-center justify-between gap-2">
              <p className="text-sm font-bold text-slate-900">
                {activeSubject.name} · Theory Max: <span className="font-mono text-blue-700">{activeSubject.theoryMarks}</span> / Practical Max: <span className="font-mono text-blue-700">{activeSubject.practicalMarks}</span> (Full: <span className="font-mono">{activeSubject.fullMarks}</span> · Pass: <span className="font-mono">{activeSubject.passMarks}</span>)
              </p>
              <button type="button" onClick={saveMarks} disabled={hasInvalidMarks} className={btnPrimaryCls}>
                <Save className="h-3.5 w-3.5" /> Save Marks
              </button>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-slate-50 text-xs text-slate-500">
                  <tr>
                    <th className="px-4 py-2.5 text-left">Student</th>
                    <th className="px-4 py-2.5 text-right">Theory (Max {activeSubject.theoryMarks})</th>
                    <th className="px-4 py-2.5 text-right">Practical (Max {activeSubject.practicalMarks})</th>
                    <th className="px-4 py-2.5 text-right">Total / {activeSubject.fullMarks}</th>
                    <th className="px-4 py-2.5 text-center">Grade / Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {classStudents.map((st) => {
                    const th = Number(marksDraft[st.id]?.th || 0);
                    const pr = Number(marksDraft[st.id]?.pr || 0);
                    const total = Math.round((th + pr) * 100) / 100;
                    const rowErr = validationErrors[st.id];
                    const hasValue = (marksDraft[st.id]?.th ?? '') !== '' || (marksDraft[st.id]?.pr ?? '') !== '';
                    const pct = activeSubject.fullMarks > 0 ? (total / activeSubject.fullMarks) * 100 : 0;
                    const g = nebGradeFromPercentage(pct);
                    const passed = total >= activeSubject.passMarks;
                    return (
                      <tr key={st.id} className={rowErr ? 'bg-rose-50/50' : ''}>
                        <td className="px-4 py-2.5 font-medium">
                          {st.fullName} <span className="text-xs text-slate-400">#{st.rollNumber}</span>
                          {rowErr && <p className="text-[11px] text-rose-700 font-semibold mt-0.5">{rowErr}</p>}
                        </td>
                        <td className="px-4 py-2 text-right">
                          <input
                            type="number"
                            min="0"
                            step="0.5"
                            max={activeSubject.theoryMarks}
                            value={marksDraft[st.id]?.th ?? ''}
                            onChange={(e) => updateMarkField(st.id, 'th', e.target.value)}
                            className={`w-24 text-right px-2 py-1 border rounded font-mono text-xs ${th > activeSubject.theoryMarks ? 'border-rose-500 bg-rose-50 text-rose-800' : 'border-slate-200'}`}
                          />
                        </td>
                        <td className="px-4 py-2 text-right">
                          <input
                            type="number"
                            min="0"
                            step="0.5"
                            max={activeSubject.practicalMarks}
                            disabled={activeSubject.practicalMarks === 0}
                            value={marksDraft[st.id]?.pr ?? ''}
                            onChange={(e) => updateMarkField(st.id, 'pr', e.target.value)}
                            className={`w-24 text-right px-2 py-1 border rounded font-mono text-xs ${activeSubject.practicalMarks === 0 ? 'bg-slate-100 text-slate-400' : pr > activeSubject.practicalMarks ? 'border-rose-500 bg-rose-50 text-rose-800' : 'border-slate-200'}`}
                          />
                        </td>
                        <td className={`px-4 py-2.5 text-right font-mono text-xs font-semibold tabular-nums ${total > activeSubject.fullMarks ? 'text-rose-700' : ''}`}>
                          {total} / {activeSubject.fullMarks}
                        </td>
                        <td className="px-4 py-2.5 text-center text-xs font-semibold">
                          {!hasValue ? (
                            <span className="text-slate-400">-</span>
                          ) : (
                            <span className={passed ? 'text-emerald-700' : 'text-rose-700'}>
                              {g.grade} · {passed ? 'PASS' : 'NG'}
                            </span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        ) : (
          <EmptyState icon={<CalendarCheck className="h-6 w-6" />} title="No subjects for this class" description="Add subjects in Academics first before entering marks." />
        )
      ) : (
        <div className="space-y-4">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <StatCard label="Class Average" value={markedResults.length > 0 ? `${classAvg}%` : '-'} subtext={`${markedResults.length} student(s) evaluated`} />
            <StatCard label="Passed" value={String(passCount)} subtext="All marked subjects passed" tone="positive" />
            <StatCard label="Needs Improvement / NG" value={String(failCount)} subtext="Below pass mark in 1+ subject" tone={failCount > 0 ? 'warning' : 'default'} />
            <StatCard label="Class Topper" value={topper && topper.markedCount > 0 ? topper.student.fullName.split(' ')[0] : '-'} subtext={topper && topper.markedCount > 0 ? `${topper.pct}% · Grade ${topper.gradeInfo.grade}` : 'No marks yet'} tone="brand" />
          </div>

          <div className="bg-white border border-slate-200/90 rounded-xl overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-slate-50 border-b border-slate-200 text-xs text-slate-500">
                  <tr>
                    <th className="px-3 py-3 text-center">Rank</th>
                    <th className="px-4 py-3 text-left">Student</th>
                    <th className="px-3 py-3 text-center">Subjects</th>
                    <th className="px-3 py-3 text-right">Obtained / Full</th>
                    <th className="px-3 py-3 text-right">%</th>
                    <th className="px-3 py-3 text-center">Grade / GPA</th>
                    <th className="px-3 py-3 text-center">Result</th>
                    <th className="px-3 py-3 text-left">Guardian Deal ({activeExam.examType})</th>
                    <th className="px-4 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {rankedResults.map((row) => (
                    <tr key={row.student.id} className="hover:bg-slate-50/70">
                      <td className="px-3 py-3 text-center font-mono font-bold text-xs text-slate-700">
                        {row.rank > 0 ? `#${row.rank}` : '-'}
                      </td>
                      <td className="px-4 py-3">
                        <p className="font-semibold text-slate-900">{row.student.fullName}</p>
                        <p className="text-xs text-slate-400 font-mono">Roll {row.student.rollNumber} · {row.student.studentCode}</p>
                      </td>
                      <td className="px-3 py-3 text-center font-mono text-xs text-slate-600">
                        {row.markedCount} / {classSubjects.length}
                      </td>
                      <td className="px-3 py-3 text-right font-mono text-xs tabular-nums">
                        {row.markedCount > 0 ? `${row.obtained} / ${row.full}` : '-'}
                      </td>
                      <td className="px-3 py-3 text-right font-mono text-xs tabular-nums font-semibold">
                        {row.markedCount > 0 ? `${row.pct}%` : '-'}
                      </td>
                      <td className="px-3 py-3 text-center text-xs font-semibold">
                        {row.markedCount > 0 ? `${row.gradeInfo.grade} (${row.gradeInfo.gpa.toFixed(2)})` : '-'}
                      </td>
                      <td className="px-3 py-3 text-center text-xs font-bold">
                        {row.markedCount === 0 ? (
                          <span className="text-slate-400 font-normal">Pending</span>
                        ) : row.anyFailed ? (
                          <span className="text-rose-700">NG / Fail</span>
                        ) : (
                          <span className="text-emerald-700">PASS</span>
                        )}
                      </td>
                      <td className="px-3 py-3 text-xs">
                        {!row.dealStatus ? (
                          <span className="text-slate-400">No deal set</span>
                        ) : row.dealStatus.cleared ? (
                          <span className="text-emerald-700 font-semibold">Cleared ({row.dealStatus.pct}%)</span>
                        ) : (
                          <span className="text-amber-700 font-semibold">Due {formatNPR(row.dealStatus.remaining)}</span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-right whitespace-nowrap space-x-1.5">
                        <button
                          type="button"
                          onClick={() => setPreviewStudent(row.student)}
                          className={btnSecondaryCls}
                        >
                          <Eye className="h-3.5 w-3.5" /> View
                        </button>
                        <button
                          type="button"
                          onClick={() => onPrint({ type: 'marksheet', studentId: row.student.id, examinationId: selectedExamId })}
                          className={btnSecondaryCls}
                        >
                          <Printer className="h-3.5 w-3.5" /> A4 Marksheet
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* Inline Result Card Preview Modal */}
      <Modal
        open={Boolean(previewStudent && activeExam)}
        title={previewStudent && activeExam ? `${previewStudent.fullName} — ${activeExam.name}` : ''}
        onClose={() => setPreviewStudent(null)}
        size="xl"
      >
        {previewStudent && activeExam && (() => {
          const row = rankedResults.find((r) => r.student.id === previewStudent.id);
          if (!row) return null;
          return (
            <div className="space-y-4">
              <div className="grid sm:grid-cols-4 gap-3 bg-slate-50 border border-slate-200 rounded-xl p-3.5 text-xs">
                <div><p className="text-slate-500">Class / Roll</p><p className="font-bold text-slate-900 mt-0.5">{className(previewStudent.classId)} · Roll {previewStudent.rollNumber}</p></div>
                <div><p className="text-slate-500">Total / Percentage</p><p className="font-bold font-mono text-slate-900 mt-0.5">{row.obtained} / {row.full} ({row.pct}%)</p></div>
                <div><p className="text-slate-500">Grade / GPA</p><p className="font-bold text-slate-900 mt-0.5">{row.gradeInfo.grade} ({row.gradeInfo.gpa.toFixed(2)})</p></div>
                <div><p className="text-slate-500">Class Rank</p><p className="font-bold text-slate-900 mt-0.5">{row.rank > 0 ? `#${row.rank} of ${classStudents.length}` : '-'}</p></div>
              </div>

              <div className="overflow-x-auto border border-slate-200 rounded-xl">
                <table className="w-full text-xs">
                  <thead className="bg-slate-50 border-b border-slate-200 text-slate-500">
                    <tr>
                      <th className="p-2.5 text-left">Subject</th>
                      <th className="p-2.5 text-right">Full</th>
                      <th className="p-2.5 text-right">Pass</th>
                      <th className="p-2.5 text-right">Theory</th>
                      <th className="p-2.5 text-right">Practical</th>
                      <th className="p-2.5 text-right">Total</th>
                      <th className="p-2.5 text-center">Grade</th>
                      <th className="p-2.5 text-center">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {row.subjectRows.map((sr) => (
                      <tr key={sr.sub.id}>
                        <td className="p-2.5 font-medium text-slate-900">{sr.sub.name}</td>
                        <td className="p-2.5 text-right font-mono">{sr.sub.fullMarks}</td>
                        <td className="p-2.5 text-right font-mono">{sr.sub.passMarks}</td>
                        <td className="p-2.5 text-right font-mono">{sr.m?.theoryObtained ?? '-'}</td>
                        <td className="p-2.5 text-right font-mono">{sr.m?.practicalObtained ?? '-'}</td>
                        <td className="p-2.5 text-right font-mono font-bold">{sr.m ? sr.total : '-'}</td>
                        <td className="p-2.5 text-center font-bold">{sr.m ? sr.grade : '-'}</td>
                        <td className={`p-2.5 text-center font-semibold ${!sr.m ? 'text-slate-400' : sr.passed ? 'text-emerald-700' : 'text-rose-700'}`}>
                          {!sr.m ? '-' : sr.passed ? 'PASS' : 'NG'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {row.dealStatus && (
                <div className={`text-xs rounded-xl px-4 py-2.5 border flex flex-wrap justify-between gap-2 ${row.dealStatus.cleared ? 'bg-emerald-50 border-emerald-200 text-emerald-900' : 'bg-amber-50 border-amber-200 text-amber-900'}`}>
                  <span>Yearly Guardian Deal: <strong>{formatNPR(row.dealStatus.agreed)}</strong></span>
                  <span>Due by {activeExam.examType} ({row.dealStatus.pct}%): <strong>{formatNPR(row.dealStatus.expected)}</strong></span>
                  <span>Paid: <strong>{formatNPR(row.dealStatus.paid)}</strong></span>
                  <span><strong>{row.dealStatus.cleared ? 'Cleared for Exam' : `Due ${formatNPR(row.dealStatus.remaining)}`}</strong></span>
                </div>
              )}

              <div className="flex justify-end gap-2">
                <button type="button" onClick={() => setPreviewStudent(null)} className={btnSecondaryCls}>Close</button>
                <button
                  type="button"
                  onClick={() => onPrint({ type: 'marksheet', studentId: previewStudent.id, examinationId: activeExam.id })}
                  className={btnPrimaryCls}
                >
                  <Printer className="h-3.5 w-3.5" /> Print A4 Marksheet
                </button>
              </div>
            </div>
          );
        })()}
      </Modal>

      <Modal open={createOpen} title="Create Examination" onClose={() => setCreateOpen(false)} size="md">
        <form onSubmit={createExam} className="space-y-4">
          <Field label="Examination Name" required><input required className={inputCls} value={examForm.name} onChange={(e) => setExamForm({ ...examForm, name: e.target.value })} placeholder="First Terminal Examination 2083" /></Field>
          <Field label="Type"><select className={inputCls} value={examForm.examType} onChange={(e) => setExamForm({ ...examForm, examType: e.target.value })}><option>First Terminal</option><option>Second Terminal</option><option>Third Terminal</option><option>Final Examination</option><option>Unit Test</option></select></Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Start Date (BS)"><NepaliDatePicker valueAd={examForm.startDateAd} onChangeAd={(ad) => setExamForm({ ...examForm, startDateAd: ad })} /></Field>
            <Field label="End Date (BS)"><NepaliDatePicker valueAd={examForm.endDateAd} onChangeAd={(ad) => setExamForm({ ...examForm, endDateAd: ad })} /></Field>
          </div>
          <Field label="Admit Card Instructions"><textarea rows={2} className={inputCls} value={examForm.instructions} onChange={(e) => setExamForm({ ...examForm, instructions: e.target.value })} /></Field>
          <div className="flex justify-end gap-2"><button type="button" onClick={() => setCreateOpen(false)} className={btnSecondaryCls}>Cancel</button><button type="submit" className={btnPrimaryCls}>Create Exam</button></div>
        </form>
      </Modal>
    </div>
  );
}
