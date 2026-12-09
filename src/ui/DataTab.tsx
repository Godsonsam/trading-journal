'use client';
// Data ownership: backup, restore, CSV export, and CSV trade import.
import { useMemo, useState } from 'react';
import { daysSinceBackup, parseBackup, type ImportSummary, type ParseResult } from '../core/backup.ts';
import { parseCsv } from '../core/csv.ts';
import { guessMapping, IMPORT_FIELDS, importRows, type ColumnMap, type ImportField } from '../core/csvimport.ts';
import { SESSIONS } from '../core/constants.ts';
import type { Session } from '../core/types.ts';
import { Field, FilePicker } from './Controls.tsx';
import { Dropdown } from './Dropdown.tsx';
import { Icon } from './icons.tsx';
import { useToast } from './toast.tsx';
import { useStore } from './store.tsx';
import { readFileText } from './util.ts';

function BackupCard() {
  const store = useStore();
  const toast = useToast();
  const [parsed, setParsed] = useState<ParseResult | null>(null);
  const [fileName, setFileName] = useState('');
  const [result, setResult] = useState<ImportSummary | null>(null);
  const [error, setError] = useState<string | null>(null);
  const days = daysSinceBackup(store.lastBackupAt);

  const run = async (mode: 'merge' | 'replace') => {
    if (!parsed || !parsed.ok) return;
    if (mode === 'replace' && !window.confirm('Replace everything in this app with the contents of the file? Anything not in the file will be lost.')) return;
    try {
      setResult(await store.importBackup(parsed.data, mode));
      toast('Backup restored');
      setParsed(null);
      setError(null);
    } catch (e) {
      setError(`Import failed, nothing was changed: ${e instanceof Error ? e.message : String(e)}`);
    }
  };

  return (
    <div className="card space-y-3">
      <p className="display" style={{ fontSize: 20, fontWeight: 800 }}>Backup and restore</p>
      <p className="text-sm text-muted">
        {store.lastBackupAt ? `Last backup: ${new Date(store.lastBackupAt).toLocaleString()} (${days} day${days === 1 ? '' : 's'} ago).` : 'You have never made a backup.'}
        {' '}Your journal lives only on this device. Keep backup files somewhere safe (your email, Google Drive, a computer). To move to a new phone, back up here, then restore there.
      </p>
      <button type="button" className="btn btn-primary btn-lg btn-block" onClick={() => store.exportBackup().then(() => toast('Backup downloaded')).catch((e) => setError(String(e)))}><Icon name="download" size={20} /> Download full backup (JSON)</button>

      <div className="space-y-2">
        <FilePicker title="Restore from a backup file" hint="Choose the .json file you downloaded before" accept=".json,application/json" icon="upload" onFiles={async (files) => {
          const f = files[0];
          setResult(null);
          if (!f) return;
          setFileName(f.name);
          setParsed(parseBackup(await readFileText(f)));
        }} />
        {parsed && !parsed.ok && <ul className="list-disc pl-5 text-sm text-bad">{parsed.errors.map((m, i) => <li key={i}>{m}</li>)}</ul>}
        {parsed && parsed.ok && (
          <div className="space-y-2">
            <p className="text-sm">{fileName}: {parsed.data.strategies.length} strategies, {parsed.data.trades.length} trades, {parsed.data.screenshots.length} screenshots (saved {new Date(parsed.data.exportedAt).toLocaleString()}).</p>
            {parsed.warnings.length > 0 && <p className="text-sm text-warn">{parsed.warnings.length} link problem(s) in the file, for example: {parsed.warnings[0]}</p>}
            <div className="flex gap-2">
              <button type="button" className="btn btn-primary" onClick={() => run('merge')}>Merge (add what is new)</button>
              <button type="button" className="btn btn-danger" onClick={() => run('replace')}>Replace everything</button>
            </div>
          </div>
        )}
        {result && <p className="text-sm text-win">Done. Added {result.added.trades} trades, {result.added.strategies} strategies, {result.added.screenshots} screenshots. Skipped {result.skipped.trades} trades already here.</p>}
        {error && <p className="text-sm text-bad">{error}</p>}
      </div>

      <p className="text-sm">
        Storage protection: {store.persist === 'granted' ? 'the browser has agreed not to clear this data automatically.' : store.persist === 'denied' ? 'the browser did not agree to protect this data, so back up often.' : store.persist === 'unsupported' ? 'not available in this browser, so back up often.' : 'unknown.'}
        {store.persist !== 'granted' && <button type="button" className="btn ml-2" onClick={() => store.retryPersist()}>Ask again</button>}
      </p>
    </div>
  );
}

