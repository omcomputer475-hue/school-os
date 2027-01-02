import { BS_MONTHS_EN, BS_MONTHS_NE, todayKathmanduBs } from './bsDate.ts';
import type {
  ApiClass,
  ApiExamConfig,
  ApiFamilyAccount,
  ApiFeePayment,
  ApiStudent,
  ApiStudentFeePlan,
} from '../types.ts';

export interface AutoExamSplitRow {
  examConfigId: string;
  order: number;
  name: string;
  startDateBs: string;
  endDateBs: string;
  status: string;
  amount: number;
  cumulativeAmount: number;
  sharePct: number;
  cumulativePct: number;
}

export interface ExamMonthStatus {
  exam: ApiExamConfig;
  startMonth: number;
  endMonth: number;
  state: 'completed' | 'current_month' | 'upcoming';
  reachedByMonth: boolean;
}

export interface ExamProgressSummary {
  bsYear: number;
  bsMonth: number;
  monthNameEn: string;
  monthNameNe: string;
  monthLabel: string;
  totalExams: number;
  completedCount: number;
  currentMonthCount: number;
  upcomingCount: number;
  reachedCount: number;
  examStatuses: ExamMonthStatus[];
}

export interface ComputedTermRow {
  id: string;
  examConfigId: string;
  order: number;
  name: string;
  startDateBs: string;
  endDateBs: string;
  expectedAmount: number;
  cumulativeAmount: number;
  paidAmount: number;
  dueAmount: number;
  autoPct: number;
  cumulativePct: number;
  reachedByMonth: boolean;
  monthState: 'completed' | 'current_month' | 'upcoming';
  status: 'Paid' | 'Partial' | 'Due' | 'Upcoming';
  source: 'deal' | 'plan' | 'auto';
}

export interface SiblingBillGroup {
  groupId: string;
  familyId?: string;
  familyCode?: string;
  parentName: string;
  contactNumber: string;
  address: string;
  recipient: ApiStudent; // Eldest sibling ("Daju") who receives the single consolidated bill
  members: ApiStudent[]; // All siblings sorted eldest -> youngest
  youngerMembers: ApiStudent[];
  isFamilyBundle: boolean;
}

export function getDefaultExamConfigs(): ApiExamConfig[] {
  return [
    { id: 'ec-1', name: 'First Terminal Examination', order: 1, startDateAd: '', endDateAd: '', startDateBs: '', endDateBs: '', status: 'Scheduled' },
    { id: 'ec-2', name: 'Second Terminal Examination', order: 2, startDateAd: '', endDateAd: '', startDateBs: '', endDateBs: '', status: 'Scheduled' },
    { id: 'ec-3', name: 'Third Terminal Examination', order: 3, startDateAd: '', endDateAd: '', startDateBs: '', endDateBs: '', status: 'Scheduled' },
    { id: 'ec-4', name: 'Final Examination', order: 4, startDateAd: '', endDateAd: '', startDateBs: '', endDateBs: '', status: 'Scheduled' },
  ];
}

export function parseBsParts(bsStr?: string): { year: number; month: number; day: number } | null {
  if (!bsStr) return null;
  const parts = bsStr.trim().split('-').map(Number);
  if (parts.length !== 3 || parts.some((n) => !Number.isFinite(n))) return null;
  return {
    year: parts[0],
    month: Math.max(1, Math.min(12, parts[1])),
    day: Math.max(1, Math.min(32, parts[2])),
  };
}

export function getCurrentBsYearMonth(): { bsYear: number; bsMonth: number } {
  const parts = parseBsParts(todayKathmanduBs());
  return {
    bsYear: parts?.year || 2083,
    bsMonth: parts?.month || 1,
  };
}

/**
 * Automatically splits an annual balance equally across all configured exams.
 * Never uses manual percentages — purely automatic from total balance & exam count.
 */
