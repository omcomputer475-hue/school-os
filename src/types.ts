export type ModuleId =
  | 'dashboard'
  | 'students'
  | 'admissions'
  | 'families'
  | 'teachers'
  | 'staff'
  | 'academics'
  | 'attendance'
  | 'timetable'
  | 'examinations'
  | 'results'
  | 'quickbill'
  | 'termbills'
  | 'fees'
  | 'expenses'
  | 'accounting'
  | 'payroll'
  | 'library'
  | 'transport'
  | 'inventory'
  | 'documents'
  | 'certificates'
  | 'communication'
  | 'reports'
  | 'users'
  | 'settings'
  | 'audit';

export interface PrintDocumentRequest {
  type:
    | 'invoice'
    | 'dual_invoice_landscape'
    | 'term_bill'
    | 'term_bill_bulk'
    | 'all_terms_bill'
    | 'receipt'
    | 'statement'
    | 'student_ledger'
    | 'expense_voucher'
    | 'journal_voucher'
    | 'payslip'
    | 'salary_voucher'
    | 'teacher_salary_ledger'
    | 'cash_book'
    | 'annual_financial_summary'
    | 'id_card'
    | 'id_cards_bulk'
    | 'admit_card'
    | 'admit_cards_bulk'
    | 'marksheet'
    | 'marksheets_bulk'
    | 'tc'
    | 'certificate'
    | 'trial_balance'
    | 'income_statement'
    | 'balance_sheet';
  id?: string;
  studentId?: string;
  studentId2?: string;
  studentIds?: string[];
  invoiceId2?: string;
  staffId?: string;
  examinationId?: string;
  termLabel?: string;
  termAmount?: number;
  monthLabel?: string;
  bsYear?: number;
  bsMonth?: number;
  familyBundle?: boolean;
  academicYearId?: string;
  classId?: string;
  dateFilter?: string;
  monthFilter?: string;
  orientation?: 'portrait' | 'landscape';
}

export interface ApiSchool {
  setupCompleted: boolean;
  officialName: string;
  shortName: string;
  registrationNumber: string;
  schoolCode: string;
  panNumber: string;
  schoolType: string;
  schoolLevel: string;
  province: string;
  district: string;
  municipality: string;
  wardNumber: string;
  fullAddress: string;
  phone: string;
  altPhone: string;
  email: string;
  website: string;
  establishedDate: string;
  principalName: string;
  description: string;
  logoUrl: string;
  coverImageUrl: string;
  principalSignatureUrl: string;
  authorizedSignatureUrl: string;
  stampUrl: string;
  primaryColor: string;
  secondaryColor: string;
  headerStyle: 'classic' | 'modern' | 'minimal';
  footerText: string;
  logoPosition: 'left' | 'center';
  calendarPreference: 'BS' | 'AD';
  language: 'en' | 'ne';
  openingTime: string;
  closingTime: string;
  weeklyHolidays: string[];
  updatedAt: string;
}

export interface ApiRole {
  id: string;
  name: string;
  slug: string;
  description: string;
  isSystem: boolean;
  modules: string[];
  permissions: {
    view: boolean;
    create: boolean;
    edit: boolean;
    delete: boolean;
    approve: boolean;
    print: boolean;
    export: boolean;
    publish: boolean;
    manageSettings: boolean;
  };
}

export interface ApiUser {
  id: string;
  fullName: string;
  email: string;
  phone: string;
  roleSlug: string;
  department: string;
  linkedStudentIds: string[];
  isActive: boolean;
  hasMpin: boolean;
  lastLoginAt?: string;
  createdAt: string;
}

export interface ApiClass {
  id: string;
  name: string;
  code: string;
  order: number;
  capacity: number;
  sections: { id: string; name: string; classTeacherId?: string; capacity: number }[];
}

export interface ApiSubject {
  id: string;
  classId: string;
  name: string;
  code: string;
  subjectType: 'Core' | 'Optional' | 'Extra';
  fullMarks: number;
  passMarks: number;
  theoryMarks: number;
  practicalMarks: number;
  teacherId?: string;
}