function CsvExportCard() {
  const store = useStore();
  return (
    <div className="card space-y-3">
      <p className="display" style={{ fontSize: 20, fontWeight: 800 }}>Export to CSV</p>
      <div className="flex flex-wrap gap-2">
        <button type="button" className="btn" onClick={() => store.exportTradesCsv()}><Icon name="download" size={18} /> Trades (CSV)</button>
        <button type="button" className="btn" onClick={() => store.exportStrategiesCsv()}><Icon name="download" size={18} /> Strategies (CSV)</button>
      </div>
      <p className="text-xs text-muted">CSV files are for spreadsheets. Use the JSON backup above to restore the app, because it also holds screenshots.</p>
    </div>
  );
}

function CsvImportCard() {
  const store = useStore();
  const toast = useToast();
  const [rows, setRows] = useState<string[][] | null>(null);
  const [map, setMap] = useState<ColumnMap>({});
  const [strategyId, setStrategyId] = useState('');
  const [session, setSession] = useState<Session>('London');
  const [done, setDone] = useState<string | null>(null);

  const active = store.strategies.filter((s) => !s.archived);
  const preview = useMemo(
    () => (rows && strategyId ? importRows(rows, map, { strategyId, session, existingIds: new Set(store.trades.map((t) => t.id)) }) : null),
    [rows, map, strategyId, session, store.trades],
  );

  return (
    <div className="card space-y-3">
      <p className="display" style={{ fontSize: 20, fontWeight: 800 }}>Import trade history from CSV</p>
      <p className="text-xs text-muted">Works with any CSV that has a header row. Columns are suggested from their names, and you confirm them below. Imported trades have no checklist, emotions or notes. Times are read exactly as written (no timezone conversion).</p>
      <FilePicker title="Choose a CSV file" hint="It needs a header row" accept=".csv,text/csv" icon="upload" onFiles={async (files) => {
        const f = files[0];
        setDone(null);
        if (!f) return;
        const parsed = parseCsv(await readFileText(f));
        setRows(parsed.length > 0 ? parsed : null);
        setMap(parsed.length > 0 ? guessMapping(parsed[0]) : {});
      }} />

      {rows && (
        <div className="space-y-3">
          {IMPORT_FIELDS.map((f) => (
            <Field key={f.field} label={`${f.label}${f.required ? ' (required)' : ''}`}>
              <Dropdown ariaLabel={f.label} value={map[f.field] === undefined ? '' : String(map[f.field])} onChange={(v) => setMap((m) => {
                const next = { ...m } as ColumnMap;
                if (v === '') delete next[f.field as ImportField];
                else next[f.field as ImportField] = Number(v);
                return next;
              })} options={[{ value: '', label: '(not in this file)' }, ...rows[0].map((h, i) => ({ value: String(i), label: h || `Column ${i + 1}` }))]} />
            </Field>
          ))}
          <Field label="Link imported trades to strategy">
            <Dropdown ariaLabel="Strategy for imported trades" value={strategyId} onChange={setStrategyId} placeholder="Select a strategy" options={active.map((s) => ({ value: s.id, label: s.name }))} />
          </Field>
          <Field label="Session for imported trades (the file does not say)">
            <Dropdown ariaLabel="Session for imported trades" value={session} onChange={(v) => setSession(v as Session)} options={SESSIONS.map((s) => ({ value: s, label: s }))} />
          </Field>

          {preview && (
            <div className="text-sm space-y-1">
              <p><strong>{preview.trades.length}</strong> trades ready, {preview.duplicates} already here, {preview.errors.length} rows skipped.</p>
              {preview.errors.slice(0, 5).map((m, i) => <p key={i} className="text-warn">{m}</p>)}
              {preview.errors.length > 5 && <p className="text-muted">...and {preview.errors.length - 5} more.</p>}
            </div>
          )}
          <button type="button" className="btn btn-primary btn-lg btn-block" disabled={!preview || preview.trades.length === 0} onClick={async () => {
            if (!preview) return;
            await store.importTrades(preview.trades);
            toast('Trades imported');
            setDone(`Imported ${preview.trades.length} trades.`);
            setRows(null);
          }}>Import trades</button>
        </div>
      )}
      {done && <p className="text-sm text-win">{done}</p>}
    </div>
  );
}

export function DataTab() {
  return (
    <div className="space-y-3">
      <BackupCard />
      <CsvExportCard />
      <CsvImportCard />
    </div>
  );
}
