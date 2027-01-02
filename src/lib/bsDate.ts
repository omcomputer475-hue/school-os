// Bikram Sambat (BS) <-> Gregorian (AD) converter for Nepal (2000 BS - 2090 BS)
// Reference: 2000-01-01 BS = 1943-04-14 AD

export const BS_MONTHS_EN = [
  'Baishakh',
  'Jestha',
  'Ashadh',
  'Shrawan',
  'Bhadra',
  'Ashwin',
  'Kartik',
  'Mangsir',
  'Poush',
  'Magh',
  'Falgun',
  'Chaitra',
];

export const BS_MONTHS_NE = [
  'बैशाख',
  'जेठ',
  'असार',
  'साउन',
  'भदौ',
  'असोज',
  'कात्तिक',
  'मंसिर',
  'पुस',
  'माघ',
  'फागुन',
  'चैत',
];

// Days in each month for BS years 2070 through 2090 (most common active Nepal academic range)
const BS_MONTH_DAYS: Record<number, number[]> = {
  2070: [31, 31, 31, 32, 31, 31, 29, 30, 30, 29, 30, 30],
  2071: [31, 31, 32, 31, 31, 31, 30, 29, 30, 29, 30, 30],
  2072: [31, 32, 31, 32, 31, 30, 30, 29, 30, 29, 30, 30],
  2073: [31, 32, 31, 32, 31, 30, 30, 30, 29, 29, 30, 31],
  2074: [31, 31, 31, 32, 31, 31, 30, 29, 30, 29, 30, 30],
  2075: [31, 31, 32, 31, 31, 31, 30, 29, 30, 29, 30, 30],
  2076: [31, 32, 31, 32, 31, 30, 30, 30, 29, 29, 30, 30],
  2077: [31, 32, 31, 32, 31, 30, 30, 30, 29, 30, 29, 31],
  2078: [31, 31, 31, 32, 31, 31, 30, 29, 30, 29, 30, 30],
  2079: [31, 31, 32, 31, 31, 31, 30, 29, 30, 29, 30, 30],
  2080: [31, 32, 31, 32, 31, 30, 30, 30, 29, 29, 30, 30],
  2081: [31, 31, 32, 32, 31, 30, 30, 30, 29, 30, 30, 30],
  2082: [30, 32, 31, 32, 31, 30, 30, 30, 29, 30, 30, 30],
  2083: [31, 31, 32, 31, 31, 30, 30, 30, 29, 30, 30, 30],
  2084: [31, 31, 32, 31, 31, 30, 30, 30, 29, 30, 30, 30],
  2085: [31, 32, 31, 32, 30, 31, 30, 30, 29, 30, 30, 30],
  2086: [30, 32, 31, 32, 31, 30, 30, 30, 29, 30, 30, 30],
  2087: [31, 31, 32, 31, 31, 31, 30, 30, 29, 30, 30, 30],
  2088: [30, 31, 32, 32, 30, 31, 30, 30, 29, 30, 30, 30],
  2089: [30, 32, 31, 32, 31, 30, 30, 30, 29, 30, 30, 30],
  2090: [30, 32, 31, 32, 31, 30, 30, 30, 29, 30, 30, 30],
};

// Anchor: 2070-01-01 BS = 2013-04-14 AD
const ANCHOR_AD_UTC = Date.UTC(2013, 3, 14);
const ANCHOR_BS_YEAR = 2070;

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

export function adToBs(adDateStr?: string | Date): string {
  if (!adDateStr) return '';
  let utcMs: number;
  if (typeof adDateStr === 'string') {
    const parts = adDateStr.slice(0, 10).split('-').map(Number);
    if (parts.length !== 3 || parts.some(Number.isNaN)) return '';
    utcMs = Date.UTC(parts[0], parts[1] - 1, parts[2]);
  } else {
    utcMs = Date.UTC(adDateStr.getUTCFullYear(), adDateStr.getUTCMonth(), adDateStr.getUTCDate());
  }

  let diffDays = Math.floor((utcMs - ANCHOR_AD_UTC) / 86400000);
  if (diffDays < 0) {
    // Fallback offset for historical DOBs prior to 2070 BS (approx +56y 8m 17d)
    const d = new Date(utcMs);
    const bsY = d.getUTCFullYear() + 56 + (d.getUTCMonth() > 3 || (d.getUTCMonth() === 3 && d.getUTCDate() >= 14) ? 1 : 0);
    const bsM = ((d.getUTCMonth() + 8) % 12) + 1;
    const bsD = Math.min(29, Math.max(1, d.getUTCDate()));
    return `${bsY}-${pad2(bsM)}-${pad2(bsD)}`;
  }

  let year = ANCHOR_BS_YEAR;
  while (year <= 2090) {
    const months = BS_MONTH_DAYS[year] || BS_MONTH_DAYS[2083];
    const yearTotal = months.reduce((a, b) => a + b, 0);
    if (diffDays < yearTotal) {
      for (let m = 0; m < 12; m++) {
        if (diffDays < months[m]) {
          return `${year}-${pad2(m + 1)}-${pad2(diffDays + 1)}`;
        }
        diffDays -= months[m];
      }
    }
    diffDays -= yearTotal;
    year++;
  }
  return `${year}-01-01`;
}

