'use client';
// App shell: top bar (brand, current strategy, theme, install), the floating bottom navigation with
// the New trade button in the middle, and the screens.
import { useEffect, useState } from 'react';
import { strategyReminder } from '../core/assistant.ts';
import { daysSinceBackup } from '../core/backup.ts';
import { AnalysisTab } from './AnalysisTab.tsx';
import { AssistantTab, type ChatMessage } from './AssistantTab.tsx';
import { Lockup } from './Brand.tsx';
import { ScreenTitle, Seg } from './Controls.tsx';
import { DataTab } from './DataTab.tsx';
import { Dropdown } from './Dropdown.tsx';
import { HomeTab } from './HomeTab.tsx';
import { Icon, type IconName } from './icons.tsx';
import { Md } from './Md.tsx';
import { ReviewTab } from './ReviewTab.tsx';
import { StoreProvider, useStore } from './store.tsx';
import { StrategiesTab } from './StrategiesTab.tsx';
import { ToastProvider } from './toast.tsx';
import { TradesTab } from './TradesTab.tsx';

// Chrome's install event. It is not in TypeScript's built-in types.
interface InstallEvent extends Event {
  prompt(): Promise<void>;
}

const BASE = process.env.NEXT_PUBLIC_BASE_PATH ?? '';
const THEME_KEY = 'tpedge-theme';

type Tab = 'home' | 'trades' | 'insights' | 'more';
type Sub = null | 'strategies' | 'assistant' | 'data';

const NAV: { id: Tab; label: string; icon: IconName }[] = [
  { id: 'home', label: 'Home', icon: 'home' },
  { id: 'trades', label: 'Trades', icon: 'list' },
  { id: 'insights', label: 'Insights', icon: 'chart' },
  { id: 'more', label: 'More', icon: 'grid' },
];

function NavButton({ item, active, onClick }: { item: (typeof NAV)[number]; active: boolean; onClick: () => void }) {
  return (
    <button type="button" className="nav-btn" aria-current={active ? 'page' : undefined} onClick={onClick}>
      <span className="nav-ico"><Icon name={item.icon} size={22} /></span>
      {item.label}
    </button>
  );
}

function MoreRow({ icon, title, text, onClick }: { icon: IconName; title: string; text: string; onClick: () => void }) {
  return (
    <button type="button" className="card w-full text-left flex items-center gap-4" style={{ cursor: 'pointer' }} onClick={onClick}>
      <span className="drop-icon" style={{ flex: 'none' }}><Icon name={icon} size={24} /></span>
      <span style={{ flex: 1 }}>
        <span className="display" style={{ display: 'block', fontSize: 18, fontWeight: 800 }}>{title}</span>
        <span className="text-sm text-muted">{text}</span>
      </span>
      <Icon name="right" size={20} className="text-muted" />
    </button>
  );
}

