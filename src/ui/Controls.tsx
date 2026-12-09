'use client';
// Shared building blocks used across the screens.
import { useState, type ReactNode } from 'react';
import { SESSIONS } from '../core/constants.ts';
import type { Diagnosis } from '../core/diagnose.ts';
import type { TradeFilter } from '../core/filter.ts';
import type { Rates } from '../core/stats.ts';
import type { Result, Strategy, Trade } from '../core/types.ts';
import { Icon, type IconName } from './icons.tsx';
import { pct } from './util.ts';

export function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="block">
      <span className="label">{label}</span>
      {children}
    </label>
  );
}

export function SectionTitle({ children }: { children: ReactNode }) {
  return <h3 className="section-title">{children}</h3>;
}

export function ScreenTitle({ children, back }: { children: ReactNode; back?: { label: string; onClick: () => void } }) {
  return (
    <div>
      {back && (
        <button type="button" className="btn btn-quiet" style={{ minHeight: 36, padding: '4px 8px 4px 2px', color: 'var(--brand-text)' }} onClick={back.onClick}>
          <Icon name="left" size={18} /> {back.label}
        </button>
      )}
      <h1 className="screen-title display">{children}</h1>
    </div>
  );
}

export function Empty({ icon, title, children }: { icon: IconName; title: string; children?: ReactNode }) {
  return (
    <div className="empty">
      <div className="empty-ico"><Icon name={icon} size={30} /></div>
      <p className="display" style={{ fontSize: 20, fontWeight: 800, color: 'var(--fg)' }}>{title}</p>
      <div style={{ marginTop: 4 }}>{children}</div>
    </div>
  );
}

