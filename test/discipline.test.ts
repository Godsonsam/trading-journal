import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { Trade } from '../src/core/types.ts';
import { dayStrip, ruleStreak, rulesKept } from '../src/core/discipline.ts';

const ph = () => ({ tags: [], notes: '' });
let n = 0;
// Dates are built in local time at midday so the tests give the same answer in any time zone.
const at = (month: number, day: number) => new Date(2026, month - 1, day, 12, 0).toISOString();
const trade = (iso: string, over: Partial<Trade> = {}): Trade => ({
  id: `t${++n}`, strategyId: 's1', openedAt: iso, instrument: 'EURUSD', direction: 'Long', entry: 1.1, exit: 1.11,
  stopLoss: 1.095, takeProfit: 1.12, positionSize: 1, riskAmount: 50, pnl: 10, result: 'Win', session: 'London',
  conditionTags: [], conditionNotes: '', thoughtProcess: '', emotions: { before: ph(), during: ph(), after: ph() },
  screenshotIds: [], checklistChecked: [], ruleStatus: { r1: 'followed', r2: 'followed' }, ...over,
});
const broken = { ruleStatus: { r1: 'followed', r2: 'broken' } } as const;
const NOW = new Date(2026, 10, 12, 18, 0); // 12 Nov 2026, local

test('ruleStreak counts the newest clean trades up to the first broken one', () => {
  const ts = [trade(at(11, 6)), trade(at(11, 7), broken), trade(at(11, 8)), trade(at(11, 9)), trade(at(11, 10))];
  assert.equal(ruleStreak(ts), 3);
  assert.equal(ruleStreak([trade(at(11, 6)), trade(at(11, 7), broken)]), 0);
  assert.equal(ruleStreak([]), 0);
});

test('imported trades and trades with no rule answers are ignored', () => {
  const ts = [
    trade(at(11, 8)),
    trade(at(11, 9), { source: 'import', ruleStatus: {} }),
    trade(at(11, 10), { ruleStatus: {} }), // strategy had no rules
    trade(at(11, 11), { source: 'import', ruleStatus: { r1: 'broken' } }),
  ];
  assert.equal(ruleStreak(ts), 1);
  assert.deepEqual(rulesKept(ts, 30, NOW), { checked: 1, clean: 1, rate: 1 });
});

test('rulesKept uses only the window and gives null when nothing was checked', () => {
  const ts = [trade(at(10, 1)), trade(at(11, 5)), trade(at(11, 6), broken), trade(at(11, 7)), trade(at(11, 8))];
  const r = rulesKept(ts, 30, NOW); // 1 Oct is 42 days back: outside
  assert.deepEqual(r, { checked: 4, clean: 3, rate: 0.75 });
  assert.deepEqual(rulesKept([], 30, NOW), { checked: 0, clean: 0, rate: null });
});

test('dayStrip: one cell per day ending today; broken beats clean; empty days are none', () => {
  const ts = [trade(at(11, 10)), trade(at(11, 10), broken), trade(at(11, 11)), trade(at(11, 12)), trade(at(11, 12))];
  const s = dayStrip(ts, 5, NOW);
  assert.deepEqual(s.map((c) => c.date), ['2026-11-08', '2026-11-09', '2026-11-10', '2026-11-11', '2026-11-12']);
  assert.deepEqual(s.map((c) => c.state), ['none', 'none', 'broken', 'clean', 'clean']);
  assert.deepEqual(s.map((c) => c.trades), [0, 0, 2, 1, 2]);
});

test('dayStrip skips imported trades', () => {
  const s = dayStrip([trade(at(11, 12), { source: 'import' })], 3, NOW);
  assert.deepEqual(s.map((c) => c.state), ['none', 'none', 'none']);
});
