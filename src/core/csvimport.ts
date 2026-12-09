// Generic CSV trade import. It does NOT assume any broker's or platform's exact layout.
// guessMapping() suggests columns from common header names; the user confirms or fixes the
// mapping in the UI before anything is imported.
import type { Result, Session, Trade } from './types.ts';

export type ImportField = 'openedAt' | 'instrument' | 'direction' | 'entry' | 'exit' | 'stopLoss' | 'takeProfit' | 'positionSize' | 'pnl';
export type ColumnMap = Partial<Record<ImportField, number>>; // field -> column index

export const IMPORT_FIELDS: { field: ImportField; label: string; required: boolean }[] = [
  { field: 'openedAt', label: 'Open date/time', required: true },
  { field: 'instrument', label: 'Instrument / symbol', required: true },
  { field: 'direction', label: 'Direction (buy/sell, long/short)', required: true },
  { field: 'entry', label: 'Entry price', required: true },
  { field: 'exit', label: 'Exit price', required: false },
  { field: 'stopLoss', label: 'Stop loss', required: false },
  { field: 'takeProfit', label: 'Take profit', required: false },
  { field: 'positionSize', label: 'Size / volume', required: false },
  { field: 'pnl', label: 'Profit / loss', required: false },
];

const HINTS: Record<ImportField, string[]> = {
  openedAt: ['open time', 'opened', 'open date', 'time', 'date', 'datetime', 'entry time'],
  instrument: ['symbol', 'instrument', 'pair', 'ticker', 'item', 'market'],
  direction: ['type', 'side', 'direction', 'action'],
  entry: ['open price', 'entry price', 'entry', 'price', 'avg entry'],
  exit: ['close price', 'exit price', 'exit', 'avg exit'],
  stopLoss: ['s/l', 'sl', 'stop loss', 'stop'],
  takeProfit: ['t/p', 'tp', 'take profit', 'target'],
  positionSize: ['volume', 'size', 'lots', 'quantity', 'qty'],
  pnl: ['profit', 'p/l', 'pnl', 'net profit', 'realized pnl', 'realised pnl'],
};

/** Suggest a mapping from header names. Exact header match first, then "contains". Each column used once. */
export function guessMapping(headers: string[]): ColumnMap {
  const norm = headers.map((h) => h.trim().toLowerCase());
  const map: ColumnMap = {};
  const used = new Set<number>();
  for (const pass of ['exact', 'contains'] as const) {
    for (const f of Object.keys(HINTS) as ImportField[]) {
      if (map[f] !== undefined) continue;
      for (const hint of HINTS[f]) {
        const i = norm.findIndex((h, idx) => !used.has(idx) && (pass === 'exact' ? h === hint : h.includes(hint)));
        if (i >= 0) {
          map[f] = i;
          used.add(i);
          break;
        }
      }
    }
  }
  return map;
}

export const missingRequired = (m: ColumnMap): ImportField[] =>
  IMPORT_FIELDS.filter((f) => f.required && m[f.field] === undefined).map((f) => f.field);

/** "1,234.50", " 1.1 ", "" -> number or null. Does not guess locale formats like "1.234,50". */
export function parseNumber(s: string | undefined): number | null {
  if (s === undefined) return null;
  const t = s.replace(/[\s,]/g, '');
  if (t === '' || !/^-?\d*\.?\d+(e-?\d+)?$/i.test(t)) return null;
  return Number(t);
}

/** Accepts ISO strings and "YYYY.MM.DD HH:MM[:SS]". Time with no timezone is read as UTC (kept as written). */
export function parseDateTime(s: string | undefined): string | null {
  if (!s) return null;
  let t = s.trim().replace(/^(\d{4})\.(\d{2})\.(\d{2})/, '$1-$2-$3');
  if (/^\d{4}-\d{2}-\d{2} \d/.test(t)) t = t.replace(' ', 'T');
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2})?$/.test(t)) t += 'Z';
  const ms = Date.parse(t);
  return Number.isNaN(ms) ? null : new Date(ms).toISOString();
}

