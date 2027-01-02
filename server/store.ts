import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type {
  Account,
  BackupConfig,
  ExamConfig,
  ExamInstallment,
  JournalEntry,
  JournalLine,
  PublicUser,
  RoleDefinition,
  SchoolDatabase,
  StudentLedgerEntry,
  TeacherSalaryEntry,
  UserAccount,
} from './types.ts';
import { adToBs, currentBsYear, todayKathmanduAd, todayKathmanduBs } from '../src/lib/bsDate.ts';
import {
  getPostgresStatus,
  isLocalOnlyMode,
  loadDbFromPostgres,
  retryPostgresConnection,
  saveDbToPostgres,
  setLocalOnlyMode,
} from './pgStore.ts';

const DATA_DIR = path.resolve(process.cwd(), 'data');
const UPLOAD_DIR = path.resolve(DATA_DIR, 'uploads');
const STORE_PATH = path.resolve(DATA_DIR, 'schoolos-store.json');

export function ensureDirectories() {
  if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
  if (!fs.existsSync(UPLOAD_DIR)) fs.mkdirSync(UPLOAD_DIR, { recursive: true });
}

export function getUploadDir(): string {
  ensureDirectories();
  return UPLOAD_DIR;
}

// Optional Supabase client (only active when both server env vars are configured)
let cachedSupabase: SupabaseClient | null = null;
export interface SupabaseStatusInfo {
  configured: boolean;
  urlHost: string;
  mode: 'postgres' | 'supabase-api' | 'local-store';
  connectionState?: 'connected' | 'fallback' | 'unconfigured';
  connectionHint?: string;
  envChecklist?: {
    hasDatabaseUrl: boolean;
    hasSupabaseUrl: boolean;
    hasSupabaseAnonKey: boolean;
    hasServiceRoleKey: boolean;
    storageModeEnv: string;
  };
}

export function getSupabaseEnvChecklist() {
  return {
    hasDatabaseUrl: Boolean(process.env.DATABASE_URL?.trim()),
    hasSupabaseUrl: Boolean(process.env.SUPABASE_URL?.trim()),
    hasSupabaseAnonKey: Boolean(process.env.SUPABASE_ANON_KEY?.trim()),
    hasServiceRoleKey: Boolean(process.env.SUPABASE_SERVICE_ROLE_KEY?.trim()),
    storageModeEnv: process.env.STORAGE_MODE?.trim().toLowerCase() || 'auto',
  };
}

export function getSupabaseStatus(): SupabaseStatusInfo {
  const envChecklist = getSupabaseEnvChecklist();
  if (isLocalOnlyMode()) {
    return { configured: false, urlHost: '', mode: 'local-store', connectionState: 'unconfigured', envChecklist };
  }
  const pg = getPostgresStatus();
  if (pg.configured) {
    return {
      configured: pg.connectionState === 'connected',
      urlHost: pg.host,
      mode: 'postgres',
      connectionState: pg.connectionState,
      connectionHint: pg.hint,
      envChecklist,
    };
  }
  const url = process.env.SUPABASE_URL?.trim() || '';
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim() || '';
  if (!url || !serviceKey) {
    return { configured: false, urlHost: '', mode: 'local-store', connectionState: 'unconfigured', envChecklist };
  }
  try {
    const parsed = new URL(url);
    return { configured: true, urlHost: parsed.host, mode: 'supabase-api', connectionState: 'connected', envChecklist };
  } catch {
    return { configured: false, urlHost: '', mode: 'local-store', connectionState: 'unconfigured', envChecklist };
  }
}

export function getSupabaseAdmin(): SupabaseClient | null {
  const status = getSupabaseStatus();
  if (status.mode !== 'supabase-api') return null;
  if (!cachedSupabase) {
    cachedSupabase = createClient(
      process.env.SUPABASE_URL!.trim(),
      process.env.SUPABASE_SERVICE_ROLE_KEY!.trim(),
      { auth: { persistSession: false, autoRefreshToken: false } },
    );
  }
  return cachedSupabase;
}

// Password hashing via scrypt with random per-user salt
export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const [salt, expectedHex] = storedHash.split(':');
  if (!salt || !expectedHex) return false;
  const derived = crypto.scryptSync(password, salt, 64);
  const expected = Buffer.from(expectedHex, 'hex');
  if (derived.length !== expected.length) return false;
  return crypto.timingSafeEqual(derived, expected);
}

export function sanitizeUser(user: UserAccount): PublicUser {
  const {
    passwordHash: _removed,
    mpinHash,
    mpinFailedAttempts: _attempts,
    mpinLockedUntil: _locked,
    ...rest
  } = user;
  void _removed;
  void _attempts;
  void _locked;
  return {
    ...rest,
    hasMpin: Boolean(mpinHash),
  };
}

