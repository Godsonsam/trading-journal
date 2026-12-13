'use client';
import { useEffect, useMemo, useState } from 'react';
import { diagnoseLoss } from '../core/diagnose.ts';
import { gateOf, gateProblems } from '../core/gate.ts';
import { filterTrades, type TradeFilter } from '../core/filter.ts';
import { rMultiple } from '../core/stats.ts';
import type { Screenshot, Trade } from '../core/types.ts';
import { DiagnosisPanel, Empty, FilterBar, ResultBadge, ScreenTitle } from './Controls.tsx';
import { Icon } from './icons.tsx';
import { Md } from './Md.tsx';
import { useStore } from './store.tsx';
import { useToast } from './toast.tsx';
import { TradeForm } from './TradeForm.tsx';

function Shots({ ids }: { ids: string[] }) {
  const store = useStore();
  const [shots, setShots] = useState<Screenshot[]>([]);
  useEffect(() => {
    let cancelled = false;
    Promise.all(ids.map((id) => store.getScreenshot(id))).then((l) => {
      if (!cancelled) setShots(l.filter((s): s is Screenshot => !!s));
    });
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ids.join(',')]);
  if (shots.length === 0) return null;
  return (
    <div className="grid grid-cols-2 gap-2">
      {shots.map((s) => (
        // eslint-disable-next-line @next/next/no-img-element
        <img key={s.id} src={s.annotatedDataUrl ?? s.dataUrl} alt="Trade screenshot" className="w-full" style={{ borderRadius: 14, border: '1px solid var(--line)' }} />
      ))}
    </div>
  );
}

function Phase({ title, tags, notes }: { title: string; tags: string[]; notes: string }) {
  if (tags.length === 0 && !notes) return null;
  return <p className="text-sm"><span className="text-muted" style={{ fontWeight: 600 }}>{title}: </span>{tags.join(', ')}{notes ? ` - ${notes}` : ''}</p>;
}

function TradeCard({ t, onEdit }: { t: Trade; onEdit: () => void }) {
  const store = useStore();
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const strategy = store.strategies.find((s) => s.id === t.strategyId);
  const r = rMultiple(t);
  const gaps = useMemo(() => gateProblems(gateOf(t, strategy)), [t, strategy]);
  const diagnosis = useMemo(() => (open && t.result === 'Loss' ? diagnoseLoss(t, strategy, store.trades) : null), [open, t, strategy, store.trades]);
  return (
    <div className="card">
      <button type="button" className="w-full text-left" aria-expanded={open} onClick={() => setOpen(!open)}>
        <div className="flex items-center justify-between gap-2">
          <span className="display" style={{ fontSize: 19, fontWeight: 800 }}>{t.instrument} <span className="text-muted" style={{ fontSize: 14, fontWeight: 600 }}>{t.direction}</span></span>
          <span className="flex items-center gap-2"><ResultBadge result={t.result} /><Icon name="down" size={18} className="text-muted" /></span>
        </div>
        <p className="text-sm text-muted" style={{ marginTop: 2 }}>
          {new Date(t.openedAt).toLocaleString(undefined, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })} · {t.session} · {strategy?.name ?? '(strategy missing)'}
          {r !== null ? ` · ${r.toFixed(2)}R` : ''}{t.pnl !== null ? ` · ${t.pnl}` : ''}
        </p>
      </button>
      {open && (
        <div className="mt-4 space-y-3">
          <p className="text-sm num card-flat">Entry {t.entry}{t.exit !== null ? ` → exit ${t.exit}` : ''}{t.stopLoss !== null ? ` · SL ${t.stopLoss}` : ''}{t.takeProfit !== null ? ` · TP ${t.takeProfit}` : ''}</p>
          {gaps.length > 0 && (
            <div className="card-flat">
              <p className="section-title" style={{ margin: '0 0 6px' }}>Missing before this trade</p>
              <ul className="text-sm space-y-1">{gaps.map((g) => <li key={g}>{g}</li>)}</ul>
            </div>
          )}
          {t.conditionTags.length > 0 && <p className="text-sm"><span className="text-muted" style={{ fontWeight: 600 }}>Conditions: </span>{t.conditionTags.join(', ')}{t.conditionNotes ? ` - ${t.conditionNotes}` : ''}</p>}
          {t.thoughtProcess && <Md text={t.thoughtProcess} />}
          <Phase title="Before" tags={t.emotions.before.tags} notes={t.emotions.before.notes} />
          <Phase title="During" tags={t.emotions.during.tags} notes={t.emotions.during.notes} />
          <Phase title="After" tags={t.emotions.after.tags} notes={t.emotions.after.notes} />
          <Shots ids={t.screenshotIds} />
          {diagnosis && <DiagnosisPanel d={diagnosis} />}
          <div className="flex gap-2">
            <button type="button" className="btn" onClick={onEdit}><Icon name="edit" size={16} /> Edit</button>
            <button type="button" className="btn btn-danger" onClick={() => { if (window.confirm('Delete this trade? This cannot be undone.')) { store.deleteTrade(t.id); toast('Trade deleted'); } }}><Icon name="trash" size={16} /> Delete</button>
          </div>
        </div>
      )}
    </div>
  );
}

