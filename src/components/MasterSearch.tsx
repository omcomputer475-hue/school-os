import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Search,
  X,
  Users,
  Wallet,
  Receipt,
  GraduationCap,
  Briefcase,
  BookOpen,
  FileSpreadsheet,
  Landmark,
  BadgeDollarSign,
  ScrollText,
  Library,
  Bus,
  Package,
  Megaphone,
  IdCard,
  FileText,
  Printer,
  ArrowRight,
  Compass,
} from 'lucide-react';
import { formatNPR } from '../lib/bsDate.ts';
import type { ApiRole, BootstrapData, ModuleId, PrintDocumentRequest } from '../types.ts';

type CategoryKey =
  | 'all'
  | 'students'
  | 'invoices'
  | 'receipts'
  | 'staff'
  | 'academics'
  | 'finance'
  | 'operations';

interface SearchResultItem {
  id: string;
  category: Exclude<CategoryKey, 'all'>;
  typeLabel: string;
  title: string;
  subtitle: string;
  meta?: string;
  metaTone?: 'default' | 'danger' | 'positive' | 'brand';
  code?: string;
  avatarUrl?: string;
  icon: React.ComponentType<{ className?: string }>;
  onSelect: () => void;
  actions?: { label: string; icon?: React.ComponentType<{ className?: string }>; onClick: () => void }[];
}

const MODULE_LINKS: { id: ModuleId; label: string; keywords: string }[] = [
  { id: 'dashboard', label: 'Dashboard', keywords: 'home overview summary stats' },
  { id: 'students', label: 'Students Directory', keywords: 'std student pupil sibling guardian roll' },
  { id: 'admissions', label: 'New Student Admission', keywords: 'admit enroll register new student due' },
  { id: 'teachers', label: 'Teachers', keywords: 'faculty educator emp staff' },
  { id: 'staff', label: 'Staff Management', keywords: 'employee worker emp hr' },
  { id: 'academics', label: 'Classes & Subjects', keywords: 'grade nursery section syllabus subject' },
  { id: 'attendance', label: 'Daily Attendance', keywords: 'present absent late leave' },
  { id: 'timetable', label: 'Timetable & Routine', keywords: 'schedule class period routine' },
  { id: 'examinations', label: 'Examinations & Marks Entry', keywords: 'exam test marks max marks terminal' },
  { id: 'results', label: 'Results & Marksheets', keywords: 'gpa grade rank pass fail result marksheet' },
  { id: 'quickbill', label: 'Quick Bill / POS Counter', keywords: 'quick bill pos counter receipt lump sum ek mustha' },
  { id: 'termbills', label: 'Term Bills & Family (Daju) Bills', keywords: 'term bill bulk print family sibling daju month exam' },
  { id: 'fees', label: 'Fee Management & Structures', keywords: 'fee inv invoice bill due payment receipt structure class fee' },
  { id: 'expenses', label: 'Expense Management', keywords: 'exp voucher vendor bill spending cost' },
  { id: 'accounting', label: 'Double-Entry Accounting', keywords: 'ledger journal trial balance income sheet' },
  { id: 'payroll', label: 'Staff Payroll', keywords: 'salary payslip pay' },
  { id: 'documents', label: 'ID Cards & Admit Cards', keywords: 'id card admit card bulk print' },
  { id: 'certificates', label: 'TC & Certificates', keywords: 'tc transfer character bonafide study certificate' },
  { id: 'library', label: 'Library Books', keywords: 'book issue return isbn author' },
  { id: 'transport', label: 'Transport Routes', keywords: 'bus van driver route stop' },
  { id: 'inventory', label: 'Inventory & Stock', keywords: 'item stock supply asset' },
  { id: 'communication', label: 'Notices & Communication', keywords: 'notice announcement circular message' },
  { id: 'reports', label: 'Reports & Analytics', keywords: 'export csv report summary' },
  { id: 'users', label: 'Users & Roles', keywords: 'account login mpin permission role' },
  { id: 'settings', label: 'School Settings & MPIN', keywords: 'logo branding school setup database mpin' },
  { id: 'audit', label: 'Audit Logs', keywords: 'history log activity' },
];

