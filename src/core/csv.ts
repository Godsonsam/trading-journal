// CSV export and a small RFC 4180 parser (quotes, doubled quotes, embedded newlines, CRLF, BOM).
// The parser is generic on purpose: broker/platform column layouts are NOT assumed here.
import { gateOf } from './gate.ts';
import { rMultiple } from './stats.ts';
import type { Strategy, Trade } from './types.ts';

/**
 * Spreadsheet apps run text starting with = + @ (or - followed by a non-number) as a formula.
 * Journal notes are free text, so prefix those with an apostrophe on export.
 */
function guard(s: string): string {
  return /^[=+@\t\r]/.test(s) || /^-(?![\d.])/.test(s) ? `'${s}` : s;
}

function cell(v: string | number | null | undefined, isText = false): string {
  if (v === null || v === undefined) return '';
  let s = String(v);
  if (isText) s = guard(s);
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

const row = (cells: string[]) => cells.join(',');
const list = (a: string[]) => a.join(' | ');

const TRADE_COLUMNS = [
  'id', 'openedAt', 'instrument', 'direction', 'strategy', 'entry', 'exit', 'stopLoss', 'takeProfit',
  'positionSize', 'riskAmount', 'pnl', 'rMultiple', 'result', 'session', 'conditionTags', 'conditionNotes',
  'thoughtProcess', 'emotionsBefore', 'emotionsBeforeNotes', 'emotionsDuring', 'emotionsDuringNotes',
  'emotionsAfter', 'emotionsAfterNotes', 'checklistTicked', 'checklistMissing', 'rulesBroken', 'screenshots',
];

export function tradesToCsv(trades: Trade[], strategies: Strategy[]): string {
  const byId = new Map(strategies.map((s) => [s.id, s]));
  const lines = [row(TRADE_COLUMNS)];
  for (const t of trades) {
    const s = byId.get(t.strategyId);
    const broken = Object.entries(t.ruleStatus)
      .filter(([, v]) => v === 'broken')
      .map(([id]) => s?.hardRules.find((r) => r.id === id)?.text ?? id);
    const r = rMultiple(t);
    lines.push(
      row([
        cell(t.id), cell(t.openedAt), cell(t.instrument, true), cell(t.direction), cell(s?.name ?? t.strategyId, true),
        cell(t.entry), cell(t.exit), cell(t.stopLoss), cell(t.takeProfit), cell(t.positionSize), cell(t.riskAmount),
        cell(t.pnl), cell(r === null ? null : Number(r.toFixed(4))), cell(t.result), cell(t.session),
        cell(list(t.conditionTags), true), cell(t.conditionNotes, true), cell(t.thoughtProcess, true),
        cell(list(t.emotions.before.tags), true), cell(t.emotions.before.notes, true),
        cell(list(t.emotions.during.tags), true), cell(t.emotions.during.notes, true),
        cell(list(t.emotions.after.tags), true), cell(t.emotions.after.notes, true),
        cell(`${t.checklistChecked.length}/${s?.checklist.length ?? '?'}`), cell(list(gateOf(t, s).missing.map((c) => c.text)), true), cell(list(broken), true), cell(t.screenshotIds.length),
      ]),
    );
  }
  return lines.join('\r\n') + '\r\n';
}

export function strategiesToCsv(strategies: Strategy[]): string {
  const lines = [row(['id', 'name', 'directionPreference', 'archived', 'setupDescription', 'entryTypes', 'checklist', 'hardRules'])];
  for (const s of strategies) {
    lines.push(
      row([
        cell(s.id), cell(s.name, true), cell(s.directionPreference), cell(s.archived ? 'yes' : 'no'),
        cell(s.setupDescription, true), cell(list(s.entryTypes), true),
        cell(list(s.checklist.map((c) => c.text)), true), cell(list(s.hardRules.map((r) => r.text)), true),
      ]),
    );
  }
  return lines.join('\r\n') + '\r\n';
}

/** Parse CSV text into rows of strings. Skips fully empty lines. */
export function parseCsv(text: string): string[][] {
  const src = text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
  const rows: string[][] = [];
  let cur: string[] = [];
  let field = '';
  let quoted = false;
  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (quoted) {
      if (ch === '"') {
        if (src[i + 1] === '"') {
          field += '"';
          i++;
        } else quoted = false;
      } else field += ch;
    } else if (ch === '"' && field === '') quoted = true;
    else if (ch === ',') {
      cur.push(field);
      field = '';
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && src[i + 1] === '\n') i++;
      cur.push(field);
      field = '';
      if (cur.some((c) => c !== '')) rows.push(cur);
      cur = [];
    } else field += ch;
  }
  cur.push(field);
  if (cur.some((c) => c !== '')) rows.push(cur);
  return rows;
}
