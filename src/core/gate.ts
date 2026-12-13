// The gate: what the trader confirmed before a trade, worked out from their own entries.
//
// A checklist item that is not ticked counts as MISSING. A hard rule marked broken is BROKEN, and a
// hard rule with no answer is UNANSWERED. Saving is never blocked by any of these; instead they are
// recorded and shown in loss diagnosis, review, insights and the home screen.
// Nothing here is guessed: every result comes from the ticks and answers stored on the trade.
import { calcRates, type Rates } from './stats.ts';
import type { ChecklistItem, HardRule, Strategy, Trade } from './types.ts';

/** A checklist item or rule added after the trade was first saved does not apply to that trade. */
export function appliesTo(item: ChecklistItem | HardRule, trade: Trade): boolean {
  return !item.addedAt || !trade.savedAt || item.addedAt <= trade.savedAt;
}

export interface GateResult {
  /** Checklist items that applied to this trade and were not ticked. */
  missing: ChecklistItem[];
  /** Hard rules marked broken. */
  broken: HardRule[];
  /** Hard rules with no followed/broken answer. */
  unanswered: HardRule[];
  /** How many checklist items and rules applied to this trade. */
  applicable: number;
  /** True when something was recorded to judge: logged by hand, and the strategy had items or rules. */
  counts: boolean;
  /** Counted, and nothing missing, broken or unanswered. */
  clean: boolean;
}

export function gateOf(trade: Trade, strategy: Strategy | undefined): GateResult {
  const none: GateResult = { missing: [], broken: [], unanswered: [], applicable: 0, counts: false, clean: false };
  // Imported trades carry no checklist or rule answers, so they say nothing about the gate.
  if (!strategy || trade.source === 'import') return none;
  const ticked = new Set(trade.checklistChecked);
  const items = strategy.checklist.filter((c) => appliesTo(c, trade));
  const rules = strategy.hardRules.filter((r) => appliesTo(r, trade));
  const missing = items.filter((c) => !ticked.has(c.id));
  const broken = rules.filter((r) => trade.ruleStatus[r.id] === 'broken');
  const unanswered = rules.filter((r) => !trade.ruleStatus[r.id]);
  const applicable = items.length + rules.length;
  const counts = applicable > 0;
  return { missing, broken, unanswered, applicable, counts, clean: counts && !missing.length && !broken.length && !unanswered.length };
}

/** A line of text for each thing that was not confirmed, in one list. */
export function gateProblems(g: GateResult): string[] {
  return [
    ...g.missing.map((c) => `Not confirmed: ${c.text}`),
    ...g.broken.map((r) => `Rule broken: ${r.text}`),
    ...g.unanswered.map((r) => `Rule not answered: ${r.text}`),
  ];
}

export interface NeglectRow {
  strategyId: string;
  strategyName: string;
  kind: 'checklist' | 'rule';
  itemId: string;
  text: string;
  /** Trades this item applied to. */
  applied: number;
  /** Of those, trades where it was missing (checklist), or broken/unanswered (rule). */
  missed: number;
  /** Results of the trades where it was missed, and where it was kept. */
  whenMissed: Rates;
  whenKept: Rates;
}

/**
 * For every checklist item and hard rule of each strategy: how often it was missed, and how the
 * trades turned out when it was missed versus kept. Most-missed first. Items never missed are
 * listed last so the trader can see what they do keep.
 */
export function neglectedCriteria(trades: Trade[], strategies: Strategy[]): NeglectRow[] {
  const rows: NeglectRow[] = [];
  for (const s of strategies) {
    const mine = trades.filter((t) => t.strategyId === s.id && t.source !== 'import');
    const add = (kind: NeglectRow['kind'], item: ChecklistItem | HardRule, isMissed: (t: Trade) => boolean) => {
      const applicable = mine.filter((t) => appliesTo(item, t));
      if (applicable.length === 0) return;
      const missedT = applicable.filter(isMissed);
      const keptT = applicable.filter((t) => !isMissed(t));
      rows.push({
        strategyId: s.id, strategyName: s.name, kind, itemId: item.id, text: item.text,
        applied: applicable.length, missed: missedT.length, whenMissed: calcRates(missedT), whenKept: calcRates(keptT),
      });
    };
    for (const c of s.checklist) add('checklist', c, (t) => !t.checklistChecked.includes(c.id));
    for (const r of s.hardRules) add('rule', r, (t) => t.ruleStatus[r.id] !== 'followed');
  }
  return rows.sort((a, b) => b.missed / b.applied - a.missed / a.applied || b.missed - a.missed || a.text.localeCompare(b.text));
}
