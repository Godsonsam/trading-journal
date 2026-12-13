'use client';
import { useMemo, useState } from 'react';
import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { filterTrades, type TradeFilter } from '../core/filter.ts';
import { neglectedCriteria } from '../core/gate.ts';
import { bestConditions, byCondition, bySession, byStrategy, calcRates, equityCurve } from '../core/stats.ts';
import { Empty, FilterBar, RATE_HEAD, RateCells, SectionTitle } from './Controls.tsx';
import { useStore } from './store.tsx';

export function AnalysisTab() {
  const store = useStore();
  const [filter, setFilter] = useState<TradeFilter>({});
  const [unit, setUnit] = useState<'pnl' | 'R'>('R');
  const trades = useMemo(() => filterTrades(store.trades, filter), [store.trades, filter]);
  const names = useMemo(() => new Map(store.strategies.map((s) => [s.id, s.name])), [store.strategies]);

  const overall = calcRates(trades);
  const curve = useMemo(() => equityCurve(trades, unit), [trades, unit]);
  const chartData = curve.points.map((p, i) => ({ n: i + 1, value: Number(p.value.toFixed(2)), date: p.openedAt.slice(0, 10) }));
  const neglect = useMemo(() => neglectedCriteria(trades, store.strategies), [trades, store.strategies]);
  const best = useMemo(() => bestConditions(trades, store.strategies, 3), [trades, store.strategies]);

  if (store.trades.length === 0) return <div className="card"><Empty icon="chart" title="Nothing to analyse yet"><p>Log some trades and your numbers appear here.</p></Empty></div>;

  const table = (title: string, rows: { key: string; total: number; wins: number; losses: number; breakevens: number; winRate: number; lossRate: number; breakevenRate: number }[], label: (k: string) => string) => (
    <div className="card overflow-x-auto">
      <p className="display" style={{ fontSize: 17, fontWeight: 800, marginBottom: 6 }}>{title}</p>
      <div className="table-wrap"><table className="table">
        <thead><tr><th>{title.replace('By ', '')}</th>{RATE_HEAD}</tr></thead>
        <tbody>{rows.map((r) => <tr key={r.key}><td>{label(r.key)}</td><RateCells r={r} /></tr>)}</tbody>
      </table></div>
    </div>
  );

  return (
    <div className="space-y-3">
      <FilterBar filter={filter} onChange={setFilter} strategies={store.strategies} trades={store.trades} />

      <div className="card">
        <p className="display" style={{ fontSize: 17, fontWeight: 800, marginBottom: 10 }}>Overall <span className="text-muted" style={{ fontSize: 14, fontWeight: 600 }}>({overall.total} trades)</span></p>
        <div className="grid grid-cols-3 gap-2 text-center">
          <div><p className="kpi-num display num text-win">{overall.total ? Math.round(overall.winRate * 100) : '-'}{overall.total ? '%' : ''}</p><p className="kpi-label">Win rate ({overall.wins})</p></div>
          <div><p className="kpi-num display num text-loss">{overall.total ? Math.round(overall.lossRate * 100) : '-'}{overall.total ? '%' : ''}</p><p className="kpi-label">Loss rate ({overall.losses})</p></div>
          <div><p className="kpi-num display num">{overall.total ? Math.round(overall.breakevenRate * 100) : '-'}{overall.total ? '%' : ''}</p><p className="kpi-label">Breakeven ({overall.breakevens})</p></div>
        </div>
      </div>

      <div className="card">
        <div className="flex items-center justify-between mb-2">
          <p className="display" style={{ fontSize: 17, fontWeight: 800 }}>Equity curve</p>
          <div className="flex gap-2">
            <button type="button" className="chip" aria-pressed={unit === 'R'} onClick={() => setUnit('R')}>R</button>
            <button type="button" className="chip" aria-pressed={unit === 'pnl'} onClick={() => setUnit('pnl')}>Money</button>
          </div>
        </div>
        {chartData.length < 2 ? (
          <p className="text-sm text-muted">Need at least 2 trades with {unit === 'R' ? 'an exit and a stop loss' : 'a profit/loss value'} to draw a curve.</p>
        ) : (
          <div className="eqchart" style={{ width: '100%', height: 230 }}>
            <ResponsiveContainer>
              <LineChart data={chartData} margin={{ top: 5, right: 8, bottom: 0, left: -10 }}>
                <CartesianGrid stroke="#f0dae4" strokeDasharray="3 3" />
                <XAxis dataKey="n" tick={{ fill: '#745e6a', fontSize: 12 }} />
                <YAxis tick={{ fill: '#745e6a', fontSize: 12 }} />
                <Tooltip contentStyle={{ background: 'var(--surface)', border: '1px solid var(--line-strong)', borderRadius: 12, color: 'var(--fg)' }} />
                <Line type="monotone" dataKey="value" stroke="#c2185b" strokeWidth={3} dot={false} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        )}
        {curve.skipped > 0 && <p className="text-xs text-muted mt-1">{curve.skipped} trade{curve.skipped === 1 ? '' : 's'} left out (missing {unit === 'R' ? 'exit or stop loss' : 'profit/loss'}).</p>}
      </div>

      {table('By strategy', byStrategy(trades), (k) => names.get(k) ?? k)}
      {table('By session', bySession(trades), (k) => k)}
      {table('By market condition', byCondition(trades), (k) => k)}

      <div className="card space-y-3">
        <div>
          <p className="display" style={{ fontSize: 17, fontWeight: 800 }}>What you neglect</p>
          <p className="text-xs text-muted">Checklist items you left unticked and rules you broke or did not answer, most missed first, with how those trades turned out.</p>
        </div>
        {neglect.length === 0 && <p className="text-sm text-muted">No trades with a checklist or rules logged by hand yet.</p>}
        {neglect.map((r) => {
          const small = r.whenMissed.total < 3 || r.whenKept.total < 3;
          const line = (x: typeof r.whenMissed) => (x.total ? `${x.wins}W ${x.losses}L ${x.breakevens}BE (${Math.round(x.winRate * 100)}% win)` : 'no trades');
          return (
            <div key={`${r.strategyId}|${r.itemId}`} className="card-flat" style={r.missed === 0 ? { opacity: 0.7 } : undefined}>
              <p style={{ fontWeight: 700 }}>{r.text}{small && r.missed > 0 ? ' *' : ''}</p>
              <p className="text-xs text-muted">{r.strategyName} · {r.kind === 'rule' ? 'hard rule' : 'checklist'}</p>
              <p className="text-sm" style={{ marginTop: 4 }}>
                <span style={{ fontWeight: 700, color: r.missed ? 'var(--loss)' : 'var(--win)' }}>{r.missed === 0 ? 'Never missed' : `Missed ${r.missed} of ${r.applied}`}</span>
                {r.missed > 0 && r.kind === 'rule' && ' (broken or not answered)'}
              </p>
              {r.missed > 0 && (
                <div className="text-sm text-muted" style={{ marginTop: 2 }}>
                  <p>When missed: {line(r.whenMissed)}</p>
                  <p>When kept: {line(r.whenKept)}</p>
                </div>
              )}
            </div>
          );
        })}
        {neglect.some((r) => r.missed > 0 && (r.whenMissed.total < 3 || r.whenKept.total < 3)) && <p className="text-xs text-muted">* fewer than 3 trades on one side: too few to trust.</p>}
      </div>

      <div className="card overflow-x-auto">
        <p className="display" style={{ fontSize: 17, fontWeight: 800, marginBottom: 2 }}>Which strategy works under which condition</p>
        <p className="text-xs text-muted mb-2">Best win rate first. Rows with fewer than 3 trades are marked and ranked last.</p>
        <div className="table-wrap"><table className="table">
          <thead><tr><th>Strategy</th><th>Condition</th>{RATE_HEAD}</tr></thead>
          <tbody>
            {best.map((r) => (
              <tr key={`${r.strategyId}|${r.condition}`} style={r.reliable ? undefined : { opacity: 0.6 }}>
                <td>{r.strategyName}</td><td>{r.condition}{r.reliable ? '' : ' *'}</td><RateCells r={r} />
              </tr>
            ))}
          </tbody>
        </table></div>
        {best.some((r) => !r.reliable) && <p className="text-xs text-muted mt-2">* fewer than 3 trades: too few to trust.</p>}
      </div>
    </div>
  );
}
