// These use text I wrote to look like OCR output. They prove the parsing rules.
// They do NOT prove how well Tesseract reads real screenshots; that needs real images.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { normalizeNumber, parseTradeText } from '../src/core/ocrparse.ts';

test('normalizeNumber handles dots, decimal commas, thousands, and refuses ambiguity', () => {
  assert.equal(normalizeNumber('1.1000'), 1.1);
  assert.equal(normalizeNumber('1,0950'), 1.095);
  assert.equal(normalizeNumber('1,234.50'), 1234.5);
  assert.equal(normalizeNumber('1.234,50'), 1234.5);
  assert.equal(normalizeNumber('1,234'), null); // thousands or decimals: cannot tell
  assert.equal(normalizeNumber('1.2.3'), null);
  assert.equal(normalizeNumber('-12.5'), -12.5);
  assert.equal(normalizeNumber('1.1000.'), 1.1);
  assert.equal(normalizeNumber('abc'), null);
});

test('labelled screenshot text fills everything it shows', () => {
  const p = parseTradeText('EURUSD Long\nEntry: 1.1000\nStop: 1.0950\nTarget: 1.1100\nQty 0.5\n2026-11-10 08:30:00');
  assert.equal(p.instrument?.value, 'EURUSD');
  assert.equal(p.direction?.value, 'Long');
  assert.equal(p.entry?.value, 1.1);
  assert.equal(p.stopLoss?.value, 1.095);
  assert.equal(p.takeProfit?.value, 1.11);
  assert.equal(p.positionSize?.value, 0.5);
  assert.equal(p.openedAtLocal?.value, '2026-11-10T08:30');
  assert.equal(p.entry?.source, 'Entry: 1.1000');
  assert.deepEqual(p.warnings, []);
});

test('unlabelled numbers are never guessed (history-row style text)', () => {
  const p = parseTradeText('2026.11.10 08:30:00 buy 0.10 EURUSD 1.10000 1.09500 1.11000 2026.11.10 09:45:00 1.10500 50.00');
  assert.equal(p.entry, undefined);
  assert.equal(p.stopLoss, undefined);
  assert.equal(p.takeProfit, undefined);
  assert.equal(p.instrument?.value, 'EURUSD');
  assert.equal(p.direction?.value, 'Long');
  assert.equal(p.openedAtLocal?.value, '2026-11-10T08:30'); // earliest of the two times
  assert.match(p.warnings.join(' '), /Several times/);
});

test('"Take Profit" is a target, not money profit', () => {
  const p = parseTradeText('Take Profit 1.1100\nProfit 52.30');
  assert.equal(p.takeProfit?.value, 1.11);
  assert.equal(p.pnl?.value, 52.3);
});

test('buy and sell both on screen -> direction left blank', () => {
  const p = parseTradeText('Sell  Buy  EURUSD');
  assert.equal(p.direction, undefined);
  assert.match(p.warnings.join(' '), /Both buy/);
});

test('conflicting values for one label are dropped with a warning', () => {
  const p = parseTradeText('Entry 1.1000 ... Entry 1.2000');
  assert.equal(p.entry, undefined);
  assert.match(p.warnings.join(' '), /different values \(1.1, 1.2\)/);
});

test('ambiguous number is skipped with a warning', () => {
  const p = parseTradeText('Entry 1,234');
  assert.equal(p.entry, undefined);
  assert.match(p.warnings.join(' '), /ambiguous/);
});

test('several instruments -> none filled', () => {
  const p = parseTradeText('EURUSD GBPUSD Entry 1.1');
  assert.equal(p.instrument, undefined);
  assert.match(p.warnings.join(' '), /Several instruments/);
});

test('metals and crypto symbols are recognised', () => {
  assert.equal(parseTradeText('XAUUSD').instrument?.value, 'XAUUSD');
  assert.equal(parseTradeText('BTC/USDT').instrument?.value, 'BTCUSDT');
  assert.equal(parseTradeText('HELLOWORLD').instrument, undefined);
});

test('direction is inferred from the prices when no word says it', () => {
  const long = parseTradeText('Entry 1.1000 SL 1.0950 TP 1.1100');
  assert.equal(long.direction?.value, 'Long');
  assert.equal(long.direction?.how, 'inferred');
  const short = parseTradeText('Entry 1.1000 SL 1.1050 TP 1.0900');
  assert.equal(short.direction?.value, 'Short');
});

test('prices on the wrong side of entry raise a warning', () => {
  const p = parseTradeText('Long\nEntry 1.1000\nSL 1.1050\nTP 1.1100');
  assert.match(p.warnings.join(' '), /Stop loss is on the wrong side/);
});

test('date formats: ISO, dotted, day-month-name, month-name with AM/PM', () => {
  assert.equal(parseTradeText('2026-11-10T08:30:00').openedAtLocal?.value, '2026-11-10T08:30');
  assert.equal(parseTradeText('2026.11.10 08:30').openedAtLocal?.value, '2026-11-10T08:30');
  assert.equal(parseTradeText('10 Nov 2026, 14:05').openedAtLocal?.value, '2026-11-10T14:05');
  assert.equal(parseTradeText('Nov 10, 2026 8:30 PM').openedAtLocal?.value, '2026-11-10T20:30');
  assert.equal(parseTradeText('Nov 10, 2026 12:15 AM').openedAtLocal?.value, '2026-11-10T00:15');
  assert.equal(parseTradeText('2026-13-45 08:30').openedAtLocal, undefined); // impossible date
});

test('text with nothing useful returns nothing and no crash', () => {
  const p = parseTradeText('');
  const filled = Object.entries(p).filter(([, v]) => v !== undefined).map(([k]) => k);
  assert.deepEqual(filled, ['warnings']);
  assert.deepEqual(p.warnings, []);
});
