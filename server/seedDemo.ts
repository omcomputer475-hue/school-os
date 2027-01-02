import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {
  appendStudentLedgerEntry,
  appendTeacherSalaryEntry,
  defaultChartOfAccounts,
  defaultFeeCategories,
  defaultRoles,
  generateExamInstallments,
  mapExpenseCategoryToAccountId,
  nextDocNumber,
  postJournalEntry,
  recordAudit,
} from './store.ts';
import type {
  AcademicYear,
  ExamConfig,
  ExamInstallment,
  SchoolClass,
  SchoolDatabase,
  Student,
  Subject,
} from './types.ts';
import { adToBs, currentBsYear, todayKathmanduAd, todayKathmanduBs } from '../src/lib/bsDate.ts';

function uuid() {
  return crypto.randomUUID();
}

function addDaysAd(baseAd: string, offset: number): string {
  const d = new Date(`${baseAd}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + offset);
  return d.toISOString().slice(0, 10);
}

function applyPaidToInstallments(installments: ExamInstallment[], totalPaid: number): ExamInstallment[] {
  let rem = Math.max(0, totalPaid);
  return installments.map((inst) => {
    const applied = Math.min(inst.amount, rem);
    rem = Math.round((rem - applied) * 100) / 100;
    const status: ExamInstallment['status'] =
      applied >= inst.amount && inst.amount > 0
        ? 'Paid'
        : applied > 0
          ? 'Partial'
          : inst.order === 1
            ? 'Overdue'
            : 'Unpaid';
    return {
      ...inst,
      paidAmount: Math.round(applied * 100) / 100,
      status,
    };
  });
}

// Deterministic pseudo-random helper so seeded numbers are stable and realistic
function makeRng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 0x100000000;
  };
}

const MALE_FIRST_NAMES = [
  'Aarav', 'Anish', 'Rohan', 'Bibek', 'Suman', 'Aayush', 'Prashant', 'Sagar',
  'Niraj', 'Dipesh', 'Kiran', 'Sandip', 'Manish', 'Rabin', 'Prakash', 'Sujal',
  'Roshan', 'Bishal', 'Kushal', 'Pujan', 'Nabin', 'Hari', 'Saurav', 'Aryan',
  'Aditya', 'Utsav', 'Arjun', 'Ritesh', 'Suraj', 'Subash', 'Laxman', 'Hemant',
  'Yubraj', 'Ashish', 'Shiva', 'Bijay', 'Ganesh', 'Ramesh', 'Dinesh', 'Kamal',
];

const FEMALE_FIRST_NAMES = [
  'Anu', 'Sujata', 'Nisha', 'Pratiksha', 'Kritika', 'Aastha', 'Sneha', 'Pooja',
  'Prativa', 'Sarmila', 'Rina', 'Anita', 'Sabina', 'Kavita', 'Binita', 'Asmita',
  'Dipika', 'Manisha', 'Susmita', 'Alina', 'Aakriti', 'Smriti', 'Shristi', 'Rachana',
  'Samiksha', 'Aarati', 'Salina', 'Nikita', 'Kajal', 'Soniya', 'Laxmi', 'Gita',
  'Pramila', 'Srijana', 'Pabitra', 'Bhawana', 'Sangita', 'Kalpana', 'Neha', 'Roshni',
];

const FATHER_FIRST_NAMES = [
  'Prakash', 'Bhim', 'Dipendra', 'Nabin', 'Raju', 'Keshab', 'Ram', 'Shyam',
  'Narayan', 'Gopal', 'Krishna', 'Mohan', 'Suresh', 'Mahesh', 'Binod', 'Pramod',
  'Hari', 'Tika', 'Devendra', 'Govinda', 'Chandra', 'Madhav', 'Balaram', 'Padam',
];

const MOTHER_FIRST_NAMES = [
  'Sunita', 'Maya', 'Sarita', 'Geeta', 'Mina', 'Rina', 'Kamala', 'Sita',
  'Radha', 'Parbati', 'Sabitri', 'Indira', 'Urmila', 'Bimala', 'Durga', 'Kalpana',
  'Laxmi', 'Shanti', 'Kunti', 'Mina', 'Rupa', 'Anita', 'Tara', 'Ambika',
];

const SURNAMES = [
  'Sharma', 'Gurung', 'Tharu', 'Poudel', 'Karki', 'Bhandari', 'Adhikari', 'Koirala',
  'Thapa', 'Rai', 'Limbu', 'Magar', 'Shrestha', 'Tamang', 'Chaudhary', 'Mehta',
  'Yadav', 'Mandal', 'Sah', 'Basnet', 'Rijal', 'Neupane', 'Dahal', 'Ghimire',
  'Bhattarai', 'Khatri', 'Subedi', 'Acharya', 'Regmi', 'Joshi',
];

const LOCAL_TOWNS = [
  'Inaruwa-1, Sunsari',
  'Inaruwa-3, Sunsari',
  'Inaruwa-5, Sunsari',
  'Itahari-2, Sunsari',
  'Itahari-4, Sunsari',
  'Duhabi-3, Sunsari',
  'Koshi Rural-1, Sunsari',
  'Koshi Rural-2, Sunsari',
  'Harinagar-1, Sunsari',
  'Ramdhuni-5, Sunsari',
  'Barahakshetra-4, Sunsari',
  'Bhokraha-2, Sunsari',
];

const BLOOD_GROUPS = ['A+', 'A-', 'B+', 'B-', 'O+', 'O-', 'AB+', 'AB-'];

interface ClassSpec {
  id: string;
  name: string;
  code: string;
  order: number;
  count: number;
  birthBaseOffset: number; // relative to bsYearNum
  annualFee: number;
  monthlyTuition: number;
  annualCharge: number;
  examCharge: number;
  computerCharge: number;
}

// 13 classes totaling EXACTLY 250 students:
// 19*10 = 190 + 20*3 = 60 => 250 students across Nursery, LKG, UKG, Grade 1–10
const CLASS_SPECS: ClassSpec[] = [
  { id: 'cls-nursery', name: 'Nursery', code: 'NUR', order: 1, count: 20, birthBaseOffset: 4, annualFee: 14000, monthlyTuition: 900, annualCharge: 2200, examCharge: 400, computerCharge: 0 },
  { id: 'cls-lkg', name: 'LKG', code: 'LKG', order: 2, count: 20, birthBaseOffset: 5, annualFee: 15000, monthlyTuition: 1000, annualCharge: 2500, examCharge: 450, computerCharge: 0 },
  { id: 'cls-ukg', name: 'UKG', code: 'UKG', order: 3, count: 20, birthBaseOffset: 6, annualFee: 16000, monthlyTuition: 1100, annualCharge: 2800, examCharge: 500, computerCharge: 150 },
  { id: 'cls-1', name: 'Grade 1', code: 'G1', order: 4, count: 19, birthBaseOffset: 7, annualFee: 17000, monthlyTuition: 1200, annualCharge: 3000, examCharge: 600, computerCharge: 200 },
  { id: 'cls-2', name: 'Grade 2', code: 'G2', order: 5, count: 19, birthBaseOffset: 8, annualFee: 18000, monthlyTuition: 1300, annualCharge: 3200, examCharge: 600, computerCharge: 250 },
  { id: 'cls-3', name: 'Grade 3', code: 'G3', order: 6, count: 19, birthBaseOffset: 9, annualFee: 19000, monthlyTuition: 1400, annualCharge: 3500, examCharge: 700, computerCharge: 300 },
  { id: 'cls-4', name: 'Grade 4', code: 'G4', order: 7, count: 19, birthBaseOffset: 10, annualFee: 20000, monthlyTuition: 1500, annualCharge: 3800, examCharge: 700, computerCharge: 350 },
  { id: 'cls-5', name: 'Grade 5', code: 'G5', order: 8, count: 19, birthBaseOffset: 11, annualFee: 22000, monthlyTuition: 1700, annualCharge: 4000, examCharge: 800, computerCharge: 400 },
  { id: 'cls-6', name: 'Grade 6', code: 'G6', order: 9, count: 19, birthBaseOffset: 12, annualFee: 24000, monthlyTuition: 1900, annualCharge: 4200, examCharge: 800, computerCharge: 400 },
  { id: 'cls-7', name: 'Grade 7', code: 'G7', order: 10, count: 19, birthBaseOffset: 13, annualFee: 25000, monthlyTuition: 2000, annualCharge: 4500, examCharge: 900, computerCharge: 450 },
  { id: 'cls-8', name: 'Grade 8', code: 'G8', order: 11, count: 19, birthBaseOffset: 14, annualFee: 28000, monthlyTuition: 2200, annualCharge: 5000, examCharge: 1000, computerCharge: 500 },
  { id: 'cls-9', name: 'Grade 9', code: 'G9', order: 12, count: 19, birthBaseOffset: 15, annualFee: 32000, monthlyTuition: 2500, annualCharge: 5500, examCharge: 1100, computerCharge: 500 },
  { id: 'cls-10', name: 'Grade 10', code: 'G10', order: 13, count: 19, birthBaseOffset: 16, annualFee: 36000, monthlyTuition: 2800, annualCharge: 6000, examCharge: 1200, computerCharge: 600 },
];

export function buildDemoDatabase(existing: Partial<SchoolDatabase>): SchoolDatabase {
  const rng = makeRng(20830250);
  const now = new Date().toISOString();
  const bsYearNum = Number(currentBsYear()) || 2083;
  const prevBsYearNum = bsYearNum - 1;
  const todayAd = todayKathmanduAd();
  const todayBs = todayKathmanduBs();
  const currentAdYear = Number(todayAd.slice(0, 4)) || 2026;

  // Preserve existing admin login credentials, MPIN, session secret, roles, and school profile branding
  const preservedSchool = existing.school?.setupCompleted
    ? {
        ...existing.school,
        schoolLevel: 'Nursery – Grade 10',
        calendarPreference: 'BS' as const,
        updatedAt: now,
      }
    : {
        setupCompleted: true,
        officialName: 'Orlixa Model Secondary School',
        shortName: 'OMSS',
        registrationNumber: `REG-${bsYearNum}-0101`,
        schoolCode: `SCH-${bsYearNum}-01`,
        panNumber: '601234567',
        schoolType: 'Institutional / Private',
        schoolLevel: 'Nursery – Grade 10',
        province: 'Koshi Province',
        district: 'Sunsari',
        municipality: 'Inaruwa Municipality',
        wardNumber: '1',
        fullAddress: 'Main Road, Ward 1, Inaruwa, Sunsari',
        phone: '9800000000',
        altPhone: '',
        email: existing.users?.[0]?.email || 'admin@schoolos.local',
        website: '',
        establishedDate: '2065 BS',
        principalName: existing.users?.[0]?.fullName || 'Principal',
        description: 'Demo school dataset with 250 students across all classes (Nursery–Grade 10).',
        logoUrl: '',
        coverImageUrl: '',
        principalSignatureUrl: '',
        authorizedSignatureUrl: '',
        stampUrl: '',
        primaryColor: '#1D4ED8',
        secondaryColor: '#0284C7',
        headerStyle: 'classic' as const,
        footerText: 'Issued via SchoolOS · Developed by Orlixa Labs',
        logoPosition: 'left' as const,
        calendarPreference: 'BS' as const,
        language: 'en' as const,
        openingTime: '09:30',
        closingTime: '16:00',
        weeklyHolidays: ['Saturday'],
        updatedAt: now,
      };

  const prevExamConfigs: ExamConfig[] = [
    { id: 'ec-prev-1', name: 'First Terminal Examination', order: 1, startDateAd: `${currentAdYear - 1}-07-10`, endDateAd: `${currentAdYear - 1}-07-20`, startDateBs: `${prevBsYearNum}-03-26`, endDateBs: `${prevBsYearNum}-04-05`, resultPublishDateAd: `${currentAdYear - 1}-08-01`, resultPublishDateBs: `${prevBsYearNum}-04-17`, status: 'Published' },
    { id: 'ec-prev-2', name: 'Second Terminal Examination', order: 2, startDateAd: `${currentAdYear - 1}-10-05`, endDateAd: `${currentAdYear - 1}-10-15`, startDateBs: `${prevBsYearNum}-06-19`, endDateBs: `${prevBsYearNum}-06-29`, resultPublishDateAd: `${currentAdYear - 1}-10-25`, resultPublishDateBs: `${prevBsYearNum}-07-09`, status: 'Published' },
    { id: 'ec-prev-3', name: 'Third Terminal Examination', order: 3, startDateAd: `${currentAdYear}-01-05`, endDateAd: `${currentAdYear}-01-15`, startDateBs: `${prevBsYearNum}-09-21`, endDateBs: `${prevBsYearNum}-10-01`, resultPublishDateAd: `${currentAdYear}-01-26`, resultPublishDateBs: `${prevBsYearNum}-10-12`, status: 'Published' },
    { id: 'ec-prev-4', name: 'Final Examination', order: 4, startDateAd: `${currentAdYear}-03-15`, endDateAd: `${currentAdYear}-03-25`, startDateBs: `${prevBsYearNum}-12-01`, endDateBs: `${prevBsYearNum}-12-11`, resultPublishDateAd: `${currentAdYear}-04-05`, resultPublishDateBs: `${prevBsYearNum}-12-22`, status: 'Published' },
  ];

  const currExamConfigs: ExamConfig[] = [
    { id: 'ec-curr-1', name: 'First Terminal Examination', order: 1, startDateAd: `${currentAdYear}-07-10`, endDateAd: `${currentAdYear}-07-20`, startDateBs: `${bsYearNum}-03-26`, endDateBs: `${bsYearNum}-04-05`, resultPublishDateAd: `${currentAdYear}-08-01`, resultPublishDateBs: `${bsYearNum}-04-17`, status: 'Published' },
    { id: 'ec-curr-2', name: 'Second Terminal Examination', order: 2, startDateAd: `${currentAdYear}-10-05`, endDateAd: `${currentAdYear}-10-15`, startDateBs: `${bsYearNum}-06-19`, endDateBs: `${bsYearNum}-06-29`, resultPublishDateAd: `${currentAdYear}-10-25`, resultPublishDateBs: `${bsYearNum}-07-09`, status: 'Ongoing' },
    { id: 'ec-curr-3', name: 'Third Terminal Examination', order: 3, startDateAd: `${currentAdYear + 1}-01-05`, endDateAd: `${currentAdYear + 1}-01-15`, startDateBs: `${bsYearNum}-09-21`, endDateBs: `${bsYearNum}-10-01`, resultPublishDateAd: `${currentAdYear + 1}-01-26`, resultPublishDateBs: `${bsYearNum}-10-12`, status: 'Scheduled' },
    { id: 'ec-curr-4', name: 'Final Examination', order: 4, startDateAd: `${currentAdYear + 1}-03-15`, endDateAd: `${currentAdYear + 1}-03-25`, startDateBs: `${bsYearNum}-12-01`, endDateBs: `${bsYearNum}-12-11`, resultPublishDateAd: `${currentAdYear + 1}-04-05`, resultPublishDateBs: `${bsYearNum}-12-22`, status: 'Scheduled' },
  ];

  const academicYears: AcademicYear[] = [
    {
      id: 'ay-current',
      name: `${bsYearNum}/${bsYearNum + 1}`,
      startDateAd: `${currentAdYear}-04-14`,
      endDateAd: `${currentAdYear + 1}-04-13`,
      startDateBs: `${bsYearNum}-01-01`,
      endDateBs: `${bsYearNum}-12-30`,
      isCurrent: true,
      isArchived: false,
      examConfigs: currExamConfigs,
    },
    {
      id: 'ay-prev',
      name: `${prevBsYearNum}/${bsYearNum}`,
      startDateAd: `${currentAdYear - 1}-04-14`,
      endDateAd: `${currentAdYear}-04-13`,
      startDateBs: `${prevBsYearNum}-01-01`,
      endDateBs: `${prevBsYearNum}-12-30`,
      isCurrent: false,
      isArchived: true,
      examConfigs: prevExamConfigs,
    },
  ];

  const classes: SchoolClass[] = CLASS_SPECS.map((spec) => ({
    id: spec.id,
    name: spec.name,
    code: spec.code,
    order: spec.order,
    capacity: 40,
    sections: [
      { id: `${spec.id}-sec-a`, name: 'A', capacity: 25 },
      ...(spec.order >= 11 ? [{ id: `${spec.id}-sec-b`, name: 'B', capacity: 20 }] : []),
    ],
  }));

  const db: SchoolDatabase = {
    school: preservedSchool,
    sessionSecret: existing.sessionSecret || crypto.randomBytes(32).toString('hex'),
    localOnlyMode: existing.localOnlyMode ?? true,
    sequences: {},
    roles: existing.roles?.length ? existing.roles : defaultRoles(),
    users: existing.users || [],
    academicYears,
    classes,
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
    documentTemplate: existing.documentTemplate || {
      showLogo: true,
      showStudentPhoto: true,
      showQrRef: true,
      showNepaliSubtitle: true,
      defaultOrientation: 'portrait',
      accentBorder: true,
    },
  };

  for (const r of db.roles) {
    if (['admin', 'principal', 'accountant', 'receptionist'].includes(r.slug) && !r.modules.includes('families')) {
      r.modules.push('families');
    }
  }

  const adminName = db.users[0]?.fullName || 'Super Admin';
  const adminPublic = db.users[0]
    ? {
        id: db.users[0].id,
        fullName: db.users[0].fullName,
        email: db.users[0].email,
        phone: db.users[0].phone,
        roleSlug: db.users[0].roleSlug,
        department: db.users[0].department,
        linkedStudentIds: db.users[0].linkedStudentIds,
        isActive: db.users[0].isActive,
        hasMpin: Boolean(db.users[0].mpinHash),
        createdAt: db.users[0].createdAt,
      }
    : null;

  // 1. Opening Capital / Cash & Bank Balances
  postJournalEntry(db, {
    voucherType: 'Journal',
    description: 'Opening Cash & Bank Fund Balance (Demo Seed)',
    referenceModule: 'accounting',
    referenceId: 'opening-balance',
    entryDateAd: addDaysAd(todayAd, -90),
    createdBy: adminName,
    lines: [
      { accountId: 'acc-1001', debit: 250000, credit: 0, memo: 'Opening Cash in Hand' },
      { accountId: 'acc-1010', debit: 850000, credit: 0, memo: 'Opening Bank Balance (NIC Asia Bank)' },
      { accountId: 'acc-3001', debit: 0, credit: 1100000, memo: 'School General Fund Opening Equity' },
    ],
  });

  // 2. Class-wise Fee Structures for ALL 13 classes
  for (const spec of CLASS_SPECS) {
    db.feeStructures.push(
      { id: `fs-${spec.code}-t`, academicYearId: 'ay-current', classId: spec.id, categoryId: 'fcat-tuition', amount: spec.monthlyTuition, dueDay: 10 },
      { id: `fs-${spec.code}-a`, academicYearId: 'ay-current', classId: spec.id, categoryId: 'fcat-annual', amount: spec.annualCharge, dueDay: 15 },
      { id: `fs-${spec.code}-e`, academicYearId: 'ay-current', classId: spec.id, categoryId: 'fcat-exam', amount: spec.examCharge, dueDay: 20 },
    );
    if (spec.computerCharge > 0) {
      db.feeStructures.push(
        { id: `fs-${spec.code}-c`, academicYearId: 'ay-current', classId: spec.id, categoryId: 'fcat-computer', amount: spec.computerCharge, dueDay: 10 },
      );
    }
  }

  // 3. Teachers & Staff (10 realistic staff members matching a 250-student school)
  const staffSeeds = [
    { id: 'stf-1', kind: 'teacher' as const, fullName: 'Ramesh Prasad Adhikari', gender: 'Male' as const, phone: '9842100101', email: 'ramesh.adhikari@schoolos.local', qualification: 'M.Sc. Mathematics', specialization: 'Mathematics', department: 'Science & Math', position: 'Senior Teacher', basicSalary: 38000, allowances: 7000, prevDue: 5000, accruedMonths: ['Baisakh 2083', 'Jestha 2083'], paidAmount: 50000, advanceAmount: 5000 },
    { id: 'stf-2', kind: 'teacher' as const, fullName: 'Sita Devi Koirala', gender: 'Female' as const, phone: '9842100102', email: 'sita.koirala@schoolos.local', qualification: 'M.A. English', specialization: 'English', department: 'Languages', position: 'English Teacher', basicSalary: 30000, allowances: 6000, prevDue: 0, accruedMonths: ['Baisakh 2083', 'Jestha 2083'], paidAmount: 36000, advanceAmount: 0 },
    { id: 'stf-3', kind: 'teacher' as const, fullName: 'Bikash Thapa', gender: 'Male' as const, phone: '9842100103', email: 'bikash.thapa@schoolos.local', qualification: 'M.Sc. Physics', specialization: 'Science', department: 'Science & Math', position: 'Science Teacher', basicSalary: 32000, allowances: 6000, prevDue: 0, accruedMonths: ['Baisakh 2083', 'Jestha 2083'], paidAmount: 76000, advanceAmount: 0 },
    { id: 'stf-4', kind: 'teacher' as const, fullName: 'Anjali Rai', gender: 'Female' as const, phone: '9842100104', email: 'anjali.rai@schoolos.local', qualification: 'BIT / B.Ed.', specialization: 'Computer & Nepali', department: 'IT & Computer', position: 'Computer Teacher', basicSalary: 27000, allowances: 5000, prevDue: 0, accruedMonths: ['Baisakh 2083', 'Jestha 2083'], paidAmount: 42000, advanceAmount: 0 },
    { id: 'stf-5', kind: 'teacher' as const, fullName: 'Narayan Poudel', gender: 'Male' as const, phone: '9842100105', email: 'narayan.poudel@schoolos.local', qualification: 'M.Ed. Social', specialization: 'Social Studies', department: 'Humanities', position: 'Social Teacher', basicSalary: 28000, allowances: 5000, prevDue: 0, accruedMonths: ['Baisakh 2083', 'Jestha 2083'], paidAmount: 33000, advanceAmount: 0 },
    { id: 'stf-6', kind: 'teacher' as const, fullName: 'Kabita Limbu', gender: 'Female' as const, phone: '9842100106', email: 'kabita.limbu@schoolos.local', qualification: 'B.Ed. Nepali', specialization: 'Nepali', department: 'Languages', position: 'Nepali Teacher', basicSalary: 25000, allowances: 4000, prevDue: 0, accruedMonths: ['Baisakh 2083', 'Jestha 2083'], paidAmount: 29000, advanceAmount: 0 },
    { id: 'stf-7', kind: 'teacher' as const, fullName: 'Priya Chaudhary', gender: 'Female' as const, phone: '9842100107', email: 'priya.chaudhary@schoolos.local', qualification: 'B.Ed. ECD', specialization: 'Pre-Primary', department: 'Pre-Primary', position: 'Montessori Teacher', basicSalary: 22000, allowances: 3000, prevDue: 0, accruedMonths: ['Baisakh 2083', 'Jestha 2083'], paidAmount: 50000, advanceAmount: 0 },
    { id: 'stf-8', kind: 'teacher' as const, fullName: 'Deepak Basnet', gender: 'Male' as const, phone: '9842100108', email: 'deepak.basnet@schoolos.local', qualification: 'B.Sc.', specialization: 'Primary Math & Science', department: 'Primary', position: 'Primary Teacher', basicSalary: 24000, allowances: 4000, prevDue: 0, accruedMonths: ['Baisakh 2083'], paidAmount: 28000, advanceAmount: 0 },
    { id: 'stf-9', kind: 'staff' as const, fullName: 'Hari Bahadur Magar', gender: 'Male' as const, phone: '9842100109', email: 'hari.magar@schoolos.local', qualification: 'BBS', specialization: 'Accounting', department: 'Administration', position: 'Accountant', basicSalary: 26000, allowances: 4000, prevDue: 0, accruedMonths: ['Baisakh 2083', 'Jestha 2083'], paidAmount: 30000, advanceAmount: 0 },
    { id: 'stf-10', kind: 'staff' as const, fullName: 'Kamala Shrestha', gender: 'Female' as const, phone: '9842100110', email: 'kamala.shrestha@schoolos.local', qualification: '+2', specialization: 'Office Support', department: 'Support', position: 'Office Assistant', basicSalary: 16000, allowances: 3000, prevDue: 0, accruedMonths: ['Baisakh 2083'], paidAmount: 19000, advanceAmount: 0 },
  ];

  staffSeeds.forEach((s, i) => {
    const empCode = nextDocNumber(db, 'EMP');
    db.staff.push({
      id: s.id,
      employeeCode: empCode,
      kind: s.kind,
      fullName: s.fullName,
      gender: s.gender,
      dobBs: `${2043 + i}-04-12`,
      phone: s.phone,
      email: s.email,
      address: `Ward ${(i % 9) + 1}, Inaruwa, Sunsari`,
      photoUrl: '',
      qualification: s.qualification,
      specialization: s.specialization,
      department: s.department,
      position: s.position,
      employmentType: 'Full-Time',
      joiningDateAd: `${currentAdYear - 3}-04-15`,
      joiningDateBs: `${bsYearNum - 3}-01-02`,
      basicSalary: s.basicSalary,
      allowances: s.allowances,
      previousSalaryDue: s.prevDue,
      openingAdvance: 0,
      status: 'Active',
      createdAt: now,
    });

    const monthlySalary = s.basicSalary + s.allowances;
    if (s.prevDue > 0) {
      const jePrev = postJournalEntry(db, {
        voucherType: 'Journal',
        description: `Opening salary payable — ${s.fullName}`,
        referenceModule: 'payroll',
        referenceId: s.id,
        entryDateAd: addDaysAd(todayAd, -75),
        createdBy: adminName,
        lines: [
          { accountId: 'acc-5001', debit: s.prevDue, credit: 0, memo: `Previous due — ${s.fullName}` },
          { accountId: 'acc-2200', debit: 0, credit: s.prevDue, memo: `Salary payable — ${s.fullName}` },
        ],
      });
      appendTeacherSalaryEntry(db, {
        staffId: s.id,
        academicYearId: 'ay-current',
        entryDateAd: addDaysAd(todayAd, -75),
        entryDateBs: `${bsYearNum}-01-02`,
        salaryMonth: `Chaitra ${prevBsYearNum}`,
        entryType: 'PREVIOUS_DUE',
        voucherNumber: nextDocNumber(db, 'SAL'),
        description: `Previous academic year unpaid salary carried forward`,
        monthlySalarySnapshot: monthlySalary,
        previousDueSnapshot: s.prevDue,
        debit: 0,
        credit: s.prevDue,
        journalEntryId: jePrev.id,
        createdBy: adminName,
      });
    }

    s.accruedMonths.forEach((mLabel, mIdx) => {
      const entryDateAd = addDaysAd(todayAd, -55 + mIdx * 28);
      const jeAcc = postJournalEntry(db, {
        voucherType: 'Payroll',
        description: `Salary earned (${mLabel}) — ${s.fullName}`,
        referenceModule: 'payroll',
        referenceId: s.id,
        entryDateAd,
        createdBy: adminName,
        lines: [
          { accountId: 'acc-5001', debit: monthlySalary, credit: 0, memo: `Salary expense ${mLabel}` },
          { accountId: 'acc-2200', debit: 0, credit: monthlySalary, memo: `Salary payable ${s.fullName}` },
        ],
      });
      appendTeacherSalaryEntry(db, {
        staffId: s.id,
        academicYearId: 'ay-current',
        entryDateAd,
        entryDateBs: `${bsYearNum}-0${mIdx + 1}-29`,
        salaryMonth: mLabel,
        entryType: 'SALARY_EARNED',
        description: `Monthly salary accrued for ${mLabel}`,
        monthlySalarySnapshot: monthlySalary,
        debit: 0,
        credit: monthlySalary,
        journalEntryId: jeAcc.id,
        createdBy: adminName,
      });
    });

    if (s.paidAmount > 0) {
      const isCash = s.id === 'stf-10';
      const accId = isCash ? 'acc-1001' : 'acc-1010';
      const payMethod = isCash ? ('Cash' as const) : ('Bank Transfer' as const);
      const payDateAd = addDaysAd(todayAd, -20 + i);
      const voucherNo = nextDocNumber(db, 'SAL');
      const jePay = postJournalEntry(db, {
        voucherType: 'Payroll',
        description: `Salary payment (${voucherNo}) — ${s.fullName}`,
        referenceModule: 'payroll',
        referenceId: s.id,
        entryDateAd: payDateAd,
        createdBy: adminName,
        lines: [
          { accountId: 'acc-2200', debit: s.paidAmount, credit: 0, memo: `Salary paid — ${s.fullName}` },
          { accountId: accId, debit: 0, credit: s.paidAmount, memo: `Paid via ${payMethod}` },
        ],
      });
      appendTeacherSalaryEntry(db, {
        staffId: s.id,
        academicYearId: 'ay-current',
        entryDateAd: payDateAd,
        entryDateBs: adToBs(payDateAd),
        salaryMonth: s.accruedMonths[0],
        entryType: 'SALARY_PAYMENT',
        voucherNumber: voucherNo,
        description: `Salary disbursement for ${s.accruedMonths[0]}${s.paidAmount > monthlySalary ? ' & arrears/next' : ''}`,
        monthlySalarySnapshot: monthlySalary,
        previousDueSnapshot: s.prevDue,
        debit: s.paidAmount,
        credit: 0,
        paymentMethod: payMethod,
        accountId: accId,
        referenceNo: isCash ? `CSH-${i + 1}` : `TXN-SAL-${2083 + i}`,
        remarks: 'Processed on schedule',
        journalEntryId: jePay.id,
        createdBy: adminName,
      });
    }

    if (s.advanceAmount > 0) {
      const advVoucher = nextDocNumber(db, 'SAL');
      const jeAdv = postJournalEntry(db, {
        voucherType: 'Payroll',
        description: `Salary advance (${advVoucher}) — ${s.fullName}`,
        referenceModule: 'payroll',
        referenceId: s.id,
        entryDateAd: addDaysAd(todayAd, -7),
        createdBy: adminName,
        lines: [
          { accountId: 'acc-2200', debit: s.advanceAmount, credit: 0, memo: `Advance — ${s.fullName}` },
          { accountId: 'acc-1001', debit: 0, credit: s.advanceAmount, memo: 'Cash advance paid' },
        ],
      });
      appendTeacherSalaryEntry(db, {
        staffId: s.id,
        academicYearId: 'ay-current',
        entryDateAd: addDaysAd(todayAd, -7),
        entryDateBs: adToBs(addDaysAd(todayAd, -7)),
        salaryMonth: 'Asar 2083',
        entryType: 'ADVANCE',
        voucherNumber: advVoucher,
        description: `Festival / medical salary advance`,
        monthlySalarySnapshot: monthlySalary,
        advanceAmount: s.advanceAmount,
        debit: s.advanceAmount,
        credit: 0,
        paymentMethod: 'Cash',
        accountId: 'acc-1001',
        referenceNo: 'ADV-2083-01',
        remarks: 'Adjustable in next month payroll',
        journalEntryId: jeAdv.id,
        createdBy: adminName,
      });
    }
  });

  // Assign class teachers
  classes.forEach((cls, idx) => {
    cls.sections[0].classTeacherId = `stf-${(idx % 8) + 1}`;
  });

  // 4. Subjects for ALL 13 classes
  const coreSubjects = [
    { name: 'English', code: 'ENG', teacherId: 'stf-2', theory: 75, practical: 25 },
    { name: 'Nepali', code: 'NEP', teacherId: 'stf-6', theory: 75, practical: 25 },
    { name: 'Mathematics', code: 'MATH', teacherId: 'stf-1', theory: 75, practical: 25 },
    { name: 'Science', code: 'SCI', teacherId: 'stf-3', theory: 75, practical: 25 },
    { name: 'Social Studies', code: 'SOC', teacherId: 'stf-5', theory: 75, practical: 25 },
    { name: 'Computer Science', code: 'COMP', teacherId: 'stf-4', theory: 50, practical: 50 },
  ];
  const prePrimarySubjects = [
    { name: 'English', code: 'ENG', teacherId: 'stf-7', theory: 60, practical: 40 },
    { name: 'Nepali', code: 'NEP', teacherId: 'stf-7', theory: 60, practical: 40 },
    { name: 'Mathematics', code: 'MATH', teacherId: 'stf-8', theory: 60, practical: 40 },
    { name: 'Drawing & Activity', code: 'ART', teacherId: 'stf-7', theory: 40, practical: 60 },
  ];

  const subjectsByClass: Record<string, Subject[]> = {};
  for (const spec of CLASS_SPECS) {
    const defs = spec.order <= 3 ? prePrimarySubjects : coreSubjects;
    subjectsByClass[spec.id] = [];
    for (const def of defs) {
      const sub: Subject = {
        id: `sub-${spec.code.toLowerCase()}-${def.code.toLowerCase()}`,
        classId: spec.id,
        name: def.name,
        code: `${def.code}-${spec.code}`,
        subjectType: def.code === 'COMP' || def.code === 'ART' ? 'Optional' : 'Core',
        fullMarks: 100,
        passMarks: 35,
        theoryMarks: def.theory,
        practicalMarks: def.practical,
        teacherId: def.teacherId,
      };
      db.subjects.push(sub);
      subjectsByClass[spec.id].push(sub);
    }
  }

  // 5. Timetable & Homework
  const days = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday'];
  ['cls-8', 'cls-10'].forEach((cid, cIdx) => {
    days.forEach((day, dIdx) => {
      const sub1 = subjectsByClass[cid][dIdx % 6];
      const sub2 = subjectsByClass[cid][(dIdx + 1) % 6];
      db.timetable.push(
        { id: uuid(), classId: cid, sectionId: `${cid}-sec-a`, day, period: 1, startTime: '10:00', endTime: '10:45', subjectId: sub1.id, teacherId: sub1.teacherId || 'stf-1', room: `Room ${201 + cIdx}` },
        { id: uuid(), classId: cid, sectionId: `${cid}-sec-a`, day, period: 2, startTime: '10:45', endTime: '11:30', subjectId: sub2.id, teacherId: sub2.teacherId || 'stf-2', room: `Room ${201 + cIdx}` },
      );
    });
  });

  db.homework.push(
    {
      id: uuid(),
      classId: 'cls-8',
      subjectId: 'sub-g8-math',
      title: 'Algebra Exercise 4.2 (Q1 – Q10)',
      description: 'Solve all linear equation word problems neatly in your homework notebook.',
      dueDateAd: addDaysAd(todayAd, 3),
      dueDateBs: todayBs,
      teacherId: 'stf-1',
      createdAt: now,
    },
    {
      id: uuid(),
      classId: 'cls-10',
      subjectId: 'sub-g10-sci',
      title: 'Force & Gravitation Lab Report',
      description: 'Write observations and conclusion from the pendulum experiment.',
      dueDateAd: addDaysAd(todayAd, 5),
      dueDateBs: todayBs,
      teacherId: 'stf-3',
      createdAt: now,
    },
  );

  // 6. Generate EXACTLY 250 Students across ALL 13 classes
  const allStudentsDraft: Array<{
    id: string;
    spec: ClassSpec;
    roll: number;
    sectionId: string;
    fullName: string;
    surname: string;
    gender: 'Male' | 'Female';
    fatherName: string;
    motherName: string;
    guardianName: string;
    guardianPhone: string;
    address: string;
    blood: string;
    dobBs: string;
    dobAd: string;
    prevDue: number;
    discount: number;
    paid: number;
    payMethod: 'Cash' | 'Bank Transfer' | 'Online';
    dealAmount?: number;
    familyId?: string;
  }> = [];

  let stuGlobalIndex = 0;
  for (const spec of CLASS_SPECS) {
    for (let roll = 1; roll <= spec.count; roll++) {
      stuGlobalIndex++;
      const id = `stu-${stuGlobalIndex}`;
      const isFemale = stuGlobalIndex % 2 === 0;
      const firstPool = isFemale ? FEMALE_FIRST_NAMES : MALE_FIRST_NAMES;
      const firstName = firstPool[(stuGlobalIndex * 3 + spec.order) % firstPool.length];
      const surname = SURNAMES[(stuGlobalIndex * 7 + spec.order * 2) % SURNAMES.length];
      const fullName = `${firstName} ${surname}`;
      const fatherFirst = FATHER_FIRST_NAMES[(stuGlobalIndex * 5) % FATHER_FIRST_NAMES.length];
      const motherFirst = MOTHER_FIRST_NAMES[(stuGlobalIndex * 3 + 4) % MOTHER_FIRST_NAMES.length];
      const phone = `98${String(41000000 + stuGlobalIndex * 137).slice(0, 8)}`;
      const address = LOCAL_TOWNS[(stuGlobalIndex + spec.order) % LOCAL_TOWNS.length];
      const blood = BLOOD_GROUPS[stuGlobalIndex % BLOOD_GROUPS.length];
      const birthBsYear = bsYearNum - spec.birthBaseOffset;
      const birthAdYear = currentAdYear - spec.birthBaseOffset;
      const mm = String(((stuGlobalIndex * 3) % 12) + 1).padStart(2, '0');
      const dd = String(((stuGlobalIndex * 5) % 27) + 1).padStart(2, '0');
      const hasTwoSections = spec.order >= 11;
      const sectionId = hasTwoSections && roll > 10 ? `${spec.id}-sec-b` : `${spec.id}-sec-a`;

      // Realistic financial spread across students
      const r = rng();
      const prevDue = r < 0.14 ? (1000 + Math.floor(rng() * 3) * 1000) : 0; // ~14% carry previous due
      const discount = r > 0.78 ? (1000 + Math.floor(rng() * 3) * 500) : 0; // ~22% have concession
      const netAnnual = Math.max(0, spec.annualFee - discount);
      let paid = 0;
      const pr = rng();
      if (pr < 0.25) {
        paid = netAnnual; // Fully Paid (25%)
      } else if (pr < 0.55) {
        paid = Math.round((netAnnual * 0.5) / 500) * 500; // Half Paid (30%)
      } else if (pr < 0.85) {
        paid = Math.round((netAnnual * 0.25) / 500) * 500; // First term paid (30%)
      } else {
        paid = 0; // Unpaid (15%)
      }
      paid = Math.min(netAnnual, Math.max(0, paid));
      const payMethod: 'Cash' | 'Bank Transfer' | 'Online' =
        stuGlobalIndex % 3 === 0 ? 'Bank Transfer' : stuGlobalIndex % 3 === 1 ? 'Cash' : 'Online';

      allStudentsDraft.push({
        id,
        spec,
        roll,
        sectionId,
        fullName,
        surname,
        gender: isFemale ? 'Female' : 'Male',
        fatherName: `${fatherFirst} ${surname}`,
        motherName: `${motherFirst} ${surname}`,
        guardianName: `${fatherFirst} ${surname}`,
        guardianPhone: phone,
        address,
        blood,
        dobBs: `${birthBsYear}-${mm}-${dd}`,
        dobAd: `${birthAdYear}-${mm}-${dd}`,
        prevDue,
        discount,
        paid,
        payMethod,
        dealAmount: roll === 1 ? netAnnual : undefined,
      });
    }
  }

  // Group 15 realistic multi-child Family Accounts (2–3 siblings each across different classes)
  const familyConfigs = [
    { id: 'fam-1', parentName: 'Prakash Sharma', surname: 'Sharma', phone: '9852011223', address: 'Inaruwa-1, Sunsari', indices: [0, 79, 136] }, // Nursery, G2, G5
    { id: 'fam-2', parentName: 'Maya Gurung', surname: 'Gurung', phone: '9841223344', address: 'Itahari-4, Sunsari', indices: [20, 155, 231] }, // LKG, G6, G10
    { id: 'fam-3', parentName: 'Dipendra Tharu', surname: 'Tharu', phone: '9804334455', address: 'Koshi Rural-2, Sunsari', indices: [40, 174, 232] }, // UKG, G7, G10
    { id: 'fam-4', parentName: 'Nabin Poudel', surname: 'Poudel', phone: '9815445566', address: 'Duhabi-3, Sunsari', indices: [60, 117, 193] },
    { id: 'fam-5', parentName: 'Raju Karki', surname: 'Karki', phone: '9860556677', address: 'Inaruwa-5, Sunsari', indices: [2, 98, 212] },
    { id: 'fam-6', parentName: 'Keshab Bhandari', surname: 'Bhandari', phone: '9842667788', address: 'Harinagar-1, Sunsari', indices: [22, 119] },
    { id: 'fam-7', parentName: 'Narayan Adhikari', surname: 'Adhikari', phone: '9842778899', address: 'Inaruwa-3, Sunsari', indices: [42, 138] },
    { id: 'fam-8', parentName: 'Gopal Koirala', surname: 'Koirala', phone: '9852889900', address: 'Itahari-2, Sunsari', indices: [62, 157] },
    { id: 'fam-9', parentName: 'Suresh Thapa', surname: 'Thapa', phone: '9841990011', address: 'Ramdhuni-5, Sunsari', indices: [4, 176] },
    { id: 'fam-10', parentName: 'Binod Rai', surname: 'Rai', phone: '9804112200', address: 'Barahakshetra-4, Sunsari', indices: [24, 195] },
    { id: 'fam-11', parentName: 'Pramod Limbu', surname: 'Limbu', phone: '9815223300', address: 'Bhokraha-2, Sunsari', indices: [44, 214] },
    { id: 'fam-12', parentName: 'Mahesh Magar', surname: 'Magar', phone: '9860334400', address: 'Duhabi-3, Sunsari', indices: [64, 234] },
    { id: 'fam-13', parentName: 'Devendra Shrestha', surname: 'Shrestha', phone: '9842445500', address: 'Inaruwa-1, Sunsari', indices: [6, 100, 196] },
    { id: 'fam-14', parentName: 'Govinda Chaudhary', surname: 'Chaudhary', phone: '9852556600', address: 'Koshi Rural-1, Sunsari', indices: [26, 140] },
    { id: 'fam-15', parentName: 'Krishna Ghimire', surname: 'Ghimire', phone: '9841667700', address: 'Itahari-4, Sunsari', indices: [46, 159] },
  ];

  db.families = familyConfigs.map((fc) => {
    const studentIds = fc.indices.map((idx) => allStudentsDraft[idx].id);
    fc.indices.forEach((idx, pos) => {
      const s = allStudentsDraft[idx];
      const existingFirst = s.fullName.split(' ')[0];
      s.fullName = `${existingFirst} ${fc.surname}`;
      s.surname = fc.surname;
      s.fatherName = fc.parentName;
      s.guardianName = fc.parentName;
      s.guardianPhone = fc.phone;
      s.address = fc.address;
      s.familyId = fc.id;
      if (pos === 0) s.discount = Math.max(s.discount, 1500);
    });
    return {
      id: fc.id,
      familyCode: nextDocNumber(db, 'FAM'),
      parentName: fc.parentName,
      contactNumber: fc.phone,
      email: `${fc.surname.toLowerCase()}.family@example.com`,
      address: fc.address,
      studentIds,
      notes: `${studentIds.length} siblings linked under one family account.`,
      createdAt: now,
      updatedAt: now,
    };
  });

  // Insert all 250 students + fee plans + invoices + payments + ledger entries + GL journals
  allStudentsDraft.forEach((s, idx) => {
    const fam = s.familyId ? db.families?.find((f) => f.id === s.familyId) : undefined;
    const siblingIds = fam ? fam.studentIds.filter((id) => id !== s.id) : [];
    const studentCode = nextDocNumber(db, 'STU');
    const admissionNo = nextDocNumber(db, 'ADM');
    const netAnnual = Math.max(0, s.spec.annualFee - s.discount);
    const paid = Math.min(netAnnual, s.paid);

    const st: Student = {
      id: s.id,
      studentCode,
      admissionNumber: admissionNo,
      rollNumber: s.roll,
      fullName: s.fullName,
      gender: s.gender,
      dobAd: s.dobAd,
      dobBs: s.dobBs,
      bloodGroup: s.blood,
      nationality: 'Nepali',
      religion: 'Hindu',
      photoUrl: '',
      province: 'Koshi Province',
      district: 'Sunsari',
      municipality: s.address.split(',')[0],
      wardNumber: '1',
      address: s.address,
      fatherName: s.fatherName,
      motherName: s.motherName,
      guardianName: s.guardianName,
      guardianPhone: s.guardianPhone,
      guardianEmail: '',
      guardianRelation: 'Parent',
      emergencyContact: s.guardianPhone,
      previousSchool: '',
      admissionDateAd: `${currentAdYear}-04-16`,
      admissionDateBs: `${bsYearNum}-01-03`,
      academicYearId: 'ay-current',
      classId: s.spec.id,
      sectionId: s.sectionId,
      status: 'Active',
      siblingIds,
      siblingRelationNote: siblingIds.length ? 'Linked sibling family account' : '',
      yearlyGuardianDeal: s.dealAmount
        ? {
            academicYear: `${bsYearNum}/${bsYearNum + 1}`,
            agreedAmount: netAnnual,
            notes: 'Agreed annual fee payable across 4 examinations',
            examMilestones: { firstTermPct: 25, secondTermPct: 50, thirdTermPct: 75, finalPct: 100 },
            updatedAt: now,
          }
        : undefined,
      disciplineNotes: [],
      createdAt: now,
      updatedAt: now,
    };
    db.students.push(st);

    // Annual Fee Plan (auto-split across 4 exams)
    const rawInstallments = generateExamInstallments(s.spec.annualFee, s.discount, 0, currExamConfigs);
    const updatedInstallments = applyPaidToInstallments(rawInstallments, paid);
    db.studentFeePlans!.push({
      id: uuid(),
      studentId: s.id,
      academicYearId: 'ay-current',
      annualTotalFee: s.spec.annualFee,
      previousYearDue: s.prevDue,
      discount: s.discount,
      adjustmentAmount: 0,
      adjustmentNote: s.discount > 0 ? 'Sibling / Merit Concession' : '',
      installments: updatedInstallments,
      createdAt: now,
      updatedAt: now,
    });

    // Separate Previous Year Due
    if (s.prevDue > 0) {
      const prevInvNo = nextDocNumber(db, 'PRV');
      const jePrev = postJournalEntry(db, {
        voucherType: 'Journal',
        description: `Previous year due carried forward — ${s.fullName}`,
        referenceModule: 'fees',
        referenceId: s.id,
        entryDateAd: addDaysAd(todayAd, -80),
        createdBy: adminName,
        lines: [
          { accountId: 'acc-1100', debit: s.prevDue, credit: 0, memo: `Prev due ${s.fullName}` },
          { accountId: 'acc-3001', debit: 0, credit: s.prevDue, memo: 'Opening receivable balance' },
        ],
      });
      appendStudentLedgerEntry(db, {
        dateAd: addDaysAd(todayAd, -80),
        dateBs: `${bsYearNum}-01-01`,
        invoiceNumber: prevInvNo,
        studentId: s.id,
        academicYearId: 'ay-prev',
        particulars: `Previous Academic Year (${prevBsYearNum}/${bsYearNum}) Balance Due`,
        entryType: 'PREVIOUS_DUE',
        debit: s.prevDue,
        credit: 0,
        referenceNo: prevInvNo,
        sourceId: jePrev.id,
        createdBy: adminName,
      });
    }

    // Current Year Invoice
    const invNo = nextDocNumber(db, 'INV');
    const tuitionPart = Math.round(s.spec.annualFee * 0.7);
    const examPart = Math.round(s.spec.annualFee * 0.15);
    const otherPart = s.spec.annualFee - tuitionPart - examPart;
    const invId = uuid();
    const issueOffset = -60 + (idx % 30);
    const jeInv = postJournalEntry(db, {
      voucherType: 'Journal',
      description: `Fee invoice ${invNo} — ${s.fullName}`,
      referenceModule: 'fees',
      referenceId: invId,
      entryDateAd: addDaysAd(todayAd, issueOffset),
      createdBy: adminName,
      lines: [
        { accountId: 'acc-1100', debit: netAnnual, credit: 0, memo: `Receivable ${s.fullName}` },
        ...(s.discount > 0
          ? [{ accountId: 'acc-5050', debit: s.discount, credit: 0, memo: 'Concession / Discount' }]
          : []),
        { accountId: 'acc-4001', debit: 0, credit: s.spec.annualFee, memo: 'Annual fee income' },
      ],
    });
    db.feeInvoices.push({
      id: invId,
      invoiceNumber: invNo,
      studentId: s.id,
      academicYearId: 'ay-current',
      classId: s.spec.id,
      billingPeriod: `Annual Session ${bsYearNum}/${bsYearNum + 1}`,
      idempotencyKey: `demo-inv-${s.id}`,
      issueDateAd: addDaysAd(todayAd, issueOffset),
      issueDateBs: `${bsYearNum}-01-10`,
      dueDateAd: addDaysAd(todayAd, 15),
      dueDateBs: `${bsYearNum}-04-15`,
      items: [
        { categoryId: 'fcat-tuition', name: `Annual Tuition & Academic Fee (${bsYearNum}/${bsYearNum + 1})`, amount: tuitionPart },
        { categoryId: 'fcat-exam', name: 'Terminal Examination Fee (All 4 Exams)', amount: examPart },
        { categoryId: 'fcat-annual', name: 'Annual & Lab / Computer Fee', amount: otherPart },
      ],
      subtotal: s.spec.annualFee,
      discount: s.discount,
      fine: 0,
      totalAmount: netAnnual,
      paidAmount: paid,
      status: paid >= netAnnual ? 'Paid' : paid > 0 ? 'Partial' : 'Unpaid',
      journalEntryId: jeInv.id,
      createdAt: now,
    });
    appendStudentLedgerEntry(db, {
      dateAd: addDaysAd(todayAd, issueOffset),
      dateBs: `${bsYearNum}-01-10`,
      invoiceNumber: invNo,
      studentId: s.id,
      academicYearId: 'ay-current',
      examinationId: 'ec-curr-1',
      examName: 'First Terminal Examination',
      particulars: `Annual Tuition & Academic Fee (${bsYearNum}/${bsYearNum + 1})`,
      entryType: 'FEE_CHARGE',
      debit: s.spec.annualFee,
      credit: 0,
      sourceId: invId,
      createdBy: adminName,
    });
    if (s.discount > 0) {
      appendStudentLedgerEntry(db, {
        dateAd: addDaysAd(todayAd, issueOffset),
        dateBs: `${bsYearNum}-01-10`,
        invoiceNumber: invNo,
        studentId: s.id,
        academicYearId: 'ay-current',
        particulars: 'Authorized Sibling / Merit Fee Discount',
        entryType: 'DISCOUNT',
        debit: 0,
        credit: s.discount,
        sourceId: invId,
        createdBy: adminName,
      });
    }

    // Fee Payment
    if (paid > 0) {
      const payId = uuid();
      const rcptNo = nextDocNumber(db, 'RCPT');
      const isCash = s.payMethod === 'Cash';
      const accId = isCash ? 'acc-1001' : 'acc-1010';
      // Mark first 10 payments as today's collection so dashboard shows active daily intake
      const payDateAd = idx < 10 ? todayAd : addDaysAd(todayAd, -1 * ((idx % 28) + 1));
      const jePay = postJournalEntry(db, {
        voucherType: 'Receipt',
        description: `Fee payment ${rcptNo} — ${s.fullName}`,
        referenceModule: 'fees',
        referenceId: payId,
        entryDateAd: payDateAd,
        createdBy: adminName,
        lines: [
          { accountId: accId, debit: paid, credit: 0, memo: `${s.payMethod} — ${rcptNo}` },
          { accountId: 'acc-1100', debit: 0, credit: paid, memo: `Fee received — ${s.fullName}` },
        ],
      });
      db.feePayments.push({
        id: payId,
        receiptNumber: rcptNo,
        studentId: s.id,
        academicYearId: 'ay-current',
        examinationId: 'ec-curr-1',
        examName: 'First Terminal Examination',
        familyId: s.familyId,
        invoiceIds: [invId],
        amount: paid,
        discount: 0,
        paymentMethod: s.payMethod,
        accountId: accId,
        paymentDateAd: payDateAd,
        paymentDateBs: adToBs(payDateAd),
        isAdvance: false,
        idempotencyKey: `demo-pay-${s.id}`,
        referenceNo: isCash ? '' : `REF-${83000 + idx}`,
        remarks: idx < 10 ? 'Received at counter (Today)' : 'First Terminal installment payment',
        receivedBy: adminName,
        journalEntryId: jePay.id,
        createdAt: now,
      });
      appendStudentLedgerEntry(db, {
        dateAd: payDateAd,
        dateBs: adToBs(payDateAd),
        invoiceNumber: rcptNo,
        studentId: s.id,
        academicYearId: 'ay-current',
        examinationId: 'ec-curr-1',
        examName: 'First Terminal Examination',
        particulars: `Fee Payment Received (${s.payMethod})`,
        entryType: 'PAYMENT',
        debit: 0,
        credit: paid,
        paymentMethod: s.payMethod,
        referenceNo: isCash ? rcptNo : `REF-${83000 + idx}`,
        sourceId: payId,
        createdBy: adminName,
      });
    }
  });

  // 7. Other School Income
  const incomeSeeds = [
    { title: 'School Hall Rental', category: 'Facility Rent', amount: 25000, receivedFrom: 'Inaruwa Youth Club', method: 'Bank Transfer' as const, accId: 'acc-1010', crAcc: 'acc-4020' },
    { title: 'Annual Alumni Scholarship Grant', category: 'Donation / Grant', amount: 50000, receivedFrom: 'Alumni Association', method: 'Bank Transfer' as const, accId: 'acc-1010', crAcc: 'acc-4030' },
    { title: 'Admission Forms & Prospectus Sales', category: 'Form Sales', amount: 18500, receivedFrom: 'New Applicants', method: 'Cash' as const, accId: 'acc-1001', crAcc: 'acc-4010' },
  ];
  incomeSeeds.forEach((inc, i) => {
    const incNo = nextDocNumber(db, 'INC');
    const incId = uuid();
    const dateAd = addDaysAd(todayAd, -18 + i * 5);
    const je = postJournalEntry(db, {
      voucherType: 'Receipt',
      description: `Other income (${incNo}): ${inc.title}`,
      referenceModule: 'accounting',
      referenceId: incId,
      entryDateAd: dateAd,
      createdBy: adminName,
      lines: [
        { accountId: inc.accId, debit: inc.amount, credit: 0, memo: inc.title },
        { accountId: inc.crAcc, debit: 0, credit: inc.amount, memo: inc.receivedFrom },
      ],
    });
    db.otherIncomes!.push({
      id: incId,
      incomeNumber: incNo,
      title: inc.title,
      category: inc.category,
      amount: inc.amount,
      incomeDateAd: dateAd,
      incomeDateBs: adToBs(dateAd),
      receivedFrom: inc.receivedFrom,
      paymentMethod: inc.method,
      accountId: inc.accId,
      referenceNo: `INC-REF-${i + 1}`,
      description: inc.title,
      journalEntryId: je.id,
      createdBy: adminName,
      createdAt: now,
    });
  });

  // 8. Expenses
  const expenseSeeds = [
    { title: 'Electricity & Fiber Internet Bill', category: 'Electricity / Internet', amount: 22400, vendor: 'NEA & WorldLink', method: 'Bank Transfer' as const, accId: 'acc-1010', bill: 'NEA-8304' },
    { title: 'Exam Question Paper Printing', category: 'Stationery & Printing', amount: 18800, vendor: 'Sunsari Press', method: 'Cash' as const, accId: 'acc-1001', bill: 'SP-221' },
    { title: 'School Bus Diesel & Servicing', category: 'Transport & Fuel', amount: 34500, vendor: 'Koshi Fuel Station', method: 'Bank Transfer' as const, accId: 'acc-1010', bill: 'KFS-901' },
    { title: 'Classroom Desks & Maintenance', category: 'Maintenance', amount: 14200, vendor: 'Local Traders', method: 'Cash' as const, accId: 'acc-1001', bill: 'LT-044' },
  ];
  expenseSeeds.forEach((ex, i) => {
    const expNo = nextDocNumber(db, 'EXP');
    const expId = uuid();
    const dateAd = addDaysAd(todayAd, -15 + i * 4);
    const drAcc = mapExpenseCategoryToAccountId(ex.category);
    const je = postJournalEntry(db, {
      voucherType: 'Payment',
      description: `Expense (${expNo}): ${ex.title}`,
      referenceModule: 'expenses',
      referenceId: expId,
      entryDateAd: dateAd,
      createdBy: adminName,
      lines: [
        { accountId: drAcc, debit: ex.amount, credit: 0, memo: ex.title },
        { accountId: ex.accId, debit: 0, credit: ex.amount, memo: ex.vendor },
      ],
    });
    db.expenses.push({
      id: expId,
      expenseNumber: expNo,
      title: ex.title,
      category: ex.category,
      amount: ex.amount,
      expenseDateAd: dateAd,
      expenseDateBs: adToBs(dateAd),
      vendor: ex.vendor,
      paymentMethod: ex.method,
      paymentAccountId: ex.accId,
      billNumber: ex.bill,
      receiptUrl: '',
      description: ex.title,
      approvalStatus: 'Approved',
      journalEntryId: je.id,
      createdBy: adminName,
      approvedBy: adminName,
      createdAt: now,
    });
  });

  // 9. Contra Entry: Cash Deposit to Bank
  postJournalEntry(db, {
    voucherType: 'Contra',
    description: 'Cash deposit to Primary Bank Account',
    referenceModule: 'accounting',
    referenceId: 'contra-demo-1',
    entryDateAd: addDaysAd(todayAd, -3),
    createdBy: adminName,
    lines: [
      { accountId: 'acc-1010', debit: 150000, credit: 0, memo: 'Deposited into Bank' },
      { accountId: 'acc-1001', debit: 0, credit: 150000, memo: 'Cash withdrawn for deposit' },
    ],
  });

  // 10. Examinations & Sample Marks across ALL 13 classes (top 4 students per class)
  db.examinations.push(
    {
      id: 'exam-1',
      academicYearId: 'ay-current',
      name: 'First Terminal Examination 2083',
      examType: 'First Terminal',
      startDateAd: `${currentAdYear}-07-10`,
      endDateAd: `${currentAdYear}-07-20`,
      startDateBs: `${bsYearNum}-03-26`,
      endDateBs: `${bsYearNum}-04-05`,
      classIds: CLASS_SPECS.map((c) => c.id),
      status: 'Published',
      instructions: 'Bring this Admit Card and school ID daily. Electronic devices are strictly prohibited.',
      createdAt: now,
    },
    {
      id: 'exam-2',
      academicYearId: 'ay-current',
      name: 'Second Terminal Examination 2083',
      examType: 'Second Terminal',
      startDateAd: `${currentAdYear}-10-05`,
      endDateAd: `${currentAdYear}-10-15`,
      startDateBs: `${bsYearNum}-06-19`,
      endDateBs: `${bsYearNum}-06-29`,
      classIds: CLASS_SPECS.map((c) => c.id),
      status: 'Approved',
      instructions: 'Students must enter the examination hall 15 minutes before the bell.',
      createdAt: now,
    },
  );

  for (const spec of CLASS_SPECS) {
    const clsStudents = db.students.filter((st) => st.classId === spec.id).slice(0, 5);
    const clsSubs = subjectsByClass[spec.id];
    clsStudents.forEach((st) => {
      clsSubs.forEach((sub) => {
        const th = Math.min(sub.theoryMarks, Math.round(sub.theoryMarks * (0.58 + rng() * 0.36)));
        const pr = Math.min(sub.practicalMarks, Math.round(sub.practicalMarks * (0.72 + rng() * 0.25)));
        const total = th + pr;
        db.marks.push({
          id: uuid(),
          examinationId: 'exam-1',
          studentId: st.id,
          subjectId: sub.id,
          theoryObtained: th,
          practicalObtained: pr,
          totalObtained: total,
          remarks: total >= 85 ? 'Excellent' : total >= 70 ? 'Very Good' : 'Good',
          updatedAt: now,
        });
      });
    });
  }

  // 11. Today's Attendance for ALL 250 students + 10 staff
  db.students.forEach((st, i) => {
    const status = i % 19 === 0 ? 'Absent' : i % 13 === 0 ? 'Late' : 'Present';
    db.attendance.push({
      id: uuid(),
      entityType: 'student',
      entityId: st.id,
      classId: st.classId,
      sectionId: st.sectionId,
      dateAd: todayAd,
      dateBs: todayBs,
      status,
      recordedBy: adminName,
    });
  });
  db.staff.forEach((stf) => {
    db.attendance.push({
      id: uuid(),
      entityType: stf.kind,
      entityId: stf.id,
      dateAd: todayAd,
      dateBs: todayBs,
      status: 'Present',
      recordedBy: adminName,
    });
  });

  // 12. Operations
  db.libraryBooks.push(
    { id: 'bk-1', bookCode: 'LIB-001', isbn: '978-9937-001', title: 'Seto Dharti', author: 'Amar Neupane', publisher: 'FinePrint', category: 'Literature', quantity: 12, availableCopies: 11, shelfLocation: 'A-1' },
    { id: 'bk-2', bookCode: 'LIB-002', isbn: '978-9937-002', title: 'Concepts of Physics (Vol 1)', author: 'H.C. Verma', publisher: 'Bharati Bhawan', category: 'Science', quantity: 15, availableCopies: 14, shelfLocation: 'S-3' },
    { id: 'bk-3', bookCode: 'LIB-003', isbn: '978-9937-003', title: 'Muna Madan', author: 'Laxmi Prasad Devkota', publisher: 'Sajha', category: 'Nepali', quantity: 18, availableCopies: 18, shelfLocation: 'A-2' },
  );
  db.bookIssues.push(
    { id: uuid(), bookId: 'bk-1', studentId: db.students[195].id, issueDateAd: addDaysAd(todayAd, -5), dueDateAd: addDaysAd(todayAd, 9), fineAmount: 0, status: 'Issued' },
    { id: uuid(), bookId: 'bk-2', studentId: db.students[231].id, issueDateAd: addDaysAd(todayAd, -3), dueDateAd: addDaysAd(todayAd, 11), fineAmount: 0, status: 'Issued' },
  );

  db.transportRoutes.push(
    {
      id: 'tr-1',
      routeName: 'Inaruwa – Duhabi Route A',
      vehicleNumber: 'Ko 1 Ka 4582',
      vehicleType: 'School Bus (32 Seater)',
      driverName: 'Prem Narayan Chaudhary',
      driverPhone: '9807112233',
      monthlyFee: 1200,
      stops: ['Inaruwa Chowk', 'Babiya', 'Duhabi Bazar'],
      assignedStudentIds: db.students.slice(0, 28).map((s) => s.id),
    },
    {
      id: 'tr-2',
      routeName: 'Itahari – Koshi Route B',
      vehicleNumber: 'Ko 1 Ka 7821',
      vehicleType: 'School Bus (28 Seater)',
      driverName: 'Santosh Rai',
      driverPhone: '9816223344',
      monthlyFee: 1400,
      stops: ['Itahari Chowk', 'Titariya', 'Koshi Campus'],
      assignedStudentIds: db.students.slice(28, 52).map((s) => s.id),
    },
  );

  db.inventoryItems.push(
    { id: 'inv-1', itemCode: 'ITM-001', name: 'A4 Printing Paper (Rim)', category: 'Stationery', unit: 'Rim', quantity: 36, minStock: 10, unitPrice: 650, location: 'Store Room' },
    { id: 'inv-2', itemCode: 'ITM-002', name: 'Whiteboard Marker (Box)', category: 'Stationery', unit: 'Box', quantity: 4, minStock: 6, unitPrice: 480, location: 'Office Shelf' },
    { id: 'inv-3', itemCode: 'ITM-003', name: 'Student Dual Desk', category: 'Furniture', unit: 'Set', quantity: 130, minStock: 10, unitPrice: 5200, location: 'Classrooms' },
    { id: 'inv-4', itemCode: 'ITM-004', name: 'Desktop Computer', category: 'IT Equipment', unit: 'Unit', quantity: 18, minStock: 2, unitPrice: 42000, location: 'Computer Lab' },
  );
  db.stockLogs.push({
    id: uuid(),
    itemId: 'inv-1',
    kind: 'IN',
    quantity: 36,
    reason: 'Opening stationery stock',
    dateBs: todayBs,
    recordedBy: adminName,
    createdAt: now,
  });

  db.suppliers.push(
    { id: 'sup-1', supplierCode: 'SUP-001', name: 'Sunsari Stationers & Press', contact: '9842099887', address: 'Inaruwa Main Road', panNumber: '302445112', category: 'Stationery & Print', openingBalance: 0 },
    { id: 'sup-2', supplierCode: 'SUP-002', name: 'Koshi Computer Hub', contact: '9852077665', address: 'Itahari Chowk', panNumber: '601998223', category: 'IT Equipment', openingBalance: 0 },
  );

  db.assets.push(
    { id: 'ast-1', assetCode: 'AST-001', name: 'School Bus (Ko 1 Ka 4582)', category: 'Vehicle', purchaseDateBs: '2080-02-15', cost: 2850000, depreciationRate: 15, location: 'School Garage', status: 'Active' },
    { id: 'ast-2', assetCode: 'AST-002', name: 'Computer Lab Workstations (18x)', category: 'IT Equipment', purchaseDateBs: '2081-04-10', cost: 756000, depreciationRate: 20, location: 'Computer Lab', status: 'Active' },
  );

  db.certificates.push(
    {
      id: uuid(),
      certificateNumber: nextDocNumber(db, 'CERT'),
      certificateType: 'Bonafide',
      studentId: db.students[193].id,
      issueDateAd: addDaysAd(todayAd, -10),
      issueDateBs: adToBs(addDaysAd(todayAd, -10)),
      status: 'Issued',
      isDuplicate: false,
      payload: { remarks: 'Bonafide student of Grade 8 with excellent attendance and conduct.' },
      createdBy: adminName,
      createdAt: now,
    },
    {
      id: uuid(),
      certificateNumber: nextDocNumber(db, 'CERT'),
      certificateType: 'Character',
      studentId: db.students[231].id,
      issueDateAd: addDaysAd(todayAd, -4),
      issueDateBs: adToBs(addDaysAd(todayAd, -4)),
      status: 'Issued',
      isDuplicate: false,
      payload: { remarks: 'Consistently polite, disciplined, and top performer in Grade 10.' },
      createdBy: adminName,
      createdAt: now,
    },
  );

  db.leaves.push({
    id: uuid(),
    staffId: 'stf-2',
    staffName: 'Sita Devi Koirala',
    fromDateAd: addDaysAd(todayAd, 4),
    toDateAd: addDaysAd(todayAd, 5),
    fromDateBs: adToBs(addDaysAd(todayAd, 4)),
    toDateBs: adToBs(addDaysAd(todayAd, 5)),
    reason: 'Family function out of town',
    status: 'Pending',
    createdAt: now,
  });

  db.notices.push(
    {
      id: uuid(),
      title: 'Second Terminal Examination Notice',
      body: 'Second Terminal Examination for Nursery–Grade 10 begins shortly. Parents are kindly requested to clear outstanding terminal fee installments before Admit Card distribution.',
      audience: 'Parents',
      publishDateAd: addDaysAd(todayAd, -2),
      publishDateBs: adToBs(addDaysAd(todayAd, -2)),
      expiresAt: addDaysAd(todayAd, 20),
      isPinned: true,
      createdBy: adminName,
      createdAt: now,
    },
    {
      id: uuid(),
      title: 'Parents–Teachers Interaction Day',
      body: 'First Terminal progress cards and student fee ledgers will be reviewed with guardians this Friday from 11:00 AM to 3:00 PM.',
      audience: 'All',
      publishDateAd: addDaysAd(todayAd, -6),
      publishDateBs: adToBs(addDaysAd(todayAd, -6)),
      expiresAt: addDaysAd(todayAd, 14),
      isPinned: false,
      createdBy: adminName,
      createdAt: now,
    },
  );

  recordAudit(
    db,
    adminPublic,
    'settings',
    'reset_demo_data',
    'schoolos-store',
    `Cleared previous data and loaded 250 students across all ${classes.length} classes (Nursery–Grade 10), ${db.families.length} families, ${db.staff.length} staff, balanced accounting & exam results.`,
  );

  return db;
}

// Allow direct execution via `tsx server/seedDemo.ts`
const isDirectRun = process.argv[1]?.includes('seedDemo');
if (isDirectRun) {
  const dataDir = path.resolve(process.cwd(), 'data');
  const storePath = path.resolve(dataDir, 'schoolos-store.json');
  let existing: Partial<SchoolDatabase> = {};
  if (fs.existsSync(storePath)) {
    existing = JSON.parse(fs.readFileSync(storePath, 'utf8')) as Partial<SchoolDatabase>;
  }
  const fresh = buildDemoDatabase(existing);
  if (!fs.existsSync(dataDir)) fs.mkdirSync(dataDir, { recursive: true });
  const tmpPath = `${storePath}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(fresh, null, 2), 'utf8');
  fs.renameSync(tmpPath, storePath);

  const totalDr = fresh.journalEntries.reduce((s, j) => s + j.lines.reduce((x, l) => x + l.debit, 0), 0);
  const totalCr = fresh.journalEntries.reduce((s, j) => s + j.lines.reduce((x, l) => x + l.credit, 0), 0);
  const perClass = fresh.classes.map((c) => `${c.name}: ${fresh.students.filter((s) => s.classId === c.id).length}`);
  console.log('Demo seed complete:', {
    classes: fresh.classes.length,
    totalStudents: fresh.students.length,
    perClass,
    families: fresh.families?.length || 0,
    staff: fresh.staff.length,
    invoices: fresh.feeInvoices.length,
    payments: fresh.feePayments.length,
    studentLedger: fresh.studentLedger?.length || 0,
    teacherSalaryLedger: fresh.teacherSalaryLedger?.length || 0,
    journalEntries: fresh.journalEntries.length,
    totalDr,
    totalCr,
    balanced: Math.abs(totalDr - totalCr) < 0.01,
    usersPreserved: fresh.users.length,
  });
}
