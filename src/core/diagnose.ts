// Loss diagnosis. Every finding quotes evidence from what the trader entered:
// recorded rule status, unticked checklist items, prices, emotion tags, or their own notes.
// Nothing is guessed from outside data.
import { NEGATIVE_EMOTIONS } from './constants.ts';
import { calcRates, rMultiple } from './stats.ts';
import { gateOf } from './gate.ts';
import type { Strategy, Trade } from './types.ts';

export type FindingKind =
  | 'rule_broken'
  | 'checklist_incomplete'
  | 'rule_unanswered'
  | 'missing_stop'
  | 'exit_beyond_stop'
  | 'direction_mismatch'
  | 'negative_emotion'
  | 'warning_language'
  | 'low_planned_rr'
  | 'thin_notes';

export interface Finding {
  kind: FindingKind;
  severity: 'high' | 'medium' | 'low';
  evidence: string;
  recommendation: string;
}

export interface Diagnosis {
  tradeId: string;
  findings: Finding[];
  summary: string;
}

// Phrases that, when the trader wrote them, point at a process problem.
const WARNING_PHRASES = [
  'moved my stop', 'moved the stop', 'moved stop', 'removed my stop', 'no stop',
  'revenge', 'fomo', 'chased', 'chasing', 'entered early', 'too early', 'too late',
  "didn't wait", 'did not wait', 'overtrad', 'closed early', 'hesitat', 'gambl', 'forced the trade',
];

const num = (n: number) => String(Number(n.toPrecision(8)));

/** Find sentences in the trader's own text that contain a warning phrase (max 3). */
function quoteWarnings(text: string): string[] {
  const out: string[] = [];
  for (const sentence of text.split(/(?<=[.!?])\s+|\n+/)) {
    const lower = sentence.toLowerCase();
    if (WARNING_PHRASES.some((p) => lower.includes(p))) {
      const s = sentence.trim();
      out.push(s.length > 160 ? s.slice(0, 157) + '...' : s);
    }
    if (out.length === 3) break;
  }
  return out;
}

/**
 * Returns null unless the trade is a Loss.
 * `history` is all of the trader's trades (the trade itself is excluded automatically).
 */
