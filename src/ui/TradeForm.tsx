'use client';
// The trade form. Saving is blocked until the selected strategy's checklist is complete
// and every hard rule has an honest followed/broken answer (see core/validate.ts).
// The gate at the top shows how far through that you are.
import dynamic from 'next/dynamic';
import { useEffect, useMemo, useRef, useState } from 'react';
import { SESSIONS, SUGGESTED_CONDITION_TAGS, SUGGESTED_EMOTION_TAGS } from '../core/constants.ts';
import { parseTradeText } from '../core/ocrparse.ts';
import type { Direction, EmotionPhase, Result, RuleStatus, Screenshot, Session, Trade } from '../core/types.ts';
import { appliesTo, validateTradeForSave, type Issue } from '../core/validate.ts';
import { Field, FilePicker, SectionTitle, Seg, TagPicker } from './Controls.tsx';
import { Dropdown } from './Dropdown.tsx';
import { Icon } from './icons.tsx';
import { Md } from './Md.tsx';
import { readTextFromImage } from './ocr.ts';
import { useStore } from './store.tsx';
import { fileToDataUrl, fromLocalInput, nowIso, parseOptNumber, toLocalInput, uid } from './util.ts';

// Konva needs a browser, so the annotator is never rendered on the server.
const Annotator = dynamic(() => import('./Annotator.tsx'), { ssr: false, loading: () => <p className="p-4">Loading...</p> });

interface Draft {
  strategyId: string;
  openedAt: string;
  instrument: string;
  direction: Direction;
  entry: string; exit: string; stopLoss: string; takeProfit: string; positionSize: string; riskAmount: string; pnl: string;
  result: Result;
  session: Session;
  conditionTags: string[];
  conditionNotes: string;
  thoughtProcess: string;
  emotions: { before: EmotionPhase; during: EmotionPhase; after: EmotionPhase };
  checklistChecked: string[];
  ruleStatus: Record<string, RuleStatus>;
}

/** What the screenshot reader did, kept so it can be shown and undone. */
interface OcrNote {
  filled: { label: string; value: string; source: string; how: string }[];
  warnings: string[];
  raw: string;
  prev: Partial<Draft>;
  keys: (keyof Draft)[];
}

const str = (n: number | null) => (n === null ? '' : String(n));
const emptyPhase = (): EmotionPhase => ({ tags: [], notes: '' });

