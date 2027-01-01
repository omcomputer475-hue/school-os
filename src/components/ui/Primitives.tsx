import React, { useRef, useState } from 'react';
import { Upload, X, Download, AlertTriangle } from 'lucide-react';
import * as XLSX from 'xlsx';
import { uploadFileDataUrl } from '../../lib/api.ts';

export function PageHeader({
  title,
  subtitle,
  actions,
}: {
  title: string;
  subtitle?: string;
  actions?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between pb-5 border-b border-slate-200/80 mb-6">
      <div className="min-w-0">
        <h1 className="text-2xl font-bold tracking-tight text-slate-900 font-display text-balance">{title}</h1>
        {subtitle && <p className="mt-1 text-sm text-slate-500">{subtitle}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2 shrink-0">{actions}</div>}
    </div>
  );
}

export function StatCard({
  label,
  value,
  subtext,
  tone = 'default',
}: {
  label: string;
  value: string;
  subtext?: string;
  tone?: 'default' | 'brand' | 'positive' | 'warning' | 'danger';
}) {
  const toneText =
    tone === 'brand'
      ? 'text-[var(--school-primary)]'
      : tone === 'positive'
        ? 'text-emerald-700'
        : tone === 'warning'
          ? 'text-amber-700'
          : tone === 'danger'
            ? 'text-rose-700'
            : 'text-slate-900';

  return (
    <div className="bg-white border border-slate-200/90 rounded-xl p-4 sm:p-5">
      <p className="text-xs font-medium text-slate-500">{label}</p>
      <p className={`mt-2 text-xl sm:text-2xl font-bold font-display tabular-nums tracking-tight ${toneText}`}>
        {value}
      </p>
      {subtext && <p className="mt-1 text-xs text-slate-500 tabular-nums">{subtext}</p>}
    </div>
  );
}

export function StatusText({ status }: { status: string }) {
  const s = status.toLowerCase();
  let cls = 'text-slate-600';
  if (['active', 'paid', 'approved', 'published', 'issued', 'present', 'posted', 'returned'].includes(s)) cls = 'text-emerald-700 font-semibold';
  else if (['partial', 'pending', 'review', 'draft', 'late', 'leave', 'on leave'].includes(s)) cls = 'text-amber-700 font-semibold';
  else if (['unpaid', 'overdue', 'rejected', 'absent', 'cancelled', 'reversed', 'suspended', 'withdrawn', 'transferred'].includes(s)) cls = 'text-rose-700 font-semibold';
  return <span className={`text-xs ${cls}`}>{status}</span>;
}

export function EmptyState({
  icon,
  title,
  description,
  action,
}: {
  icon: React.ReactNode;
  title: string;
  description: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="bg-white border border-slate-200 rounded-xl px-6 py-12 text-center">
      <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-xl bg-slate-100 text-slate-500">
        {icon}
      </div>
      <h3 className="text-base font-semibold text-slate-900">{title}</h3>
      <p className="mx-auto mt-1 max-w-md text-sm text-slate-500">{description}</p>
      {action && <div className="mt-5 flex justify-center">{action}</div>}
    </div>
  );
}

export function Modal({
  open,
  title,
  onClose,
  size = 'lg',
  children,
}: {
  open: boolean;
  title: string;
  onClose: () => void;
  size?: 'md' | 'lg' | 'xl';
  children: React.ReactNode;
}) {
  if (!open) return null;
  const maxW = size === 'md' ? 'max-w-lg' : size === 'xl' ? 'max-w-4xl' : 'max-w-2xl';
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 backdrop-blur-[2px] p-3 sm:p-6 no-print">
      <div className={`w-full ${maxW} max-h-[92vh] flex flex-col bg-white rounded-2xl border border-slate-200 shadow-2xl overflow-hidden`}>
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200 shrink-0">
          <h2 className="text-lg font-bold text-slate-900 font-display">{title}</h2>
          <button
            type="button"
            onClick={onClose}
            className="h-8 w-8 flex items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-900 transition-colors"
            aria-label="Close modal"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="p-5 overflow-y-auto thin-scroll flex-1">{children}</div>
      </div>
    </div>
  );
}

