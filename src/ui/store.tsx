'use client';
// App-wide state. The repo (IndexedDB through Dexie) is the source of truth; this keeps a
// copy of strategies and trades in memory for the screens. Screenshots are loaded on demand.
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { applyImport, createBackup, serializeBackup, type BackupFile, type ImportSummary } from '../core/backup.ts';
import { strategiesToCsv, tradesToCsv } from '../core/csv.ts';
import type { Screenshot, Strategy, Trade } from '../core/types.ts';
import { createDexieRepo } from '../data/dexie-repo.ts';
import { requestPersistentStorage } from '../data/persist.ts';
import type { JournalRepo } from '../data/repo.ts';
import { download, nowIso } from './util.ts';

type PersistState = 'granted' | 'denied' | 'unsupported' | 'unknown';

export interface Store {
  ready: boolean;
  error: string | null;
  strategies: Strategy[];
  trades: Trade[];
  selectedStrategyId: string | null;
  lastBackupAt: string | null;
  persist: PersistState;

  selectStrategy(id: string | null): Promise<void>;
  saveStrategy(s: Strategy, newShots?: Screenshot[]): Promise<void>;
  saveTrade(t: Trade, shots: Screenshot[]): Promise<void>;
  deleteTrade(id: string): Promise<void>;
  getScreenshot(id: string): Promise<Screenshot | undefined>;
  exportBackup(): Promise<void>;
  exportTradesCsv(): Promise<void>;
  exportStrategiesCsv(): Promise<void>;
  importBackup(data: BackupFile, mode: 'merge' | 'replace'): Promise<ImportSummary>;
  importTrades(trades: Trade[]): Promise<void>;
  retryPersist(): Promise<void>;
}

const Ctx = createContext<Store | null>(null);

export function useStore(): Store {
  const s = useContext(Ctx);
  if (!s) throw new Error('useStore must be used inside StoreProvider');
  return s;
}

const upsert = <T extends { id: string }>(list: T[], item: T): T[] =>
  list.some((x) => x.id === item.id) ? list.map((x) => (x.id === item.id ? item : x)) : [...list, item];

export function StoreProvider({ children }: { children: ReactNode }) {
  const repoRef = useRef<JournalRepo | null>(null);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [strategies, setStrategies] = useState<Strategy[]>([]);
  const [trades, setTrades] = useState<Trade[]>([]);
  const [selectedStrategyId, setSelected] = useState<string | null>(null);
  const [lastBackupAt, setLastBackupAt] = useState<string | null>(null);
  const [persist, setPersist] = useState<PersistState>('unknown');

  // Open the database once, in the browser.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const repo = createDexieRepo();
        repoRef.current = repo;
        const [light, sel, last] = await Promise.all([repo.loadLight(), repo.getMeta('selectedStrategyId'), repo.getMeta('lastBackupAt')]);
        const p = await requestPersistentStorage();
        if (cancelled) return;
        setStrategies(light.strategies);
        setTrades(light.trades);
        setSelected(sel && light.strategies.some((s) => s.id === sel) ? sel : null);
        setLastBackupAt(last);
        setPersist(p);
        setReady(true);
      } catch (e) {
        if (!cancelled) setError(e instanceof Error ? e.message : String(e));
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const repo = () => {
    if (!repoRef.current) throw new Error('The journal database is not open yet.');
    return repoRef.current;
  };

  const reload = useCallback(async () => {
    const light = await repo().loadLight();
    setStrategies(light.strategies);
    setTrades(light.trades);
    setSelected((cur) => (cur && light.strategies.some((s) => s.id === cur) ? cur : null));
  }, []);

  const value = useMemo<Store>(
    () => ({
      ready, error, strategies, trades, selectedStrategyId, lastBackupAt, persist,

      async selectStrategy(id) {
        await repo().setMeta('selectedStrategyId', id ?? '');
        setSelected(id);
      },
      async saveStrategy(s, newShots = []) {
        for (const shot of newShots) await repo().putScreenshot(shot);
        await repo().putStrategy(s);
        setStrategies((l) => upsert(l, s));
      },
      async saveTrade(t, shots) {
        for (const shot of shots) await repo().putScreenshot(shot);
        await repo().putTrade(t);
        setTrades((l) => upsert(l, t));
      },
      async deleteTrade(id) {
        await repo().deleteTrade(id);
        setTrades((l) => l.filter((t) => t.id !== id));
      },
      getScreenshot: (id) => repo().getScreenshot(id),

      async exportBackup() {
        const all = await repo().loadAll();
        const stamp = nowIso();
        download(`tp-edge-backup-${stamp.slice(0, 10)}.json`, serializeBackup(createBackup(all)), 'application/json');
        await repo().setMeta('lastBackupAt', stamp);
        setLastBackupAt(stamp);
      },
      async exportTradesCsv() {
        const all = await repo().loadLight();
        download(`trades-${nowIso().slice(0, 10)}.csv`, tradesToCsv(all.trades, all.strategies), 'text/csv');
      },
      async exportStrategiesCsv() {
        const all = await repo().loadLight();
        download(`strategies-${nowIso().slice(0, 10)}.csv`, strategiesToCsv(all.strategies), 'text/csv');
      },
      async importBackup(data, mode) {
        const existing = await repo().loadAll();
        const result = applyImport(existing, data, mode);
        await repo().replaceAll(result.data); // one all-or-nothing write
        await reload();
        return result;
      },
      async importTrades(list) {
        for (const t of list) await repo().putTrade(t);
        await reload();
      },
      async retryPersist() {
        setPersist(await requestPersistentStorage());
      },
    }),
    [ready, error, strategies, trades, selectedStrategyId, lastBackupAt, persist, reload],
  );

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
