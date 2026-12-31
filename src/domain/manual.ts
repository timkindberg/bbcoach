import { canPlay, emptyLineup, playedMs, spotOf, streakMs, type BenchSub, type Game, type SpotMove } from './game.js';
import { lineupIds } from './planner.js';
import { playsSpot, roleOfSpot } from './roles.js';
import { SPOTS, type Lineup, type Player, type Spot } from './types.js';

/**
 * Manual mode: the coach taps the kids who look tired (and, if they want, a kid they want in),
 * and the app works out the rest: who comes in, and who slides to a new spot, keeping a 1 on court.
 */
export interface ManualPick {
  /** Court kids the coach wants off. */
  outs: string[];
  /** Bench kids the coach wants on. */
  ins: string[];
}

export interface SubSuggestion {
  court: Lineup;
  subs: BenchSub[];
  moves: SpotMove[];
  /** Nobody on the new court plays the 1. */
  noPoint: boolean;
  /** Kids standing at a spot outside their role. */
  offRole: string[];
  cost: number;
}

// Weights: a 1 on court beats everything; then kids in their own role; then fewest spot switches;
// then fairness (fewest minutes in, longest rest in; most minutes and longest stretch out).
const W_NO_POINT = 100000;
const W_OFF_ROLE = 250;
const W_MOVE_SAME_ROLE = 40;
const W_MOVE_ROLE = 120;
const W_PLAYED = 10; // per minute played (coming in) / minus per minute (coming off)
const W_STREAK = 6; // per minute sat (coming in) / on (coming off)

/** Kids who can come on now: here, not out, and (in the 1st half) not marked as arriving at halftime. */
export function availableBench(g: Game, roster: Player[]): Player[] {
  const on = new Set(lineupIds(g.court));
  return roster.filter((p) => !on.has(p.id) && canPlay(g, p.id) && !(g.attendance[p.id] === 'late' && g.half === 0));
}

function combos<T>(items: T[], k: number): T[][] {
  if (k === 0) return [[]];
  if (k > items.length) return [];
  const out: T[][] = [];
  const rec = (start: number, acc: T[]) => {
    if (acc.length === k) return void out.push(acc.slice());
    for (let i = start; i <= items.length - (k - acc.length); i++) {
      acc.push(items[i]);
      rec(i + 1, acc);
      acc.pop();
    }
  };
  rec(0, []);
  return out;
}

function permutations<T>(items: T[]): T[][] {
  if (items.length <= 1) return [items.slice()];
  const out: T[][] = [];
  items.forEach((x, i) => {
    for (const rest of permutations([...items.slice(0, i), ...items.slice(i + 1)])) out.push([x, ...rest]);
  });
  return out;
}

/** Who stands where, given the five who'll be on: best role fit, fewest switches. */
function bestPlacement(g: Game, five: Player[], spots: Spot[]): { court: Lineup; cost: number; noPoint: boolean; offRole: string[] } {
  let best: { court: Lineup; cost: number; noPoint: boolean; offRole: string[] } | null = null;
  for (const order of permutations(five)) {
    let cost = 0;
    const court = emptyLineup();
    const offRole: string[] = [];
    let noPoint = true;
    order.forEach((p, i) => {
      const s = spots[i];
      court[s] = p.id;
      if (playsSpot(p, s)) {
        if (s === 1) noPoint = false;
      } else {
        offRole.push(p.id);
        cost += W_OFF_ROLE;
      }
      const was = spotOf(g.court, p.id);
      if (was && was !== s) cost += roleOfSpot(was) === roleOfSpot(s) ? W_MOVE_SAME_ROLE : W_MOVE_ROLE;
    });
    if (noPoint && spots.includes(1)) cost += W_NO_POINT;
    if (!best || cost < best.cost) best = { court, cost, noPoint: noPoint && spots.includes(1), offRole };
  }
  return best!;
}

/** How the court changes: bench kids in (paired with who they replace), and kids who switch spots. */
export function describeChange(from: Lineup, to: Lineup): { subs: BenchSub[]; moves: SpotMove[] } {
  const onCourt = new Set(lineupIds(from));
  const staying = new Set(lineupIds(to));
  const outs = SPOTS.filter((s) => from[s] && !staying.has(from[s]!)).map((s) => ({ id: from[s]!, spot: s }));
  const ins = SPOTS.filter((s) => to[s] && !onCourt.has(to[s]!)).map((s) => ({ id: to[s]!, spot: s }));
  const moves: SpotMove[] = [];
  for (const s of SPOTS) {
    const id = to[s];
    const was = id ? spotOf(from, id) : undefined;
    if (id && was && was !== s) moves.push({ id, from: was, to: s });
  }
  const left = outs.slice();
  const subs: BenchSub[] = ins.map((i) => {
    const k = left.findIndex((o) => o.spot === i.spot);
    const o = k >= 0 ? left.splice(k, 1)[0] : left.shift();
    return { in: i.id, out: o?.id ?? null, spot: i.spot };
  });
  for (const o of left) subs.push({ in: null, out: o.id, spot: null });
  return { subs, moves };
}

