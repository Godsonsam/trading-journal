// Save-time validation. This is where the strategy checklist is enforced.
import type { ChecklistItem, HardRule, Strategy, Trade } from './types.ts';

/** A checklist item or rule added after the trade was first saved does not apply to that trade. */
export function appliesTo(item: ChecklistItem | HardRule, trade: Trade): boolean {
  return !item.addedAt || !trade.savedAt || item.addedAt <= trade.savedAt;
}

export interface Issue {
  field: string;
  message: string;
}

export interface ValidationResult {
  ok: boolean; // true only when there are no errors (warnings do not block)
  errors: Issue[];
  warnings: Issue[];
}

/**
 * isNew: a brand-new trade cannot use an archived strategy, but editing an old
 * trade whose strategy was archived later must still work.
 */
export function validateTradeForSave(
  trade: Trade,
  strategy: Strategy | undefined,
  opts: { isNew: boolean },
): ValidationResult {
  const errors: Issue[] = [];
  const warnings: Issue[] = [];

  if (!strategy) {
    errors.push({ field: 'strategyId', message: 'Select a strategy before saving.' });
  } else if (opts.isNew && strategy.archived) {
    errors.push({ field: 'strategyId', message: `Strategy "${strategy.name}" is archived. Pick an active strategy.` });
  }

  if (!trade.instrument.trim()) errors.push({ field: 'instrument', message: 'Instrument is required.' });
  if (Number.isNaN(Date.parse(trade.openedAt))) errors.push({ field: 'openedAt', message: 'A valid date/time is required.' });
  if (!Number.isFinite(trade.entry) || trade.entry <= 0) errors.push({ field: 'entry', message: 'Entry must be a positive number.' });

  // Stop/target must sit on the correct side of entry for the chosen direction.
  const long = trade.direction === 'Long';
  if (trade.stopLoss !== null && (long ? trade.stopLoss >= trade.entry : trade.stopLoss <= trade.entry)) {
    errors.push({ field: 'stopLoss', message: `For a ${trade.direction} trade the stop loss must be ${long ? 'below' : 'above'} entry.` });
  }
  if (trade.takeProfit !== null && (long ? trade.takeProfit <= trade.entry : trade.takeProfit >= trade.entry)) {
    errors.push({ field: 'takeProfit', message: `For a ${trade.direction} trade the take profit must be ${long ? 'above' : 'below'} entry.` });
  }

  if (strategy) {
    // Forced checklist: every item must be ticked.
    const ticked = new Set(trade.checklistChecked);
    for (const item of strategy.checklist) {
      if (!appliesTo(item, trade)) continue;
      if (!ticked.has(item.id)) {
        errors.push({ field: `checklist:${item.id}`, message: `Checklist item not completed: "${item.text}"` });
      }
    }
    // Every hard rule needs an honest answer (followed / broken). Broken is allowed;
    // it is recorded and used by loss diagnosis.
    for (const rule of strategy.hardRules) {
      if (!appliesTo(rule, trade)) continue;
      if (!trade.ruleStatus[rule.id]) {
        errors.push({ field: `hardRules:${rule.id}`, message: `Say whether you followed the rule: "${rule.text}"` });
      }
    }
  }

  // Warnings only.
  if (trade.stopLoss === null) warnings.push({ field: 'stopLoss', message: 'No stop loss recorded.' });
  if (!trade.thoughtProcess.trim()) warnings.push({ field: 'thoughtProcess', message: 'No thought process written.' });
  if (trade.exit !== null) {
    const move = long ? trade.exit - trade.entry : trade.entry - trade.exit;
    if (trade.result === 'Win' && move < 0) warnings.push({ field: 'result', message: 'Marked Win but the exit is on the losing side of entry.' });
    if (trade.result === 'Loss' && move > 0) warnings.push({ field: 'result', message: 'Marked Loss but the exit is on the winning side of entry.' });
  }

  return { ok: errors.length === 0, errors, warnings };
}