export function TradeForm({ initial, onDone }: { initial?: Trade; onDone: (saved?: Trade) => void }) {
  const store = useStore();
  const [draft, setDraft] = useState<Draft>(() => ({
    strategyId: initial?.strategyId ?? store.selectedStrategyId ?? store.strategies.find((s) => !s.archived)?.id ?? '',
    openedAt: toLocalInput(initial?.openedAt ?? nowIso()),
    instrument: initial?.instrument ?? '',
    direction: initial?.direction ?? 'Long',
    entry: str(initial?.entry ?? null), exit: str(initial?.exit ?? null), stopLoss: str(initial?.stopLoss ?? null),
    takeProfit: str(initial?.takeProfit ?? null), positionSize: str(initial?.positionSize ?? null),
    riskAmount: str(initial?.riskAmount ?? null), pnl: str(initial?.pnl ?? null),
    result: initial?.result ?? 'Win',
    session: initial?.session ?? 'London',
    conditionTags: initial?.conditionTags ?? [],
    conditionNotes: initial?.conditionNotes ?? '',
    thoughtProcess: initial?.thoughtProcess ?? '',
    emotions: initial?.emotions ?? { before: emptyPhase(), during: emptyPhase(), after: emptyPhase() },
    checklistChecked: initial?.checklistChecked ?? [],
    ruleStatus: initial?.ruleStatus ?? {},
  }));
  const [shots, setShots] = useState<Screenshot[]>([]);
  const [annotating, setAnnotating] = useState<string | null>(null);
  const [preview, setPreview] = useState(false);
  const [issues, setIssues] = useState<Issue[]>([]);
  const [busy, setBusy] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  // Fields the user typed, or the screenshot reader already filled. The reader never overwrites these.
  const lockedRef = useRef<Set<keyof Draft>>(new Set(initial ? ['instrument', 'direction', 'openedAt'] : []));
  const draftRef = useRef(draft);
  draftRef.current = draft;
  const set = <K extends keyof Draft>(k: K, v: Draft[K]) => {
    lockedRef.current.add(k);
    setDraft((d) => ({ ...d, [k]: v }));
  };
  const [autoRead, setAutoRead] = useState(true);
  const [ocrBusy, setOcrBusy] = useState(false);
  const [ocrNote, setOcrNote] = useState<OcrNote | null>(null);

  const strategy = store.strategies.find((s) => s.id === draft.strategyId);
  // Items added after this trade was first saved do not apply to it.
  const probe = { savedAt: initial?.savedAt } as Trade;
  const checklist = (strategy?.checklist ?? []).filter((i) => appliesTo(i, probe));
  const rules = (strategy?.hardRules ?? []).filter((r) => appliesTo(r, probe));
  const issueFields = useMemo(() => new Set(issues.map((i) => i.field)), [issues]);

  // Gate progress: ticked checklist items plus rules marked followed. Saving is never blocked by
  // the gate. Whatever is not confirmed is recorded as missing and used in diagnosis and review.
  const gateTotal = checklist.length + rules.length;
  const gateDone = checklist.filter((c) => draft.checklistChecked.includes(c.id)).length + rules.filter((r) => draft.ruleStatus[r.id] === 'followed').length;
  const gateOpen = gateDone === gateTotal;
  const gateBroken = rules.filter((r) => draft.ruleStatus[r.id] === 'broken').length;
  const gateGaps = gateTotal - gateDone;

  // When editing, load this trade's screenshots.
  useEffect(() => {
    if (!initial) return;
    let cancelled = false;
    Promise.all(initial.screenshotIds.map((id) => store.getScreenshot(id))).then((list) => {
      if (!cancelled) setShots(list.filter((s): s is Screenshot => !!s));
    });
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /** Read a screenshot and fill only the fields that are still empty and untouched. */
  const readShot = async (shot: Screenshot) => {
    setOcrBusy(true);
    setOcrNote(null);
    try {
      const raw = await readTextFromImage(shot.dataUrl);
      const parsed = parseTradeText(raw);
      const cur = draftRef.current;
      const locked = lockedRef.current;
      const empty = (v: string) => v.trim() === '';
      const changes: Partial<Draft> = {};
      const filled: OcrNote['filled'] = [];
      const take = <K extends keyof Draft>(key: K, value: Draft[K], label: string, f: { source: string; how: string } | undefined, free: boolean) => {
        if (!f || !free || locked.has(key)) return;
        changes[key] = value;
        filled.push({ label, value: String(value), source: f.source, how: f.how });
      };
      take('instrument', parsed.instrument?.value ?? '', 'Instrument', parsed.instrument, empty(cur.instrument));
      take('direction', parsed.direction?.value ?? 'Long', 'Direction', parsed.direction, true);
      take('openedAt', parsed.openedAtLocal?.value ?? '', 'Date and time', parsed.openedAtLocal, true);
      take('entry', String(parsed.entry?.value ?? ''), 'Entry', parsed.entry, empty(cur.entry));
      take('exit', String(parsed.exit?.value ?? ''), 'Exit', parsed.exit, empty(cur.exit));
      take('stopLoss', String(parsed.stopLoss?.value ?? ''), 'Stop loss', parsed.stopLoss, empty(cur.stopLoss));
      take('takeProfit', String(parsed.takeProfit?.value ?? ''), 'Take profit', parsed.takeProfit, empty(cur.takeProfit));
      take('positionSize', String(parsed.positionSize?.value ?? ''), 'Position size', parsed.positionSize, empty(cur.positionSize));
      take('pnl', String(parsed.pnl?.value ?? ''), 'Profit / loss', parsed.pnl, empty(cur.pnl));

      const keys = Object.keys(changes) as (keyof Draft)[];
      const prev: Partial<Record<keyof Draft, unknown>> = {};
      for (const k of keys) {
        prev[k] = cur[k];
        locked.add(k);
      }
      if (keys.length > 0) setDraft((d) => ({ ...d, ...changes }));
      setOcrNote({ filled, warnings: parsed.warnings, raw, prev: prev as Partial<Draft>, keys });
    } catch (e) {
      setOcrNote({
        filled: [], raw: '', prev: {}, keys: [],
        warnings: [`Could not read this screenshot (${e instanceof Error ? e.message : String(e)}). The text-reading tool needs an internet connection the first time it runs. You can still type the details yourself.`],
      });
    } finally {
      setOcrBusy(false);
    }
  };

  const undoOcr = () => {
    if (!ocrNote) return;
    setDraft((d) => ({ ...d, ...ocrNote.prev }));
    for (const k of ocrNote.keys) lockedRef.current.delete(k);
    setOcrNote(null);
  };

  const addFiles = async (files: FileList | null) => {
    if (!files) return;
    const added: Screenshot[] = [];
    for (const f of Array.from(files)) {
      try {
        const { dataUrl, mime } = await fileToDataUrl(f);
        added.push({ id: uid(), mime, dataUrl, annotationsJson: null, annotatedDataUrl: null });
      } catch {
        setSaveError(`Could not read "${f.name}" as an image.`);
      }
    }
    setShots((l) => [...l, ...added]);
    if (autoRead) for (const shot of added) await readShot(shot);
  };

  const buildTrade = (): { trade: Trade | null; numErrors: Issue[] } => {
    const numErrors: Issue[] = [];
    const num = (field: string, label: string, s: string) => {
      const v = parseOptNumber(s);
      if (v === 'invalid') { numErrors.push({ field, message: `${label} must be a number.` }); return null; }
      return v;
    };
    const entry = num('entry', 'Entry', draft.entry);
    const exit = num('exit', 'Exit', draft.exit);
    const stopLoss = num('stopLoss', 'Stop loss', draft.stopLoss);
    const takeProfit = num('takeProfit', 'Take profit', draft.takeProfit);
    const positionSize = num('positionSize', 'Position size', draft.positionSize);
    const riskAmount = num('riskAmount', 'Risk amount', draft.riskAmount);
    const pnl = num('pnl', 'Profit/loss', draft.pnl);
    const trade: Trade = {
      id: initial?.id ?? uid(),
      strategyId: draft.strategyId,
      openedAt: fromLocalInput(draft.openedAt),
      instrument: draft.instrument.trim().toUpperCase(),
      direction: draft.direction,
      entry: entry ?? NaN, exit, stopLoss, takeProfit, positionSize, riskAmount, pnl,
      result: draft.result,
      session: draft.session,
      conditionTags: draft.conditionTags,
      conditionNotes: draft.conditionNotes,
      thoughtProcess: draft.thoughtProcess,
      emotions: draft.emotions,
      screenshotIds: shots.map((s) => s.id),
      checklistChecked: draft.checklistChecked,
      ruleStatus: draft.ruleStatus,
      source: initial?.source ?? 'manual',
      savedAt: initial?.savedAt ?? nowIso(),
    };
    return { trade, numErrors };
  };

  const save = async () => {
    setSaveError(null);
    const { trade, numErrors } = buildTrade();
    if (!trade) return;
    const v = validateTradeForSave(trade, strategy, { isNew: !initial });
    const all = [...numErrors, ...v.errors];
    setIssues(all);
    if (all.length > 0) {
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }
    setBusy(true);
    try {
      await store.saveTrade(trade, shots);
      onDone(trade);
    } catch (e) {
      setSaveError(`Could not save: ${e instanceof Error ? e.message : String(e)}`);
    } finally {
      setBusy(false);
    }
  };

  const emotionBlock = (phase: 'before' | 'during' | 'after', title: string) => (
    <div className="space-y-3">
      <TagPicker
        label={title} suggestions={SUGGESTED_EMOTION_TAGS} value={draft.emotions[phase].tags}
        onChange={(tags) => set('emotions', { ...draft.emotions, [phase]: { ...draft.emotions[phase], tags } })}
      />
      <input
        className="input" placeholder="Notes (optional)" value={draft.emotions[phase].notes}
        onChange={(e) => set('emotions', { ...draft.emotions, [phase]: { ...draft.emotions[phase], notes: e.target.value } })}
      />
    </div>
  );

  const annotating_ = shots.find((s) => s.id === annotating);
  const activeStrategies = store.strategies.filter((s) => !s.archived || s.id === initial?.strategyId);

  return (
    <div className="screen space-y-5">
      <div className="flex items-start justify-between gap-3">
        <h1 className="screen-title display" style={{ marginBottom: 0 }}>{initial ? 'Edit trade' : 'New trade'}</h1>
        <button type="button" className="btn icon-btn" aria-label="Close without saving" onClick={() => onDone()}><Icon name="close" size={20} /></button>
      </div>

      {issues.length > 0 && (
        <div className="card" style={{ borderColor: 'var(--loss)' }} role="alert">
          <p className="display" style={{ fontSize: 17, fontWeight: 800, color: 'var(--loss)' }}>This trade cannot be saved yet</p>
          <ul className="list-disc pl-5 text-sm space-y-1" style={{ marginTop: 6 }}>{issues.map((i, k) => <li key={k}>{i.message}</li>)}</ul>
        </div>
      )}

      {/* ---- the gate ---- */}
      <section className="card space-y-4">
        <Field label="Strategy">
          <Dropdown
            ariaLabel="Strategy" value={draft.strategyId} placeholder="Select a strategy"
            onChange={(v) => setDraft((d) => ({ ...d, strategyId: v, checklistChecked: [], ruleStatus: {} }))}
            options={activeStrategies.map((s) => ({ value: s.id, label: s.name + (s.archived ? ' (archived)' : ''), hint: `${s.directionPreference} · ${s.checklist.length} checklist items · ${s.hardRules.length} rules` }))}
          />
        </Field>
        {store.strategies.length === 0 && <p className="text-sm text-warn">Create a strategy first (More, then Strategies). Every trade is linked to one.</p>}

        {strategy && (
          <>
            <div>
              <div className="flex items-center justify-between" style={{ marginBottom: 8 }}>
                <p className="display" style={{ fontSize: 20, fontWeight: 800 }}>The gate</p>
                <span className="num" style={{ fontWeight: 800, color: gateOpen ? 'var(--win)' : 'var(--brand-text)' }}>
                  {gateTotal === 0 ? 'Open' : gateOpen ? 'All confirmed' : `${gateDone} of ${gateTotal} confirmed`}
                </span>
              </div>
              <div className="gate-bar" aria-hidden="true">
                {Array.from({ length: Math.max(gateTotal, 1) }, (_, i) => <span key={i} className="gate-seg" data-on={gateTotal === 0 || i < gateDone} />)}
              </div>
            </div>

            {checklist.length > 0 && (
              <div>
                <p className="label">Tick what you confirmed before entering. Anything unticked is saved as missing.</p>
                <div className="space-y-2">
                  {checklist.map((item) => {
                    const on = draft.checklistChecked.includes(item.id);
                    return (
                      <button
                        key={item.id} type="button" role="checkbox" aria-checked={on} className="gate-row" data-on={on}
                        onClick={() => set('checklistChecked', on ? draft.checklistChecked.filter((x) => x !== item.id) : [...draft.checklistChecked, item.id])}
                      >
                        <span className="gate-box"><Icon name="check" size={16} strokeWidth={3} /></span>
                        <span>{item.text}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {rules.length > 0 && (
              <div>
                <p className="label">Hard rules: followed or broken? Left blank, it is saved as not answered.</p>
                <div className="space-y-3">
                  {rules.map((r) => (
                    <div key={r.id} className="card-flat"> 
                      <p style={{ fontWeight: 600, marginBottom: 8 }}>{r.text}</p>
                      <Seg
                        ariaLabel={`Rule: ${r.text}`} value={(draft.ruleStatus[r.id] ?? '') as RuleStatus}
                        onChange={(v) => set('ruleStatus', { ...draft.ruleStatus, [r.id]: v })}
                        options={[{ value: 'followed', label: 'Followed', tone: 'win' }, { value: 'broken', label: 'Broken', tone: 'loss' }]}
                      />
                    </div>
                  ))}
                </div>
              </div>
            )}
            {gateGaps > 0 && (
              <p className="text-sm text-warn" role="status" style={{ fontWeight: 600 }}>
                {gateGaps} not confirmed{gateBroken ? ` (${gateBroken} rule${gateBroken === 1 ? '' : 's'} broken)` : ''}. You can still save. They will be recorded and shown in your loss diagnosis and review.
              </p>
            )}
            {checklist.length === 0 && rules.length === 0 && <p className="text-sm text-muted">This strategy has no checklist or rules, so there is nothing to confirm.</p>}
          </>
        )}
      </section>

      {/* ---- the trade ---- */}
      <section>
        <SectionTitle>The trade</SectionTitle>
        <div className="card grid grid-cols-2 gap-4">
          <div className="col-span-2"><Field label="Date and time"><input className="input" type="datetime-local" value={draft.openedAt} onChange={(e) => set('openedAt', e.target.value)} /></Field></div>
          <div className="col-span-2"><Field label="Instrument"><input className="input" placeholder="EURUSD" autoCapitalize="characters" value={draft.instrument} onChange={(e) => set('instrument', e.target.value)} /></Field></div>
          <div className="col-span-2">
            <span className="label">Direction</span>
            <Seg ariaLabel="Direction" value={draft.direction} onChange={(v) => set('direction', v)} options={[{ value: 'Long', label: 'Long' }, { value: 'Short', label: 'Short' }]} />
          </div>
          <Field label="Entry"><input className="input num" inputMode="decimal" value={draft.entry} onChange={(e) => set('entry', e.target.value)} /></Field>
          <Field label="Exit"><input className="input num" inputMode="decimal" value={draft.exit} onChange={(e) => set('exit', e.target.value)} /></Field>
          <Field label="Stop loss"><input className="input num" inputMode="decimal" value={draft.stopLoss} onChange={(e) => set('stopLoss', e.target.value)} /></Field>
          <Field label="Take profit"><input className="input num" inputMode="decimal" value={draft.takeProfit} onChange={(e) => set('takeProfit', e.target.value)} /></Field>
          <Field label="Position size"><input className="input num" inputMode="decimal" value={draft.positionSize} onChange={(e) => set('positionSize', e.target.value)} /></Field>
          <Field label="Risk amount"><input className="input num" inputMode="decimal" value={draft.riskAmount} onChange={(e) => set('riskAmount', e.target.value)} /></Field>
          <div className="col-span-2"><Field label="Profit / loss (optional, needed for the money equity curve)"><input className="input num" inputMode="decimal" value={draft.pnl} onChange={(e) => set('pnl', e.target.value)} /></Field></div>
          <div className="col-span-2">
            <span className="label">Result</span>
            <Seg ariaLabel="Result" value={draft.result} onChange={(v) => set('result', v)} options={[{ value: 'Win', label: 'Win', tone: 'win' }, { value: 'Loss', label: 'Loss', tone: 'loss' }, { value: 'Breakeven', label: 'Breakeven' }]} />
          </div>
          <div className="col-span-2">
            <span className="label">Session</span>
            <div className="flex flex-wrap gap-2">
              {SESSIONS.map((s) => <button type="button" key={s} className="chip" aria-pressed={draft.session === s} onClick={() => set('session', s)}>{s}</button>)}
            </div>
          </div>
        </div>
      </section>

      <section className="card space-y-4">
        <TagPicker label="Market condition" suggestions={SUGGESTED_CONDITION_TAGS} value={draft.conditionTags} onChange={(v) => set('conditionTags', v)} />
        <textarea className="textarea" style={{ minHeight: 72 }} placeholder="Market condition notes (optional)" value={draft.conditionNotes} onChange={(e) => set('conditionNotes', e.target.value)} />
      </section>

      <section className="card space-y-3">
        <div className="flex items-center justify-between">
          <span className="label" style={{ marginBottom: 0 }}>Thought process (Markdown)</span>
          <button type="button" className="chip" aria-pressed={preview} onClick={() => setPreview(!preview)}><Icon name="eye" size={16} /> Preview</button>
        </div>
        {preview ? (
          <div className="card-flat" style={{ minHeight: 110 }}>{draft.thoughtProcess.trim() ? <Md text={draft.thoughtProcess} /> : <p className="text-muted text-sm">Nothing to preview.</p>}</div>
        ) : (
          <textarea className="textarea" style={{ minHeight: 170 }} placeholder="Why did you take this trade? What did you see? What did you expect? Use # headings, - lists, **bold**."
            value={draft.thoughtProcess} onChange={(e) => set('thoughtProcess', e.target.value)} />
        )}
      </section>

      <section>
        <SectionTitle>How you felt</SectionTitle>
        <div className="card space-y-6">
          {emotionBlock('before', 'Before')}
          {emotionBlock('during', 'During')}
          {emotionBlock('after', 'After')}
        </div>
      </section>

      <section>
        <SectionTitle>Screenshots</SectionTitle>
        <div className="card space-y-4">
          <FilePicker title="Add screenshots" hint="TP Edge can read entry, stop, target and time from them" accept="image/*" multiple onFiles={(f) => addFiles(f)} />
          <label className="flex items-start gap-3 text-sm">
            <input type="checkbox" className="mt-1" style={{ width: 18, height: 18 }} checked={autoRead} onChange={(e) => setAutoRead(e.target.checked)} />
            <span>Read details from new screenshots automatically. It only fills empty fields and shows what it read.</span>
          </label>
          {ocrBusy && <p className="text-sm text-muted" role="status">Reading the screenshot... this can take a while on a slow phone.</p>}
          {ocrNote && (
            <div className="card-flat space-y-2" style={{ outline: '2px solid var(--brand)' }}>
              <p style={{ fontWeight: 700 }}>{ocrNote.filled.length > 0 ? 'Filled from the screenshot. Check every value before saving.' : 'Nothing could be read with confidence. Enter the details yourself.'}</p>
              <ul className="text-sm space-y-1">
                {ocrNote.filled.map((f, i) => (
                  <li key={i}><strong>{f.label}:</strong> <span className="num">{f.value}</span> <span className="text-muted">(from "{f.source}"{f.how === 'inferred' ? ', worked out' : ''})</span></li>
                ))}
              </ul>
              {ocrNote.filled.some((f) => f.label === 'Date and time') && <p className="text-sm text-warn">The time is copied as written on the screenshot. Check it matches your time zone.</p>}
              {ocrNote.warnings.map((w, i) => <p key={i} className="text-sm text-warn">{w}</p>)}
              <div className="flex gap-2">
                {ocrNote.keys.length > 0 && <button type="button" className="btn" onClick={undoOcr}>Undo</button>}
                <button type="button" className="btn btn-quiet" onClick={() => setOcrNote(null)}>Dismiss</button>
              </div>
              {ocrNote.raw && (
                <details>
                  <summary className="text-sm cursor-pointer">Text that was read</summary>
                  <pre className="text-xs whitespace-pre-wrap mt-2">{ocrNote.raw}</pre>
                </details>
              )}
            </div>
          )}
          <div className="grid grid-cols-2 gap-3">
            {shots.map((s) => (
              <div key={s.id} className="space-y-2">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={s.annotatedDataUrl ?? s.dataUrl} alt="Trade screenshot" className="w-full" style={{ borderRadius: 14, border: '1px solid var(--line)' }} />
                <div className="flex flex-wrap gap-2">
                  <button type="button" className="btn" style={{ minHeight: 38, padding: '4px 12px' }} onClick={() => setAnnotating(s.id)}>Annotate</button>
                  <button type="button" className="btn" style={{ minHeight: 38, padding: '4px 12px' }} disabled={ocrBusy} onClick={() => readShot(s)}>Read details</button>
                  <button type="button" className="btn btn-danger icon-btn" style={{ width: 38, height: 38 }} aria-label="Remove screenshot" onClick={() => setShots((l) => l.filter((x) => x.id !== s.id))}><Icon name="trash" size={16} /></button>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {saveError && <p className="text-loss text-sm" role="alert">{saveError}</p>}
      <div className="space-y-3">
        <button type="button" className="btn btn-primary btn-lg btn-block" disabled={busy} onClick={save}>
          <Icon name="check" size={20} strokeWidth={2.4} />
          {busy ? 'Saving...' : gateOpen ? 'Save trade' : `Save trade (${gateGaps} not confirmed)`}
        </button>
        <button type="button" className="btn btn-quiet btn-block" onClick={() => onDone()}>Cancel</button>
      </div>

      {annotating_ && (
        <Annotator
          src={annotating_.dataUrl}
          initialShapes={annotating_.annotationsJson}
          onCancel={() => setAnnotating(null)}
          onSave={(r) => {
            setShots((l) => l.map((x) => (x.id === annotating_.id ? { ...x, annotatedDataUrl: r.annotatedDataUrl, annotationsJson: r.annotationsJson } : x)));
            setAnnotating(null);
          }}
        />
      )}
    </div>
  );
}