export function diagnoseLoss(trade: Trade, strategy: Strategy | undefined, history: Trade[]): Diagnosis | null {
  if (trade.result !== 'Loss') return null;
  const others = history.filter((t) => t.id !== trade.id);
  const findings: Finding[] = [];

  const imported = trade.source === 'import';
  if (strategy && !imported) {
    // 1. Hard rules the trader said they broke.
    for (const rule of strategy.hardRules) {
      if (trade.ruleStatus[rule.id] === 'broken') {
        findings.push({
          kind: 'rule_broken',
          severity: 'high',
          evidence: `You recorded that you broke your hard rule: "${rule.text}".`,
          recommendation: 'This loss followed a rule break, so it says nothing about the strategy itself. Decide what stopped you from following the rule and add a pre-entry check for it.',
        });
      }
    }
    // 2. Checklist items not ticked: what was missing before the trade. The trader can save with
    // items unticked, so this is recorded evidence, not an error. Their own history shows whether
    // skipping the same item keeps costing them.
    const gate = gateOf(trade, strategy);
    for (const item of gate.missing) {
      const skipped = others.filter((t) => t.strategyId === strategy.id && gateOf(t, strategy).missing.some((m) => m.id === item.id));
      let evidence = `Not confirmed before entry: "${item.text}".`;
      if (skipped.length >= 3) {
        const r = calcRates(skipped);
        evidence += ` You also skipped it on ${skipped.length} other trades; ${r.losses} of those lost (${Math.round(r.lossRate * 100)}%).`;
      }
      findings.push({
        kind: 'checklist_incomplete',
        severity: 'high',
        evidence,
        recommendation: 'Entering without this confirmation is outside your own process. Wait until it is confirmed, or remove it from the checklist if you no longer need it.',
      });
    }
    // Hard rules with no answer: not claimed broken, but not confirmed followed either.
    for (const rule of gate.unanswered) {
      findings.push({
        kind: 'rule_unanswered',
        severity: 'medium',
        evidence: `You did not record whether you followed the hard rule: "${rule.text}".`,
        recommendation: 'Answer every rule on every trade so a loss can be separated from a rule break.',
      });
    }
    // 3. Direction against the strategy's stated preference.
    if (strategy.directionPreference !== 'Both' && strategy.directionPreference !== trade.direction) {
      findings.push({
        kind: 'direction_mismatch',
        severity: 'medium',
        evidence: `Strategy "${strategy.name}" prefers ${strategy.directionPreference} trades; this was a ${trade.direction}.`,
        recommendation: `If you take ${trade.direction} trades with this strategy on purpose, update its direction preference. If not, this was an off-plan trade.`,
      });
    }
  }

  // 4. Stop loss problems, from the prices entered.
  if (trade.stopLoss === null) {
    findings.push({
      kind: 'missing_stop',
      severity: 'high',
      evidence: 'No stop loss was recorded for this trade.',
      recommendation: 'Set a stop before entry on every trade so the loss is capped at a size you chose.',
    });
  } else if (trade.exit !== null) {
    const beyond = trade.direction === 'Long' ? trade.stopLoss - trade.exit : trade.exit - trade.stopLoss;
    if (beyond > 0) {
      const r = rMultiple(trade);
      findings.push({
        kind: 'exit_beyond_stop',
        severity: 'high',
        evidence: `Stop was ${num(trade.stopLoss)} but you exited at ${num(trade.exit)}, ${num(beyond)} beyond it${r !== null ? ` (${r.toFixed(2)}R)` : ''}.`,
        recommendation: 'The loss was bigger than planned. Note whether the stop was moved, removed, or slipped, and record it in the thought process.',
      });
    }
  }

  // 5. Planned reward-to-risk below 1:1.
  if (trade.stopLoss !== null && trade.takeProfit !== null) {
    const risk = Math.abs(trade.entry - trade.stopLoss);
    const reward = Math.abs(trade.takeProfit - trade.entry);
    if (risk > 0 && reward / risk < 1) {
      findings.push({
        kind: 'low_planned_rr',
        severity: 'low',
        evidence: `Planned reward:risk was ${(reward / risk).toFixed(2)}:1 (target ${num(reward)} vs risk ${num(risk)}).`,
        recommendation: 'A target smaller than the risk needs a high win rate to break even. Check whether your strategy intends this.',
      });
    }
  }

  // 6. Negative emotions the trader tagged, with their own history for that tag.
  for (const phase of ['before', 'during'] as const) {
    for (const tag of trade.emotions[phase].tags) {
      if (!(NEGATIVE_EMOTIONS as readonly string[]).includes(tag.trim().toLowerCase())) continue;
      const same = others.filter((t) => t.emotions[phase].tags.some((x) => x.trim().toLowerCase() === tag.trim().toLowerCase()));
      let evidence = `You tagged "${tag}" ${phase === 'before' ? 'before entering' : 'during'} this trade.`;
      if (same.length >= 3) {
        const r = calcRates(same);
        evidence += ` Across your ${same.length} other trades with that tag at that stage, ${r.losses} lost (${Math.round(r.lossRate * 100)}%).`;
      }
      findings.push({
        kind: 'negative_emotion',
        severity: 'medium',
        evidence,
        recommendation:
          phase === 'before'
            ? `Make "${tag}" a stop condition: if you notice it before a trade, wait for the next setup.`
            : `Write down what you did while feeling "${tag}" (early exit, moved stop, added size) so the pattern is visible in review.`,
      });
    }
  }

  // 7. Warning language in the trader's own notes.
  const notes = [trade.thoughtProcess, trade.conditionNotes, trade.emotions.before.notes, trade.emotions.during.notes, trade.emotions.after.notes].join('\n');
  for (const q of quoteWarnings(notes)) {
    findings.push({
      kind: 'warning_language',
      severity: 'medium',
      evidence: `Your notes say: "${q}"`,
      recommendation: 'You flagged this yourself. If it breaks no current hard rule, consider adding one that prevents it.',
    });
  }

  // 8. Not enough written to diagnose from.
  if (!imported && trade.thoughtProcess.trim().length < 20) {
    findings.push({
      kind: 'thin_notes',
      severity: 'low',
      evidence: 'The thought process is empty or very short.',
      recommendation: 'Write why you entered and what you expected. Without it, future reviews cannot separate a bad decision from a normal loss.',
    });
  }

  const order = { high: 0, medium: 1, low: 2 } as const;
  findings.sort((a, b) => order[a.severity] - order[b.severity]);

  // Summary.
  const record = strategy ? calcRates(others.filter((t) => t.strategyId === strategy.id)) : null;
  let summary: string;
  if (findings.length > 0) {
    summary = `${findings.length} issue${findings.length === 1 ? '' : 's'} found in your own entries for this loss.`;
  } else {
    summary = 'Your entries show no broken rule, missing checklist item, stop problem or warning language for this trade, so it looks like the strategy taking a normal loss.';
    if (record && record.total > 0) {
      summary += ` Your record with "${strategy!.name}" on other trades: ${record.wins} wins from ${record.total} (${Math.round(record.winRate * 100)}%).`;
    }
  }
  if (!strategy) summary += ' The linked strategy was not found, so rule and checklist checks were skipped.';

  return { tradeId: trade.id, findings, summary };
}
