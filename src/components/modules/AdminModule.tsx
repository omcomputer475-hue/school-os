import React, { useEffect, useRef, useState } from 'react';
import { ArrowDown, ArrowUp, Calendar, Check, CheckCircle2, Clock, Cloud, Copy, Database, Download, HardDrive, History, KeyRound, Plus, RefreshCw, Save, Shield, Trash2, Upload } from 'lucide-react';
import {
  btnPrimaryCls,
  btnSecondaryCls,
  EmptyState,
  Field,
  FileUploadField,
  inputCls,
  Modal,
  PageHeader,
  StatusText,
} from '../ui/Primitives.tsx';
import { apiRequest, getAuthToken } from '../../lib/api.ts';
import { BS_MONTHS_EN, bsToAd, currentBsYear, todayKathmanduAd, todayKathmanduBs } from '../../lib/bsDate.ts';
import { NepaliDatePicker } from '../NepaliDatePicker.tsx';
import type { ApiExamConfig, BackupConfig, BackupSnapshotInfo, BootstrapData } from '../../types.ts';

export function UsersModule({ data, onRefresh }: { data: BootstrapData; onRefresh: () => Promise<void> }) {
  const [addOpen, setAddOpen] = useState(false);
  const [error, setError] = useState('');
  const [form, setForm] = useState({
    fullName: '',
    email: '',
    phone: '',
    roleSlug: 'teacher',
    department: 'Academics',
    password: '',
    mpin: '',
  });

  async function createUser(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    if (form.mpin && !/^\d{4,6}$/.test(form.mpin)) {
      setError('MPIN must be 4 to 6 numeric digits.');
      return;
    }
    try {
      await apiRequest('/api/users', { method: 'POST', body: JSON.stringify(form) });
      setAddOpen(false);
      setForm({ fullName: '', email: '', phone: '', roleSlug: 'teacher', department: 'Academics', password: '', mpin: '' });
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create user.');
    }
  }

  return (
    <div className="space-y-5">
      <PageHeader
        title="Users & Role Permissions"
        subtitle="Manage role-based accounts for administrators, teachers, accountants, parents, and students."
        actions={<button type="button" onClick={() => setAddOpen(true)} className={btnPrimaryCls}><Plus className="h-3.5 w-3.5" />Add User</button>}
      />
      {error && <div className="bg-rose-50 border border-rose-200 text-rose-800 text-xs px-4 py-2.5 rounded-xl">{error}</div>}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <table className="w-full text-sm">
          <thead className="bg-slate-50 border-b border-slate-200 text-xs text-slate-500">
            <tr><th className="px-4 py-3 text-left">User</th><th className="px-3 py-3 text-left">Role</th><th className="px-3 py-3 text-left">MPIN</th><th className="px-3 py-3 text-left">Status</th><th className="px-4 py-3 text-right">Actions</th></tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {data.users.map((u) => (
              <tr key={u.id}>
                <td className="px-4 py-3"><p className="font-semibold text-slate-900">{u.fullName}</p><p className="text-xs text-slate-500">{u.email}</p></td>
                <td className="px-3 py-3 text-xs">{data.roles.find((r) => r.slug === u.roleSlug)?.name || u.roleSlug}</td>
                <td className="px-3 py-3 text-xs">
                  <span className={u.hasMpin ? 'text-emerald-700 font-semibold' : 'text-amber-700 font-medium'}>
                    {u.hasMpin ? 'MPIN Set' : 'Setup on next login'}
                  </span>
                </td>
                <td className="px-3 py-3"><StatusText status={u.isActive ? 'Active' : 'Inactive'} /></td>
                <td className="px-4 py-3 text-right space-x-1.5 whitespace-nowrap">
                  {u.hasMpin && (
                    <button
                      type="button"
                      onClick={async () => { await apiRequest(`/api/users/${u.id}/reset-mpin`, { method: 'PUT' }); await onRefresh(); }}
                      className={btnSecondaryCls}
                    >
                      <KeyRound className="h-3.5 w-3.5" /> Reset MPIN
                    </button>
                  )}
                  <button type="button" onClick={async () => { await apiRequest(`/api/users/${u.id}/toggle`, { method: 'PUT' }); await onRefresh(); }} className={btnSecondaryCls}>
                    {u.isActive ? 'Deactivate' : 'Activate'}
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
        <h2 className="text-sm font-bold text-slate-900 font-display flex items-center gap-2"><Shield className="h-4 w-4 text-[var(--school-primary)]" />Configured Role Matrix</h2>
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3 text-xs">
          {data.roles.map((r) => (
            <div key={r.id} className="p-3 bg-slate-50 rounded-lg border border-slate-200">
              <p className="font-bold text-slate-900">{r.name}</p>
              <p className="text-slate-500 mt-0.5">{r.description}</p>
              <p className="text-[11px] text-slate-400 mt-1.5">{r.modules.length} modules enabled</p>
            </div>
          ))}
        </div>
      </div>

      <Modal open={addOpen} title="Create User Account" onClose={() => setAddOpen(false)} size="md">
        <form onSubmit={createUser} className="space-y-3">
          <Field label="Full Name" required><input required className={inputCls} value={form.fullName} onChange={(e) => setForm({ ...form, fullName: e.target.value })} /></Field>
          <Field label="Email" required><input type="email" required className={inputCls} value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} /></Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Role"><select className={inputCls} value={form.roleSlug} onChange={(e) => setForm({ ...form, roleSlug: e.target.value })}>{data.roles.map((r) => <option key={r.slug} value={r.slug}>{r.name}</option>)}</select></Field>
            <Field label="Phone"><input className={inputCls} value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} /></Field>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Temporary Password (min 6 chars)" required><input type="password" required minLength={6} className={inputCls} value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} /></Field>
            <Field label="Initial MPIN (Optional, 4–6 digits)">
              <input
                type="password"
                inputMode="numeric"
                maxLength={6}
                placeholder="Set now or on 1st login"
                className={`${inputCls} font-mono tracking-widest`}
                value={form.mpin}
                onChange={(e) => setForm({ ...form, mpin: e.target.value.replace(/\D/g, '').slice(0, 6) })}
              />
            </Field>
          </div>
          <div className="flex justify-end gap-2 pt-2"><button type="button" onClick={() => setAddOpen(false)} className={btnSecondaryCls}>Cancel</button><button type="submit" className={btnPrimaryCls}>Create Account</button></div>
        </form>
      </Modal>
    </div>
  );
}

export function SettingsModule({ data, onRefresh }: { data: BootstrapData; onRefresh: () => Promise<void> }) {
  const [school, setSchool] = useState(data.school);
  const [saved, setSaved] = useState('');
  const [busy, setBusy] = useState(false);
  const [retryingDb, setRetryingDb] = useState(false);
  const [dbMessage, setDbMessage] = useState('');
  const [mpinForm, setMpinForm] = useState({ currentMpin: '', currentPassword: '', newMpin: '', confirmMpin: '' });
  const [mpinMsg, setMpinMsg] = useState('');
  const [mpinErr, setMpinErr] = useState('');

  async function updateMyMpin(e: React.FormEvent) {
    e.preventDefault();
    setMpinMsg('');
    setMpinErr('');
    if (!/^\d{4,6}$/.test(mpinForm.newMpin)) {
      setMpinErr('New MPIN must be 4 to 6 numeric digits.');
      return;
    }
    if (mpinForm.newMpin !== mpinForm.confirmMpin) {
      setMpinErr('New MPIN and confirmation do not match.');
      return;
    }
    try {
      await apiRequest('/api/auth/change-mpin', {
        method: 'POST',
        body: JSON.stringify({
          currentMpin: mpinForm.currentMpin,
          currentPassword: mpinForm.currentPassword,
          newMpin: mpinForm.newMpin,
        }),
      });
      setMpinMsg('Your login MPIN has been updated.');
      setMpinForm({ currentMpin: '', currentPassword: '', newMpin: '', confirmMpin: '' });
    } catch (err) {
      setMpinErr(err instanceof Error ? err.message : 'Unable to update MPIN.');
    }
  }

  const restoreInputRef = useRef<HTMLInputElement>(null);
  const [backupBusy, setBackupBusy] = useState(false);
  const [pendingRestore, setPendingRestore] = useState<Record<string, unknown> | null>(null);
  const [pendingRestoreName, setPendingRestoreName] = useState('');

  async function downloadBackup() {
    setBackupBusy(true);
    setDbMessage('');
    try {
      const token = getAuthToken();
      const res = await fetch('/api/backup/export', {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      if (!res.ok) throw new Error('Unable to download backup.');
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      const today = new Date().toISOString().slice(0, 10);
      a.href = url;
      a.download = `schoolos-backup-${today}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      setDbMessage(`Backup downloaded: schoolos-backup-${today}.json`);
    } catch (err) {
      setDbMessage(err instanceof Error ? err.message : 'Backup download failed.');
    } finally {
      setBackupBusy(false);
    }
  }

  async function handleRestoreFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setDbMessage('');
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as Record<string, unknown>;
      if (!parsed || typeof parsed !== 'object' || !parsed.school) {
        throw new Error('Selected file is not a valid SchoolOS JSON backup.');
      }
      setPendingRestore(parsed);
      setPendingRestoreName(file.name);
    } catch (err) {
      setDbMessage(err instanceof Error ? err.message : 'Invalid JSON backup file.');
    } finally {
      if (restoreInputRef.current) restoreInputRef.current.value = '';
    }
  }

  async function confirmRestoreBackup() {
    if (!pendingRestore) return;
    setBackupBusy(true);
    setDbMessage('');
    try {
      const res = await apiRequest<{ ok: boolean; students: number; invoices: number; classes: number }>('/api/backup/restore', {
        method: 'POST',
        body: JSON.stringify(pendingRestore),
      });
      setPendingRestore(null);
      setPendingRestoreName('');
      setDbMessage(`Backup restored (${res.students} students, ${res.classes} classes, ${res.invoices} invoices).`);
      await onRefresh();
    } catch (err) {
      setDbMessage(err instanceof Error ? err.message : 'Restore failed.');
    } finally {
      setBackupBusy(false);
    }
  }

  async function switchStorageMode(mode: 'local' | 'remote') {
    setRetryingDb(true);
    setDbMessage('');
    try {
      const res = await apiRequest<{ ok: boolean; supabase: BootstrapData['supabase'] }>('/api/storage/mode', {
        method: 'POST',
        body: JSON.stringify({ mode }),
      });
      if (mode === 'local') {
        setDbMessage('Local Storage Mode active. All data saves instantly to this server with zero external delays.');
      } else {
        setDbMessage(
          res.ok
            ? `Connected to ${res.supabase.mode === 'supabase-api' ? 'Supabase HTTPS API' : 'PostgreSQL'} (${res.supabase.urlHost}).`
            : 'Could not reach Supabase/PostgreSQL yet; staying safely in Local Storage Mode.',
        );
      }
      await onRefresh();
    } catch (err) {
      setDbMessage(err instanceof Error ? err.message : 'Unable to switch storage mode.');
    } finally {
      setRetryingDb(false);
    }
  }

  const [syncingSupabase, setSyncingSupabase] = useState(false);
  const [testingDb, setTestingDb] = useState(false);
  const [copyingSql, setCopyingSql] = useState<'001' | '002' | '003' | null>(null);
  const [copiedSql, setCopiedSql] = useState<'001' | '002' | '003' | null>(null);
  const [copiedEnvVar, setCopiedEnvVar] = useState<string | null>(null);

  // Auto-Sync & Scheduled Backup state
  const [backupConfig, setBackupConfig] = useState<BackupConfig>(() => ({
    autoBackupEnabled: false,
    backupInterval: 'daily',
    backupTime: '02:00',
    autoSyncToSupabase: false,
    keepLastBackups: 10,
    lastSyncStatus: 'idle',
    lastSyncMessage: '',
    ...(data.backupConfig || {}),
  }));
  const [snapshots, setSnapshots] = useState<BackupSnapshotInfo[]>([]);
  const [scheduleBusy, setScheduleBusy] = useState(false);
  const [snapshotBusy, setSnapshotBusy] = useState(false);
  const [pendingSnapshotRestore, setPendingSnapshotRestore] = useState<string | null>(null);

  async function loadBackupConfigAndSnapshots() {
    try {
      const res = await apiRequest<{
        backupConfig: BackupConfig;
        snapshots: BackupSnapshotInfo[];
      }>('/api/admin/backup-config');
      setBackupConfig(res.backupConfig);
      setSnapshots(res.snapshots || []);
    } catch {
      // Non-blocking on initial mount
    }
  }

  useEffect(() => {
    void loadBackupConfigAndSnapshots();
  }, []);

  async function copyEnvVarName(name: string) {
    try {
      await navigator.clipboard.writeText(name);
      setCopiedEnvVar(name);
      setTimeout(() => setCopiedEnvVar((cur) => (cur === name ? null : cur)), 2000);
    } catch {
      setDbMessage(`Copy this secret key name: ${name}`);
    }
  }

  async function testSupabaseConnection() {
    setTestingDb(true);
    setDbMessage('');
    try {
      const res = await apiRequest<{ ok: boolean; supabase: BootstrapData['supabase'] }>('/api/database/retry', {
        method: 'POST',
      });
      if (res.ok) {
        setDbMessage(`Connection successful! Active mode: ${res.supabase.mode} (${res.supabase.urlHost || 'connected'}).`);
      } else {
        setDbMessage(res.supabase.connectionHint || 'Supabase is not configured or unreachable yet. Add secrets in Settings → Secrets.');
      }
      await onRefresh();
    } catch (err) {
      setDbMessage(err instanceof Error ? err.message : 'Connection test failed.');
    } finally {
      setTestingDb(false);
    }
  }

  async function saveBackupSchedule() {
    setScheduleBusy(true);
    setDbMessage('');
    try {
      const res = await apiRequest<{ backupConfig: BackupConfig; snapshots: BackupSnapshotInfo[] }>('/api/admin/backup-config', {
        method: 'PUT',
        body: JSON.stringify({
          autoBackupEnabled: backupConfig.autoBackupEnabled,
          backupInterval: backupConfig.backupInterval,
          backupTime: backupConfig.backupTime || '02:00',
          autoSyncToSupabase: backupConfig.autoSyncToSupabase,
          keepLastBackups: Math.max(1, Math.min(100, Number(backupConfig.keepLastBackups || 10))),
        }),
      });
      setBackupConfig(res.backupConfig);
      setSnapshots(res.snapshots || []);
      setDbMessage('Auto-backup & Supabase auto-sync schedule saved.');
    } catch (err) {
      setDbMessage(err instanceof Error ? err.message : 'Unable to save backup schedule.');
    } finally {
      setScheduleBusy(false);
    }
  }

  async function createBackupNow() {
    setSnapshotBusy(true);
    setDbMessage('');
    try {
      const res = await apiRequest<{
        ok: boolean;
        snapshot: BackupSnapshotInfo;
        backupConfig: BackupConfig;
        snapshots: BackupSnapshotInfo[];
        syncMessage?: string;
      }>('/api/admin/backup-now', { method: 'POST' });
      setBackupConfig(res.backupConfig);
      setSnapshots(res.snapshots || []);
      setDbMessage(
        `Snapshot created: ${res.snapshot.filename}${res.syncMessage ? ` · ${res.syncMessage}` : ''}`,
      );
      await onRefresh();
    } catch (err) {
      setDbMessage(err instanceof Error ? err.message : 'Failed to create server snapshot.');
    } finally {
      setSnapshotBusy(false);
    }
  }

  async function downloadServerSnapshot(filename: string) {
    try {
      const token = getAuthToken();
      const res = await fetch(`/api/admin/backups/${encodeURIComponent(filename)}/download`, {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      if (!res.ok) throw new Error('Unable to download snapshot.');
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch (err) {
      setDbMessage(err instanceof Error ? err.message : 'Download failed.');
    }
  }

  async function confirmRestoreServerSnapshot() {
    if (!pendingSnapshotRestore) return;
    setSnapshotBusy(true);
    setDbMessage('');
    try {
      const res = await apiRequest<{
        ok: boolean;
        filename: string;
        students: number;
        invoices: number;
        classes: number;
        snapshots: BackupSnapshotInfo[];
      }>(`/api/admin/backups/${encodeURIComponent(pendingSnapshotRestore)}/restore`, {
        method: 'POST',
      });
      setSnapshots(res.snapshots || []);
      setPendingSnapshotRestore(null);
      setDbMessage(`Restored snapshot ${res.filename} (${res.students} students, ${res.classes} classes, ${res.invoices} invoices). Pre-restore safety snapshot saved.`);
      await onRefresh();
    } catch (err) {
      setDbMessage(err instanceof Error ? err.message : 'Snapshot restore failed.');
    } finally {
      setSnapshotBusy(false);
    }
  }

  async function deleteServerSnapshot(filename: string) {
    setSnapshotBusy(true);
    setDbMessage('');
    try {
      const res = await apiRequest<{ ok: boolean; snapshots: BackupSnapshotInfo[] }>(
        `/api/admin/backups/${encodeURIComponent(filename)}`,
        { method: 'DELETE' },
      );
      setSnapshots(res.snapshots || []);
      setDbMessage(`Deleted snapshot ${filename}.`);
    } catch (err) {
      setDbMessage(err instanceof Error ? err.message : 'Could not delete snapshot.');
    } finally {
      setSnapshotBusy(false);
    }
  }

  function formatBytes(bytes: number): string {
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  }

  function bsMonthBadge(bs?: string): string {
    if (!bs || !/^\d{4}-\d{2}-\d{2}$/.test(bs)) return 'Month not set';
    const [yr, mo] = bs.split('-');
    const idx = Math.max(0, Math.min(11, Number(mo) - 1));
    return `${BS_MONTHS_EN[idx]} ${yr}`;
  }

  // Academic Year & Dynamic Examination Config editor
  const [selectedAyId, setSelectedAyId] = useState<string>(
    data.academicYears.find((a) => a.isCurrent)?.id || data.academicYears[0]?.id || '',
  );
  const activeAy = data.academicYears.find((a) => a.id === selectedAyId) || data.academicYears[0];
  const [examDraft, setExamDraft] = useState<ApiExamConfig[]>(() => activeAy?.examConfigs || []);
  const [examMsg, setExamMsg] = useState('');
  const [examErr, setExamErr] = useState('');
  const [newAyOpen, setNewAyOpen] = useState(false);
  const [newAyForm, setNewAyForm] = useState({
    name: `${Number(currentBsYear()) + 1}/${Number(currentBsYear()) + 2}`,
    startDateAd: todayKathmanduAd(),
    endDateAd: todayKathmanduAd(),
    startDateBs: todayKathmanduBs(),
    endDateBs: todayKathmanduBs(),
    examCount: 4,
    setCurrent: true,
  });

  function selectAcademicYear(ayId: string) {
    setSelectedAyId(ayId);
    const found = data.academicYears.find((a) => a.id === ayId);
    setExamDraft(found?.examConfigs ? found.examConfigs.map((c) => ({ ...c })) : []);
    setExamMsg('');
    setExamErr('');
  }

  function applyDraftExamCount(countRaw: number) {
    const count = Math.max(1, Math.min(12, Math.floor(countRaw || 1)));
    const labels = [
      'First Terminal Examination',
      'Second Terminal Examination',
      'Third Terminal Examination',
      'Fourth Terminal Examination',
      'Fifth Terminal Examination',
      'Sixth Terminal Examination',
    ];
    setExamDraft((prev) => {
      const next = prev.slice(0, count);
      while (next.length < count) {
        const idx = next.length;
        const isLast = idx === count - 1 && count > 1;
        next.push({
          id: `excfg-${Date.now()}-${idx}`,
          name: isLast ? 'Final Examination' : (labels[idx] || `Examination ${idx + 1}`),
          order: idx + 1,
          startDateAd: '',
          endDateAd: '',
          startDateBs: '',
          endDateBs: '',
          resultPublishDateAd: '',
          resultPublishDateBs: '',
          status: 'Scheduled',
        });
      }
      return next.map((e, i) => ({ ...e, order: i + 1 }));
    });
  }

  function moveDraftExam(idx: number, dir: -1 | 1) {
    setExamDraft((prev) => {
      const target = idx + dir;
      if (target < 0 || target >= prev.length) return prev;
      const copy = [...prev];
      const [item] = copy.splice(idx, 1);
      copy.splice(target, 0, item);
      return copy.map((e, i) => ({ ...e, order: i + 1 }));
    });
  }

  async function saveExamConfigs() {
    if (!activeAy) return;
    setExamMsg('');
    setExamErr('');
    if (examDraft.length === 0 || examDraft.some((e) => !e.name.trim())) {
      setExamErr('Provide at least one examination with a valid name.');
      return;
    }
    setBusy(true);
    try {
      await apiRequest(`/api/academic-years/${activeAy.id}/exams`, {
        method: 'PUT',
        body: JSON.stringify({
          examConfigs: examDraft.map((e, i) => ({
            id: e.id,
            name: e.name.trim(),
            order: i + 1,
            startDateAd: e.startDateAd || (e.startDateBs ? bsToAd(e.startDateBs) : ''),
            endDateAd: e.endDateAd || (e.endDateBs ? bsToAd(e.endDateBs) : ''),
            startDateBs: e.startDateBs || '',
            endDateBs: e.endDateBs || '',
            resultPublishDateAd: e.resultPublishDateAd || (e.resultPublishDateBs ? bsToAd(e.resultPublishDateBs) : ''),
            resultPublishDateBs: e.resultPublishDateBs || '',
            status: e.status || 'Scheduled',
          })),
        }),
      });
      setExamMsg(`Saved ${examDraft.length} examination(s) with BS months & dates for academic year ${activeAy.name}.`);
      await onRefresh();
    } catch (err) {
      setExamErr(err instanceof Error ? err.message : 'Unable to save examination configuration.');
    } finally {
      setBusy(false);
    }
  }

  async function createNewAcademicYear(e: React.FormEvent) {
    e.preventDefault();
    setExamMsg('');
    setExamErr('');
    setBusy(true);
    try {
      const labels = [
        'First Terminal Examination',
        'Second Terminal Examination',
        'Third Terminal Examination',
        'Fourth Terminal Examination',
        'Fifth Terminal Examination',
      ];
      const count = Math.max(1, Math.min(12, Number(newAyForm.examCount || 4)));
      const examConfigs = Array.from({ length: count }).map((_, idx) => ({
        name: idx === count - 1 && count > 1 ? 'Final Examination' : (labels[idx] || `Examination ${idx + 1}`),
        order: idx + 1,
        status: 'Scheduled' as const,
      }));
      const created = await apiRequest<{ id: string; name: string; examConfigs?: ApiExamConfig[] }>('/api/academic-years', {
        method: 'POST',
        body: JSON.stringify({
          name: newAyForm.name,
          startDateAd: newAyForm.startDateAd,
          endDateAd: newAyForm.endDateAd,
          startDateBs: newAyForm.startDateBs,
          endDateBs: newAyForm.endDateBs,
          setCurrent: newAyForm.setCurrent,
          examConfigs,
        }),
      });
      setNewAyOpen(false);
      setSelectedAyId(created.id);
      setExamDraft(created.examConfigs || []);
      setExamMsg(`Created academic year ${created.name} (previous years preserved safely).`);
      await onRefresh();
    } catch (err) {
      setExamErr(err instanceof Error ? err.message : 'Failed to create academic year.');
    } finally {
      setBusy(false);
    }
  }

  async function syncToSupabaseNow() {
    setSyncingSupabase(true);
    setDbMessage('');
    try {
      const res = await apiRequest<{
        ok: boolean;
        message: string;
        supabase: BootstrapData['supabase'];
        backupConfig?: BackupConfig;
      }>('/api/supabase/sync-now', {
        method: 'POST',
      });
      if (res.backupConfig) setBackupConfig(res.backupConfig);
      setDbMessage(res.message);
      await onRefresh();
    } catch (err) {
      setDbMessage(err instanceof Error ? err.message : 'Supabase sync failed.');
    } finally {
      setSyncingSupabase(false);
    }
  }

  async function copyMigrationSql(which: '001' | '002' | '003') {
    setCopyingSql(which);
    setDbMessage('');
    try {
      const res = await apiRequest<{ sql001: string; sql002: string; sql003?: string }>('/api/supabase/migration');
      const sql = which === '001' ? res.sql001 : which === '002' ? res.sql002 : (res.sql003 || '');
      if (!sql.trim()) {
        throw new Error(`Migration ${which} SQL file is empty or unavailable.`);
      }
      await navigator.clipboard.writeText(sql);
      setCopiedSql(which);
      const fname =
        which === '001'
          ? '001_schoolos_schema.sql'
          : which === '002'
            ? '002_schoolos_complete_sync.sql'
            : '003_accounting_payroll_academic_setup.sql';
      setDbMessage(`Copied migration ${fname} to clipboard. Paste and run it in Supabase SQL Editor.`);
      setTimeout(() => setCopiedSql((cur) => (cur === which ? null : cur)), 2500);
    } catch (err) {
      setDbMessage(err instanceof Error ? err.message : `Failed to copy migration ${which} SQL.`);
    } finally {
      setCopyingSql(null);
    }
  }

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setSaved('');
    try {
      await apiRequest('/api/school', { method: 'PUT', body: JSON.stringify(school) });
      setSaved('School profile and branding updated across all screens & A4 documents.');
      await onRefresh();
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-5">
      <PageHeader title="School Settings & Branding" subtitle="Editable identity, logo, official seal, signatures, colors, and calendar preferences." />
      {saved && <div className="bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs px-4 py-2.5 rounded-xl">{saved}</div>}

      <form onSubmit={save} className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
          <Field label="Official School Name"><input className={inputCls} value={school.officialName} onChange={(e) => setSchool({ ...school, officialName: e.target.value })} /></Field>
          <Field label="Short Name"><input className={inputCls} value={school.shortName} onChange={(e) => setSchool({ ...school, shortName: e.target.value })} /></Field>
          <Field label="School Code / Reg No."><input className={inputCls} value={school.schoolCode} onChange={(e) => setSchool({ ...school, schoolCode: e.target.value })} /></Field>
          <Field label="PAN Number"><input className={inputCls} value={school.panNumber} onChange={(e) => setSchool({ ...school, panNumber: e.target.value })} /></Field>
          <Field label="Phone"><input className={inputCls} value={school.phone} onChange={(e) => setSchool({ ...school, phone: e.target.value })} /></Field>
          <Field label="Principal Name"><input className={inputCls} value={school.principalName} onChange={(e) => setSchool({ ...school, principalName: e.target.value })} /></Field>
          <div className="sm:col-span-2"><Field label="Full Address"><input className={inputCls} value={school.fullAddress} onChange={(e) => setSchool({ ...school, fullAddress: e.target.value })} /></Field></div>
          <Field label="Email"><input type="email" className={inputCls} value={school.email} onChange={(e) => setSchool({ ...school, email: e.target.value })} /></Field>
          <Field label="Primary Brand Color">
            <div className="flex gap-2"><input type="color" value={school.primaryColor} onChange={(e) => setSchool({ ...school, primaryColor: e.target.value })} className="h-9 w-12 rounded border border-slate-200" /><input className={`${inputCls} font-mono`} value={school.primaryColor} onChange={(e) => setSchool({ ...school, primaryColor: e.target.value })} /></div>
          </Field>
          <Field label="Secondary Accent Color">
            <div className="flex gap-2"><input type="color" value={school.secondaryColor} onChange={(e) => setSchool({ ...school, secondaryColor: e.target.value })} className="h-9 w-12 rounded border border-slate-200" /><input className={`${inputCls} font-mono`} value={school.secondaryColor} onChange={(e) => setSchool({ ...school, secondaryColor: e.target.value })} /></div>
          </Field>
          <Field label="Calendar Preference">
            <select className={inputCls} value={school.calendarPreference} onChange={(e) => setSchool({ ...school, calendarPreference: e.target.value as 'BS' | 'AD' })}><option value="BS">Bikram Sambat (BS)</option><option value="AD">Gregorian (AD)</option></select>
          </Field>
        </div>

        <div className="grid sm:grid-cols-3 gap-4 pt-3 border-t border-slate-100">
          <FileUploadField label="School Logo" value={school.logoUrl} category="logo" onChange={(url) => setSchool({ ...school, logoUrl: url })} />
          <FileUploadField label="Official Stamp / Seal" value={school.stampUrl} category="stamp" onChange={(url) => setSchool({ ...school, stampUrl: url })} />
          <FileUploadField label="Principal Signature" value={school.principalSignatureUrl} category="signature" onChange={(url) => setSchool({ ...school, principalSignatureUrl: url })} />
        </div>

        <div className="pt-4 border-t border-slate-100 flex justify-end">
          <button type="submit" disabled={busy} className={btnPrimaryCls}><Save className="h-3.5 w-3.5" />{busy ? 'Saving...' : 'Save Settings'}</button>
        </div>
      </form>

      <div className="bg-white border border-slate-200 rounded-xl p-5 text-xs text-slate-600 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="font-bold text-slate-900 text-sm flex items-center gap-2">
              <Database className="h-4 w-4 text-[var(--school-primary)]" />
              Database, Supabase Setup &amp; Local Backup
            </p>
            <p className="text-xs text-slate-500 mt-0.5 flex items-center gap-1.5">
              {data.supabase.connectionState === 'connected' && (data.supabase.mode === 'postgres' || data.supabase.mode === 'supabase-api') ? (
                <>
                  <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                  <span>
                    {data.supabase.mode === 'supabase-api' ? 'Supabase HTTPS API connected' : 'Cloud PostgreSQL connected'}
                    {data.supabase.urlHost ? ` (${data.supabase.urlHost})` : ''}
                  </span>
                </>
              ) : (
                <>
                  <HardDrive className="h-3.5 w-3.5 text-emerald-600" />
                  <span>Local Mode Active — Fast, offline-ready storage (data/schoolos-store.json)</span>
                </>
              )}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <input ref={restoreInputRef} type="file" accept=".json,application/json" onChange={handleRestoreFile} className="hidden" />
            <button type="button" disabled={backupBusy} onClick={() => void downloadBackup()} className={btnSecondaryCls}>
              <Download className="h-3.5 w-3.5" />
              Download Backup
            </button>
            <button type="button" disabled={backupBusy} onClick={() => restoreInputRef.current?.click()} className={btnSecondaryCls}>
              <Upload className="h-3.5 w-3.5" />
              Restore Backup
            </button>
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
          {[
            { label: 'Students', value: data.students.length },
            { label: 'Classes', value: data.classes.length },
            { label: 'Fee Entries', value: data.feeStructures.length },
            { label: 'Invoices', value: data.feeInvoices.length },
            { label: 'Receipts', value: data.feePayments.length },
          ].map((stat) => (
            <div key={stat.label} className="p-2.5 rounded-lg bg-slate-50 border border-slate-100">
              <p className="text-[11px] text-slate-500">{stat.label}</p>
              <p className="text-sm font-bold font-mono tabular-nums text-slate-900 mt-0.5">{stat.value}</p>
            </div>
          ))}
        </div>

        <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="font-semibold text-slate-900 flex items-center gap-1.5">
              <Cloud className="h-3.5 w-3.5 text-[var(--school-primary)]" />
              Supabase Cloud Connection Checklist
            </p>
            <span className="text-[11px] text-slate-500">
              Add keys in AI Studio Settings → Secrets (never in chat)
            </span>
          </div>

          <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-2">
            {[
              { name: 'SUPABASE_URL', set: Boolean(data.supabase.envChecklist?.hasSupabaseUrl), note: 'HTTPS API (recommended)' },
              { name: 'SUPABASE_SERVICE_ROLE_KEY', set: Boolean(data.supabase.envChecklist?.hasServiceRoleKey), note: 'Server-only sync key' },
              { name: 'SUPABASE_ANON_KEY', set: Boolean(data.supabase.envChecklist?.hasSupabaseAnonKey), note: 'Optional public key' },
              { name: 'DATABASE_URL', set: Boolean(data.supabase.envChecklist?.hasDatabaseUrl), note: 'Optional Pooler URI' },
            ].map((item) => (
              <div
                key={item.name}
                className="flex items-start justify-between gap-2 rounded-lg bg-white border border-slate-200 px-3 py-2"
              >
                <div className="flex items-start gap-2 min-w-0">
                  {item.set ? (
                    <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600 shrink-0 mt-0.5" />
                  ) : (
                    <span className="h-2.5 w-2.5 rounded-full bg-slate-300 shrink-0 mt-1" />
                  )}
                  <div className="min-w-0">
                    <p className="text-[11px] font-mono font-semibold text-slate-800 truncate">{item.name}</p>
                    <p className="text-[10px] text-slate-500">{item.set ? 'Configured' : `Not set · ${item.note}`}</p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => void copyEnvVarName(item.name)}
                  className="p-1 text-slate-400 hover:text-[var(--school-primary)] rounded shrink-0"
                  title={`Copy ${item.name}`}
                >
                  {copiedEnvVar === item.name ? <Check className="h-3 w-3 text-emerald-600" /> : <Copy className="h-3 w-3" />}
                </button>
              </div>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2 pt-1">
            <button
              type="button"
              disabled={testingDb}
              onClick={() => void testSupabaseConnection()}
              className={btnSecondaryCls}
            >
              <Database className={`h-3.5 w-3.5 ${testingDb ? 'animate-pulse' : ''}`} />
              {testingDb ? 'Testing...' : 'Test Connection'}
            </button>
            <button
              type="button"
              disabled={syncingSupabase}
              onClick={() => void syncToSupabaseNow()}
              className={btnPrimaryCls}
            >
              <RefreshCw className={`h-3.5 w-3.5 ${syncingSupabase ? 'animate-spin' : ''}`} />
              {syncingSupabase ? 'Syncing...' : 'Sync Local → Supabase'}
            </button>
            <button
              type="button"
              disabled={copyingSql === '001'}
              onClick={() => void copyMigrationSql('001')}
              className={btnSecondaryCls}
            >
              {copiedSql === '001' ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
              {copiedSql === '001' ? 'Copied SQL 001' : 'Copy SQL 001'}
            </button>
            <button
              type="button"
              disabled={copyingSql === '002'}
              onClick={() => void copyMigrationSql('002')}
              className={btnSecondaryCls}
            >
              {copiedSql === '002' ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
              {copiedSql === '002' ? 'Copied SQL 002' : 'Copy SQL 002'}
            </button>
            <button
              type="button"
              disabled={copyingSql === '003'}
              onClick={() => void copyMigrationSql('003')}
              className={btnSecondaryCls}
            >
              {copiedSql === '003' ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
              {copiedSql === '003' ? 'Copied SQL 003' : 'Copy SQL 003'}
            </button>
          </div>

          <ol className="text-[11px] text-slate-600 space-y-1 list-decimal list-inside pt-1 border-t border-slate-200/80">
            <li>Copy and run <strong>SQL 001</strong>, <strong>SQL 002</strong>, then <strong>SQL 003</strong> in your Supabase Dashboard → SQL Editor.</li>
            <li>Copy the variable names above and add their values in AI Studio <strong>Settings → Secrets</strong> (never stored in browser code).</li>
            <li>Click <strong>Test Connection</strong> and <strong>Sync Local → Supabase</strong> to push all local school records.</li>
          </ol>
        </div>

        {/* Auto-Sync & Scheduled Backup Engine */}
        <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="font-semibold text-slate-900 flex items-center gap-1.5">
                <Clock className="h-3.5 w-3.5 text-[var(--school-primary)]" />
                Auto-Sync &amp; Scheduled Backup
              </p>
              <p className="text-[11px] text-slate-500 mt-0.5">
                Automatic local snapshots saved to <span className="font-mono">data/backups/</span> with optional auto-sync to Supabase when connected.
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={snapshotBusy}
                onClick={() => void createBackupNow()}
                className={btnSecondaryCls}
              >
                <HardDrive className="h-3.5 w-3.5" />
                {snapshotBusy ? 'Creating...' : 'Backup Now'}
              </button>
              <button
                type="button"
                disabled={scheduleBusy}
                onClick={() => void saveBackupSchedule()}
                className={btnPrimaryCls}
              >
                <Save className="h-3.5 w-3.5" />
                {scheduleBusy ? 'Saving...' : 'Save Schedule'}
              </button>
            </div>
          </div>

          <div className="grid sm:grid-cols-3 gap-2.5 text-[11px]">
            <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-100">
              <p className="text-slate-500">Last Local Backup</p>
              <p className="font-semibold text-slate-900 mt-0.5 font-mono">
                {backupConfig.lastBackupBs || 'None yet'}
              </p>
              {backupConfig.lastBackupAt && (
                <p className="text-[10px] text-slate-400 mt-0.5">{new Date(backupConfig.lastBackupAt).toLocaleString()}</p>
              )}
            </div>
            <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-100">
              <p className="text-slate-500">Last Supabase Sync</p>
              <p className="font-semibold text-slate-900 mt-0.5 capitalize">
                {backupConfig.lastSyncStatus === 'ok'
                  ? 'Synced OK'
                  : backupConfig.lastSyncStatus === 'error'
                    ? 'Sync Error'
                    : backupConfig.lastSyncStatus === 'skipped'
                      ? 'Skipped (not configured)'
                      : 'Not synced yet'}
              </p>
              {backupConfig.lastSyncAt && (
                <p className="text-[10px] text-slate-400 mt-0.5">{new Date(backupConfig.lastSyncAt).toLocaleString()}</p>
              )}
            </div>
            <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-100">
              <p className="text-slate-500">Saved Server Snapshots</p>
              <p className="font-semibold text-slate-900 mt-0.5 font-mono">
                {snapshots.length} / {backupConfig.keepLastBackups} max
              </p>
              <p className="text-[10px] text-slate-400 mt-0.5">Older files auto-pruned</p>
            </div>
          </div>

          <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3 pt-1">
            <label className="flex items-center gap-2 text-xs text-slate-700 bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 cursor-pointer">
              <input
                type="checkbox"
                checked={backupConfig.autoBackupEnabled}
                onChange={(e) => setBackupConfig({ ...backupConfig, autoBackupEnabled: e.target.checked })}
              />
              <span className="font-medium">Enable Auto-Backup</span>
            </label>
            <Field label="Schedule Interval">
              <select
                className={`${inputCls} text-xs`}
                value={backupConfig.backupInterval}
                onChange={(e) =>
                  setBackupConfig({
                    ...backupConfig,
                    backupInterval: e.target.value as BackupConfig['backupInterval'],
                  })
                }
              >
                <option value="manual">Manual only</option>
                <option value="hourly">Every Hour</option>
                <option value="every_6h">Every 6 Hours</option>
                <option value="daily">Daily</option>
                <option value="weekly">Weekly (Saturday)</option>
              </select>
            </Field>
            <Field label="Backup Time (KTM)">
              <input
                type="time"
                className={`${inputCls} font-mono text-xs`}
                value={backupConfig.backupTime}
                disabled={backupConfig.backupInterval === 'hourly' || backupConfig.backupInterval === 'every_6h' || backupConfig.backupInterval === 'manual'}
                onChange={(e) => setBackupConfig({ ...backupConfig, backupTime: e.target.value })}
              />
            </Field>
            <Field label="Keep Last N Backups">
              <input
                type="number"
                min={1}
                max={100}
                className={`${inputCls} font-mono text-xs`}
                value={backupConfig.keepLastBackups}
                onChange={(e) => setBackupConfig({ ...backupConfig, keepLastBackups: Number(e.target.value) })}
              />
            </Field>
          </div>

          <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
            <input
              type="checkbox"
              checked={backupConfig.autoSyncToSupabase}
              onChange={(e) => setBackupConfig({ ...backupConfig, autoSyncToSupabase: e.target.checked })}
            />
            <span>Auto-Sync to Supabase after each scheduled or manual backup (runs whenever Supabase secrets are configured)</span>
          </label>

          {snapshots.length > 0 && (
            <div className="border border-slate-200 rounded-lg overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-[11px]">
                  <thead className="bg-slate-50 border-b border-slate-200 text-slate-500">
                    <tr>
                      <th className="px-3 py-2 text-left">Snapshot File</th>
                      <th className="px-3 py-2 text-left">BS Date</th>
                      <th className="px-3 py-2 text-left">Type</th>
                      <th className="px-3 py-2 text-right">Size</th>
                      <th className="px-3 py-2 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {snapshots.map((snap) => (
                      <tr key={snap.filename} className="hover:bg-slate-50/70">
                        <td className="px-3 py-2 font-mono text-slate-800">{snap.filename}</td>
                        <td className="px-3 py-2 font-mono text-slate-600 whitespace-nowrap">{snap.createdBs} BS</td>
                        <td className="px-3 py-2 capitalize text-slate-600">{snap.reason || 'snapshot'}</td>
                        <td className="px-3 py-2 text-right font-mono text-slate-600 whitespace-nowrap">{formatBytes(snap.sizeBytes)}</td>
                        <td className="px-3 py-2 text-right whitespace-nowrap space-x-1">
                          <button
                            type="button"
                            onClick={() => void downloadServerSnapshot(snap.filename)}
                            className="px-2 py-1 rounded border border-slate-200 text-slate-700 hover:bg-slate-100"
                          >
                            Download
                          </button>
                          <button
                            type="button"
                            disabled={snapshotBusy}
                            onClick={() => setPendingSnapshotRestore(snap.filename)}
                            className="px-2 py-1 rounded border border-blue-200 text-blue-700 hover:bg-blue-50"
                          >
                            Restore
                          </button>
                          <button
                            type="button"
                            disabled={snapshotBusy}
                            onClick={() => void deleteServerSnapshot(snap.filename)}
                            className="px-2 py-1 rounded border border-rose-200 text-rose-700 hover:bg-rose-50"
                          >
                            Delete
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>

        {dbMessage && (
          <div className="bg-emerald-50 border border-emerald-200 text-emerald-900 rounded-lg px-3.5 py-2">
            {dbMessage}
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100">
          <span className="text-[11px] text-slate-500">
            All records save automatically on every change. Enable Auto-Backup above for scheduled safety snapshots.
          </span>
          {data.supabase.connectionState === 'connected' && (data.supabase.mode === 'postgres' || data.supabase.mode === 'supabase-api') ? (
            <button
              type="button"
              disabled={retryingDb}
              onClick={() => void switchStorageMode('local')}
              className={btnSecondaryCls}
            >
              Switch to Local Mode
            </button>
          ) : (
            <button
              type="button"
              disabled={retryingDb}
              onClick={() => void switchStorageMode('remote')}
              className="text-[11px] font-medium text-slate-500 hover:text-[var(--school-primary)] flex items-center gap-1"
            >
              <RefreshCw className={`h-3 w-3 ${retryingDb ? 'animate-spin' : ''}`} />
              Connect Cloud Supabase (optional)
            </button>
          )}
        </div>
      </div>

      <Modal
        open={Boolean(pendingRestore)}
        title="Restore Local Backup"
        onClose={() => { setPendingRestore(null); setPendingRestoreName(''); }}
        size="md"
      >
        <div className="space-y-4">
          <p className="text-xs text-slate-600">
            Restore data from <strong>{pendingRestoreName}</strong>? A safety snapshot of your current data will be saved before replacing local records.
          </p>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => { setPendingRestore(null); setPendingRestoreName(''); }} className={btnSecondaryCls}>
              Cancel
            </button>
            <button type="button" disabled={backupBusy} onClick={() => void confirmRestoreBackup()} className={btnPrimaryCls}>
              {backupBusy ? 'Restoring...' : 'Restore Now'}
            </button>
          </div>
        </div>
      </Modal>

      <Modal
        open={Boolean(pendingSnapshotRestore)}
        title="Restore Server Snapshot"
        onClose={() => setPendingSnapshotRestore(null)}
        size="md"
      >
        <div className="space-y-4">
          <p className="text-xs text-slate-600">
            Restore data from server snapshot <strong className="font-mono">{pendingSnapshotRestore}</strong>? A pre-restore safety snapshot will be created automatically before restoring.
          </p>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setPendingSnapshotRestore(null)} className={btnSecondaryCls}>
              Cancel
            </button>
            <button type="button" disabled={snapshotBusy} onClick={() => void confirmRestoreServerSnapshot()} className={btnPrimaryCls}>
              {snapshotBusy ? 'Restoring...' : 'Restore Snapshot'}
            </button>
          </div>
        </div>
      </Modal>
      <form onSubmit={updateMyMpin} className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
        <div>
          <p className="font-bold text-slate-900 text-sm flex items-center gap-2">
            <KeyRound className="h-4 w-4 text-[var(--school-primary)]" />
            My Login MPIN Security
          </p>
          <p className="text-xs text-slate-500 mt-0.5">Change your personal 4–6 digit MPIN required on every login after your password.</p>
        </div>
        {mpinMsg && <div className="bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs px-3.5 py-2 rounded-lg">{mpinMsg}</div>}
        {mpinErr && <div className="bg-rose-50 border border-rose-200 text-rose-800 text-xs px-3.5 py-2 rounded-lg">{mpinErr}</div>}
        <div className="grid sm:grid-cols-4 gap-3">
          <Field label="Current MPIN">
            <input type="password" inputMode="numeric" maxLength={6} className={`${inputCls} font-mono tracking-widest`} value={mpinForm.currentMpin} onChange={(e) => setMpinForm({ ...mpinForm, currentMpin: e.target.value.replace(/\D/g, '').slice(0, 6) })} />
          </Field>
          <Field label="Or Current Password">
            <input type="password" className={inputCls} value={mpinForm.currentPassword} onChange={(e) => setMpinForm({ ...mpinForm, currentPassword: e.target.value })} />
          </Field>
          <Field label="New MPIN (4–6 digits)" required>
            <input type="password" inputMode="numeric" required maxLength={6} className={`${inputCls} font-mono tracking-widest`} value={mpinForm.newMpin} onChange={(e) => setMpinForm({ ...mpinForm, newMpin: e.target.value.replace(/\D/g, '').slice(0, 6) })} />
          </Field>
          <Field label="Confirm New MPIN" required>
            <input type="password" inputMode="numeric" required maxLength={6} className={`${inputCls} font-mono tracking-widest`} value={mpinForm.confirmMpin} onChange={(e) => setMpinForm({ ...mpinForm, confirmMpin: e.target.value.replace(/\D/g, '').slice(0, 6) })} />
          </Field>
        </div>
        <div className="flex justify-end">
          <button type="submit" className={btnPrimaryCls}><KeyRound className="h-3.5 w-3.5" />Update My MPIN</button>
        </div>
      </form>

      {/* Academic Years & Dynamic Examination Configuration */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="font-bold text-slate-900 text-sm flex items-center gap-2">
              <Calendar className="h-4 w-4 text-[var(--school-primary)]" />
              Academic Years &amp; Examination Configuration
            </p>
            <p className="text-xs text-slate-500 mt-0.5">
              Each academic year maintains its own examination count and schedule. Previous academic-year records are never overwritten.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <select
              className={`${inputCls} w-44`}
              value={activeAy?.id || ''}
              onChange={(e) => selectAcademicYear(e.target.value)}
            >
              {data.academicYears.map((ay) => (
                <option key={ay.id} value={ay.id}>
                  {ay.name}{ay.isCurrent ? ' (Active)' : ''}
                </option>
              ))}
            </select>
            <button type="button" onClick={() => setNewAyOpen(true)} className={btnSecondaryCls}>
              <Plus className="h-3.5 w-3.5" /> New Academic Year
            </button>
          </div>
        </div>

        {examMsg && <div className="bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs px-3.5 py-2 rounded-lg">{examMsg}</div>}
        {examErr && <div className="bg-rose-50 border border-rose-200 text-rose-800 text-xs px-3.5 py-2 rounded-lg">{examErr}</div>}

        {activeAy && (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3 bg-slate-50 border border-slate-200 rounded-lg px-3.5 py-2.5 text-xs">
              <div className="flex flex-wrap items-center gap-4">
                <span><strong>Session:</strong> {activeAy.name}</span>
                <span><strong>Start:</strong> {activeAy.startDateBs || activeAy.startDateAd || '-'}</span>
                <span><strong>End:</strong> {activeAy.endDateBs || activeAy.endDateAd || '-'}</span>
                <label className="inline-flex items-center gap-2">
                  <strong>Total Exams:</strong>
                  <input
                    type="number"
                    min="1"
                    max="12"
                    className={`${inputCls} w-16 py-1 px-2 text-center font-mono`}
                    value={examDraft.length}
                    onChange={(e) => applyDraftExamCount(Number(e.target.value))}
                  />
                </label>
              </div>
              <div className="flex gap-2">
                {!activeAy.isCurrent && (
                  <button
                    type="button"
                    onClick={async () => {
                      await apiRequest(`/api/academic-years/${activeAy.id}`, { method: 'PUT', body: JSON.stringify({ setCurrent: true }) });
                      await onRefresh();
                    }}
                    className={btnSecondaryCls}
                  >
                    Set Active Year
                  </button>
                )}
                <button type="button" onClick={() => applyDraftExamCount(examDraft.length + 1)} className={btnSecondaryCls}>
                  <Plus className="h-3.5 w-3.5" /> Add Exam
                </button>
              </div>
            </div>

            <div className="space-y-3">
              {examDraft.map((ex, idx) => (
                <div key={ex.id} className="border border-slate-200 rounded-xl p-3.5 bg-slate-50/40 space-y-3">
                  <div className="flex flex-wrap items-center gap-2.5 justify-between">
                    <div className="flex items-center gap-2 flex-1 min-w-[220px]">
                      <span className="h-7 w-7 rounded-lg bg-blue-100 text-blue-800 text-xs font-bold flex items-center justify-center shrink-0 tabular-nums">
                        {idx + 1}
                      </span>
                      <input
                        className={`${inputCls} py-1.5 text-xs font-medium`}
                        placeholder="Examination name"
                        value={ex.name}
                        onChange={(e) => setExamDraft((prev) => prev.map((item, i) => (i === idx ? { ...item, name: e.target.value } : item)))}
                      />
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-[11px] font-semibold text-blue-700 bg-blue-50 border border-blue-200 rounded-md px-2 py-1 whitespace-nowrap">
                        {bsMonthBadge(ex.startDateBs)}
                      </span>
                      <select
                        className={`${inputCls} w-32 py-1.5 text-xs`}
                        value={ex.status}
                        onChange={(e) => setExamDraft((prev) => prev.map((item, i) => (i === idx ? { ...item, status: e.target.value as ApiExamConfig['status'] } : item)))}
                      >
                        <option>Scheduled</option>
                        <option>Ongoing</option>
                        <option>Completed</option>
                        <option>Published</option>
                      </select>
                      <div className="flex items-center gap-1">
                        <button type="button" onClick={() => moveDraftExam(idx, -1)} disabled={idx === 0} className="p-1.5 text-slate-500 hover:bg-slate-200/70 rounded disabled:opacity-30" title="Move up"><ArrowUp className="h-3.5 w-3.5" /></button>
                        <button type="button" onClick={() => moveDraftExam(idx, 1)} disabled={idx === examDraft.length - 1} className="p-1.5 text-slate-500 hover:bg-slate-200/70 rounded disabled:opacity-30" title="Move down"><ArrowDown className="h-3.5 w-3.5" /></button>
                        <button
                          type="button"
                          disabled={examDraft.length <= 1}
                          onClick={() => setExamDraft((prev) => prev.length > 1 ? prev.filter((_, i) => i !== idx).map((item, i) => ({ ...item, order: i + 1 })) : prev)}
                          className="p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded disabled:opacity-30"
                          title="Remove unused exam"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  </div>

                  <div className="grid md:grid-cols-3 gap-3 pt-1">
                    <div className="space-y-1">
                      <label className="text-[11px] font-semibold text-slate-600 block">
                        Start Date (BS Month &amp; Day)
                      </label>
                      <NepaliDatePicker
                        compact
                        className="w-full"
                        valueAd={ex.startDateAd}
                        valueBs={ex.startDateBs}
                        onChangeBs={(bs) =>
                          setExamDraft((prev) =>
                            prev.map((item, i) => (i === idx ? { ...item, startDateBs: bs, startDateAd: bsToAd(bs) } : item)),
                          )
                        }
                      />
                      <p className="text-[10px] text-slate-400 font-mono">
                        {ex.startDateBs ? `${ex.startDateBs} BS (${ex.startDateAd || bsToAd(ex.startDateBs)} AD)` : 'Select exam start month & date'}
                      </p>
                    </div>
                    <div className="space-y-1">
                      <label className="text-[11px] font-semibold text-slate-600 block">
                        End Date (BS Month &amp; Day)
                      </label>
                      <NepaliDatePicker
                        compact
                        className="w-full"
                        valueAd={ex.endDateAd}
                        valueBs={ex.endDateBs}
                        onChangeBs={(bs) =>
                          setExamDraft((prev) =>
                            prev.map((item, i) => (i === idx ? { ...item, endDateBs: bs, endDateAd: bsToAd(bs) } : item)),
                          )
                        }
                      />
                      <p className="text-[10px] text-slate-400 font-mono">
                        {ex.endDateBs ? `${ex.endDateBs} BS (${ex.endDateAd || bsToAd(ex.endDateBs)} AD)` : 'Select exam end month & date'}
                      </p>
                    </div>
                    <div className="space-y-1">
                      <label className="text-[11px] font-semibold text-slate-600 block">
                        Result Publish Date (BS Month &amp; Day)
                      </label>
                      <NepaliDatePicker
                        compact
                        className="w-full"
                        valueAd={ex.resultPublishDateAd}
                        valueBs={ex.resultPublishDateBs}
                        onChangeBs={(bs) =>
                          setExamDraft((prev) =>
                            prev.map((item, i) => (i === idx ? { ...item, resultPublishDateBs: bs, resultPublishDateAd: bsToAd(bs) } : item)),
                          )
                        }
                      />
                      <p className="text-[10px] text-slate-400 font-mono">
                        {ex.resultPublishDateBs ? `${ex.resultPublishDateBs} BS (${ex.resultPublishDateAd || bsToAd(ex.resultPublishDateBs)} AD)` : 'Select result publish date'}
                      </p>
                    </div>
                  </div>
                </div>
              ))}
            </div>

            <div className="flex justify-end">
              <button type="button" disabled={busy} onClick={() => void saveExamConfigs()} className={btnPrimaryCls}>
                <Save className="h-3.5 w-3.5" /> Save Examination Setup
              </button>
            </div>
          </div>
        )}
      </div>

      <Modal open={newAyOpen} title="Create New Academic Year" onClose={() => setNewAyOpen(false)} size="md">
        <form onSubmit={createNewAcademicYear} className="space-y-4">
          <Field label="Academic Year Name" required>
            <input required className={inputCls} placeholder="e.g. 2084/2085" value={newAyForm.name} onChange={(e) => setNewAyForm({ ...newAyForm, name: e.target.value })} />
          </Field>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Field label="Start Date (BS)" required>
              <NepaliDatePicker
                valueAd={newAyForm.startDateAd}
                valueBs={newAyForm.startDateBs}
                onChangeBs={(bs) => setNewAyForm({ ...newAyForm, startDateBs: bs, startDateAd: bsToAd(bs) })}
              />
            </Field>
            <Field label="End Date (BS)" required>
              <NepaliDatePicker
                valueAd={newAyForm.endDateAd}
                valueBs={newAyForm.endDateBs}
                onChangeBs={(bs) => setNewAyForm({ ...newAyForm, endDateBs: bs, endDateAd: bsToAd(bs) })}
              />
            </Field>
          </div>
          <Field label="Number of Examinations">
            <input type="number" min="1" max="12" className={`${inputCls} font-mono`} value={newAyForm.examCount} onChange={(e) => setNewAyForm({ ...newAyForm, examCount: Number(e.target.value) })} />
          </Field>
          <label className="flex items-center gap-2 text-xs text-slate-700">
            <input type="checkbox" checked={newAyForm.setCurrent} onChange={(e) => setNewAyForm({ ...newAyForm, setCurrent: e.target.checked })} />
            Set as active academic year (previous years stay archived &amp; intact)
          </label>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setNewAyOpen(false)} className={btnSecondaryCls}>Cancel</button>
            <button type="submit" disabled={busy} className={btnPrimaryCls}>{busy ? 'Creating...' : 'Create Year'}</button>
          </div>
        </form>
      </Modal>
    </div>
  );
}

export function AuditModule({ data }: { data: BootstrapData }) {
  return (
    <div className="space-y-5">
      <PageHeader title="Audit Logs" subtitle="Immutable history of logins, admissions, payments, expense approvals, reversals, and certificates." />
      {data.auditLogs.length === 0 ? (
        <EmptyState icon={<History className="h-6 w-6" />} title="No audit events yet" description="Sensitive operations are automatically recorded here." />
      ) : (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-500">
                <tr><th className="px-4 py-3 text-left">Timestamp</th><th className="px-3 py-3 text-left">User / Role</th><th className="px-3 py-3 text-left">Module</th><th className="px-3 py-3 text-left">Action</th><th className="px-4 py-3 text-left">Summary</th></tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {data.auditLogs.map((log) => (
                  <tr key={log.id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-2.5 font-mono text-slate-500 whitespace-nowrap">{new Date(log.createdAt).toLocaleString()}</td>
                    <td className="px-3 py-2.5 font-medium text-slate-800">{log.userName} ({log.roleSlug})</td>
                    <td className="px-3 py-2.5 capitalize text-slate-600">{log.module}</td>
                    <td className="px-3 py-2.5 font-mono text-slate-700">{log.action}</td>
                    <td className="px-4 py-2.5 text-slate-600">{log.summary}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