const ALL_MODULES = [
  'dashboard',
  'setup',
  'students',
  'admissions',
  'families',
  'teachers',
  'staff',
  'academics',
  'attendance',
  'timetable',
  'examinations',
  'results',
  'quickbill',
  'termbills',
  'fees',
  'expenses',
  'accounting',
  'payroll',
  'library',
  'transport',
  'inventory',
  'documents',
  'certificates',
  'communication',
  'reports',
  'users',
  'settings',
  'audit',
];

export function defaultRoles(): RoleDefinition[] {
  return [
    {
      id: 'role-admin',
      name: 'Super Admin',
      slug: 'admin',
      description: 'Full access to all SchoolOS modules, financials, users, and configuration.',
      isSystem: true,
      modules: ALL_MODULES,
      permissions: { view: true, create: true, edit: true, delete: true, approve: true, print: true, export: true, publish: true, manageSettings: true },
    },
    {
      id: 'role-principal',
      name: 'Principal',
      slug: 'principal',
      description: 'School leadership with approvals, academic oversight, certificates, and reports.',
      isSystem: true,
      modules: ALL_MODULES.filter((m) => m !== 'users'),
      permissions: { view: true, create: true, edit: true, delete: false, approve: true, print: true, export: true, publish: true, manageSettings: false },
    },
    {
      id: 'role-accountant',
      name: 'Accountant',
      slug: 'accountant',
      description: 'Manages fee billing, payments, expenses, double-entry accounting, and payroll.',
      isSystem: true,
      modules: ['dashboard', 'students', 'families', 'quickbill', 'termbills', 'fees', 'expenses', 'accounting', 'payroll', 'inventory', 'documents', 'reports', 'communication'],
      permissions: { view: true, create: true, edit: true, delete: false, approve: false, print: true, export: true, publish: false, manageSettings: false },
    },
    {
      id: 'role-teacher',
      name: 'Teacher',
      slug: 'teacher',
      description: 'Manages attendance, marks entry, timetable, homework, and notices.',
      isSystem: true,
      modules: ['dashboard', 'students', 'academics', 'attendance', 'timetable', 'examinations', 'results', 'communication'],
      permissions: { view: true, create: true, edit: true, delete: false, approve: false, print: true, export: false, publish: false, manageSettings: false },
    },
    {
      id: 'role-class-teacher',
      name: 'Class Teacher',
      slug: 'class_teacher',
      description: 'Extended teacher access including class reports and marksheets.',
      isSystem: true,
      modules: ['dashboard', 'students', 'academics', 'attendance', 'timetable', 'examinations', 'results', 'documents', 'communication', 'reports'],
      permissions: { view: true, create: true, edit: true, delete: false, approve: false, print: true, export: true, publish: false, manageSettings: false },
    },
    {
      id: 'role-receptionist',
      name: 'Receptionist',
      slug: 'receptionist',
      description: 'Handles admissions, student profiles, fee inquiries, and notices.',
      isSystem: true,
      modules: ['dashboard', 'students', 'admissions', 'families', 'quickbill', 'termbills', 'fees', 'documents', 'certificates', 'communication'],
      permissions: { view: true, create: true, edit: true, delete: false, approve: false, print: true, export: false, publish: false, manageSettings: false },
    },
    {
      id: 'role-librarian',
      name: 'Librarian',
      slug: 'librarian',
      description: 'Manages books, issues, returns, and overdue fines.',
      isSystem: true,
      modules: ['dashboard', 'students', 'library', 'communication', 'reports'],
      permissions: { view: true, create: true, edit: true, delete: false, approve: false, print: true, export: true, publish: false, manageSettings: false },
    },
    {
      id: 'role-transport',
      name: 'Transport Manager',
      slug: 'transport_manager',
      description: 'Manages vehicles, routes, stops, and student transport assignments.',
      isSystem: true,
      modules: ['dashboard', 'students', 'transport', 'expenses', 'communication', 'reports'],
      permissions: { view: true, create: true, edit: true, delete: false, approve: false, print: true, export: true, publish: false, manageSettings: false },
    },
    {
      id: 'role-inventory',
      name: 'Inventory Manager',
      slug: 'inventory_manager',
      description: 'Manages school stock items, adjustments, and suppliers.',
      isSystem: true,
      modules: ['dashboard', 'inventory', 'expenses', 'communication', 'reports'],
      permissions: { view: true, create: true, edit: true, delete: false, approve: false, print: true, export: true, publish: false, manageSettings: false },
    },
    {
      id: 'role-hr',
      name: 'HR Manager',
      slug: 'hr_manager',
      description: 'Manages teachers, non-teaching staff, leaves, and payroll.',
      isSystem: true,
      modules: ['dashboard', 'teachers', 'staff', 'attendance', 'payroll', 'communication', 'reports'],
      permissions: { view: true, create: true, edit: true, delete: false, approve: true, print: true, export: true, publish: false, manageSettings: false },
    },
    {
      id: 'role-auditor',
      name: 'Auditor',
      slug: 'auditor',
      description: 'Read-only access to financial statements, ledgers, reports, and audit logs.',
      isSystem: true,
      modules: ['dashboard', 'fees', 'expenses', 'accounting', 'payroll', 'reports', 'audit'],
      permissions: { view: true, create: false, edit: false, delete: false, approve: false, print: true, export: true, publish: false, manageSettings: false },
    },
    {
      id: 'role-student',
      name: 'Student',
      slug: 'student',
      description: 'Portal access to personal attendance, timetable, results, and notices.',
      isSystem: true,
      modules: ['dashboard', 'attendance', 'timetable', 'results', 'documents', 'communication'],
      permissions: { view: true, create: false, edit: false, delete: false, approve: false, print: true, export: false, publish: false, manageSettings: false },
    },
    {
      id: 'role-parent',
      name: 'Parent / Guardian',
      slug: 'parent',
      description: 'Portal access for linked children including fees, results, and attendance.',
      isSystem: true,
      modules: ['dashboard', 'attendance', 'timetable', 'results', 'fees', 'documents', 'communication'],
      permissions: { view: true, create: false, edit: false, delete: false, approve: false, print: true, export: false, publish: false, manageSettings: false },
    },
  ];
}

