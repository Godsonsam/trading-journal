'use client';
// Home: the gate. What you promised yourself before every trade comes first,
// then your record. A trade is clean when every checklist item was ticked and every rule followed,
// counted only from your own entries.
import { useMemo } from 'react';
import { dayStrip, ruleStreak, rulesKept } from '../core/discipline.ts';
import { calcRates, equityCurve } from '../core/stats.ts';
import { Empty, ResultBadge, SectionTitle } from './Controls.tsx';
import { Icon } from './icons.tsx';
import { useStore } from './store.tsx';

/** Tiny line of the last R results. Drawn by hand as SVG so it needs no chart library. */
function Sparkline({ values }: { values: number[] }) {
  if (values.length < 2) return null;
  const w = 100, h = 36, pad = 3;
  const min = Math.min(...values), max = Math.max(...values);
  const span = max - min || 1;
  const pts = values.map((v, i) => `${(pad + (i / (values.length - 1)) * (w - 2 * pad)).toFixed(2)},${(h - pad - ((v - min) / span) * (h - 2 * pad)).toFixed(2)}`);
  return (
    <svg viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none" style={{ width: '100%', height: 48 }} aria-label="Recent equity in R" role="img">
      <polyline points={pts.join(' ')} fill="none" stroke="var(--brand)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

export function HomeTab({ onNewTrade, onOpenStrategies, onOpenTrades }: { onNewTrade: () => void; onOpenStrategies: () => void; onOpenTrades: () => void }) {
  const store = useStore();
  const selected = store.strategies.find((s) => s.id === store.selectedStrategyId);
  const now = useMemo(() => new Date(), []);

  const streak = useMemo(() => ruleStreak(store.trades, store.strategies), [store.trades, store.strategies]);
  const kept = useMemo(() => rulesKept(store.trades, store.strategies, 30, now), [store.trades, store.strategies, now]);
  const strip = useMemo(() => dayStrip(store.trades, store.strategies, 14, now), [store.trades, store.strategies, now]);
  const month = useMemo(() => calcRates(store.trades.filter((t) => Date.parse(t.openedAt) >= now.getTime() - 30 * 86_400_000)), [store.trades, now]);
  const curve = useMemo(() => equityCurve(store.trades, 'R').points.slice(-30).map((p) => p.value), [store.trades]);
  const recent = useMemo(() => [...store.trades].sort((a, b) => Date.parse(b.openedAt) - Date.parse(a.openedAt)).slice(0, 3), [store.trades]);
  const names = useMemo(() => new Map(store.strategies.map((s) => [s.id, s.name])), [store.strategies]);

  const dateLabel = now.toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' });

  return (
    <div className="screen space-y-5">
      <p className="text-muted" style={{ margin: '6px 2px 0', fontWeight: 600 }}>{dateLabel}</p>

      {/* ---- the gate ---- */}
      {selected ? (
        <section className="hero" aria-label="Your gate">
          <p className="hero-eyebrow">Your gate</p>
          <h2 className="display" style={{ fontSize: 28, fontWeight: 800, lineHeight: 1.1, margin: '6px 0 14px' }}>{selected.name}</h2>

          <p className="hero-eyebrow" style={{ marginBottom: 8 }}>Confirm before you enter</p>
          <div className="space-y-2" style={{ marginBottom: 14 }}>
            {selected.checklist.length === 0 && <p className="hero-item" style={{ opacity: .85 }}>No checklist items yet. Add some in Strategies.</p>}
            {selected.checklist.map((c) => (
              <div key={c.id} className="hero-item"><span className="hero-tick" /><span>{c.text}</span></div>
            ))}
          </div>

          {selected.hardRules.length > 0 && (
            <>
              <p className="hero-eyebrow" style={{ marginBottom: 8 }}>Never break</p>
              <div className="space-y-2" style={{ marginBottom: 16 }}>
                {selected.hardRules.map((r) => (
                  <div key={r.id} className="hero-item"><span className="hero-rule"><Icon name="shield" size={14} strokeWidth={2.2} /></span><span>{r.text}</span></div>
                ))}
              </div>
            </>
          )}
          <button type="button" className="btn btn-white btn-lg btn-block" onClick={onNewTrade}>
            Take a trade <Icon name="arrow" size={20} />
          </button>
        </section>
      ) : (
        <section className="card">
          <Empty icon="shield" title={store.strategies.length ? 'Pick your strategy' : 'Set your first gate'}>
            <p style={{ marginBottom: 14 }}>
              {store.strategies.length
                ? 'Choose a strategy at the top. Its checklist and rules will wait here before every trade.'
                : 'A strategy holds your checklist and hard rules. You will confirm them before each trade is saved.'}
            </p>
            <button type="button" className="btn btn-primary" onClick={onOpenStrategies}>{store.strategies.length ? 'Open strategies' : 'Create a strategy'}</button>
          </Empty>
        </section>
      )}

      {/* ---- record ---- */}
      <section>
        <SectionTitle>Your record</SectionTitle>
        <div className="grid grid-cols-3 gap-3">
          <div className="kpi">
            <div className="flex items-center gap-1" style={{ color: 'var(--brand-text)' }}><Icon name="bolt" size={16} strokeWidth={2.2} /></div>
            <p className="kpi-num display num" style={{ marginTop: 4 }}>{streak}</p>
            <p className="kpi-label">Clean streak</p>
          </div>
          <div className="kpi">
            <div style={{ color: 'var(--brand-text)' }}><Icon name="shield" size={16} strokeWidth={2.2} /></div>
            <p className="kpi-num display num" style={{ marginTop: 4 }}>{kept.rate === null ? '-' : `${Math.round(kept.rate * 100)}%`}</p>
            <p className="kpi-label">Clean trades, 30 days</p>
          </div>
          <div className="kpi">
            <div style={{ color: 'var(--brand-text)' }}><Icon name="target" size={16} strokeWidth={2.2} /></div>
            <p className="kpi-num display num" style={{ marginTop: 4 }}>{month.total ? `${Math.round(month.winRate * 100)}%` : '-'}</p>
            <p className="kpi-label">Win rate, 30 days</p>
          </div>
        </div>
        <p className="text-muted text-xs" style={{ margin: '8px 2px 0' }}>
          A clean trade has every checklist item ticked and every rule followed. Counted from trades you logged by hand
          {kept.checked ? ` (${kept.checked} in the last 30 days)` : ''}.
        </p>
      </section>

      {/* ---- 14 days ---- */}
      <section className="card">
        <div className="flex items-center justify-between" style={{ marginBottom: 12 }}>
          <p className="display" style={{ fontSize: 18, fontWeight: 800 }}>Last 14 days</p>
          <div className="flex items-center gap-3 text-xs text-muted" style={{ fontWeight: 600 }}>
            <span className="flex items-center gap-1"><span style={{ width: 10, height: 10, borderRadius: 3, background: 'var(--brand)' }} />Clean</span>
            <span className="flex items-center gap-1"><span style={{ width: 10, height: 10, borderRadius: 3, background: 'var(--loss)' }} />Gaps</span>
          </div>
        </div>
        <div className="strip" role="img" aria-label="Clean or not clean for each of the last 14 days">
          {strip.map((d, i) => (
            <div key={d.date} className="day" data-state={d.state} data-today={i === strip.length - 1} title={`${d.date}: ${d.state === 'none' ? 'no counted trades' : d.state === 'clean' ? 'every item ticked and every rule followed' : 'something was missing or a rule was broken'}`} />
          ))}
        </div>
        {curve.length >= 2 && (
          <div style={{ marginTop: 16 }}>
            <p className="text-muted text-xs" style={{ fontWeight: 600, marginBottom: 2 }}>Equity in R, last {curve.length} trades</p>
            <Sparkline values={curve} />
          </div>
        )}
      </section>

      {/* ---- recent ---- */}
      <section>
        <div className="flex items-center justify-between">
          <SectionTitle>Recent trades</SectionTitle>
          {store.trades.length > 0 && <button type="button" className="btn btn-quiet" style={{ minHeight: 32, padding: '0 6px', color: 'var(--brand-text)' }} onClick={onOpenTrades}>See all</button>}
        </div>
        {recent.length === 0 ? (
          <div className="card"><Empty icon="list" title="No trades yet"><p>Your first logged trade will appear here.</p></Empty></div>
        ) : (
          <div className="space-y-3">
            {recent.map((t) => (
              <button key={t.id} type="button" className="card w-full text-left" onClick={onOpenTrades} style={{ cursor: 'pointer' }}>
                <div className="flex items-center justify-between gap-2">
                  <span className="display" style={{ fontSize: 18, fontWeight: 800 }}>{t.instrument} <span className="text-muted" style={{ fontSize: 14, fontWeight: 600 }}>{t.direction}</span></span>
                  <ResultBadge result={t.result} />
                </div>
                <p className="text-sm text-muted" style={{ marginTop: 2 }}>{new Date(t.openedAt).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })} · {t.session} · {names.get(t.strategyId) ?? '(strategy missing)'}</p>
              </button>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
