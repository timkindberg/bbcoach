import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import type { Game, SummaryRow } from './domain/game';
import { DEFAULT_SETTINGS, type Lineup, type Player, type Settings } from './domain/types';

export type Tab = 'team' | 'plan' | 'live' | 'summary';

export interface PastGame {
  id: string;
  date: number;
  opponent: string;
  rows: SummaryRow[];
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
}

const KEY = 'bbcoach:v1';
const UNDO_LIMIT = 40;

function initial(): AppState {
  return { version: 1, roster: [], closing: null, opening: null, settings: DEFAULT_SETTINGS, game: null, undo: [], past: [], tab: 'team' };
}

export function load(): AppState {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return initial();
    const parsed = JSON.parse(raw) as AppState;
    if (parsed.version !== 1) return initial();
    return { ...initial(), ...parsed, settings: { ...DEFAULT_SETTINGS, ...parsed.settings } };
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

  const set = useCallback((fn: (s: AppState) => AppState) => setState(fn), []);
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
