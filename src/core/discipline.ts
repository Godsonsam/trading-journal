// Discipline figures for the home screen. Everything here is counted from what the trader entered:
// the checklist ticks and the followed/broken answer for each hard rule on each trade.
//
// A trade is CLEAN when every checklist item was ticked and every hard rule was followed.
// A trade with an unticked item, a broken rule, or an unanswered rule is NOT clean.
// Which trades count: trades logged by hand whose strategy had at least one item or rule that
// applied. Imported trades carry no ticks or answers, so they are skipped.
import { gateOf } from './gate.ts';
import type { Strategy, Trade } from './types.ts';

/** Trades that count, newest first, each paired with whether it was clean. */
function checked(trades: Trade[], strategies: Strategy[]): { t: Trade; clean: boolean }[] {
  const byId = new Map(strategies.map((s) => [s.id, s]));
  const out: { t: Trade; clean: boolean }[] = [];
  for (const t of trades) {
    const g = gateOf(t, byId.get(t.strategyId));
    if (g.counts) out.push({ t, clean: g.clean });
  }
  return out.sort((a, b) => Date.parse(b.t.openedAt) - Date.parse(a.t.openedAt));
}

/** How many of the most recent counted trades in a row were clean. */
export function ruleStreak(trades: Trade[], strategies: Strategy[]): number {
  let n = 0;
  for (const { clean } of checked(trades, strategies)) {
    if (!clean) break;
    n++;
  }
  return n;
}

export interface KeptRate {
  /** Counted trades in the window. */
  checked: number;
  /** Of those, clean trades. */
  clean: number;
  /** clean / checked as a fraction, or null when nothing was checked. */
  rate: number | null;
}

export function rulesKept(trades: Trade[], strategies: Strategy[], days: number, now: Date = new Date()): KeptRate {
  const from = now.getTime() - days * 86_400_000;
  const inWindow = checked(trades, strategies).filter(({ t }) => {
    const ts = Date.parse(t.openedAt);
    return ts >= from && ts <= now.getTime();
  });
  const clean = inWindow.filter((x) => x.clean).length;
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
 * One cell per day, oldest first, ending today. 'broken' if any counted trade that day was not clean,
 * 'clean' if there were counted trades and all were clean, 'none' if there were no counted trades.
 */
export function dayStrip(trades: Trade[], strategies: Strategy[], days: number, now: Date = new Date()): DayCell[] {
  const byDay = new Map<string, { n: number; broken: boolean }>();
  for (const { t, clean } of checked(trades, strategies)) {
    const k = localDayKey(new Date(t.openedAt));
    const e = byDay.get(k) ?? { n: 0, broken: false };
    e.n++;
    if (!clean) e.broken = true;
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