export function computeAutoExamSplit(
  annualAmount: number,
  examConfigs: ApiExamConfig[],
): AutoExamSplitRow[] {
  const configs = (examConfigs.length > 0 ? examConfigs : getDefaultExamConfigs())
    .slice()
    .sort((a, b) => a.order - b.order);
  const total = Math.max(0, Math.round(Number(annualAmount || 0) * 100) / 100);
  const count = configs.length;
  const baseAmt = Math.floor(total / count);
  let assigned = 0;
  let running = 0;

  return configs.map((cfg, idx) => {
    const isLast = idx === count - 1;
    const amount = isLast ? Math.max(0, Math.round((total - assigned) * 100) / 100) : baseAmt;
    assigned += amount;
    running = Math.round((running + amount) * 100) / 100;
    const cumulativePct = Math.round(((idx + 1) / count) * 1000) / 10;
    const sharePct = Math.round((100 / count) * 10) / 10;
    return {
      examConfigId: cfg.id,
      order: cfg.order || idx + 1,
      name: cfg.name,
      startDateBs: cfg.startDateBs || '',
      endDateBs: cfg.endDateBs || '',
      status: cfg.status || 'Scheduled',
      amount,
      cumulativeAmount: running,
      sharePct,
      cumulativePct,
    };
  });
}

/**
 * Builds the legacy examMilestones payload silently from auto-split
 * so existing backend API contracts stay 100% compatible without manual % UI.
 */
export function buildAutoMilestonesPayload(examCount = 4) {
  const n = Math.max(1, examCount);
  const pctAt = (idx: number) => Math.min(100, Math.round(((idx + 1) / n) * 100));
  return {
    firstTermPct: pctAt(0),
    secondTermPct: n >= 2 ? pctAt(1) : 100,
    thirdTermPct: n >= 3 ? pctAt(2) : 100,
    finalPct: 100,
  };
}

/**
 * Checks how many exams have happened or started up to a given Nepali (BS) month.
 */
export function getExamProgressByBsMonth(
  examConfigs: ApiExamConfig[],
  bsYear: number,
  bsMonth: number,
): ExamProgressSummary {
  const configs = (examConfigs.length > 0 ? examConfigs : getDefaultExamConfigs())
    .slice()
    .sort((a, b) => a.order - b.order);
  const safeMonth = Math.max(1, Math.min(12, Math.floor(bsMonth)));
  const count = configs.length;

  const examStatuses: ExamMonthStatus[] = configs.map((exam, idx) => {
    const sp = parseBsParts(exam.startDateBs);
    const ep = parseBsParts(exam.endDateBs);

    // Default evenly spaced Nepali month if no exam date is configured
    const fallbackMonth = Math.min(12, Math.max(1, Math.round(((idx + 1) / count) * 12)));
    const startMonth = sp ? sp.month : fallbackMonth;
    const endMonth = ep ? ep.month : startMonth;

    let state: ExamMonthStatus['state'] = 'upcoming';
    if (safeMonth > endMonth) {
      state = 'completed';
    } else if (safeMonth >= startMonth && safeMonth <= endMonth) {
      state = exam.status === 'Completed' || exam.status === 'Published' ? 'completed' : 'current_month';
    } else if (exam.status === 'Completed' || exam.status === 'Published') {
      // Exam explicitly marked completed in setup
      state = 'completed';
    }

    const reachedByMonth = state === 'completed' || state === 'current_month';
    return { exam, startMonth, endMonth, state, reachedByMonth };
  });

  const completedCount = examStatuses.filter((e) => e.state === 'completed').length;
  const currentMonthCount = examStatuses.filter((e) => e.state === 'current_month').length;
  const upcomingCount = examStatuses.filter((e) => e.state === 'upcoming').length;
  const reachedCount = examStatuses.filter((e) => e.reachedByMonth).length;

  const monthNameEn = BS_MONTHS_EN[safeMonth - 1] || 'Baishakh';
  const monthNameNe = BS_MONTHS_NE[safeMonth - 1] || 'बैशाख';

  return {
    bsYear,
    bsMonth: safeMonth,
    monthNameEn,
    monthNameNe,
    monthLabel: `${monthNameEn} ${bsYear} BS`,
    totalExams: count,
    completedCount,
    currentMonthCount,
    upcomingCount,
    reachedCount,
    examStatuses,
  };
}

/**
 * Computes a student's complete fee & term schedule using auto-split logic.
 */