/**
 * Best few ways to make the sub the coach started: the kids they tapped off come off, the kids
 * they tapped on go on, and the app fills in the rest so the court has five (if there are enough kids).
 */
export function suggestSubs(g: Game, roster: Player[], pick: ManualPick, now: number, limit = 3): SubSuggestion[] {
  const byId = new Map(roster.map((p) => [p.id, p]));
  const courtIds = lineupIds(g.court).filter((id) => byId.has(id));
  const bench = availableBench(g, roster);
  const outs = pick.outs.filter((id) => courtIds.includes(id));
  const ins = pick.ins.filter((id) => bench.some((p) => p.id === id));
  const empties = 5 - courtIds.length;
  // Each kid in needs a kid off, unless there's an empty spot to fill.
  const nIn = Math.min(bench.length, Math.max(ins.length, outs.length + empties));
  const nOut = Math.max(outs.length, Math.min(courtIds.length, nIn - empties));
  const extraOutPool = courtIds.filter((id) => !outs.includes(id));
  const extraInPool = bench.filter((p) => !ins.includes(p.id)).map((p) => p.id);
  const mins = (ms: number) => ms / 60000;

  const outCost = (id: string) => -(W_PLAYED * mins(playedMs(g, id, now)) + W_STREAK * mins(streakMs(g, id, now)));
  const inCost = (id: string) => W_PLAYED * mins(playedMs(g, id, now)) - W_STREAK * mins(streakMs(g, id, now));

  const results: SubSuggestion[] = [];
  for (const extraOut of combos(extraOutPool, Math.max(0, nOut - outs.length))) {
    const off = new Set([...outs, ...extraOut]);
    const staying = courtIds.filter((id) => !off.has(id));
    const room = 5 - staying.length;
    const needIn = Math.min(room, ins.length + extraInPool.length);
    for (const extraIn of combos(extraInPool, Math.max(0, needIn - ins.length))) {
      const onIds = [...staying, ...ins, ...extraIn];
      if (onIds.length > 5) continue;
      const five = onIds.map((id) => byId.get(id)!);
      const spots = SPOTS.slice(0, five.length);
      // With fewer than five, keep kids' current spots free to choose from; prefer the 1 being filled.
      const placement = bestPlacement(g, five, five.length === 5 ? spots : pickSpots(g, five.length));
      const fair = extraOut.reduce((a, id) => a + outCost(id), 0) + extraIn.reduce((a, id) => a + inCost(id), 0);
      const cost = placement.cost + fair;
      const { subs, moves } = describeChange(g.court, placement.court);
      results.push({ court: placement.court, subs, moves, noPoint: placement.noPoint, offRole: placement.offRole, cost });
    }
  }
  results.sort((a, b) => a.cost - b.cost);
  // Drop suggestions that put the same five on (only placement differs): the cheapest placement already won.
  const seen = new Set<string>();
  const out: SubSuggestion[] = [];
  for (const r of results) {
    const key = lineupIds(r.court).sort().join(',');
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(r);
    if (out.length >= limit) break;
  }
  return out;
}

function pickSpots(_g: Game, n: number): Spot[] {
  // Short-handed: fill the 1 first, then one of each role, then the rest.
  return ([1, 2, 4, 3, 5] as Spot[]).slice(0, n);
}

/** Starting five for a manual game: the coach's starting five if set (and here), the rest filled fairly by role. */
export function manualStartingFive(g: Game, roster: Player[], opening: Lineup | null | undefined): Lineup {
  const court = emptyLineup();
  for (const s of SPOTS) {
    const id = opening?.[s];
    if (id && canPlay(g, id) && !(g.attendance[id] === 'late' && g.half === 0)) court[s] = id;
  }
  const base: Game = { ...g, court };
  const [best] = suggestSubs(base, roster, { outs: [], ins: [] }, 0, 1);
  return best?.court ?? court;
}

/** Each kid's minutes compared to an even share of the court time so far (positive = ahead). */
export function fairness(g: Game, roster: Player[], now: number): { id: string; diffMs: number }[] {
  const ids = roster.filter((p) => canPlay(g, p.id) && !(g.attendance[p.id] === 'late' && g.half === 0)).map((p) => p.id);
  if (!ids.length) return [];
  const total = Object.keys(g.players).reduce((a, id) => a + playedMs(g, id, now), 0);
  const even = total / ids.length;
  return ids.map((id) => ({ id, diffMs: playedMs(g, id, now) - even })).sort((a, b) => a.diffMs - b.diffMs);
}
