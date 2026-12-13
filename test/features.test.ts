import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { Strategy, Trade } from '../src/core/types.ts';
import { answerQuestion, strategyReminder } from '../src/core/assistant.ts';
import { buildReview } from '../src/core/review.ts';
import { guessMapping, importRows, parseDateTime, parseNumber } from '../src/core/csvimport.ts';
import { parseCsv } from '../src/core/csv.ts';
import { parseMarkdown } from '../src/core/markdown.ts';
import { diagnoseLoss } from '../src/core/diagnose.ts';

const ph = (tags: string[] = []) => ({ tags, notes: '' });
const strategy = (over: Partial<Strategy> = {}): Strategy => ({
  id: 's1', name: 'Sweep', directionPreference: 'Both', setupDescription: '', entryTypes: [],
  checklist: [{ id: 'c1', text: 'Bias ok' }], hardRules: [{ id: 'r1', text: 'Never move stop' }],
  exampleScreenshotIds: [], archived: false, createdAt: '2026-01-01T00:00:00Z', updatedAt: '2026-01-01T00:00:00Z', ...over,
});
let n = 0;
const trade = (over: Partial<Trade> = {}): Trade => ({
  id: `t${++n}`, strategyId: 's1', openedAt: '2026-11-10T08:00:00Z', instrument: 'EURUSD', direction: 'Long',
  entry: 1.1, exit: 1.11, stopLoss: 1.095, takeProfit: 1.12, positionSize: 1, riskAmount: 50, pnl: 100,
  result: 'Win', session: 'London', conditionTags: ['Trending'], conditionNotes: '', thoughtProcess: 'A reasonable note here.',
  emotions: { before: ph(), during: ph(), after: ph() }, screenshotIds: [], checklistChecked: ['c1'], ruleStatus: { r1: 'followed' }, ...over,
});
const NOW = new Date('2026-11-12T12:00:00Z');

// ---------- assistant ----------
test('reminder shows the checklist and rules exactly as written', () => {
  const t = strategyReminder(strategy());
  assert.match(t, /Bias ok/);
  assert.match(t, /Never move stop/);
});

test('assistant: no trades -> says so, does not invent', () => {
  const a = answerQuestion('which strategy is best?', { strategies: [strategy()], trades: [], selectedStrategyId: 's1' });
  assert.match(a, /no trades/i);
});

test('assistant: strategy ranking uses real counts and warns on small samples', () => {
  const s2 = strategy({ id: 's2', name: 'Breakout' });
  const trades = [trade(), trade(), trade({ result: 'Loss' }), trade({ strategyId: 's2', result: 'Loss' })];
  const a = answerQuestion('Which strategy performs best?', { strategies: [strategy(), s2], trades, selectedStrategyId: null });
  assert.match(a, /Sweep: 2W \/ 1L \/ 0BE from 3 trades \(67% win rate\)/);
  assert.match(a, /Breakout: 0W \/ 1L/);
  assert.match(a, /fewer than 10/);
  assert.ok(a.indexOf('Sweep') < a.indexOf('Breakout'));
});

test('assistant: scopes to the selected strategy unless asked for overall', () => {
  const s2 = strategy({ id: 's2', name: 'Breakout' });
  const trades = [trade(), trade({ strategyId: 's2', result: 'Loss', session: 'Asian' })];
  const ctx = { strategies: [strategy(), s2], trades, selectedStrategyId: 's1' };
  assert.doesNotMatch(answerQuestion('how do I do by session', ctx), /Asian/);
  assert.match(answerQuestion('how do I do by session overall', ctx), /Asian/);
});

test('assistant: emotions use before/during only and flag small samples', () => {
  const fomo = () => ({ before: ph(['FOMO']), during: ph(), after: ph(['Relieved']) });
  const trades = [trade({ result: 'Loss', emotions: fomo() }), trade({ result: 'Loss', emotions: fomo() }), trade({ result: 'Win', emotions: fomo() })];
  const a = answerQuestion('do my emotions affect results?', { strategies: [strategy()], trades, selectedStrategyId: null });
  assert.match(a, /FOMO: 2 losses from 3 trades \(67%\)/);
  assert.doesNotMatch(a, /Relieved/);
});

