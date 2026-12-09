// Runs the SAME contract against the real Dexie repo, using fake-indexeddb (an in-memory
// IndexedDB for Node). Needs: npm install dexie && npm install -D fake-indexeddb
// Run with: npm run test:dexie
import 'fake-indexeddb/auto';
import { createDexieRepo } from '../../src/data/dexie-repo.ts';
import { runRepoContract } from '../repo-contract.ts';

let n = 0;
// A unique database name per test keeps tests independent.
runRepoContract('dexie repo', () => createDexieRepo(`test-db-${++n}`));
