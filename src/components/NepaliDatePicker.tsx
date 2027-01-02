import React from 'react';
import {
  BS_MONTHS_EN,
  adToBs,
  bsToAd,
  getBsMonthDays,
  todayKathmanduBs,
} from '../lib/bsDate.ts';

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

function parseBs(bs: string): { y: number; m: number; d: number } {
  const fallback = todayKathmanduBs();
  const raw = /^\d{4}-\d{2}-\d{2}$/.test(bs) ? bs : fallback;
  const [y, m, d] = raw.split('-').map(Number);
  return {
    y: Number.isFinite(y) && y >= 2040 && y <= 2090 ? y : 2083,
    m: Number.isFinite(m) && m >= 1 && m <= 12 ? m : 1,
    d: Number.isFinite(d) && d >= 1 && d <= 32 ? d : 1,
  };
}

const YEAR_OPTIONS: number[] = [];
for (let y = 2045; y <= 2090; y++) YEAR_OPTIONS.push(y);

export function NepaliDatePicker({
  valueAd,
  valueBs,
  onChangeAd,
  onChangeBs,
  className = '',
  compact = false,
  minYear = 2045,
  maxYear = 2090,
}: {
  valueAd?: string;
  valueBs?: string;
  onChangeAd?: (ad: string) => void;
  onChangeBs?: (bs: string) => void;
  className?: string;
  compact?: boolean;
  minYear?: number;
  maxYear?: number;
}) {
  const resolvedBs = valueBs && /^\d{4}-\d{2}-\d{2}$/.test(valueBs)
    ? valueBs
    : valueAd
      ? adToBs(valueAd)
      : todayKathmanduBs();

  const { y, m, d } = parseBs(resolvedBs);
  const maxDays = getBsMonthDays(y, m);
  const safeDay = Math.min(d, maxDays);

  const years = YEAR_OPTIONS.filter((yr) => yr >= minYear && yr <= maxYear);

  const emit = (ny: number, nm: number, nd: number) => {
    const allowedMax = getBsMonthDays(ny, nm);
    const clampedDay = Math.min(Math.max(1, nd), allowedMax);
    const nextBs = `${ny}-${pad2(nm)}-${pad2(clampedDay)}`;
    if (onChangeBs) onChangeBs(nextBs);
    if (onChangeAd) onChangeAd(bsToAd(nextBs));
  };

  const selectCls =
    compact
      ? 'h-9 px-2 text-xs bg-white border border-slate-200 rounded-lg text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500'
      : 'h-9.5 px-2 text-xs bg-white border border-slate-200 rounded-lg text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500';

  return (
    <div className={`inline-flex items-center gap-1 ${className}`} title="Nepali Calendar (BS)">
      <select
        aria-label="BS Year"
        className={`${selectCls} min-w-[68px] font-mono`}
        value={y}
        onChange={(e) => emit(Number(e.target.value), m, safeDay)}
      >
        {years.map((yr) => (
          <option key={yr} value={yr}>
            {yr}
          </option>
        ))}
      </select>
      <select
        aria-label="BS Month"
        className={`${selectCls} flex-1 min-w-[96px]`}
        value={m}
        onChange={(e) => emit(y, Number(e.target.value), safeDay)}
      >
        {BS_MONTHS_EN.map((name, idx) => (
          <option key={name} value={idx + 1}>
            {pad2(idx + 1)} {name}
          </option>
        ))}
      </select>
      <select
        aria-label="BS Day"
        className={`${selectCls} min-w-[54px] font-mono`}
        value={safeDay}
        onChange={(e) => emit(y, m, Number(e.target.value))}
      >
        {Array.from({ length: maxDays }, (_, idx) => idx + 1).map((dayNum) => (
          <option key={dayNum} value={dayNum}>
            {pad2(dayNum)}
          </option>
        ))}
      </select>
      <span className="text-[10px] font-semibold text-blue-700 shrink-0 pl-0.5">BS</span>
    </div>
  );
}