export function computeStudentTermSchedule(params: {
  student: ApiStudent;
  plan?: ApiStudentFeePlan;
  examConfigs: ApiExamConfig[];
  payments: ApiFeePayment[];
  bsYear?: number;
  bsMonth?: number;
}) {
  const { student, plan, examConfigs, payments } = params;
  const nowBs = getCurrentBsYearMonth();
  const bsYear = params.bsYear ?? nowBs.bsYear;
  const bsMonth = params.bsMonth ?? nowBs.bsMonth;
  const progress = getExamProgressByBsMonth(examConfigs, bsYear, bsMonth);

  const paidTotal = payments
    .filter((p) => p.studentId === student.id && !p.isReversed && !p.isRefund)
    .reduce((sum, p) => sum + Number(p.amount || 0), 0);

  const deal = student.yearlyGuardianDeal;
  const hasDeal = Boolean(deal && deal.agreedAmount > 0);
  const annualTarget = hasDeal
    ? Number(deal!.agreedAmount)
    : Math.max(0, Number(plan?.annualTotalFee || 0) - Number(plan?.discount || 0) + Number(plan?.adjustmentAmount || 0));

  const previousDue = Math.max(0, Number(plan?.previousYearDue || 0));
  const discount = Math.max(0, Number(plan?.discount || 0));
  const totalWithPrev = Math.round((annualTarget + previousDue) * 100) / 100;
  const remainingTotal = Math.max(0, Math.round((totalWithPrev - paidTotal) * 100) / 100);

  // Auto-split (Annual + Previous Due) equally across all configured exams — no manual percentages
  const autoSplits = computeAutoExamSplit(totalWithPrev, examConfigs);

  // Apply paid amount sequentially to auto-split terms so paid/due match down to the rupee
  let remPaid = paidTotal;
  const terms: ComputedTermRow[] = autoSplits.map((split, idx) => {
    const monthInfo = progress.examStatuses[idx];
    const reachedByMonth = monthInfo?.reachedByMonth ?? true;
    const monthState = monthInfo?.state ?? 'upcoming';
    const expectedAmount = split.amount;
    const applied = Math.min(expectedAmount, remPaid);
    remPaid = Math.max(0, Math.round((remPaid - applied) * 100) / 100);
    const dueAmount = Math.max(0, Math.round((expectedAmount - applied) * 100) / 100);
    const status: ComputedTermRow['status'] =
      dueAmount <= 0 && expectedAmount > 0
        ? 'Paid'
        : applied > 0
          ? 'Partial'
          : reachedByMonth
            ? 'Due'
            : 'Upcoming';

    return {
      id: split.examConfigId,
      examConfigId: split.examConfigId,
      order: split.order,
      name: split.name,
      startDateBs: split.startDateBs,
      endDateBs: split.endDateBs,
      expectedAmount,
      cumulativeAmount: split.cumulativeAmount,
      paidAmount: applied,
      dueAmount,
      autoPct: split.sharePct,
      cumulativePct: split.cumulativePct,
      reachedByMonth,
      monthState,
      status,
      source: hasDeal ? 'deal' : plan ? 'plan' : 'auto',
    };
  });

  // Term due up to the selected Nepali month (already includes proportional Annual + Previous Due share!)
  const expectedTermsUpToMonth = Math.round(
    terms.filter((t) => t.reachedByMonth).reduce((sum, t) => sum + t.expectedAmount, 0) * 100,
  ) / 100;
  const dueTermsUpToMonth = Math.round(
    terms.filter((t) => t.reachedByMonth).reduce((sum, t) => sum + t.dueAmount, 0) * 100,
  ) / 100;
  const totalPayableUpToMonth = expectedTermsUpToMonth;
  const totalDueUpToMonth = Math.max(0, dueTermsUpToMonth);

  // Also calculate simple monthly share ((Annual + Previous Due) / 12)
  const monthlyRate = Math.round((totalWithPrev / 12) * 100) / 100;
  const expectedByMonth = Math.round(monthlyRate * progress.bsMonth);
  const currentMonthDue = Math.max(0, Math.round((expectedByMonth - paidTotal) * 100) / 100);

  return {
    progress,
    hasDeal,
    annualTarget,
    previousDue,
    discount,
    totalWithPrev,
    paidTotal,
    remainingTotal,
    terms,
    expectedTermsUpToMonth,
    dueTermsUpToMonth,
    totalPayableUpToMonth,
    totalDueUpToMonth,
    monthlyRate,
    expectedByMonth,
    currentMonthDue,
  };
}

/**
 * Picks the eldest sibling ("Daju") deterministically inside a family group:
 * 1) Highest class order (e.g. Grade 10 > Grade 5 > Nursery)
 * 2) Earliest DOB (dobAd / dobBs)
 * 3) Lowest studentCode / rollNumber
 */
