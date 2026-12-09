import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { Strategy, Trade } from '../src/core/types.ts';
import { byCondition, bySession, bestConditions, calcRates, equityCurve, rMultiple } from '../src/core/stats.ts';
import { filterTrades } from '../src/core/filter.ts';
import { validateTradeForSave } from '../src/core/validate.ts';
import { diagnoseLoss } from '../src/core/diagnose.ts';

const phase = (tags: string[] = [], notes = '') => ({ tags, notes });

const strategy: Strategy = {
  id: 's1',
  name: 'Liquidity Sweep',
  directionPreference: 'Both',
  setupDescription: 'Sweep then reclaim',
  entryTypes: ['Limit'],
  checklist: [
    { id: 'c1', text: 'HTF bias confirmed' },
    { id: 'c2', text: 'Liquidity swept' },
  ],
  hardRules: [{ id: 'r1', text: 'Never move stop' }],
  exampleScreenshotIds: [],
  archived: false,
  createdAt: '2026-01-01T00:00:00Z',
  updatedAt: '2026-01-01T00:00:00Z',
};

let n = 0;
function trade(over: Partial<Trade> = {}): Trade {
  n++;
  return {
    id: `t${n}`,
    strategyId: 's1',
    openedAt: `2026-11-0${(n % 9) + 1}T08:00:00Z`,
    instrument: 'EURUSD',
    direction: 'Long',
    entry: 1.1,
    exit: 1.11,
    stopLoss: 1.095,
    takeProfit: 1.12,
    positionSize: 1,
    riskAmount: 50,
    pnl: 100,
    result: 'Win',
    session: 'London',
    conditionTags: ['Trending'],
    conditionNotes: '',
    thoughtProcess: 'Swept the Asian low and reclaimed with displacement.',
    emotions: { before: phase(), during: phase(), after: phase() },
    screenshotIds: [],
    checklistChecked: ['c1', 'c2'],
    ruleStatus: { r1: 'followed' },
    ...over,
  };
}

// ---------- stats ----------
test('calcRates counts results and handles empty input', () => {
  const r = calcRates([trade(), trade(), trade({ result: 'Loss' }), trade({ result: 'Breakeven' })]);
  assert.equal(r.total, 4);
  assert.equal(r.winRate, 0.5);
  assert.equal(r.lossRate, 0.25);
  assert.equal(r.breakevenRate, 0.25);
  assert.deepEqual(calcRates([]).winRate, 0);
});

test('bySession and byCondition group correctly (tags overlap, case-insensitive)', () => {
  const ts = [
    trade({ session: 'London', conditionTags: ['Trending', 'News day'] }),
    trade({ session: 'New York', conditionTags: ['trending'], result: 'Loss' }),
    trade({ session: 'London', conditionTags: [] }),
  ];
  const sess = bySession(ts);
  assert.equal(sess.find((r) => r.key === 'London')!.total, 2);
  const cond = byCondition(ts);
  assert.equal(cond.find((r) => r.key.toLowerCase() === 'trending')!.total, 2);
  assert.equal(cond.find((r) => r.key === '(untagged)')!.total, 1);
});

test('bestConditions ranks reliable rows first and flags small samples', () => {
  const ts = [
    trade({ conditionTags: ['Ranging'], result: 'Win' }),
    trade({ conditionTags: ['Trending'], result: 'Win' }),
    trade({ conditionTags: ['Trending'], result: 'Win' }),
    trade({ conditionTags: ['Trending'], result: 'Loss' }),
  ];
  const rows = bestConditions(ts, [strategy], 3);
  assert.equal(rows[0].condition, 'Trending');
  assert.equal(rows[0].reliable, true);
  assert.equal(rows.find((r) => r.condition === 'Ranging')!.reliable, false);
});

test('rMultiple for long, short, and missing stop', () => {
  assert.equal(Math.round(rMultiple(trade({ entry: 100, stopLoss: 99, exit: 102 }))! * 100) / 100, 2);
  assert.equal(rMultiple(trade({ direction: 'Short', entry: 100, stopLoss: 101, exit: 99 })), 1);
  assert.equal(rMultiple(trade({ stopLoss: null })), null);
});

test('equityCurve accumulates in time order and counts skipped trades', () => {
  const ts = [
    trade({ id: 'a', openedAt: '2026-11-02T00:00:00Z', pnl: -50 }),
    trade({ id: 'b', openedAt: '2026-11-01T00:00:00Z', pnl: 100 }),
    trade({ id: 'c', openedAt: '2026-11-03T00:00:00Z', pnl: null }),
  ];
  const { points, skipped } = equityCurve(ts, 'pnl');
  assert.deepEqual(points.map((p) => p.value), [100, 50]);
  assert.equal(skipped, 1);
});

