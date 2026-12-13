'use client';
import { useEffect, useState } from 'react';
import type { ChecklistItem, DirectionPreference, HardRule, Screenshot, Strategy } from '../core/types.ts';
import { Empty, Field, FilePicker, SectionTitle, Seg, TagPicker } from './Controls.tsx';
import { Icon } from './icons.tsx';
import { useStore } from './store.tsx';
import { useToast } from './toast.tsx';
import { fileToDataUrl, nowIso, uid } from './util.ts';

/** Editable list of text lines (checklist items or hard rules). Existing ids are kept. */
function LineList<T extends { id: string; text: string; addedAt?: string }>({ label, items, onChange, placeholder }: {
  label: string; items: T[]; onChange: (v: T[]) => void; placeholder: string;
}) {
  return (
    <div className="space-y-3">
      <span className="label">{label}</span>
      {items.map((it, i) => (
        <div key={it.id} className="flex gap-2">
          <input className="input" value={it.text} placeholder={placeholder} onChange={(e) => onChange(items.map((x, k) => (k === i ? { ...x, text: e.target.value } : x)))} />
          <button type="button" className="btn icon-btn" aria-label="Remove" onClick={() => onChange(items.filter((_, k) => k !== i))}><Icon name="close" size={18} /></button>
        </div>
      ))}
      <button type="button" className="btn" onClick={() => onChange([...items, { id: uid(), text: '', addedAt: nowIso() } as T])}><Icon name="plus" size={18} /> Add</button>
    </div>
  );
}