export function TradesTab({ openNew, onOpened }: { openNew: boolean; onOpened: () => void }) {
  const store = useStore();
  const toast = useToast();
  const [mode, setMode] = useState<'list' | 'new' | { edit: Trade }>(openNew ? 'new' : 'list');
  const [filter, setFilter] = useState<TradeFilter>({});
  const [justSaved, setJustSaved] = useState<Trade | null>(null);

  // The + button asks for a new trade, whether this screen is already open or not.
  useEffect(() => {
    if (openNew) {
      setJustSaved(null);
      setMode('new');
      onOpened();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [openNew]);

  const shown = useMemo(
    () => filterTrades(store.trades, filter).sort((a, b) => Date.parse(b.openedAt) - Date.parse(a.openedAt)),
    [store.trades, filter],
  );

  if (mode !== 'list') {
    return (
      <TradeForm
        initial={mode === 'new' ? undefined : mode.edit}
        onDone={(saved) => {
          setMode('list');
          if (saved) toast('Trade saved');
          // A saved loss shows its diagnosis straight away.
          setJustSaved(saved && saved.result === 'Loss' ? saved : null);
          window.scrollTo({ top: 0 });
        }}
      />
    );
  }

  const loss = justSaved ? store.trades.find((t) => t.id === justSaved.id) ?? justSaved : null;
  return (
    <div className="space-y-4">
      <ScreenTitle>Trades</ScreenTitle>
      <button type="button" className="btn btn-primary btn-lg btn-block" onClick={() => { setJustSaved(null); setMode('new'); }}><Icon name="plus" size={20} strokeWidth={2.4} /> New trade</button>
      {loss && (
        <div className="space-y-2">
          <DiagnosisPanel d={diagnoseLoss(loss, store.strategies.find((s) => s.id === loss.strategyId), store.trades)!} />
          <button type="button" className="btn btn-quiet" onClick={() => setJustSaved(null)}>Dismiss</button>
        </div>
      )}
      {store.trades.length > 0 && <FilterBar filter={filter} onChange={setFilter} strategies={store.strategies} trades={store.trades} />}
      {store.trades.length > 0 && <p className="text-sm text-muted" style={{ fontWeight: 600 }}>{shown.length} of {store.trades.length} trades</p>}
      {shown.map((t) => <TradeCard key={t.id} t={t} onEdit={() => setMode({ edit: t })} />)}
      {store.trades.length === 0 && <div className="card"><Empty icon="list" title="No trades yet"><p>Pass your gate, then log your first trade.</p></Empty></div>}
      {store.trades.length > 0 && shown.length === 0 && <div className="card"><Empty icon="filter" title="Nothing matches"><p>Try clearing some filters.</p></Empty></div>}
    </div>
  );
}