// ---------- filter ----------
test('filterTrades: AND across dimensions, OR within', () => {
  const ts = [
    trade({ session: 'London', result: 'Win', emotions: { before: phase(['Calm']), during: phase(), after: phase() } }),
    trade({ session: 'London', result: 'Loss', emotions: { before: phase(['FOMO']), during: phase(), after: phase() } }),
    trade({ session: 'Asian', result: 'Loss', emotions: { before: phase(['fomo']), during: phase(), after: phase() } }),
  ];
  assert.equal(filterTrades(ts, { sessions: ['London'], results: ['Loss'] }).length, 1);
  assert.equal(filterTrades(ts, { emotions: ['FOMO'] }).length, 2);
  assert.equal(filterTrades(ts, { sessions: ['London', 'Asian'] }).length, 3);
  assert.equal(filterTrades(ts, {}).length, 3);
});

// ---------- validation ----------
test('save is blocked until every checklist item is ticked', () => {
  const res = validateTradeForSave(trade({ checklistChecked: ['c1'] }), strategy, { isNew: true });
  assert.equal(res.ok, false);
  assert.ok(res.errors.some((e) => e.field === 'checklist:c2'));
  assert.equal(validateTradeForSave(trade(), strategy, { isNew: true }).ok, true);
});

test('each hard rule needs a followed/broken answer', () => {
  const res = validateTradeForSave(trade({ ruleStatus: {} }), strategy, { isNew: true });
  assert.ok(res.errors.some((e) => e.field === 'hardRules:r1'));
});

test('stop/target must be on the correct side; archived strategy blocks new trades only', () => {
  const bad = validateTradeForSave(trade({ stopLoss: 1.2 }), strategy, { isNew: true });
  assert.ok(bad.errors.some((e) => e.field === 'stopLoss'));
  const archived = { ...strategy, archived: true };
  assert.equal(validateTradeForSave(trade(), archived, { isNew: true }).ok, false);
  assert.equal(validateTradeForSave(trade(), archived, { isNew: false }).ok, true);
});

// ---------- loss diagnosis ----------
test('diagnoseLoss returns null for non-losses', () => {
  assert.equal(diagnoseLoss(trade(), strategy, []), null);
});

test('diagnoseLoss cites a broken rule and an exit beyond the stop with R', () => {
  const t = trade({ result: 'Loss', entry: 1.1, stopLoss: 1.095, exit: 1.09, ruleStatus: { r1: 'broken' } });
  const d = diagnoseLoss(t, strategy, [])!;
  const kinds = d.findings.map((f) => f.kind);
  assert.ok(kinds.includes('rule_broken'));
  assert.ok(kinds.includes('exit_beyond_stop'));
  const exit = d.findings.find((f) => f.kind === 'exit_beyond_stop')!;
  assert.match(exit.evidence, /-2\.00R/);
  assert.equal(d.findings[0].severity, 'high');
});

test('diagnoseLoss reports history for a negative emotion tag only with 3+ prior trades', () => {
  const fomo = () => ({ before: phase(['FOMO']), during: phase(), after: phase() });
  const past = [
    trade({ result: 'Loss', emotions: fomo() }),
    trade({ result: 'Loss', emotions: fomo() }),
    trade({ result: 'Win', emotions: fomo() }),
  ];
  const t = trade({ result: 'Loss', emotions: fomo() });
  const d = diagnoseLoss(t, strategy, [...past, t])!;
  const f = d.findings.find((x) => x.kind === 'negative_emotion')!;
  assert.match(f.evidence, /3 other trades.*2 lost \(67%\)/);
  const few = diagnoseLoss(t, strategy, [past[0], t])!;
  assert.doesNotMatch(few.findings.find((x) => x.kind === 'negative_emotion')!.evidence, /other trades/);
});

test('diagnoseLoss quotes the trader\'s own warning language', () => {
  const t = trade({ result: 'Loss', thoughtProcess: 'Setup looked fine. I moved my stop wider because I hoped it would turn.' });
  const d = diagnoseLoss(t, strategy, [])!;
  const f = d.findings.find((x) => x.kind === 'warning_language')!;
  assert.match(f.evidence, /moved my stop wider/);
});

test('diagnoseLoss on a clean loss does not invent problems', () => {
  const t = trade({ result: 'Loss', exit: 1.095, pnl: -50 });
  const history = [trade(), trade(), trade({ result: 'Loss' }), t];
  const d = diagnoseLoss(t, strategy, history)!;
  assert.equal(d.findings.length, 0);
  assert.match(d.summary, /normal loss/);
  assert.match(d.summary, /2 wins from 3 \(67%\)/);
});
