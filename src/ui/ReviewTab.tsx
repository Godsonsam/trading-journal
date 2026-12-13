'use client';
import { useMemo, useState } from 'react';
import { buildReview } from '../core/review.ts';
import { Empty, ResultBadge, Seg } from './Controls.tsx';
import { Md } from './Md.tsx';
import { useStore } from './store.tsx';

function Phase({ title, tags, notes }: { title: string; tags: string[]; notes: string }) {
  return (
    <p className="text-sm">
      <span className="text-muted">{title}: </span>
      {tags.length || notes ? <>{tags.join(', ')}{notes ? ` - ${notes}` : ''}</> : <span className="text-muted">nothing recorded</span>}
    </p>
  );
}

export function ReviewTab() {
  const store = useStore();
  const [days, setDays] = useState<7 | 30>(7);
  const review = useMemo(() => buildReview(store.trades, store.strategies, days), [store.trades, store.strategies, days]);
  const s = review.summary;

  return (
    <div className="space-y-3">
      <Seg ariaLabel="Review period" value={String(days) as '7' | '30'} onChange={(v) => setDays(v === '7' ? 7 : 30)} options={[{ value: '7', label: 'Last 7 days' }, { value: '30', label: 'Last 30 days' }]} />

      <div className="card space-y-1">
        <p className="display" style={{ fontSize: 18, fontWeight: 800 }}>{s.total} trade{s.total === 1 ? '' : 's'}: {s.wins} wins, {s.losses} losses, {s.breakevens} breakeven</p>
        {s.pnlTradeCount > 0 && <p className="text-sm">P/L entered on {s.pnlTradeCount} trades: {Number(s.pnl.toFixed(2))}</p>}
        <p className="text-sm">Trades with a broken hard rule: {s.tradesWithBrokenRules}</p>
        <p className="text-sm">Trades with a checklist item not confirmed: {s.tradesWithMissing}</p>
        {s.topMissing.length > 0 && <p className="text-sm">Missed most often: {s.topMissing.map((m) => `${m.text} (${m.count})`).join(', ')}</p>}
        {s.topEmotions.length > 0 && <p className="text-sm">Most tagged emotions: {s.topEmotions.map((e) => `${e.tag} (${e.count})`).join(', ')}</p>}
      </div>

      {review.rows.length === 0 && <div className="card"><Empty icon="clock" title={`No trades in the last ${days} days`}><p>Nothing to reflect on yet.</p></Empty></div>}

      {review.rows.map(({ trade: t, strategyName, r, brokenRules, missingCriteria, unansweredRules }) => (
        <div key={t.id} className="card space-y-3">
          <div className="flex items-center justify-between gap-2">
            <span className="display" style={{ fontSize: 18, fontWeight: 800 }}>{t.instrument} <span className="text-muted" style={{ fontSize: 14, fontWeight: 600 }}>{t.direction}</span></span>
            <ResultBadge result={t.result} />
          </div>
          <p className="text-sm text-muted">{new Date(t.openedAt).toLocaleString()} · {t.session} · {strategyName}{r !== null ? ` · ${r.toFixed(2)}R` : ''}{t.pnl !== null ? ` · ${t.pnl}` : ''}</p>
          {/* Side by side on wide screens, stacked on a phone. */}
          <div className="grid gap-3 md:grid-cols-3">
            <div className="space-y-1">
              <p className="section-title" style={{ margin: 0 }}>Emotions</p>
              <Phase title="Before" tags={t.emotions.before.tags} notes={t.emotions.before.notes} />
              <Phase title="During" tags={t.emotions.during.tags} notes={t.emotions.during.notes} />
              <Phase title="After" tags={t.emotions.after.tags} notes={t.emotions.after.notes} />
            </div>
            <div className="md:col-span-2">
              <p className="section-title" style={{ margin: 0 }}>Your notes</p>
              {t.thoughtProcess.trim() ? <Md text={t.thoughtProcess} /> : <p className="text-sm text-muted">No thought process written.</p>}
            </div>
          </div>
          {missingCriteria.length > 0 && <p className="text-sm text-warn">Not confirmed before entry: {missingCriteria.join('; ')}</p>}
          {brokenRules.length > 0 && <p className="text-sm text-bad">Rules broken: {brokenRules.join('; ')}</p>}
          {unansweredRules.length > 0 && <p className="text-sm text-muted">Rules not answered: {unansweredRules.join('; ')}</p>}
        </div>
      ))}
    </div>
  );
}