export function sortEldestFirst(students: ApiStudent[], classes: ApiClass[]): ApiStudent[] {
  const classOrderMap = new Map<string, number>();
  for (const c of classes) {
    classOrderMap.set(c.id, Number(c.order ?? 0));
  }
  return students.slice().sort((a, b) => {
    const ca = classOrderMap.get(a.classId) ?? 0;
    const cb = classOrderMap.get(b.classId) ?? 0;
    if (cb !== ca) return cb - ca;
    const da = a.dobAd || a.dobBs || '9999-99-99';
    const db = b.dobAd || b.dobBs || '9999-99-99';
    if (da !== db) return da.localeCompare(db);
    return (a.studentCode || '').localeCompare(b.studentCode || '');
  });
}

/**
 * Groups siblings via Union-Find across both `families` and `student.siblingIds`.
 * In every group of 2+ siblings, ALL bills go ONLY to the eldest sibling ("Daju").
 */
export function buildSiblingBillingGroups(
  students: ApiStudent[],
  families: ApiFamilyAccount[],
  classes: ApiClass[],
): {
  groups: SiblingBillGroup[];
  groupByStudentId: Map<string, SiblingBillGroup>;
  recipientByStudentId: Map<string, ApiStudent>;
} {
  const byId = new Map<string, ApiStudent>();
  for (const s of students) byId.set(s.id, s);

  const parent = new Map<string, string>();
  const find = (id: string): string => {
    if (!parent.has(id)) parent.set(id, id);
    let curr = id;
    while (parent.get(curr) !== curr) {
      curr = parent.get(curr)!;
    }
    let node = id;
    while (parent.get(node) !== curr) {
      const next = parent.get(node)!;
      parent.set(node, curr);
      node = next;
    }
    return curr;
  };
  const union = (a: string, b: string) => {
    if (!byId.has(a) || !byId.has(b)) return;
    const ra = find(a);
    const rb = find(b);
    if (ra !== rb) parent.set(rb, ra);
  };

  for (const s of students) find(s.id);

  // Link siblings inside explicit Family Accounts
  const familyByStudent = new Map<string, ApiFamilyAccount>();
  for (const fam of families) {
    const valid = fam.studentIds.filter((id) => byId.has(id));
    for (let i = 0; i < valid.length; i++) {
      familyByStudent.set(valid[i], fam);
      if (i > 0) union(valid[0], valid[i]);
    }
  }

  // Link siblings via direct student.siblingIds
  for (const s of students) {
    for (const sibId of s.siblingIds || []) {
      if (byId.has(sibId)) union(s.id, sibId);
    }
  }

  const buckets = new Map<string, ApiStudent[]>();
  for (const s of students) {
    const root = find(s.id);
    if (!buckets.has(root)) buckets.set(root, []);
    buckets.get(root)!.push(s);
  }

  const groups: SiblingBillGroup[] = [];
  const groupByStudentId = new Map<string, SiblingBillGroup>();
  const recipientByStudentId = new Map<string, ApiStudent>();

  for (const [root, list] of buckets.entries()) {
    const sorted = sortEldestFirst(list, classes);
    const recipient = sorted[0];
    const fam = sorted.map((s) => familyByStudent.get(s.id)).find(Boolean);
    const group: SiblingBillGroup = {
      groupId: fam ? `fam-${fam.id}` : `grp-${root}`,
      familyId: fam?.id,
      familyCode: fam?.familyCode,
      parentName: fam?.parentName || recipient.guardianName || recipient.fatherName || recipient.fullName,
      contactNumber: fam?.contactNumber || recipient.guardianPhone || '-',
      address: fam?.address || recipient.address || '',
      recipient,
      members: sorted,
      youngerMembers: sorted.slice(1),
      isFamilyBundle: sorted.length > 1,
    };
    groups.push(group);
    for (const m of sorted) {
      groupByStudentId.set(m.id, group);
      recipientByStudentId.set(m.id, recipient);
    }
  }

  // Sort groups by recipient class order, then roll number, then name
  const classOrderMap = new Map<string, number>();
  for (const c of classes) classOrderMap.set(c.id, Number(c.order ?? 0));
  groups.sort((a, b) => {
    const ca = classOrderMap.get(a.recipient.classId) ?? 0;
    const cb = classOrderMap.get(b.recipient.classId) ?? 0;
    if (ca !== cb) return ca - cb;
    return (a.recipient.rollNumber || 0) - (b.recipient.rollNumber || 0);
  });

  return { groups, groupByStudentId, recipientByStudentId };
}
