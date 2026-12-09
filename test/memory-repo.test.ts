import { createMemoryRepo } from '../src/data/memory-repo.ts';
import { runRepoContract } from './repo-contract.ts';

runRepoContract('memory repo', () => createMemoryRepo());