export interface ApiStudent {
  id: string;
  studentCode: string;
  admissionNumber: string;
  rollNumber: number;
  fullName: string;
  gender: 'Male' | 'Female' | 'Other';
  dobAd: string;
  dobBs: string;
  bloodGroup: string;
  nationality: string;
  religion: string;
  photoUrl: string;
  province: string;
  district: string;
  municipality: string;
  wardNumber: string;
  address: string;
  fatherName: string;
  motherName: string;
  guardianName: string;
  guardianPhone: string;
  guardianEmail: string;
  guardianRelation: string;
  emergencyContact: string;
  previousSchool: string;
  admissionDateAd: string;
  admissionDateBs: string;
  academicYearId: string;
  classId: string;
  sectionId: string;
  status: 'Active' | 'Inactive' | 'Graduated' | 'Transferred' | 'Withdrawn' | 'Suspended';
  leavingDateAd?: string;
  leavingDateBs?: string;
  leavingReason?: string;
  siblingIds?: string[];
  siblingRelationNote?: string;
  yearlyGuardianDeal?: {
    academicYear: string;
    agreedAmount: number;
    notes: string;
    examMilestones: {
      firstTermPct: number;
      secondTermPct: number;
      thirdTermPct: number;
      finalPct: number;
    };
    updatedAt: string;
  };
  balance: number;
  createdAt: string;
  updatedAt?: string;
}

export interface ApiStaff {
  id: string;
  employeeCode: string;
  kind: 'teacher' | 'staff';
  fullName: string;
  gender: string;
  dobBs: string;
  phone: string;
  email: string;
  address: string;
  photoUrl: string;
  qualification: string;
  specialization: string;
  department: string;
  position: string;
  employmentType: string;
  joiningDateAd: string;
  joiningDateBs: string;
  basicSalary: number;
  allowances: number;
  previousSalaryDue?: number;
  openingAdvance?: number;
  status: string;
  salarySummary?: {
    monthlySalary: number;
    previousDue: number;
    totalEarned: number;
    totalPaid: number;
    totalAdvance: number;
    remainingPayable: number;
  };
}

export interface ApiLeave {
  id: string;
  staffId: string;
  staffName: string;
  fromDateAd: string;
  toDateAd: string;
  fromDateBs: string;
  toDateBs: string;
  reason: string;
  status: 'Pending' | 'Approved' | 'Rejected';
}

export interface ApiAttendance {
  id: string;
  entityType: 'student' | 'teacher' | 'staff';
  entityId: string;
  classId?: string;
  dateAd: string;
  dateBs: string;
  status: 'Present' | 'Absent' | 'Late' | 'Leave' | 'Holiday';
  remarks?: string;
  recordedBy: string;
}

export interface ApiTimetableSlot {
  id: string;
  classId: string;
  sectionId: string;
  day: string;
  period: number;
  startTime: string;
  endTime: string;
  subjectId: string;
  teacherId: string;
  room: string;
}

export interface ApiHomework {
  id: string;
  classId: string;
  subjectId: string;
  title: string;
  description: string;
  dueDateAd: string;
  dueDateBs: string;
  teacherId: string;
  createdAt: string;
}

export interface ApiExam {
  id: string;
  academicYearId: string;
  name: string;
  examType: string;
  startDateAd: string;
  endDateAd: string;
  startDateBs: string;
  endDateBs: string;
  classIds: string[];
  status: 'Draft' | 'Review' | 'Approved' | 'Published';
  instructions: string;
}

export interface ApiMark {
  id: string;
  examinationId: string;
  studentId: string;
  subjectId: string;
  theoryObtained: number;
  practicalObtained: number;
  totalObtained: number;
  remarks: string;
}

export interface ApiFeeCategory {
  id: string;
  name: string;
  frequency: 'Monthly' | 'One-Time' | 'Annual' | 'Per-Exam';
  isMandatory: boolean;
}

export interface ApiFeeStructure {
  id: string;
  academicYearId: string;
  classId: string;
  categoryId: string;
  amount: number;
  dueDay: number;
}

