import React, { useRef, useState } from 'react';
import { Check, CheckCircle2, Cloud, Copy, Database, Download, HardDrive, History, KeyRound, Plus, RefreshCw, Save, Shield, Upload } from 'lucide-react';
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
import type { BootstrapData } from '../../types.ts';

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
  const [copyingSql, setCopyingSql] = useState<'001' | '002' | null>(null);
  const [copiedSql, setCopiedSql] = useState<'001' | '002' | null>(null);

  async function syncToSupabaseNow() {
    setSyncingSupabase(true);
    setDbMessage('');
    try {
      const res = await apiRequest<{ ok: boolean; message: string; supabase: BootstrapData['supabase'] }>('/api/supabase/sync-now', {
        method: 'POST',
      });
      setDbMessage(res.message);
      await onRefresh();
    } catch (err) {
      setDbMessage(err instanceof Error ? err.message : 'Supabase sync failed.');
    } finally {
      setSyncingSupabase(false);
    }
  }

  async function copyMigrationSql(which: '001' | '002') {
    setCopyingSql(which);
    setDbMessage('');
    try {
      const res = await apiRequest<{ sql001: string; sql002: string }>('/api/supabase/migration');
      const sql = which === '001' ? res.sql001 : res.sql002;
      if (!sql.trim()) {
        throw new Error(`Migration ${which} SQL file is empty or unavailable.`);
      }
      await navigator.clipboard.writeText(sql);
      setCopiedSql(which);
      setDbMessage(`Copied migration ${which === '001' ? '001_schoolos_schema.sql' : '002_schoolos_complete_sync.sql'} to clipboard. Paste and run it in Supabase SQL Editor.`);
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
                className="flex items-start gap-2 rounded-lg bg-white border border-slate-200 px-3 py-2"
              >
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
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2 pt-1">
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
          </div>

          <ol className="text-[11px] text-slate-600 space-y-1 list-decimal list-inside pt-1 border-t border-slate-200/80">
            <li>Copy and run <strong>SQL 001</strong> then <strong>SQL 002</strong> in your Supabase Dashboard → SQL Editor.</li>
            <li>Add <span className="font-mono">SUPABASE_URL</span> and <span className="font-mono">SUPABASE_SERVICE_ROLE_KEY</span> (or IPv4 Session Pooler <span className="font-mono">DATABASE_URL</span>) in AI Studio <strong>Settings → Secrets</strong>.</li>
            <li>Restart/refresh the app and click <strong>Sync Local → Supabase</strong> to push all local school records.</li>
          </ol>
        </div>

        {dbMessage && (
          <div className="bg-emerald-50 border border-emerald-200 text-emerald-900 rounded-lg px-3.5 py-2">
            {dbMessage}
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100">
          <span className="text-[11px] text-slate-500">
            All records save automatically on every change. Download a JSON backup periodically for safety.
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
            Restore data from <strong>{pendingRestoreName}</strong>? This will replace your current local records with the backup contents.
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