export function ConfirmDialog({
  open,
  title,
  message,
  confirmLabel = 'Confirm',
  destructive = false,
  onConfirm,
  onCancel,
}: {
  open: boolean;
  title: string;
  message: string;
  confirmLabel?: string;
  destructive?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-950/55 p-4 no-print">
      <div className="w-full max-w-md bg-white rounded-2xl border border-slate-200 shadow-2xl p-5">
        <div className="flex items-start gap-3">
          <div className={`p-2 rounded-lg shrink-0 ${destructive ? 'bg-rose-50 text-rose-700' : 'bg-blue-50 text-blue-700'}`}>
            <AlertTriangle className="h-5 w-5" />
          </div>
          <div>
            <h3 className="text-base font-bold text-slate-900">{title}</h3>
            <p className="mt-1 text-sm text-slate-600">{message}</p>
          </div>
        </div>
        <div className="mt-5 flex justify-end gap-2">
          <button
            type="button"
            onClick={onCancel}
            className="px-4 py-2 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={onConfirm}
            className={`px-4 py-2 text-xs font-semibold text-white rounded-lg transition-colors ${destructive ? 'bg-rose-600 hover:bg-rose-700' : 'bg-[var(--school-primary)] hover:opacity-90'}`}
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}

export function FileUploadField({
  label,
  value,
  category,
  accept = 'image/png,image/jpeg,image/webp',
  onChange,
  compact = false,
}: {
  label: string;
  value: string;
  category: 'logo' | 'stamp' | 'signature' | 'cover' | 'student' | 'staff' | 'receipt' | 'notice';
  accept?: string;
  onChange: (url: string) => void;
  compact?: boolean;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function handleFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 4 * 1024 * 1024) {
      setError('File must be under 4 MB.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result));
        reader.onerror = () => reject(new Error('Failed to read file.'));
        reader.readAsDataURL(file);
      });
      const url = await uploadFileDataUrl(dataUrl, category);
      onChange(url);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Upload failed.');
    } finally {
      setBusy(false);
      if (inputRef.current) inputRef.current.value = '';
    }
  }

  return (
    <div className="space-y-1.5">
      <label className="block text-xs font-medium text-slate-700">{label}</label>
      <div className={`flex items-center gap-3 ${compact ? '' : 'p-2.5 border border-dashed border-slate-300 rounded-xl bg-slate-50/70'}`}>
        {value && !value.endsWith('.pdf') ? (
          <img
            src={value}
            alt={label}
            referrerPolicy="no-referrer"
            className="h-11 w-11 rounded-lg object-cover border border-slate-200 bg-white shrink-0"
          />
        ) : null}
        <input
          ref={inputRef}
          type="file"
          accept={accept}
          onChange={handleFile}
          className="hidden"
          capture={category === 'student' ? 'user' : undefined}
        />
        <button
          type="button"
          onClick={() => inputRef.current?.click()}
          disabled={busy}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-100 transition-colors disabled:opacity-50"
        >
          <Upload className="h-3.5 w-3.5" />
          {busy ? 'Uploading...' : value ? 'Replace File' : 'Upload File'}
        </button>
        {value && (
          <button
            type="button"
            onClick={() => onChange('')}
            className="text-xs text-rose-600 hover:underline"
          >
            Remove
          </button>
        )}
      </div>
      {error && <p className="text-xs text-rose-600">{error}</p>}
    </div>
  );
}

export function exportRowsToExcel(filename: string, rows: Record<string, unknown>[], sheetName = 'SchoolOS') {
  const ws = XLSX.utils.json_to_sheet(rows);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, sheetName);
  XLSX.writeFile(wb, `${filename}.xlsx`);
}

export function exportRowsToCsv(filename: string, rows: Record<string, unknown>[]) {
  const ws = XLSX.utils.json_to_sheet(rows);
  const csv = XLSX.utils.sheet_to_csv(ws);
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${filename}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}

export function ExportButtons({
  filename,
  rows,
  disabled,
}: {
  filename: string;
  rows: Record<string, unknown>[];
  disabled?: boolean;
}) {
  return (
    <div className="inline-flex items-center gap-1.5">
      <button
        type="button"
        disabled={disabled || rows.length === 0}
        onClick={() => exportRowsToExcel(filename, rows)}
        className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors disabled:opacity-40 whitespace-nowrap"
      >
        <Download className="h-3.5 w-3.5" />
        Excel
      </button>
      <button
        type="button"
        disabled={disabled || rows.length === 0}
        onClick={() => exportRowsToCsv(filename, rows)}
        className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors disabled:opacity-40 whitespace-nowrap"
      >
        <Download className="h-3.5 w-3.5" />
        CSV
      </button>
    </div>
  );
}

export function Field({
  label,
  required,
  children,
}: {
  label: string;
  required?: boolean;
  children: React.ReactNode;
}) {
  return (
    <div className="space-y-1">
      <label className="block text-xs font-medium text-slate-700">
        {label} {required && <span className="text-rose-600">*</span>}
      </label>
      {children}
    </div>
  );
}

export const inputCls =
  'w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[var(--school-primary)]/20 focus:border-[var(--school-primary)] transition-colors';

export const btnPrimaryCls =
  'inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[var(--school-primary)] hover:opacity-92 rounded-lg transition-opacity whitespace-nowrap shrink-0 disabled:opacity-40 cursor-pointer';

export const btnSecondaryCls =
  'inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap shrink-0 disabled:opacity-40 cursor-pointer';