export interface ApiFeeInvoice {
  id: string;
  invoiceNumber: string;
  studentId: string;
  classId: string;
  billingPeriod: string;
  issueDateAd: string;
  issueDateBs: string;
  dueDateAd: string;
  dueDateBs: string;
  items: { categoryId: string; name: string; amount: number }[];
  subtotal: number;
  discount: number;
  fine: number;
  totalAmount: number;
  paidAmount: number;
  status: 'Unpaid' | 'Partial' | 'Paid' | 'Overdue';
}

export interface ApiFeePayment {
  id: string;
  receiptNumber: string;
  studentId: string;
  academicYearId?: string;
  examinationId?: string;
  examName?: string;
  familyId?: string;
  invoiceIds: string[];
  amount: number;
  discount: number;
  paymentMethod: string;
  accountId: string;
  paymentDateAd: string;
  paymentDateBs: string;
  isAdvance: boolean;
  isRefund?: boolean;
  isReversed?: boolean;
  reversalOfId?: string;
  referenceNo: string;
  remarks: string;
  receivedBy: string;
}

export interface ApiExamConfig {
  id: string;
  name: string;
  order: number;
  startDateAd: string;
  endDateAd: string;
  startDateBs: string;
  endDateBs: string;
  resultPublishDateAd?: string;
  resultPublishDateBs?: string;
  status: 'Scheduled' | 'Ongoing' | 'Completed' | 'Published';
}

export interface ApiAcademicYear {
  id: string;
  name: string;
  startDateAd?: string;
  endDateAd?: string;
  startDateBs: string;
  endDateBs: string;
  isCurrent: boolean;
  isArchived?: boolean;
  examConfigs?: ApiExamConfig[];
}

export interface ApiExamInstallment {
  id: string;
  examConfigId: string;
  examName: string;
  order: number;
  amount: number;
  paidAmount: number;
  dueDateAd?: string;
  dueDateBs?: string;
  status: 'Paid' | 'Unpaid' | 'Partial' | 'Overdue' | 'Pending';
}

export interface ApiStudentFeePlan {
  id: string;
  studentId: string;
  academicYearId: string;
  annualTotalFee: number;
  previousYearDue: number;
  discount: number;
  adjustmentAmount: number;
  adjustmentNote: string;
  installments: ApiExamInstallment[];
  createdAt: string;
  updatedAt: string;
}

export interface ApiStudentLedgerEntry {
  id: string;
  dateAd: string;
  dateBs: string;
  invoiceNumber: string;
  studentId: string;
  academicYearId: string;
  examinationId?: string;
  examName?: string;
  particulars: string;
  entryType: 'FEE_CHARGE' | 'PAYMENT' | 'DISCOUNT' | 'PREVIOUS_DUE' | 'ADVANCE' | 'ADJUSTMENT' | 'REVERSAL';
  debit: number;
  credit: number;
  balanceAfter: number;
  paymentMethod?: string;
  referenceNo?: string;
  sourceId?: string;
  isReversed?: boolean;
  reversalOfId?: string;
  createdBy: string;
  createdAt: string;
}

export interface ApiFamilyAccount {
  id: string;
  familyCode: string;
  parentName: string;
  contactNumber: string;
  email?: string;
  address: string;
  studentIds: string[];
  notes?: string;
  createdAt: string;
  updatedAt: string;
}

export interface ApiTeacherSalaryEntry {
  id: string;
  staffId: string;
  academicYearId?: string;
  entryDateAd: string;
  entryDateBs: string;
  salaryMonth: string;
  entryType: 'SALARY_EARNED' | 'SALARY_PAYMENT' | 'ADVANCE' | 'ADJUSTMENT' | 'PREVIOUS_DUE' | 'REVERSAL';
  voucherNumber?: string;
  description: string;
  monthlySalarySnapshot?: number;
  previousDueSnapshot?: number;
  advanceAmount?: number;
  adjustmentAmount?: number;
  debit: number;
  credit: number;
  payableAfter: number;
  paymentMethod?: string;
  accountId?: string;
  referenceNo?: string;
  remarks?: string;
  journalEntryId?: string;
  isReversed?: boolean;
  reversalOfId?: string;
  createdBy: string;
  createdAt: string;
}

export interface ApiOtherIncome {
  id: string;
  incomeNumber: string;
  title: string;
  category: string;
  amount: number;
  incomeDateAd: string;
  incomeDateBs: string;
  receivedFrom: string;
  paymentMethod: string;
  accountId: string;
  referenceNo: string;
  description: string;
  journalEntryId?: string;
  createdBy: string;
  createdAt: string;
}