test('assistant: rule-break comparison', () => {
  const trades = [
    trade({ result: 'Loss', ruleStatus: { r1: 'broken' } }),
    trade({ result: 'Win', ruleStatus: { r1: 'followed' } }),
  ];
  const a = answerQuestion('did I break my rules?', { strategies: [strategy()], trades, selectedStrategyId: null });
  assert.match(a, /broken rule: 0W \/ 1L/);
  assert.match(a, /"Never move stop": 1 trade/);
  assert.match(a, /Small sample/);
});

test('assistant: feedback counts issues across losses from entries only', () => {
  const trades = [
    trade({ result: 'Loss', ruleStatus: { r1: 'broken' } }),
    trade({ result: 'Loss', ruleStatus: { r1: 'broken' } }),
    trade({ result: 'Loss', ruleStatus: { r1: 'followed' }, exit: 1.095 }),
  ];
  const a = answerQuestion('give me feedback', { strategies: [strategy()], trades, selectedStrategyId: null });
  assert.match(a, /a hard rule was broken: 2 of 3 losses/);
});

test('assistant: unknown question lists what it can answer', () => {
  const a = answerQuestion('what is the weather', { strategies: [strategy()], trades: [trade()], selectedStrategyId: null });
  assert.match(a, /Try asking/);
});

// ---------- review ----------
test('review: 7-day window, newest first, summary, broken rules, emotions', () => {
  const trades = [
    trade({ openedAt: '2026-11-11T09:00:00Z', result: 'Loss', pnl: -40, ruleStatus: { r1: 'broken' }, emotions: { before: ph(['FOMO']), during: ph(), after: ph(['FOMO']) } }),
    trade({ openedAt: '2026-11-09T09:00:00Z', pnl: 100 }),
    trade({ openedAt: '2026-10-20T09:00:00Z' }), // outside 7 days, inside 30
  ];
  const r7 = buildReview(trades, [strategy()], 7, NOW);
  assert.equal(r7.rows.length, 2);
  assert.equal(r7.rows[0].trade.openedAt, '2026-11-11T09:00:00Z');
  assert.deepEqual(r7.rows[0].brokenRules, ['Never move stop']);
  assert.equal(r7.summary.pnl, 60);
  assert.equal(r7.summary.tradesWithBrokenRules, 1);
  assert.deepEqual(r7.summary.topEmotions[0], { tag: 'FOMO', count: 2 });
  assert.equal(buildReview(trades, [strategy()], 30, NOW).rows.length, 3);
});

// ---------- csv import ----------
test('parseNumber / parseDateTime', () => {
  assert.equal(parseNumber('1,234.50'), 1234.5);
  assert.equal(parseNumber('abc'), null);
  assert.equal(parseNumber(''), null);
  assert.equal(parseDateTime('2026.11.10 08:30:00'), '2026-11-10T08:30:00.000Z');
  assert.equal(parseDateTime('2026-11-10T08:30:00Z'), '2026-11-10T08:30:00.000Z');
  assert.equal(parseDateTime('nonsense'), null);
});

test('guessMapping picks columns by header name, once each', () => {
  const m = guessMapping(['Open Time', 'Symbol', 'Type', 'Volume', 'Open Price', 'S/L', 'T/P', 'Close Price', 'Profit']);
  assert.deepEqual(m, { openedAt: 0, instrument: 1, direction: 2, entry: 4, exit: 7, stopLoss: 5, takeProfit: 6, positionSize: 3, pnl: 8 });
});

