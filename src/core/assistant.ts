// Rule-based assistant. No AI model: it matches keywords in the question to a fixed set of
// answers, and every number in an answer is computed from the user's own strategies and trades.
// If there is not enough data it says so instead of guessing.
import { diagnoseLoss, type FindingKind } from './diagnose.ts';
import { neglectedCriteria } from './gate.ts';
import { buildReview } from './review.ts';
import { bestConditions, calcRates, groupRates, bySession, type Rates } from './stats.ts';
import type { Strategy, Trade } from './types.ts';

export interface AssistantContext {
  strategies: Strategy[];
  trades: Trade[];
  selectedStrategyId: string | null;
  now?: Date;
}

const pct = (x: number) => `${Math.round(x * 100)}%`;
const record = (r: Rates) => `${r.wins}W / ${r.losses}L / ${r.breakevens}BE from ${r.total} trade${r.total === 1 ? '' : 's'} (${pct(r.winRate)} win rate)`;
const has = (q: string, words: string[]) => words.some((w) => q.includes(w));

/** The reminder shown when a strategy is selected. Checklist and hard rules, exactly as the user wrote them. */
export function strategyReminder(s: Strategy): string {
  const lines = [`**${s.name}** (${s.directionPreference} trades)`];
  lines.push('', '**Checklist before entry:**');
  lines.push(...(s.checklist.length ? s.checklist.map((c) => `- ${c.text}`) : ['- (no checklist items yet)']));
  lines.push('', '**Hard rules:**');
  lines.push(...(s.hardRules.length ? s.hardRules.map((r) => `- ${r.text}`) : ['- (no hard rules yet)']));
  return lines.join('\n');
}

const KIND_LABEL: Record<FindingKind, string> = {
  rule_broken: 'a hard rule was broken',
  checklist_incomplete: 'a checklist item was not confirmed before entry',
  rule_unanswered: 'a hard rule was left unanswered',
  missing_stop: 'no stop loss was recorded',
  exit_beyond_stop: 'the exit was beyond the stop',
  direction_mismatch: 'direction did not match the strategy',
  negative_emotion: 'a negative emotion was tagged',
  warning_language: 'your notes contain warning language',
  low_planned_rr: 'planned reward was smaller than risk',
  thin_notes: 'the thought process was empty or very short',
};

