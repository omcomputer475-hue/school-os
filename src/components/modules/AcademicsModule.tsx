import React, { useState } from 'react';
import { Plus, Trash2, BookOpen, Clock } from 'lucide-react';
import {
  btnPrimaryCls,
  btnSecondaryCls,
  EmptyState,
  Field,
  inputCls,
  Modal,
  PageHeader,
} from '../ui/Primitives.tsx';
import { apiRequest } from '../../lib/api.ts';
import { todayKathmanduAd } from '../../lib/bsDate.ts';
import { NepaliDatePicker } from '../NepaliDatePicker.tsx';
import type { BootstrapData } from '../../types.ts';

const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'];

export function AcademicsModule({
  data,
  mode = 'academics',
  onRefresh,
}: {
  data: BootstrapData;
  mode?: 'academics' | 'timetable';
  onRefresh: () => Promise<void>;
}) {
  const [tab, setTab] = useState<'classes' | 'subjects' | 'timetable' | 'homework'>(
    mode === 'timetable' ? 'timetable' : 'classes',
  );
  const [error, setError] = useState('');
  const [classOpen, setClassOpen] = useState(false);
  const [subjectOpen, setSubjectOpen] = useState(false);
  const [slotOpen, setSlotOpen] = useState(false);
  const [hwOpen, setHwOpen] = useState(false);
  const [selectedClassId, setSelectedClassId] = useState(data.classes[0]?.id || '');

  const [clsForm, setClsForm] = useState({ name: '', capacity: '40', sections: 'A' });
  const [subForm, setSubForm] = useState({
    classId: data.classes[0]?.id || '', name: '', code: '', subjectType: 'Core', fullMarks: '100', passMarks: '40', theoryMarks: '75', practicalMarks: '25', teacherId: '',
  });
  const [slotForm, setSlotForm] = useState({
    classId: data.classes[0]?.id || '', day: 'Sunday', period: '1', startTime: '10:00', endTime: '10:45', subjectId: '', teacherId: '', room: '',
  });
  const [hwForm, setHwForm] = useState({
    classId: data.classes[0]?.id || '', subjectId: '', title: '', description: '', dueDateAd: todayKathmanduAd(),
  });

  const teachers = data.staff.filter((s) => s.kind === 'teacher');

  async function addClass(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    try {
      await apiRequest('/api/classes', {
        method: 'POST',
        body: JSON.stringify({
          name: clsForm.name,
          capacity: Number(clsForm.capacity || 40),
          sections: clsForm.sections.split(',').map((s) => s.trim()).filter(Boolean),
        }),
      });
      setClassOpen(false);
      setClsForm({ name: '', capacity: '40', sections: 'A' });
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create class.');
    }
  }

  async function addSubject(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    try {
      await apiRequest('/api/subjects', {
        method: 'POST',
        body: JSON.stringify({
          ...subForm,
          fullMarks: Number(subForm.fullMarks),
          passMarks: Number(subForm.passMarks),
          theoryMarks: Number(subForm.theoryMarks),
          practicalMarks: Number(subForm.practicalMarks),
        }),
      });
      setSubjectOpen(false);
      setSubForm({ ...subForm, name: '', code: '' });
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to add subject.');
    }
  }

  async function addSlot(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    try {
      await apiRequest('/api/timetable', {
        method: 'POST',
        body: JSON.stringify({ ...slotForm, period: Number(slotForm.period) }),
      });
      setSlotOpen(false);
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Scheduling conflict.');
    }
  }

  async function addHomework(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    try {
      await apiRequest('/api/homework', { method: 'POST', body: JSON.stringify(hwForm) });
      setHwOpen(false);
      setHwForm({ ...hwForm, title: '', description: '' });
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to assign homework.');
    }
  }

  return (
    <div className="space-y-5">
      <PageHeader
        title={mode === 'timetable' ? 'Class Timetable' : 'Academics Management'}
        subtitle="Configure classes, sections, subjects, teacher periods, and homework assignments."
        actions={
          <div className="flex gap-2">
            {tab === 'classes' && <button type="button" onClick={() => setClassOpen(true)} className={btnPrimaryCls}><Plus className="h-3.5 w-3.5" />Add Class</button>}
            {tab === 'subjects' && <button type="button" onClick={() => setSubjectOpen(true)} className={btnPrimaryCls} disabled={!data.classes.length}><Plus className="h-3.5 w-3.5" />Add Subject</button>}
            {tab === 'timetable' && <button type="button" onClick={() => setSlotOpen(true)} className={btnPrimaryCls} disabled={!data.subjects.length || !teachers.length}><Plus className="h-3.5 w-3.5" />Add Period</button>}
            {tab === 'homework' && <button type="button" onClick={() => setHwOpen(true)} className={btnPrimaryCls} disabled={!data.subjects.length}><Plus className="h-3.5 w-3.5" />Assign Homework</button>}
          </div>
        }
      />

      <div className="flex gap-1 p-1 bg-slate-200/60 rounded-xl w-fit">
        {(['classes', 'subjects', 'timetable', 'homework'] as const).map((t) => (
          <button
            key={t}
            type="button"
            onClick={() => setTab(t)}
            className={`px-3.5 py-1.5 text-xs font-semibold rounded-lg capitalize transition-colors ${tab === t ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'}`}
          >
            {t}
          </button>
        ))}
      </div>

      {error && <div className="bg-rose-50 border border-rose-200 text-rose-800 text-xs px-4 py-2.5 rounded-xl">{error}</div>}

      {tab === 'classes' && (
        data.classes.length === 0 ? (
          <EmptyState icon={<BookOpen className="h-6 w-6" />} title="No classes configured" description="Create Nursery, LKG, UKG, or Grade 1–12." action={<button type="button" onClick={() => setClassOpen(true)} className={btnPrimaryCls}>Add Class</button>} />
        ) : (
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {data.classes.map((c) => {
              const count = data.students.filter((s) => s.classId === c.id && s.status === 'Active').length;
              const subjCount = data.subjects.filter((s) => s.classId === c.id).length;
              return (
                <div key={c.id} className="bg-white border border-slate-200/90 rounded-xl p-5 flex flex-col justify-between gap-3">
                  <div>
                    <div className="flex items-start justify-between">
                      <h3 className="text-base font-bold text-slate-900 font-display">{c.name}</h3>
                      <span className="font-mono text-xs text-slate-400">{c.code}</span>
                    </div>
                    <p className="text-xs text-slate-500 mt-1">
                      Sections: {c.sections.map((s) => s.name).join(', ') || 'A'} · Capacity {c.capacity}
                    </p>
                  </div>
                  <div className="flex items-center justify-between pt-3 border-t border-slate-100 text-xs text-slate-600 tabular-nums">
                    <span>{count} students · {subjCount} subjects</span>
                    {count === 0 && (
                      <button
                        type="button"
                        onClick={async () => { await apiRequest(`/api/classes/${c.id}`, { method: 'DELETE' }); await onRefresh(); }}
                        className="text-rose-600 hover:underline"
                      >
                        Delete
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )
      )}

      {tab === 'subjects' && (
        <div className="bg-white border border-slate-200/90 rounded-xl overflow-hidden">
          {data.subjects.length === 0 ? (
            <div className="p-8 text-center text-sm text-slate-500">No subjects added yet. Click "Add Subject" to configure curriculum and theory/practical marks.</div>
          ) : (
            <table className="w-full text-sm">
              <thead className="bg-slate-50 border-b border-slate-200 text-xs text-slate-500">
                <tr>
                  <th className="px-4 py-3 text-left font-medium">Subject</th>
                  <th className="px-3 py-3 text-left font-medium">Class</th>
                  <th className="px-3 py-3 text-right font-medium">Full</th>
                  <th className="px-3 py-3 text-right font-medium">Pass</th>
                  <th className="px-3 py-3 text-right font-medium">Theory / Practical</th>
                  <th className="px-4 py-3 text-left font-medium">Teacher</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {data.subjects.map((s) => (
                  <tr key={s.id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-2.5"><span className="font-semibold text-slate-900">{s.name}</span> <span className="font-mono text-xs text-slate-400">({s.code})</span></td>
                    <td className="px-3 py-2.5 text-xs text-slate-700">{data.classes.find((c) => c.id === s.classId)?.name || '-'}</td>
                    <td className="px-3 py-2.5 text-right font-mono text-xs">{s.fullMarks}</td>
                    <td className="px-3 py-2.5 text-right font-mono text-xs">{s.passMarks}</td>
                    <td className="px-3 py-2.5 text-right font-mono text-xs">{s.theoryMarks} / {s.practicalMarks}</td>
                    <td className="px-4 py-2.5 text-xs text-slate-600">{data.staff.find((t) => t.id === s.teacherId)?.fullName || '-'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      )}

      {tab === 'timetable' && (
        <div className="space-y-4">
          <select value={selectedClassId} onChange={(e) => setSelectedClassId(e.target.value)} className={`${inputCls} w-52`}>
            {data.classes.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
          {data.timetable.filter((t) => t.classId === selectedClassId).length === 0 ? (
            <EmptyState icon={<Clock className="h-6 w-6" />} title="No timetable slots" description="Assign subjects and teachers to periods. Conflicts are automatically blocked." />
          ) : (
            <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {DAYS.map((day) => {
                const slots = data.timetable.filter((t) => t.classId === selectedClassId && t.day === day).sort((a, b) => a.period - b.period);
                if (slots.length === 0) return null;
                return (
                  <div key={day} className="bg-white border border-slate-200 rounded-xl p-4 space-y-2.5">
                    <h3 className="text-sm font-bold text-slate-900 border-b border-slate-100 pb-2">{day}</h3>
                    {slots.map((slot) => (
                      <div key={slot.id} className="flex items-start justify-between gap-2 text-xs bg-slate-50 rounded-lg p-2.5">
                        <div>
                          <p className="font-semibold text-slate-900">P{slot.period} · {data.subjects.find((s) => s.id === slot.subjectId)?.name || 'Subject'}</p>
                          <p className="text-slate-500 mt-0.5">{slot.startTime}–{slot.endTime} · {data.staff.find((t) => t.id === slot.teacherId)?.fullName || ''}</p>
                        </div>
                        <button type="button" onClick={async () => { await apiRequest(`/api/timetable/${slot.id}`, { method: 'DELETE' }); await onRefresh(); }} className="text-slate-400 hover:text-rose-600"><Trash2 className="h-3.5 w-3.5" /></button>
                      </div>
                    ))}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {tab === 'homework' && (
        <div className="space-y-3">
          {data.homework.length === 0 ? (
            <EmptyState icon={<BookOpen className="h-6 w-6" />} title="No homework assigned" description="Post class homework with due dates in BS and AD." />
          ) : (
            data.homework.map((hw) => (
              <div key={hw.id} className="bg-white border border-slate-200 rounded-xl p-4">
                <p className="font-semibold text-slate-900 text-sm">{hw.title}</p>
                <p className="text-xs text-slate-600 mt-1">{hw.description}</p>
                <p className="text-[11px] text-slate-400 mt-2">
                  {data.classes.find((c) => c.id === hw.classId)?.name} · {data.subjects.find((s) => s.id === hw.subjectId)?.name} · Due {hw.dueDateBs} BS
                </p>
              </div>
            ))
          )}
        </div>
      )}

      {/* Modals */}
      <Modal open={classOpen} title="Add Class" onClose={() => setClassOpen(false)} size="md">
        <form onSubmit={addClass} className="space-y-4">
          <Field label="Class Name" required><input required className={inputCls} value={clsForm.name} onChange={(e) => setClsForm({ ...clsForm, name: e.target.value })} placeholder="e.g. Grade 11 Science" /></Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Sections (comma-separated)"><input className={inputCls} value={clsForm.sections} onChange={(e) => setClsForm({ ...clsForm, sections: e.target.value })} /></Field>
            <Field label="Max Capacity"><input type="number" className={inputCls} value={clsForm.capacity} onChange={(e) => setClsForm({ ...clsForm, capacity: e.target.value })} /></Field>
          </div>
          <div className="flex justify-end gap-2"><button type="button" onClick={() => setClassOpen(false)} className={btnSecondaryCls}>Cancel</button><button type="submit" className={btnPrimaryCls}>Create Class</button></div>
        </form>
      </Modal>

      <Modal open={subjectOpen} title="Add Subject" onClose={() => setSubjectOpen(false)}>
        <form onSubmit={addSubject} className="space-y-4">
          <div className="grid sm:grid-cols-2 gap-3">
            <Field label="Class"><select required className={inputCls} value={subForm.classId} onChange={(e) => setSubForm({ ...subForm, classId: e.target.value })}>{data.classes.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></Field>
            <Field label="Subject Name" required><input required className={inputCls} value={subForm.name} onChange={(e) => setSubForm({ ...subForm, name: e.target.value })} placeholder="Mathematics" /></Field>
            <Field label="Code" required><input required className={inputCls} value={subForm.code} onChange={(e) => setSubForm({ ...subForm, code: e.target.value })} placeholder="MTH-101" /></Field>
            <Field label="Assigned Teacher"><select className={inputCls} value={subForm.teacherId} onChange={(e) => setSubForm({ ...subForm, teacherId: e.target.value })}><option value="">Unassigned</option>{teachers.map((t) => <option key={t.id} value={t.id}>{t.fullName}</option>)}</select></Field>
            <Field label="Full Marks"><input type="number" className={inputCls} value={subForm.fullMarks} onChange={(e) => setSubForm({ ...subForm, fullMarks: e.target.value })} /></Field>
            <Field label="Pass Marks"><input type="number" className={inputCls} value={subForm.passMarks} onChange={(e) => setSubForm({ ...subForm, passMarks: e.target.value })} /></Field>
            <Field label="Theory Marks"><input type="number" className={inputCls} value={subForm.theoryMarks} onChange={(e) => setSubForm({ ...subForm, theoryMarks: e.target.value })} /></Field>
            <Field label="Practical Marks"><input type="number" className={inputCls} value={subForm.practicalMarks} onChange={(e) => setSubForm({ ...subForm, practicalMarks: e.target.value })} /></Field>
          </div>
          <div className="flex justify-end gap-2"><button type="button" onClick={() => setSubjectOpen(false)} className={btnSecondaryCls}>Cancel</button><button type="submit" className={btnPrimaryCls}>Add Subject</button></div>
        </form>
      </Modal>

      <Modal open={slotOpen} title="Add Timetable Period" onClose={() => setSlotOpen(false)}>
        <form onSubmit={addSlot} className="space-y-4">
          <div className="grid sm:grid-cols-2 gap-3">
            <Field label="Class"><select required className={inputCls} value={slotForm.classId} onChange={(e) => setSlotForm({ ...slotForm, classId: e.target.value })}>{data.classes.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></Field>
            <Field label="Day"><select className={inputCls} value={slotForm.day} onChange={(e) => setSlotForm({ ...slotForm, day: e.target.value })}>{DAYS.map((d) => <option key={d}>{d}</option>)}</select></Field>
            <Field label="Period #"><input type="number" min="1" max="10" className={inputCls} value={slotForm.period} onChange={(e) => setSlotForm({ ...slotForm, period: e.target.value })} /></Field>
            <Field label="Room"><input className={inputCls} value={slotForm.room} onChange={(e) => setSlotForm({ ...slotForm, room: e.target.value })} placeholder="Room 101" /></Field>
            <Field label="Start Time"><input type="time" className={inputCls} value={slotForm.startTime} onChange={(e) => setSlotForm({ ...slotForm, startTime: e.target.value })} /></Field>
            <Field label="End Time"><input type="time" className={inputCls} value={slotForm.endTime} onChange={(e) => setSlotForm({ ...slotForm, endTime: e.target.value })} /></Field>
            <Field label="Subject"><select required className={inputCls} value={slotForm.subjectId} onChange={(e) => setSlotForm({ ...slotForm, subjectId: e.target.value })}><option value="">Select subject</option>{data.subjects.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select></Field>
            <Field label="Teacher"><select required className={inputCls} value={slotForm.teacherId} onChange={(e) => setSlotForm({ ...slotForm, teacherId: e.target.value })}><option value="">Select teacher</option>{teachers.map((t) => <option key={t.id} value={t.id}>{t.fullName}</option>)}</select></Field>
          </div>
          <div className="flex justify-end gap-2"><button type="button" onClick={() => setSlotOpen(false)} className={btnSecondaryCls}>Cancel</button><button type="submit" className={btnPrimaryCls}>Save Period</button></div>
        </form>
      </Modal>

      <Modal open={hwOpen} title="Assign Homework" onClose={() => setHwOpen(false)} size="md">
        <form onSubmit={addHomework} className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <Field label="Class"><select required className={inputCls} value={hwForm.classId} onChange={(e) => setHwForm({ ...hwForm, classId: e.target.value })}>{data.classes.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></Field>
            <Field label="Subject"><select required className={inputCls} value={hwForm.subjectId} onChange={(e) => setHwForm({ ...hwForm, subjectId: e.target.value })}><option value="">Select</option>{data.subjects.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select></Field>
          </div>
          <Field label="Title" required><input required className={inputCls} value={hwForm.title} onChange={(e) => setHwForm({ ...hwForm, title: e.target.value })} /></Field>
          <Field label="Instructions"><textarea rows={3} className={inputCls} value={hwForm.description} onChange={(e) => setHwForm({ ...hwForm, description: e.target.value })} /></Field>
          <Field label="Due Date (BS)"><NepaliDatePicker valueAd={hwForm.dueDateAd} onChangeAd={(ad) => setHwForm({ ...hwForm, dueDateAd: ad })} /></Field>
          <div className="flex justify-end gap-2"><button type="button" onClick={() => setHwOpen(false)} className={btnSecondaryCls}>Cancel</button><button type="submit" className={btnPrimaryCls}>Assign</button></div>
        </form>
      </Modal>
    </div>
  );
}
