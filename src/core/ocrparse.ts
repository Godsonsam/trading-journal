// Turns text read from a screenshot (OCR output) into suggested trade fields.
//
// Rules that keep it honest:
//  - A price is only taken when it sits right after a label such as "Entry", "SL", "TP", "Target".
//    Unlabelled numbers are never guessed.
//  - If the same label shows different values, nothing is filled for it and a warning is given.
//  - Ambiguous numbers like "1,234" (thousands or decimals?) are skipped with a warning.
//  - Every suggestion carries the exact text it came from, so the user can check it.
import type { Direction } from './types.ts';

export interface Found<T> {
  value: T;
  /** The text the value was read from. */
  source: string;
  /** labeled: after a label. pattern: matched a known shape. inferred: worked out from other fields. */
  how: 'labeled' | 'pattern' | 'inferred';
}

export interface ParsedTrade {
  instrument?: Found<string>;
  direction?: Found<Direction>;
  /** Value for <input type="datetime-local">: YYYY-MM-DDTHH:mm, exactly as written on the screenshot. */
  openedAtLocal?: Found<string>;
  entry?: Found<number>;
  exit?: Found<number>;
  stopLoss?: Found<number>;
  takeProfit?: Found<number>;
  positionSize?: Found<number>;
  pnl?: Found<number>;
  warnings: string[];
}

/** "1,0950" -> 1.095, "1,234.50" -> 1234.5, "1.234,50" -> 1234.5, "1,234" -> null (cannot tell). */
export function normalizeNumber(raw: string): number | null {
  let s = raw.trim().replace(/^\+/, '').replace(/[.,]+$/, '');
  const neg = s.startsWith('-');
  if (neg) s = s.slice(1);
  if (!/^\d[\d.,]*$/.test(s)) return null;
  const hasDot = s.includes('.');
  const hasComma = s.includes(',');
  let out: string;
  if (hasDot && hasComma) {
    out = s.lastIndexOf(',') > s.lastIndexOf('.') ? s.replace(/\./g, '').replace(',', '.') : s.replace(/,/g, '');
  } else if (hasComma) {
    if (/^\d{1,3}(,\d{3})+$/.test(s)) return null; // thousands separator or decimal comma: cannot tell
    if (!/^\d+,\d+$/.test(s)) return null;
    out = s.replace(',', '.');
  } else if (hasDot) {
    if ((s.match(/\./g) ?? []).length > 1) return null;
    out = s;
  } else {
    out = s;
  }
  const n = Number(out);
  if (!Number.isFinite(n)) return null;
  return neg ? -n : n;
}

/** First number after one of the labels. Conflicting values cancel each other out. */
function labeled(text: string, label: string, name: string, warnings: string[]): Found<number> | undefined {
  const re = new RegExp(`\\b(?:${label})\\s*[:=@]?\\s*([-+]?\\d[\\d.,]*)`, 'gi');
  const hits: { n: number; src: string }[] = [];
  for (const m of text.matchAll(re)) {
    const n = normalizeNumber(m[1]);
    if (n === null) {
      warnings.push(`${name}: could not read "${m[1]}" (ambiguous or malformed), so it was left blank.`);
      continue;
    }
    hits.push({ n, src: m[0].replace(/\s+/g, ' ').trim() });
  }
  if (hits.length === 0) return undefined;
  const distinct = [...new Set(hits.map((h) => h.n))];
  if (distinct.length > 1) {
    warnings.push(`${name}: the screenshot shows different values (${distinct.join(', ')}), so it was left blank.`);
    return undefined;
  }
  return { value: hits[0].n, source: hits[0].src, how: 'labeled' };
}

// ---- instrument ----
const FIAT = ['USD', 'EUR', 'GBP', 'JPY', 'CHF', 'AUD', 'NZD', 'CAD'];
const BASES = new Set([...FIAT, 'XAU', 'XAG', 'BTC', 'ETH', 'SOL', 'XRP', 'LTC', 'ADA', 'BNB']);
const QUOTES = new Set([...FIAT, 'USDT']);

function findInstruments(text: string): string[] {
  const found = new Set<string>();
  for (const m of text.matchAll(/\b[A-Z]{3,4}\/?[A-Z]{3,4}\b/g)) {
    const tok = m[0].replace('/', '');
    for (const cut of [3, 4]) {
      if (tok.length > cut && BASES.has(tok.slice(0, cut)) && QUOTES.has(tok.slice(cut)) && tok.slice(0, cut) !== tok.slice(cut)) {
        found.add(tok);
        break;
      }
    }
  }
  return [...found];
}

// ---- date and time ----
const MON = 'jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec';
const p2 = (n: number) => String(n).padStart(2, '0');

function build(y: number, mo: number, d: number, h: number, mi: number, ampm?: string): string | null {
  let hour = h;
  if (ampm) {
    if (h < 1 || h > 12) return null;
    hour = (h % 12) + (ampm.toUpperCase() === 'PM' ? 12 : 0);
  }
  if (mo < 1 || mo > 12 || d < 1 || d > 31 || hour > 23 || mi > 59 || y < 2000 || y > 2100) return null;
  return `${y}-${p2(mo)}-${p2(d)}T${p2(hour)}:${p2(mi)}`;
}

