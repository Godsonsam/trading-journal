// Analysis engine: win/loss/breakeven rates, breakdowns, best conditions, equity curve.
import type { Strategy, Trade } from './types.ts';

export interface Rates {
  total: number;
  wins: number;
  losses: number;
  breakevens: number;
  /** Fractions between 0 and 1. All 0 when total is 0 (the UI should show "-"). */
  winRate: number;
  lossRate: number;
  breakevenRate: number;
}

export type GroupRow = Rates & { key: string };

export function calcRates(trades: Trade[]): Rates {
  let wins = 0;
  let losses = 0;
  let breakevens = 0;
  for (const t of trades) {
    if (t.result === 'Win') wins++;
    else if (t.result === 'Loss') losses++;
    else breakevens++;
  }
  const total = trades.length;
  const d = total === 0 ? 1 : total;
  return { total, wins, losses, breakevens, winRate: wins / d, lossRate: losses / d, breakevenRate: breakevens / d };
}

/**
 * Group trades and compute rates per group. A trade can belong to several
 * groups (e.g. several condition tags), so group totals can add up to more
 * than the number of trades. Tag matching ignores case and surrounding spaces.
 */
export function groupRates(trades: Trade[], keysOf: (t: Trade) => string[]): GroupRow[] {
  const groups = new Map<string, { label: string; trades: Trade[] }>();
  for (const t of trades) {
    const seen = new Set<string>();
    for (const raw of keysOf(t)) {
      const norm = raw.trim().toLowerCase();
      if (!norm || seen.has(norm)) continue;
      seen.add(norm);
      const g = groups.get(norm) ?? { label: raw.trim(), trades: [] };
      g.trades.push(t);
      groups.set(norm, g);
    }
  }
  return [...groups.values()]
    .map((g) => ({ key: g.label, ...calcRates(g.trades) }))
    .sort((a, b) => b.total - a.total || a.key.localeCompare(b.key));
}

export const byStrategy = (trades: Trade[]) => groupRates(trades, (t) => [t.strategyId]);
export const bySession = (trades: Trade[]) => groupRates(trades, (t) => [t.session]);
export const byCondition = (trades: Trade[]) =>
  groupRates(trades, (t) => (t.conditionTags.length ? t.conditionTags : ['(untagged)']));

export interface StrategyConditionRow extends Rates {
  strategyId: string;
  strategyName: string;
  condition: string;
  /** false when total < minSample: too few trades to trust the rate. */
  reliable: boolean;
}

/** Which strategies perform best under which market conditions. Sorted by win rate, then sample size. */
export function bestConditions(trades: Trade[], strategies: Strategy[], minSample = 3): StrategyConditionRow[] {
  const names = new Map(strategies.map((s) => [s.id, s.name]));
  const ids = [...new Set(trades.map((t) => t.strategyId))];
  const rows: StrategyConditionRow[] = [];
  for (const id of ids) {
    const own = trades.filter((t) => t.strategyId === id);
    for (const g of byCondition(own)) {
      const { key, ...rates } = g;
      rows.push({
        strategyId: id,
        strategyName: names.get(id) ?? id,
        condition: key,
        ...rates,
        reliable: rates.total >= minSample,
      });
    }
  }
  return rows.sort(
    (a, b) => Number(b.reliable) - Number(a.reliable) || b.winRate - a.winRate || b.total - a.total,
  );
}

/** R-multiple = result divided by planned risk (entry to stop). null if it cannot be computed. */
export function rMultiple(t: Trade): number | null {
  if (t.exit === null || t.stopLoss === null) return null;
  const risk = Math.abs(t.entry - t.stopLoss);
  if (risk === 0) return null;
  const move = t.direction === 'Long' ? t.exit - t.entry : t.entry - t.exit;
  return move / risk;
}

export interface EquityPoint {
  tradeId: string;
  openedAt: string;
  value: number; // cumulative
}

/**
 * Cumulative equity curve in order of trade time.
 * unit 'pnl' uses the entered profit/loss; 'R' uses R-multiples.
 * Trades without the needed number are skipped and counted in `skipped`.
 */
export function equityCurve(trades: Trade[], unit: 'pnl' | 'R'): { points: EquityPoint[]; skipped: number } {
  const sorted = [...trades].sort((a, b) => Date.parse(a.openedAt) - Date.parse(b.openedAt) || a.id.localeCompare(b.id));
  const points: EquityPoint[] = [];
  let running = 0;
  let skipped = 0;
  for (const t of sorted) {
    const v = unit === 'pnl' ? t.pnl : rMultiple(t);
    if (v === null) {
      skipped++;
      continue;
    }
    running += v;
    points.push({ tradeId: t.id, openedAt: t.openedAt, value: running });
  }
  return { points, skipped };
}
