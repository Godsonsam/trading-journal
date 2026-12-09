import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { Screenshot, Strategy, Trade } from '../src/core/types.ts';
import { applyImport, createBackup, daysSinceBackup, parseBackup, serializeBackup, type JournalData } from '../src/core/backup.ts';
import { parseCsv, strategiesToCsv, tradesToCsv } from '../src/core/csv.ts';

const ph = (tags: string[] = [], notes = '') => ({ tags, notes });

const strategy = (over: Partial<Strategy> = {}): Strategy => ({
  id: 's1', name: 'Sweep', directionPreference: 'Both', setupDescription: 'desc', entryTypes: ['Limit'],
  checklist: [{ id: 'c1', text: 'Bias ok' }], hardRules: [{ id: 'r1', text: 'Never move stop' }],
  exampleScreenshotIds: [], archived: false, createdAt: '2026-01-01T00:00:00Z', updatedAt: '2026-01-01T00:00:00Z', ...over,
});

const trade = (over: Partial<Trade> = {}): Trade => ({
  id: 't1', strategyId: 's1', openedAt: '2026-11-01T08:00:00Z', instrument: 'EURUSD', direction: 'Long',
  entry: 1.1, exit: 1.11, stopLoss: 1.095, takeProfit: 1.12, positionSize: 1, riskAmount: 50, pnl: 100,
  result: 'Win', session: 'London', conditionTags: ['Trending'], conditionNotes: '', thoughtProcess: 'ok',
  emotions: { before: ph(), during: ph(), after: ph() }, screenshotIds: [], checklistChecked: ['c1'],
  ruleStatus: { r1: 'followed' }, ...over,
});

const shot: Screenshot = { id: 'p1', mime: 'image/png', dataUrl: 'data:image/png;base64,AAAA', annotationsJson: '{"a":1}' };
const journal = (): JournalData => ({ strategies: [strategy()], trades: [trade({ screenshotIds: ['p1'] })], screenshots: [shot] });

test('backup round trip keeps everything, including screenshots', () => {
  const text = serializeBackup(createBackup(journal(), new Date('2026-11-12T00:00:00Z')));
  const res = parseBackup(text);
  assert.ok(res.ok);
  if (res.ok) {
    assert.deepEqual({ strategies: res.data.strategies, trades: res.data.trades, screenshots: res.data.screenshots }, journal());
    assert.equal(res.data.exportedAt, '2026-11-12T00:00:00.000Z');
    assert.deepEqual(res.warnings, []);
  }
});

test('parseBackup rejects bad input with clear errors and never throws', () => {
  assert.equal(parseBackup('not json').ok, false);
  assert.equal(parseBackup('{"app":"other"}').ok, false);
  const newer = parseBackup(JSON.stringify({ app: 'trading-journal', version: 99, strategies: [], trades: [], screenshots: [] }));
  assert.ok(!newer.ok && /newer/.test(newer.errors[0]));
  const badTrade = JSON.stringify({ ...createBackup(journal()), trades: [{ id: 'x' }] });
  const r = parseBackup(badTrade);
  assert.ok(!r.ok && r.errors[0] === 'Trade #1 is malformed.');
});

test('parseBackup warns about dangling links but still imports', () => {
  const j = journal();
  j.trades[0].strategyId = 'gone';
  j.screenshots = [];
  const r = parseBackup(serializeBackup(createBackup(j)));
  assert.ok(r.ok && r.warnings.length === 2);
});

test('merge adds new items, skips existing trades, newer strategy wins', () => {
  const existing = journal();
  const incoming: JournalData = {
    strategies: [strategy({ name: 'Sweep v2', updatedAt: '2026-06-01T00:00:00Z' }), strategy({ id: 's2', name: 'New' })],
    trades: [trade(), trade({ id: 't2' })],
    screenshots: [shot],
  };
  const out = applyImport(existing, incoming, 'merge');
  assert.equal(out.data.trades.length, 2);
  assert.equal(out.data.strategies.find((s) => s.id === 's1')!.name, 'Sweep v2');
  assert.deepEqual(out.added, { strategies: 2, trades: 1, screenshots: 0 });
  assert.deepEqual(out.skipped, { strategies: 0, trades: 1, screenshots: 1 });
  // an older incoming strategy must not overwrite a newer local one
  const older = applyImport(out.data, { strategies: [strategy({ name: 'Old', updatedAt: '2025-01-01T00:00:00Z' })], trades: [], screenshots: [] }, 'merge');
  assert.equal(older.data.strategies.find((s) => s.id === 's1')!.name, 'Sweep v2');
});

test('replace makes the file the whole journal', () => {
  const out = applyImport(journal(), { strategies: [], trades: [], screenshots: [] }, 'replace');
  assert.equal(out.data.trades.length, 0);
});

test('daysSinceBackup', () => {
  assert.equal(daysSinceBackup(null), null);
  assert.equal(daysSinceBackup('2026-11-02T00:00:00Z', new Date('2026-11-12T12:00:00Z')), 10);
});

test('CSV: header, values, R multiple, broken rules, strategy name', () => {
  const csv = tradesToCsv([trade({ ruleStatus: { r1: 'broken' } })], [strategy()]);
  const rows = parseCsv(csv);
  assert.equal(rows.length, 2);
  const rec = Object.fromEntries(rows[0].map((h, i) => [h, rows[1][i]]));
  assert.equal(rec.strategy, 'Sweep');
  assert.equal(rec.rMultiple, '2');
  assert.equal(rec.rulesBroken, 'Never move stop');
  assert.equal(rec.checklistTicked, '1/1');
  assert.equal(rows[0].length, rows[1].length);
});

test('CSV: commas, quotes and newlines survive a round trip', () => {
  const nasty = 'He said "wait", then\nentered early';
  const rows = parseCsv(tradesToCsv([trade({ thoughtProcess: nasty })], [strategy()]));
  const i = rows[0].indexOf('thoughtProcess');
  assert.equal(rows[1][i], nasty);
});

test('CSV: spreadsheet formula text is neutralised, negative numbers are not', () => {
  const rows = parseCsv(tradesToCsv([trade({ thoughtProcess: '=HYPERLINK("x")', pnl: -50 })], [strategy()]));
  assert.equal(rows[1][rows[0].indexOf('thoughtProcess')], `'=HYPERLINK("x")`);
  assert.equal(rows[1][rows[0].indexOf('pnl')], '-50');
});

test('parseCsv handles BOM, CRLF and blank lines; strategies export', () => {
  assert.deepEqual(parseCsv('﻿a,b\r\n1,"x,y"\r\n\r\n'), [['a', 'b'], ['1', 'x,y']]);
  assert.equal(parseCsv(strategiesToCsv([strategy()])).length, 2);
});