export function bsToAd(bsDateStr?: string): string {
  if (!bsDateStr) return '';
  const parts = bsDateStr.trim().split('-').map(Number);
  if (parts.length !== 3 || parts.some(Number.isNaN)) return '';
  const [bsY, bsM, bsD] = parts;
  if (bsY < ANCHOR_BS_YEAR || bsY > 2090) {
    // Approximate inverse for pre-2070 DOBs
    const adY = bsY - 57 + (bsM >= 10 ? 1 : 0);
    const adM = ((bsM + 3) % 12) || 12;
    return `${adY}-${pad2(adM)}-${pad2(Math.min(28, Math.max(1, bsD)))}`;
  }

  let days = 0;
  for (let y = ANCHOR_BS_YEAR; y < bsY; y++) {
    const months = BS_MONTH_DAYS[y] || BS_MONTH_DAYS[2083];
    days += months.reduce((a, b) => a + b, 0);
  }
  const targetMonths = BS_MONTH_DAYS[bsY] || BS_MONTH_DAYS[2083];
  for (let m = 0; m < bsM - 1 && m < 12; m++) {
    days += targetMonths[m];
  }
  days += Math.max(0, bsD - 1);

  const ad = new Date(ANCHOR_AD_UTC + days * 86400000);
  return `${ad.getUTCFullYear()}-${pad2(ad.getUTCMonth() + 1)}-${pad2(ad.getUTCDate())}`;
}

export function todayKathmanduAd(): string {
  // Asia/Kathmandu is UTC+05:45
  const now = new Date();
  const ktm = new Date(now.getTime() + (5 * 60 + 45) * 60000);
  return `${ktm.getUTCFullYear()}-${pad2(ktm.getUTCMonth() + 1)}-${pad2(ktm.getUTCDate())}`;
}

export function todayKathmanduBs(): string {
  return adToBs(todayKathmanduAd());
}

export function currentBsYear(): string {
  return todayKathmanduBs().slice(0, 4) || '2083';
}

export function formatBsReadable(bsStr?: string, lang: 'en' | 'ne' = 'en'): string {
  if (!bsStr) return '-';
  const parts = bsStr.split('-').map(Number);
  if (parts.length !== 3 || parts.some(Number.isNaN)) return bsStr;
  const [y, m, d] = parts;
  const names = lang === 'ne' ? BS_MONTHS_NE : BS_MONTHS_EN;
  const monthLabel = names[m - 1] || String(m);
  return `${d} ${monthLabel} ${y} BS`;
}

export function getBsMonthDays(bsYear: number, bsMonth: number): number {
  const months = BS_MONTH_DAYS[bsYear] || BS_MONTH_DAYS[2083];
  const idx = Math.max(0, Math.min(11, Math.floor(bsMonth) - 1));
  return months[idx] || 30;
}

export function formatBsDate(bsStr?: string, adStr?: string): string {
  const effectiveBs = bsStr || (adStr ? adToBs(adStr) : '');
  return effectiveBs ? `${effectiveBs} BS` : '-';
}

export function formatDualDate(adStr?: string, bsStr?: string, pref: 'BS' | 'AD' = 'BS', lang: 'en' | 'ne' = 'en'): string {
  const effectiveBs = bsStr || (adStr ? adToBs(adStr) : '');
  const effectiveAd = adStr || (bsStr ? bsToAd(bsStr) : '');
  if (!effectiveBs && !effectiveAd) return '-';
  if (pref === 'BS') return formatBsReadable(effectiveBs, lang);
  return `${effectiveAd} (${effectiveBs} BS)`;
}

export function formatNPR(amount: number): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  return `NPR ${safe.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

export function nebGradeFromPercentage(pct: number): { grade: string; gpa: number; remark: string } {
  if (pct >= 90) return { grade: 'A+', gpa: 4.0, remark: 'Outstanding' };
  if (pct >= 80) return { grade: 'A', gpa: 3.6, remark: 'Excellent' };
  if (pct >= 70) return { grade: 'B+', gpa: 3.2, remark: 'Very Good' };
  if (pct >= 60) return { grade: 'B', gpa: 2.8, remark: 'Good' };
  if (pct >= 50) return { grade: 'C+', gpa: 2.4, remark: 'Satisfactory' };
  if (pct >= 40) return { grade: 'C', gpa: 2.0, remark: 'Acceptable' };
  if (pct >= 35) return { grade: 'D', gpa: 1.6, remark: 'Basic' };
  return { grade: 'NG', gpa: 0.0, remark: 'Non-Graded' };
}

export const NEPAL_PROVINCES = [
  'Koshi Province',
  'Madhesh Province',
  'Bagmati Province',
  'Gandaki Province',
  'Lumbini Province',
  'Karnali Province',
  'Sudurpashchim Province',
];

export const DEFAULT_EXPENSE_CATEGORIES = [
  'Teacher Salary',
  'Staff Salary',
  'Electricity',
  'Internet',
  'Water',
  'Stationery',
  'Building Maintenance',
  'Furniture Maintenance',
  'Transportation',
  'Fuel',
  'Examination',
  'Events',
  'Sports',
  'Cleaning',
  'Library',
  'Computer & Software',
  'Equipment',
  'Food and Refreshments',
  'Printing',
  'Office Supplies',
  'Other Expenses',
];
