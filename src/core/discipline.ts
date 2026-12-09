// Discipline figures for the home screen. Everything here is counted from what the trader entered:
// the followed/broken answer given for each hard rule on each trade. Nothing is estimated.
//
// Which trades count: trades logged by hand that have at least one rule answer. Imported trades
// and trades from strategies with no hard rules say nothing about rule-keeping, so they are skipped.
import type { Trade } from './types.ts';

const counts = (t: Trade) => t.source !== 'import' && Object.keys(t.ruleStatus).length > 0;
const isClean = (t: Trade) => !Object.values(t.ruleStatus).includes('broken');

/** Trades that count, newest first. */
function checked(trades: Trade[]): Trade[] {
  return trades.filter(counts).sort((a, b) => Date.parse(b.openedAt) - Date.parse(a.openedAt));
}

/** How many of the most recent counted trades in a row had every hard rule followed. */
export function ruleStreak(trades: Trade[]): number {
  let n = 0;
  for (const t of checked(trades)) {
    if (!isClean(t)) break;
    n++;
  }
  return n;
}

export interface KeptRate {
  /** Counted trades in the window. */
  checked: number;
  /** Of those, trades with no broken rule. */
  clean: number;
  /** clean / checked as a fraction, or null when nothing was checked. */
  rate: number | null;
}

export function rulesKept(trades: Trade[], days: number, now: Date = new Date()): KeptRate {
  const from = now.getTime() - days * 86_400_000;
  const inWindow = checked(trades).filter((t) => {
    const ts = Date.parse(t.openedAt);
    return ts >= from && ts <= now.getTime();
  });
  const clean = inWindow.filter(isClean).length;
  return { checked: inWindow.length, clean, rate: inWindow.length ? clean / inWindow.length : null };
}

export type DayState = 'clean' | 'broken' | 'none';
export interface DayCell {
  /** YYYY-MM-DD in the device's local time. */
  date: string;
  state: DayState;
  /** Counted trades that day. */
  trades: number;
}

const p2 = (n: number) => String(n).padStart(2, '0');
export const localDayKey = (d: Date) => `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`;

/**
 * One cell per day, oldest first, ending today. 'broken' if any counted trade that day broke a rule,
 * 'clean' if there were counted trades and none broke a rule, 'none' if there were no counted trades.
 */
export function dayStrip(trades: Trade[], days: number, now: Date = new Date()): DayCell[] {
  const byDay = new Map<string, { n: number; broken: boolean }>();
  for (const t of trades.filter(counts)) {
    const k = localDayKey(new Date(t.openedAt));
    const e = byDay.get(k) ?? { n: 0, broken: false };
    e.n++;
    if (!isClean(t)) e.broken = true;
    byDay.set(k, e);
  }
  const cells: DayCell[] = [];
  for (let i = days - 1; i >= 0; i--) {
    const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - i);
    const date = localDayKey(d);
    const e = byDay.get(date);
    cells.push({ date, trades: e?.n ?? 0, state: !e ? 'none' : e.broken ? 'broken' : 'clean' });
  }
  return cells;
}
