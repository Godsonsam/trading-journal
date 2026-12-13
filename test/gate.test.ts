import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { Strategy, Trade } from '../src/core/types.ts';
import { gateOf, gateProblems, neglectedCriteria } from '../src/core/gate.ts';
import { diagnoseLoss } from '../src/core/diagnose.ts';
import { buildReview } from '../src/core/review.ts';
import { tradesToCsv } from '../src/core/csv.ts';

const ph = () => ({ tags: [], notes: '' });
const strat: Strategy = {
  id: 's1', name: 'Sweep', directionPreference: 'Both', setupDescription: '', entryTypes: [],
  checklist: [{ id: 'c1', text: 'Bias marked' }, { id: 'c2', text: 'Liquidity swept' }],
  hardRules: [{ id: 'r1', text: 'Never move stop' }],
  exampleScreenshotIds: [], archived: false, createdAt: '2026-01-01T00:00:00Z', updatedAt: '2026-01-01T00:00:00Z',
};
let n = 0;
const trade = (over: Partial<Trade> = {}): Trade => ({
  id: `t${++n}`, strategyId: 's1', openedAt: '2026-11-10T08:00:00Z', instrument: 'EURUSD', direction: 'Long',
  entry: 1.1, exit: 1.11, stopLoss: 1.095, takeProfit: 1.12, positionSize: 1, riskAmount: 50, pnl: 100,
  result: 'Win', session: 'London', conditionTags: [], conditionNotes: '', thoughtProcess: 'A reasonable note here.',
  emotions: { before: ph(), during: ph(), after: ph() }, screenshotIds: [], checklistChecked: ['c1', 'c2'], ruleStatus: { r1: 'followed' }, ...over,
});

test('gateOf: unticked items are missing, broken and unanswered rules are separate', () => {
  const g = gateOf(trade({ checklistChecked: ['c1'], ruleStatus: {} }), strat);
  assert.deepEqual(g.missing.map((c) => c.id), ['c2']);
  assert.deepEqual(g.unanswered.map((r) => r.id), ['r1']);
  assert.equal(g.clean, false);
  assert.deepEqual(gateProblems(g), ['Not confirmed: Liquidity swept', 'Rule not answered: Never move stop']);
  assert.equal(gateOf(trade({ ruleStatus: { r1: 'broken' } }), strat).broken.length, 1);
  assert.equal(gateOf(trade(), strat).clean, true);
});

test('gateOf: imported trades and missing strategies say nothing', () => {
  assert.equal(gateOf(trade({ source: 'import', checklistChecked: [] }), strat).counts, false);
  assert.equal(gateOf(trade(), undefined).counts, false);
});

test('loss diagnosis names the missing criterion, and quotes history once it is 3+ other trades', () => {
  const loss = trade({ result: 'Loss', exit: 1.09, checklistChecked: ['c1'] });
  const alone = diagnoseLoss(loss, strat, [])!;
  const f = alone.findings.find((x) => x.kind === 'checklist_incomplete')!;
  assert.match(f.evidence, /Not confirmed before entry: "Liquidity swept"/);
  assert.doesNotMatch(f.evidence, /also skipped/);
  const history = [
    trade({ result: 'Loss', checklistChecked: ['c1'] }), trade({ result: 'Loss', checklistChecked: ['c1'] }),
    trade({ result: 'Win', checklistChecked: ['c1'] }), trade({ result: 'Win' }),
  ];
  const withHistory = diagnoseLoss(loss, strat, history)!.findings.find((x) => x.kind === 'checklist_incomplete')!;
  assert.match(withHistory.evidence, /skipped it on 3 other trades; 2 of those lost \(67%\)/);
});

test('loss diagnosis flags an unanswered hard rule without calling it broken', () => {
  const d = diagnoseLoss(trade({ result: 'Loss', exit: 1.09, ruleStatus: {} }), strat, [])!;
  assert.ok(d.findings.some((f) => f.kind === 'rule_unanswered'));
  assert.ok(!d.findings.some((f) => f.kind === 'rule_broken'));
});

test('review lists missing criteria per trade and the most missed overall', () => {
  const now = new Date('2026-11-12T12:00:00Z');
  const ts = [trade({ checklistChecked: ['c1'] }), trade({ checklistChecked: ['c1'] }), trade({ checklistChecked: [] }), trade()];
  const r = buildReview(ts, [strat], 7, now);
  assert.equal(r.summary.tradesWithMissing, 3);
  assert.deepEqual(r.summary.topMissing, [{ text: 'Liquidity swept', count: 3 }, { text: 'Bias marked', count: 1 }]);
  assert.ok(r.rows.some((row) => row.missingCriteria.length === 2));
});

test('neglectedCriteria: missed counts and results when missed versus kept', () => {
  const ts = [
    trade({ checklistChecked: ['c1'], result: 'Loss' }), trade({ checklistChecked: ['c1'], result: 'Loss' }),
    trade({ checklistChecked: ['c1'], result: 'Win' }), trade({ result: 'Win' }), trade({ result: 'Win' }),
    trade({ source: 'import', checklistChecked: [] }),
  ];
  const rows = neglectedCriteria(ts, [strat]);
  const swept = rows.find((r) => r.itemId === 'c2')!;
  assert.equal(swept.applied, 5); // the imported trade is excluded
  assert.equal(swept.missed, 3);
  assert.equal(swept.whenMissed.losses, 2);
  assert.equal(swept.whenKept.wins, 2);
  assert.equal(rows[0].itemId, 'c2'); // most missed first
  assert.equal(rows.find((r) => r.itemId === 'c1')!.missed, 0);
});

test('CSV export has a checklistMissing column', () => {
  const csv = tradesToCsv([trade({ checklistChecked: ['c1'] })], [strat]);
  const [head, line] = csv.split('\r\n');
  assert.ok(head.split(',').includes('checklistMissing'));
  assert.match(line, /Liquidity swept/);
});

import { answerQuestion } from '../src/core/assistant.ts';
test('assistant: "what do I neglect" lists the most missed criteria from real counts', () => {
  const ts = [trade({ checklistChecked: ['c1'], result: 'Loss' }), trade({ checklistChecked: ['c1'] }), trade()];
  const a = answerQuestion('What do I neglect before a trade?', { strategies: [strat], trades: ts, selectedStrategyId: 's1' });
  assert.match(a, /"Liquidity swept": missed on 2 of 3 trades/);
  const none = answerQuestion('what do I skip', { strategies: [strat], trades: [trade()], selectedStrategyId: 's1' });
  assert.match(none, /Every checklist item and rule you logged was kept/);
});