export function defaultChartOfAccounts(): Account[] {
  return [
    { id: 'acc-1001', code: '1001', name: 'Cash in Hand', accountType: 'Asset', isCashOrBank: true, openingBalance: 0 },
    { id: 'acc-1010', code: '1010', name: 'Primary Bank Account', accountType: 'Asset', isCashOrBank: true, openingBalance: 0 },
    { id: 'acc-1100', code: '1100', name: 'Student Fee Receivable', accountType: 'Asset', isCashOrBank: false, openingBalance: 0 },
    { id: 'acc-1200', code: '1200', name: 'School Furniture & Equipment', accountType: 'Asset', isCashOrBank: false, openingBalance: 0 },
    { id: 'acc-2001', code: '2001', name: 'Advance Fee Liability', accountType: 'Liability', isCashOrBank: false, openingBalance: 0 },
    { id: 'acc-2100', code: '2100', name: 'Supplier Payables', accountType: 'Liability', isCashOrBank: false, openingBalance: 0 },
    { id: 'acc-2200', code: '2200', name: 'Salary Payables', accountType: 'Liability', isCashOrBank: false, openingBalance: 0 },
    { id: 'acc-3001', code: '3001', name: 'School General Fund / Equity', accountType: 'Equity', isCashOrBank: false, openingBalance: 0 },
    { id: 'acc-4001', code: '4001', name: 'Student Tuition & Fee Income', accountType: 'Income', isCashOrBank: false, openingBalance: 0 },
    { id: 'acc-4010', code: '4010', name: 'Admission & Annual Fee Income', accountType: 'Income', isCashOrBank: false, openingBalance: 0 },
    { id: 'acc-4020', code: '4020', name: 'Examination & Other Income', accountType: 'Income', isCashOrBank: false, openingBalance: 0 },
    { id: 'acc-4030', code: '4030', name: 'Donations & Grants', accountType: 'Income', isCashOrBank: false, openingBalance: 0 },
    { id: 'acc-5001', code: '5001', name: 'Salary & Payroll Expense', accountType: 'Expense', isCashOrBank: false, openingBalance: 0 },
    { id: 'acc-5010', code: '5010', name: 'Utilities (Electricity, Water, Internet)', accountType: 'Expense', isCashOrBank: false, openingBalance: 0 },
    { id: 'acc-5020', code: '5020', name: 'Maintenance & Operations Expense', accountType: 'Expense', isCashOrBank: false, openingBalance: 0 },
    { id: 'acc-5030', code: '5030', name: 'Stationery, Printing & Supplies', accountType: 'Expense', isCashOrBank: false, openingBalance: 0 },
    { id: 'acc-5040', code: '5040', name: 'Transport & Fuel Expense', accountType: 'Expense', isCashOrBank: false, openingBalance: 0 },
    { id: 'acc-5050', code: '5050', name: 'Fee Discount & Scholarship Allowed', accountType: 'Expense', isCashOrBank: false, openingBalance: 0 },
    { id: 'acc-5099', code: '5099', name: 'General Administrative Expense', accountType: 'Expense', isCashOrBank: false, openingBalance: 0 },
  ];
}

