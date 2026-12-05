import { useEffect, useState } from 'react';
import { decodeTeamLink } from './domain/teamFile';
import { StoreProvider, useStore, type Tab } from './store';
import { useTeamSync } from './sync';
import { Live } from './ui/Live';
import { PlanScreen } from './ui/PlanScreen';
import { Summary } from './ui/Summary';
import { Team } from './ui/Team';

const TABS: { id: Tab; label: string }[] = [
  { id: 'team', label: 'Team' },
  { id: 'plan', label: 'Plan' },
  { id: 'live', label: 'Live' },
  { id: 'summary', label: 'Summary' },
];

/** Read and clear a #import=… link so the team loads in one tap. */
function takeImportLink(): string | null {
  const m = location.hash.match(/^#import=([A-Za-z0-9_-]+)/);
  if (!m) return null;
  history.replaceState(null, '', location.pathname + location.search);
  try {
    return decodeTeamLink(m[1]);
  } catch {
    return null;
  }
}

function Shell() {
  const { state, set } = useStore();
  const syncNow = useTeamSync();
  const [pendingImport, setPendingImport] = useState<string | null>(takeImportLink);
  const tab = pendingImport ? 'team' : state.tab;
  useEffect(() => {
    const onHash = () => {
      const text = takeImportLink();
      if (text) setPendingImport(text);
    };
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);
  const running = state.game?.runningSince != null;
  return (
    <div className="app">
      <main className="main">
        {tab === 'team' && <Team syncNow={syncNow} pendingImport={pendingImport} clearPending={() => { setPendingImport(null); set((s) => ({ ...s, tab: 'team' })); }} />}
        {tab === 'plan' && <PlanScreen />}
        {tab === 'live' && <Live />}
        {tab === 'summary' && <Summary />}
      </main>
      <nav className="nav">
        {TABS.map((t) => (
          <button
            key={t.id}
            className={tab === t.id ? 'on' : ''}
            aria-current={tab === t.id ? 'page' : undefined}
            onClick={() => {
              setPendingImport(null);
              set((s) => ({ ...s, tab: t.id }));
            }}
          >
            {t.label}
            {t.id === 'live' && running && <span className="dot" aria-label="clock running" />}
          </button>
        ))}
      </nav>
    </div>
  );
}

export default function App() {
  return (
    <StoreProvider>
      <Shell />
    </StoreProvider>
  );
}
