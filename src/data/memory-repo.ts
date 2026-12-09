// In-memory repo. Used by tests and as the reference behaviour the Dexie repo must match.
import type { JournalData } from '../core/backup.ts';
import type { Screenshot, Strategy, Trade } from '../core/types.ts';
import type { JournalRepo } from './repo.ts';

// structuredClone mimics IndexedDB: stored data is a copy, so later mutation of the
// original object does not silently change what is stored.
const copy = <T>(v: T): T => structuredClone(v);

export function createMemoryRepo(): JournalRepo {
  const strategies = new Map<string, Strategy>();
  const trades = new Map<string, Trade>();
  const screenshots = new Map<string, Screenshot>();
  const meta = new Map<string, string>();

  return {
    async loadAll(): Promise<JournalData> {
      return {
        strategies: [...strategies.values()].map(copy),
        trades: [...trades.values()].map(copy),
        screenshots: [...screenshots.values()].map(copy),
      };
    },
    async loadLight() {
      return { strategies: [...strategies.values()].map(copy), trades: [...trades.values()].map(copy) };
    },
    async putStrategy(s) { strategies.set(s.id, copy(s)); },
    async putTrade(t) { trades.set(t.id, copy(t)); },
    async putScreenshot(s) { screenshots.set(s.id, copy(s)); },
    async getScreenshot(id) {
      const s = screenshots.get(id);
      return s ? copy(s) : undefined;
    },
    async deleteTrade(id) { trades.delete(id); },
    async replaceAll(data) {
      strategies.clear(); trades.clear(); screenshots.clear();
      for (const s of data.strategies) strategies.set(s.id, copy(s));
      for (const t of data.trades) trades.set(t.id, copy(t));
      for (const p of data.screenshots) screenshots.set(p.id, copy(p));
    },
    async getMeta(key) { return meta.get(key) ?? null; },
    async setMeta(key, value) { meta.set(key, value); },
  };
}
