import type { SavedPlan } from './domain/savedPlans';
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import type { Game } from './domain/game';
import { emptyDoc, livePast, rosterOf, stampChanges, type PastGame, type SharedDoc } from './domain/shared';
import { DEFAULT_SETTINGS, type Lineup, type Player, type Settings } from './domain/types';

export type { PastGame } from './domain/shared';

export type Tab = 'team' | 'plan' | 'live' | 'summary';

export interface TeamSync {
  /** Team code shared between coaches' phones, or null when not sharing. */
  code: string | null;
  lastSync: number | null;
  error: string | null;
}

export interface AppState {
  version: 1;
  roster: Player[];
  /** The lineup to have on court at the end of games (spot -> player id). */
  closing: Lineup | null;
  /** The balanced starting five (spot -> player id). */
  opening: Lineup | null;
  settings: Settings;
  game: Game | null;
  undo: Game[];
  past: PastGame[];
  tab: Tab;
  /** Timestamped copy of the shared team data, used to merge with other phones. */
  shared: SharedDoc;
  team: TeamSync;
  /** Named plans made ahead of games (this phone only). */
  savedPlans?: SavedPlan[];
}

const KEY = 'bbcoach:v1';
const UNDO_LIMIT = 40;

function initial(): AppState {
  return {
    version: 1,
    roster: [],
    closing: null,
    opening: null,
    settings: DEFAULT_SETTINGS,
    game: null,
    undo: [],
    past: [],
    tab: 'team',
    shared: emptyDoc(),
    team: { code: null, lastSync: null, error: null },
  };
}

/** Record which shared fields changed so other phones can merge them. */
export function withStamps(s: AppState, now = Date.now()): AppState {
  const shared = stampChanges(s.shared, s, now);
  return shared === s.shared ? s : { ...s, shared };
}

/** Replace the local team data with a (merged) shared doc. */
export function applyShared(s: AppState, doc: SharedDoc): AppState {
  const incoming = rosterOf(doc);
  const byId = new Map(incoming.map((p) => [p.id, p]));
  const roster = [
    ...s.roster.filter((p) => byId.has(p.id)).map((p) => byId.get(p.id)!),
    ...incoming.filter((p) => !s.roster.some((x) => x.id === p.id)),
  ];
  const next: AppState = {
    ...s,
    roster,
    opening: doc.opening.v,
    closing: doc.closing.v,
    settings: doc.settings.v ? { ...DEFAULT_SETTINGS, ...doc.settings.v } : s.settings,
    past: livePast(doc),
    shared: doc,
  };
  // Anything the doc didn't cover (e.g. settings missing) gets stamped now.
  return withStamps(next);
}

export function load(): AppState {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return initial();
    const parsed = JSON.parse(raw) as AppState;
    if (parsed.version !== 1) return initial();
    return withStamps({ ...initial(), ...parsed, settings: { ...DEFAULT_SETTINGS, ...parsed.settings } });
  } catch {
    return initial();
  }
}

interface Ctx {
  state: AppState;
  set: (fn: (s: AppState) => AppState) => void;
  /** Change the game, pushing the previous version onto the undo stack. */
  act: (fn: (g: Game) => Game) => void;
  undo: () => void;
}

const StoreCtx = createContext<Ctx | null>(null);

export function StoreProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<AppState>(load);
  const first = useRef(true);

  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    try {
      localStorage.setItem(KEY, JSON.stringify(state));
    } catch {
      // Storage full or blocked: keep working in memory.
    }
  }, [state]);

  const set = useCallback((fn: (s: AppState) => AppState) => setState((s) => withStamps(fn(s))), []);
  const act = useCallback(
    (fn: (g: Game) => Game) =>
      setState((s) => {
        if (!s.game) return s;
        const next = fn(s.game);
        if (next === s.game) return s;
        return { ...s, game: next, undo: [...s.undo, s.game].slice(-UNDO_LIMIT) };
      }),
    [],
  );
  const undo = useCallback(
    () =>
      setState((s) => {
        if (!s.undo.length) return s;
        return { ...s, game: s.undo[s.undo.length - 1], undo: s.undo.slice(0, -1) };
      }),
    [],
  );

  return <StoreCtx.Provider value={{ state, set, act, undo }}>{children}</StoreCtx.Provider>;
}

export function useStore(): Ctx {
  const c = useContext(StoreCtx);
  if (!c) throw new Error('StoreProvider missing');
  return c;
}

/** Current time, ticking while `active`. */
export function useNow(active: boolean, ms = 500): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    setNow(Date.now());
    if (!active) return;
    const t = setInterval(() => setNow(Date.now()), ms);
    return () => clearInterval(t);
  }, [active, ms]);
  return now;
}

export function uid(): string {
  return Math.random().toString(36).slice(2, 10);
}