export function answerQuestion(question: string, ctx: AssistantContext): string {
  const q = question.toLowerCase();
  const selected = ctx.strategies.find((s) => s.id === ctx.selectedStrategyId);
  const wantsAll = has(q, ['all strategies', 'overall', 'everything', 'all my trades']);
  const scoped = selected && !wantsAll ? ctx.trades.filter((t) => t.strategyId === selected.id) : ctx.trades;
  const scopeLabel = selected && !wantsAll ? `"${selected.name}"` : 'all strategies';

  if (ctx.trades.length === 0 && !has(q, ['checklist', 'rule', 'remind'])) {
    return 'There are no trades in your journal yet, so I have nothing to analyse. Log a trade and ask again.';
  }

  // Neglected criteria: checklist items not ticked and rules not followed.
  if (has(q, ['neglect', 'skip', 'missing', 'not confirm', 'forget', 'forgot', 'unticked'])) {
    const rows = neglectedCriteria(scoped, ctx.strategies).filter((r) => r.missed > 0).slice(0, 5);
    if (rows.length === 0) return `Nothing in ${scopeLabel} has been left unticked or broken. Every checklist item and rule you logged was kept.`;
    const lines = [`Scope: ${scopeLabel}.`, '', '**What you miss most often before a trade:**'];
    for (const r of rows) {
      lines.push(`- "${r.text}": missed on ${r.missed} of ${r.applied} trades. When missed: ${record(r.whenMissed)}. When kept: ${record(r.whenKept)}.`);
    }
    if (rows.some((r) => r.whenMissed.total < 3 || r.whenKept.total < 3)) lines.push('', 'Small sample: fewer than 3 trades on one side for some lines, so treat the comparison with caution.');
    return lines.join('\n');
  }

  // Discipline: rule breaks.
  if (has(q, ['broke', 'broken', 'rule break', 'break my rule', 'discipline'])) {
    const withBroken = scoped.filter((t) => Object.values(t.ruleStatus).includes('broken'));
    if (withBroken.length === 0) return `No trade in ${scopeLabel} has a hard rule marked as broken.`;
    const clean = scoped.filter((t) => !Object.values(t.ruleStatus).includes('broken'));
    const counts = new Map<string, number>();
    for (const t of withBroken) {
      for (const [id, v] of Object.entries(t.ruleStatus)) {
        if (v !== 'broken') continue;
        const text = ctx.strategies.find((s) => s.id === t.strategyId)?.hardRules.find((r) => r.id === id)?.text ?? id;
        counts.set(text, (counts.get(text) ?? 0) + 1);
      }
    }
    const lines = [
      `Scope: ${scopeLabel}.`,
      `Trades with a broken rule: ${record(calcRates(withBroken))}.`,
      `Trades with every rule followed: ${record(calcRates(clean))}.`,
      '',
      '**Most broken rules:**',
      ...[...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 5).map(([t, n]) => `- "${t}": ${n} trade${n === 1 ? '' : 's'}`),
    ];
    if (withBroken.length < 3 || clean.length < 3) lines.push('', 'Small sample: fewer than 3 trades on one side, so treat the comparison with caution.');
    return lines.join('\n');
  }

  // Checklist / rules reminder.
  if (has(q, ['checklist', 'rules', 'reminder', 'remind'])) {
    return selected ? strategyReminder(selected) : 'No strategy is selected. Select one at the top and I will show its checklist and rules.';
  }

  // Latest loss.
  if (has(q, ['why did i lose', 'last loss', 'latest loss', 'recent loss', 'what went wrong'])) {
    const losses = scoped.filter((t) => t.result === 'Loss').sort((a, b) => Date.parse(b.openedAt) - Date.parse(a.openedAt));
    if (losses.length === 0) return `No losses recorded in ${scopeLabel}.`;
    const t = losses[0];
    const d = diagnoseLoss(t, ctx.strategies.find((s) => s.id === t.strategyId), ctx.trades)!;
    return [
      `Latest loss in ${scopeLabel}: ${t.instrument} ${t.direction}, ${t.openedAt.slice(0, 10)}.`,
      d.summary,
      ...d.findings.map((f) => `- ${f.evidence} ${f.recommendation}`),
    ].join('\n');
  }

  // Strategy ranking (always across all strategies).
  if (has(q, ['best strategy', 'which strategy', 'strategies', 'strategy performs'])) {
    const rows = groupRates(ctx.trades, (t) => [t.strategyId]).map((g) => ({ ...g, name: ctx.strategies.find((s) => s.id === g.key)?.name ?? g.key }));
    rows.sort((a, b) => b.winRate - a.winRate || b.total - a.total);
    const lines = ['**Strategies by win rate:**', ...rows.map((r) => `- ${r.name}: ${record(r)}`)];
    if (rows.some((r) => r.total < 10)) lines.push('', 'Some strategies have fewer than 10 trades. Rates on small samples move a lot with one trade.');
    return lines.join('\n');
  }

  if (has(q, ['session', 'london', 'asian', 'new york', 'overlap'])) {
    const rows = bySession(scoped);
    return [`**By session (${scopeLabel}):**`, ...rows.map((r) => `- ${r.key}: ${record(r)}`)].join('\n');
  }

  if (has(q, ['condition', 'market', 'trending', 'ranging'])) {
    const rows = bestConditions(scoped, ctx.strategies, 3).slice(0, 6);
    return [
      `**Strategy under market conditions (${scopeLabel}), best first:**`,
      ...rows.map((r) => `- ${r.strategyName} in "${r.condition}": ${record(r)}${r.reliable ? '' : ' [fewer than 3 trades]'}`),
    ].join('\n');
  }

  if (has(q, ['emotion', 'feel', 'fomo', 'mood'])) {
    // Only "before" and "during": "after" is a reaction to the result, not a cause.
    const rows = groupRates(scoped, (t) => [...t.emotions.before.tags, ...t.emotions.during.tags])
      .sort((a, b) => b.lossRate - a.lossRate || b.total - a.total)
      .slice(0, 6);
    if (rows.length === 0) return `No emotion tags recorded before or during trades in ${scopeLabel}.`;
    const lines = [`**Emotions before/during trades, highest loss rate first (${scopeLabel}):**`, ...rows.map((r) => `- ${r.key}: ${r.losses} losses from ${r.total} trade${r.total === 1 ? '' : 's'} (${pct(r.lossRate)})`)];
    if (rows.some((r) => r.total < 3)) lines.push('', 'Tags with fewer than 3 trades are too few to trust.');
    return lines.join('\n');
  }

  if (has(q, ['week', 'month', 'lately', 'recent', 'summary'])) {
    const days = q.includes('month') ? 30 : 7;
    const r = buildReview(scoped, ctx.strategies, days, ctx.now);
    if (r.rows.length === 0) return `No trades in the last ${days} days for ${scopeLabel}.`;
    const lines = [`**Last ${days} days (${scopeLabel}):** ${record(r.summary)}.`];
    if (r.summary.pnlTradeCount > 0) lines.push(`P/L entered on ${r.summary.pnlTradeCount} trades: ${Number(r.summary.pnl.toFixed(2))}.`);
    if (r.summary.tradesWithBrokenRules) lines.push(`Trades with a broken rule: ${r.summary.tradesWithBrokenRules}.`);
    if (r.summary.topEmotions.length) lines.push(`Most tagged emotions: ${r.summary.topEmotions.map((e) => `${e.tag} (${e.count})`).join(', ')}.`);
    return lines.join('\n');
  }

  if (has(q, ['feedback', 'improve', 'advice', 'what should', 'mistake'])) {
    const losses = scoped.filter((t) => t.result === 'Loss');
    const lines = [`Scope: ${scopeLabel}. Record: ${record(calcRates(scoped))}.`];
    if (losses.length === 0) return lines.concat('No losses recorded, so there is nothing to diagnose yet.').join('\n');
    const counts = new Map<FindingKind, number>();
    for (const t of losses) {
      const d = diagnoseLoss(t, ctx.strategies.find((s) => s.id === t.strategyId), ctx.trades);
      for (const kind of new Set(d?.findings.map((f) => f.kind) ?? [])) counts.set(kind, (counts.get(kind) ?? 0) + 1);
    }
    if (counts.size === 0) return lines.concat(`None of your ${losses.length} losses show a rule break, incomplete checklist, stop problem or warning language in your entries.`).join('\n');
    lines.push('', `**Most common issues across your ${losses.length} loss${losses.length === 1 ? '' : 'es'}:**`);
    for (const [kind, n] of [...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 3)) lines.push(`- ${KIND_LABEL[kind]}: ${n} of ${losses.length} losses`);
    return lines.join('\n');
  }

  return [
    'I can answer from your own data. Try asking:',
    '- "Show my checklist and rules"',
    '- "Why did I lose my last trade?"',
    '- "Which strategy performs best?"',
    '- "How do I do by session / market condition / emotion?"',
    '- "Did I break my rules?"',
    '- "What do I neglect before a trade?"',
    '- "Summary of this week / this month"',
    '- "Give me feedback"',
  ].join('\n');
}
