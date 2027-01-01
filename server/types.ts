export type RoleSlug =
  | 'admin'
  | 'principal'
  | 'accountant'
  | 'teacher'
  | 'class_teacher'
  | 'receptionist'
  | 'librarian'
  | 'transport_manager'
  | 'inventory_manager'
  | 'hr_manager'
  | 'auditor'
  | 'student'
  | 'parent';

export interface RoleDefinition {
  id: string;
  name: string;
  slug: RoleSlug | string;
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

export interface UserAccount {
  id: string;
  fullName: string;
  email: string;
  phone: string;
  passwordHash: string;
  mpinHash?: string;
  mpinFailedAttempts?: number;
  mpinLockedUntil?: number;
  roleSlug: string;
  department: string;
  linkedStudentIds: string[];
  isActive: boolean;
  lastLoginAt?: string;
  createdAt: string;
}

export interface PublicUser {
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

export interface SchoolProfile {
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

export interface AcademicYear {
  id: string;
  name: string;
  startDateAd: string;
  endDateAd: string;
  startDateBs: string;
  endDateBs: string;
  isCurrent: boolean;
  isArchived: boolean;
}

export interface SchoolClass {
  id: string;
  name: string;
  code: string;
  order: number;
  capacity: number;
  sections: { id: string; name: string; classTeacherId?: string; capacity: number }[];
}

export interface Subject {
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

export interface TimetableSlot {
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

export interface HomeworkItem {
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

export interface Student {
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
  disciplineNotes: { id: string; dateBs: string; note: string; recordedBy: string }[];
  createdAt: string;
  updatedAt: string;
}

export interface StaffMember {
  id: string;
  employeeCode: string;
  kind: 'teacher' | 'staff';
  fullName: string;
  gender: 'Male' | 'Female' | 'Other';
  dobBs: string;
  phone: string;
  email: string;
  address: string;
  photoUrl: string;
  qualification: string;
  specialization: string;
  department: string;
  position: string;
  employmentType: 'Full-Time' | 'Part-Time' | 'Contract';
  joiningDateAd: string;
  joiningDateBs: string;
  basicSalary: number;
  allowances: number;
  status: 'Active' | 'On Leave' | 'Resigned';
  createdAt: string;
}

export interface LeaveRequest {
  id: string;
  staffId: string;
  staffName: string;
  fromDateAd: string;
  toDateAd: string;
  fromDateBs: string;
  toDateBs: string;
  reason: string;
  status: 'Pending' | 'Approved' | 'Rejected';
  createdAt: string;
}

export interface AttendanceRecord {
  id: string;
  entityType: 'student' | 'teacher' | 'staff';
  entityId: string;
  classId?: string;
  sectionId?: string;
  dateAd: string;
  dateBs: string;
  status: 'Present' | 'Absent' | 'Late' | 'Leave' | 'Holiday';
  remarks?: string;
  recordedBy: string;
}

export interface Examination {
  id: string;
  academicYearId: string;
  name: string;
  examType: 'First Terminal' | 'Second Terminal' | 'Third Terminal' | 'Final Examination' | 'Unit Test';
  startDateAd: string;
  endDateAd: string;
  startDateBs: string;
  endDateBs: string;
  classIds: string[];
  status: 'Draft' | 'Review' | 'Approved' | 'Published';
  instructions: string;
  createdAt: string;
}

export interface MarkEntry {
  id: string;
  examinationId: string;
  studentId: string;
  subjectId: string;
  theoryObtained: number;
  practicalObtained: number;
  totalObtained: number;
  remarks: string;
  updatedAt: string;
}

export interface FeeCategory {
  id: string;
  name: string;
  frequency: 'Monthly' | 'One-Time' | 'Annual' | 'Per-Exam';
  isMandatory: boolean;
}

export interface FeeStructure {
  id: string;
  academicYearId: string;
  classId: string;
  categoryId: string;
  amount: number;
  dueDay: number;
}

export interface FeeInvoiceItem {
  categoryId: string;
  name: string;
  amount: number;
}

export interface FeeInvoice {
  id: string;
  invoiceNumber: string;
  studentId: string;
  academicYearId: string;
  classId: string;
  billingPeriod: string;
  idempotencyKey: string;
  issueDateAd: string;
  issueDateBs: string;
  dueDateAd: string;
  dueDateBs: string;
  items: FeeInvoiceItem[];
  subtotal: number;
  discount: number;
  fine: number;
  totalAmount: number;
  paidAmount: number;
  status: 'Unpaid' | 'Partial' | 'Paid' | 'Overdue';
  journalEntryId?: string;
  createdAt: string;
}

export interface FeePayment {
  id: string;
  receiptNumber: string;
  studentId: string;
  invoiceIds: string[];
  amount: number;
  discount: number;
  paymentMethod: 'Cash' | 'Bank Transfer' | 'Online' | 'Cheque';
  accountId: string;
  paymentDateAd: string;
  paymentDateBs: string;
  isAdvance: boolean;
  isRefund?: boolean;
  referenceNo: string;
  remarks: string;
  receivedBy: string;
  journalEntryId?: string;
  createdAt: string;
}

export interface Account {
  id: string;
  code: string;
  name: string;
  accountType: 'Asset' | 'Liability' | 'Equity' | 'Income' | 'Expense';
  isCashOrBank: boolean;
  openingBalance: number;
}

export interface JournalLine {
  accountId: string;
  debit: number;
  credit: number;
  memo: string;
}

export interface JournalEntry {
  id: string;
  voucherNumber: string;
  voucherType: 'Receipt' | 'Payment' | 'Journal' | 'Contra' | 'Purchase' | 'Refund' | 'Payroll';
  entryDateAd: string;
  entryDateBs: string;
  description: string;
  referenceModule: string;
  referenceId: string;
  status: 'Posted' | 'Reversed';
  reversalOfId?: string;
  lines: JournalLine[];
  createdBy: string;
  createdAt: string;
}

export interface Expense {
  id: string;
  expenseNumber: string;
  title: string;
  category: string;
  amount: number;
  expenseDateAd: string;
  expenseDateBs: string;
  vendor: string;
  paymentMethod: 'Cash' | 'Bank Transfer' | 'Cheque' | 'Online';
  paymentAccountId: string;
  billNumber: string;
  receiptUrl: string;
  description: string;
  approvalStatus: 'Draft' | 'Pending' | 'Approved' | 'Rejected';
  journalEntryId?: string;
  createdBy: string;
  approvedBy?: string;
  createdAt: string;
}

export interface Supplier {
  id: string;
  supplierCode: string;
  name: string;
  contact: string;
  address: string;
  panNumber: string;
  category: string;
  openingBalance: number;
}

export interface PurchaseOrder {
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
  status: 'Unpaid' | 'Partial' | 'Paid';
  journalEntryId?: string;
}

export interface PayrollRun {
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
  paymentAccountId?: string;
  journalEntryId?: string;
  createdAt: string;
}

export interface AssetItem {
  id: string;
  assetCode: string;
  name: string;
  category: string;
  purchaseDateBs: string;
  cost: number;
  depreciationRate: number;
  location: string;
  status: 'Active' | 'Disposed';
}

export interface BudgetItem {
  id: string;
  fiscalYear: string;
  category: string;
  accountType: 'Income' | 'Expense';
  allocatedAmount: number;
}

export interface IssuedCertificate {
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
  createdAt: string;
}

export interface LibraryBook {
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

export interface BookIssue {
  id: string;
  bookId: string;
  studentId: string;
  issueDateAd: string;
  dueDateAd: string;
  returnDateAd?: string;
  fineAmount: number;
  status: 'Issued' | 'Returned';
}

export interface TransportRoute {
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

export interface InventoryItem {
  id: string;
  itemCode: string;
  name: string;
  category: string;
  unit: string;
  quantity: number;
  minStock: number;
  unitPrice: number;
  location: string;
  supplierId?: string;
}

export interface StockLog {
  id: string;
  itemId: string;
  kind: 'IN' | 'OUT' | 'ADJUST';
  quantity: number;
  reason: string;
  dateBs: string;
  recordedBy: string;
  createdAt: string;
}

export interface Notice {
  id: string;
  title: string;
  body: string;
  audience: 'All' | 'Students' | 'Parents' | 'Teachers' | 'Staff';
  publishDateAd: string;
  publishDateBs: string;
  expiresAt: string;
  isPinned: boolean;
  createdBy: string;
  createdAt: string;
}

export interface AuditLog {
  id: string;
  userId: string;
  userName: string;
  roleSlug: string;
  module: string;
  action: string;
  recordId: string;
  summary: string;
  createdAt: string;
}

export interface DocumentTemplateConfig {
  showLogo: boolean;
  showStudentPhoto: boolean;
  showQrRef: boolean;
  showNepaliSubtitle: boolean;
  defaultOrientation: 'portrait' | 'landscape';
  accentBorder: boolean;
}

export interface SchoolDatabase {
  school: SchoolProfile;
  sessionSecret?: string;
  localOnlyMode?: boolean;
  sequences: Record<string, number>;
  roles: RoleDefinition[];
  users: UserAccount[];
  academicYears: AcademicYear[];
  classes: SchoolClass[];
  subjects: Subject[];
  timetable: TimetableSlot[];
  homework: HomeworkItem[];
  students: Student[];
  staff: StaffMember[];
  leaves: LeaveRequest[];
  attendance: AttendanceRecord[];
  examinations: Examination[];
  marks: MarkEntry[];
  feeCategories: FeeCategory[];
  feeStructures: FeeStructure[];
  feeInvoices: FeeInvoice[];
  feePayments: FeePayment[];
  accounts: Account[];
  journalEntries: JournalEntry[];
  expenses: Expense[];
  suppliers: Supplier[];
  purchases: PurchaseOrder[];
  payrollRuns: PayrollRun[];
  assets: AssetItem[];
  budgets: BudgetItem[];
  certificates: IssuedCertificate[];
  libraryBooks: LibraryBook[];
  bookIssues: BookIssue[];
  transportRoutes: TransportRoute[];
  inventoryItems: InventoryItem[];
  stockLogs: StockLog[];
  notices: Notice[];
  auditLogs: AuditLog[];
  documentTemplate: DocumentTemplateConfig;
}