export function defaultFeeCategories() {
  return [
    { id: 'fcat-tuition', name: 'Monthly Tuition Fee', frequency: 'Monthly' as const, isMandatory: true },
    { id: 'fcat-admission', name: 'Admission Fee', frequency: 'One-Time' as const, isMandatory: true },
    { id: 'fcat-annual', name: 'Annual Fee', frequency: 'Annual' as const, isMandatory: true },
    { id: 'fcat-exam', name: 'Examination Fee', frequency: 'Per-Exam' as const, isMandatory: true },
    { id: 'fcat-computer', name: 'Computer Fee', frequency: 'Monthly' as const, isMandatory: false },
    { id: 'fcat-lab', name: 'Laboratory Fee', frequency: 'Monthly' as const, isMandatory: false },
    { id: 'fcat-library', name: 'Library Fee', frequency: 'Annual' as const, isMandatory: false },
    { id: 'fcat-transport', name: 'Transportation Fee', frequency: 'Monthly' as const, isMandatory: false },
    { id: 'fcat-sports', name: 'Sports & Activity Fee', frequency: 'Annual' as const, isMandatory: false },
  ];
}

export function defaultBackupConfig(): BackupConfig {
  return {
    autoBackupEnabled: false,
    backupInterval: 'daily',
    backupTime: '02:00',
    autoSyncToSupabase: false,
    keepLastBackups: 10,
    lastSyncStatus: 'idle',
    lastSyncMessage: '',
  };
}

function createEmptyDb(): SchoolDatabase {
  const now = new Date().toISOString();
  const bsYear = currentBsYear();
  return {
    localOnlyMode: true,
    backupConfig: defaultBackupConfig(),
    school: {
      setupCompleted: false,
      officialName: '',
      shortName: '',
      registrationNumber: '',
      schoolCode: '',
      panNumber: '',
      schoolType: 'Institutional / Private',
      schoolLevel: 'Nursery – Grade 12',
      province: 'Bagmati Province',
      district: 'Kathmandu',
      municipality: '',
      wardNumber: '',
      fullAddress: '',
      phone: '',
      altPhone: '',
      email: '',
      website: '',
      establishedDate: '',
      principalName: '',
      description: '',
      logoUrl: '',
      coverImageUrl: '',
      principalSignatureUrl: '',
      authorizedSignatureUrl: '',
      stampUrl: '',
      primaryColor: '#1D4ED8',
      secondaryColor: '#0284C7',
      headerStyle: 'classic',
      footerText: 'Issued via SchoolOS · Developed by Orlixa Labs',
      logoPosition: 'left',
      calendarPreference: 'BS',
      language: 'en',
      openingTime: '09:30',
      closingTime: '16:00',
      weeklyHolidays: ['Saturday'],
      updatedAt: now,
    },
    sequences: {},
    roles: defaultRoles(),
    users: [],
    academicYears: [
      {
        id: 'ay-current',
        name: `${bsYear}/${Number(bsYear) + 1}`,
        startDateAd: `${new Date().getFullYear()}-04-14`,
        endDateAd: `${new Date().getFullYear() + 1}-04-13`,
        startDateBs: `${bsYear}-01-01`,
        endDateBs: `${bsYear}-12-30`,
        isCurrent: true,
        isArchived: false,
      },
    ],
    classes: [],
    subjects: [],
    timetable: [],
    homework: [],
    students: [],
    staff: [],
    leaves: [],
    attendance: [],
    examinations: [],
    marks: [],
    feeCategories: defaultFeeCategories(),
    feeStructures: [],
    feeInvoices: [],
    feePayments: [],
    studentFeePlans: [],
    studentLedger: [],
    families: [],
    teacherSalaryLedger: [],
    otherIncomes: [],
    accounts: defaultChartOfAccounts(),
    journalEntries: [],
    expenses: [],
    suppliers: [],
    purchases: [],
    payrollRuns: [],
    assets: [],
    budgets: [],
    certificates: [],
    libraryBooks: [],
    bookIssues: [],
    transportRoutes: [],
    inventoryItems: [],
    stockLogs: [],
    notices: [],
    auditLogs: [],
    documentTemplate: {
      showLogo: true,
      showStudentPhoto: true,
      showQrRef: true,
      showNepaliSubtitle: true,
      defaultOrientation: 'portrait',
      accentBorder: true,
    },
  };
}

let memoryDb: SchoolDatabase | null = null;