export function MasterSearch({
  data,
  role,
  open,
  onOpenChange,
  onNavigate,
  onPrint,
}: {
  data: BootstrapData;
  role?: ApiRole;
  open: boolean;
  onOpenChange: (next: boolean) => void;
  onNavigate: (id: ModuleId) => void;
  onPrint: (req: PrintDocumentRequest) => void;
}) {
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState<CategoryKey>('all');
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  const canSee = (id: ModuleId) => {
    if (!role || role.slug === 'admin') return true;
    return role.modules.includes(id);
  };

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        onOpenChange(!open);
      } else if (e.key === 'Escape' && open) {
        e.preventDefault();
        onOpenChange(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onOpenChange]);

  useEffect(() => {
    if (open) {
      setActiveIndex(0);
      window.setTimeout(() => inputRef.current?.focus(), 20);
    }
  }, [open]);

  const classMap = useMemo(
    () => new Map(data.classes.map((c) => [c.id, c.name])),
    [data.classes],
  );
  const studentMap = useMemo(
    () => new Map(data.students.map((s) => [s.id, s])),
    [data.students],
  );

  const closeAnd = (fn: () => void) => {
    onOpenChange(false);
    setQuery('');
    fn();
  };

  const results = useMemo(() => {
    const q = query.trim().toLowerCase();
    const tokens = q.split(/\s+/).filter(Boolean);
    const matches = (...fields: (string | number | undefined | null)[]) => {
      if (tokens.length === 0) return true;
      const hay = fields
        .filter((f) => f !== undefined && f !== null)
        .join(' ')
        .toLowerCase();
      return tokens.every((tk) => hay.includes(tk));
    };

    const items: SearchResultItem[] = [];

    // 1. Students (STD / ADM)
    if (canSee('students')) {
      const studentMatches = data.students.filter((s) =>
        matches(
          s.fullName,
          s.studentCode,
          s.admissionNumber,
          classMap.get(s.classId),
          `roll ${s.rollNumber}`,
          s.guardianName,
          s.guardianPhone,
          s.fatherName,
          s.motherName,
          s.address,
          s.status,
        ),
      );
      for (const s of studentMatches.slice(0, q ? 20 : 4)) {
        const clsName = classMap.get(s.classId) || 'Class';
        items.push({
          id: `std-${s.id}`,
          category: 'students',
          typeLabel: 'Student',
          code: s.studentCode,
          title: s.fullName,
          subtitle: `${clsName} · Roll ${s.rollNumber} · Adm ${s.admissionNumber}${s.guardianPhone ? ` · ${s.guardianPhone}` : ''}`,
          meta: s.balance > 0 ? `Due ${formatNPR(s.balance)}` : 'Cleared',
          metaTone: s.balance > 0 ? 'danger' : 'positive',
          avatarUrl: s.photoUrl || undefined,
          icon: Users,
          onSelect: () => closeAnd(() => onNavigate('students')),
          actions: [
            {
              label: 'ID Card',
              icon: IdCard,
              onClick: () => closeAnd(() => onPrint({ type: 'id_card', studentId: s.id })),
            },
            {
              label: 'Statement',
              icon: FileText,
              onClick: () => closeAnd(() => onPrint({ type: 'statement', studentId: s.id })),
            },
          ],
        });
      }
    }

    // 2. Fee Invoices (INV)
    if (canSee('fees')) {
      const invMatches = data.feeInvoices.filter((inv) => {
        const st = studentMap.get(inv.studentId);
        return matches(
          inv.invoiceNumber,
          st?.fullName,
          st?.studentCode,
          classMap.get(inv.classId),
          inv.billingPeriod,
          inv.issueDateBs,
          inv.status,
          inv.totalAmount,
          inv.items.map((i) => i.name).join(' '),
        );
      });
      for (const inv of invMatches.slice(0, q ? 20 : 4)) {
        const st = studentMap.get(inv.studentId);
        const due = Math.max(0, inv.totalAmount - inv.paidAmount);
        items.push({
          id: `inv-${inv.id}`,
          category: 'invoices',
          typeLabel: 'Invoice',
          code: inv.invoiceNumber,
          title: `${inv.invoiceNumber} — ${st?.fullName || 'Student'}`,
          subtitle: `${inv.billingPeriod} · ${inv.issueDateBs} BS · Status: ${inv.status}`,
          meta: due > 0 ? `Due ${formatNPR(due)}` : `Paid ${formatNPR(inv.totalAmount)}`,
          metaTone: due > 0 ? 'danger' : 'positive',
          icon: Wallet,
          onSelect: () => closeAnd(() => onPrint({ type: 'invoice', id: inv.id })),
          actions: [
            {
              label: 'Print A4',
              icon: Printer,
              onClick: () => closeAnd(() => onPrint({ type: 'invoice', id: inv.id })),
            },
            {
              label: 'Fees',
              onClick: () => closeAnd(() => onNavigate('fees')),
            },
          ],
        });
      }

      // 3. Fee Receipts / Payments (RCP)
      const payMatches = data.feePayments.filter((p) => {
        const st = studentMap.get(p.studentId);
        return matches(
          p.receiptNumber,
          st?.fullName,
          st?.studentCode,
          p.paymentMethod,
          p.referenceNo,
          p.paymentDateBs,
          p.remarks,
          p.amount,
        );
      });
      for (const p of payMatches.slice(0, q ? 15 : 3)) {
        const st = studentMap.get(p.studentId);
        items.push({
          id: `rcp-${p.id}`,
          category: 'receipts',
          typeLabel: 'Receipt',
          code: p.receiptNumber,
          title: `${p.receiptNumber} — ${st?.fullName || 'Student'}`,
          subtitle: `${p.paymentMethod} · ${p.paymentDateBs} BS${p.referenceNo ? ` · Ref: ${p.referenceNo}` : ''}`,
          meta: formatNPR(p.amount),
          metaTone: 'positive',
          icon: Receipt,
          onSelect: () => closeAnd(() => onPrint({ type: 'receipt', id: p.id })),
          actions: [
            {
              label: 'Print A4',
              icon: Printer,
              onClick: () => closeAnd(() => onPrint({ type: 'receipt', id: p.id })),
            },
          ],
        });
      }
    }

    // 4. Teachers & Staff (EMP)
    if (canSee('teachers') || canSee('staff')) {
      const staffMatches = data.staff.filter((sf) =>
        matches(sf.fullName, sf.employeeCode, sf.kind, sf.position, sf.department, sf.phone, sf.email),
      );
      for (const sf of staffMatches.slice(0, q ? 15 : 2)) {
        const dest: ModuleId = sf.kind === 'teacher' ? 'teachers' : 'staff';
        if (!canSee(dest)) continue;
        items.push({
          id: `staff-${sf.id}`,
          category: 'staff',
          typeLabel: sf.kind === 'teacher' ? 'Teacher' : 'Staff',
          code: sf.employeeCode,
          title: sf.fullName,
          subtitle: `${sf.position} · ${sf.department}${sf.phone ? ` · ${sf.phone}` : ''}`,
          meta: sf.status,
          metaTone: 'default',
          avatarUrl: sf.photoUrl || undefined,
          icon: sf.kind === 'teacher' ? GraduationCap : Briefcase,
          onSelect: () => closeAnd(() => onNavigate(dest)),
        });
      }
    }

    // 5. Academics: Classes, Subjects, Examinations
    if (canSee('academics') && q) {
      for (const c of data.classes.filter((x) => matches(x.name, x.code)).slice(0, 8)) {
        items.push({
          id: `cls-${c.id}`,
          category: 'academics',
          typeLabel: 'Class',
          code: c.code,
          title: c.name,
          subtitle: `Capacity ${c.capacity} · ${c.sections.length} section${c.sections.length === 1 ? '' : 's'}`,
          icon: BookOpen,
          onSelect: () => closeAnd(() => onNavigate('academics')),
        });
      }
      for (const sub of data.subjects.filter((x) => matches(x.name, x.code, x.subjectType, classMap.get(x.classId))).slice(0, 8)) {
        items.push({
          id: `sub-${sub.id}`,
          category: 'academics',
          typeLabel: 'Subject',
          code: sub.code,
          title: sub.name,
          subtitle: `${classMap.get(sub.classId) || 'Class'} · ${sub.subjectType} · FM ${sub.fullMarks}`,
          icon: BookOpen,
          onSelect: () => closeAnd(() => onNavigate('academics')),
        });
      }
    }

    if ((canSee('examinations') || canSee('results')) && q) {
      for (const ex of data.examinations.filter((x) => matches(x.name, x.examType, x.startDateBs, x.status)).slice(0, 8)) {
        items.push({
          id: `exam-${ex.id}`,
          category: 'academics',
          typeLabel: 'Exam',
          title: ex.name,
          subtitle: `${ex.examType} · ${ex.startDateBs} BS · ${ex.status}`,
          icon: FileSpreadsheet,
          onSelect: () => closeAnd(() => onNavigate(canSee('results') ? 'results' : 'examinations')),
        });
      }
    }

    // 6. Finance: Expenses, Accounting Vouchers, Accounts, Payroll
    if (canSee('expenses') && q) {
      for (const ex of data.expenses.filter((x) => matches(x.expenseNumber, x.title, x.category, x.vendor, x.billNumber, x.expenseDateBs, x.amount)).slice(0, 10)) {
        items.push({
          id: `exp-${ex.id}`,
          category: 'finance',
          typeLabel: 'Expense',
          code: ex.expenseNumber,
          title: ex.title,
          subtitle: `${ex.category} · ${ex.vendor || 'Vendor'} · ${ex.expenseDateBs} BS · ${ex.approvalStatus}`,
          meta: formatNPR(ex.amount),
          metaTone: 'danger',
          icon: Receipt,
          onSelect: () => closeAnd(() => onNavigate('expenses')),
          actions: [
            {
              label: 'Voucher',
              icon: Printer,
              onClick: () => closeAnd(() => onPrint({ type: 'expense_voucher', id: ex.id })),
            },
          ],
        });
      }
    }

    if (canSee('accounting') && q) {
      for (const je of data.journalEntries.filter((x) => matches(x.voucherNumber, x.description, x.voucherType, x.referenceModule, x.entryDateBs)).slice(0, 8)) {
        const amt = je.lines.reduce((s, l) => s + Number(l.debit || 0), 0);
        items.push({
          id: `vch-${je.id}`,
          category: 'finance',
          typeLabel: 'Voucher',
          code: je.voucherNumber,
          title: je.description,
          subtitle: `${je.voucherType} · ${je.entryDateBs} BS · ${je.status}`,
          meta: formatNPR(amt),
          icon: Landmark,
          onSelect: () => closeAnd(() => onPrint({ type: 'journal_voucher', id: je.id })),
        });
      }
      for (const acc of data.accounts.filter((x) => matches(x.code, x.name, x.accountType)).slice(0, 6)) {
        items.push({
          id: `acc-${acc.id}`,
          category: 'finance',
          typeLabel: 'Account',
          code: acc.code,
          title: acc.name,
          subtitle: acc.accountType,
          meta: formatNPR(acc.balance),
          icon: Landmark,
          onSelect: () => closeAnd(() => onNavigate('accounting')),
        });
      }
    }

    if (canSee('payroll') && q) {
      for (const pr of data.payrollRuns.filter((x) => matches(x.payrollNumber, x.monthLabel, x.status, x.items.map((i) => i.staffName).join(' '))).slice(0, 6)) {
        items.push({
          id: `pay-${pr.id}`,
          category: 'finance',
          typeLabel: 'Payroll',
          code: pr.payrollNumber,
          title: `Payroll — ${pr.monthLabel}`,
          subtitle: `${pr.items.length} staff · ${pr.dateBs} BS · ${pr.status}`,
          meta: formatNPR(pr.totalNet),
          icon: BadgeDollarSign,
          onSelect: () => closeAnd(() => onNavigate('payroll')),
        });
      }
    }

    // 7. Operations: Certificates (TC), Library, Transport, Inventory, Notices
    if ((canSee('certificates') || canSee('documents')) && q) {
      for (const cert of data.certificates.filter((x) => {
        const st = studentMap.get(x.studentId);
        return matches(x.certificateNumber, x.certificateType, st?.fullName, st?.studentCode, x.issueDateBs);
      }).slice(0, 10)) {
        const st = studentMap.get(cert.studentId);
        items.push({
          id: `cert-${cert.id}`,
          category: 'operations',
          typeLabel: cert.certificateType,
          code: cert.certificateNumber,
          title: `${cert.certificateType} — ${st?.fullName || 'Student'}`,
          subtitle: `${cert.certificateNumber} · ${cert.issueDateBs} BS · ${cert.status}`,
          icon: ScrollText,
          onSelect: () =>
            closeAnd(() =>
              onPrint({
                type: cert.certificateType === 'TC' ? 'tc' : 'certificate',
                id: cert.id,
                studentId: cert.studentId,
              }),
            ),
        });
      }
    }

    if (canSee('library') && q) {
      for (const b of data.libraryBooks.filter((x) => matches(x.bookCode, x.title, x.author, x.isbn, x.category)).slice(0, 6)) {
        items.push({
          id: `book-${b.id}`,
          category: 'operations',
          typeLabel: 'Book',
          code: b.bookCode,
          title: b.title,
          subtitle: `${b.author} · ${b.availableCopies}/${b.quantity} available`,
          icon: Library,
          onSelect: () => closeAnd(() => onNavigate('library')),
        });
      }
    }

    if (canSee('transport') && q) {
      for (const r of data.transportRoutes.filter((x) => matches(x.routeName, x.vehicleNumber, x.driverName, x.driverPhone, x.stops.join(' '))).slice(0, 6)) {
        items.push({
          id: `bus-${r.id}`,
          category: 'operations',
          typeLabel: 'Transport',
          title: r.routeName,
          subtitle: `${r.vehicleNumber} · Driver: ${r.driverName}`,
          meta: `${formatNPR(r.monthlyFee)}/mo`,
          icon: Bus,
          onSelect: () => closeAnd(() => onNavigate('transport')),
        });
      }
    }

    if (canSee('inventory') && q) {
      for (const item of data.inventoryItems.filter((x) => matches(x.itemCode, x.name, x.category, x.location)).slice(0, 6)) {
        items.push({
          id: `item-${item.id}`,
          category: 'operations',
          typeLabel: 'Inventory',
          code: item.itemCode,
          title: item.name,
          subtitle: `${item.category} · ${item.quantity} ${item.unit}`,
          icon: Package,
          onSelect: () => closeAnd(() => onNavigate('inventory')),
        });
      }
    }

    if (canSee('communication') && q) {
      for (const n of data.notices.filter((x) => matches(x.title, x.body, x.audience)).slice(0, 6)) {
        items.push({
          id: `notice-${n.id}`,
          category: 'operations',
          typeLabel: 'Notice',
          title: n.title,
          subtitle: `${n.audience} · ${n.publishDateBs} BS`,
          icon: Megaphone,
          onSelect: () => closeAnd(() => onNavigate('communication')),
        });
      }
    }

    // 8. Quick Navigation Links
    if (q) {
      for (const mod of MODULE_LINKS) {
        if (!canSee(mod.id)) continue;
        if (matches(mod.label, mod.keywords, mod.id)) {
          items.push({
            id: `nav-${mod.id}`,
            category: 'operations',
            typeLabel: 'Page',
            title: `Open ${mod.label}`,
            subtitle: 'Quick jump to module',
            icon: Compass,
            onSelect: () => closeAnd(() => onNavigate(mod.id)),
          });
        }
      }
    }

    return items;
  }, [data, query, classMap, studentMap, role]);

  const counts = useMemo(() => {
    const c: Record<CategoryKey, number> = {
      all: results.length,
      students: 0,
      invoices: 0,
      receipts: 0,
      staff: 0,
      academics: 0,
      finance: 0,
      operations: 0,
    };
    for (const r of results) c[r.category]++;
    return c;
  }, [results]);

  const filteredResults = useMemo(
    () => (category === 'all' ? results : results.filter((r) => r.category === category)),
    [results, category],
  );

  useEffect(() => {
    setActiveIndex(0);
  }, [query, category]);

  function handleInputKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActiveIndex((prev) => Math.min(filteredResults.length - 1, prev + 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActiveIndex((prev) => Math.max(0, prev - 1));
    } else if (e.key === 'Enter' && filteredResults[activeIndex]) {
      e.preventDefault();
      filteredResults[activeIndex].onSelect();
    }
  }

  const tabs: { id: CategoryKey; label: string }[] = [
    { id: 'all', label: 'All' },
    { id: 'students', label: 'Students' },
    { id: 'invoices', label: 'Invoices' },
    { id: 'receipts', label: 'Receipts' },
    { id: 'staff', label: 'Staff' },
    { id: 'academics', label: 'Academics' },
    { id: 'finance', label: 'Finance' },
    { id: 'operations', label: 'More' },
  ];

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/50 backdrop-blur-[2px] flex items-start justify-center p-3 sm:p-6 pt-10 sm:pt-16 no-print"
      onClick={() => onOpenChange(false)}
    >
      <div
        className="w-full max-w-2xl bg-white rounded-2xl shadow-2xl border border-slate-200 overflow-hidden flex flex-col max-h-[82vh]"
        onClick={(e) => e.stopPropagation()}
      >
            {/* Input Bar */}
            <div className="flex items-center gap-3 px-4 py-3.5 border-b border-slate-200">
              <Search className="h-5 w-5 text-[var(--school-primary)] shrink-0" />
              <input
                ref={inputRef}
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                onKeyDown={handleInputKeyDown}
                placeholder="Search everything: student name, STD, INV, RCP, phone, expense, TC, class..."
                className="flex-1 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none bg-transparent"
              />
              {query && (
                <button
                  type="button"
                  onClick={() => setQuery('')}
                  className="text-xs font-medium text-slate-500 hover:text-slate-800 px-1.5 py-0.5 rounded"
                >
                  Clear
                </button>
              )}
              <button
                type="button"
                onClick={() => onOpenChange(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100"
                aria-label="Close search"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Category Tabs */}
            <div className="px-3 py-2 border-b border-slate-100 bg-slate-50/70 flex items-center gap-1 overflow-x-auto thin-scroll">
              {tabs.map((tab) => {
                const count = counts[tab.id];
                const isSelected = category === tab.id;
                if (tab.id !== 'all' && count === 0 && !isSelected) return null;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setCategory(tab.id)}
                    className={`px-2.5 py-1 text-xs font-semibold rounded-lg whitespace-nowrap transition-colors ${
                      isSelected
                        ? 'bg-[var(--school-primary)] text-white shadow-sm'
                        : 'text-slate-600 hover:bg-slate-200/70'
                    }`}
                  >
                    {tab.label}
                    <span className={`ml-1.5 font-mono text-[10px] ${isSelected ? 'text-white/80' : 'text-slate-400'}`}>
                      {count}
                    </span>
                  </button>
                );
              })}
            </div>

            {/* Results List */}
            <div className="flex-1 overflow-y-auto divide-y divide-slate-100">
              {!query.trim() && (
                <div className="px-4 py-2 bg-blue-50/40 border-b border-slate-100 text-[11px] text-slate-600 flex flex-wrap items-center justify-between gap-2">
                  <span>Showing recent records across SchoolOS. Type any name, phone, STD, INV, RCP, or TC number to search.</span>
                </div>
              )}

              {filteredResults.length === 0 ? (
                <div className="py-12 px-6 text-center space-y-1.5">
                  <p className="text-sm font-semibold text-slate-800">No matches found for &ldquo;{query}&rdquo;</p>
                  <p className="text-xs text-slate-500">
                    Try searching by student name, STD/ADM code, INV invoice number, RCP receipt number, phone, or class name.
                  </p>
                </div>
              ) : (
                filteredResults.map((item, idx) => {
                  const Icon = item.icon;
                  const isActive = idx === activeIndex;
                  return (
                    <div
                      key={item.id}
                      onMouseEnter={() => setActiveIndex(idx)}
                      onClick={item.onSelect}
                      className={`px-4 py-2.5 flex items-center gap-3 cursor-pointer transition-colors ${
                        isActive ? 'bg-blue-50/70' : 'hover:bg-slate-50'
                      }`}
                    >
                      {item.avatarUrl ? (
                        <img
                          src={item.avatarUrl}
                          alt={item.title}
                          referrerPolicy="no-referrer"
                          className="h-9 w-9 rounded-lg object-cover border border-slate-200 shrink-0"
                        />
                      ) : (
                        <div className="h-9 w-9 rounded-lg bg-slate-100 text-slate-600 flex items-center justify-center shrink-0">
                          <Icon className="h-4 w-4" />
                        </div>
                      )}

                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <span className="text-[10px] font-bold uppercase tracking-wide text-[var(--school-primary)] shrink-0">
                            {item.typeLabel}
                          </span>
                          <p className="text-sm font-semibold text-slate-900 truncate">{item.title}</p>
                        </div>
                        <p className="text-xs text-slate-500 truncate mt-0.5">{item.subtitle}</p>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        {item.meta && (
                          <span
                            className={`hidden sm:inline font-mono text-xs font-semibold tabular-nums ${
                              item.metaTone === 'danger'
                                ? 'text-rose-700'
                                : item.metaTone === 'positive'
                                  ? 'text-emerald-700'
                                  : 'text-slate-600'
                            }`}
                          >
                            {item.meta}
                          </span>
                        )}
                        {item.actions?.map((act) => {
                          const ActIcon = act.icon;
                          return (
                            <button
                              key={act.label}
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                act.onClick();
                              }}
                              className="hidden sm:inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold text-slate-700 bg-white border border-slate-200 hover:border-[var(--school-primary)] hover:text-[var(--school-primary)] rounded-md"
                            >
                              {ActIcon && <ActIcon className="h-3 w-3" />}
                              {act.label}
                            </button>
                          );
                        })}
                        <ArrowRight className={`h-3.5 w-3.5 ${isActive ? 'text-[var(--school-primary)]' : 'text-slate-300'}`} />
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            {/* Footer Hints */}
            <div className="px-4 py-2 bg-slate-50 border-t border-slate-200 flex items-center justify-between text-[11px] text-slate-500">
              <span>{filteredResults.length} result{filteredResults.length === 1 ? '' : 's'}</span>
              <span className="hidden sm:inline">↑↓ to navigate · Enter to open · Esc to close</span>
            </div>
          </div>
        </div>
  );
}

export function MasterSearchTrigger({ onOpen }: { onOpen: () => void }) {
  return (
    <>
      <button
        type="button"
        onClick={onOpen}
        className="hidden sm:flex items-center gap-2.5 w-52 md:w-64 lg:w-80 px-3 py-1.5 rounded-xl bg-slate-100/90 hover:bg-slate-200/70 border border-slate-200/80 text-slate-500 text-xs transition-colors"
        aria-label="Master Search"
      >
        <Search className="h-3.5 w-3.5 shrink-0 text-slate-400" />
        <span className="flex-1 text-left truncate">Search STD, INV, RCP, staff, fees...</span>
        <kbd className="hidden lg:inline-flex items-center px-1.5 py-0.5 text-[10px] font-mono font-semibold text-slate-500 bg-white border border-slate-200 rounded">
          Ctrl K
        </kbd>
      </button>

      <button
        type="button"
        onClick={onOpen}
        className="sm:hidden p-2 rounded-lg text-slate-600 bg-slate-100 hover:bg-slate-200/80"
        aria-label="Master Search"
      >
        <Search className="h-4 w-4" />
      </button>
    </>
  );
}
