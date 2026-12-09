// Daily / weekly review: the last 7 or 30 days of trades with the facts needed for honest reflection.
import { calcRates, rMultiple, type Rates } from './stats.ts';
import type { Strategy, Trade } from './types.ts';

export interface ReviewRow {
  trade: Trade;
  strategyName: string;
  r: number | null;
  brokenRules: string[]; // text of hard rules marked broken
}

export interface ReviewSummary extends Rates {
  /** Sum of entered pnl. Only trades that have a pnl value are included. */
  pnl: number;
  pnlTradeCount: number;
  tradesWithBrokenRules: number;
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
    return { trade, strategyName: s?.name ?? '(deleted strategy)', r: rMultiple(trade), brokenRules };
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
      topEmotions: [...emotionCounts.values()].sort((a, b) => b.count - a.count || a.label.localeCompare(b.label)).slice(0, 5).map((e) => ({ tag: e.label, count: e.count })),
    },
  };
}