export function parseDirection(s: string | undefined): 'Long' | 'Short' | null {
  const t = (s ?? '').trim().toLowerCase();
  if (['buy', 'long', 'b', 'l'].includes(t)) return 'Long';
  if (['sell', 'short', 's'].includes(t)) return 'Short';
  return null;
}

/** Stable short hash so importing the same file twice does not create duplicates. */
function hash(s: string): string {
  let h = 5381;
  for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0;
  return (h >>> 0).toString(36);
}

export interface ImportOptions {
  strategyId: string;
  session: Session;
  existingIds: Set<string>;
}

export interface ImportResult {
  trades: Trade[];
  duplicates: number;
  errors: string[]; // "Row 5: ..."
}

/**
 * rows: the parsed CSV including the header row at index 0.
 * Result is Win/Loss/Breakeven from the entered profit; if there is no profit column value, from exit vs entry.
 */
export function importRows(rows: string[][], map: ColumnMap, opts: ImportOptions): ImportResult {
  const out: ImportResult = { trades: [], duplicates: 0, errors: [] };
  const miss = missingRequired(map);
  if (miss.length) {
    out.errors.push(`Map these required columns first: ${miss.join(', ')}.`);
    return out;
  }
  const seen = new Set<string>();
  const cell = (r: string[], f: ImportField) => (map[f] === undefined ? undefined : r[map[f] as number]);

  for (let i = 1; i < rows.length; i++) {
    const r = rows[i];
    const line = `Row ${i + 1}`;
    const openedAt = parseDateTime(cell(r, 'openedAt'));
    const direction = parseDirection(cell(r, 'direction'));
    const entry = parseNumber(cell(r, 'entry'));
    const instrument = (cell(r, 'instrument') ?? '').trim();
    if (!openedAt) { out.errors.push(`${line}: date/time not understood ("${cell(r, 'openedAt') ?? ''}").`); continue; }
    if (!direction) { out.errors.push(`${line}: direction not understood ("${cell(r, 'direction') ?? ''}"). Rows like balance or deposit are skipped this way.`); continue; }
    if (entry === null || entry <= 0) { out.errors.push(`${line}: entry price is missing or not a positive number.`); continue; }
    if (!instrument) { out.errors.push(`${line}: instrument is empty.`); continue; }

    const exit = parseNumber(cell(r, 'exit'));
    const pnl = parseNumber(cell(r, 'pnl'));
    let result: Result;
    if (pnl !== null) result = pnl > 0 ? 'Win' : pnl < 0 ? 'Loss' : 'Breakeven';
    else if (exit !== null) {
      const move = direction === 'Long' ? exit - entry : entry - exit;
      result = move > 0 ? 'Win' : move < 0 ? 'Loss' : 'Breakeven';
    } else { out.errors.push(`${line}: no profit and no exit price, so the result cannot be worked out.`); continue; }

    const id = `imp-${hash([openedAt, instrument, direction, entry, exit ?? '', pnl ?? ''].join('|'))}`;
    if (opts.existingIds.has(id) || seen.has(id)) { out.duplicates++; continue; }
    seen.add(id);

    out.trades.push({
      id, strategyId: opts.strategyId, openedAt, instrument, direction, entry, exit,
      stopLoss: parseNumber(cell(r, 'stopLoss')) || null, // 0 means "not set" in many exports
      takeProfit: parseNumber(cell(r, 'takeProfit')) || null,
      positionSize: parseNumber(cell(r, 'positionSize')), riskAmount: null, pnl, result,
      session: opts.session, conditionTags: [], conditionNotes: '', thoughtProcess: 'Imported from CSV.',
      emotions: { before: { tags: [], notes: '' }, during: { tags: [], notes: '' }, after: { tags: [], notes: '' } },
      screenshotIds: [], checklistChecked: [], ruleStatus: {}, source: 'import',
    });
  }
  return out;
}
