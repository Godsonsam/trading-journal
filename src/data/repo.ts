// Storage interface. The UI talks only to this, so the storage engine (Dexie/IndexedDB today)
// can be swapped or faked in tests without touching any screen.
import type { JournalData } from '../core/backup.ts';
import type { Screenshot, Strategy, Trade } from '../core/types.ts';

export interface JournalRepo {
  /** Everything, for stats, review, and export. */
  loadAll(): Promise<JournalData>;
  /** Strategies and trades only. Screenshots are large, so the UI loads them one at a time with getScreenshot. */
  loadLight(): Promise<Pick<JournalData, 'strategies' | 'trades'>>;

  /** put = insert or overwrite by id. */
  putStrategy(s: Strategy): Promise<void>;
  putTrade(t: Trade): Promise<void>;
  putScreenshot(s: Screenshot): Promise<void>;

  getScreenshot(id: string): Promise<Screenshot | undefined>;
  deleteTrade(id: string): Promise<void>;

  /** Wipe and replace the whole journal in one all-or-nothing operation (used by "replace" import). */
  replaceAll(data: JournalData): Promise<void>;

  /** Small key/value settings, e.g. "lastBackupAt". */
  getMeta(key: string): Promise<string | null>;
  setMeta(key: string, value: string): Promise<void>;
}

// Strategies are never deleted, only archived (see Strategy.archived), so there is no deleteStrategy.
