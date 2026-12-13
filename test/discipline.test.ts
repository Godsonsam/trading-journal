import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { Strategy, Trade } from '../src/core/types.ts';
import { dayStrip, ruleStreak, rulesKept } from '../src/core/discipline.ts';

const ph = () => ({ tags: [], notes: '' });
let n = 0;
// Dates are built in local time at midday so the tests give the same answer in any time zone.
const at = (month: number, day: number) => new Date(2026, month - 1, day, 12, 0).toISOString();
const trade = (iso: string, over: Partial<Trade> = {}): Trade => ({
  id: `t${++n}`, strategyId: 's1', openedAt: iso, instrument: 'EURUSD', direction: 'Long', entry: 1.1, exit: 1.11,
  stopLoss: 1.095, takeProfit: 1.12, positionSize: 1, riskAmount: 50, pnl: 10, result: 'Win', session: 'London',
  conditionTags: [], conditionNotes: '', thoughtProcess: '', emotions: { before: ph(), during: ph(), after: ph() },
  screenshotIds: [], checklistChecked: ['c1'], ruleStatus: { r1: 'followed', r2: 'followed' }, ...over,
});
// Checklist c1 and rules r1, r2. Trades below tick c1 unless a test says otherwise.
const strat = (over: Partial<Strategy> = {}): Strategy => ({
  id: 's1', name: 'Sweep', directionPreference: 'Both', setupDescription: '', entryTypes: [],
  checklist: [{ id: 'c1', text: 'Bias ok' }], hardRules: [{ id: 'r1', text: 'Never move stop' }, { id: 'r2', text: 'Max 2 trades' }],
  exampleScreenshotIds: [], archived: false, createdAt: '2026-01-01T00:00:00Z', updatedAt: '2026-01-01T00:00:00Z', ...over,
});
const S = [strat()];
const broken = { ruleStatus: { r1: 'followed', r2: 'broken' } } as const;
const NOW = new Date(2026, 10, 12, 18, 0); // 12 Nov 2026, local

test('ruleStreak counts the newest clean trades up to the first broken one', () => {
  const ts = [trade(at(11, 6)), trade(at(11, 7), broken), trade(at(11, 8)), trade(at(11, 9)), trade(at(11, 10))];
  assert.equal(ruleStreak(ts, S), 3);
  assert.equal(ruleStreak([trade(at(11, 6)), trade(at(11, 7), broken)], S), 0);
  assert.equal(ruleStreak([], S), 0);
});

test('imported trades and trades whose strategy has nothing to confirm are ignored', () => {
  const ts = [
    trade(at(11, 8)),
    trade(at(11, 9), { source: 'import', ruleStatus: {}, checklistChecked: [] }),
    trade(at(11, 11), { source: 'import', ruleStatus: { r1: 'broken' } }),
    trade(at(11, 10), { strategyId: 's2', ruleStatus: {}, checklistChecked: [] }), // s2 has no checklist or rules
  ];
  const strategies = [strat(), strat({ id: 's2', checklist: [], hardRules: [] })];
  assert.equal(ruleStreak(ts, strategies), 1);
  assert.deepEqual(rulesKept(ts, strategies, 30, NOW), { checked: 1, clean: 1, rate: 1 });
});

test('an unticked checklist item or an unanswered rule makes a trade not clean', () => {
  const ts = [trade(at(11, 8)), trade(at(11, 9), { checklistChecked: [] }), trade(at(11, 10), { ruleStatus: { r1: 'followed' } }), trade(at(11, 11))];
  assert.equal(ruleStreak(ts, S), 1); // only the newest is clean before the first not-clean one
  assert.deepEqual(rulesKept(ts, S, 30, NOW), { checked: 4, clean: 2, rate: 0.5 });
  const strip = dayStrip(ts, S, 5, NOW).map((c) => c.state);
  assert.deepEqual(strip, ['clean', 'broken', 'broken', 'clean', 'none']);
});

test('rulesKept uses only the window and gives null when nothing was checked', () => {
  const ts = [trade(at(10, 1)), trade(at(11, 5)), trade(at(11, 6), broken), trade(at(11, 7)), trade(at(11, 8))];
  const r = rulesKept(ts, S, 30, NOW); // 1 Oct is 42 days back: outside
  assert.deepEqual(r, { checked: 4, clean: 3, rate: 0.75 });
  assert.deepEqual(rulesKept([], S, 30, NOW), { checked: 0, clean: 0, rate: null });
});

test('dayStrip: one cell per day ending today; broken beats clean; empty days are none', () => {
  const ts = [trade(at(11, 10)), trade(at(11, 10), broken), trade(at(11, 11)), trade(at(11, 12)), trade(at(11, 12))];
  const s = dayStrip(ts, S, 5, NOW);
  assert.deepEqual(s.map((c) => c.date), ['2026-11-08', '2026-11-09', '2026-11-10', '2026-11-11', '2026-11-12']);
  assert.deepEqual(s.map((c) => c.state), ['none', 'none', 'broken', 'clean', 'clean']);
  assert.deepEqual(s.map((c) => c.trades), [0, 0, 2, 1, 2]);
});

test('dayStrip skips imported trades', () => {
  const s = dayStrip([trade(at(11, 12), { source: 'import' })], S, 3, NOW);
  assert.deepEqual(s.map((c) => c.state), ['none', 'none', 'none']);
});
