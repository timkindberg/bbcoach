import { StoreProvider, useStore, type Tab } from './store';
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

function Shell() {
  const { state, set } = useStore();
  const running = state.game?.runningSince != null;
  return (
    <div className="app">
      <main className="main">
        {state.tab === 'team' && <Team />}
        {state.tab === 'plan' && <PlanScreen />}
        {state.tab === 'live' && <Live />}
        {state.tab === 'summary' && <Summary />}
      </main>
      <nav className="nav">
        {TABS.map((t) => (
          <button
            key={t.id}
            className={state.tab === t.id ? 'on' : ''}
            aria-current={state.tab === t.id ? 'page' : undefined}
            onClick={() => set((s) => ({ ...s, tab: t.id }))}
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
