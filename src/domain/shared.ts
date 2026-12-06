import type { SummaryRow } from './game.js';
import type { Lineup, Player, Settings } from './types.js';

/**
 * Team data shared between coaches' phones. Each piece carries its own last-changed time
 * so two phones that edited different things (or edited offline) merge cleanly:
 * newest change wins per player / per field, deletions win over older edits, and past games
 * are combined.
 */
export interface Stamped<T> {
  v: T;
  t: number;
}

export interface PastGame {
  id: string;
  date: number;
  opponent: string;
  rows: SummaryRow[];
  /** Tombstone: the game was deleted. Kept (without its rows) so other phones don't bring it back. */
  deleted?: boolean;
}

export interface SharedDoc {
  players: Record<string, Stamped<Player | null>>; // null = deleted
  opening: Stamped<Lineup | null>;
  closing: Stamped<Lineup | null>;
  settings: Stamped<Settings | null>;
  past: Record<string, PastGame>;
}

export function emptyDoc(): SharedDoc {
  return {
    players: {},
    opening: { v: null, t: 0 },
    closing: { v: null, t: 0 },
    settings: { v: null, t: 0 },
    past: {},
  };
}

const newer = <T,>(a: Stamped<T> | undefined, b: Stamped<T> | undefined): Stamped<T> | undefined => {
  if (!a) return b;
  if (!b) return a;
  if (b.t !== a.t) return b.t > a.t ? b : a;
  // Same timestamp: prefer a deletion, then a stable order so every device agrees.
  if ((a.v === null) !== (b.v === null)) return a.v === null ? a : b;
  return JSON.stringify(a.v) >= JSON.stringify(b.v) ? a : b;
};

export function mergeDocs(a: SharedDoc, b: SharedDoc): SharedDoc {
  const players: SharedDoc['players'] = {};
  for (const id of new Set([...Object.keys(a.players), ...Object.keys(b.players)])) {
    players[id] = newer(a.players[id], b.players[id])!;
  }
  return {
    players,
    opening: newer(a.opening, b.opening)!,
    closing: newer(a.closing, b.closing)!,
    settings: newer(a.settings, b.settings)!,
    past: mergePast(a.past, b.past),
  };
}

/** Union of past games, where a deletion on either side wins. */
function mergePast(a: SharedDoc['past'], b: SharedDoc['past']): SharedDoc['past'] {
  const out: SharedDoc['past'] = { ...a, ...b };
  for (const id of Object.keys(out)) {
    const da = a[id]?.deleted;
    const db = b[id]?.deleted;
    if (da || db) out[id] = da ? a[id] : b[id];
  }
  return out;
}

export function tombstone(g: PastGame): PastGame {
  return { id: g.id, date: g.date, opponent: '', rows: [], deleted: true };
}

export function livePast(doc: SharedDoc): PastGame[] {
  return Object.values(doc.past)
    .filter((g) => !g.deleted)
    .sort((a, b) => b.date - a.date);
}

/** Loose shape check for documents coming over the network. */
export function isSharedDoc(x: unknown): x is SharedDoc {
  const d = x as SharedDoc;
  const stamped = (s: unknown) => !!s && typeof (s as Stamped<unknown>).t === 'number' && 'v' in (s as object);
  return (
    !!d &&
    typeof d.players === 'object' &&
    d.players !== null &&
    Object.values(d.players).every(stamped) &&
    stamped(d.opening) &&
    stamped(d.closing) &&
    stamped(d.settings) &&
    typeof d.past === 'object' &&
    d.past !== null
  );
}

export function rosterOf(doc: SharedDoc): Player[] {
  return Object.values(doc.players)
    .map((s) => s.v)
    .filter((p): p is Player => !!p);
}

/**
 * Stamp whatever changed between two local versions of the team data.
 * `prev` is the doc as last stamped; returns a new doc only when something changed.
 */
export function stampChanges(
  prev: SharedDoc,
  next: { roster: Player[]; opening: Lineup | null; closing: Lineup | null; settings: Settings; past: PastGame[] },
  now: number,
): SharedDoc {
  let changed = false;
  const players = { ...prev.players };
  const seen = new Set<string>();
  for (const p of next.roster) {
    seen.add(p.id);
    if (!same(players[p.id]?.v, p)) {
      players[p.id] = { v: p, t: now };
      changed = true;
    }
  }
  for (const [id, s] of Object.entries(players)) {
    if (!seen.has(id) && s.v !== null) {
      players[id] = { v: null, t: now };
      changed = true;
    }
  }
  const field = <T,>(cur: Stamped<T>, v: T): Stamped<T> => {
    if (same(cur.v, v)) return cur;
    changed = true;
    return { v, t: now };
  };
  const opening = field(prev.opening, next.opening);
  const closing = field(prev.closing, next.closing);
  const settings = field(prev.settings, next.settings as Settings | null);
  let past = prev.past;
  const kept = new Set<string>();
  for (const g of next.past) {
    kept.add(g.id);
    if (!past[g.id]) {
      past = { ...past, [g.id]: g };
      changed = true;
    }
  }
  for (const [id, g] of Object.entries(past)) {
    if (!kept.has(id) && !g.deleted) {
      past = { ...past, [id]: tombstone(g) };
      changed = true;
    }
  }
  return changed ? { players, opening, closing, settings, past } : prev;
}

function same(a: unknown, b: unknown) {
  return JSON.stringify(a) === JSON.stringify(b);
}
