import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import dotenv from 'dotenv';
import express, { type NextFunction, type Request, type Response } from 'express';
import { createServer as createViteServer } from 'vite';
import { z } from 'zod';
import {
  appendStudentLedgerEntry,
  appendTeacherSalaryEntry,
  computeAccountBalances,
  computeTeacherPayable,
  defaultBackupConfig,
  generateExamInstallments,
  getSupabaseStatus,
  getUploadDir,
  hashPassword,
  hydrateDbFromPostgres,
  loadDb,
  mapExpenseCategoryToAccountId,
  nextDocNumber,
  postJournalEntry,
  recordAudit,
  replaceDbFromBackup,
  retryPostgresHydration,
  sanitizeUser,
  saveDb,
  setStorageMode,
  syncLocalDbToSupabase,
  verifyPassword,
} from './server/store.ts';
import type {
  ExamConfig,
  FamilyAccount,
  FeeInvoice,
  FeeInvoiceItem,
  OtherIncomeRecord,
  PublicUser,
  RoleDefinition,
  SchoolClass,
  Student,
  StudentFeePlan,
  UserAccount,
} from './server/types.ts';
import {
  adToBs,
  bsToAd,
  currentBsYear,
  nebGradeFromPercentage,
  todayKathmanduAd,
  todayKathmanduBs,
} from './src/lib/bsDate.ts';

dotenv.config();

const PORT = Number(process.env.PORT || 3000);
let cachedSessionSecret = process.env.SESSION_SECRET?.trim() || '';

function getSessionSecret(): string {
  if (cachedSessionSecret) return cachedSessionSecret;
  const db = loadDb();
  if (db.sessionSecret && db.sessionSecret.length >= 32) {
    cachedSessionSecret = db.sessionSecret;
    return cachedSessionSecret;
  }
  const generated = crypto.randomBytes(32).toString('hex');
  db.sessionSecret = generated;
  saveDb(db);
  cachedSessionSecret = generated;
  return cachedSessionSecret;
}

interface SessionPayload {
  uid: string;
  role: string;
  purpose?: 'session' | 'mpin_verify' | 'mpin_setup';
  exp: number;
}

const MPIN_RE = /^\d{4,6}$/;
const MPIN_MAX_ATTEMPTS = 5;
const MPIN_LOCK_MS = 15 * 60 * 1000;
const SESSION_TTL_MS = 1000 * 60 * 60 * 24 * 365 * 10; // 10 years (logout only manually)
const ipMpinFailures = new Map<string, { count: number; lockUntil: number }>();

function isMpinTaken(db: ReturnType<typeof loadDb>, mpin: string, excludeUserId?: string): boolean {
  return db.users.some(
    (u) => u.id !== excludeUserId && u.isActive && Boolean(u.mpinHash) && verifyPassword(mpin, u.mpinHash!),
  );
}

function signToken(
  user: UserAccount,
  purpose: 'session' | 'mpin_verify' | 'mpin_setup' = 'session',
): string {
  const ttl = purpose === 'session' ? SESSION_TTL_MS : 1000 * 60 * 5;
  const payload: SessionPayload = {
    uid: user.id,
    role: user.roleSlug,
    purpose,
    exp: Date.now() + ttl,
  };
  const body = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const sig = crypto.createHmac('sha256', getSessionSecret()).update(body).digest('base64url');
  return `${body}.${sig}`;
}

function verifyToken(
  token: string,
  expectedPurpose: 'session' | 'mpin_verify' | 'mpin_setup' = 'session',
): SessionPayload | null {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [body, sig] = parts;
  const expected = crypto.createHmac('sha256', getSessionSecret()).update(body).digest('base64url');
  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  try {
    const parsed = JSON.parse(Buffer.from(body, 'base64url').toString('utf8')) as SessionPayload;
    if (!parsed.uid || !parsed.exp || parsed.exp < Date.now()) return null;
    const actualPurpose = parsed.purpose || 'session';
    if (actualPurpose !== expectedPurpose) return null;
    return parsed;
  } catch {
    return null;
  }
}

interface AuthedRequest extends Request {
  authUser?: PublicUser;
  authRole?: RoleDefinition;
}

function requireAuth(req: AuthedRequest, res: Response, next: NextFunction) {
  const header = req.headers.authorization || '';
  if (!header.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Authentication required.' });
    return;
  }
  const payload = verifyToken(header.slice(7).trim());
  if (!payload) {
    res.status(401).json({ error: 'Session expired or invalid.' });
    return;
  }
  const db = loadDb();
  const user = db.users.find((u) => u.id === payload.uid && u.isActive);
  if (!user) {
    res.status(401).json({ error: 'Account inactive or not found.' });
    return;
  }
  req.authUser = sanitizeUser(user);
  req.authRole = db.roles.find((r) => r.slug === user.roleSlug) || db.roles[0];
  next();
}

function requireModule(moduleKey: string, action?: keyof RoleDefinition['permissions']) {
  return (req: AuthedRequest, res: Response, next: NextFunction) => {
    const role = req.authRole;
    if (!role) {
      res.status(403).json({ error: 'Permission denied.' });
      return;
    }
    if (role.slug === 'admin') {
      next();
      return;
    }
    if (!role.modules.includes(moduleKey)) {
      res.status(403).json({ error: `Your role (${role.name}) cannot access ${moduleKey}.` });
      return;
    }
    if (action && !role.permissions[action]) {
      res.status(403).json({ error: `Your role (${role.name}) lacks ${action} permission.` });
      return;
    }
    next();
  };
}

function safeFileUrl(filename: string): string {
  return `/api/files/${encodeURIComponent(filename)}`;
}

function createInitialInvoiceForStudent(
  db: ReturnType<typeof loadDb>,
  student: Student,
  actor: PublicUser,
  billingPeriod: string,
  includeOneTime: boolean,
): FeeInvoice | null {
  const idempotencyKey = `${student.id}:${billingPeriod}`;
  const existing = db.feeInvoices.find((inv) => inv.idempotencyKey === idempotencyKey);
  if (existing) return null;

  const structures = db.feeStructures.filter(
    (s) => s.classId === student.classId && s.amount > 0,
  );
  const items: FeeInvoiceItem[] = [];
  for (const st of structures) {
    const cat = db.feeCategories.find((c) => c.id === st.categoryId);
    if (!cat) continue;
    if (!includeOneTime && cat.frequency !== 'Monthly') continue;
    items.push({ categoryId: cat.id, name: cat.name, amount: Number(st.amount) });
  }
  if (items.length === 0) return null;

  const subtotal = Math.round(items.reduce((sum, i) => sum + i.amount, 0) * 100) / 100;
  const dateAd = todayKathmanduAd();
  const dateBs = todayKathmanduBs();
  const dueAdDate = new Date(Date.now() + 15 * 86400000).toISOString().slice(0, 10);

  const invoice: FeeInvoice = {
    id: crypto.randomUUID(),
    invoiceNumber: nextDocNumber(db, 'INV'),
    studentId: student.id,
    academicYearId: student.academicYearId,
    classId: student.classId,
    billingPeriod,
    idempotencyKey,
    issueDateAd: dateAd,
    issueDateBs: dateBs,
    dueDateAd: dueAdDate,
    dueDateBs: adToBs(dueAdDate),
    items,
    subtotal,
    discount: 0,
    fine: 0,
    totalAmount: subtotal,
    paidAmount: 0,
    status: 'Unpaid',
    createdAt: new Date().toISOString(),
  };

  // Accrual Double-Entry: Dr Student Receivable (1100), Cr Fee Income (4001)
  const je = postJournalEntry(db, {
    voucherType: 'Journal',
    description: `Fee Invoice ${invoice.invoiceNumber} — ${student.fullName} (${billingPeriod})`,
    referenceModule: 'fees',
    referenceId: invoice.id,
    entryDateAd: dateAd,
    createdBy: actor.fullName,
    lines: [
      { accountId: 'acc-1100', debit: subtotal, credit: 0, memo: invoice.invoiceNumber },
      { accountId: 'acc-4001', debit: 0, credit: subtotal, memo: `${billingPeriod} fee billing` },
    ],
  });
  invoice.journalEntryId = je.id;
  db.feeInvoices.unshift(invoice);
  return invoice;
}

function createOpeningDueInvoiceForStudent(
  db: ReturnType<typeof loadDb>,
  student: Student,
  actor: PublicUser,
  amount: number,
  note: string,
): FeeInvoice | null {
  const cleanAmount = Math.round(Number(amount || 0) * 100) / 100;
  if (cleanAmount <= 0) return null;
  const idempotencyKey = `${student.id}:opening-due`;
  if (db.feeInvoices.some((inv) => inv.idempotencyKey === idempotencyKey)) return null;

  const dateAd = todayKathmanduAd();
  const dateBs = todayKathmanduBs();
  const itemName = note.trim() || 'Previous / Opening Due';
  const invoice: FeeInvoice = {
    id: crypto.randomUUID(),
    invoiceNumber: nextDocNumber(db, 'INV'),
    studentId: student.id,
    academicYearId: student.academicYearId,
    classId: student.classId,
    billingPeriod: 'Opening / Previous Due',
    idempotencyKey,
    issueDateAd: dateAd,
    issueDateBs: dateBs,
    dueDateAd: dateAd,
    dueDateBs: dateBs,
    items: [{ categoryId: 'opening-due', name: itemName, amount: cleanAmount }],
    subtotal: cleanAmount,
    discount: 0,
    fine: 0,
    totalAmount: cleanAmount,
    paidAmount: 0,
    status: 'Unpaid',
    createdAt: new Date().toISOString(),
  };

  const je = postJournalEntry(db, {
    voucherType: 'Journal',
    description: `Opening Due ${invoice.invoiceNumber} — ${student.fullName} (${itemName})`,
    referenceModule: 'fees',
    referenceId: invoice.id,
    entryDateAd: dateAd,
    createdBy: actor.fullName,
    lines: [
      { accountId: 'acc-1100', debit: cleanAmount, credit: 0, memo: invoice.invoiceNumber },
      { accountId: 'acc-4001', debit: 0, credit: cleanAmount, memo: itemName },
    ],
  });
  invoice.journalEntryId = je.id;
  db.feeInvoices.unshift(invoice);
  return invoice;
}

function getStudentBalance(db: ReturnType<typeof loadDb>, studentId: string): number {
  const totalInvoiced = db.feeInvoices
    .filter((i) => i.studentId === studentId)
    .reduce((s, i) => s + Number(i.totalAmount || 0), 0);
  const totalPaid = db.feePayments
    .filter((p) => p.studentId === studentId && !p.isRefund)
    .reduce((s, p) => s + Number(p.amount || 0) + Number(p.discount || 0), 0);
  const totalRefunded = db.feePayments
    .filter((p) => p.studentId === studentId && p.isRefund)
    .reduce((s, p) => s + Number(p.amount || 0), 0);
  return Math.round((totalInvoiced - totalPaid + totalRefunded) * 100) / 100;
}

