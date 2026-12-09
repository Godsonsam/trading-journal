// Dexie (IndexedDB) implementation. Data stays in the browser on the user's device.
// NOT YET RUN: Dexie could not be installed in the build workspace. Verify with `npm run test:dexie`
// after `npm install` (see README steps). It must pass the same contract tests as the memory repo.
import Dexie, { type Table } from 'dexie';
import type { JournalData } from '../core/backup.ts';
import type { Screenshot, Strategy, Trade } from '../core/types.ts';
import type { JournalRepo } from './repo.ts';

type Db = Dexie & {
  strategies: Table<Strategy, string>;
  trades: Table<Trade, string>;
  screenshots: Table<Screenshot, string>;
  meta: Table<{ key: string; value: string }, string>;
};

export function createDexieRepo(dbName = 'trading-journal'): JournalRepo {
  const db = new Dexie(dbName) as Db;

  // Only fields we query by are indexed. Booleans (like `archived`) are not valid IndexedDB
  // keys, so they are deliberately not indexed; filter archived strategies in memory.
  db.version(1).stores({
    strategies: 'id, updatedAt',
    trades: 'id, strategyId, openedAt, result, session',
    screenshots: 'id',
    meta: 'key',
  });

  return {
    async loadAll(): Promise<JournalData> {
      const [strategies, trades, screenshots] = await Promise.all([
        db.strategies.toArray(),
        db.trades.toArray(),
        db.screenshots.toArray(),
      ]);
      return { strategies, trades, screenshots };
    },
    async loadLight() {
      const [strategies, trades] = await Promise.all([db.strategies.toArray(), db.trades.toArray()]);
      return { strategies, trades };
    },
    async putStrategy(s) { await db.strategies.put(s); },
    async putTrade(t) { await db.trades.put(t); },
    async putScreenshot(s) { await db.screenshots.put(s); },
    getScreenshot: (id) => db.screenshots.get(id),
    async deleteTrade(id) { await db.trades.delete(id); },
    async replaceAll(data) {
      // One transaction: if anything fails, nothing is changed.
      await db.transaction('rw', db.strategies, db.trades, db.screenshots, async () => {
        await Promise.all([db.strategies.clear(), db.trades.clear(), db.screenshots.clear()]);
        await db.strategies.bulkPut(data.strategies);
        await db.trades.bulkPut(data.trades);
        await db.screenshots.bulkPut(data.screenshots);
      });
    },
    async getMeta(key) { return (await db.meta.get(key))?.value ?? null; },
    async setMeta(key, value) { await db.meta.put({ key, value }); },
  };
}