export interface ApiAccount {
  id: string;
  code: string;
  name: string;
  accountType: 'Asset' | 'Liability' | 'Equity' | 'Income' | 'Expense';
  isCashOrBank: boolean;
  openingBalance: number;
  debit: number;
  credit: number;
  balance: number;
}

export interface ApiJournalEntry {
  id: string;
  voucherNumber: string;
  voucherType: string;
  entryDateAd: string;
  entryDateBs: string;
  description: string;
  referenceModule: string;
  referenceId: string;
  status: 'Posted' | 'Reversed';
  lines: { accountId: string; debit: number; credit: number; memo: string }[];
  createdBy: string;
  createdAt: string;
}

export interface ApiExpense {
  id: string;
  expenseNumber: string;
  title: string;
  category: string;
  amount: number;
  expenseDateAd: string;
  expenseDateBs: string;
  vendor: string;
  paymentMethod: string;
  paymentAccountId: string;
  billNumber: string;
  receiptUrl: string;
  description: string;
  approvalStatus: 'Draft' | 'Pending' | 'Approved' | 'Rejected';
  createdBy: string;
  approvedBy?: string;
}

export interface ApiSupplier {
  id: string;
  supplierCode: string;
  name: string;
  contact: string;
  address: string;
  panNumber: string;
  category: string;
  openingBalance: number;
}

export interface ApiPurchase {
  id: string;
  purchaseNumber: string;
  supplierId: string;
  dateAd: string;
  dateBs: string;
  items: { name: string; quantity: number; unitPrice: number }[];
  discount: number;
  taxAmount: number;
  totalAmount: number;
  paidAmount: number;
  status: string;
}

export interface ApiPayrollRun {
  id: string;
  payrollNumber: string;
  monthLabel: string;
  dateAd: string;
  dateBs: string;
  items: {
    staffId: string;
    staffName: string;
    employeeCode: string;
    position: string;
    basicSalary: number;
    allowances: number;
    bonus: number;
    deductions: number;
    netSalary: number;
  }[];
  totalNet: number;
  status: 'Draft' | 'Approved' | 'Paid';
}

export interface ApiAsset {
  id: string;
  assetCode: string;
  name: string;
  category: string;
  purchaseDateBs: string;
  cost: number;
  depreciationRate: number;
  location: string;
  status: string;
}

export interface ApiBudget {
  id: string;
  fiscalYear: string;
  category: string;
  accountType: 'Income' | 'Expense';
  allocatedAmount: number;
}

export interface ApiCertificate {
  id: string;
  certificateNumber: string;
  certificateType: 'TC' | 'Character' | 'Study' | 'Bonafide' | 'Achievement' | 'Participation';
  studentId: string;
  issueDateAd: string;
  issueDateBs: string;
  status: 'Draft' | 'Approved' | 'Issued' | 'Cancelled';
  isDuplicate: boolean;
  cancellationReason?: string;
  payload: Record<string, string>;
  createdBy: string;
}

export interface ApiBook {
  id: string;
  bookCode: string;
  isbn: string;
  title: string;
  author: string;
  publisher: string;
  category: string;
  quantity: number;
  availableCopies: number;
  shelfLocation: string;
}

export interface ApiBookIssue {
  id: string;
  bookId: string;
  studentId: string;
  issueDateAd: string;
  dueDateAd: string;
  returnDateAd?: string;
  fineAmount: number;
  status: 'Issued' | 'Returned';
}

export interface ApiTransportRoute {
  id: string;
  routeName: string;
  vehicleNumber: string;
  vehicleType: string;
  driverName: string;
  driverPhone: string;
  monthlyFee: number;
  stops: string[];
  assignedStudentIds: string[];
}

export interface ApiInventoryItem {
  id: string;
  itemCode: string;
  name: string;
  category: string;
  unit: string;
  quantity: number;
  minStock: number;
  unitPrice: number;
  location: string;
}

export interface ApiNotice {
  id: string;
  title: string;
  body: string;
  audience: string;
  publishDateAd: string;
  publishDateBs: string;
  expiresAt: string;
  isPinned: boolean;
  createdBy: string;
}

