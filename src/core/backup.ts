// Full backup / restore. One JSON file holds everything, including screenshots,
// so moving to a new phone is: export on the old one, import on the new one.
import type { Screenshot, Strategy, Trade } from './types.ts';

export const BACKUP_APP = 'trading-journal';
export const BACKUP_VERSION = 1;

export interface JournalData {
  strategies: Strategy[];
  trades: Trade[];
  screenshots: Screenshot[];
}

export interface BackupFile extends JournalData {
  app: string;
  version: number;
  exportedAt: string; // ISO 8601
}

export function createBackup(data: JournalData, now: Date = new Date()): BackupFile {
  return { app: BACKUP_APP, version: BACKUP_VERSION, exportedAt: now.toISOString(), ...data };
}

export const serializeBackup = (b: BackupFile): string => JSON.stringify(b, null, 2);

export type ParseResult =
  | { ok: true; data: BackupFile; warnings: string[] }
  | { ok: false; errors: string[] };

const RESULTS = ['Win', 'Loss', 'Breakeven'];
const SESSION_NAMES = ['Asian', 'London', 'New York', 'Overlap'];
const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

/** Cross-reference check: things that import fine but will look broken in the UI. */
export function findProblems(d: JournalData): string[] {
  const out: string[] = [];
  const strategyIds = new Set(d.strategies.map((s) => s.id));
  const shotIds = new Set(d.screenshots.map((s) => s.id));
  for (const t of d.trades) {
    if (!strategyIds.has(t.strategyId)) out.push(`Trade ${t.id} links to a strategy that is not in the file (${t.strategyId}).`);
    for (const id of t.screenshotIds) if (!shotIds.has(id)) out.push(`Trade ${t.id} references a missing screenshot (${id}).`);
  }
  return out;
}

/** Parse and validate a backup file's text. Never throws. */
export function parseBackup(text: string): ParseResult {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return { ok: false, errors: ['This file is not valid JSON.'] };
  }
  if (!isRecord(raw) || raw.app !== BACKUP_APP) {
    return { ok: false, errors: ['This is not a Trading Journal backup file.'] };
  }
  if (typeof raw.version !== 'number' || raw.version > BACKUP_VERSION) {
    return { ok: false, errors: [`Backup version ${String(raw.version)} is newer than this app understands (${BACKUP_VERSION}). Update the app first.`] };
  }
  const errors: string[] = [];
  for (const key of ['strategies', 'trades', 'screenshots'] as const) {
    if (!Array.isArray(raw[key])) errors.push(`"${key}" is missing or not a list.`);
  }
  if (errors.length) return { ok: false, errors };

  (raw.strategies as unknown[]).forEach((s, i) => {
    if (!isRecord(s) || typeof s.id !== 'string' || typeof s.name !== 'string' || !Array.isArray(s.checklist) || !Array.isArray(s.hardRules)) {
      errors.push(`Strategy #${i + 1} is malformed.`);
    }
  });
  (raw.trades as unknown[]).forEach((t, i) => {
    if (
      !isRecord(t) || typeof t.id !== 'string' || typeof t.strategyId !== 'string' ||
      !RESULTS.includes(t.result as string) || !SESSION_NAMES.includes(t.session as string) ||
      typeof t.entry !== 'number' || !isRecord(t.emotions) || !Array.isArray(t.checklistChecked) || !isRecord(t.ruleStatus)
    ) {
      errors.push(`Trade #${i + 1} is malformed.`);
    }
  });
  (raw.screenshots as unknown[]).forEach((s, i) => {
    if (!isRecord(s) || typeof s.id !== 'string' || typeof s.dataUrl !== 'string') errors.push(`Screenshot #${i + 1} is malformed.`);
  });
  if (errors.length) return { ok: false, errors: errors.slice(0, 20) };

  const data = raw as unknown as BackupFile;
  return { ok: true, data, warnings: findProblems(data) };
}

export interface ImportSummary {
  data: JournalData;
  added: { strategies: number; trades: number; screenshots: number };
  /** merge mode: items already present that were left as they are (or, for strategies, kept as the newer copy). */
  skipped: { strategies: number; trades: number; screenshots: number };
}

/**
 * merge:   add what is new, never delete. For a strategy that exists on both sides the one
 *          with the later updatedAt wins; existing trades and screenshots are left untouched.
 * replace: the incoming file becomes the whole journal.
 */
export function applyImport(existing: JournalData, incoming: JournalData, mode: 'merge' | 'replace'): ImportSummary {
  if (mode === 'replace') {
    return {
      data: { strategies: incoming.strategies, trades: incoming.trades, screenshots: incoming.screenshots },
      added: { strategies: incoming.strategies.length, trades: incoming.trades.length, screenshots: incoming.screenshots.length },
      skipped: { strategies: 0, trades: 0, screenshots: 0 },
    };
  }
  const added = { strategies: 0, trades: 0, screenshots: 0 };
  const skipped = { strategies: 0, trades: 0, screenshots: 0 };

  const strategies = new Map(existing.strategies.map((s) => [s.id, s]));
  for (const s of incoming.strategies) {
    const cur = strategies.get(s.id);
    if (!cur) {
      strategies.set(s.id, s);
      added.strategies++;
    } else if (Date.parse(s.updatedAt) > Date.parse(cur.updatedAt)) {
      strategies.set(s.id, s);
      added.strategies++; // counted as added/updated
    } else {
      skipped.strategies++;
    }
  }
  const mergeById = <T extends { id: string }>(a: T[], b: T[], key: 'trades' | 'screenshots'): T[] => {
    const map = new Map(a.map((x) => [x.id, x]));
    for (const x of b) {
      if (map.has(x.id)) skipped[key]++;
      else {
        map.set(x.id, x);
        added[key]++;
      }
    }
    return [...map.values()];
  };
  return {
    data: {
      strategies: [...strategies.values()],
      trades: mergeById(existing.trades, incoming.trades, 'trades'),
      screenshots: mergeById(existing.screenshots, incoming.screenshots, 'screenshots'),
    },
    added,
    skipped,
  };
}

/** Days since the last backup, or null if there has never been one. For the "back up now" reminder. */
export function daysSinceBackup(lastBackupIso: string | null, now: Date = new Date()): number | null {
  if (!lastBackupIso) return null;
  const t = Date.parse(lastBackupIso);
  if (Number.isNaN(t)) return null;
  return Math.floor((now.getTime() - t) / 86_400_000);
}