test('importRows: converts, derives result, skips bad rows with reasons, de-duplicates', () => {
  const csv = [
    'Open Time,Symbol,Type,Volume,Open Price,S/L,T/P,Close Price,Profit',
    '2026.11.10 08:30:00,EURUSD,buy,0.1,1.1000,1.0950,0,1.1050,50',
    '2026.11.10 09:00:00,GBPUSD,sell,0.1,1.3000,0,0,1.3040,-40',
    '2026.11.10 10:00:00,,balance,0,0,0,0,0,500',
    '2026.11.10 08:30:00,EURUSD,buy,0.1,1.1000,1.0950,0,1.1050,50',
  ].join('\n');
  const rows = parseCsv(csv);
  const res = importRows(rows, guessMapping(rows[0]), { strategyId: 's1', session: 'London', existingIds: new Set() });
  assert.equal(res.trades.length, 2);
  assert.equal(res.trades[0].result, 'Win');
  assert.equal(res.trades[0].takeProfit, null); // 0 means not set
  assert.equal(res.trades[0].stopLoss, 1.095);
  assert.equal(res.trades[1].result, 'Loss');
  assert.equal(res.trades[1].direction, 'Short');
  assert.equal(res.duplicates, 1);
  assert.equal(res.errors.length, 1);
  assert.match(res.errors[0], /^Row 4: direction not understood/);
  // re-importing the same file adds nothing
  const again = importRows(rows, guessMapping(rows[0]), { strategyId: 's1', session: 'London', existingIds: new Set(res.trades.map((t) => t.id)) });
  assert.equal(again.trades.length, 0);
  assert.equal(again.duplicates, 3);
});

test('importRows refuses when required columns are unmapped', () => {
  const res = importRows([['a', 'b'], ['1', '2']], {}, { strategyId: 's1', session: 'London', existingIds: new Set() });
  assert.equal(res.trades.length, 0);
  assert.match(res.errors[0], /Map these required columns/);
});

test('diagnosis does not blame imported losses for missing checklist or notes', () => {
  const imported = trade({ result: 'Loss', source: 'import', checklistChecked: [], ruleStatus: {}, thoughtProcess: 'Imported from CSV.', exit: 1.095 });
  const d = diagnoseLoss(imported, strategy(), [])!;
  assert.deepEqual(d.findings.map((f) => f.kind), []);
});

// ---------- markdown ----------
test('markdown: blocks and inline, and HTML stays plain text', () => {
  const b = parseMarkdown('# Plan\nSwept **Asian low**, then *reclaim*.\n\n- one\n- two\n\n```\ncode <b>x</b>\n```\n<script>alert(1)</script>');
  assert.equal(b[0].t, 'heading');
  assert.deepEqual((b[1] as any).inline.map((i: any) => i.t), ['text', 'bold', 'text', 'italic', 'text']);
  assert.equal((b[2] as any).items.length, 2);
  assert.equal((b[3] as any).v, 'code <b>x</b>');
  assert.deepEqual((b[4] as any).inline, [{ t: 'text', v: '<script>alert(1)</script>' }]);
});

// ---------- items added after a trade was saved ----------
import { validateTradeForSave } from '../src/core/validate.ts';
import { gateOf } from '../src/core/gate.ts';

test('checklist item added after a trade was saved does not apply to that trade', () => {
  const strat = strategy({
    checklist: [{ id: 'c1', text: 'Bias ok' }, { id: 'c2', text: 'New item', addedAt: '2026-11-11T00:00:00Z' }],
  });
  const old = trade({ savedAt: '2026-11-10T09:00:00Z', result: 'Loss', exit: 1.095, checklistChecked: ['c1'] });
  assert.equal(validateTradeForSave(old, strat, { isNew: false }).ok, true);
  assert.deepEqual(diagnoseLoss(old, strat, [])!.findings.map((f) => f.kind), []);
  // a brand-new trade (no savedAt yet) is judged on it: unticked is recorded as missing, not blocked
  const fresh = trade({ checklistChecked: ['c1'] });
  assert.equal(validateTradeForSave(fresh, strat, { isNew: true }).ok, true);
  assert.deepEqual(gateOf(fresh, strat).missing.map((c) => c.id), ['c2']);
  assert.deepEqual(gateOf(old, strat).missing, []);
});