export interface ApiAuditLog {
  id: string;
  userId: string;
  userName: string;
  roleSlug: string;
  module: string;
  action: string;
  recordId: string;
  summary: string;
  previousValue?: string;
  updatedValue?: string;
  approvedBy?: string;
  createdAt: string;
}

export interface BootstrapData {
  school: ApiSchool;
  documentTemplate: {
    showLogo: boolean;
    showStudentPhoto: boolean;
    showQrRef: boolean;
    showNepaliSubtitle: boolean;
    defaultOrientation: 'portrait' | 'landscape';
    accentBorder: boolean;
  };
  academicYears: ApiAcademicYear[];
  classes: ApiClass[];
  subjects: ApiSubject[];
  timetable: ApiTimetableSlot[];
  homework: ApiHomework[];
  students: ApiStudent[];
  staff: ApiStaff[];
  leaves: ApiLeave[];
  attendance: ApiAttendance[];
  examinations: ApiExam[];
  marks: ApiMark[];
  feeCategories: ApiFeeCategory[];
  feeStructures: ApiFeeStructure[];
  feeInvoices: ApiFeeInvoice[];
  feePayments: ApiFeePayment[];
  studentFeePlans: ApiStudentFeePlan[];
  studentLedger: ApiStudentLedgerEntry[];
  families: ApiFamilyAccount[];
  teacherSalaryLedger: ApiTeacherSalaryEntry[];
  otherIncomes: ApiOtherIncome[];
  accounts: ApiAccount[];
  journalEntries: ApiJournalEntry[];
  expenses: ApiExpense[];
  suppliers: ApiSupplier[];
  purchases: ApiPurchase[];
  payrollRuns: ApiPayrollRun[];
  assets: ApiAsset[];
  budgets: ApiBudget[];
  certificates: ApiCertificate[];
  libraryBooks: ApiBook[];
  bookIssues: ApiBookIssue[];
  transportRoutes: ApiTransportRoute[];
  inventoryItems: ApiInventoryItem[];
  stockLogs: { id: string; itemId: string; kind: string; quantity: number; reason: string; dateBs: string; recordedBy: string }[];
  notices: ApiNotice[];
  roles: ApiRole[];
  users: ApiUser[];
  auditLogs: ApiAuditLog[];
  metrics: {
    totalStudents: number;
    activeStudents: number;
    totalTeachers: number;
    totalStaff: number;
    totalClasses: number;
    todayPresent: number;
    todayAttendanceTotal: number;
    totalBilled: number;
    totalCollected: number;
    totalOutstanding: number;
    todayCollection: number;
    totalExpenses: number;
    cashBalance: number;
    bankBalance: number;
    pendingApprovals: number;
    totalAnnualFees?: number;
    currentExamCollection?: number;
    totalSalaryPayable?: number;
    totalSalaryPaid?: number;
    totalOtherIncome?: number;
  };
  supabase: {
    configured: boolean;
    urlHost: string;
    mode?: 'postgres' | 'supabase-api' | 'local-store';
    connectionState?: 'connected' | 'fallback' | 'unconfigured';
    connectionHint?: string;
    envChecklist?: {
      hasDatabaseUrl: boolean;
      hasSupabaseUrl: boolean;
      hasSupabaseAnonKey: boolean;
      hasServiceRoleKey: boolean;
      storageModeEnv: string;
    };
  };
  backupConfig?: BackupConfig;
}

export interface BackupConfig {
  autoBackupEnabled: boolean;
  backupInterval: 'manual' | 'hourly' | 'every_6h' | 'daily' | 'weekly';
  backupTime: string;
  autoSyncToSupabase: boolean;
  keepLastBackups: number;
  lastBackupAt?: string;
  lastBackupBs?: string;
  lastBackupFile?: string;
  lastSyncAt?: string;
  lastSyncStatus?: 'idle' | 'ok' | 'skipped' | 'error';
  lastSyncMessage?: string;
}

export interface BackupSnapshotInfo {
  filename: string;
  sizeBytes: number;
  createdAt: string;
  createdBs: string;
  reason?: string;
}