export function loadDb(): SchoolDatabase {
  if (memoryDb) return memoryDb;
  ensureDirectories();
  if (fs.existsSync(STORE_PATH)) {
    try {
      const raw = fs.readFileSync(STORE_PATH, 'utf8');
      const parsed = JSON.parse(raw) as Partial<SchoolDatabase>;
      memoryDb = { ...createEmptyDb(), ...parsed };
      if (!memoryDb.roles?.length) memoryDb.roles = defaultRoles();
      if (!memoryDb.accounts?.length) memoryDb.accounts = defaultChartOfAccounts();
      if (!memoryDb.feeCategories?.length) memoryDb.feeCategories = defaultFeeCategories();
      if (!memoryDb.studentFeePlans) memoryDb.studentFeePlans = [];
      if (!memoryDb.studentLedger) memoryDb.studentLedger = [];
      if (!memoryDb.families) memoryDb.families = [];
      if (!memoryDb.teacherSalaryLedger) memoryDb.teacherSalaryLedger = [];
      if (!memoryDb.otherIncomes) memoryDb.otherIncomes = [];
      memoryDb.backupConfig = {
        ...defaultBackupConfig(),
        ...(memoryDb.backupConfig || {}),
      };
      // Ensure new 'families', 'quickbill', and 'termbills' modules are accessible to existing core roles
      for (const r of memoryDb.roles) {
        if (['admin', 'principal', 'accountant', 'receptionist'].includes(r.slug)) {
          if (!r.modules.includes('families')) r.modules.push('families');
          if (!r.modules.includes('quickbill')) r.modules.push('quickbill');
          if (!r.modules.includes('termbills')) r.modules.push('termbills');
        }
      }
      // Ensure every academic year has an examConfigs array (without overwriting customized configs)
      for (const ay of memoryDb.academicYears) {
        if (!Array.isArray(ay.examConfigs)) {
          ay.examConfigs = [];
        }
      }
      const useLocal = memoryDb.localOnlyMode !== false;
      memoryDb.localOnlyMode = useLocal;
      setLocalOnlyMode(useLocal);
      return memoryDb;
    } catch {
      memoryDb = createEmptyDb();
      setLocalOnlyMode(true);
      return memoryDb;
    }
  }
  memoryDb = createEmptyDb();
  setLocalOnlyMode(true);
  saveDb(memoryDb);
  return memoryDb;
}

async function loadDbFromSupabaseApi(): Promise<SchoolDatabase | null> {
  const client = getSupabaseAdmin();
  if (!client) return null;
  try {
    const { data, error } = await client
      .from('schoolos_state')
      .select('data')
      .eq('id', 'primary')
      .maybeSingle();
    if (error) {
      console.warn('Supabase API read warning:', error.message);
      return null;
    }
    return (data?.data as SchoolDatabase) || null;
  } catch (err) {
    console.warn('Supabase API read failed:', (err as Error).message);
    return null;
  }
}

async function saveDbToSupabaseApi(db: SchoolDatabase): Promise<{ ok: boolean; error?: string }> {
  const client = getSupabaseAdmin();
  if (!client) return { ok: false, error: 'Supabase URL or Service Role Key not configured.' };
  try {
    const { error } = await client.from('schoolos_state').upsert(
      { id: 'primary', data: db, updated_at: new Date().toISOString() },
      { onConflict: 'id' },
    );
    if (error) return { ok: false, error: error.message };
    return { ok: true };
  } catch (err) {
    return { ok: false, error: (err as Error).message };
  }
}

export async function hydrateDbFromPostgres(): Promise<void> {
  const local = loadDb();
  const checklist = getSupabaseEnvChecklist();
  if (local.localOnlyMode !== false && checklist.storageModeEnv !== 'remote' && checklist.storageModeEnv !== 'postgres') {
    setLocalOnlyMode(true);
    return;
  }
  setLocalOnlyMode(false);
  if (checklist.hasDatabaseUrl) {
    const remote = await loadDbFromPostgres();
    if (remote) {
      memoryDb = { ...createEmptyDb(), ...remote, localOnlyMode: false };
      if (!memoryDb.roles?.length) memoryDb.roles = defaultRoles();
      if (!memoryDb.accounts?.length) memoryDb.accounts = defaultChartOfAccounts();
      if (!memoryDb.feeCategories?.length) memoryDb.feeCategories = defaultFeeCategories();
      return;
    }
  }
  if (checklist.hasSupabaseUrl && checklist.hasServiceRoleKey) {
    const remoteApi = await loadDbFromSupabaseApi();
    if (remoteApi) {
      memoryDb = { ...createEmptyDb(), ...remoteApi, localOnlyMode: false };
      if (!memoryDb.roles?.length) memoryDb.roles = defaultRoles();
      if (!memoryDb.accounts?.length) memoryDb.accounts = defaultChartOfAccounts();
      if (!memoryDb.feeCategories?.length) memoryDb.feeCategories = defaultFeeCategories();
    }
  }
}

