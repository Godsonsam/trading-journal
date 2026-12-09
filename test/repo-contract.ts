// One set of behaviour checks that every JournalRepo must pass (memory now, Dexie after install).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { applyImport, createBackup, parseBackup, serializeBackup } from '../src/core/backup.ts';
import type { Screenshot, Strategy, Trade } from '../src/core/types.ts';
import type { JournalRepo } from '../src/data/repo.ts';

const ph = (tags: string[] = []) => ({ tags, notes: '' });
const strategy = (over: Partial<Strategy> = {}): Strategy => ({
  id: 's1', name: 'Sweep', directionPreference: 'Both', setupDescription: '', entryTypes: [],
  checklist: [{ id: 'c1', text: 'Bias ok' }], hardRules: [], exampleScreenshotIds: [], archived: false,
  createdAt: '2026-01-01T00:00:00Z', updatedAt: '2026-01-01T00:00:00Z', ...over,
});
const trade = (over: Partial<Trade> = {}): Trade => ({
  id: 't1', strategyId: 's1', openedAt: '2026-11-01T08:00:00Z', instrument: 'EURUSD', direction: 'Long',
  entry: 1.1, exit: 1.11, stopLoss: 1.095, takeProfit: 1.12, positionSize: 1, riskAmount: 50, pnl: 100,
  result: 'Win', session: 'London', conditionTags: [], conditionNotes: '', thoughtProcess: '',
  emotions: { before: ph(), during: ph(), after: ph() }, screenshotIds: ['p1'], checklistChecked: ['c1'],
  ruleStatus: {}, ...over,
});
const shot: Screenshot = { id: 'p1', mime: 'image/png', dataUrl: 'data:image/png;base64,AAAA', annotationsJson: null };

const byId = <T extends { id: string }>(a: T[]) => [...a].sort((x, y) => x.id.localeCompare(y.id));

/** `make` must return a brand-new, empty repo each time. */
export function runRepoContract(label: string, make: () => JournalRepo | Promise<JournalRepo>) {
  test(`${label}: starts empty`, async () => {
    const r = await make();
    assert.deepEqual(await r.loadAll(), { strategies: [], trades: [], screenshots: [] });
    assert.equal(await r.getMeta('lastBackupAt'), null);
  });

  test(`${label}: put stores, same id overwrites, delete removes`, async () => {
    const r = await make();
    await r.putStrategy(strategy());
    await r.putStrategy(strategy({ name: 'Sweep v2', archived: true })); // archived flag must round-trip
    await r.putTrade(trade());
    await r.putTrade(trade({ result: 'Loss' }));
    await r.putTrade(trade({ id: 't2' }));
    let all = await r.loadAll();
    assert.equal(all.strategies.length, 1);
    assert.equal(all.strategies[0].name, 'Sweep v2');
    assert.equal(all.strategies[0].archived, true);
    assert.equal(all.trades.length, 2);
    assert.equal(all.trades.find((t) => t.id === 't1')!.result, 'Loss');
    await r.deleteTrade('t2');
    await r.deleteTrade('does-not-exist'); // must not throw
    all = await r.loadAll();
    assert.deepEqual(all.trades.map((t) => t.id), ['t1']);
  });

  test(`${label}: loadLight returns strategies and trades without screenshots`, async () => {
    const r = await make();
    await r.putStrategy(strategy());
    await r.putTrade(trade());
    await r.putScreenshot(shot);
    const light = await r.loadLight();
    assert.equal(light.strategies.length, 1);
    assert.equal(light.trades.length, 1);
    assert.equal('screenshots' in light, false);
  });

  test(`${label}: screenshots round trip, missing id is undefined`, async () => {
    const r = await make();
    await r.putScreenshot(shot);
    assert.deepEqual(await r.getScreenshot('p1'), shot);
    assert.equal(await r.getScreenshot('nope'), undefined);
  });

  test(`${label}: meta get/set`, async () => {
    const r = await make();
    await r.setMeta('lastBackupAt', '2026-11-12T00:00:00Z');
    await r.setMeta('lastBackupAt', '2026-11-13T00:00:00Z');
    assert.equal(await r.getMeta('lastBackupAt'), '2026-11-13T00:00:00Z');
  });

  test(`${label}: replaceAll swaps the whole journal`, async () => {
    const r = await make();
    await r.putStrategy(strategy({ id: 'old' }));
    await r.putTrade(trade({ id: 'old-t' }));
    await r.replaceAll({ strategies: [strategy()], trades: [trade()], screenshots: [shot] });
    const all = await r.loadAll();
    assert.deepEqual(all.strategies.map((s) => s.id), ['s1']);
    assert.deepEqual(all.trades.map((t) => t.id), ['t1']);
    assert.equal(all.screenshots.length, 1);
  });

  test(`${label}: full backup from one repo restores into a fresh one (new-phone flow)`, async () => {
    const oldPhone = await make();
    await oldPhone.putStrategy(strategy());
    await oldPhone.putTrade(trade());
    await oldPhone.putScreenshot(shot);

    const file = serializeBackup(createBackup(await oldPhone.loadAll()));

    const newPhone = await make();
    const parsed = parseBackup(file);
    assert.ok(parsed.ok);
    if (!parsed.ok) return;
    const result = applyImport(await newPhone.loadAll(), parsed.data, 'merge');
    await newPhone.replaceAll(result.data);

    const a = await oldPhone.loadAll();
    const b = await newPhone.loadAll();
    assert.deepEqual(byId(b.strategies), byId(a.strategies));
    assert.deepEqual(byId(b.trades), byId(a.trades));
    assert.deepEqual(byId(b.screenshots), byId(a.screenshots));
  });
}