async function startServer() {
  await hydrateDbFromPostgres();
  const app = express();
  app.use(express.json({ limit: '10mb' }));

  // Health / Public Bootstrap Status (no secrets exposed)
  app.get('/api/status', (_req, res) => {
    const db = loadDb();
    const sb = getSupabaseStatus();
    res.json({
      setupCompleted: db.school.setupCompleted,
      schoolName: db.school.officialName || 'SchoolOS',
      shortName: db.school.shortName || 'SchoolOS',
      logoUrl: db.school.logoUrl || '',
      primaryColor: db.school.primaryColor || '#1D4ED8',
      secondaryColor: db.school.secondaryColor || '#0284C7',
      language: db.school.language || 'en',
      calendarPreference: db.school.calendarPreference || 'BS',
      todayAd: todayKathmanduAd(),
      todayBs: todayKathmanduBs(),
      storageMode:
        sb.mode === 'postgres'
          ? sb.connectionState === 'connected'
            ? 'postgres-connected'
            : 'local-fallback'
          : sb.mode === 'supabase-api'
            ? 'supabase-linked'
            : 'local-server-store',
      hasAnyMpinUser: db.users.some((u) => u.isActive && Boolean(u.mpinHash)),
    });
  });

  // Safe authenticated file serving (confined strictly to upload directory)
  app.get('/api/files/:name', (req, res) => {
    const uploadDir = getUploadDir();
    const rawName = path.basename(String(req.params.name || ''));
    if (!rawName || !/^[a-zA-Z0-9._-]+$/.test(rawName)) {
      res.status(400).json({ error: 'Invalid filename.' });
      return;
    }
    const resolved = path.resolve(uploadDir, rawName);
    if (!resolved.startsWith(uploadDir + path.sep) || !fs.existsSync(resolved)) {
      res.status(404).json({ error: 'File not found.' });
      return;
    }
    res.sendFile(resolved);
  });

  // Validated base64 upload endpoint (images + PDF only, max 4MB)
  const uploadSchema = z.object({
    dataUrl: z.string().min(20).max(6_000_000),
    category: z.enum(['logo', 'stamp', 'signature', 'cover', 'student', 'staff', 'receipt', 'notice']).default('student'),
  });
  app.post('/api/uploads', (req: AuthedRequest, res) => {
    const db = loadDb();
    // Allow uploads during initial one-time school setup; require auth afterwards
    if (db.school.setupCompleted) {
      const header = req.headers.authorization || '';
      if (!header.startsWith('Bearer ') || !verifyToken(header.slice(7).trim())) {
        res.status(401).json({ error: 'Authentication required for uploads.' });
        return;
      }
    }
    const parsed = uploadSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid upload payload.' });
      return;
    }
    const match = /^data:(image\/(?:png|jpeg|jpg|webp)|application\/pdf);base64,([A-Za-z0-9+/=]+)$/.exec(
      parsed.data.dataUrl,
    );
    if (!match) {
      res.status(400).json({ error: 'Only PNG, JPG, WebP images and PDF files are allowed.' });
      return;
    }
    const mime = match[1];
    const buffer = Buffer.from(match[2], 'base64');
    if (buffer.byteLength > 4 * 1024 * 1024) {
      res.status(400).json({ error: 'File must be smaller than 4 MB.' });
      return;
    }
    const ext = mime === 'application/pdf' ? 'pdf' : mime === 'image/png' ? 'png' : mime === 'image/webp' ? 'webp' : 'jpg';
    const filename = `${parsed.data.category}-${crypto.randomUUID()}.${ext}`;
    const uploadDir = getUploadDir();
    const target = path.resolve(uploadDir, filename);
    if (!target.startsWith(uploadDir + path.sep)) {
      res.status(400).json({ error: 'Invalid destination path.' });
      return;
    }
    fs.writeFileSync(target, buffer);
    res.json({ url: safeFileUrl(filename), filename });
  });

  // ========================================================================
  // ONE-TIME INITIAL SCHOOL SETUP WIZARD
  // ========================================================================
  const setupSchema = z.object({
    school: z.object({
      officialName: z.string().min(2).max(160),
      shortName: z.string().max(40).optional().default(''),
      registrationNumber: z.string().max(60).optional().default(''),
      schoolCode: z.string().max(40).optional().default(''),
      panNumber: z.string().max(40).optional().default(''),
      schoolType: z.string().max(60).optional().default('Institutional / Private'),
      schoolLevel: z.string().max(60).optional().default('Nursery – Grade 12'),
      province: z.string().max(80).optional().default('Bagmati Province'),
      district: z.string().max(80).optional().default('Kathmandu'),
      municipality: z.string().max(120).optional().default(''),
      wardNumber: z.string().max(20).optional().default(''),
      fullAddress: z.string().max(240).optional().default(''),
      phone: z.string().max(40).optional().default(''),
      altPhone: z.string().max(40).optional().default(''),
      email: z.string().email().or(z.literal('')).optional().default(''),
      website: z.string().max(160).optional().default(''),
      establishedDate: z.string().max(40).optional().default(''),
      principalName: z.string().max(120).optional().default(''),
      description: z.string().max(600).optional().default(''),
      logoUrl: z.string().max(300).optional().default(''),
      principalSignatureUrl: z.string().max(300).optional().default(''),
      stampUrl: z.string().max(300).optional().default(''),
      primaryColor: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional().default('#1D4ED8'),
      secondaryColor: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional().default('#0284C7'),
      calendarPreference: z.enum(['BS', 'AD']).optional().default('BS'),
      language: z.enum(['en', 'ne']).optional().default('en'),
      openingTime: z.string().max(20).optional().default('09:30'),
      closingTime: z.string().max(20).optional().default('16:00'),
    }),
    academicYearName: z.string().min(4).max(30).optional(),
    academicYearStartDate: z.string().max(30).optional(),
    academicYearEndDate: z.string().max(30).optional(),
    examConfigs: z.array(z.object({
      id: z.string().optional(),
      name: z.string().min(1).max(120),
      order: z.number().int().min(1).max(20),
      startDateAd: z.string().optional().default(''),
      endDateAd: z.string().optional().default(''),
      startDateBs: z.string().optional().default(''),
      endDateBs: z.string().optional().default(''),
      resultPublishDateAd: z.string().optional().default(''),
      resultPublishDateBs: z.string().optional().default(''),
      status: z.enum(['Scheduled', 'Ongoing', 'Completed', 'Published']).optional().default('Scheduled'),
    })).optional().default([]),
    classes: z.array(z.string().min(1).max(40)).optional().default([]),
    defaultTuitionFee: z.number().min(0).max(500000).optional().default(0),
    defaultAdmissionFee: z.number().min(0).max(500000).optional().default(0),
    admin: z.object({
      fullName: z.string().min(2).max(120),
      email: z.string().email(),
      phone: z.string().max(40).optional().default(''),
      password: z.string().min(6).max(128),
      mpin: z.string().regex(MPIN_RE, 'MPIN must be 4 to 6 digits.'),
    }),
  });

  app.post('/api/auth/setup', (req, res) => {
    const db = loadDb();
    if (db.school.setupCompleted && db.users.length > 0) {
      res.status(409).json({ error: 'School setup has already been completed. Please sign in.' });
      return;
    }
    const parsed = setupSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Please complete all required fields accurately.', details: parsed.error.flatten() });
      return;
    }
    const {
      school, admin, classes: classNames, defaultTuitionFee, defaultAdmissionFee,
      academicYearName, academicYearStartDate, academicYearEndDate, examConfigs,
    } = parsed.data;
    const now = new Date().toISOString();
    const bsYear = currentBsYear();

    db.school = {
      ...db.school,
      ...school,
      shortName: school.shortName || school.officialName.slice(0, 18),
      setupCompleted: true,
      updatedAt: now,
    };

    // Configure initial academic year with dynamic exam configurations
    const ayId = 'ay-current';
    const normalizedExamConfigs: ExamConfig[] = (examConfigs || []).map((cfg, idx) => {
      const startAd = cfg.startDateAd || `${new Date().getFullYear()}-06-15`;
      const endAd = cfg.endDateAd || startAd;
      return {
        id: cfg.id || `excfg-${crypto.randomUUID().slice(0, 8)}`,
        name: cfg.name.trim(),
        order: cfg.order || idx + 1,
        startDateAd: startAd,
        endDateAd: endAd,
        startDateBs: cfg.startDateBs || (cfg.startDateAd ? adToBs(cfg.startDateAd) : ''),
        endDateBs: cfg.endDateBs || (cfg.endDateAd ? adToBs(cfg.endDateAd) : ''),
        resultPublishDateAd: cfg.resultPublishDateAd || '',
        resultPublishDateBs: cfg.resultPublishDateBs || (cfg.resultPublishDateAd ? adToBs(cfg.resultPublishDateAd) : ''),
        status: cfg.status || 'Scheduled',
      };
    });
    const startAdYear = academicYearStartDate || `${new Date().getFullYear()}-04-14`;
    const endAdYear = academicYearEndDate || `${new Date().getFullYear() + 1}-04-13`;
    db.academicYears = [
      {
        id: ayId,
        name: academicYearName || `${bsYear}/${Number(bsYear) + 1}`,
        startDateAd: startAdYear,
        endDateAd: endAdYear,
        startDateBs: adToBs(startAdYear) || `${bsYear}-01-01`,
        endDateBs: adToBs(endAdYear) || `${bsYear}-12-30`,
        isCurrent: true,
        isArchived: false,
        examConfigs: normalizedExamConfigs,
      },
    ];

    // Configure initial classes and default core subjects + fee structures
    db.classes = classNames.map((name, idx) => {
      const code = name.replace(/[^a-zA-Z0-9]/g, '').toUpperCase().slice(0, 6) || `CLS${idx + 1}`;
      const cls: SchoolClass = {
        id: `cls-${idx + 1}-${crypto.randomUUID().slice(0, 4)}`,
        name,
        code: `${code}`,
        order: idx + 1,
        capacity: 40,
        sections: [{ id: `sec-a-${idx + 1}`, name: 'A', capacity: 40 }],
      };
      return cls;
    });

    db.feeStructures = [];
    for (const cls of db.classes) {
      if (defaultTuitionFee > 0) {
        db.feeStructures.push({
          id: crypto.randomUUID(),
          academicYearId: ayId,
          classId: cls.id,
          categoryId: 'fcat-tuition',
          amount: defaultTuitionFee,
          dueDay: 15,
        });
      }
      if (defaultAdmissionFee > 0) {
        db.feeStructures.push({
          id: crypto.randomUUID(),
          academicYearId: ayId,
          classId: cls.id,
          categoryId: 'fcat-admission',
          amount: defaultAdmissionFee,
          dueDay: 1,
        });
      }
    }

    const adminUser: UserAccount = {
      id: crypto.randomUUID(),
      fullName: admin.fullName,
      email: admin.email.toLowerCase(),
      phone: admin.phone,
      passwordHash: hashPassword(admin.password),
      mpinHash: hashPassword(admin.mpin),
      mpinFailedAttempts: 0,
      roleSlug: 'admin',
      department: 'Administration',
      linkedStudentIds: [],
      isActive: true,
      lastLoginAt: now,
      createdAt: now,
    };
    db.users = [adminUser];

    recordAudit(
      db,
      sanitizeUser(adminUser),
      'setup',
      'COMPLETE_SETUP',
      db.school.schoolCode || 'SCHOOL',
      `Initialized SchoolOS for ${db.school.officialName} with ${db.classes.length} classes.`,
    );
    saveDb(db);

    const token = signToken(adminUser);
    res.status(201).json({ token, user: sanitizeUser(adminUser), school: db.school });
  });

  // LOGIN / MPIN VERIFICATION / LOGOUT / ME
  app.post('/api/auth/login', (req, res) => {
    const schema = z.object({ email: z.string().email(), password: z.string().min(1) });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Enter a valid email and password.' });
      return;
    }
    const db = loadDb();
    const user = db.users.find((u) => u.email.toLowerCase() === parsed.data.email.toLowerCase());
    if (!user || !verifyPassword(parsed.data.password, user.passwordHash)) {
      res.status(401).json({ error: 'Invalid email or password.' });
      return;
    }
    if (!user.isActive) {
      res.status(403).json({ error: 'This account has been deactivated.' });
      return;
    }
    if (user.mpinHash) {
      if (user.mpinLockedUntil && user.mpinLockedUntil > Date.now()) {
        const mins = Math.ceil((user.mpinLockedUntil - Date.now()) / 60000);
        res.status(423).json({ error: `MPIN temporarily locked. Try again in ${mins} minute(s) or ask an admin to reset it.` });
        return;
      }
      res.json({
        requiresMpin: true,
        mpinSetupRequired: false,
        challengeToken: signToken(user, 'mpin_verify'),
        userPreview: { fullName: user.fullName, email: user.email },
      });
      return;
    }
    res.json({
      requiresMpin: true,
      mpinSetupRequired: true,
      challengeToken: signToken(user, 'mpin_setup'),
      userPreview: { fullName: user.fullName, email: user.email },
    });
  });

  app.post('/api/auth/mpin/setup', (req, res) => {
    const schema = z.object({
      challengeToken: z.string().min(10),
      mpin: z.string().regex(MPIN_RE, 'MPIN must be 4 to 6 digits.'),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'MPIN must be 4 to 6 numeric digits.' });
      return;
    }
    const payload = verifyToken(parsed.data.challengeToken, 'mpin_setup');
    if (!payload) {
      res.status(401).json({ error: 'Login session expired. Please sign in again.' });
      return;
    }
    const db = loadDb();
    const user = db.users.find((u) => u.id === payload.uid && u.isActive);
    if (!user) {
      res.status(401).json({ error: 'Account inactive or not found.' });
      return;
    }
    if (user.mpinHash) {
      res.status(409).json({ error: 'MPIN is already configured. Please verify your MPIN.' });
      return;
    }
    if (isMpinTaken(db, parsed.data.mpin, user.id)) {
      res.status(409).json({ error: 'This MPIN is already used by another account. Choose a different MPIN.' });
      return;
    }
    user.mpinHash = hashPassword(parsed.data.mpin);
    user.mpinFailedAttempts = 0;
    user.mpinLockedUntil = undefined;
    user.lastLoginAt = new Date().toISOString();
    recordAudit(db, sanitizeUser(user), 'auth', 'SETUP_MPIN', user.id, `${user.fullName} created their login MPIN and signed in.`);
    saveDb(db);
    res.json({ token: signToken(user, 'session'), user: sanitizeUser(user), role: db.roles.find((r) => r.slug === user.roleSlug) });
  });

  // Direct MPIN-only login (with IP rate limiting)
  app.post('/api/auth/mpin/login', (req, res) => {
    const schema = z.object({ mpin: z.string().regex(MPIN_RE, 'Enter your 4 to 6 digit MPIN.') });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Enter your 4 to 6 digit numeric MPIN.' });
      return;
    }
    const clientIp = String(req.headers['x-forwarded-for'] || req.socket.remoteAddress || 'unknown').split(',')[0].trim();
    const record = ipMpinFailures.get(clientIp);
    if (record && record.lockUntil > Date.now()) {
      const mins = Math.ceil((record.lockUntil - Date.now()) / 60000);
      res.status(429).json({ error: `Too many wrong MPIN attempts. Try again in ${mins} minute(s) or sign in with email & password.` });
      return;
    }

    const db = loadDb();
    const matched = db.users.find((u) => u.isActive && u.mpinHash && verifyPassword(parsed.data.mpin, u.mpinHash));
    if (!matched) {
      const nextCount = (record && record.lockUntil <= Date.now() ? 0 : record?.count || 0) + 1;
      if (nextCount >= 8) {
        ipMpinFailures.set(clientIp, { count: 0, lockUntil: Date.now() + 5 * 60 * 1000 });
        res.status(429).json({ error: 'Too many wrong MPIN attempts. Locked for 5 minutes.' });
        return;
      }
      ipMpinFailures.set(clientIp, { count: nextCount, lockUntil: 0 });
      res.status(401).json({ error: `Incorrect MPIN. ${8 - nextCount} attempt(s) remaining.` });
      return;
    }

    ipMpinFailures.delete(clientIp);
    matched.mpinFailedAttempts = 0;
    matched.mpinLockedUntil = undefined;
    matched.lastLoginAt = new Date().toISOString();
    recordAudit(db, sanitizeUser(matched), 'auth', 'LOGIN_MPIN', matched.id, `${matched.fullName} signed in using MPIN.`);
    saveDb(db);
    res.json({ token: signToken(matched, 'session'), user: sanitizeUser(matched), role: db.roles.find((r) => r.slug === matched.roleSlug) });
  });

  app.post('/api/auth/mpin/verify', (req, res) => {
    const schema = z.object({
      challengeToken: z.string().min(10),
      mpin: z.string().regex(MPIN_RE, 'MPIN must be 4 to 6 digits.'),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Enter your 4 to 6 digit MPIN.' });
      return;
    }
    const payload = verifyToken(parsed.data.challengeToken, 'mpin_verify');
    if (!payload) {
      res.status(401).json({ error: 'Login session expired. Please sign in again.' });
      return;
    }
    const db = loadDb();
    const user = db.users.find((u) => u.id === payload.uid && u.isActive);
    if (!user || !user.mpinHash) {
      res.status(401).json({ error: 'Account unavailable or MPIN not set.' });
      return;
    }
    if (user.mpinLockedUntil && user.mpinLockedUntil > Date.now()) {
      const mins = Math.ceil((user.mpinLockedUntil - Date.now()) / 60000);
      res.status(423).json({ error: `MPIN locked due to repeated failed attempts. Try again in ${mins} minute(s).` });
      return;
    }
    if (!verifyPassword(parsed.data.mpin, user.mpinHash)) {
      const attempts = (user.mpinFailedAttempts || 0) + 1;
      user.mpinFailedAttempts = attempts;
      if (attempts >= MPIN_MAX_ATTEMPTS) {
        user.mpinLockedUntil = Date.now() + MPIN_LOCK_MS;
        user.mpinFailedAttempts = 0;
        saveDb(db);
        res.status(423).json({ error: 'Too many wrong MPIN attempts. Account MPIN locked for 15 minutes.' });
        return;
      }
      saveDb(db);
      res.status(401).json({ error: `Incorrect MPIN. ${MPIN_MAX_ATTEMPTS - attempts} attempt(s) remaining.` });
      return;
    }
    user.mpinFailedAttempts = 0;
    user.mpinLockedUntil = undefined;
    user.lastLoginAt = new Date().toISOString();
    recordAudit(db, sanitizeUser(user), 'auth', 'LOGIN', user.id, `${user.fullName} signed in with MPIN.`);
    saveDb(db);
    res.json({ token: signToken(user, 'session'), user: sanitizeUser(user), role: db.roles.find((r) => r.slug === user.roleSlug) });
  });

  app.get('/api/auth/me', requireAuth, (req: AuthedRequest, res) => {
    const db = loadDb();
    res.json({
      user: req.authUser,
      role: req.authRole,
      school: db.school,
      supabase: getSupabaseStatus(),
    });
  });

  app.post('/api/auth/change-password', requireAuth, (req: AuthedRequest, res) => {
    const schema = z.object({ currentPassword: z.string().min(1), newPassword: z.string().min(6).max(128) });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'New password must be at least 6 characters.' });
      return;
    }
    const db = loadDb();
    const user = db.users.find((u) => u.id === req.authUser!.id);
    if (!user || !verifyPassword(parsed.data.currentPassword, user.passwordHash)) {
      res.status(400).json({ error: 'Current password is incorrect.' });
      return;
    }
    user.passwordHash = hashPassword(parsed.data.newPassword);
    recordAudit(db, req.authUser!, 'auth', 'CHANGE_PASSWORD', user.id, 'Changed account password.');
    saveDb(db);
    res.json({ ok: true });
  });

  app.post('/api/auth/change-mpin', requireAuth, (req: AuthedRequest, res) => {
    const schema = z.object({
      currentMpin: z.string().optional().default(''),
      currentPassword: z.string().optional().default(''),
      newMpin: z.string().regex(MPIN_RE, 'New MPIN must be 4 to 6 numeric digits.'),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'New MPIN must be 4 to 6 numeric digits.' });
      return;
    }
    const db = loadDb();
    const user = db.users.find((u) => u.id === req.authUser!.id);
    if (!user) { res.status(404).json({ error: 'User not found.' }); return; }
    if (user.mpinHash) {
      const mpinOk = parsed.data.currentMpin ? verifyPassword(parsed.data.currentMpin, user.mpinHash) : false;
      const pwdOk = parsed.data.currentPassword ? verifyPassword(parsed.data.currentPassword, user.passwordHash) : false;
      if (!mpinOk && !pwdOk) {
        res.status(400).json({ error: 'Enter your current MPIN or password to change MPIN.' });
        return;
      }
    }
    if (isMpinTaken(db, parsed.data.newMpin, user.id)) {
      res.status(409).json({ error: 'This MPIN is already used by another account. Choose a different MPIN.' });
      return;
    }
    user.mpinHash = hashPassword(parsed.data.newMpin);
    user.mpinFailedAttempts = 0;
    user.mpinLockedUntil = undefined;
    recordAudit(db, req.authUser!, 'auth', 'CHANGE_MPIN', user.id, 'Updated account MPIN.');
    saveDb(db);
    res.json({ ok: true, hasMpin: true });
  });

  // ========================================================================
  // BOOTSTRAP DASHBOARD / SHARED READ SNAPSHOT
  // ========================================================================
  app.get('/api/bootstrap', requireAuth, (req: AuthedRequest, res) => {
    const db = loadDb();
    const balances = computeAccountBalances(db);
    const totalBilled = db.feeInvoices.reduce((s, i) => s + Number(i.totalAmount || 0), 0);
    const totalCollected = db.feePayments.filter((p) => !p.isRefund && !p.isReversed).reduce((s, p) => s + Number(p.amount || 0), 0);
    const totalExpensesApproved = db.expenses
      .filter((e) => e.approvalStatus === 'Approved')
      .reduce((s, e) => s + Number(e.amount || 0), 0);
    const pendingExpenses = db.expenses.filter((e) => e.approvalStatus === 'Pending').length;
    const todayAd = todayKathmanduAd();
    const todayCollection = db.feePayments
      .filter((p) => !p.isRefund && !p.isReversed && p.paymentDateAd === todayAd)
      .reduce((s, p) => s + Number(p.amount || 0), 0);
    const todayStudentAttendance = db.attendance.filter((a) => a.entityType === 'student' && a.dateAd === todayAd);
    const presentToday = todayStudentAttendance.filter((a) => a.status === 'Present' || a.status === 'Late').length;
    const cashBalance = balances['acc-1001']?.balance || 0;
    const bankBalance = balances['acc-1010']?.balance || 0;

    const currentAy = db.academicYears.find((a) => a.isCurrent) || db.academicYears[0];
    const totalAnnualFees = (db.studentFeePlans || [])
      .filter((p) => !currentAy || p.academicYearId === currentAy.id)
      .reduce((s, p) => s + Math.max(0, Number(p.annualTotalFee || 0) - Number(p.discount || 0) + Number(p.adjustmentAmount || 0)), 0);
    const activeExamConfig = currentAy?.examConfigs?.find((e) => e.status === 'Ongoing' || e.status === 'Scheduled') || currentAy?.examConfigs?.[0];
    const currentExamCollection = activeExamConfig
      ? db.feePayments
          .filter((p) => !p.isRefund && !p.isReversed && (p.examinationId === activeExamConfig.id || (p.examName && p.examName === activeExamConfig.name)))
          .reduce((s, p) => s + Number(p.amount || 0), 0)
      : 0;
    const staffWithSalary = db.staff.map((st) => ({
      ...st,
      salarySummary: computeTeacherPayable(db, st.id),
    }));
    const totalSalaryPayable = Math.round(
      staffWithSalary.reduce((s, st) => s + Math.max(0, st.salarySummary.remainingPayable), 0) * 100,
    ) / 100;
    const totalSalaryPaid = Math.round(
      staffWithSalary.reduce((s, st) => s + Math.max(0, st.salarySummary.totalPaid), 0) * 100,
    ) / 100;
    const totalOtherIncome = Math.round(
      (db.otherIncomes || []).reduce((s, inc) => s + Number(inc.amount || 0), 0) * 100,
    ) / 100;

    res.json({
      school: db.school,
      documentTemplate: db.documentTemplate,
      academicYears: db.academicYears,
      classes: db.classes,
      subjects: db.subjects,
      timetable: db.timetable,
      homework: db.homework,
      students: db.students.map((st) => ({ ...st, balance: getStudentBalance(db, st.id) })),
      staff: staffWithSalary,
      leaves: db.leaves,
      attendance: db.attendance,
      examinations: db.examinations,
      marks: db.marks,
      feeCategories: db.feeCategories,
      feeStructures: db.feeStructures,
      feeInvoices: db.feeInvoices,
      feePayments: db.feePayments,
      studentFeePlans: db.studentFeePlans || [],
      studentLedger: db.studentLedger || [],
      families: db.families || [],
      teacherSalaryLedger: db.teacherSalaryLedger || [],
      otherIncomes: db.otherIncomes || [],
      accounts: db.accounts.map((acc) => ({ ...acc, ...(balances[acc.id] || { debit: 0, credit: 0, balance: 0 }) })),
      journalEntries: db.journalEntries,
      expenses: db.expenses,
      suppliers: db.suppliers,
      purchases: db.purchases,
      payrollRuns: db.payrollRuns,
      assets: db.assets,
      budgets: db.budgets,
      certificates: db.certificates,
      libraryBooks: db.libraryBooks,
      bookIssues: db.bookIssues,
      transportRoutes: db.transportRoutes,
      inventoryItems: db.inventoryItems,
      stockLogs: db.stockLogs,
      notices: db.notices,
      roles: db.roles,
      users: req.authRole?.slug === 'admin' ? db.users.map(sanitizeUser) : [],
      auditLogs: ['admin', 'principal', 'auditor'].includes(req.authRole?.slug || '') ? db.auditLogs.slice(0, 150) : [],
      metrics: {
        totalStudents: db.students.length,
        activeStudents: db.students.filter((s) => s.status === 'Active').length,
        totalTeachers: db.staff.filter((s) => s.kind === 'teacher').length,
        totalStaff: db.staff.filter((s) => s.kind === 'staff').length,
        totalClasses: db.classes.length,
        todayPresent: presentToday,
        todayAttendanceTotal: todayStudentAttendance.length,
        totalBilled,
        totalCollected,
        totalOutstanding: Math.max(0, Math.round((totalBilled - totalCollected) * 100) / 100),
        todayCollection,
        totalExpenses: totalExpensesApproved,
        cashBalance,
        bankBalance,
        pendingApprovals: pendingExpenses + db.leaves.filter((l) => l.status === 'Pending').length,
        totalAnnualFees,
        currentExamCollection,
        totalSalaryPayable,
        totalSalaryPaid,
        totalOtherIncome,
      },
      supabase: getSupabaseStatus(),
      backupConfig: db.backupConfig || defaultBackupConfig(),
    });
  });

  // ========================================================================
  // SCHOOL PROFILE & SETTINGS
  // ========================================================================
  app.put('/api/school', requireAuth, requireModule('settings', 'manageSettings'), (req: AuthedRequest, res) => {
    const db = loadDb();
    const allowed = [
      'officialName', 'shortName', 'registrationNumber', 'schoolCode', 'panNumber',
      'schoolType', 'schoolLevel', 'province', 'district', 'municipality', 'wardNumber',
      'fullAddress', 'phone', 'altPhone', 'email', 'website', 'establishedDate',
      'principalName', 'description', 'logoUrl', 'coverImageUrl', 'principalSignatureUrl',
      'authorizedSignatureUrl', 'stampUrl', 'primaryColor', 'secondaryColor', 'headerStyle',
      'footerText', 'logoPosition', 'calendarPreference', 'language', 'openingTime', 'closingTime',
    ] as const;
    for (const k of allowed) {
      if (k in req.body && typeof req.body[k] === 'string') {
        (db.school as unknown as Record<string, unknown>)[k] = req.body[k];
      }
    }
    if (req.body.documentTemplate && typeof req.body.documentTemplate === 'object') {
      db.documentTemplate = { ...db.documentTemplate, ...req.body.documentTemplate };
    }
    db.school.updatedAt = new Date().toISOString();
    recordAudit(db, req.authUser!, 'settings', 'UPDATE_SCHOOL', 'SCHOOL', `Updated school profile/branding for ${db.school.officialName}.`);
    saveDb(db);
    res.json({ school: db.school, documentTemplate: db.documentTemplate });
  });

  app.post('/api/database/retry', requireAuth, requireModule('settings', 'manageSettings'), async (_req: AuthedRequest, res) => {
    const result = await retryPostgresHydration();
    res.json(result);
  });

  app.post('/api/storage/mode', requireAuth, requireModule('settings', 'manageSettings'), async (req: AuthedRequest, res) => {
    const schema = z.object({ mode: z.enum(['local', 'remote']) });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid storage mode.' });
      return;
    }
    const result = await setStorageMode(parsed.data.mode);
    const db = loadDb();
    recordAudit(
      db,
      req.authUser!,
      'settings',
      'CHANGE_STORAGE_MODE',
      'STORAGE',
      `Switched storage mode to ${parsed.data.mode === 'local' ? 'Local Persistent Store' : 'Cloud PostgreSQL'}.`,
    );
    saveDb(db);
    res.json(result);
  });

  app.post('/api/supabase/sync-now', requireAuth, requireModule('settings', 'manageSettings'), async (req: AuthedRequest, res) => {
    try {
      const result = await syncLocalDbToSupabase();
      const db = loadDb();
      db.backupConfig = {
        ...defaultBackupConfig(),
        ...(db.backupConfig || {}),
        lastSyncAt: new Date().toISOString(),
        lastSyncStatus: result.ok ? 'ok' : 'error',
        lastSyncMessage: result.message,
      };
      if (result.ok) {
        recordAudit(
          db,
          req.authUser!,
          'settings',
          'SYNC_SUPABASE',
          'SUPABASE',
          result.message,
        );
      }
      saveDb(db);
      res.json({ ...result, backupConfig: db.backupConfig });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to sync data to Supabase.';
      const db = loadDb();
      db.backupConfig = {
        ...defaultBackupConfig(),
        ...(db.backupConfig || {}),
        lastSyncAt: new Date().toISOString(),
        lastSyncStatus: 'error',
        lastSyncMessage: msg,
      };
      saveDb(db);
      res.status(500).json({
        ok: false,
        message: msg,
        supabase: getSupabaseStatus(),
        backupConfig: db.backupConfig,
      });
    }
  });

  app.get('/api/supabase/migration', requireAuth, requireModule('settings', 'manageSettings'), (_req: AuthedRequest, res) => {
    try {
      const migrationsDir = path.resolve(process.cwd(), 'supabase', 'migrations');
      const sql001Path = path.join(migrationsDir, '001_schoolos_schema.sql');
      const sql002Path = path.join(migrationsDir, '002_schoolos_complete_sync.sql');
      const sql003Path = path.join(migrationsDir, '003_accounting_payroll_academic_setup.sql');
      const sql001 = fs.existsSync(sql001Path) ? fs.readFileSync(sql001Path, 'utf8') : '';
      const sql002 = fs.existsSync(sql002Path) ? fs.readFileSync(sql002Path, 'utf8') : '';
      const sql003 = fs.existsSync(sql003Path) ? fs.readFileSync(sql003Path, 'utf8') : '';
      res.json({ sql001, sql002, sql003 });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Could not read Supabase migration files.',
      });
    }
  });

  app.get('/api/backup/export', requireAuth, requireModule('settings', 'manageSettings'), (_req: AuthedRequest, res) => {
    const db = loadDb();
    const dateStamp = todayKathmanduAd();
    const filename = `schoolos-backup-${dateStamp}.json`;
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.send(JSON.stringify(db, null, 2));
  });

  app.post('/api/backup/restore', requireAuth, requireModule('settings', 'manageSettings'), (req: AuthedRequest, res) => {
    const schema = z.object({
      school: z.record(z.string(), z.unknown()),
      classes: z.array(z.unknown()).optional(),
      students: z.array(z.unknown()).optional(),
      feeCategories: z.array(z.unknown()).optional(),
      feeStructures: z.array(z.unknown()).optional(),
    }).passthrough();
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid backup file. Please upload a valid SchoolOS JSON backup.' });
      return;
    }
    // Save safety snapshot before replacing local data
    try {
      createLocalBackupSnapshot(loadDb(), 'pre-restore');
    } catch {
      // Proceed even if safety snapshot cannot be written
    }
    const nextDb = replaceDbFromBackup(parsed.data as unknown as Parameters<typeof replaceDbFromBackup>[0]);
    recordAudit(
      nextDb,
      req.authUser!,
      'settings',
      'RESTORE_BACKUP',
      'BACKUP',
      `Restored local backup (${nextDb.students.length} students, ${nextDb.feeInvoices.length} invoices).`,
    );
    saveDb(nextDb);
    res.json({
      ok: true,
      students: nextDb.students.length,
      invoices: nextDb.feeInvoices.length,
      classes: nextDb.classes.length,
    });
  });

  // ========================================================================
  // SCHEDULED LOCAL BACKUPS & AUTO-SYNC TO SUPABASE
  // ========================================================================
  app.get('/api/admin/backup-config', requireAuth, requireModule('settings', 'manageSettings'), (_req: AuthedRequest, res) => {
    const db = loadDb();
    res.json({
      backupConfig: { ...defaultBackupConfig(), ...(db.backupConfig || {}) },
      snapshots: listBackupSnapshots(),
      supabase: getSupabaseStatus(),
    });
  });

  app.put('/api/admin/backup-config', requireAuth, requireModule('settings', 'manageSettings'), (req: AuthedRequest, res) => {
    const schema = z.object({
      autoBackupEnabled: z.boolean(),
      backupInterval: z.enum(['manual', 'hourly', 'every_6h', 'daily', 'weekly']),
      backupTime: z.string().regex(/^\d{2}:\d{2}$/, 'Use HH:mm format (e.g. 02:00)'),
      autoSyncToSupabase: z.boolean(),
      keepLastBackups: z.number().int().min(1).max(100),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid backup schedule configuration.' });
      return;
    }
    const db = loadDb();
    db.backupConfig = {
      ...defaultBackupConfig(),
      ...(db.backupConfig || {}),
      ...parsed.data,
    };
    recordAudit(
      db,
      req.authUser!,
      'settings',
      'UPDATE_BACKUP_CONFIG',
      'BACKUP',
      `Updated backup schedule: ${parsed.data.autoBackupEnabled ? parsed.data.backupInterval : 'disabled'}, auto-sync ${parsed.data.autoSyncToSupabase ? 'enabled' : 'disabled'}, keep last ${parsed.data.keepLastBackups}.`,
    );
    saveDb(db);
    res.json({
      backupConfig: db.backupConfig,
      snapshots: listBackupSnapshots(),
    });
  });

  app.post('/api/admin/backup-now', requireAuth, requireModule('settings', 'manageSettings'), async (req: AuthedRequest, res) => {
    try {
      const db = loadDb();
      const snapshot = createLocalBackupSnapshot(db, 'manual');
      recordAudit(
        db,
        req.authUser!,
        'settings',
        'CREATE_BACKUP_SNAPSHOT',
        snapshot.filename,
        `Created manual server backup snapshot (${snapshot.filename}).`,
      );
      let syncMessage = '';
      if (db.backupConfig?.autoSyncToSupabase) {
        const syncRes = await syncLocalDbToSupabase();
        db.backupConfig = {
          ...defaultBackupConfig(),
          ...(db.backupConfig || {}),
          lastSyncAt: new Date().toISOString(),
          lastSyncStatus: syncRes.ok ? 'ok' : 'skipped',
          lastSyncMessage: syncRes.message,
        };
        syncMessage = syncRes.message;
      }
      saveDb(db);
      res.json({
        ok: true,
        snapshot,
        backupConfig: db.backupConfig,
        snapshots: listBackupSnapshots(),
        syncMessage,
      });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Failed to create backup snapshot.',
      });
    }
  });

  app.get('/api/admin/backups/:filename/download', requireAuth, requireModule('settings', 'manageSettings'), (req: AuthedRequest, res) => {
    const safeName = sanitizeBackupFilename(req.params.filename);
    if (!safeName) {
      res.status(400).json({ error: 'Invalid backup filename.' });
      return;
    }
    const filePath = path.join(BACKUP_DIR, safeName);
    if (!fs.existsSync(filePath)) {
      res.status(404).json({ error: 'Backup snapshot not found.' });
      return;
    }
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${safeName}"`);
    res.sendFile(filePath);
  });

  app.post('/api/admin/backups/:filename/restore', requireAuth, requireModule('settings', 'manageSettings'), (req: AuthedRequest, res) => {
    const safeName = sanitizeBackupFilename(req.params.filename);
    if (!safeName) {
      res.status(400).json({ error: 'Invalid backup filename.' });
      return;
    }
    const filePath = path.join(BACKUP_DIR, safeName);
    if (!fs.existsSync(filePath)) {
      res.status(404).json({ error: 'Backup snapshot not found.' });
      return;
    }
    try {
      const raw = fs.readFileSync(filePath, 'utf8');
      const parsed = JSON.parse(raw) as Record<string, unknown>;
      if (!parsed || typeof parsed !== 'object' || !parsed.school) {
        res.status(400).json({ error: 'Corrupt backup snapshot file.' });
        return;
      }
      // Always take a pre-restore safety snapshot first
      createLocalBackupSnapshot(loadDb(), 'pre-restore');
      const nextDb = replaceDbFromBackup(parsed as unknown as Parameters<typeof replaceDbFromBackup>[0]);
      recordAudit(
        nextDb,
        req.authUser!,
        'settings',
        'RESTORE_BACKUP_SNAPSHOT',
        safeName,
        `Restored server backup snapshot ${safeName} (${nextDb.students.length} students, ${nextDb.feeInvoices.length} invoices).`,
      );
      saveDb(nextDb);
      res.json({
        ok: true,
        filename: safeName,
        students: nextDb.students.length,
        invoices: nextDb.feeInvoices.length,
        classes: nextDb.classes.length,
        snapshots: listBackupSnapshots(),
      });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Failed to restore backup snapshot.',
      });
    }
  });

  app.delete('/api/admin/backups/:filename', requireAuth, requireModule('settings', 'manageSettings'), (req: AuthedRequest, res) => {
    const safeName = sanitizeBackupFilename(req.params.filename);
    if (!safeName) {
      res.status(400).json({ error: 'Invalid backup filename.' });
      return;
    }
    const filePath = path.join(BACKUP_DIR, safeName);
    if (!fs.existsSync(filePath)) {
      res.status(404).json({ error: 'Backup snapshot not found.' });
      return;
    }
    fs.unlinkSync(filePath);
    const db = loadDb();
    recordAudit(db, req.authUser!, 'settings', 'DELETE_BACKUP_SNAPSHOT', safeName, `Deleted backup snapshot ${safeName}.`);
    saveDb(db);
    res.json({ ok: true, snapshots: listBackupSnapshots() });
  });

  // ========================================================================
  // USERS & ROLES
  // ========================================================================
  app.post('/api/users', requireAuth, requireModule('users', 'create'), (req: AuthedRequest, res) => {
    const schema = z.object({
      fullName: z.string().min(2).max(120),
      email: z.string().email(),
      phone: z.string().max(40).optional().default(''),
      roleSlug: z.string().min(2).max(40),
      department: z.string().max(60).optional().default('General'),
      password: z.string().min(6).max(128),
      mpin: z.string().regex(MPIN_RE).optional().or(z.literal('')),
      linkedStudentIds: z.array(z.string()).optional().default([]),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid user details (MPIN must be 4–6 digits if provided).' });
      return;
    }
    const db = loadDb();
    if (db.users.some((u) => u.email.toLowerCase() === parsed.data.email.toLowerCase())) {
      res.status(409).json({ error: 'Email already exists.' });
      return;
    }
    if (parsed.data.mpin && isMpinTaken(db, parsed.data.mpin)) {
      res.status(409).json({ error: 'This MPIN is already used by another account. Choose a different MPIN.' });
      return;
    }
    const newUser: UserAccount = {
      id: crypto.randomUUID(),
      fullName: parsed.data.fullName,
      email: parsed.data.email.toLowerCase(),
      phone: parsed.data.phone,
      passwordHash: hashPassword(parsed.data.password),
      mpinHash: parsed.data.mpin ? hashPassword(parsed.data.mpin) : undefined,
      mpinFailedAttempts: 0,
      roleSlug: parsed.data.roleSlug,
      department: parsed.data.department,
      linkedStudentIds: parsed.data.linkedStudentIds,
      isActive: true,
      createdAt: new Date().toISOString(),
    };
    db.users.unshift(newUser);
    recordAudit(db, req.authUser!, 'users', 'CREATE_USER', newUser.id, `Created user ${newUser.email} (${newUser.roleSlug}).`);
    saveDb(db);
    res.status(201).json(sanitizeUser(newUser));
  });

  app.put('/api/users/:id/reset-mpin', requireAuth, requireModule('users', 'edit'), (req: AuthedRequest, res) => {
    const db = loadDb();
    const user = db.users.find((u) => u.id === req.params.id);
    if (!user) { res.status(404).json({ error: 'User not found.' }); return; }
    user.mpinHash = undefined;
    user.mpinFailedAttempts = 0;
    user.mpinLockedUntil = undefined;
    recordAudit(db, req.authUser!, 'users', 'RESET_MPIN', user.id, `Reset MPIN for ${user.email}.`);
    saveDb(db);
    res.json(sanitizeUser(user));
  });

  app.put('/api/users/:id/toggle', requireAuth, requireModule('users', 'edit'), (req: AuthedRequest, res) => {
    const db = loadDb();
    const user = db.users.find((u) => u.id === req.params.id);
    if (!user) { res.status(404).json({ error: 'User not found.' }); return; }
    if (user.id === req.authUser!.id) { res.status(400).json({ error: 'Cannot deactivate your own account.' }); return; }
    user.isActive = !user.isActive;
    recordAudit(db, req.authUser!, 'users', 'TOGGLE_USER', user.id, `${user.isActive ? 'Activated' : 'Deactivated'} ${user.email}.`);
    saveDb(db);
    res.json(sanitizeUser(user));
  });

  // ========================================================================
  // ACADEMICS: CLASSES, SUBJECTS, TIMETABLE, HOMEWORK
  // ========================================================================
  app.post('/api/classes', requireAuth, requireModule('academics', 'create'), (req: AuthedRequest, res) => {
    const schema = z.object({
      name: z.string().min(1).max(60),
      code: z.string().min(1).max(20).optional(),
      capacity: z.number().int().min(1).max(200).optional().default(40),
      sections: z.array(z.string().min(1).max(10)).optional().default(['A']),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) { res.status(400).json({ error: 'Invalid class fields.' }); return; }
    const db = loadDb();
    const cls: SchoolClass = {
      id: crypto.randomUUID(),
      name: parsed.data.name,
      code: parsed.data.code || parsed.data.name.replace(/[^A-Za-z0-9]/g, '').toUpperCase().slice(0, 6),
      order: db.classes.length + 1,
      capacity: parsed.data.capacity,
      sections: parsed.data.sections.map((sn) => ({ id: crypto.randomUUID(), name: sn, capacity: parsed.data.capacity })),
    };
    db.classes.push(cls);
    recordAudit(db, req.authUser!, 'academics', 'CREATE_CLASS', cls.id, `Created class ${cls.name}.`);
    saveDb(db);
    res.status(201).json(cls);
  });

  app.post('/api/classes/:id/sections', requireAuth, requireModule('academics', 'edit'), (req: AuthedRequest, res) => {
    const db = loadDb();
    const cls = db.classes.find((c) => c.id === req.params.id);
    if (!cls) { res.status(404).json({ error: 'Class not found.' }); return; }
    const name = String(req.body.name || '').trim();
    if (!name) { res.status(400).json({ error: 'Section name required.' }); return; }
    cls.sections.push({ id: crypto.randomUUID(), name, capacity: Number(req.body.capacity || cls.capacity) });
    saveDb(db);
    res.json(cls);
  });

  app.delete('/api/classes/:id', requireAuth, requireModule('academics', 'delete'), (req: AuthedRequest, res) => {
    const db = loadDb();
    const hasStudents = db.students.some((s) => s.classId === req.params.id);
    if (hasStudents) { res.status(400).json({ error: 'Cannot delete a class with enrolled students.' }); return; }
    db.classes = db.classes.filter((c) => c.id !== req.params.id);
    saveDb(db);
    res.json({ ok: true });
  });

  app.post('/api/subjects', requireAuth, requireModule('academics', 'create'), (req: AuthedRequest, res) => {
    const schema = z.object({
      classId: z.string().min(1),
      name: z.string().min(1).max(80),
      code: z.string().min(1).max(20),
      subjectType: z.enum(['Core', 'Optional', 'Extra']).default('Core'),
      fullMarks: z.number().min(1).max(500).default(100),
      passMarks: z.number().min(0).max(500).default(40),
      theoryMarks: z.number().min(0).max(500).default(75),
      practicalMarks: z.number().min(0).max(500).default(25),
      teacherId: z.string().optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) { res.status(400).json({ error: 'Invalid subject fields.' }); return; }
    const db = loadDb();
    const subject = { id: crypto.randomUUID(), ...parsed.data };
    db.subjects.push(subject);
    recordAudit(db, req.authUser!, 'academics', 'CREATE_SUBJECT', subject.id, `Added subject ${subject.name} (${subject.code}).`);
    saveDb(db);
    res.status(201).json(subject);
  });

  app.post('/api/timetable', requireAuth, requireModule('academics', 'create'), (req: AuthedRequest, res) => {
    const schema = z.object({
      classId: z.string().min(1),
      sectionId: z.string().optional().default(''),
      day: z.string().min(2),
      period: z.number().int().min(1).max(12),
      startTime: z.string().min(3),
      endTime: z.string().min(3),
      subjectId: z.string().min(1),
      teacherId: z.string().min(1),
      room: z.string().max(30).optional().default(''),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) { res.status(400).json({ error: 'Invalid timetable slot.' }); return; }
    const db = loadDb();
    const conflict = db.timetable.find(
      (t) => t.day === parsed.data.day && t.period === parsed.data.period && t.teacherId === parsed.data.teacherId,
    );
    if (conflict) {
      res.status(409).json({ error: 'Scheduling conflict: teacher is already assigned during this period.' });
      return;
    }
    const slot = { id: crypto.randomUUID(), ...parsed.data };
    db.timetable.push(slot);
    saveDb(db);
    res.status(201).json(slot);
  });

  app.delete('/api/timetable/:id', requireAuth, requireModule('academics', 'delete'), (req: AuthedRequest, res) => {
    const db = loadDb();
    db.timetable = db.timetable.filter((t) => t.id !== req.params.id);
    saveDb(db);
    res.json({ ok: true });
  });

  app.post('/api/homework', requireAuth, requireModule('academics', 'create'), (req: AuthedRequest, res) => {
    const schema = z.object({
      classId: z.string().min(1),
      subjectId: z.string().min(1),
      title: z.string().min(2).max(160),
      description: z.string().max(1000).default(''),
      dueDateAd: z.string().min(4),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) { res.status(400).json({ error: 'Invalid homework fields.' }); return; }
    const db = loadDb();
    const hw = {
      id: crypto.randomUUID(),
      ...parsed.data,
      dueDateBs: adToBs(parsed.data.dueDateAd),
      teacherId: req.authUser!.id,
      createdAt: new Date().toISOString(),
    };
    db.homework.unshift(hw);
    saveDb(db);
    res.status(201).json(hw);
  });

  // ========================================================================
  // STUDENTS (AUTO-ID, AUTO-INVOICE, BULK IMPORT, LEAVING WORKFLOW)
  // ========================================================================
  const studentSchema = z.object({
    fullName: z.string().min(2).max(140),
    rollNumber: z.number().int().min(1).max(999).optional(),
    gender: z.enum(['Male', 'Female', 'Other']).default('Male'),
    dobAd: z.string().optional().default(''),
    dobBs: z.string().optional().default(''),
    bloodGroup: z.string().max(10).optional().default(''),
    nationality: z.string().max(40).optional().default('Nepali'),
    religion: z.string().max(40).optional().default(''),
    photoUrl: z.string().max(400).optional().default(''),
    province: z.string().max(80).optional().default(''),
    district: z.string().max(80).optional().default(''),
    municipality: z.string().max(100).optional().default(''),
    wardNumber: z.string().max(20).optional().default(''),
    address: z.string().max(240).optional().default(''),
    fatherName: z.string().max(120).optional().default(''),
    motherName: z.string().max(120).optional().default(''),
    guardianName: z.string().max(120).optional().default(''),
    guardianPhone: z.string().max(40).optional().default(''),
    guardianEmail: z.string().max(120).optional().default(''),
    guardianRelation: z.string().max(40).optional().default('Father'),
    emergencyContact: z.string().max(40).optional().default(''),
    previousSchool: z.string().max(160).optional().default(''),
    classId: z.string().min(1),
    sectionId: z.string().optional().default(''),
    siblingIds: z
      .array(z.string())
      .max(5, 'You can link up to 5 brothers/sisters.')
      .optional()
      .default([]),
    siblingRelationNote: z.string().max(80).optional().default(''),
    yearlyGuardianDealAmount: z.number().min(0).max(5_000_000).optional(),
    yearlyGuardianDealNotes: z.string().max(300).optional().default(''),
    openingDueAmount: z.number().min(0).max(5_000_000).optional().default(0),
    openingDueNote: z.string().max(160).optional().default(''),
    annualTotalFee: z.number().min(0).max(5_000_000).optional().default(0),
    annualFeeDiscount: z.number().min(0).max(5_000_000).optional().default(0),
    autoInvoice: z.boolean().optional().default(true),
  });

  app.post('/api/students', requireAuth, requireModule('students', 'create'), (req: AuthedRequest, res) => {
    const parsed = studentSchema.safeParse(req.body);
    if (!parsed.success) {
      const firstIssue = parsed.error.issues[0]?.message;
      res.status(400).json({ error: firstIssue || 'Please provide valid student details.' });
      return;
    }
    const db = loadDb();
    const classStudents = db.students.filter((s) => s.classId === parsed.data.classId);
    const code = nextDocNumber(db, 'STD');
    const admNo = nextDocNumber(db, 'ADM');
    const dobAd = parsed.data.dobAd || (parsed.data.dobBs ? '' : '2016-05-12');
    const dobBs = parsed.data.dobBs || (dobAd ? adToBs(dobAd) : '');
    const student: Student = {
      id: crypto.randomUUID(),
      studentCode: code,
      admissionNumber: admNo,
      rollNumber: parsed.data.rollNumber || classStudents.length + 1,
      fullName: parsed.data.fullName,
      gender: parsed.data.gender,
      dobAd,
      dobBs,
      bloodGroup: parsed.data.bloodGroup,
      nationality: parsed.data.nationality,
      religion: parsed.data.religion,
      photoUrl: parsed.data.photoUrl,
      province: parsed.data.province || db.school.province,
      district: parsed.data.district || db.school.district,
      municipality: parsed.data.municipality,
      wardNumber: parsed.data.wardNumber,
      address: parsed.data.address,
      fatherName: parsed.data.fatherName,
      motherName: parsed.data.motherName,
      guardianName: parsed.data.guardianName || parsed.data.fatherName,
      guardianPhone: parsed.data.guardianPhone,
      guardianEmail: parsed.data.guardianEmail,
      guardianRelation: parsed.data.guardianRelation,
      emergencyContact: parsed.data.emergencyContact || parsed.data.guardianPhone,
      previousSchool: parsed.data.previousSchool,
      admissionDateAd: todayKathmanduAd(),
      admissionDateBs: todayKathmanduBs(),
      academicYearId: db.academicYears.find((a) => a.isCurrent)?.id || 'ay-current',
      classId: parsed.data.classId,
      sectionId: parsed.data.sectionId,
      status: 'Active',
      siblingIds: parsed.data.siblingIds.filter((sid) => db.students.some((x) => x.id === sid)),
      siblingRelationNote: parsed.data.siblingRelationNote,
      yearlyGuardianDeal:
        parsed.data.yearlyGuardianDealAmount && parsed.data.yearlyGuardianDealAmount > 0
          ? {
              academicYear: db.academicYears.find((a) => a.isCurrent)?.name || currentBsYear(),
              agreedAmount: parsed.data.yearlyGuardianDealAmount,
              notes: parsed.data.yearlyGuardianDealNotes || '',
              examMilestones: { firstTermPct: 25, secondTermPct: 50, thirdTermPct: 75, finalPct: 100 },
              updatedAt: new Date().toISOString(),
            }
          : undefined,
      disciplineNotes: [],
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    db.students.unshift(student);
    // Keep sibling links bidirectional
    for (const sid of student.siblingIds || []) {
      const sib = db.students.find((x) => x.id === sid);
      if (sib) {
        const set = new Set([...(sib.siblingIds || []), student.id]);
        sib.siblingIds = Array.from(set);
      }
    }

    let initialInvoice: FeeInvoice | null = null;
    if (parsed.data.autoInvoice) {
      initialInvoice = createInitialInvoiceForStudent(db, student, req.authUser!, 'Admission & First Month', true);
    }

    let openingDueInvoice: FeeInvoice | null = null;
    if (parsed.data.openingDueAmount > 0) {
      openingDueInvoice = createOpeningDueInvoiceForStudent(
        db,
        student,
        req.authUser!,
        parsed.data.openingDueAmount,
        parsed.data.openingDueNote,
      );
      if (openingDueInvoice) {
        appendStudentLedgerEntry(db, {
          dateAd: openingDueInvoice.issueDateAd,
          dateBs: openingDueInvoice.issueDateBs,
          invoiceNumber: openingDueInvoice.invoiceNumber,
          studentId: student.id,
          academicYearId: student.academicYearId,
          particulars: parsed.data.openingDueNote || 'Previous Academic Year Due',
          entryType: 'PREVIOUS_DUE',
          debit: openingDueInvoice.totalAmount,
          credit: 0,
          sourceId: openingDueInvoice.id,
          createdBy: req.authUser!.fullName,
        });
      }
    }

    // Annual Fee Plan (auto-split evenly across current academic year's dynamic examinations)
    let feePlan: StudentFeePlan | null = null;
    if (parsed.data.annualTotalFee > 0) {
      if (!db.studentFeePlans) db.studentFeePlans = [];
      const currentAy = db.academicYears.find((a) => a.id === student.academicYearId) || db.academicYears.find((a) => a.isCurrent) || db.academicYears[0];
      const examConfigs = currentAy?.examConfigs || [];
      const netAnnual = Math.max(0, Math.round((parsed.data.annualTotalFee - parsed.data.annualFeeDiscount) * 100) / 100);
      const installments = generateExamInstallments(parsed.data.annualTotalFee, parsed.data.annualFeeDiscount, 0, examConfigs);
      feePlan = {
        id: crypto.randomUUID(),
        studentId: student.id,
        academicYearId: student.academicYearId,
        annualTotalFee: parsed.data.annualTotalFee,
        previousYearDue: parsed.data.openingDueAmount || 0,
        discount: parsed.data.annualFeeDiscount || 0,
        adjustmentAmount: 0,
        adjustmentNote: '',
        installments,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };
      db.studentFeePlans.push(feePlan);
      // Create annual fee invoice & ledger debit only if not double-billed with autoInvoice
      if (netAnnual > 0 && !initialInvoice) {
        const invNo = nextDocNumber(db, 'INV');
        const dateAd = todayKathmanduAd();
        const dateBs = todayKathmanduBs();
        const annualInv: FeeInvoice = {
          id: crypto.randomUUID(),
          invoiceNumber: invNo,
          studentId: student.id,
          academicYearId: student.academicYearId,
          classId: student.classId,
          billingPeriod: `Annual Fee (${currentAy?.name || currentBsYear()})`,
          idempotencyKey: `${student.id}:annual:${student.academicYearId}`,
          issueDateAd: dateAd,
          issueDateBs: dateBs,
          dueDateAd: dateAd,
          dueDateBs: dateBs,
          items: [{ categoryId: 'annual-plan', name: `Annual Tuition & Academic Fee (${currentAy?.name || ''})`, amount: parsed.data.annualTotalFee }],
          subtotal: parsed.data.annualTotalFee,
          discount: parsed.data.annualFeeDiscount || 0,
          fine: 0,
          totalAmount: netAnnual,
          paidAmount: 0,
          status: 'Unpaid',
          createdAt: new Date().toISOString(),
        };
        const je = postJournalEntry(db, {
          voucherType: 'Journal',
          description: `Annual Fee Plan ${invNo} — ${student.fullName}`,
          referenceModule: 'fees',
          referenceId: annualInv.id,
          createdBy: req.authUser!.fullName,
          lines: [
            { accountId: 'acc-1100', debit: netAnnual, credit: 0, memo: invNo },
            ...(parsed.data.annualFeeDiscount > 0 ? [{ accountId: 'acc-5050', debit: parsed.data.annualFeeDiscount, credit: 0, memo: 'Annual fee discount' }] : []),
            { accountId: 'acc-4001', debit: 0, credit: parsed.data.annualTotalFee, memo: annualInv.billingPeriod },
          ],
        });
        annualInv.journalEntryId = je.id;
        db.feeInvoices.unshift(annualInv);
        initialInvoice = annualInv;
        appendStudentLedgerEntry(db, {
          dateAd,
          dateBs,
          invoiceNumber: invNo,
          studentId: student.id,
          academicYearId: student.academicYearId,
          particulars: `Annual Fee Charged (${currentAy?.name || ''})`,
          entryType: 'FEE_CHARGE',
          debit: parsed.data.annualTotalFee,
          credit: 0,
          sourceId: annualInv.id,
          createdBy: req.authUser!.fullName,
        });
        if (parsed.data.annualFeeDiscount > 0) {
          appendStudentLedgerEntry(db, {
            dateAd,
            dateBs,
            invoiceNumber: invNo,
            studentId: student.id,
            academicYearId: student.academicYearId,
            particulars: 'Annual Fee Discount Allowed',
            entryType: 'DISCOUNT',
            debit: 0,
            credit: parsed.data.annualFeeDiscount,
            sourceId: annualInv.id,
            createdBy: req.authUser!.fullName,
          });
        }
      }
    } else if (initialInvoice) {
      appendStudentLedgerEntry(db, {
        dateAd: initialInvoice.issueDateAd,
        dateBs: initialInvoice.issueDateBs,
        invoiceNumber: initialInvoice.invoiceNumber,
        studentId: student.id,
        academicYearId: student.academicYearId,
        particulars: initialInvoice.billingPeriod,
        entryType: 'FEE_CHARGE',
        debit: initialInvoice.totalAmount,
        credit: 0,
        sourceId: initialInvoice.id,
        createdBy: req.authUser!.fullName,
      });
    }

    recordAudit(
      db,
      req.authUser!,
      'students',
      'ADMIT_STUDENT',
      student.id,
      `Registered student ${student.fullName} (${student.studentCode})${openingDueInvoice ? ` with opening due NPR ${openingDueInvoice.totalAmount}` : ''}${feePlan ? ` and annual fee NPR ${feePlan.annualTotalFee}` : ''}.`,
    );
    saveDb(db);
    res.status(201).json({
      student: { ...student, balance: getStudentBalance(db, student.id) },
      initialInvoice,
      openingDueInvoice,
      feePlan,
    });
  });

  app.put('/api/students/:id', requireAuth, requireModule('students', 'edit'), (req: AuthedRequest, res) => {
    const db = loadDb();
    const st = db.students.find((s) => s.id === req.params.id);
    if (!st) { res.status(404).json({ error: 'Student not found.' }); return; }
    const editable = [
      'fullName', 'gender', 'dobAd', 'dobBs', 'bloodGroup', 'nationality', 'religion', 'photoUrl',
      'province', 'district', 'municipality', 'wardNumber', 'address', 'fatherName', 'motherName',
      'guardianName', 'guardianPhone', 'guardianEmail', 'guardianRelation', 'emergencyContact',
      'previousSchool', 'classId', 'sectionId', 'status', 'leavingReason',
    ] as const;
    for (const k of editable) {
      if (k in req.body && typeof req.body[k] === 'string') {
        (st as unknown as Record<string, unknown>)[k] = req.body[k];
      }
    }
    if (typeof req.body.rollNumber === 'number') st.rollNumber = req.body.rollNumber;
    if (req.body.status && req.body.status !== 'Active' && !st.leavingDateAd) {
      st.leavingDateAd = todayKathmanduAd();
      st.leavingDateBs = todayKathmanduBs();
    }
    st.updatedAt = new Date().toISOString();
    recordAudit(db, req.authUser!, 'students', 'UPDATE_STUDENT', st.id, `Updated student ${st.fullName}.`);
    saveDb(db);
    res.json({ ...st, balance: getStudentBalance(db, st.id) });
  });

  app.put('/api/students/:id/siblings', requireAuth, requireModule('students', 'edit'), (req: AuthedRequest, res) => {
    const schema = z.object({
      siblingIds: z.array(z.string()).max(5, 'You can link up to 5 brothers/sisters.'),
      siblingRelationNote: z.string().max(80).optional().default(''),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      const firstIssue = parsed.error.issues[0]?.message;
      res.status(400).json({ error: firstIssue || 'Invalid sibling selection (max 5 brothers/sisters).' });
      return;
    }
    const db = loadDb();
    const st = db.students.find((s) => s.id === req.params.id);
    if (!st) { res.status(404).json({ error: 'Student not found.' }); return; }

    const validNext = Array.from(
      new Set(parsed.data.siblingIds.filter((sid) => sid !== st.id && db.students.some((x) => x.id === sid))),
    ).slice(0, 5);
    const previous = st.siblingIds || [];
    // Remove reverse link for unlinked siblings
    for (const oldId of previous) {
      if (!validNext.includes(oldId)) {
        const oldSib = db.students.find((x) => x.id === oldId);
        if (oldSib) {
          oldSib.siblingIds = (oldSib.siblingIds || []).filter((id) => id !== st.id);
        }
      }
    }
    // Add reverse link for newly linked siblings
    for (const sid of validNext) {
      const sib = db.students.find((x) => x.id === sid);
      if (sib) {
        sib.siblingIds = Array.from(new Set([...(sib.siblingIds || []), st.id]));
      }
    }
    st.siblingIds = validNext;
    st.siblingRelationNote = parsed.data.siblingRelationNote;
    st.updatedAt = new Date().toISOString();
    recordAudit(db, req.authUser!, 'students', 'LINK_SIBLINGS', st.id, `Updated ${validNext.length} sibling link(s) for ${st.fullName}.`);
    saveDb(db);
    res.json({ ...st, balance: getStudentBalance(db, st.id) });
  });

  app.put('/api/students/:id/guardian-deal', requireAuth, requireModule('students', 'edit'), (req: AuthedRequest, res) => {
    const schema = z.object({
      academicYear: z.string().min(2).max(40),
      agreedAmount: z.number().min(0).max(5_000_000),
      notes: z.string().max(400).optional().default(''),
      examMilestones: z.object({
        firstTermPct: z.number().min(0).max(100),
        secondTermPct: z.number().min(0).max(100),
        thirdTermPct: z.number().min(0).max(100),
        finalPct: z.number().min(0).max(100),
      }),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) { res.status(400).json({ error: 'Invalid yearly guardian deal details.' }); return; }
    const db = loadDb();
    const st = db.students.find((s) => s.id === req.params.id);
    if (!st) { res.status(404).json({ error: 'Student not found.' }); return; }

    st.yearlyGuardianDeal = {
      ...parsed.data,
      updatedAt: new Date().toISOString(),
    };
    st.updatedAt = new Date().toISOString();
    recordAudit(
      db,
      req.authUser!,
      'students',
      'SET_GUARDIAN_DEAL',
      st.id,
      `Set yearly guardian deal NPR ${parsed.data.agreedAmount} (${parsed.data.academicYear}) for ${st.fullName}.`,
    );
    saveDb(db);
    res.json({ ...st, balance: getStudentBalance(db, st.id) });
  });

  app.post('/api/students/bulk-import', requireAuth, requireModule('students', 'create'), (req: AuthedRequest, res) => {
    const rows = Array.isArray(req.body.rows) ? req.body.rows : [];
    const defaultClassId = String(req.body.classId || '');
    const db = loadDb();
    if (!defaultClassId || !db.classes.some((c) => c.id === defaultClassId)) {
      res.status(400).json({ error: 'Select a valid destination class.' });
      return;
    }
    let created = 0;
    const errors: string[] = [];
    for (let i = 0; i < Math.min(rows.length, 300); i++) {
      const r = rows[i];
      const name = String(r.fullName || r.name || r['Full Name'] || '').trim();
      if (!name) {
        errors.push(`Row ${i + 1}: Missing student name.`);
        continue;
      }
      const st: Student = {
        id: crypto.randomUUID(),
        studentCode: nextDocNumber(db, 'STD'),
        admissionNumber: nextDocNumber(db, 'ADM'),
        rollNumber: Number(r.rollNumber || r.roll || created + 1),
        fullName: name,
        gender: (['Male', 'Female', 'Other'].includes(r.gender) ? r.gender : 'Male') as Student['gender'],
        dobAd: String(r.dobAd || ''),
        dobBs: String(r.dobBs || ''),
        bloodGroup: String(r.bloodGroup || ''),
        nationality: 'Nepali',
        religion: '',
        photoUrl: '',
        province: db.school.province,
        district: db.school.district,
        municipality: String(r.municipality || ''),
        wardNumber: '',
        address: String(r.address || ''),
        fatherName: String(r.fatherName || r.father || ''),
        motherName: String(r.motherName || r.mother || ''),
        guardianName: String(r.guardianName || r.fatherName || ''),
        guardianPhone: String(r.guardianPhone || r.phone || ''),
        guardianEmail: '',
        guardianRelation: 'Father',
        emergencyContact: String(r.guardianPhone || r.phone || ''),
        previousSchool: '',
        admissionDateAd: todayKathmanduAd(),
        admissionDateBs: todayKathmanduBs(),
        academicYearId: db.academicYears.find((a) => a.isCurrent)?.id || 'ay-current',
        classId: defaultClassId,
        sectionId: '',
        status: 'Active',
        disciplineNotes: [],
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };
      db.students.push(st);
      created++;
    }
    recordAudit(db, req.authUser!, 'students', 'BULK_IMPORT', defaultClassId, `Imported ${created} students.`);
    saveDb(db);
    res.json({ created, errors });
  });

  app.post('/api/students/promote', requireAuth, requireModule('students', 'edit'), (req: AuthedRequest, res) => {
    const { studentIds, targetClassId } = req.body;
    const db = loadDb();
    if (!Array.isArray(studentIds) || !db.classes.some((c) => c.id === targetClassId)) {
      res.status(400).json({ error: 'Invalid promotion selection.' });
      return;
    }
    let count = 0;
    for (const id of studentIds) {
      const s = db.students.find((x) => x.id === id);
      if (s) {
        s.classId = targetClassId;
        s.updatedAt = new Date().toISOString();
        count++;
      }
    }
    recordAudit(db, req.authUser!, 'students', 'BULK_PROMOTE', targetClassId, `Promoted ${count} students.`);
    saveDb(db);
    res.json({ promoted: count });
  });

  // ========================================================================
  // TEACHERS, STAFF & HR LEAVES
  // ========================================================================
  app.post('/api/staff', requireAuth, requireModule('staff', 'create'), (req: AuthedRequest, res) => {
    const schema = z.object({
      kind: z.enum(['teacher', 'staff']).default('teacher'),
      fullName: z.string().min(2).max(120),
      gender: z.enum(['Male', 'Female', 'Other']).default('Male'),
      dobBs: z.string().optional().default(''),
      phone: z.string().max(40).default(''),
      email: z.string().max(120).optional().default(''),
      address: z.string().max(240).optional().default(''),
      photoUrl: z.string().max(400).optional().default(''),
      qualification: z.string().max(120).optional().default(''),
      specialization: z.string().max(120).optional().default(''),
      department: z.string().max(80).optional().default('Academics'),
      position: z.string().max(80).default('Teacher'),
      employmentType: z.enum(['Full-Time', 'Part-Time', 'Contract']).default('Full-Time'),
      basicSalary: z.number().min(0).default(0),
      allowances: z.number().min(0).default(0),
      previousSalaryDue: z.number().min(0).optional().default(0),
      openingAdvance: z.number().min(0).optional().default(0),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) { res.status(400).json({ error: 'Invalid employee details.' }); return; }
    const db = loadDb();
    const employee = {
      id: crypto.randomUUID(),
      employeeCode: nextDocNumber(db, parsed.data.kind === 'teacher' ? 'TCH' : 'STF'),
      ...parsed.data,
      joiningDateAd: todayKathmanduAd(),
      joiningDateBs: todayKathmanduBs(),
      status: 'Active' as const,
      createdAt: new Date().toISOString(),
    };
    db.staff.unshift(employee);
    if (parsed.data.previousSalaryDue > 0) {
      const je = postJournalEntry(db, {
        voucherType: 'Journal',
        description: `Opening Salary Payable — ${employee.fullName} (${employee.employeeCode})`,
        referenceModule: 'payroll',
        referenceId: employee.id,
        createdBy: req.authUser!.fullName,
        lines: [
          { accountId: 'acc-5001', debit: parsed.data.previousSalaryDue, credit: 0, memo: 'Opening salary due' },
          { accountId: 'acc-2200', debit: 0, credit: parsed.data.previousSalaryDue, memo: employee.employeeCode },
        ],
      });
      appendTeacherSalaryEntry(db, {
        staffId: employee.id,
        entryDateAd: employee.joiningDateAd,
        entryDateBs: employee.joiningDateBs,
        salaryMonth: 'Opening Balance',
        entryType: 'PREVIOUS_DUE',
        description: 'Previous Salary Due (Opening Balance)',
        debit: 0,
        credit: parsed.data.previousSalaryDue,
        journalEntryId: je.id,
        createdBy: req.authUser!.fullName,
      });
    }
    recordAudit(db, req.authUser!, 'staff', 'CREATE_EMPLOYEE', employee.id, `Added ${employee.kind} ${employee.fullName} (${employee.employeeCode}).`);
    saveDb(db);
    res.status(201).json({ ...employee, salarySummary: computeTeacherPayable(db, employee.id) });
  });

  app.put('/api/staff/:id', requireAuth, requireModule('staff', 'edit'), (req: AuthedRequest, res) => {
    const db = loadDb();
    const st = db.staff.find((s) => s.id === req.params.id);
    if (!st) { res.status(404).json({ error: 'Employee not found.' }); return; }
    const prevSalary = st.basicSalary + st.allowances;
    const editableStr = ['fullName', 'gender', 'dobBs', 'phone', 'email', 'address', 'photoUrl', 'qualification', 'specialization', 'department', 'position', 'employmentType', 'status'] as const;
    for (const k of editableStr) {
      if (k in req.body && typeof req.body[k] === 'string') {
        (st as unknown as Record<string, unknown>)[k] = req.body[k];
      }
    }
    if (typeof req.body.basicSalary === 'number' && req.body.basicSalary >= 0) st.basicSalary = req.body.basicSalary;
    if (typeof req.body.allowances === 'number' && req.body.allowances >= 0) st.allowances = req.body.allowances;
    const nextSalary = st.basicSalary + st.allowances;
    recordAudit(db, req.authUser!, 'staff', 'UPDATE_EMPLOYEE', st.id, `Updated ${st.fullName} (${st.employeeCode}).`, {
      previousValue: `Monthly Salary NPR ${prevSalary}`,
      updatedValue: `Monthly Salary NPR ${nextSalary}`,
    });
    saveDb(db);
    res.json({ ...st, salarySummary: computeTeacherPayable(db, st.id) });
  });

  // Accrue monthly salary (increases Salary Payable)
  app.post('/api/staff/:id/accrue-salary', requireAuth, requireModule('payroll', 'create'), (req: AuthedRequest, res) => {
    const schema = z.object({
      salaryMonth: z.string().min(2).max(60),
      amount: z.number().positive().optional(),
      remarks: z.string().max(240).optional().default(''),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) { res.status(400).json({ error: 'Invalid salary accrual details.' }); return; }
    const db = loadDb();
    const st = db.staff.find((s) => s.id === req.params.id);
    if (!st) { res.status(404).json({ error: 'Employee not found.' }); return; }
    const amount = Math.round((parsed.data.amount ?? (st.basicSalary + st.allowances)) * 100) / 100;
    if (amount <= 0) { res.status(400).json({ error: 'Salary amount must be greater than zero.' }); return; }
    const dateAd = todayKathmanduAd();
    const dateBs = todayKathmanduBs();
    const je = postJournalEntry(db, {
      voucherType: 'Payroll',
      description: `Salary Accrued (${parsed.data.salaryMonth}) — ${st.fullName}`,
      referenceModule: 'payroll',
      referenceId: st.id,
      createdBy: req.authUser!.fullName,
      lines: [
        { accountId: 'acc-5001', debit: amount, credit: 0, memo: parsed.data.salaryMonth },
        { accountId: 'acc-2200', debit: 0, credit: amount, memo: st.employeeCode },
      ],
    });
    const entry = appendTeacherSalaryEntry(db, {
      staffId: st.id,
      academicYearId: db.academicYears.find((a) => a.isCurrent)?.id,
      entryDateAd: dateAd,
      entryDateBs: dateBs,
      salaryMonth: parsed.data.salaryMonth,
      entryType: 'SALARY_EARNED',
      description: `Monthly Salary Earned — ${parsed.data.salaryMonth}`,
      monthlySalarySnapshot: amount,
      debit: 0,
      credit: amount,
      remarks: parsed.data.remarks,
      journalEntryId: je.id,
      createdBy: req.authUser!.fullName,
    });
    recordAudit(db, req.authUser!, 'payroll', 'ACCRUE_SALARY', entry.id, `Accrued NPR ${amount} for ${st.fullName} (${parsed.data.salaryMonth}).`);
    saveDb(db);
    res.status(201).json({ entry, salarySummary: computeTeacherPayable(db, st.id) });
  });

  // PAY SALARY (supports partial, full, advance, adjustment, auto-accrual, voucher generation)
  app.post('/api/staff/:id/pay-salary', requireAuth, requireModule('payroll', 'approve'), (req: AuthedRequest, res) => {
    const schema = z.object({
      salaryMonth: z.string().min(2).max(60),
      paymentDateAd: z.string().optional(),
      amountToPay: z.number().positive(),
      advanceAmount: z.number().min(0).optional().default(0),
      adjustmentAmount: z.number().optional().default(0),
      adjustmentNote: z.string().max(160).optional().default(''),
      paymentMethod: z.enum(['Cash', 'Bank Transfer', 'Online', 'Cheque']).default('Cash'),
      accountId: z.string().default('acc-1001'),
      referenceNo: z.string().max(80).optional().default(''),
      remarks: z.string().max(300).optional().default(''),
      isAdvance: z.boolean().optional().default(false),
      accrueIfMissing: z.boolean().optional().default(true),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) { res.status(400).json({ error: 'Invalid salary payment details.' }); return; }
    const db = loadDb();
    const st = db.staff.find((s) => s.id === req.params.id);
    if (!st) { res.status(404).json({ error: 'Employee not found.' }); return; }
    const dateAd = parsed.data.paymentDateAd || todayKathmanduAd();
    const dateBs = adToBs(dateAd) || todayKathmanduBs();
    const monthlySalary = Math.round(((st.basicSalary || 0) + (st.allowances || 0)) * 100) / 100;
    const prevSummary = computeTeacherPayable(db, st.id);
    const currentAy = db.academicYears.find((a) => a.isCurrent);

    // Auto-accrue monthly salary if requested, not an advance, and month not yet accrued
    const alreadyAccrued = (db.teacherSalaryLedger || []).some(
      (e) => e.staffId === st.id && e.entryType === 'SALARY_EARNED' && e.salaryMonth.toLowerCase() === parsed.data.salaryMonth.toLowerCase() && !e.isReversed,
    );
    if (parsed.data.accrueIfMissing && !parsed.data.isAdvance && !alreadyAccrued && monthlySalary > 0) {
      const accJe = postJournalEntry(db, {
        voucherType: 'Payroll',
        description: `Salary Earned (${parsed.data.salaryMonth}) — ${st.fullName}`,
        referenceModule: 'payroll',
        referenceId: st.id,
        entryDateAd: dateAd,
        createdBy: req.authUser!.fullName,
        lines: [
          { accountId: 'acc-5001', debit: monthlySalary, credit: 0, memo: parsed.data.salaryMonth },
          { accountId: 'acc-2200', debit: 0, credit: monthlySalary, memo: st.employeeCode },
        ],
      });
      appendTeacherSalaryEntry(db, {
        staffId: st.id,
        academicYearId: currentAy?.id,
        entryDateAd: dateAd,
        entryDateBs: dateBs,
        salaryMonth: parsed.data.salaryMonth,
        entryType: 'SALARY_EARNED',
        description: `Monthly Salary Earned — ${parsed.data.salaryMonth}`,
        monthlySalarySnapshot: monthlySalary,
        debit: 0,
        credit: monthlySalary,
        journalEntryId: accJe.id,
        createdBy: req.authUser!.fullName,
      });
    }

    // Optional adjustment entry (positive adds payable bonus; negative deducts)
    if (parsed.data.adjustmentAmount !== 0) {
      const adj = Math.round(parsed.data.adjustmentAmount * 100) / 100;
      const isBonus = adj > 0;
      const absAdj = Math.abs(adj);
      const adjJe = postJournalEntry(db, {
        voucherType: 'Journal',
        description: `Salary Adjustment (${parsed.data.salaryMonth}) — ${st.fullName}: ${parsed.data.adjustmentNote || 'Adjustment'}`,
        referenceModule: 'payroll',
        referenceId: st.id,
        entryDateAd: dateAd,
        createdBy: req.authUser!.fullName,
        lines: isBonus
          ? [
              { accountId: 'acc-5001', debit: absAdj, credit: 0, memo: 'Salary bonus/adjustment' },
              { accountId: 'acc-2200', debit: 0, credit: absAdj, memo: st.employeeCode },
            ]
          : [
              { accountId: 'acc-2200', debit: absAdj, credit: 0, memo: 'Salary deduction/adjustment' },
              { accountId: 'acc-5001', debit: 0, credit: absAdj, memo: st.employeeCode },
            ],
      });
      appendTeacherSalaryEntry(db, {
        staffId: st.id,
        academicYearId: currentAy?.id,
        entryDateAd: dateAd,
        entryDateBs: dateBs,
        salaryMonth: parsed.data.salaryMonth,
        entryType: 'ADJUSTMENT',
        description: parsed.data.adjustmentNote || (isBonus ? 'Salary Bonus / Addition' : 'Salary Deduction'),
        adjustmentAmount: adj,
        debit: isBonus ? 0 : absAdj,
        credit: isBonus ? absAdj : 0,
        journalEntryId: adjJe.id,
        createdBy: req.authUser!.fullName,
      });
    }

    // Record actual Salary Payment or Advance (reduces payable, credits Cash/Bank)
    const voucherNumber = nextDocNumber(db, 'SAL');
    const payAmt = Math.round(parsed.data.amountToPay * 100) / 100;
    const payJe = postJournalEntry(db, {
      voucherType: 'Payroll',
      description: `${parsed.data.isAdvance ? 'Salary Advance' : 'Salary Payment'} ${voucherNumber} — ${st.fullName} (${parsed.data.salaryMonth})`,
      referenceModule: 'payroll',
      referenceId: st.id,
      entryDateAd: dateAd,
      createdBy: req.authUser!.fullName,
      lines: [
        { accountId: 'acc-2200', debit: payAmt, credit: 0, memo: voucherNumber },
        { accountId: parsed.data.accountId, debit: 0, credit: payAmt, memo: `${parsed.data.paymentMethod} ${parsed.data.referenceNo || ''}`.trim() },
      ],
    });
    const entry = appendTeacherSalaryEntry(db, {
      staffId: st.id,
      academicYearId: currentAy?.id,
      entryDateAd: dateAd,
      entryDateBs: dateBs,
      salaryMonth: parsed.data.salaryMonth,
      entryType: parsed.data.isAdvance ? 'ADVANCE' : 'SALARY_PAYMENT',
      voucherNumber,
      description: `${parsed.data.isAdvance ? 'Salary Advance' : 'Salary Payment'} — ${parsed.data.salaryMonth}`,
      monthlySalarySnapshot: monthlySalary,
      previousDueSnapshot: prevSummary.remainingPayable,
      advanceAmount: parsed.data.advanceAmount || (parsed.data.isAdvance ? payAmt : 0),
      debit: payAmt,
      credit: 0,
      paymentMethod: parsed.data.paymentMethod,
      accountId: parsed.data.accountId,
      referenceNo: parsed.data.referenceNo,
      remarks: parsed.data.remarks,
      journalEntryId: payJe.id,
      createdBy: req.authUser!.fullName,
    });
    const updatedSummary = computeTeacherPayable(db, st.id);
    recordAudit(
      db,
      req.authUser!,
      'payroll',
      'PAY_SALARY',
      entry.id,
      `Paid NPR ${payAmt} to ${st.fullName} (${voucherNumber}, ${parsed.data.salaryMonth}). Remaining payable: NPR ${updatedSummary.remainingPayable}.`,
      {
        previousValue: `Payable NPR ${prevSummary.remainingPayable}`,
        updatedValue: `Payable NPR ${updatedSummary.remainingPayable}`,
        approvedBy: req.authUser!.fullName,
      },
    );
    saveDb(db);
    res.status(201).json({ entry, salarySummary: updatedSummary });
  });

  app.post('/api/teacher-salary/:id/reverse', requireAuth, requireModule('payroll', 'approve'), (req: AuthedRequest, res) => {
    const db = loadDb();
    const orig = (db.teacherSalaryLedger || []).find((e) => e.id === req.params.id);
    if (!orig) { res.status(404).json({ error: 'Salary record not found.' }); return; }
    if (orig.isReversed || orig.entryType === 'REVERSAL') {
      res.status(400).json({ error: 'This salary transaction has already been reversed.' });
      return;
    }
    const reason = String(req.body.reason || 'Authorized reversal').slice(0, 200);
    const origJe = orig.journalEntryId ? db.journalEntries.find((j) => j.id === orig.journalEntryId) : null;
    let revJeId: string | undefined;
    if (origJe && origJe.status === 'Posted') {
      const revJe = postJournalEntry(db, {
        voucherType: 'Payroll',
        description: `REVERSAL of ${origJe.voucherNumber}: ${reason}`,
        referenceModule: 'payroll',
        referenceId: orig.id,
        reversalOfId: origJe.id,
        createdBy: req.authUser!.fullName,
        lines: origJe.lines.map((l) => ({ accountId: l.accountId, debit: l.credit, credit: l.debit, memo: `Rev: ${l.memo}` })),
      });
      origJe.status = 'Reversed';
      revJeId = revJe.id;
    }
    orig.isReversed = true;
    const revEntry = appendTeacherSalaryEntry(db, {
      staffId: orig.staffId,
      academicYearId: orig.academicYearId,
      entryDateAd: todayKathmanduAd(),
      entryDateBs: todayKathmanduBs(),
      salaryMonth: orig.salaryMonth,
      entryType: 'REVERSAL',
      voucherNumber: orig.voucherNumber ? `REV-${orig.voucherNumber}` : undefined,
      description: `Reversal of ${orig.description} — ${reason}`,
      debit: orig.credit,
      credit: orig.debit,
      journalEntryId: revJeId,
      reversalOfId: orig.id,
      remarks: reason,
      createdBy: req.authUser!.fullName,
    });
    recordAudit(db, req.authUser!, 'payroll', 'REVERSE_SALARY', revEntry.id, `Reversed salary entry ${orig.voucherNumber || orig.id}: ${reason}.`, {
      approvedBy: req.authUser!.fullName,
    });
    saveDb(db);
    res.json({ ok: true, reversal: revEntry, salarySummary: computeTeacherPayable(db, orig.staffId) });
  });

  app.post('/api/leaves', requireAuth, (req: AuthedRequest, res) => {
    const schema = z.object({
      staffId: z.string().min(1),
      fromDateAd: z.string().min(4),
      toDateAd: z.string().min(4),
      reason: z.string().min(2).max(400),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) { res.status(400).json({ error: 'Invalid leave request.' }); return; }
    const db = loadDb();
    const emp = db.staff.find((s) => s.id === parsed.data.staffId);
    if (!emp) { res.status(404).json({ error: 'Employee not found.' }); return; }
    const leave = {
      id: crypto.randomUUID(),
      staffId: emp.id,
      staffName: emp.fullName,
      fromDateAd: parsed.data.fromDateAd,
      toDateAd: parsed.data.toDateAd,
      fromDateBs: adToBs(parsed.data.fromDateAd),
      toDateBs: adToBs(parsed.data.toDateAd),
      reason: parsed.data.reason,
      status: 'Pending' as const,
      createdAt: new Date().toISOString(),
    };
    db.leaves.unshift(leave);
    saveDb(db);
    res.status(201).json(leave);
  });

  app.put('/api/leaves/:id', requireAuth, requireModule('staff', 'approve'), (req: AuthedRequest, res) => {
    const db = loadDb();
    const leave = db.leaves.find((l) => l.id === req.params.id);
    if (!leave) { res.status(404).json({ error: 'Leave not found.' }); return; }
    const status = req.body.status === 'Approved' ? 'Approved' : 'Rejected';
    leave.status = status;
    recordAudit(db, req.authUser!, 'staff', 'DECIDE_LEAVE', leave.id, `${status} leave for ${leave.staffName}.`);
    saveDb(db);
    res.json(leave);
  });

  // ========================================================================
  // ATTENDANCE (BATCH UPSERT)
  // ========================================================================
  app.post('/api/attendance/batch', requireAuth, requireModule('attendance', 'create'), (req: AuthedRequest, res) => {
    const schema = z.object({
      entityType: z.enum(['student', 'teacher', 'staff']),
      classId: z.string().optional(),
      dateAd: z.string().min(4),
      entries: z.array(z.object({
        entityId: z.string().min(1),
        status: z.enum(['Present', 'Absent', 'Late', 'Leave', 'Holiday']),
        remarks: z.string().max(120).optional(),
      })).min(1),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) { res.status(400).json({ error: 'Invalid attendance entries.' }); return; }
    const db = loadDb();
    const dateBs = adToBs(parsed.data.dateAd);
    for (const item of parsed.data.entries) {
      const idx = db.attendance.findIndex(
        (a) => a.entityType === parsed.data.entityType && a.entityId === item.entityId && a.dateAd === parsed.data.dateAd,
      );
      const record = {
        id: idx >= 0 ? db.attendance[idx].id : crypto.randomUUID(),
        entityType: parsed.data.entityType,
        entityId: item.entityId,
        classId: parsed.data.classId,
        dateAd: parsed.data.dateAd,
        dateBs,
        status: item.status,
        remarks: item.remarks || '',
        recordedBy: req.authUser!.fullName,
      };
      if (idx >= 0) db.attendance[idx] = record;
      else db.attendance.push(record);
    }
    recordAudit(db, req.authUser!, 'attendance', 'RECORD_ATTENDANCE', parsed.data.dateAd, `Saved ${parsed.data.entries.length} ${parsed.data.entityType} attendance entries for ${dateBs} BS.`);
    saveDb(db);
    res.json({ ok: true, count: parsed.data.entries.length });
  });

  // ========================================================================
  // EXAMINATIONS & MARKS & RESULTS
  // ========================================================================
  app.post('/api/examinations', requireAuth, requireModule('examinations', 'create'), (req: AuthedRequest, res) => {
    const schema = z.object({
      name: z.string().min(2).max(120),
      examType: z.enum(['First Terminal', 'Second Terminal', 'Third Terminal', 'Final Examination', 'Unit Test']),
      startDateAd: z.string().min(4),
      endDateAd: z.string().min(4),
      classIds: z.array(z.string()).default([]),
      instructions: z.string().max(600).optional().default('Bring this admit card to the examination hall. Electronic devices are prohibited.'),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) { res.status(400).json({ error: 'Invalid exam fields.' }); return; }
    const db = loadDb();
    const exam = {
      id: crypto.randomUUID(),
      academicYearId: db.academicYears.find((a) => a.isCurrent)?.id || 'ay-current',
      ...parsed.data,
      startDateBs: adToBs(parsed.data.startDateAd),
      endDateBs: adToBs(parsed.data.endDateAd),
      status: 'Draft' as const,
      createdAt: new Date().toISOString(),
    };
    db.examinations.unshift(exam);
    recordAudit(db, req.authUser!, 'examinations', 'CREATE_EXAM', exam.id, `Created examination ${exam.name}.`);
    saveDb(db);
    res.status(201).json(exam);
  });

  app.put('/api/examinations/:id/status', requireAuth, requireModule('examinations', 'publish'), (req: AuthedRequest, res) => {
    const db = loadDb();
    const exam = db.examinations.find((e) => e.id === req.params.id);
    if (!exam) { res.status(404).json({ error: 'Examination not found.' }); return; }
    const status = String(req.body.status || 'Draft');
    if (!['Draft', 'Review', 'Approved', 'Published'].includes(status)) {
      res.status(400).json({ error: 'Invalid status.' });
      return;
    }
    exam.status = status as typeof exam.status;
    recordAudit(db, req.authUser!, 'examinations', 'UPDATE_STATUS', exam.id, `Marked ${exam.name} as ${status}.`);
    saveDb(db);
    res.json(exam);
  });

  app.post('/api/marks/batch', requireAuth, requireModule('examinations', 'create'), (req: AuthedRequest, res) => {
    const schema = z.object({
      examinationId: z.string().min(1),
      subjectId: z.string().min(1),
      entries: z.array(z.object({
        studentId: z.string().min(1),
        theoryObtained: z.number().min(0),
        practicalObtained: z.number().min(0).default(0),
      })),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) { res.status(400).json({ error: 'Invalid marks payload.' }); return; }
    const db = loadDb();
    const subject = db.subjects.find((s) => s.id === parsed.data.subjectId);
    if (!subject) { res.status(404).json({ error: 'Subject not found.' }); return; }

    for (const item of parsed.data.entries) {
      const studentName = db.students.find((s) => s.id === item.studentId)?.fullName || 'Student';
      const total = Math.round((item.theoryObtained + item.practicalObtained) * 100) / 100;
      if (item.theoryObtained < 0 || item.practicalObtained < 0) {
        res.status(400).json({ error: `${studentName}: marks cannot be negative.` });
        return;
      }
      if (item.theoryObtained > subject.theoryMarks) {
        res.status(400).json({
          error: `${studentName}: Theory marks (${item.theoryObtained}) cannot exceed max theory marks (${subject.theoryMarks}) for ${subject.name}.`,
        });
        return;
      }
      if (item.practicalObtained > subject.practicalMarks) {
        res.status(400).json({
          error: `${studentName}: Practical marks (${item.practicalObtained}) cannot exceed max practical marks (${subject.practicalMarks}) for ${subject.name}.`,
        });
        return;
      }
      if (total > subject.fullMarks) {
        res.status(400).json({
          error: `${studentName}: Total marks (${total}) cannot exceed full marks (${subject.fullMarks}) for ${subject.name}.`,
        });
        return;
      }
      const pct = subject.fullMarks > 0 ? (total / subject.fullMarks) * 100 : 0;
      const { remark } = nebGradeFromPercentage(pct);
      const idx = db.marks.findIndex(
        (m) => m.examinationId === parsed.data.examinationId && m.studentId === item.studentId && m.subjectId === parsed.data.subjectId,
      );
      const entry = {
        id: idx >= 0 ? db.marks[idx].id : crypto.randomUUID(),
        examinationId: parsed.data.examinationId,
        studentId: item.studentId,
        subjectId: parsed.data.subjectId,
        theoryObtained: item.theoryObtained,
        practicalObtained: item.practicalObtained,
        totalObtained: total,
        remarks: total >= subject.passMarks ? remark : 'Needs Improvement',
        updatedAt: new Date().toISOString(),
      };
      if (idx >= 0) db.marks[idx] = entry;
      else db.marks.push(entry);
    }
    recordAudit(db, req.authUser!, 'examinations', 'SAVE_MARKS', parsed.data.examinationId, `Saved marks for ${subject.name} (${parsed.data.entries.length} students).`);
    saveDb(db);
    res.json({ ok: true });
  });

  // ========================================================================
  // FEE MANAGEMENT (CATEGORIES, STRUCTURES, AUTO-BILLING, MULTI-PAYMENT)
  // ========================================================================
  app.post('/api/fee-categories', requireAuth, requireModule('fees', 'create'), (req: AuthedRequest, res) => {
    const schema = z.object({
      name: z.string().trim().min(2, 'Enter a fee category name (at least 2 characters).').max(80),
      frequency: z.enum(['Monthly', 'One-Time', 'Annual', 'Per-Exam']),
      isMandatory: z.boolean().default(true),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid fee category.' });
      return;
    }
    const db = loadDb();
    const duplicate = db.feeCategories.some(
      (c) => c.name.trim().toLowerCase() === parsed.data.name.toLowerCase(),
    );
    if (duplicate) {
      res.status(409).json({ error: `Fee category "${parsed.data.name}" already exists.` });
      return;
    }
    const cat = { id: `fcat-${crypto.randomUUID().slice(0, 8)}`, ...parsed.data };
    db.feeCategories.push(cat);
    recordAudit(db, req.authUser!, 'fees', 'CREATE_FEE_CATEGORY', cat.id, `Added fee category ${cat.name} (${cat.frequency}).`);
    saveDb(db);
    res.status(201).json(cat);
  });

  app.put('/api/fee-categories/:id', requireAuth, requireModule('fees', 'edit'), (req: AuthedRequest, res) => {
    const schema = z.object({
      name: z.string().trim().min(2).max(80),
      frequency: z.enum(['Monthly', 'One-Time', 'Annual', 'Per-Exam']),
      isMandatory: z.boolean().default(true),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid fee category.' });
      return;
    }
    const db = loadDb();
    const cat = db.feeCategories.find((c) => c.id === req.params.id);
    if (!cat) { res.status(404).json({ error: 'Fee category not found.' }); return; }
    const duplicate = db.feeCategories.some(
      (c) => c.id !== cat.id && c.name.trim().toLowerCase() === parsed.data.name.toLowerCase(),
    );
    if (duplicate) {
      res.status(409).json({ error: `Fee category "${parsed.data.name}" already exists.` });
      return;
    }
    cat.name = parsed.data.name;
    cat.frequency = parsed.data.frequency;
    cat.isMandatory = parsed.data.isMandatory;
    recordAudit(db, req.authUser!, 'fees', 'UPDATE_FEE_CATEGORY', cat.id, `Updated fee category ${cat.name}.`);
    saveDb(db);
    res.json(cat);
  });

  app.delete('/api/fee-categories/:id', requireAuth, requireModule('fees', 'delete'), (req: AuthedRequest, res) => {
    const db = loadDb();
    const idx = db.feeCategories.findIndex((c) => c.id === req.params.id);
    if (idx < 0) { res.status(404).json({ error: 'Fee category not found.' }); return; }
    const [removed] = db.feeCategories.splice(idx, 1);
    db.feeStructures = db.feeStructures.filter((fs) => fs.categoryId !== removed.id);
    recordAudit(db, req.authUser!, 'fees', 'DELETE_FEE_CATEGORY', removed.id, `Removed fee category ${removed.name}.`);
    saveDb(db);
    res.json({ ok: true });
  });

  app.post('/api/fee-structures', requireAuth, requireModule('fees', 'create'), (req: AuthedRequest, res) => {
    const schema = z.object({
      classId: z.string().min(1),
      categoryId: z.string().min(1),
      amount: z.number().min(0).max(5_000_000),
      dueDay: z.number().int().min(1).max(30).default(15),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) { res.status(400).json({ error: 'Invalid fee structure.' }); return; }
    const db = loadDb();
    const ayId = db.academicYears.find((a) => a.isCurrent)?.id || 'ay-current';
    const cleanAmount = Math.round(parsed.data.amount * 100) / 100;
    const idx = db.feeStructures.findIndex((f) => f.classId === parsed.data.classId && f.categoryId === parsed.data.categoryId);
    if (cleanAmount <= 0) {
      if (idx >= 0) db.feeStructures.splice(idx, 1);
      recordAudit(db, req.authUser!, 'fees', 'SET_FEE_STRUCTURE', `${parsed.data.classId}:${parsed.data.categoryId}`, 'Cleared fee structure entry (0 NPR).');
      saveDb(db);
      res.json({ classId: parsed.data.classId, categoryId: parsed.data.categoryId, amount: 0 });
      return;
    }
    const entry = {
      id: idx >= 0 ? db.feeStructures[idx].id : crypto.randomUUID(),
      academicYearId: ayId,
      classId: parsed.data.classId,
      categoryId: parsed.data.categoryId,
      amount: cleanAmount,
      dueDay: parsed.data.dueDay,
    };
    if (idx >= 0) db.feeStructures[idx] = entry;
    else db.feeStructures.push(entry);
    recordAudit(db, req.authUser!, 'fees', 'SET_FEE_STRUCTURE', entry.id, `Updated fee structure to NPR ${entry.amount}.`);
    saveDb(db);
    res.json(entry);
  });

  app.post('/api/fee-structures/batch', requireAuth, requireModule('fees', 'create'), (req: AuthedRequest, res) => {
    const schema = z.object({
      items: z
        .array(
          z.object({
            classId: z.string().min(1),
            categoryId: z.string().min(1),
            amount: z.number().min(0).max(5_000_000),
            dueDay: z.number().int().min(1).max(30).optional().default(15),
          }),
        )
        .min(1)
        .max(1000),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid class fee structure entries.' });
      return;
    }
    const db = loadDb();
    const ayId = db.academicYears.find((a) => a.isCurrent)?.id || 'ay-current';
    const validClassIds = new Set(db.classes.map((c) => c.id));
    const validCategoryIds = new Set(db.feeCategories.map((c) => c.id));

    let updatedCount = 0;
    let clearedCount = 0;
    for (const item of parsed.data.items) {
      if (!validClassIds.has(item.classId) || !validCategoryIds.has(item.categoryId)) continue;
      const cleanAmount = Math.round(item.amount * 100) / 100;
      const idx = db.feeStructures.findIndex(
        (f) => f.classId === item.classId && f.categoryId === item.categoryId,
      );
      if (cleanAmount <= 0) {
        if (idx >= 0) {
          db.feeStructures.splice(idx, 1);
          clearedCount++;
        }
        continue;
      }
      const entry = {
        id: idx >= 0 ? db.feeStructures[idx].id : crypto.randomUUID(),
        academicYearId: ayId,
        classId: item.classId,
        categoryId: item.categoryId,
        amount: cleanAmount,
        dueDay: item.dueDay,
      };
      if (idx >= 0) db.feeStructures[idx] = entry;
      else db.feeStructures.push(entry);
      updatedCount++;
    }

    recordAudit(
      db,
      req.authUser!,
      'fees',
      'BATCH_SET_FEE_STRUCTURES',
      ayId,
      `Saved ${updatedCount} class-wise fee entries${clearedCount ? ` (${clearedCount} cleared)` : ''}.`,
    );
    saveDb(db);
    res.json({ updated: updatedCount, cleared: clearedCount });
  });

  // Idempotent automatic monthly billing generator
  app.post('/api/fee-invoices/generate-monthly', requireAuth, requireModule('fees', 'create'), (req: AuthedRequest, res) => {
    const schema = z.object({
      billingPeriod: z.string().min(3).max(60),
      classId: z.string().optional().default('ALL'),
      includeOneTime: z.boolean().optional().default(false),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) { res.status(400).json({ error: 'Specify a valid billing period.' }); return; }
    const db = loadDb();
    const targets = db.students.filter(
      (s) => s.status === 'Active' && (parsed.data.classId === 'ALL' || s.classId === parsed.data.classId),
    );
    let created = 0;
    let skipped = 0;
    for (const student of targets) {
      const inv = createInitialInvoiceForStudent(db, student, req.authUser!, parsed.data.billingPeriod, parsed.data.includeOneTime);
      if (inv) created++;
      else skipped++;
    }
    recordAudit(db, req.authUser!, 'fees', 'AUTO_BILLING', parsed.data.billingPeriod, `Generated ${created} invoices (${skipped} skipped/duplicate-prevented).`);
    saveDb(db);
    res.json({ created, skipped });
  });

  // Custom Single Invoice
  app.post('/api/fee-invoices', requireAuth, requireModule('fees', 'create'), (req: AuthedRequest, res) => {
    const schema = z.object({
      studentId: z.string().min(1),
      billingPeriod: z.string().min(2).max(80),
      items: z.array(z.object({ name: z.string().min(1), amount: z.number().positive(), categoryId: z.string().default('custom') })).min(1),
      discount: z.number().min(0).default(0),
      fine: z.number().min(0).default(0),
      dueDateAd: z.string().optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) { res.status(400).json({ error: 'Invalid invoice payload.' }); return; }
    const db = loadDb();
    const student = db.students.find((s) => s.id === parsed.data.studentId);
    if (!student) { res.status(404).json({ error: 'Student not found.' }); return; }
    const subtotal = Math.round(parsed.data.items.reduce((s, i) => s + i.amount, 0) * 100) / 100;
    const totalAmount = Math.max(0, Math.round((subtotal - parsed.data.discount + parsed.data.fine) * 100) / 100);
    const dateAd = todayKathmanduAd();
    const dueAd = parsed.data.dueDateAd || new Date(Date.now() + 15 * 86400000).toISOString().slice(0, 10);
    const inv: FeeInvoice = {
      id: crypto.randomUUID(),
      invoiceNumber: nextDocNumber(db, 'INV'),
      studentId: student.id,
      academicYearId: student.academicYearId,
      classId: student.classId,
      billingPeriod: parsed.data.billingPeriod,
      idempotencyKey: `${student.id}:${parsed.data.billingPeriod}:${crypto.randomUUID().slice(0, 6)}`,
      issueDateAd: dateAd,
      issueDateBs: todayKathmanduBs(),
      dueDateAd: dueAd,
      dueDateBs: adToBs(dueAd),
      items: parsed.data.items,
      subtotal,
      discount: parsed.data.discount,
      fine: parsed.data.fine,
      totalAmount,
      paidAmount: 0,
      status: 'Unpaid',
      createdAt: new Date().toISOString(),
    };
    const je = postJournalEntry(db, {
      voucherType: 'Journal',
      description: `Fee Invoice ${inv.invoiceNumber} — ${student.fullName}`,
      referenceModule: 'fees',
      referenceId: inv.id,
      createdBy: req.authUser!.fullName,
      lines: [
        { accountId: 'acc-1100', debit: totalAmount, credit: 0, memo: inv.invoiceNumber },
        ...(parsed.data.discount > 0 ? [{ accountId: 'acc-5050', debit: parsed.data.discount, credit: 0, memo: 'Fee discount' }] : []),
        { accountId: 'acc-4001', debit: 0, credit: subtotal + parsed.data.fine, memo: inv.billingPeriod },
      ],
    });
    inv.journalEntryId = je.id;
    db.feeInvoices.unshift(inv);
    appendStudentLedgerEntry(db, {
      dateAd,
      dateBs: inv.issueDateBs,
      invoiceNumber: inv.invoiceNumber,
      studentId: student.id,
      academicYearId: inv.academicYearId,
      particulars: inv.billingPeriod,
      entryType: 'FEE_CHARGE',
      debit: totalAmount,
      credit: 0,
      sourceId: inv.id,
      createdBy: req.authUser!.fullName,
    });
    recordAudit(db, req.authUser!, 'fees', 'CREATE_INVOICE', inv.id, `Created invoice ${inv.invoiceNumber} for ${student.fullName} (NPR ${totalAmount}).`);
    saveDb(db);
    res.status(201).json(inv);
  });

  // Fee Payment (Supports full, partial, advance, exam-linked, idempotency, multi-invoice allocation + Student Ledger)
  app.post('/api/fee-payments', requireAuth, requireModule('fees', 'create'), (req: AuthedRequest, res) => {
    const schema = z.object({
      studentId: z.string().min(1),
      invoiceId: z.string().optional(),
      examinationId: z.string().optional(),
      examName: z.string().optional(),
      amount: z.number().positive(),
      discount: z.number().min(0).default(0),
      paymentMethod: z.enum(['Cash', 'Bank Transfer', 'Online', 'Cheque']).default('Cash'),
      accountId: z.string().default('acc-1001'),
      referenceNo: z.string().max(80).optional().default(''),
      remarks: z.string().max(300).optional().default(''),
      isAdvance: z.boolean().optional().default(false),
      idempotencyKey: z.string().max(120).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) { res.status(400).json({ error: 'Invalid payment payload.' }); return; }
    const db = loadDb();
    // Duplicate submission protection via idempotency key
    if (parsed.data.idempotencyKey) {
      const existing = db.feePayments.find((p) => p.idempotencyKey === parsed.data.idempotencyKey);
      if (existing) {
        res.status(200).json({ payment: existing, duplicatePrevented: true, balance: getStudentBalance(db, existing.studentId) });
        return;
      }
    }
    const student = db.students.find((s) => s.id === parsed.data.studentId);
    if (!student) { res.status(404).json({ error: 'Student not found.' }); return; }

    let remaining = parsed.data.amount + parsed.data.discount;
    const allocatedIds: string[] = [];

    if (!parsed.data.isAdvance) {
      const targetInvoices = parsed.data.invoiceId
        ? db.feeInvoices.filter((i) => i.id === parsed.data.invoiceId)
        : db.feeInvoices
            .filter((i) => i.studentId === student.id && i.status !== 'Paid')
            .sort((a, b) => a.issueDateAd.localeCompare(b.issueDateAd));

      for (const inv of targetInvoices) {
        if (remaining <= 0.009) break;
        const due = Math.round((inv.totalAmount - inv.paidAmount) * 100) / 100;
        if (due <= 0) continue;
        const apply = Math.min(due, remaining);
        inv.paidAmount = Math.round((inv.paidAmount + apply) * 100) / 100;
        inv.status = inv.paidAmount + 0.01 >= inv.totalAmount ? 'Paid' : 'Partial';
        remaining = Math.round((remaining - apply) * 100) / 100;
        allocatedIds.push(inv.id);
      }
    }

    // Update student's exam installment progress if a fee plan exists
    const currentAyId = student.academicYearId || db.academicYears.find((a) => a.isCurrent)?.id || 'ay-current';
    const plan = (db.studentFeePlans || []).find((pl) => pl.studentId === student.id && pl.academicYearId === currentAyId);
    if (plan && !parsed.data.isAdvance) {
      let instRemain = parsed.data.amount + parsed.data.discount;
      const ordered = [...plan.installments].sort((a, b) => a.order - b.order);
      const targetFirst = parsed.data.examinationId
        ? ordered.find((i) => i.examConfigId === parsed.data.examinationId)
        : undefined;
      const sequence = targetFirst ? [targetFirst, ...ordered.filter((i) => i !== targetFirst)] : ordered;
      for (const inst of sequence) {
        if (instRemain <= 0.009) break;
        const due = Math.max(0, Math.round((inst.amount - inst.paidAmount) * 100) / 100);
        if (due <= 0) continue;
        const apply = Math.min(due, instRemain);
        inst.paidAmount = Math.round((inst.paidAmount + apply) * 100) / 100;
        inst.status = inst.paidAmount + 0.01 >= inst.amount ? 'Paid' : 'Partial';
        instRemain = Math.round((instRemain - apply) * 100) / 100;
      }
      plan.updatedAt = new Date().toISOString();
    }

    const receiptNumber = nextDocNumber(db, 'RCP');
    const dateAd = todayKathmanduAd();
    const dateBs = todayKathmanduBs();
    const payment = {
      id: crypto.randomUUID(),
      receiptNumber,
      studentId: student.id,
      academicYearId: currentAyId,
      examinationId: parsed.data.examinationId,
      examName: parsed.data.examName,
      invoiceIds: allocatedIds,
      amount: parsed.data.amount,
      discount: parsed.data.discount,
      paymentMethod: parsed.data.paymentMethod,
      accountId: parsed.data.accountId,
      paymentDateAd: dateAd,
      paymentDateBs: dateBs,
      isAdvance: parsed.data.isAdvance || allocatedIds.length === 0,
      idempotencyKey: parsed.data.idempotencyKey,
      referenceNo: parsed.data.referenceNo,
      remarks: parsed.data.remarks,
      receivedBy: req.authUser!.fullName,
      createdAt: new Date().toISOString(),
    };

    const creditAccount = payment.isAdvance ? 'acc-2001' : 'acc-1100';
    const je = postJournalEntry(db, {
      voucherType: 'Receipt',
      description: `Fee Receipt ${receiptNumber} — ${student.fullName} (${payment.paymentMethod})`,
      referenceModule: 'fees',
      referenceId: payment.id,
      createdBy: req.authUser!.fullName,
      lines: [
        { accountId: payment.accountId, debit: payment.amount, credit: 0, memo: receiptNumber },
        ...(payment.discount > 0 ? [{ accountId: 'acc-5050', debit: payment.discount, credit: 0, memo: 'Payment discount' }] : []),
        { accountId: creditAccount, debit: 0, credit: payment.amount + payment.discount, memo: payment.isAdvance ? 'Advance fee liability' : 'Receivable settled' },
      ],
    });
    (payment as { journalEntryId?: string }).journalEntryId = je.id;
    db.feePayments.unshift(payment);

    // Record separate ledger rows for Payment and Discount
    appendStudentLedgerEntry(db, {
      dateAd,
      dateBs,
      invoiceNumber: receiptNumber,
      studentId: student.id,
      academicYearId: currentAyId,
      examinationId: parsed.data.examinationId,
      examName: parsed.data.examName,
      particulars: payment.isAdvance
        ? `Advance Fee Payment (${payment.paymentMethod})`
        : `Fee Payment Received${parsed.data.examName ? ` — ${parsed.data.examName}` : ''}`,
      entryType: payment.isAdvance ? 'ADVANCE' : 'PAYMENT',
      debit: 0,
      credit: payment.amount,
      paymentMethod: payment.paymentMethod,
      referenceNo: payment.referenceNo || receiptNumber,
      sourceId: payment.id,
      createdBy: req.authUser!.fullName,
    });
    if (payment.discount > 0) {
      appendStudentLedgerEntry(db, {
        dateAd,
        dateBs,
        invoiceNumber: receiptNumber,
        studentId: student.id,
        academicYearId: currentAyId,
        examinationId: parsed.data.examinationId,
        examName: parsed.data.examName,
        particulars: 'Fee Payment Discount',
        entryType: 'DISCOUNT',
        debit: 0,
        credit: payment.discount,
        paymentMethod: 'Discount',
        referenceNo: receiptNumber,
        sourceId: payment.id,
        createdBy: req.authUser!.fullName,
      });
    }

    const newBalance = getStudentBalance(db, student.id);
    recordAudit(db, req.authUser!, 'fees', 'RECEIVE_PAYMENT', payment.id, `Received NPR ${payment.amount} from ${student.fullName} (${receiptNumber}).`, {
      updatedValue: `Balance NPR ${newBalance}`,
    });
    saveDb(db);
    res.status(201).json({ payment, balance: newBalance });
  });

  // Authorized Fee Payment Reversal (never deletes historical record)
  app.post('/api/fee-payments/:id/reverse', requireAuth, requireModule('fees', 'approve'), (req: AuthedRequest, res) => {
    const db = loadDb();
    const orig = db.feePayments.find((p) => p.id === req.params.id);
    if (!orig) { res.status(404).json({ error: 'Payment not found.' }); return; }
    if (orig.isReversed) { res.status(400).json({ error: 'Payment is already reversed.' }); return; }
    const reason = String(req.body.reason || 'Authorized reversal').slice(0, 200);
    // Reverse journal entry
    const origJe = orig.journalEntryId ? db.journalEntries.find((j) => j.id === orig.journalEntryId) : null;
    if (origJe && origJe.status === 'Posted') {
      postJournalEntry(db, {
        voucherType: 'Refund',
        description: `REVERSAL of ${orig.receiptNumber}: ${reason}`,
        referenceModule: 'fees',
        referenceId: orig.id,
        reversalOfId: origJe.id,
        createdBy: req.authUser!.fullName,
        lines: origJe.lines.map((l) => ({ accountId: l.accountId, debit: l.credit, credit: l.debit, memo: `Rev: ${l.memo}` })),
      });
      origJe.status = 'Reversed';
    }
    // Restore invoice paidAmount
    let restoreAmt = orig.amount + orig.discount;
    for (const invId of orig.invoiceIds) {
      if (restoreAmt <= 0.009) break;
      const inv = db.feeInvoices.find((i) => i.id === invId);
      if (!inv) continue;
      const take = Math.min(inv.paidAmount, restoreAmt);
      inv.paidAmount = Math.round((inv.paidAmount - take) * 100) / 100;
      inv.status = inv.paidAmount <= 0.01 ? 'Unpaid' : inv.paidAmount + 0.01 >= inv.totalAmount ? 'Paid' : 'Partial';
      restoreAmt = Math.round((restoreAmt - take) * 100) / 100;
    }
    orig.isReversed = true;
    const revPay = {
      id: crypto.randomUUID(),
      receiptNumber: `REV-${orig.receiptNumber}`,
      studentId: orig.studentId,
      academicYearId: orig.academicYearId,
      invoiceIds: orig.invoiceIds,
      amount: orig.amount,
      discount: 0,
      paymentMethod: orig.paymentMethod,
      accountId: orig.accountId,
      paymentDateAd: todayKathmanduAd(),
      paymentDateBs: todayKathmanduBs(),
      isAdvance: false,
      isRefund: true,
      reversalOfId: orig.id,
      referenceNo: orig.receiptNumber,
      remarks: reason,
      receivedBy: req.authUser!.fullName,
      createdAt: new Date().toISOString(),
    };
    db.feePayments.unshift(revPay);
    appendStudentLedgerEntry(db, {
      dateAd: todayKathmanduAd(),
      dateBs: todayKathmanduBs(),
      invoiceNumber: revPay.receiptNumber,
      studentId: orig.studentId,
      academicYearId: orig.academicYearId || 'ay-current',
      particulars: `Reversal of ${orig.receiptNumber} — ${reason}`,
      entryType: 'REVERSAL',
      debit: orig.amount + orig.discount,
      credit: 0,
      sourceId: revPay.id,
      reversalOfId: orig.id,
      createdBy: req.authUser!.fullName,
    });
    recordAudit(db, req.authUser!, 'fees', 'REVERSE_PAYMENT', revPay.id, `Reversed receipt ${orig.receiptNumber}: ${reason}.`, {
      approvedBy: req.authUser!.fullName,
    });
    saveDb(db);
    res.json({ ok: true, reversal: revPay, balance: getStudentBalance(db, orig.studentId) });
  });

  // ========================================================================
  // ACADEMIC YEARS & DYNAMIC EXAMINATION CONFIGURATION
  // ========================================================================
  app.post('/api/academic-years', requireAuth, requireModule('settings', 'manageSettings'), (req: AuthedRequest, res) => {
    const schema = z.object({
      name: z.string().min(2).max(40),
      startDateAd: z.string().optional().default(''),
      endDateAd: z.string().optional().default(''),
      startDateBs: z.string().optional().default(''),
      endDateBs: z.string().optional().default(''),
      setCurrent: z.boolean().optional().default(true),
      examConfigs: z.array(z.object({
        id: z.string().optional(),
        name: z.string().min(1).max(120),
        order: z.number().int().min(1).max(20),
        startDateAd: z.string().optional().default(''),
        endDateAd: z.string().optional().default(''),
        startDateBs: z.string().optional().default(''),
        endDateBs: z.string().optional().default(''),
        resultPublishDateAd: z.string().optional().default(''),
        resultPublishDateBs: z.string().optional().default(''),
        status: z.enum(['Scheduled', 'Ongoing', 'Completed', 'Published']).optional().default('Scheduled'),
      })).optional().default([]),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) { res.status(400).json({ error: 'Invalid academic year details.' }); return; }
    const db = loadDb();
    if (db.academicYears.some((a) => a.name.toLowerCase() === parsed.data.name.trim().toLowerCase())) {
      res.status(409).json({ error: 'An academic year with this name already exists.' });
      return;
    }
    const ayStartPair = resolveDatePair(parsed.data.startDateAd, parsed.data.startDateBs);
    const ayEndPair = resolveDatePair(parsed.data.endDateAd, parsed.data.endDateBs);
    if (!ayStartPair.ad || !ayEndPair.ad) {
      res.status(400).json({ error: 'Academic year start and end dates are required.' });
      return;
    }
    if (parsed.data.setCurrent) {
      for (const ay of db.academicYears) ay.isCurrent = false;
    }
    const newAy = {
      id: `ay-${crypto.randomUUID().slice(0, 8)}`,
      name: parsed.data.name.trim(),
      startDateAd: ayStartPair.ad,
      endDateAd: ayEndPair.ad,
      startDateBs: ayStartPair.bs,
      endDateBs: ayEndPair.bs,
      isCurrent: parsed.data.setCurrent,
      isArchived: false,
      examConfigs: parsed.data.examConfigs.map((cfg, idx) => {
        const sPair = resolveDatePair(cfg.startDateAd, cfg.startDateBs);
        const ePair = resolveDatePair(cfg.endDateAd, cfg.endDateBs);
        const rPair = resolveDatePair(cfg.resultPublishDateAd, cfg.resultPublishDateBs);
        return {
          id: cfg.id || `excfg-${crypto.randomUUID().slice(0, 8)}`,
          name: cfg.name.trim(),
          order: cfg.order || idx + 1,
          startDateAd: sPair.ad,
          endDateAd: ePair.ad,
          startDateBs: sPair.bs,
          endDateBs: ePair.bs,
          resultPublishDateAd: rPair.ad,
          resultPublishDateBs: rPair.bs,
          status: cfg.status || 'Scheduled',
        };
      }),
    };
    db.academicYears.push(newAy);
    recordAudit(db, req.authUser!, 'settings', 'CREATE_ACADEMIC_YEAR', newAy.id, `Created academic year ${newAy.name} with ${newAy.examConfigs.length} examination(s).`);
    saveDb(db);
    res.status(201).json(newAy);
  });

  app.put('/api/academic-years/:id', requireAuth, requireModule('settings', 'manageSettings'), (req: AuthedRequest, res) => {
    const db = loadDb();
    const ay = db.academicYears.find((a) => a.id === req.params.id);
    if (!ay) { res.status(404).json({ error: 'Academic year not found.' }); return; }
    if (typeof req.body.name === 'string' && req.body.name.trim()) ay.name = req.body.name.trim();
    if ((typeof req.body.startDateAd === 'string' && req.body.startDateAd) || (typeof req.body.startDateBs === 'string' && req.body.startDateBs)) {
      const sPair = resolveDatePair(String(req.body.startDateAd || ''), String(req.body.startDateBs || ''));
      if (sPair.ad) ay.startDateAd = sPair.ad;
      if (sPair.bs) ay.startDateBs = sPair.bs;
    }
    if ((typeof req.body.endDateAd === 'string' && req.body.endDateAd) || (typeof req.body.endDateBs === 'string' && req.body.endDateBs)) {
      const ePair = resolveDatePair(String(req.body.endDateAd || ''), String(req.body.endDateBs || ''));
      if (ePair.ad) ay.endDateAd = ePair.ad;
      if (ePair.bs) ay.endDateBs = ePair.bs;
    }
    if (req.body.setCurrent === true) {
      for (const item of db.academicYears) item.isCurrent = item.id === ay.id;
    }
    recordAudit(db, req.authUser!, 'settings', 'UPDATE_ACADEMIC_YEAR', ay.id, `Updated academic year ${ay.name}.`);
    saveDb(db);
    res.json(ay);
  });

  app.put('/api/academic-years/:id/exams', requireAuth, requireModule('settings', 'manageSettings'), (req: AuthedRequest, res) => {
    const schema = z.object({
      examConfigs: z.array(z.object({
        id: z.string().optional(),
        name: z.string().min(1).max(120),
        order: z.number().int().min(1).max(20),
        startDateAd: z.string().optional().default(''),
        endDateAd: z.string().optional().default(''),
        startDateBs: z.string().optional().default(''),
        endDateBs: z.string().optional().default(''),
        resultPublishDateAd: z.string().optional().default(''),
        resultPublishDateBs: z.string().optional().default(''),
        status: z.enum(['Scheduled', 'Ongoing', 'Completed', 'Published']).optional().default('Scheduled'),
      })).min(1, 'Configure at least one examination.'),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid exam configuration.' });
      return;
    }
    const db = loadDb();
    const ay = db.academicYears.find((a) => a.id === req.params.id);
    if (!ay) { res.status(404).json({ error: 'Academic year not found.' }); return; }
    const nextIds = new Set(parsed.data.examConfigs.map((c) => c.id).filter(Boolean));
    // Protect used exams from deletion
    for (const existing of ay.examConfigs || []) {
      if (!nextIds.has(existing.id)) {
        const usedInPayments = (db.studentFeePlans || []).some((p) =>
          p.academicYearId === ay.id && p.installments.some((i) => i.examConfigId === existing.id && i.paidAmount > 0),
        );
        if (usedInPayments) {
          res.status(400).json({ error: `Cannot remove "${existing.name}" because fee payments are recorded against it.` });
          return;
        }
      }
    }
    const prevCount = ay.examConfigs?.length || 0;
    ay.examConfigs = parsed.data.examConfigs
      .map((cfg, idx) => {
        const sPair = resolveDatePair(cfg.startDateAd, cfg.startDateBs);
        const ePair = resolveDatePair(cfg.endDateAd, cfg.endDateBs);
        const rPair = resolveDatePair(cfg.resultPublishDateAd, cfg.resultPublishDateBs);
        return {
          id: cfg.id || `excfg-${crypto.randomUUID().slice(0, 8)}`,
          name: cfg.name.trim(),
          order: cfg.order || idx + 1,
          startDateAd: sPair.ad,
          endDateAd: ePair.ad,
          startDateBs: sPair.bs,
          endDateBs: ePair.bs,
          resultPublishDateAd: rPair.ad,
          resultPublishDateBs: rPair.bs,
          status: cfg.status || 'Scheduled',
        };
      })
      .sort((a, b) => a.order - b.order);
    recordAudit(db, req.authUser!, 'settings', 'UPDATE_EXAM_CONFIGS', ay.id, `Updated exam configuration for ${ay.name} (${ay.examConfigs.length} exams).`, {
      previousValue: `${prevCount} examinations`,
      updatedValue: `${ay.examConfigs.length} examinations`,
    });
    saveDb(db);
    res.json(ay);
  });

  // ========================================================================
  // STUDENT ANNUAL FEE PLAN & INDIVIDUAL LEDGER ADJUSTMENTS
  // ========================================================================
  app.put('/api/students/:id/fee-plan', requireAuth, requireModule('fees', 'edit'), (req: AuthedRequest, res) => {
    const schema = z.object({
      academicYearId: z.string().optional(),
      annualTotalFee: z.number().min(0).max(5_000_000),
      previousYearDue: z.number().min(0).max(5_000_000).optional().default(0),
      discount: z.number().min(0).max(5_000_000).optional().default(0),
      adjustmentAmount: z.number().optional().default(0),
      adjustmentNote: z.string().max(240).optional().default(''),
      installments: z.array(z.object({
        id: z.string(),
        examConfigId: z.string(),
        examName: z.string().min(1),
        order: z.number().int().min(1),
        amount: z.number().min(0),
        paidAmount: z.number().min(0).optional().default(0),
        dueDateAd: z.string().optional(),
        dueDateBs: z.string().optional(),
        status: z.enum(['Paid', 'Unpaid', 'Partial', 'Overdue', 'Pending']).optional().default('Unpaid'),
      })).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) { res.status(400).json({ error: 'Invalid annual fee plan.' }); return; }
    const db = loadDb();
    const student = db.students.find((s) => s.id === req.params.id);
    if (!student) { res.status(404).json({ error: 'Student not found.' }); return; }
    if (!db.studentFeePlans) db.studentFeePlans = [];
    const ayId = parsed.data.academicYearId || student.academicYearId || db.academicYears.find((a) => a.isCurrent)?.id || 'ay-current';
    const ay = db.academicYears.find((a) => a.id === ayId);
    const netAnnual = Math.max(0, Math.round((parsed.data.annualTotalFee - parsed.data.discount + parsed.data.adjustmentAmount) * 100) / 100);
    const netWithPrevDue = Math.max(0, Math.round((netAnnual + parsed.data.previousYearDue) * 100) / 100);
    const nextInstallments = parsed.data.installments && parsed.data.installments.length > 0
      ? parsed.data.installments.map((inst) => ({
          ...inst,
          status: (inst.paidAmount >= inst.amount && inst.amount > 0 ? 'Paid' : inst.paidAmount > 0 ? 'Partial' : inst.status) as 'Paid' | 'Unpaid' | 'Partial' | 'Overdue' | 'Pending',
        }))
      : generateExamInstallments(parsed.data.annualTotalFee, parsed.data.discount, parsed.data.adjustmentAmount, ay?.examConfigs || [], parsed.data.previousYearDue);

    const instTotal = Math.round(nextInstallments.reduce((s, i) => s + i.amount, 0) * 100) / 100;
    const matchesWithPrev = Math.abs(instTotal - netWithPrevDue) <= 0.05;
    const matchesAnnualOnly = Math.abs(instTotal - netAnnual) <= 0.05;
    if (nextInstallments.length > 0 && !matchesWithPrev && !matchesAnnualOnly && !parsed.data.adjustmentNote.trim()) {
      res.status(400).json({ error: `Installments total (NPR ${instTotal}) must equal Annual + Previous Due (NPR ${netWithPrevDue}) unless an adjustment note is provided.` });
      return;
    }

    const existing = db.studentFeePlans.find((p) => p.studentId === student.id && p.academicYearId === ayId);
    const prevValue = existing ? `Annual NPR ${existing.annualTotalFee}` : 'None';
    if (existing) {
      // Preserve paidAmount on matching installments
      const merged = nextInstallments.map((ni) => {
        const old = existing.installments.find((oi) => oi.examConfigId === ni.examConfigId);
        const paidAmount = Math.max(ni.paidAmount || 0, old?.paidAmount || 0);
        return {
          ...ni,
          paidAmount,
          status: (paidAmount >= ni.amount && ni.amount > 0 ? 'Paid' : paidAmount > 0 ? 'Partial' : ni.status) as 'Paid' | 'Unpaid' | 'Partial' | 'Overdue' | 'Pending',
        };
      });
      existing.annualTotalFee = parsed.data.annualTotalFee;
      existing.previousYearDue = parsed.data.previousYearDue;
      existing.discount = parsed.data.discount;
      existing.adjustmentAmount = parsed.data.adjustmentAmount;
      existing.adjustmentNote = parsed.data.adjustmentNote;
      existing.installments = merged;
      existing.updatedAt = new Date().toISOString();
    } else {
      const created: StudentFeePlan = {
        id: crypto.randomUUID(),
        studentId: student.id,
        academicYearId: ayId,
        annualTotalFee: parsed.data.annualTotalFee,
        previousYearDue: parsed.data.previousYearDue,
        discount: parsed.data.discount,
        adjustmentAmount: parsed.data.adjustmentAmount,
        adjustmentNote: parsed.data.adjustmentNote,
        installments: nextInstallments,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };
      db.studentFeePlans.push(created);
    }

    // If student has no annual fee invoice yet for this year, record ledger charge + invoice
    const hasYearPlanInv = db.feeInvoices.some((i) => i.studentId === student.id && i.idempotencyKey === `${student.id}:annual:${ayId}`);
    if (!hasYearPlanInv && parsed.data.annualTotalFee > 0) {
      const invNo = nextDocNumber(db, 'INV');
      const dateAd = todayKathmanduAd();
      const dateBs = todayKathmanduBs();
      const annualInv: FeeInvoice = {
        id: crypto.randomUUID(),
        invoiceNumber: invNo,
        studentId: student.id,
        academicYearId: ayId,
        classId: student.classId,
        billingPeriod: `Annual Fee (${ay?.name || currentBsYear()})`,
        idempotencyKey: `${student.id}:annual:${ayId}`,
        issueDateAd: dateAd,
        issueDateBs: dateBs,
        dueDateAd: dateAd,
        dueDateBs: dateBs,
        items: [{ categoryId: 'annual-plan', name: `Annual Fee Plan (${ay?.name || ''})`, amount: parsed.data.annualTotalFee }],
        subtotal: parsed.data.annualTotalFee,
        discount: parsed.data.discount,
        fine: 0,
        totalAmount: netAnnual,
        paidAmount: 0,
        status: 'Unpaid',
        createdAt: new Date().toISOString(),
      };
      const je = postJournalEntry(db, {
        voucherType: 'Journal',
        description: `Annual Fee Plan ${invNo} — ${student.fullName}`,
        referenceModule: 'fees',
        referenceId: annualInv.id,
        createdBy: req.authUser!.fullName,
        lines: [
          { accountId: 'acc-1100', debit: netAnnual, credit: 0, memo: invNo },
          ...(parsed.data.discount > 0 ? [{ accountId: 'acc-5050', debit: parsed.data.discount, credit: 0, memo: 'Fee discount' }] : []),
          { accountId: 'acc-4001', debit: 0, credit: parsed.data.annualTotalFee, memo: annualInv.billingPeriod },
        ],
      });
      annualInv.journalEntryId = je.id;
      db.feeInvoices.unshift(annualInv);
      appendStudentLedgerEntry(db, {
        dateAd,
        dateBs,
        invoiceNumber: invNo,
        studentId: student.id,
        academicYearId: ayId,
        particulars: `Annual Fee Charged (${ay?.name || ''})`,
        entryType: 'FEE_CHARGE',
        debit: parsed.data.annualTotalFee,
        credit: 0,
        sourceId: annualInv.id,
        createdBy: req.authUser!.fullName,
      });
      if (parsed.data.discount > 0) {
        appendStudentLedgerEntry(db, {
          dateAd,
          dateBs,
          invoiceNumber: invNo,
          studentId: student.id,
          academicYearId: ayId,
          particulars: 'Annual Fee Discount',
          entryType: 'DISCOUNT',
          debit: 0,
          credit: parsed.data.discount,
          sourceId: annualInv.id,
          createdBy: req.authUser!.fullName,
        });
      }
    }

    const updatedPlan = db.studentFeePlans.find((p) => p.studentId === student.id && p.academicYearId === ayId);
    recordAudit(db, req.authUser!, 'fees', 'UPDATE_FEE_PLAN', student.id, `Updated annual fee plan for ${student.fullName} (NPR ${parsed.data.annualTotalFee}).`, {
      previousValue: prevValue,
      updatedValue: `Annual NPR ${parsed.data.annualTotalFee} (${nextInstallments.length} installments)`,
    });
    saveDb(db);
    res.json({ plan: updatedPlan, balance: getStudentBalance(db, student.id) });
  });

  app.post('/api/students/:id/ledger-adjustment', requireAuth, requireModule('fees', 'approve'), (req: AuthedRequest, res) => {
    const schema = z.object({
      entryType: z.enum(['DISCOUNT', 'ADJUSTMENT', 'PREVIOUS_DUE']),
      amount: z.number().positive(),
      direction: z.enum(['debit', 'credit']).default('credit'),
      particulars: z.string().min(2).max(200),
      examName: z.string().optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) { res.status(400).json({ error: 'Invalid ledger adjustment.' }); return; }
    const db = loadDb();
    const student = db.students.find((s) => s.id === req.params.id);
    if (!student) { res.status(404).json({ error: 'Student not found.' }); return; }
    const amt = Math.round(parsed.data.amount * 100) / 100;
    const isDebit = parsed.data.entryType === 'PREVIOUS_DUE' || parsed.data.direction === 'debit';
    const refNo = nextDocNumber(db, 'ADJ');
    postJournalEntry(db, {
      voucherType: 'Journal',
      description: `${parsed.data.entryType} ${refNo} — ${student.fullName}: ${parsed.data.particulars}`,
      referenceModule: 'fees',
      referenceId: student.id,
      createdBy: req.authUser!.fullName,
      lines: isDebit
        ? [
            { accountId: 'acc-1100', debit: amt, credit: 0, memo: refNo },
            { accountId: 'acc-4001', debit: 0, credit: amt, memo: parsed.data.particulars },
          ]
        : [
            { accountId: 'acc-5050', debit: amt, credit: 0, memo: parsed.data.particulars },
            { accountId: 'acc-1100', debit: 0, credit: amt, memo: refNo },
          ],
    });
    const entry = appendStudentLedgerEntry(db, {
      dateAd: todayKathmanduAd(),
      dateBs: todayKathmanduBs(),
      invoiceNumber: refNo,
      studentId: student.id,
      academicYearId: student.academicYearId,
      examName: parsed.data.examName,
      particulars: parsed.data.particulars,
      entryType: parsed.data.entryType,
      debit: isDebit ? amt : 0,
      credit: isDebit ? 0 : amt,
      referenceNo: refNo,
      createdBy: req.authUser!.fullName,
    });
    recordAudit(db, req.authUser!, 'fees', 'LEDGER_ADJUSTMENT', entry.id, `${parsed.data.entryType} NPR ${amt} for ${student.fullName}.`, {
      approvedBy: req.authUser!.fullName,
    });
    saveDb(db);
    res.status(201).json({ entry });
  });

  // ========================================================================
  // FAMILY & SIBLING ACCOUNTS (INDIVIDUAL STUDENT LEDGERS NEVER MERGED)
  // ========================================================================
  app.post('/api/families', requireAuth, requireModule('families', 'create'), (req: AuthedRequest, res) => {
    const schema = z.object({
      parentName: z.string().min(2).max(120),
      contactNumber: z.string().min(5).max(40),
      email: z.string().max(120).optional().default(''),
      address: z.string().max(240).optional().default(''),
      studentIds: z.array(z.string()).min(1, 'Link at least one student to this family.'),
      notes: z.string().max(300).optional().default(''),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) { res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid family details.' }); return; }
    const db = loadDb();
    if (!db.families) db.families = [];
    const validIds = Array.from(new Set(parsed.data.studentIds.filter((id) => db.students.some((s) => s.id === id))));
    const now = new Date().toISOString();
    const family: FamilyAccount = {
      id: crypto.randomUUID(),
      familyCode: nextDocNumber(db, 'FAM'),
      parentName: parsed.data.parentName.trim(),
      contactNumber: parsed.data.contactNumber.trim(),
      email: parsed.data.email.trim(),
      address: parsed.data.address.trim(),
      studentIds: validIds,
      notes: parsed.data.notes.trim(),
      createdAt: now,
      updatedAt: now,
    };
    db.families.unshift(family);
    // Keep sibling links bidirectional (capped at 5 others)
    for (const sid of validIds) {
      const st = db.students.find((x) => x.id === sid);
      if (st) {
        st.siblingIds = Array.from(new Set([...(st.siblingIds || []), ...validIds.filter((x) => x !== sid)])).slice(0, 5);
      }
    }
    recordAudit(db, req.authUser!, 'families', 'CREATE_FAMILY', family.id, `Created family ${family.familyCode} (${family.parentName}) with ${validIds.length} child(ren).`);
    saveDb(db);
    res.status(201).json(family);
  });

  app.put('/api/families/:id', requireAuth, requireModule('families', 'edit'), (req: AuthedRequest, res) => {
    const db = loadDb();
    if (!db.families) db.families = [];
    const family = db.families.find((f) => f.id === req.params.id);
    if (!family) { res.status(404).json({ error: 'Family account not found.' }); return; }
    if (typeof req.body.parentName === 'string' && req.body.parentName.trim()) family.parentName = req.body.parentName.trim();
    if (typeof req.body.contactNumber === 'string') family.contactNumber = req.body.contactNumber.trim();
    if (typeof req.body.email === 'string') family.email = req.body.email.trim();
    if (typeof req.body.address === 'string') family.address = req.body.address.trim();
    if (typeof req.body.notes === 'string') family.notes = req.body.notes.trim();
    if (Array.isArray(req.body.studentIds)) {
      const validIds = Array.from(new Set((req.body.studentIds as string[]).filter((id) => db.students.some((s) => s.id === id))));
      family.studentIds = validIds;
      for (const sid of validIds) {
        const st = db.students.find((x) => x.id === sid);
        if (st) {
          st.siblingIds = Array.from(new Set([...(st.siblingIds || []), ...validIds.filter((x) => x !== sid)])).slice(0, 5);
        }
      }
    }
    family.updatedAt = new Date().toISOString();
    recordAudit(db, req.authUser!, 'families', 'UPDATE_FAMILY', family.id, `Updated family ${family.familyCode} (${family.parentName}).`);
    saveDb(db);
    res.json(family);
  });

  app.post('/api/families/:id/collect', requireAuth, requireModule('fees', 'create'), (req: AuthedRequest, res) => {
    const schema = z.object({
      paymentMethod: z.enum(['Cash', 'Bank Transfer', 'Online', 'Cheque']).default('Cash'),
      accountId: z.string().default('acc-1001'),
      referenceNo: z.string().max(80).optional().default(''),
      remarks: z.string().max(300).optional().default(''),
      allocations: z.array(z.object({
        studentId: z.string().min(1),
        amount: z.number().min(0),
        discount: z.number().min(0).optional().default(0),
        examName: z.string().optional(),
      })).min(1),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) { res.status(400).json({ error: 'Invalid family payment allocation.' }); return; }
    const db = loadDb();
    const family = (db.families || []).find((f) => f.id === req.params.id);
    if (!family) { res.status(404).json({ error: 'Family not found.' }); return; }
    const activeAllocations = parsed.data.allocations.filter((a) => a.amount > 0);
    if (activeAllocations.length === 0) {
      res.status(400).json({ error: 'Enter a payment amount for at least one child.' });
      return;
    }
    const createdReceipts: unknown[] = [];
    const dateAd = todayKathmanduAd();
    const dateBs = todayKathmanduBs();
    for (const alloc of activeAllocations) {
      const student = db.students.find((s) => s.id === alloc.studentId);
      if (!student) continue;
      let remaining = alloc.amount + (alloc.discount || 0);
      const allocatedIds: string[] = [];
      const openInvs = db.feeInvoices
        .filter((i) => i.studentId === student.id && i.status !== 'Paid')
        .sort((a, b) => a.issueDateAd.localeCompare(b.issueDateAd));
      for (const inv of openInvs) {
        if (remaining <= 0.009) break;
        const due = Math.round((inv.totalAmount - inv.paidAmount) * 100) / 100;
        if (due <= 0) continue;
        const apply = Math.min(due, remaining);
        inv.paidAmount = Math.round((inv.paidAmount + apply) * 100) / 100;
        inv.status = inv.paidAmount + 0.01 >= inv.totalAmount ? 'Paid' : 'Partial';
        remaining = Math.round((remaining - apply) * 100) / 100;
        allocatedIds.push(inv.id);
      }
      const receiptNumber = nextDocNumber(db, 'RCP');
      const payment = {
        id: crypto.randomUUID(),
        receiptNumber,
        studentId: student.id,
        academicYearId: student.academicYearId,
        examName: alloc.examName,
        familyId: family.id,
        invoiceIds: allocatedIds,
        amount: alloc.amount,
        discount: alloc.discount || 0,
        paymentMethod: parsed.data.paymentMethod,
        accountId: parsed.data.accountId,
        paymentDateAd: dateAd,
        paymentDateBs: dateBs,
        isAdvance: allocatedIds.length === 0,
        referenceNo: parsed.data.referenceNo || family.familyCode,
        remarks: parsed.data.remarks || `Family payment (${family.parentName})`,
        receivedBy: req.authUser!.fullName,
        createdAt: new Date().toISOString(),
      };
      const creditAccount = payment.isAdvance ? 'acc-2001' : 'acc-1100';
      const je = postJournalEntry(db, {
        voucherType: 'Receipt',
        description: `Family Receipt ${receiptNumber} (${family.familyCode}) — ${student.fullName}`,
        referenceModule: 'fees',
        referenceId: payment.id,
        createdBy: req.authUser!.fullName,
        lines: [
          { accountId: payment.accountId, debit: payment.amount, credit: 0, memo: receiptNumber },
          ...(payment.discount > 0 ? [{ accountId: 'acc-5050', debit: payment.discount, credit: 0, memo: 'Family discount' }] : []),
          { accountId: creditAccount, debit: 0, credit: payment.amount + payment.discount, memo: student.studentCode },
        ],
      });
      (payment as { journalEntryId?: string }).journalEntryId = je.id;
      db.feePayments.unshift(payment);
      appendStudentLedgerEntry(db, {
        dateAd,
        dateBs,
        invoiceNumber: receiptNumber,
        studentId: student.id,
        academicYearId: student.academicYearId,
        examName: alloc.examName,
        particulars: `Family Payment (${family.familyCode} · ${payment.paymentMethod})`,
        entryType: payment.isAdvance ? 'ADVANCE' : 'PAYMENT',
        debit: 0,
        credit: payment.amount,
        paymentMethod: payment.paymentMethod,
        referenceNo: payment.referenceNo,
        sourceId: payment.id,
        createdBy: req.authUser!.fullName,
      });
      createdReceipts.push(payment);
    }
    const totalCollected = activeAllocations.reduce((s, a) => s + a.amount, 0);
    recordAudit(db, req.authUser!, 'fees', 'FAMILY_PAYMENT', family.id, `Collected NPR ${totalCollected} from ${family.parentName} (${family.familyCode}) across ${createdReceipts.length} child(ren).`);
    saveDb(db);
    res.status(201).json({ receipts: createdReceipts, totalCollected });
  });

  // ========================================================================
  // OTHER SCHOOL INCOME & CONTRA TRANSFERS (CASH <-> BANK)
  // ========================================================================
  app.post('/api/other-incomes', requireAuth, requireModule('accounting', 'create'), (req: AuthedRequest, res) => {
    const schema = z.object({
      title: z.string().min(2).max(160),
      category: z.string().min(2).max(80).default('Other Income'),
      amount: z.number().positive(),
      incomeDateAd: z.string().optional(),
      receivedFrom: z.string().max(120).optional().default(''),
      paymentMethod: z.enum(['Cash', 'Bank Transfer', 'Online', 'Cheque']).default('Cash'),
      accountId: z.string().default('acc-1001'),
      creditAccountId: z.string().default('acc-4020'),
      referenceNo: z.string().max(80).optional().default(''),
      description: z.string().max(300).optional().default(''),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) { res.status(400).json({ error: 'Invalid income entry.' }); return; }
    const db = loadDb();
    if (!db.otherIncomes) db.otherIncomes = [];
    const dateAd = parsed.data.incomeDateAd || todayKathmanduAd();
    const incomeNumber = nextDocNumber(db, 'INC');
    const je = postJournalEntry(db, {
      voucherType: 'Receipt',
      description: `Other Income ${incomeNumber} — ${parsed.data.title}`,
      referenceModule: 'accounting',
      referenceId: incomeNumber,
      entryDateAd: dateAd,
      createdBy: req.authUser!.fullName,
      lines: [
        { accountId: parsed.data.accountId, debit: parsed.data.amount, credit: 0, memo: incomeNumber },
        { accountId: parsed.data.creditAccountId, debit: 0, credit: parsed.data.amount, memo: parsed.data.category },
      ],
    });
    const rec: OtherIncomeRecord = {
      id: crypto.randomUUID(),
      incomeNumber,
      title: parsed.data.title.trim(),
      category: parsed.data.category.trim(),
      amount: Math.round(parsed.data.amount * 100) / 100,
      incomeDateAd: dateAd,
      incomeDateBs: adToBs(dateAd) || todayKathmanduBs(),
      receivedFrom: parsed.data.receivedFrom,
      paymentMethod: parsed.data.paymentMethod,
      accountId: parsed.data.accountId,
      referenceNo: parsed.data.referenceNo,
      description: parsed.data.description,
      journalEntryId: je.id,
      createdBy: req.authUser!.fullName,
      createdAt: new Date().toISOString(),
    };
    db.otherIncomes.unshift(rec);
    recordAudit(db, req.authUser!, 'accounting', 'CREATE_INCOME', rec.id, `Recorded other income ${incomeNumber}: ${rec.title} (NPR ${rec.amount}).`);
    saveDb(db);
    res.status(201).json(rec);
  });

  app.post('/api/contra-transfer', requireAuth, requireModule('accounting', 'create'), (req: AuthedRequest, res) => {
    const schema = z.object({
      fromAccountId: z.string().min(1),
      toAccountId: z.string().min(1),
      amount: z.number().positive(),
      dateAd: z.string().optional(),
      description: z.string().min(2).max(200),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success || parsed.data.fromAccountId === parsed.data.toAccountId) {
      res.status(400).json({ error: 'Select two different cash/bank accounts and a positive amount.' });
      return;
    }
    const db = loadDb();
    const je = postJournalEntry(db, {
      voucherType: 'Contra',
      description: parsed.data.description,
      referenceModule: 'accounting',
      referenceId: 'CONTRA',
      entryDateAd: parsed.data.dateAd || todayKathmanduAd(),
      createdBy: req.authUser!.fullName,
      lines: [
        { accountId: parsed.data.toAccountId, debit: parsed.data.amount, credit: 0, memo: 'Transfer In' },
        { accountId: parsed.data.fromAccountId, debit: 0, credit: parsed.data.amount, memo: 'Transfer Out' },
      ],
    });
    recordAudit(db, req.authUser!, 'accounting', 'CONTRA_TRANSFER', je.id, `Contra transfer NPR ${parsed.data.amount}: ${parsed.data.description}.`);
    saveDb(db);
    res.status(201).json(je);
  });

  // ========================================================================
  // EXPENSES & APPROVAL WORKFLOW -> AUTO DOUBLE-ENTRY POSTING
  // ========================================================================
  app.post('/api/expenses', requireAuth, requireModule('expenses', 'create'), (req: AuthedRequest, res) => {
    const schema = z.object({
      title: z.string().min(2).max(160),
      category: z.string().min(2).max(80),
      amount: z.number().positive(),
      expenseDateAd: z.string().optional(),
      vendor: z.string().max(120).optional().default(''),
      paymentMethod: z.enum(['Cash', 'Bank Transfer', 'Cheque', 'Online']).default('Cash'),
      paymentAccountId: z.string().default('acc-1001'),
      billNumber: z.string().max(60).optional().default(''),
      receiptUrl: z.string().max(400).optional().default(''),
      description: z.string().max(600).optional().default(''),
      submitStatus: z.enum(['Draft', 'Pending', 'Approved']).default('Pending'),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) { res.status(400).json({ error: 'Invalid expense details.' }); return; }
    const db = loadDb();
    const dateAd = parsed.data.expenseDateAd || todayKathmanduAd();
    const canAutoApprove = req.authRole?.permissions.approve && parsed.data.submitStatus === 'Approved';
    const finalStatus = canAutoApprove ? 'Approved' : parsed.data.submitStatus === 'Draft' ? 'Draft' : 'Pending';
    const expense = {
      id: crypto.randomUUID(),
      expenseNumber: nextDocNumber(db, 'EXP'),
      title: parsed.data.title,
      category: parsed.data.category,
      amount: parsed.data.amount,
      expenseDateAd: dateAd,
      expenseDateBs: adToBs(dateAd),
      vendor: parsed.data.vendor,
      paymentMethod: parsed.data.paymentMethod,
      paymentAccountId: parsed.data.paymentAccountId,
      billNumber: parsed.data.billNumber,
      receiptUrl: parsed.data.receiptUrl,
      description: parsed.data.description,
      approvalStatus: finalStatus as 'Draft' | 'Pending' | 'Approved' | 'Rejected',
      createdBy: req.authUser!.fullName,
      approvedBy: finalStatus === 'Approved' ? req.authUser!.fullName : undefined,
      journalEntryId: undefined as string | undefined,
      createdAt: new Date().toISOString(),
    };

    if (finalStatus === 'Approved') {
      const je = postJournalEntry(db, {
        voucherType: 'Payment',
        description: `Expense ${expense.expenseNumber}: ${expense.title}`,
        referenceModule: 'expenses',
        referenceId: expense.id,
        entryDateAd: dateAd,
        createdBy: req.authUser!.fullName,
        lines: [
          { accountId: mapExpenseCategoryToAccountId(expense.category), debit: expense.amount, credit: 0, memo: expense.vendor || expense.category },
          { accountId: expense.paymentAccountId, debit: 0, credit: expense.amount, memo: expense.paymentMethod },
        ],
      });
      expense.journalEntryId = je.id;
    }

    db.expenses.unshift(expense);
    recordAudit(db, req.authUser!, 'expenses', 'CREATE_EXPENSE', expense.id, `Recorded expense ${expense.expenseNumber} (${finalStatus}) — NPR ${expense.amount}.`);
    saveDb(db);
    res.status(201).json(expense);
  });

  app.put('/api/expenses/:id/decision', requireAuth, requireModule('expenses', 'approve'), (req: AuthedRequest, res) => {
    const db = loadDb();
    const expense = db.expenses.find((e) => e.id === req.params.id);
    if (!expense) { res.status(404).json({ error: 'Expense not found.' }); return; }
    if (expense.approvalStatus === 'Approved') { res.status(400).json({ error: 'Approved expenses are locked.' }); return; }
    const decision = req.body.decision === 'Approved' ? 'Approved' : 'Rejected';
    expense.approvalStatus = decision;
    expense.approvedBy = req.authUser!.fullName;
    if (decision === 'Approved' && !expense.journalEntryId) {
      const je = postJournalEntry(db, {
        voucherType: 'Payment',
        description: `Expense ${expense.expenseNumber}: ${expense.title}`,
        referenceModule: 'expenses',
        referenceId: expense.id,
        entryDateAd: expense.expenseDateAd,
        createdBy: req.authUser!.fullName,
        lines: [
          { accountId: mapExpenseCategoryToAccountId(expense.category), debit: expense.amount, credit: 0, memo: expense.vendor || expense.category },
          { accountId: expense.paymentAccountId, debit: 0, credit: expense.amount, memo: expense.paymentMethod },
        ],
      });
      expense.journalEntryId = je.id;
    }
    recordAudit(db, req.authUser!, 'expenses', `EXPENSE_${decision.toUpperCase()}`, expense.id, `${decision} ${expense.expenseNumber} (NPR ${expense.amount}).`);
    saveDb(db);
    res.json(expense);
  });

  // ========================================================================
  // ACCOUNTING: CHART OF ACCOUNTS, JOURNAL ENTRIES, REVERSALS, INCOME, CONTRA
  // ========================================================================
  app.post('/api/accounts', requireAuth, requireModule('accounting', 'create'), (req: AuthedRequest, res) => {
    const schema = z.object({
      code: z.string().min(2).max(20),
      name: z.string().min(2).max(100),
      accountType: z.enum(['Asset', 'Liability', 'Equity', 'Income', 'Expense']),
      isCashOrBank: z.boolean().default(false),
      openingBalance: z.number().default(0),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) { res.status(400).json({ error: 'Invalid account details.' }); return; }
    const db = loadDb();
    if (db.accounts.some((a) => a.code === parsed.data.code)) { res.status(409).json({ error: 'Account code already exists.' }); return; }
    const acc = { id: `acc-${parsed.data.code}`, ...parsed.data };
    db.accounts.push(acc);
    saveDb(db);
    res.status(201).json(acc);
  });

  app.post('/api/journal-entries', requireAuth, requireModule('accounting', 'create'), (req: AuthedRequest, res) => {
    const schema = z.object({
      voucherType: z.enum(['Receipt', 'Payment', 'Journal', 'Contra', 'Purchase', 'Refund', 'Payroll']).default('Journal'),
      description: z.string().min(2).max(240),
      entryDateAd: z.string().optional(),
      lines: z.array(z.object({
        accountId: z.string().min(1),
        debit: z.number().min(0).default(0),
        credit: z.number().min(0).default(0),
        memo: z.string().max(120).optional().default(''),
      })).min(2),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) { res.status(400).json({ error: 'Provide at least two valid journal lines.' }); return; }
    const db = loadDb();
    try {
      const je = postJournalEntry(db, {
        ...parsed.data,
        referenceModule: 'accounting',
        referenceId: 'manual',
        createdBy: req.authUser!.fullName,
      });
      recordAudit(db, req.authUser!, 'accounting', 'POST_JOURNAL', je.id, `Posted ${je.voucherNumber}: ${je.description}.`);
      saveDb(db);
      res.status(201).json(je);
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Journal entry rejected.' });
    }
  });

  app.post('/api/journal-entries/:id/reverse', requireAuth, requireModule('accounting', 'approve'), (req: AuthedRequest, res) => {
    const db = loadDb();
    const original = db.journalEntries.find((j) => j.id === req.params.id);
    if (!original) { res.status(404).json({ error: 'Journal entry not found.' }); return; }
    if (original.status === 'Reversed') { res.status(400).json({ error: 'Already reversed.' }); return; }
    original.status = 'Reversed';
    const reversal = postJournalEntry(db, {
      voucherType: 'Journal',
      description: `REVERSAL of ${original.voucherNumber}: ${original.description}`,
      referenceModule: 'accounting',
      referenceId: original.id,
      reversalOfId: original.id,
      createdBy: req.authUser!.fullName,
      lines: original.lines.map((l) => ({
        accountId: l.accountId,
        debit: l.credit,
        credit: l.debit,
        memo: `Reversal of ${original.voucherNumber}`,
      })),
    });
    recordAudit(db, req.authUser!, 'accounting', 'REVERSE_JOURNAL', original.id, `Reversed ${original.voucherNumber} via ${reversal.voucherNumber}.`);
    saveDb(db);
    res.json(reversal);
  });

  // ========================================================================
  // SUPPLIERS, PURCHASES, ASSETS, BUDGETS, PAYROLL
  // ========================================================================
  app.post('/api/suppliers', requireAuth, requireModule('accounting', 'create'), (req: AuthedRequest, res) => {
    const schema = z.object({
      name: z.string().min(2).max(120),
      contact: z.string().max(40).default(''),
      address: z.string().max(200).default(''),
      panNumber: z.string().max(40).default(''),
      category: z.string().max(60).default('General'),
      openingBalance: z.number().default(0),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) { res.status(400).json({ error: 'Invalid supplier details.' }); return; }
    const db = loadDb();
    const sup = { id: crypto.randomUUID(), supplierCode: nextDocNumber(db, 'SUP'), ...parsed.data };
    db.suppliers.unshift(sup);
    saveDb(db);
    res.status(201).json(sup);
  });

  app.post('/api/purchases', requireAuth, requireModule('accounting', 'create'), (req: AuthedRequest, res) => {
    const schema = z.object({
      supplierId: z.string().min(1),
      items: z.array(z.object({ name: z.string().min(1), quantity: z.number().positive(), unitPrice: z.number().positive() })).min(1),
      discount: z.number().min(0).default(0),
      taxAmount: z.number().min(0).default(0),
      paidAmount: z.number().min(0).default(0),
      paymentAccountId: z.string().default('acc-1001'),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) { res.status(400).json({ error: 'Invalid purchase order.' }); return; }
    const db = loadDb();
    const sup = db.suppliers.find((s) => s.id === parsed.data.supplierId);
    if (!sup) { res.status(404).json({ error: 'Supplier not found.' }); return; }
    const sub = parsed.data.items.reduce((s, i) => s + i.quantity * i.unitPrice, 0);
    const total = Math.max(0, Math.round((sub - parsed.data.discount + parsed.data.taxAmount) * 100) / 100);
    const paid = Math.min(total, parsed.data.paidAmount);
    const unpaid = Math.round((total - paid) * 100) / 100;
    const po = {
      id: crypto.randomUUID(),
      purchaseNumber: nextDocNumber(db, 'PUR'),
      supplierId: sup.id,
      dateAd: todayKathmanduAd(),
      dateBs: todayKathmanduBs(),
      items: parsed.data.items,
      discount: parsed.data.discount,
      taxAmount: parsed.data.taxAmount,
      totalAmount: total,
      paidAmount: paid,
      status: (paid >= total ? 'Paid' : paid > 0 ? 'Partial' : 'Unpaid') as 'Unpaid' | 'Partial' | 'Paid',
      journalEntryId: undefined as string | undefined,
    };
    const je = postJournalEntry(db, {
      voucherType: 'Purchase',
      description: `Purchase ${po.purchaseNumber} from ${sup.name}`,
      referenceModule: 'accounting',
      referenceId: po.id,
      createdBy: req.authUser!.fullName,
      lines: [
        { accountId: 'acc-5030', debit: total, credit: 0, memo: po.purchaseNumber },
        ...(paid > 0 ? [{ accountId: parsed.data.paymentAccountId, debit: 0, credit: paid, memo: 'Purchase payment' }] : []),
        ...(unpaid > 0 ? [{ accountId: 'acc-2100', debit: 0, credit: unpaid, memo: `Payable to ${sup.name}` }] : []),
      ],
    });
    po.journalEntryId = je.id;
    db.purchases.unshift(po);
    saveDb(db);
    res.status(201).json(po);
  });

  app.post('/api/assets', requireAuth, requireModule('accounting', 'create'), (req: AuthedRequest, res) => {
    const schema = z.object({
      name: z.string().min(2).max(120),
      category: z.string().max(60).default('Furniture'),
      cost: z.number().positive(),
      depreciationRate: z.number().min(0).max(100).default(10),
      location: z.string().max(80).default('Main Campus'),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) { res.status(400).json({ error: 'Invalid asset fields.' }); return; }
    const db = loadDb();
    const asset = {
      id: crypto.randomUUID(),
      assetCode: nextDocNumber(db, 'AST'),
      purchaseDateBs: todayKathmanduBs(),
      status: 'Active' as const,
      ...parsed.data,
    };
    db.assets.unshift(asset);
    saveDb(db);
    res.status(201).json(asset);
  });

  app.post('/api/budgets', requireAuth, requireModule('accounting', 'create'), (req: AuthedRequest, res) => {
    const schema = z.object({
      fiscalYear: z.string().min(4).max(20),
      category: z.string().min(2).max(80),
      accountType: z.enum(['Income', 'Expense']),
      allocatedAmount: z.number().positive(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) { res.status(400).json({ error: 'Invalid budget.' }); return; }
    const db = loadDb();
    const b = { id: crypto.randomUUID(), ...parsed.data };
    db.budgets.unshift(b);
    saveDb(db);
    res.status(201).json(b);
  });

  app.post('/api/payroll/generate', requireAuth, requireModule('payroll', 'create'), (req: AuthedRequest, res) => {
    const monthLabel = String(req.body.monthLabel || `${currentBsYear()} Month`).trim();
    const db = loadDb();
    const activeStaff = db.staff.filter((s) => s.status === 'Active');
    if (activeStaff.length === 0) {
      res.status(400).json({ error: 'No active teachers or staff to include in payroll.' });
      return;
    }
    const items = activeStaff.map((s) => {
      const basic = Number(s.basicSalary || 0);
      const allowances = Number(s.allowances || 0);
      const bonus = 0;
      const deductions = 0;
      return {
        staffId: s.id,
        staffName: s.fullName,
        employeeCode: s.employeeCode,
        position: s.position,
        basicSalary: basic,
        allowances,
        bonus,
        deductions,
        netSalary: Math.max(0, basic + allowances + bonus - deductions),
      };
    });
    const totalNet = items.reduce((sum, i) => sum + i.netSalary, 0);
    const run = {
      id: crypto.randomUUID(),
      payrollNumber: nextDocNumber(db, 'PAY'),
      monthLabel,
      dateAd: todayKathmanduAd(),
      dateBs: todayKathmanduBs(),
      items,
      totalNet,
      status: 'Draft' as const,
      createdAt: new Date().toISOString(),
    };
    db.payrollRuns.unshift(run);
    recordAudit(db, req.authUser!, 'payroll', 'GENERATE_PAYROLL', run.id, `Generated payroll ${run.payrollNumber} for ${monthLabel} (NPR ${totalNet}).`);
    saveDb(db);
    res.status(201).json(run);
  });

  app.post('/api/payroll/:id/pay', requireAuth, requireModule('payroll', 'approve'), (req: AuthedRequest, res) => {
    const db = loadDb();
    const run = db.payrollRuns.find((p) => p.id === req.params.id);
    if (!run) { res.status(404).json({ error: 'Payroll run not found.' }); return; }
    if (run.status === 'Paid') { res.status(400).json({ error: 'Payroll already paid.' }); return; }
    const paymentAccountId = String(req.body.paymentAccountId || 'acc-1010');
    run.status = 'Paid';
    run.paymentAccountId = paymentAccountId;
    if (run.totalNet > 0) {
      const je = postJournalEntry(db, {
        voucherType: 'Payroll',
        description: `Payroll disbursement ${run.payrollNumber} — ${run.monthLabel}`,
        referenceModule: 'payroll',
        referenceId: run.id,
        createdBy: req.authUser!.fullName,
        lines: [
          { accountId: 'acc-5001', debit: run.totalNet, credit: 0, memo: run.monthLabel },
          { accountId: paymentAccountId, debit: 0, credit: run.totalNet, memo: run.payrollNumber },
        ],
      });
      run.journalEntryId = je.id;
    }
    recordAudit(db, req.authUser!, 'payroll', 'PAY_PAYROLL', run.id, `Disbursed payroll ${run.payrollNumber} (NPR ${run.totalNet}).`);
    saveDb(db);
    res.json(run);
  });

  // ========================================================================
  // CERTIFICATES & TRANSFER CERTIFICATE (TC)
  // ========================================================================
  app.post('/api/certificates', requireAuth, requireModule('certificates', 'create'), (req: AuthedRequest, res) => {
    const schema = z.object({
      certificateType: z.enum(['TC', 'Character', 'Study', 'Bonafide', 'Achievement', 'Participation']),
      studentId: z.string().min(1),
      markStudentTransferred: z.boolean().optional().default(false),
      isDuplicate: z.boolean().optional().default(false),
      payload: z.record(z.string(), z.string()).default({}),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) { res.status(400).json({ error: 'Invalid certificate request.' }); return; }
    const db = loadDb();
    const student = db.students.find((s) => s.id === parsed.data.studentId);
    if (!student) { res.status(404).json({ error: 'Student not found.' }); return; }
    const prefix = parsed.data.certificateType === 'TC' ? 'TC' : 'CERT';
    const cert = {
      id: crypto.randomUUID(),
      certificateNumber: nextDocNumber(db, prefix),
      certificateType: parsed.data.certificateType,
      studentId: student.id,
      issueDateAd: todayKathmanduAd(),
      issueDateBs: todayKathmanduBs(),
      status: 'Issued' as const,
      isDuplicate: parsed.data.isDuplicate,
      payload: parsed.data.payload,
      createdBy: req.authUser!.fullName,
      createdAt: new Date().toISOString(),
    };
    if (parsed.data.certificateType === 'TC' && parsed.data.markStudentTransferred) {
      student.status = 'Transferred';
      student.leavingDateAd = todayKathmanduAd();
      student.leavingDateBs = todayKathmanduBs();
      student.leavingReason = parsed.data.payload.reason || 'Transfer Certificate Issued';
      student.updatedAt = new Date().toISOString();
    }
    db.certificates.unshift(cert);
    recordAudit(db, req.authUser!, 'certificates', `ISSUE_${cert.certificateType}`, cert.id, `Issued ${cert.certificateType} ${cert.certificateNumber} for ${student.fullName}.`);
    saveDb(db);
    res.status(201).json(cert);
  });

  app.put('/api/certificates/:id/cancel', requireAuth, requireModule('certificates', 'approve'), (req: AuthedRequest, res) => {
    const db = loadDb();
    const cert = db.certificates.find((c) => c.id === req.params.id);
    if (!cert) { res.status(404).json({ error: 'Certificate not found.' }); return; }
    const reason = String(req.body.reason || '').trim();
    if (!reason) { res.status(400).json({ error: 'Cancellation reason is required.' }); return; }
    cert.status = 'Cancelled';
    cert.cancellationReason = reason;
    recordAudit(db, req.authUser!, 'certificates', 'CANCEL_CERT', cert.id, `Cancelled ${cert.certificateNumber}: ${reason}`);
    saveDb(db);
    res.json(cert);
  });

  // ========================================================================
  // LIBRARY, TRANSPORT, INVENTORY & COMMUNICATION
  // ========================================================================
  app.post('/api/library/books', requireAuth, requireModule('library', 'create'), (req: AuthedRequest, res) => {
    const schema = z.object({
      isbn: z.string().max(40).default(''),
      title: z.string().min(1).max(160),
      author: z.string().min(1).max(120),
      publisher: z.string().max(120).default(''),
      category: z.string().max(60).default('General'),
      quantity: z.number().int().min(1).max(500).default(1),
      shelfLocation: z.string().max(40).default('Rack A1'),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) { res.status(400).json({ error: 'Invalid book details.' }); return; }
    const db = loadDb();
    const book = {
      id: crypto.randomUUID(),
      bookCode: nextDocNumber(db, 'LIB'),
      ...parsed.data,
      availableCopies: parsed.data.quantity,
    };
    db.libraryBooks.unshift(book);
    saveDb(db);
    res.status(201).json(book);
  });

  app.post('/api/library/issues', requireAuth, requireModule('library', 'create'), (req: AuthedRequest, res) => {
    const { bookId, studentId, days = 14 } = req.body;
    const db = loadDb();
    const book = db.libraryBooks.find((b) => b.id === bookId);
    if (!book || book.availableCopies <= 0) { res.status(400).json({ error: 'Book unavailable.' }); return; }
    if (!db.students.some((s) => s.id === studentId)) { res.status(404).json({ error: 'Student not found.' }); return; }
    book.availableCopies -= 1;
    const dueDateAd = new Date(Date.now() + Number(days) * 86400000).toISOString().slice(0, 10);
    const issue = {
      id: crypto.randomUUID(),
      bookId,
      studentId,
      issueDateAd: todayKathmanduAd(),
      dueDateAd,
      fineAmount: 0,
      status: 'Issued' as const,
    };
    db.bookIssues.unshift(issue);
    saveDb(db);
    res.status(201).json(issue);
  });

  app.put('/api/library/issues/:id/return', requireAuth, requireModule('library', 'edit'), (req: AuthedRequest, res) => {
    const db = loadDb();
    const issue = db.bookIssues.find((i) => i.id === req.params.id);
    if (!issue || issue.status === 'Returned') { res.status(404).json({ error: 'Issue record not found.' }); return; }
    issue.status = 'Returned';
    issue.returnDateAd = todayKathmanduAd();
    const overdueDays = Math.max(0, Math.floor((Date.parse(issue.returnDateAd) - Date.parse(issue.dueDateAd)) / 86400000));
    issue.fineAmount = overdueDays * 5;
    const book = db.libraryBooks.find((b) => b.id === issue.bookId);
    if (book) book.availableCopies = Math.min(book.quantity, book.availableCopies + 1);
    saveDb(db);
    res.json(issue);
  });

  app.post('/api/transport/routes', requireAuth, requireModule('transport', 'create'), (req: AuthedRequest, res) => {
    const schema = z.object({
      routeName: z.string().min(2).max(120),
      vehicleNumber: z.string().min(2).max(40),
      vehicleType: z.string().max(40).default('Bus'),
      driverName: z.string().min(2).max(100),
      driverPhone: z.string().max(40).default(''),
      monthlyFee: z.number().min(0).default(0),
      stops: z.array(z.string()).default([]),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) { res.status(400).json({ error: 'Invalid transport route.' }); return; }
    const db = loadDb();
    const route = { id: crypto.randomUUID(), ...parsed.data, assignedStudentIds: [] };
    db.transportRoutes.unshift(route);
    saveDb(db);
    res.status(201).json(route);
  });

  app.post('/api/transport/routes/:id/assign', requireAuth, requireModule('transport', 'edit'), (req: AuthedRequest, res) => {
    const db = loadDb();
    const route = db.transportRoutes.find((r) => r.id === req.params.id);
    const studentId = String(req.body.studentId || '');
    if (!route || !db.students.some((s) => s.id === studentId)) { res.status(404).json({ error: 'Route or student not found.' }); return; }
    if (!route.assignedStudentIds.includes(studentId)) route.assignedStudentIds.push(studentId);
    saveDb(db);
    res.json(route);
  });

  app.post('/api/inventory', requireAuth, requireModule('inventory', 'create'), (req: AuthedRequest, res) => {
    const schema = z.object({
      name: z.string().min(2).max(120),
      category: z.string().max(60).default('Stationery'),
      unit: z.string().max(20).default('pcs'),
      quantity: z.number().int().min(0).default(0),
      minStock: z.number().int().min(0).default(5),
      unitPrice: z.number().min(0).default(0),
      location: z.string().max(80).default('Main Store'),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) { res.status(400).json({ error: 'Invalid inventory item.' }); return; }
    const db = loadDb();
    const item = { id: crypto.randomUUID(), itemCode: nextDocNumber(db, 'ITM'), ...parsed.data };
    db.inventoryItems.unshift(item);
    saveDb(db);
    res.status(201).json(item);
  });

  app.post('/api/inventory/:id/adjust', requireAuth, requireModule('inventory', 'edit'), (req: AuthedRequest, res) => {
    const db = loadDb();
    const item = db.inventoryItems.find((i) => i.id === req.params.id);
    if (!item) { res.status(404).json({ error: 'Item not found.' }); return; }
    const kind = req.body.kind === 'OUT' ? 'OUT' : req.body.kind === 'ADJUST' ? 'ADJUST' : 'IN';
    const qty = Math.max(0, Number(req.body.quantity || 0));
    if (kind === 'IN') item.quantity += qty;
    else if (kind === 'OUT') item.quantity = Math.max(0, item.quantity - qty);
    else item.quantity = qty;
    db.stockLogs.unshift({
      id: crypto.randomUUID(),
      itemId: item.id,
      kind,
      quantity: qty,
      reason: String(req.body.reason || 'Stock adjustment'),
      dateBs: todayKathmanduBs(),
      recordedBy: req.authUser!.fullName,
      createdAt: new Date().toISOString(),
    });
    saveDb(db);
    res.json(item);
  });

  app.post('/api/notices', requireAuth, requireModule('communication', 'create'), (req: AuthedRequest, res) => {
    const schema = z.object({
      title: z.string().min(2).max(160),
      body: z.string().min(2).max(2000),
      audience: z.enum(['All', 'Students', 'Parents', 'Teachers', 'Staff']).default('All'),
      expiresAt: z.string().optional().default(''),
      isPinned: z.boolean().optional().default(false),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) { res.status(400).json({ error: 'Invalid notice.' }); return; }
    const db = loadDb();
    const notice = {
      id: crypto.randomUUID(),
      ...parsed.data,
      publishDateAd: todayKathmanduAd(),
      publishDateBs: todayKathmanduBs(),
      createdBy: req.authUser!.fullName,
      createdAt: new Date().toISOString(),
    };
    db.notices.unshift(notice);
    recordAudit(db, req.authUser!, 'communication', 'PUBLISH_NOTICE', notice.id, `Published notice: ${notice.title}`);
    saveDb(db);
    res.status(201).json(notice);
  });

  app.delete('/api/notices/:id', requireAuth, requireModule('communication', 'delete'), (req: AuthedRequest, res) => {
    const db = loadDb();
    db.notices = db.notices.filter((n) => n.id !== req.params.id);
    saveDb(db);
    res.json({ ok: true });
  });

  // Vite dev middleware or production static assets
  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`SchoolOS server running on http://localhost:${PORT}`);
  });

  // Start scheduled backup & auto-sync engine (runs every 60s)
  const schedulerTimer = setInterval(() => {
    void runScheduledBackupAndSync();
  }, 60_000);
  if (typeof schedulerTimer.unref === 'function') schedulerTimer.unref();
}

const BACKUP_DIR = path.resolve(process.cwd(), 'data', 'backups');
let schedulerRunning = false;

function resolveDatePair(rawAd?: string, rawBs?: string): { ad: string; bs: string } {
  const cleanBs = (rawBs || '').trim();
  const cleanAd = (rawAd || '').trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(cleanBs)) {
    const derivedAd = bsToAd(cleanBs);
    return { bs: cleanBs, ad: /^\d{4}-\d{2}-\d{2}$/.test(cleanAd) && adToBs(cleanAd) === cleanBs ? cleanAd : derivedAd };
  }
  if (/^\d{4}-\d{2}-\d{2}$/.test(cleanAd)) {
    return { ad: cleanAd, bs: adToBs(cleanAd) };
  }
  return { ad: '', bs: '' };
}

function ensureBackupDir(): void {
  if (!fs.existsSync(BACKUP_DIR)) {
    fs.mkdirSync(BACKUP_DIR, { recursive: true });
  }
}

function sanitizeBackupFilename(raw: string): string | null {
  const base = path.basename(String(raw || '').trim());
  if (base !== String(raw || '').trim()) return null;
  if (!/^schoolos-backup-[a-zA-Z0-9._-]+\.json$/.test(base)) return null;
  return base;
}

function parseSnapshotMeta(filename: string): { createdBs: string; reason: string } {
  const bsMatch = filename.match(/(\d{4}-\d{2}-\d{2})/);
  const reasonMatch = filename.match(/-(manual|scheduled|pre-restore)\.json$/);
  return {
    createdBs: bsMatch ? bsMatch[1] : '',
    reason: reasonMatch ? reasonMatch[1] : 'snapshot',
  };
}

function listBackupSnapshots(): { filename: string; sizeBytes: number; createdAt: string; createdBs: string; reason: string }[] {
  ensureBackupDir();
  const files = fs.readdirSync(BACKUP_DIR).filter((f) => /^schoolos-backup-[a-zA-Z0-9._-]+\.json$/.test(f));
  return files
    .map((filename) => {
      const full = path.join(BACKUP_DIR, filename);
      const stat = fs.statSync(full);
      const meta = parseSnapshotMeta(filename);
      return {
        filename,
        sizeBytes: stat.size,
        createdAt: stat.mtime.toISOString(),
        createdBs: meta.createdBs || adToBs(stat.mtime.toISOString().slice(0, 10)),
        reason: meta.reason,
      };
    })
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
}

function createLocalBackupSnapshot(
  db: ReturnType<typeof loadDb>,
  reason: 'manual' | 'scheduled' | 'pre-restore',
): { filename: string; sizeBytes: number; createdAt: string; createdBs: string; reason: string } {
  ensureBackupDir();
  const bsDate = todayKathmanduBs();
  const now = new Date();
  const ts = now.toISOString().replace(/[:.]/g, '-').slice(0, 19);
  const filename = `schoolos-backup-${bsDate}-${ts}-${reason}.json`;
  const targetPath = path.join(BACKUP_DIR, filename);
  const tmpPath = `${targetPath}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(db, null, 2), 'utf8');
  fs.renameSync(tmpPath, targetPath);

  const stat = fs.statSync(targetPath);
  const cfg = { ...defaultBackupConfig(), ...(db.backupConfig || {}) };
  cfg.lastBackupAt = now.toISOString();
  cfg.lastBackupBs = bsDate;
  cfg.lastBackupFile = filename;
  db.backupConfig = cfg;

  // Prune older snapshots beyond retention limit
  const keep = Math.max(1, Math.min(100, Number(cfg.keepLastBackups || 10)));
  const all = listBackupSnapshots();
  for (const old of all.slice(keep)) {
    try {
      fs.unlinkSync(path.join(BACKUP_DIR, old.filename));
    } catch {
      // Ignore unlink error
    }
  }

  return {
    filename,
    sizeBytes: stat.size,
    createdAt: now.toISOString(),
    createdBs: bsDate,
    reason,
  };
}

function getKathmanduTimeInfo(): { hhmm: string; dayOfWeek: number; dateKey: string } {
  // Kathmandu is UTC+05:45 (345 minutes)
  const ktmMs = Date.now() + 345 * 60 * 1000;
  const ktm = new Date(ktmMs);
  const hh = String(ktm.getUTCHours()).padStart(2, '0');
  const mm = String(ktm.getUTCMinutes()).padStart(2, '0');
  return {
    hhmm: `${hh}:${mm}`,
    dayOfWeek: ktm.getUTCDay(),
    dateKey: ktm.toISOString().slice(0, 10),
  };
}

async function runScheduledBackupAndSync(): Promise<void> {
  if (schedulerRunning) return;
  schedulerRunning = true;
  try {
    const db = loadDb();
    const cfg = { ...defaultBackupConfig(), ...(db.backupConfig || {}) };
    if (!cfg.autoBackupEnabled || cfg.backupInterval === 'manual') return;

    const nowMs = Date.now();
    const lastMs = cfg.lastBackupAt ? new Date(cfg.lastBackupAt).getTime() : 0;
    const elapsedMs = nowMs - lastMs;
    const ktm = getKathmanduTimeInfo();

    let isDue = false;
    if (cfg.backupInterval === 'hourly') {
      isDue = elapsedMs >= 60 * 60 * 1000;
    } else if (cfg.backupInterval === 'every_6h') {
      isDue = elapsedMs >= 6 * 60 * 60 * 1000;
    } else if (cfg.backupInterval === 'daily') {
      const target = cfg.backupTime || '02:00';
      isDue = ktm.hhmm >= target && elapsedMs >= 20 * 60 * 60 * 1000;
    } else if (cfg.backupInterval === 'weekly') {
      const target = cfg.backupTime || '02:00';
      isDue = ktm.dayOfWeek === 6 && ktm.hhmm >= target && elapsedMs >= 6 * 24 * 60 * 60 * 1000;
    }

    if (!isDue) return;

    createLocalBackupSnapshot(db, 'scheduled');
    if (cfg.autoSyncToSupabase) {
      const syncRes = await syncLocalDbToSupabase();
      db.backupConfig = {
        ...defaultBackupConfig(),
        ...(db.backupConfig || {}),
        lastSyncAt: new Date().toISOString(),
        lastSyncStatus: syncRes.ok ? 'ok' : 'skipped',
        lastSyncMessage: syncRes.message,
      };
    }
    saveDb(db);
  } catch (err) {
    console.error('Scheduled backup/sync error:', err);
  } finally {
    schedulerRunning = false;
  }
}

startServer().catch((err) => {
  console.error('Failed to start SchoolOS server:', err);
  process.exit(1);
});