export async function syncLocalDbToSupabase(): Promise<{ ok: boolean; message: string; supabase: SupabaseStatusInfo }> {
  const current = loadDb();
  const checklist = getSupabaseEnvChecklist();
  if (!checklist.hasDatabaseUrl && !(checklist.hasSupabaseUrl && checklist.hasServiceRoleKey)) {
    return {
      ok: false,
      message: 'No Supabase credentials configured in Settings → Secrets yet. Add SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY (or Session Pooler DATABASE_URL).',
      supabase: getSupabaseStatus(),
    };
  }
  setLocalOnlyMode(false);
  if (checklist.hasSupabaseUrl && checklist.hasServiceRoleKey) {
    const res = await saveDbToSupabaseApi(current);
    if (res.ok) {
      current.localOnlyMode = false;
      saveDb(current);
      return {
        ok: true,
        message: 'Successfully synced all SchoolOS data to Supabase via HTTPS API!',
        supabase: getSupabaseStatus(),
      };
    }
    return {
      ok: false,
      message: `Supabase API sync failed: ${res.error || 'Run migration 002_schoolos_complete_sync.sql in Supabase SQL Editor first.'}`,
      supabase: getSupabaseStatus(),
    };
  }
  const pgRes = await retryPostgresConnection(current);
  if (pgRes.ok) {
    current.localOnlyMode = false;
    await saveDbToPostgres(current);
    saveDb(current);
    return {
      ok: true,
      message: `Successfully synced all SchoolOS data to Supabase PostgreSQL (${pgRes.status.host})!`,
      supabase: getSupabaseStatus(),
    };
  }
  current.localOnlyMode = true;
  setLocalOnlyMode(true);
  saveDb(current);
  return {
    ok: false,
    message: pgRes.status.hint || 'Could not reach Supabase PostgreSQL. Use SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY or the IPv4 Session Pooler URI.',
    supabase: getSupabaseStatus(),
  };
}

export async function retryPostgresHydration(): Promise<{ ok: boolean; supabase: SupabaseStatusInfo }> {
  const current = loadDb();
  setLocalOnlyMode(false);
  const checklist = getSupabaseEnvChecklist();
  if (checklist.hasSupabaseUrl && checklist.hasServiceRoleKey && !checklist.hasDatabaseUrl) {
    const remote = await loadDbFromSupabaseApi();
    if (remote) {
      memoryDb = { ...createEmptyDb(), ...remote, localOnlyMode: false };
      if (!memoryDb.roles?.length) memoryDb.roles = defaultRoles();
      if (!memoryDb.accounts?.length) memoryDb.accounts = defaultChartOfAccounts();
      if (!memoryDb.feeCategories?.length) memoryDb.feeCategories = defaultFeeCategories();
      saveDb(memoryDb);
      return { ok: true, supabase: getSupabaseStatus() };
    }
    const pushed = await saveDbToSupabaseApi(current);
    if (pushed.ok) {
      current.localOnlyMode = false;
      saveDb(current);
      return { ok: true, supabase: getSupabaseStatus() };
    }
    current.localOnlyMode = true;
    setLocalOnlyMode(true);
    saveDb(current);
    return { ok: false, supabase: getSupabaseStatus() };
  }
  const result = await retryPostgresConnection(current);
  if (result.ok && result.remoteDb) {
    memoryDb = { ...createEmptyDb(), ...result.remoteDb, localOnlyMode: false };
    if (!memoryDb.roles?.length) memoryDb.roles = defaultRoles();
    if (!memoryDb.accounts?.length) memoryDb.accounts = defaultChartOfAccounts();
    if (!memoryDb.feeCategories?.length) memoryDb.feeCategories = defaultFeeCategories();
    saveDb(memoryDb);
  } else if (!result.ok) {
    current.localOnlyMode = true;
    setLocalOnlyMode(true);
    saveDb(current);
  }
  return { ok: result.ok, supabase: getSupabaseStatus() };
}

export async function setStorageMode(mode: 'local' | 'remote'): Promise<{ ok: boolean; supabase: SupabaseStatusInfo }> {
  const current = loadDb();
  if (mode === 'local') {
    current.localOnlyMode = true;
    setLocalOnlyMode(true);
    saveDb(current);
    return { ok: true, supabase: getSupabaseStatus() };
  }
  return retryPostgresHydration();
}

export function replaceDbFromBackup(incoming: Partial<SchoolDatabase>): SchoolDatabase {
  const current = loadDb();
  const next: SchoolDatabase = {
    ...createEmptyDb(),
    ...incoming,
    sessionSecret: incoming.sessionSecret || current.sessionSecret,
    localOnlyMode: current.localOnlyMode ?? true,
    backupConfig: {
      ...defaultBackupConfig(),
      ...(current.backupConfig || incoming.backupConfig || {}),
    },
  };
  if (!next.roles?.length) next.roles = defaultRoles();
  if (!next.accounts?.length) next.accounts = defaultChartOfAccounts();
  if (!next.feeCategories?.length) next.feeCategories = defaultFeeCategories();
  if (!next.studentFeePlans) next.studentFeePlans = [];
  if (!next.studentLedger) next.studentLedger = [];
  if (!next.families) next.families = [];
  if (!next.teacherSalaryLedger) next.teacherSalaryLedger = [];
  if (!next.otherIncomes) next.otherIncomes = [];
  saveDb(next);
  return next;
}