function findTimes(text: string): { local: string; src: string }[] {
  const out: { local: string; src: string }[] = [];
  const add = (local: string | null, src: string) => { if (local) out.push({ local, src: src.replace(/\s+/g, ' ').trim() }); };
  const tail = '[,\\s]+(\\d{1,2}):(\\d{2})(?::\\d{2})?(?:\\s?(AM|PM))?';
  for (const m of text.matchAll(new RegExp(`(\\d{4})[-./](\\d{1,2})[-./](\\d{1,2})[T\\s]+(\\d{1,2}):(\\d{2})(?::\\d{2})?(?:\\s?(AM|PM))?`, 'gi'))) {
    add(build(+m[1], +m[2], +m[3], +m[4], +m[5], m[6]), m[0]);
  }
  for (const m of text.matchAll(new RegExp(`(\\d{1,2})\\s+(${MON})[a-z]*\\.?,?\\s+(\\d{4})${tail}`, 'gi'))) {
    add(build(+m[3], MON.split('|').indexOf(m[2].toLowerCase()) + 1, +m[1], +m[4], +m[5], m[6]), m[0]);
  }
  for (const m of text.matchAll(new RegExp(`\\b(${MON})[a-z]*\\.?\\s+(\\d{1,2}),?\\s+(\\d{4})${tail}`, 'gi'))) {
    add(build(+m[3], MON.split('|').indexOf(m[1].toLowerCase()) + 1, +m[2], +m[4], +m[5], m[6]), m[0]);
  }
  return out;
}

export function parseTradeText(text: string): ParsedTrade {
  const warnings: string[] = [];
  const r: ParsedTrade = { warnings };

  r.entry = labeled(text, 'entry\\s+price|entry|open\\s+price|price\\s+open|opened\\s+at', 'Entry', warnings);
  r.exit = labeled(text, 'close\\s+price|closed\\s+at|exit\\s+price|exit', 'Exit', warnings);
  r.stopLoss = labeled(text, 'stop\\s*loss|stop|s\\/l|sl', 'Stop loss', warnings);
  r.takeProfit = labeled(text, 'take\\s*profit|target|t\\/p|tp', 'Take profit', warnings);
  r.positionSize = labeled(text, 'volume|lots?|size|qty|quantity', 'Position size', warnings);
  // "Take Profit 1.1100" must not be read as money profit, so the label may not follow "take".
  r.pnl = labeled(text, '(?<!take\\s*)profit|p\\/l|pnl', 'Profit/loss', warnings);

  // Instrument: only when exactly one is on the screenshot.
  const instruments = findInstruments(text);
  if (instruments.length === 1) r.instrument = { value: instruments[0], source: instruments[0], how: 'pattern' };
  else if (instruments.length > 1) warnings.push(`Several instruments appear (${instruments.join(', ')}), so none was filled.`);

  // Direction: only when the screenshot uses words from one side only (Buy and Sell both appear on most order panels).
  const longWord = /\b(buy|long)\b/i.exec(text);
  const shortWord = /\b(sell|short)\b/i.exec(text);
  if (longWord && !shortWord) r.direction = { value: 'Long', source: longWord[0], how: 'pattern' };
  else if (shortWord && !longWord) r.direction = { value: 'Short', source: shortWord[0], how: 'pattern' };
  else if (longWord && shortWord) warnings.push('Both buy/long and sell/short words appear, so direction was left blank.');

  // Time: if several, the earliest is the likely open time.
  const times = findTimes(text).sort((a, b) => a.local.localeCompare(b.local));
  if (times.length > 0) {
    r.openedAtLocal = { value: times[0].local, source: times[0].src, how: times.length === 1 ? 'pattern' : 'inferred' };
    if (times.length > 1) warnings.push(`Several times appear; the earliest (${times[0].local.replace('T', ' ')}) was used as the open time. Check it.`);
  }

  // Direction from the prices, only if the words did not settle it.
  if (!r.direction && r.entry) {
    const e = r.entry.value;
    const stopSide = r.stopLoss ? Math.sign(r.stopLoss.value - e) : 0;
    const tpSide = r.takeProfit ? Math.sign(r.takeProfit.value - e) : 0;
    if (stopSide < 0 && tpSide >= 0) r.direction = { value: 'Long', source: 'stop below entry', how: 'inferred' };
    else if (stopSide > 0 && tpSide <= 0) r.direction = { value: 'Short', source: 'stop above entry', how: 'inferred' };
    else if (stopSide === 0 && tpSide > 0) r.direction = { value: 'Long', source: 'target above entry', how: 'inferred' };
    else if (stopSide === 0 && tpSide < 0) r.direction = { value: 'Short', source: 'target below entry', how: 'inferred' };
  }

  // Sanity check what was read.
  if (r.direction && r.entry) {
    const long = r.direction.value === 'Long';
    if (r.stopLoss && (long ? r.stopLoss.value >= r.entry.value : r.stopLoss.value <= r.entry.value)) {
      warnings.push(`Stop loss is on the wrong side of entry for a ${r.direction.value}. One of the numbers may have been misread.`);
    }
    if (r.takeProfit && (long ? r.takeProfit.value <= r.entry.value : r.takeProfit.value >= r.entry.value)) {
      warnings.push(`Take profit is on the wrong side of entry for a ${r.direction.value}. One of the numbers may have been misread.`);
    }
  }
  return r;
}