function StrategyForm({ initial, onDone }: { initial?: Strategy; onDone: (saved?: boolean) => void }) {
  const store = useStore();
  const [name, setName] = useState(initial?.name ?? '');
  const [pref, setPref] = useState<DirectionPreference>(initial?.directionPreference ?? 'Both');
  const [desc, setDesc] = useState(initial?.setupDescription ?? '');
  const [entryTypes, setEntryTypes] = useState<string[]>(initial?.entryTypes ?? []);
  const [checklist, setChecklist] = useState<ChecklistItem[]>(initial?.checklist ?? []);
  const [rules, setRules] = useState<HardRule[]>(initial?.hardRules ?? []);
  const [exampleIds, setExampleIds] = useState<string[]>(initial?.exampleScreenshotIds ?? []);
  const [examples, setExamples] = useState<Screenshot[]>([]);
  const [error, setError] = useState<string | null>(null);

  // Show saved example screenshots when editing.
  useEffect(() => {
    if (!initial) return;
    let cancelled = false;
    Promise.all(initial.exampleScreenshotIds.map((id) => store.getScreenshot(id))).then((l) => {
      if (!cancelled) setExamples(l.filter((s): s is Screenshot => !!s));
    });
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const addFiles = async (files: FileList) => {
    for (const f of Array.from(files)) {
      try {
        const { dataUrl, mime } = await fileToDataUrl(f);
        const shot: Screenshot = { id: uid(), mime, dataUrl, annotationsJson: null, annotatedDataUrl: null };
        setExamples((l) => [...l, shot]);
        setExampleIds((l) => [...l, shot.id]);
      } catch {
        setError(`Could not read "${f.name}" as an image.`);
      }
    }
  };

  const save = async () => {
    if (!name.trim()) { setError('Give the strategy a name.'); return; }
    const clean = <T extends { text: string }>(l: T[]) => l.map((x) => ({ ...x, text: x.text.trim() })).filter((x) => x.text);
    const now = nowIso();
    const s: Strategy = {
      id: initial?.id ?? uid(),
      name: name.trim(),
      directionPreference: pref,
      setupDescription: desc,
      entryTypes,
      checklist: clean(checklist),
      hardRules: clean(rules),
      exampleScreenshotIds: exampleIds,
      archived: initial?.archived ?? false,
      createdAt: initial?.createdAt ?? now,
      updatedAt: now,
    };
    try {
      await store.saveStrategy(s, examples.filter((e) => exampleIds.includes(e.id)));
      // A first strategy becomes the selected one, so the gate is ready on Home.
      if (!initial && !store.selectedStrategyId) await store.selectStrategy(s.id);
      onDone(true);
    } catch (e) {
      setError(`Could not save: ${e instanceof Error ? e.message : String(e)}`);
    }
  };

  return (
    <div className="space-y-5">
      <h2 className="display" style={{ fontSize: 24, fontWeight: 800 }}>{initial ? 'Edit strategy' : 'New strategy'}</h2>
      <div className="card space-y-4">
        <Field label="Name"><input className="input" value={name} onChange={(e) => setName(e.target.value)} /></Field>
        <div>
          <span className="label">Direction preference</span>
          <Seg ariaLabel="Direction preference" value={pref} onChange={setPref} options={[{ value: 'Long', label: 'Long' }, { value: 'Short', label: 'Short' }, { value: 'Both', label: 'Both' }]} />
        </div>
        <Field label="Setup description"><textarea className="textarea" value={desc} onChange={(e) => setDesc(e.target.value)} /></Field>
        <TagPicker label="Entry types" value={entryTypes} onChange={setEntryTypes} />
      </div>
      <div className="card space-y-6">
        <LineList label="Checklist: tick each item you confirmed. Unticked items are saved as missing" items={checklist} onChange={setChecklist} placeholder="e.g. Higher-timeframe bias confirmed" />
        {checklist.filter((c) => c.text.trim()).length === 0 && <p className="text-sm text-warn">With no checklist items, there is nothing to confirm when you log a trade.</p>}
        <LineList label="Hard rules: mark each one followed or broken on every trade" items={rules} onChange={setRules} placeholder="e.g. Never move the stop loss" />
      </div>
      <div className="card space-y-4">
        <span className="label" style={{ marginBottom: 0 }}>Example screenshots</span>
        <FilePicker title="Add example screenshots" accept="image/*" multiple onFiles={addFiles} icon="image" />
        <div className="grid grid-cols-2 gap-3">
          {examples.filter((e) => exampleIds.includes(e.id)).map((e) => (
            <div key={e.id} className="space-y-2">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={e.annotatedDataUrl ?? e.dataUrl} alt="Example" className="w-full" style={{ borderRadius: 14, border: '1px solid var(--line)' }} />
              <button type="button" className="btn btn-danger" style={{ minHeight: 38 }} onClick={() => setExampleIds((l) => l.filter((x) => x !== e.id))}><Icon name="trash" size={16} /> Remove</button>
            </div>
          ))}
        </div>
      </div>
      {error && <p className="text-loss text-sm" role="alert">{error}</p>}
      <div className="space-y-3">
        <button type="button" className="btn btn-primary btn-lg btn-block" onClick={save}><Icon name="check" size={20} strokeWidth={2.4} /> Save strategy</button>
        <button type="button" className="btn btn-quiet btn-block" onClick={() => onDone()}>Cancel</button>
      </div>
    </div>
  );
}

export function StrategiesTab() {
  const store = useStore();
  const toast = useToast();
  const [mode, setMode] = useState<'list' | 'new' | { edit: Strategy }>('list');
  const [showArchived, setShowArchived] = useState(false);

  if (mode !== 'list') {
    return <StrategyForm initial={mode === 'new' ? undefined : mode.edit} onDone={(saved) => { setMode('list'); if (saved) toast('Strategy saved'); window.scrollTo({ top: 0 }); }} />;
  }

  const list = store.strategies.filter((s) => showArchived || !s.archived).sort((a, b) => a.name.localeCompare(b.name));
  const tradeCount = (id: string) => store.trades.filter((t) => t.strategyId === id).length;
  return (
    <div className="space-y-4">
      <button type="button" className="btn btn-primary btn-lg btn-block" onClick={() => setMode('new')}><Icon name="plus" size={20} strokeWidth={2.4} /> New strategy</button>
      {store.strategies.some((s) => s.archived) && (
        <label className="flex items-center gap-3 text-sm" style={{ fontWeight: 600 }}><input type="checkbox" style={{ width: 18, height: 18 }} checked={showArchived} onChange={(e) => setShowArchived(e.target.checked)} /> Show archived</label>
      )}
      {list.map((s) => {
        const isSelected = store.selectedStrategyId === s.id;
        return (
          <div key={s.id} className="card space-y-3" style={isSelected ? { borderColor: 'var(--brand)' } : undefined}>
            <div className="flex items-start justify-between gap-2">
              <div>
                <p className="display" style={{ fontSize: 20, fontWeight: 800 }}>{s.name}{s.archived ? ' (archived)' : ''}</p>
                <p className="text-sm text-muted">{s.directionPreference} · {tradeCount(s.id)} trades</p>
              </div>
              {isSelected && <span className="badge" style={{ background: 'var(--brand)', color: 'var(--on-brand)' }}>Selected</span>}
            </div>
            {s.setupDescription && <p className="text-sm text-muted">{s.setupDescription}</p>}
            <p className="text-sm" style={{ fontWeight: 600 }}>{s.checklist.length} checklist items · {s.hardRules.length} hard rules</p>
            <div className="flex flex-wrap gap-2">
              {!s.archived && !isSelected && <button type="button" className="btn btn-primary" style={{ minHeight: 42 }} onClick={() => { store.selectStrategy(s.id); toast(`${s.name} selected`); }}>Select</button>}
              <button type="button" className="btn" style={{ minHeight: 42 }} onClick={() => setMode({ edit: s })}><Icon name="edit" size={16} /> Edit</button>
              <button type="button" className="btn" style={{ minHeight: 42 }} onClick={async () => {
                await store.saveStrategy({ ...s, archived: !s.archived, updatedAt: nowIso() });
                if (!s.archived && store.selectedStrategyId === s.id) await store.selectStrategy(null);
                toast(s.archived ? 'Strategy restored' : 'Strategy archived');
              }}>{s.archived ? 'Unarchive' : 'Archive'}</button>
            </div>
          </div>
        );
      })}
      {list.length === 0 && <div className="card"><Empty icon="book" title="No strategies yet"><p>Create one to start logging trades.</p></Empty></div>}
    </div>
  );
}