/** Segmented buttons: pick exactly one. */
export function Seg<T extends string>({ value, onChange, options, ariaLabel }: {
  value: T; onChange: (v: T) => void; ariaLabel: string;
  options: { value: T; label: string; tone?: 'win' | 'loss' | 'brand' }[];
}) {
  return (
    <div className="seg" role="radiogroup" aria-label={ariaLabel}>
      {options.map((o) => (
        <button key={o.value} type="button" role="radio" aria-checked={value === o.value} data-tone={o.tone} className="seg-btn" onClick={() => onChange(o.value)}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

/** Big tap target for choosing image files. */
export function FilePicker({ title, hint, accept, multiple, onFiles, icon = 'camera' }: {
  title: string; hint?: string; accept: string; multiple?: boolean; icon?: IconName; onFiles: (files: FileList) => void;
}) {
  return (
    <label className="drop">
      <input type="file" accept={accept} multiple={multiple} onChange={(e) => { if (e.target.files && e.target.files.length) onFiles(e.target.files); e.target.value = ''; }} />
      <span className="drop-icon"><Icon name={icon} size={24} /></span>
      <strong style={{ color: 'var(--fg)', fontSize: 15 }}>{title}</strong>
      {hint && <span>{hint}</span>}
    </label>
  );
}

export function ResultBadge({ result }: { result: Result }) {
  const cls = result === 'Win' ? 'badge-win' : result === 'Loss' ? 'badge-loss' : 'badge-be';
  const icon: IconName | null = result === 'Win' ? 'check' : result === 'Loss' ? 'close' : null;
  return (
    <span className={`badge ${cls}`}>
      {icon && <Icon name={icon} size={12} strokeWidth={2.6} />}
      {result}
    </span>
  );
}

/** Pick tags from suggestions or type your own. */
export function TagPicker({ label, value, onChange, suggestions = [] }: {
  label: string; value: string[]; onChange: (v: string[]) => void; suggestions?: readonly string[];
}) {
  const [text, setText] = useState('');
  const has = (t: string) => value.some((v) => v.toLowerCase() === t.toLowerCase());
  const toggle = (t: string) => onChange(has(t) ? value.filter((v) => v.toLowerCase() !== t.toLowerCase()) : [...value, t]);
  const add = () => {
    const t = text.trim();
    if (t && !has(t)) onChange([...value, t]);
    setText('');
  };
  const all = [...suggestions, ...value.filter((v) => !suggestions.some((s) => s.toLowerCase() === v.toLowerCase()))];
  return (
    <div>
      <span className="label">{label}</span>
      <div className="flex flex-wrap gap-2 mb-3">
        {all.map((t) => (
          <button type="button" key={t} className="chip" aria-pressed={has(t)} onClick={() => toggle(t)}>{t}</button>
        ))}
      </div>
      <div className="flex gap-2">
        <input
          className="input" value={text} placeholder="Add your own"
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); add(); } }}
        />
        <button type="button" className="btn" onClick={add}>Add</button>
      </div>
    </div>
  );
}

/** Wins / losses / breakeven cells for a table row. */
export function RateCells({ r }: { r: Rates }) {
  // Count on top, percentage under it in muted text, so three rate columns fit a phone.
  const cell = (n: number, rate: number) => (
    <td><span style={{ fontWeight: 700 }}>{n}</span><span className="text-muted" style={{ display: 'block', fontSize: 12 }}>{pct(rate, r.total)}</span></td>
  );
  return (
    <>
      <td>{r.total}</td>
      {cell(r.wins, r.winRate)}
      {cell(r.losses, r.lossRate)}
      {cell(r.breakevens, r.breakevenRate)}
    </>
  );
}

export const RATE_HEAD = (
  <>
    <th>Trades</th><th>Win</th><th>Loss</th><th>BE</th>
  </>
);

export function DiagnosisPanel({ d }: { d: Diagnosis }) {
  const color = { high: 'var(--loss)', medium: 'var(--warn)', low: 'var(--muted)' } as const;
  return (
    <div className="card" style={{ borderColor: 'var(--brand)' }}>
      <p className="display" style={{ fontSize: 18, fontWeight: 800 }}>Loss diagnosis</p>
      <p className="text-sm" style={{ margin: '4px 0 10px' }}>{d.summary}</p>
      <ul className="space-y-3">
        {d.findings.map((f, i) => (
          <li key={i} className="text-sm card-flat">
            <span style={{ color: color[f.severity], fontWeight: 800, fontSize: 11, letterSpacing: '.08em', textTransform: 'uppercase', marginRight: 8 }}>{f.severity}</span>
            {f.evidence} <span className="text-muted">{f.recommendation}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

const toggleIn = <T,>(list: T[] | undefined, v: T): T[] => {
  const cur = list ?? [];
  return cur.includes(v) ? cur.filter((x) => x !== v) : [...cur, v];
};

function Group({ title, items, selected, onToggle }: {
  title: string; items: { value: string; label: string }[]; selected: string[]; onToggle: (v: string) => void;
}) {
  if (items.length === 0) return null;
  return (
    <div>
      <span className="label">{title}</span>
      <div className="flex flex-wrap gap-2">
        {items.map((i) => (
          <button type="button" key={i.value} className="chip" aria-pressed={selected.includes(i.value)} onClick={() => onToggle(i.value)}>{i.label}</button>
        ))}
      </div>
    </div>
  );
}

/** Filter by strategy + session + emotion + market condition + result. AND between groups, OR inside a group. */
export function FilterBar({ filter, onChange, strategies, trades }: {
  filter: TradeFilter; onChange: (f: TradeFilter) => void; strategies: Strategy[]; trades: Trade[];
}) {
  const [open, setOpen] = useState(false);
  const distinct = (get: (t: Trade) => string[]) => {
    const m = new Map<string, string>();
    for (const t of trades) for (const x of get(t)) if (x.trim() && !m.has(x.trim().toLowerCase())) m.set(x.trim().toLowerCase(), x.trim());
    return [...m.values()].sort((a, b) => a.localeCompare(b));
  };
  const emotions = distinct((t) => [...t.emotions.before.tags, ...t.emotions.during.tags, ...t.emotions.after.tags]);
  const conditions = distinct((t) => t.conditionTags);
  const count = (filter.strategyIds?.length ?? 0) + (filter.sessions?.length ?? 0) + (filter.emotions?.length ?? 0) + (filter.conditions?.length ?? 0) + (filter.results?.length ?? 0);
  return (
    <div className="card">
      <div className="flex items-center justify-between gap-2">
        <button type="button" className="btn" aria-expanded={open} onClick={() => setOpen(!open)}>
          <Icon name="filter" size={18} /> {open ? 'Hide filters' : 'Filters'}
          {count > 0 && <span className="badge" style={{ background: 'var(--brand)', color: 'var(--on-brand)', padding: '0 8px' }}>{count}</span>}
        </button>
        {count > 0 && <button type="button" className="btn btn-quiet" onClick={() => onChange({})}>Clear all</button>}
      </div>
      {open && (
        <div className="space-y-4 mt-4">
          <Group title="Strategy" items={strategies.map((s) => ({ value: s.id, label: s.name }))} selected={filter.strategyIds ?? []} onToggle={(v) => onChange({ ...filter, strategyIds: toggleIn(filter.strategyIds, v) })} />
          <Group title="Session" items={SESSIONS.map((s) => ({ value: s, label: s }))} selected={filter.sessions ?? []} onToggle={(v) => onChange({ ...filter, sessions: toggleIn(filter.sessions, v as (typeof SESSIONS)[number]) })} />
          <Group title="Result" items={(['Win', 'Loss', 'Breakeven'] as const).map((s) => ({ value: s, label: s }))} selected={filter.results ?? []} onToggle={(v) => onChange({ ...filter, results: toggleIn(filter.results, v as Result) })} />
          <Group title="Emotion" items={emotions.map((s) => ({ value: s, label: s }))} selected={filter.emotions ?? []} onToggle={(v) => onChange({ ...filter, emotions: toggleIn(filter.emotions, v) })} />
          <Group title="Market condition" items={conditions.map((s) => ({ value: s, label: s }))} selected={filter.conditions ?? []} onToggle={(v) => onChange({ ...filter, conditions: toggleIn(filter.conditions, v) })} />
        </div>
      )}
    </div>
  );
}
