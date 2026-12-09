// Filtering: AND across dimensions, OR within a dimension. Empty/undefined = no filter.
import type { Result, Session, Trade } from './types.ts';

export interface TradeFilter {
  strategyIds?: string[];
  sessions?: Session[];
  /** Matches a tag in any phase (before, during, after). */
  emotions?: string[];
  conditions?: string[];
  results?: Result[];
  from?: string; // ISO date/time, inclusive
  to?: string; // ISO date/time, inclusive
}

const norm = (s: string) => s.trim().toLowerCase();
const active = <T>(a: T[] | undefined): a is T[] => Array.isArray(a) && a.length > 0;

export function filterTrades(trades: Trade[], f: TradeFilter): Trade[] {
  const emo = active(f.emotions) ? new Set(f.emotions.map(norm)) : null;
  const cond = active(f.conditions) ? new Set(f.conditions.map(norm)) : null;
  const from = f.from ? Date.parse(f.from) : null;
  const to = f.to ? Date.parse(f.to) : null;

  return trades.filter((t) => {
    if (active(f.strategyIds) && !f.strategyIds.includes(t.strategyId)) return false;
    if (active(f.sessions) && !f.sessions.includes(t.session)) return false;
    if (active(f.results) && !f.results.includes(t.result)) return false;
    if (cond && !t.conditionTags.some((c) => cond.has(norm(c)))) return false;
    if (emo) {
      const all = [...t.emotions.before.tags, ...t.emotions.during.tags, ...t.emotions.after.tags];
      if (!all.some((e) => emo.has(norm(e)))) return false;
    }
    const time = Date.parse(t.openedAt);
    if (from !== null && time < from) return false;
    if (to !== null && time > to) return false;
    return true;
  });
}
