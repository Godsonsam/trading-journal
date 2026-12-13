// Daily / weekly review: the last 7 or 30 days of trades with the facts needed for honest reflection.
import { gateOf } from './gate.ts';
import { calcRates, rMultiple, type Rates } from './stats.ts';
import type { Strategy, Trade } from './types.ts';

export interface ReviewRow {
  trade: Trade;
  strategyName: string;
  r: number | null;
  brokenRules: string[]; // text of hard rules marked broken
  /** Checklist items that were not ticked before this trade. */
  missingCriteria: string[];
  /** Hard rules with no answer. */
  unansweredRules: string[];
}

export interface ReviewSummary extends Rates {
  /** Sum of entered pnl. Only trades that have a pnl value are included. */
  pnl: number;
  pnlTradeCount: number;
  tradesWithBrokenRules: number;
  /** Trades with at least one checklist item not ticked. */
  tradesWithMissing: number;
  /** Checklist items not ticked most often in the period, with counts. */
  topMissing: { text: string; count: number }[];
  /** Most used emotion tags across before/during/after, with counts. */
  topEmotions: { tag: string; count: number }[];
}

export interface Review {
  days: number;
  from: string;
  rows: ReviewRow[]; // newest first
  summary: ReviewSummary;
}

export function buildReview(trades: Trade[], strategies: Strategy[], days: 7 | 30, now: Date = new Date()): Review {
  const from = new Date(now.getTime() - days * 86_400_000);
  const names = new Map(strategies.map((s) => [s.id, s]));
  const inRange = trades
    .filter((t) => {
      const ts = Date.parse(t.openedAt);
      return ts >= from.getTime() && ts <= now.getTime();
    })
    .sort((a, b) => Date.parse(b.openedAt) - Date.parse(a.openedAt));

  const rows: ReviewRow[] = inRange.map((trade) => {
    const s = names.get(trade.strategyId);
    const brokenRules = Object.entries(trade.ruleStatus)
      .filter(([, v]) => v === 'broken')
      .map(([id]) => s?.hardRules.find((r) => r.id === id)?.text ?? id);
    const g = gateOf(trade, s);
    return {
      trade, strategyName: s?.name ?? '(deleted strategy)', r: rMultiple(trade), brokenRules,
      missingCriteria: g.missing.map((c) => c.text), unansweredRules: g.unanswered.map((r) => r.text),
    };
  });

  const emotionCounts = new Map<string, { label: string; count: number }>();
  for (const t of inRange) {
    for (const tag of [...t.emotions.before.tags, ...t.emotions.during.tags, ...t.emotions.after.tags]) {
      const k = tag.trim().toLowerCase();
      if (!k) continue;
      const e = emotionCounts.get(k) ?? { label: tag.trim(), count: 0 };
      e.count++;
      emotionCounts.set(k, e);
    }
  }
  const missCounts = new Map<string, number>();
  for (const r of rows) for (const text of r.missingCriteria) missCounts.set(text, (missCounts.get(text) ?? 0) + 1);
  const withPnl = inRange.filter((t) => t.pnl !== null);
  return {
    days,
    from: from.toISOString(),
    rows,
    summary: {
      ...calcRates(inRange),
      pnl: withPnl.reduce((a, t) => a + (t.pnl as number), 0),
      pnlTradeCount: withPnl.length,
      tradesWithBrokenRules: rows.filter((r) => r.brokenRules.length > 0).length,
      tradesWithMissing: rows.filter((r) => r.missingCriteria.length > 0).length,
      topMissing: [...missCounts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, 5).map(([text, count]) => ({ text, count })),
      topEmotions: [...emotionCounts.values()].sort((a, b) => b.count - a.count || a.label.localeCompare(b.label)).slice(0, 5).map((e) => ({ tag: e.label, count: e.count })),
    },
  };
}