function Shell() {
  const store = useStore();
  const [tab, setTab] = useState<Tab>('home');
  const [sub, setSub] = useState<Sub>(null);
  const [insight, setInsight] = useState<'analysis' | 'review'>('analysis');
  const [pendingNew, setPendingNew] = useState(false);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [theme, setTheme] = useState<'light' | 'dark'>('light');
  const [installEvent, setInstallEvent] = useState<InstallEvent | null>(null);

  // Theme: white by default. The saved choice is read once, then every change is saved.
  useEffect(() => {
    try {
      if (localStorage.getItem(THEME_KEY) === 'dark') setTheme('dark');
    } catch { /* storage can be blocked */ }
  }, []);
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', theme === 'dark' ? '#130c11' : '#ffffff');
    try { localStorage.setItem(THEME_KEY, theme); } catch { /* ignore */ }
  }, [theme]);

  // Offline support: register the service worker in the production build only.
  useEffect(() => {
    if (process.env.NODE_ENV === 'production' && 'serviceWorker' in navigator) {
      navigator.serviceWorker.register(`${BASE}/sw.js`, { scope: `${BASE}/` }).catch(() => { /* app still works online */ });
    }
  }, []);

  // Android Chrome offers installation through this event; keep it so we can show an Install button.
  useEffect(() => {
    const onPrompt = (e: Event) => { e.preventDefault(); setInstallEvent(e as InstallEvent); };
    const onInstalled = () => setInstallEvent(null);
    window.addEventListener('beforeinstallprompt', onPrompt);
    window.addEventListener('appinstalled', onInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', onPrompt);
      window.removeEventListener('appinstalled', onInstalled);
    };
  }, []);

  const selected = store.strategies.find((s) => s.id === store.selectedStrategyId);

  // When a strategy is selected (including when the app opens with one remembered),
  // put its checklist and rules at the end of the assistant chat.
  useEffect(() => {
    if (!store.ready || !selected) return;
    setMessages((m) => [...m, { role: 'assistant', text: `Strategy selected. Your checklist and rules:\n\n${strategyReminder(selected)}` }]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [store.ready, selected?.id]);

  const go = (t: Tab) => { setTab(t); setSub(null); window.scrollTo({ top: 0 }); };
  const startTrade = () => { setTab('trades'); setSub(null); setPendingNew(true); window.scrollTo({ top: 0 }); };

  if (store.error) {
    return (
      <main className="p-4 max-w-xl mx-auto">
        <div className="card" style={{ borderColor: 'var(--loss)' }}>
          <p className="display" style={{ fontSize: 20, fontWeight: 800, color: 'var(--loss)' }}>TP Edge could not open its storage.</p>
          <p className="text-sm mt-2">{store.error}</p>
          <p className="text-sm mt-2 text-muted">This can happen in private browsing mode or if the browser blocks site data. Open the app in a normal browser window and allow site data.</p>
        </div>
      </main>
    );
  }
  if (!store.ready) {
    return (
      <main style={{ minHeight: '100vh', display: 'grid', placeItems: 'center' }}>
        <div style={{ textAlign: 'center' }}><Lockup /><p className="text-muted text-sm" style={{ marginTop: 10 }}>Opening your journal...</p></div>
      </main>
    );
  }

  const days = daysSinceBackup(store.lastBackupAt);
  const backupDue = store.trades.length >= 3 && (days === null || days >= 7);

  return (
    <div>
      <header className="topbar">
        <div className="max-w-3xl mx-auto px-4 py-3 flex items-center gap-3">
          <div style={{ flex: 'none' }}><Lockup /></div>
          <div style={{ flex: 1, minWidth: 0 }} />
          {installEvent && (
            <button type="button" className="btn btn-primary" style={{ minHeight: 44 }} onClick={async () => { await installEvent.prompt(); setInstallEvent(null); }}>Install</button>
          )}
          <button type="button" className="btn icon-btn" aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'} onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}>
            <Icon name={theme === 'dark' ? 'sun' : 'moon'} size={20} />
          </button>
        </div>
        <div className="max-w-3xl mx-auto px-4 pb-3">
          <Dropdown
            ariaLabel="Current strategy" pill value={store.selectedStrategyId ?? ''} placeholder="No strategy selected"
            onChange={(v) => store.selectStrategy(v || null)}
            options={[{ value: '', label: 'No strategy selected' }, ...store.strategies.filter((s) => !s.archived).map((s) => ({ value: s.id, label: s.name, hint: `${s.checklist.length} checklist items · ${s.hardRules.length} rules` }))]}
          />
        </div>
      </header>

      <div className="max-w-3xl mx-auto px-4" style={{ paddingBottom: 150 }}>
        {backupDue && (
          <div className="card flex items-center justify-between gap-3" style={{ borderColor: 'var(--warn)', marginTop: 14 }}>
            <p className="text-sm" style={{ fontWeight: 600 }}>{days === null ? 'You have not backed up yet.' : `Last backup was ${days} days ago.`}</p>
            <button type="button" className="btn" style={{ minHeight: 40 }} onClick={() => { setTab('more'); setSub('data'); }}>Back up</button>
          </div>
        )}

        {/* Strategy reminder on every screen except Home (Home already shows the gate). */}
        {selected && tab !== 'home' && !(tab === 'trades') && (
          <details className="card" style={{ marginTop: 14 }}>
            <summary className="cursor-pointer" style={{ fontWeight: 700 }}>Reminder: {selected.name}</summary>
            <div className="mt-2"><Md text={strategyReminder(selected)} /></div>
          </details>
        )}

        <main style={{ marginTop: tab === 'home' ? 0 : 14 }}>
          {tab === 'home' && <HomeTab onNewTrade={startTrade} onOpenStrategies={() => { setTab('more'); setSub('strategies'); }} onOpenTrades={() => go('trades')} />}

          {tab === 'trades' && (
            <div className="screen">
              <TradesTab openNew={pendingNew} onOpened={() => setPendingNew(false)} />
            </div>
          )}

          {tab === 'insights' && (
            <div className="screen space-y-4">
              <ScreenTitle>Insights</ScreenTitle>
              <Seg ariaLabel="Insights view" value={insight} onChange={setInsight} options={[{ value: 'analysis', label: 'Analysis' }, { value: 'review', label: 'Review' }]} />
              {insight === 'analysis' ? <AnalysisTab /> : <ReviewTab />}
            </div>
          )}

          {tab === 'more' && sub === null && (
            <div className="screen space-y-3">
              <ScreenTitle>More</ScreenTitle>
              <MoreRow icon="book" title="Strategies" text="Checklists and hard rules for each strategy" onClick={() => setSub('strategies')} />
              <MoreRow icon="spark" title="Assistant" text="Ask about your own trades and rules" onClick={() => setSub('assistant')} />
              <MoreRow icon="download" title="Data" text="Backup, restore, CSV export and import" onClick={() => setSub('data')} />
              <p className="text-muted text-xs" style={{ textAlign: 'center', paddingTop: 12 }}>TP Edge keeps your journal on this device only.</p>
            </div>
          )}
          {tab === 'more' && sub === 'strategies' && <div className="screen"><ScreenTitle back={{ label: 'More', onClick: () => setSub(null) }}>Strategies</ScreenTitle><StrategiesTab /></div>}
          {tab === 'more' && sub === 'assistant' && <div className="screen"><ScreenTitle back={{ label: 'More', onClick: () => setSub(null) }}>Assistant</ScreenTitle><AssistantTab messages={messages} setMessages={setMessages} /></div>}
          {tab === 'more' && sub === 'data' && <div className="screen"><ScreenTitle back={{ label: 'More', onClick: () => setSub(null) }}>Data</ScreenTitle><DataTab /></div>}
        </main>
      </div>

      <nav className="nav" aria-label="Main">
        <NavButton item={NAV[0]} active={tab === 'home'} onClick={() => go('home')} />
        <NavButton item={NAV[1]} active={tab === 'trades'} onClick={() => go('trades')} />
        <button type="button" className="nav-fab" aria-label="New trade" onClick={startTrade}><Icon name="plus" size={30} strokeWidth={2.4} /></button>
        <NavButton item={NAV[2]} active={tab === 'insights'} onClick={() => go('insights')} />
        <NavButton item={NAV[3]} active={tab === 'more'} onClick={() => go('more')} />
      </nav>
    </div>
  );
}

export default function JournalApp() {
  return (
    <StoreProvider>
      <ToastProvider>
        <Shell />
      </ToastProvider>
    </StoreProvider>
  );
}