export function saveDb(db: SchoolDatabase): void {
  ensureDirectories();
  memoryDb = db;
  const tmpPath = `${STORE_PATH}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(db, null, 2), 'utf8');
  fs.renameSync(tmpPath, STORE_PATH);
  if (!isLocalOnlyMode()) {
    const status = getSupabaseStatus();
    if (status.mode === 'postgres' && getPostgresStatus().configured) {
      void saveDbToPostgres(db);
    } else if (status.mode === 'supabase-api') {
      void saveDbToSupabaseApi(db);
    }
  }
}

export function nextDocNumber(db: SchoolDatabase, prefix: string): string {
  const bsYear = currentBsYear();
  const key = `${prefix}-${bsYear}`;
  const current = db.sequences[key] || 0;
  const next = current + 1;
  db.sequences[key] = next;
  return `${prefix}-${bsYear}-${String(next).padStart(4, '0')}`;
}

export function recordAudit(
  db: SchoolDatabase,
  user: PublicUser | null,
  module: string,
  action: string,
  recordId: string,
  summary: string,
  extra?: { previousValue?: string; updatedValue?: string; approvedBy?: string },
): void {
  db.auditLogs.unshift({
    id: crypto.randomUUID(),
    userId: user?.id || 'system',
    userName: user?.fullName || 'System',
    roleSlug: user?.roleSlug || 'system',
    module,
    action,
    recordId,
    summary,
    previousValue: extra?.previousValue,
    updatedValue: extra?.updatedValue,
    approvedBy: extra?.approvedBy,
    createdAt: new Date().toISOString(),
  });
  if (db.auditLogs.length > 500) db.auditLogs = db.auditLogs.slice(0, 500);
}

export function generateExamInstallments(
  annualTotalFee: number,
  discount: number,
  adjustmentAmount: number,
  examConfigs: ExamConfig[],
  previousYearDue = 0,
): ExamInstallment[] {
  const ordered = [...examConfigs].sort((a, b) => a.order - b.order);
  if (ordered.length === 0) return [];
  const netAnnual = Math.max(0, Math.round((annualTotalFee - discount + adjustmentAmount + previousYearDue) * 100) / 100);
  const baseShare = Math.floor((netAnnual / ordered.length) * 100) / 100;
  let allocated = 0;
  return ordered.map((cfg, idx) => {
    const isLast = idx === ordered.length - 1;
    const amount = isLast
      ? Math.round((netAnnual - allocated) * 100) / 100
      : baseShare;
    allocated = Math.round((allocated + amount) * 100) / 100;
    return {
      id: `inst-${cfg.id}-${idx + 1}`,
      examConfigId: cfg.id,
      examName: cfg.name,
      order: cfg.order,
      amount,
      paidAmount: 0,
      dueDateAd: cfg.endDateAd || '',
      dueDateBs: cfg.endDateBs || '',
      status: amount === 0 ? 'Paid' : 'Unpaid',
    };
  });
}

export function computeStudentLedgerBalance(db: SchoolDatabase, studentId: string): number {
  const entries = (db.studentLedger || []).filter((e) => e.studentId === studentId);
  return Math.round(
    entries.reduce((sum, e) => sum + Number(e.debit || 0) - Number(e.credit || 0), 0) * 100,
  ) / 100;
}

export function appendStudentLedgerEntry(
  db: SchoolDatabase,
  entry: Omit<StudentLedgerEntry, 'id' | 'balanceAfter' | 'createdAt'>,
): StudentLedgerEntry {
  if (!db.studentLedger) db.studentLedger = [];
  const currentBal = computeStudentLedgerBalance(db, entry.studentId);
  const balanceAfter = Math.round((currentBal + Number(entry.debit || 0) - Number(entry.credit || 0)) * 100) / 100;
  const full: StudentLedgerEntry = {
    ...entry,
    id: crypto.randomUUID(),
    balanceAfter,
    createdAt: new Date().toISOString(),
  };
  db.studentLedger.push(full);
  return full;
}

export function computeTeacherPayable(db: SchoolDatabase, staffId: string): {
  monthlySalary: number;
  previousDue: number;
  totalEarned: number;
  totalPaid: number;
  totalAdvance: number;
  remainingPayable: number;
} {
  const st = db.staff.find((s) => s.id === staffId);
  const monthlySalary = Math.round(((st?.basicSalary || 0) + (st?.allowances || 0)) * 100) / 100;
  const entries = (db.teacherSalaryLedger || []).filter((e) => e.staffId === staffId);
  const previousDue = Math.round(
    entries.filter((e) => e.entryType === 'PREVIOUS_DUE').reduce((s, e) => s + e.credit - e.debit, 0) * 100,
  ) / 100;
  const totalEarned = Math.round(
    entries.filter((e) => e.entryType === 'SALARY_EARNED').reduce((s, e) => s + e.credit - e.debit, 0) * 100,
  ) / 100;
  const totalPaid = Math.round(
    entries.filter((e) => e.entryType === 'SALARY_PAYMENT').reduce((s, e) => s + e.debit - e.credit, 0) * 100,
  ) / 100;
  const totalAdvance = Math.round(
    entries.filter((e) => e.entryType === 'ADVANCE').reduce((s, e) => s + e.debit - e.credit, 0) * 100,
  ) / 100;
  const remainingPayable = Math.round(
    entries.reduce((s, e) => s + Number(e.credit || 0) - Number(e.debit || 0), 0) * 100,
  ) / 100;
  return {
    monthlySalary,
    previousDue,
    totalEarned,
    totalPaid,
    totalAdvance,
    remainingPayable,
  };
}

export function appendTeacherSalaryEntry(
  db: SchoolDatabase,
  entry: Omit<TeacherSalaryEntry, 'id' | 'payableAfter' | 'createdAt'>,
): TeacherSalaryEntry {
  if (!db.teacherSalaryLedger) db.teacherSalaryLedger = [];
  const currentPayable = computeTeacherPayable(db, entry.staffId).remainingPayable;
  const payableAfter = Math.round((currentPayable + Number(entry.credit || 0) - Number(entry.debit || 0)) * 100) / 100;
  const full: TeacherSalaryEntry = {
    ...entry,
    id: crypto.randomUUID(),
    payableAfter,
    createdAt: new Date().toISOString(),
  };
  db.teacherSalaryLedger.push(full);
  return full;
}

export function mapExpenseCategoryToAccountId(category: string): string {
  const lower = category.toLowerCase();
  if (lower.includes('salary') || lower.includes('payroll')) return 'acc-5001';
  if (lower.includes('electric') || lower.includes('water') || lower.includes('internet')) return 'acc-5010';
  if (lower.includes('maintenance') || lower.includes('clean') || lower.includes('furniture') || lower.includes('building')) return 'acc-5020';
  if (lower.includes('stationery') || lower.includes('print') || lower.includes('office') || lower.includes('library')) return 'acc-5030';
  if (lower.includes('transport') || lower.includes('fuel')) return 'acc-5040';
  return 'acc-5099';
}

export function postJournalEntry(
  db: SchoolDatabase,
  opts: {
    voucherType: JournalEntry['voucherType'];
    description: string;
    referenceModule: string;
    referenceId: string;
    entryDateAd?: string;
    lines: JournalLine[];
    createdBy: string;
    reversalOfId?: string;
  },
): JournalEntry {
  const totalDebit = Math.round(opts.lines.reduce((s, l) => s + Number(l.debit || 0), 0) * 100) / 100;
  const totalCredit = Math.round(opts.lines.reduce((s, l) => s + Number(l.credit || 0), 0) * 100) / 100;
  if (Math.abs(totalDebit - totalCredit) > 0.01) {
    throw new Error(`Unbalanced journal entry: debit ${totalDebit} != credit ${totalCredit}`);
  }
  if (totalDebit <= 0) {
    throw new Error('Journal entry amount must be greater than zero.');
  }
  const dateAd = opts.entryDateAd || todayKathmanduAd();
  const entry: JournalEntry = {
    id: crypto.randomUUID(),
    voucherNumber: nextDocNumber(db, 'VCH'),
    voucherType: opts.voucherType,
    entryDateAd: dateAd,
    entryDateBs: adToBs(dateAd) || todayKathmanduBs(),
    description: opts.description,
    referenceModule: opts.referenceModule,
    referenceId: opts.referenceId,
    status: 'Posted',
    reversalOfId: opts.reversalOfId,
    lines: opts.lines.filter((l) => l.debit > 0 || l.credit > 0),
    createdBy: opts.createdBy,
    createdAt: new Date().toISOString(),
  };
  db.journalEntries.unshift(entry);
  return entry;
}

export function computeAccountBalances(db: SchoolDatabase): Record<string, { debit: number; credit: number; balance: number }> {
  const map: Record<string, { debit: number; credit: number; balance: number }> = {};
  for (const acc of db.accounts) {
    map[acc.id] = { debit: 0, credit: 0, balance: acc.openingBalance || 0 };
  }
  for (const je of db.journalEntries) {
    for (const line of je.lines) {
      if (!map[line.accountId]) {
        map[line.accountId] = { debit: 0, credit: 0, balance: 0 };
      }
      map[line.accountId].debit += Number(line.debit || 0);
      map[line.accountId].credit += Number(line.credit || 0);
    }
  }
  for (const acc of db.accounts) {
    const entry = map[acc.id];
    const normalDebit = acc.accountType === 'Asset' || acc.accountType === 'Expense';
    entry.balance = Math.round((normalDebit ? (acc.openingBalance + entry.debit - entry.credit) : (acc.openingBalance + entry.credit - entry.debit)) * 100) / 100;
  }
  return map;
}
