import { pairsOf, partnerOf, sideOf } from './pairs.js';
import { ROLE_NAME, ROLE_SPOTS, ROLES, hasRole, playsSpot, roleOfSpot } from './roles.js';
import { SPOTS, type Lineup, type Plan, type PlanWarning, type Player, type Settings, type Shift, type Spot } from './types.js';

export interface ShiftSlot {
  half: number;
  startMin: number;
  durationMin: number;
  /** A lineup that must not be changed (already played, or the current shift during a re-plan). */
  locked?: Lineup;
}

export interface Availability {
  /** First shift index (inclusive) the player can play. */
  from?: number;
  /** Shift index (exclusive) from which the player can no longer play (fouled out, injured, left). */
  until?: number;
}

export interface PlanInput {
  /** Players who are (or will be) at the game. */
  players: Player[];
  settings: Settings;
  /** Defaults to makeShiftSlots(settings). */
  shifts?: ShiftSlot[];
  /** Minutes already played before the first shift in `shifts` (used for live re-plans). */
  baseMinutes?: Record<string, number>;
  /** Consecutive shifts already sat before the first shift in `shifts`. */
  initialSits?: Record<string, number>;
  availability?: Record<string, Availability>;
  /** Preferred lineup for the first shift in `shifts` (e.g. the coach's balanced starting five). */
  opening?: Lineup | null;
  /** Preferred lineup for the final shift (e.g. the team's best five to close games). */
  closing?: Lineup | null;
  seed?: number;
}

export interface PlanResult {
  plan: Plan;
  warnings: PlanWarning[];
  /** Projected total minutes per player (base + planned). */
  minutes: Record<string, number>;
}

// Weights, in the league's priority order. Each is large enough that a lower rule never
// outweighs a higher one in realistic rosters.
const W_MIN = 1_000_000; // per minute under the minimum
const W_SPOT1 = 100_000; // shift without a spot-1 player at spot 1
// Out of role (a screener at a cutter spot, say) outranks even minutes: kids practise one job in the set.
const W_ROLE = 3_000; // player at a spot outside their roles
const W_SECONDARY = 1; // prefer primary over secondary spots
const W_SAME_ROLE = 2; // the other spot of a role they play (2<->3, 4<->5): just as good in the set
const W_EVEN = 10; // per squared minute away from the mean
const W_TIER = 4; // per squared tier point away from the average shift
// Long bench stints: kids get bored and cold. Just under role so the set stays intact, well above even minutes.
const W_SIT = 2_500; // per shift beyond the consecutive-sit limit
const W_STINT = 20; // per shift beyond the consecutive-play limit
// Minute-based limits (the Plan screen's knobs): per minute past the limit. Tired 4th graders matter as much as
// bored ones, so both sit just under roles and well above even minutes.
const W_SIT_MIN = 500;
const W_STINT_MIN = 600;
const EPS = 1e-6;
// Opening/closing lineups sit just under the minimum-minutes and spot-1 rules, above spot fit and evenness.
// "Always at least N core kids on the floor" is the coach's rule: above the start/close fives and roles.
const W_CORE = 20_000; // per core player short in a shift
const W_CLOSE = 12_000; // per opening/closing-lineup player missing from that shift (beats a couple of long-sit penalties)
// Cutter + screener pairs practise together, so they go on and come off together: above roles and sit limits,
// below the minimum, spot 1, core kids and the coach's start/close fives.
const W_PAIR = 4_000; // per shift with one kid of a pair on court and the other on the bench
const W_PAIR_SIDE = 1; // a pair on court works the same side (2 + 4, or 3 + 5)
// Two "weaker" pairs (levels add up below the average pair) on court at once leaves the floor thin.
const W_WEAK_PAIRS = 1_500;

export function lists(player: Player, spot: Spot): boolean {
  return player.primarySpot === spot || player.secondarySpots.includes(spot);
}

/** Number of shifts in half `h` (per-half setting if present, else shiftsPerHalf). */
export function shiftsInHalf(settings: Settings, h: number): number {
  const n = settings.shiftsByHalf?.[h];
  return n && n > 0 ? n : settings.shiftsPerHalf;
}

/** Shift indexes the closing five should cover: those starting in the last `closingMinutes` of the final half, at least the last one. */
export function closingShifts(slots: Pick<ShiftSlot, 'half' | 'startMin'>[], settings: Settings): number[] {
  if (!slots.length) return [];
  const last = slots.length - 1;
  const mins = settings.closingMinutes ?? 0;
  const finalHalf = settings.halves - 1;
  const out = slots
    .map((_, i) => i)
    .filter((i) => mins > 0 && slots[i].half === finalHalf && slots[i].startMin >= settings.halfMinutes - mins - 1e-6);
  return out.includes(last) ? out : [...out, last];
}

export function makeShiftSlots(settings: Settings): ShiftSlot[] {
  const slots: ShiftSlot[] = [];
  for (let h = 0; h < settings.halves; h++) {
    const n = shiftsInHalf(settings, h);
    const dur = settings.halfMinutes / n;
    for (let i = 0; i < n; i++) {
      slots.push({ half: h, startMin: round3(i * dur), durationMin: round3(dur) });
    }
  }
  return slots;
}

function round3(n: number) {
  return Math.round(n * 1000) / 1000;
}

function isAvailable(input: PlanInput, id: string, shift: number): boolean {
  const a = input.availability?.[id];
  return (a?.from ?? 0) <= shift && shift < (a?.until ?? Infinity);
}

function spotCost(player: Player, spot: Spot): number {
  if (player.primarySpot === spot) return 0;
  if (player.secondarySpots.includes(spot)) return W_SECONDARY;
  if (playsSpot(player, spot)) return W_SAME_ROLE;
  if (spot === 1) return W_SPOT1;
  return W_ROLE;
}

// All 120 orderings of the five spots.
const PERMS: Spot[][] = (() => {
  const out: Spot[][] = [];
  const rec = (rest: Spot[], acc: Spot[]) => {
    if (!rest.length) out.push(acc);
    rest.forEach((s, i) => rec([...rest.slice(0, i), ...rest.slice(i + 1)], [...acc, s]));
  };
  rec(SPOTS, []);
  return out;
})();

/** Best spot for each player in a group of up to 5 (exhaustive). */
export function assignSpots(group: Player[]): { lineup: Lineup; cost: number } {
  let best: Spot[] = PERMS[0];
  let bestCost = Infinity;
  for (const perm of PERMS) {
    let c = 0;
    for (let j = 0; j < group.length; j++) {
      c += spotCost(group[j], perm[j]);
      // A cutter and screener pair on opposite sides of the set: nudge them to the same side.
      const k = group[j].partner ? group.findIndex((q) => q.id === group[j].partner) : -1;
      if (k > j && roleOfSpot(perm[j]) !== roleOfSpot(perm[k]) && sideOf(perm[j]) && sideOf(perm[k]) && sideOf(perm[j]) !== sideOf(perm[k])) {
        c += W_PAIR_SIDE;
      }
    }
    // An empty spot 1 (short-handed) is as bad as a non-guard there.
    if (group.length < 5 && !perm.slice(0, group.length).includes(1)) c += W_SPOT1;
    if (c < bestCost) {
      bestCost = c;
      best = perm;
    }
  }
  const lineup: Lineup = { 1: null, 2: null, 3: null, 4: null, 5: null };
  group.forEach((pl, j) => (lineup[best[j]] = pl.id));
  return { lineup, cost: bestCost };
}

function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function planGame(input: PlanInput): PlanResult {
  const { players, settings } = input;
  const slots = input.shifts ?? makeShiftSlots(settings);
  const n = players.length;
  const S = slots.length;
  const idx = new Map(players.map((p, i) => [p.id, i]));
  const base = players.map((p) => input.baseMinutes?.[p.id] ?? 0);
  const avail = slots.map((_, s) => players.map((p) => isAvailable(input, p.id, s)));
  const size = slots.map((_, s) => Math.min(settings.onCourt, avail[s].filter(Boolean).length));
  const lockedSets: (number[] | null)[] = slots.map((slot) =>
    slot.locked
      ? Object.values(slot.locked)
          .filter((id): id is string => !!id && idx.has(id))
          .map((id) => idx.get(id)!)
      : null,
  );
  const free = slots.map((_, s) => s).filter((s) => !lockedSets[s]);
  // Preferred lineups (opening / closing): shift index -> available player indices.
  const preferred = new Map<number, { lineup: Lineup; want: number[] }>();
  const prefer = (s: number, lineup?: Lineup | null) => {
    if (!lineup || s < 0 || s >= S || lockedSets[s]) return;
    const want = lineupIds(lineup).filter((id) => idx.has(id) && avail[s][idx.get(id)!]).map((id) => idx.get(id)!);
    if (want.length) preferred.set(s, { lineup, want });
  };
  prefer(0, input.opening);
  for (const s of closingShifts(slots, settings)) prefer(s, input.closing);
  // Core players: how many each free shift should have (never more than are available).
  const isCore = players.map((p) => !!p.core);
  const coreNeed = slots.map((_, s) =>
    lockedSets[s] ? 0 : Math.min(settings.minCore ?? 0, players.filter((_, p) => isCore[p] && avail[s][p]).length, size[s]),
  );

  const tierOf = players.map((p) => p.tier ?? 2);
  // Pairs: partner index per player (-1 = none), and the pairs whose average level is under the middle.
  const partner = players.map((p) => {
    const q = partnerOf(p, players);
    return q ? idx.get(q.id)! : -1;
  });
  const pairList = pairsOf(players).map(([a, b]) => [idx.get(a.id)!, idx.get(b.id)!] as const);
  // A pair is "weaker" when its two levels add up to less than the average pair's (no levels set = no weaker pairs).
  const pairLevel = pairList.map(([a, b]) => tierOf[a] + tierOf[b]);
  const avgPairLevel = pairLevel.reduce((x, y) => x + y, 0) / Math.max(1, pairLevel.length);
  const weakPairs = pairList.filter((_, i) => pairLevel[i] < avgPairLevel - EPS);

  // The most a player could possibly play, so we never chase an impossible minimum.
  const reachable = players.map((_, p) => {
    let m = base[p];
    slots.forEach((slot, s) => {
      if (lockedSets[s] ? lockedSets[s]!.includes(p) : avail[s][p]) m += slot.durationMin;
    });
    return m;
  });
  const target = reachable.map((r) => Math.min(settings.minMinutes, r));
  const active = players.map((_, p) => free.some((s) => avail[s][p]));
  const avgTier = tierOf.reduce((a, b) => a + b, 0) / Math.max(1, n);

  const assignCache = new Map<string, { lineup: Lineup; cost: number }>();
  const assign = (set: number[]) => {
    const key = [...set].sort((a, b) => a - b).join(',');
    let hit = assignCache.get(key);
    if (!hit) {
      hit = assignSpots(set.map((i) => players[i]));
      assignCache.set(key, hit);
    }
    return hit;
  };

  const minuteLimits = settings.maxSitMinutes !== undefined || settings.maxPlayMinutes !== undefined;
  const sitCap = settings.maxSitMinutes ?? Infinity;
  const playCap = settings.maxPlayMinutes ?? 0;

  const cost = (sets: number[][]): number => {
    let c = 0;
    const mins = base.slice();
    for (let s = 0; s < S; s++) {
      for (const p of sets[s]) mins[p] += slots[s].durationMin;
      if (!lockedSets[s]) {
        c += assign(sets[s]).cost;
        if (sets[s].length === settings.onCourt) {
          let t = 0;
          for (const p of sets[s]) t += tierOf[p];
          const d = t - avgTier * settings.onCourt;
          c += W_TIER * d * d;
        }
      }
    }
    for (const [s, pref] of preferred) for (const p of pref.want) if (!sets[s].includes(p)) c += W_CLOSE;
    for (let s = 0; s < S; s++) {
      if (!coreNeed[s]) continue;
      let k = 0;
      for (const p of sets[s]) if (isCore[p]) k++;
      if (k < coreNeed[s]) c += W_CORE * (coreNeed[s] - k);
    }
    for (let s = 0; s < S; s++) {
      if (lockedSets[s]) continue;
      for (const [a, b] of pairList) {
        if (avail[s][a] && avail[s][b] && sets[s].includes(a) !== sets[s].includes(b)) c += W_PAIR;
      }
      if (weakPairs.length > 1) {
        let k = 0;
        for (const [a, b] of weakPairs) if (sets[s].includes(a) && sets[s].includes(b)) k++;
        if (k > 1) c += W_WEAK_PAIRS * (k - 1);
      }
    }
    let sum = 0;
    let cnt = 0;
    for (let p = 0; p < n; p++) {
      if (mins[p] < target[p]) c += W_MIN * (target[p] - mins[p]);
      if (active[p]) {
        sum += mins[p];
        cnt++;
      }
    }
    const mean = cnt ? sum / cnt : 0;
    for (let p = 0; p < n; p++) if (active[p]) c += W_EVEN * (mins[p] - mean) ** 2;
    // Consecutive sits within each player's availability window.
    for (let p = 0; p < n; p++) {
      if (minuteLimits) {
        let sat = (input.initialSits?.[players[p].id] ?? 0) * (slots[0]?.durationMin ?? 0);
        let on = 0;
        for (let s = 0; s < S; s++) {
          const d = slots[s].durationMin;
          if (sets[s].includes(p)) {
            sat = 0;
            on += d;
            if (playCap > 0 && on > playCap + EPS) c += W_STINT_MIN * Math.min(d, on - playCap);
          } else {
            on = 0;
            if (!avail[s][p]) {
              sat = 0;
              continue;
            }
            sat += d;
            if (sat > sitCap + EPS) c += W_SIT_MIN * Math.min(d, sat - sitCap);
          }
        }
        continue;
      }
      let run = input.initialSits?.[players[p].id] ?? 0;
      for (let s = 0; s < S; s++) {
        if (!avail[s][p]) {
          run = 0;
          continue;
        }
        if (sets[s].includes(p)) run = 0;
        else if (++run > settings.maxConsecutiveSits) c += W_SIT;
      }
      // Consecutive shifts on court (halftime doesn't count as rest).
      const cap = settings.maxConsecutivePlays ?? 0;
      if (cap > 0) {
        let on = 0;
        for (let s = 0; s < S; s++) {
          if (sets[s].includes(p)) {
            if (++on > cap) c += W_STINT;
          } else on = 0;
        }
      }
    }
    return c;
  };

  // Greedy start: fill each shift with whoever has played least, preferring long sitters and spot-1 coverage.
  const greedy = (): number[][] => {
    const mins = base.slice();
    const sits = players.map((p) => input.initialSits?.[p.id] ?? 0);
    const sets: number[][] = [];
    for (let s = 0; s < S; s++) {
      let set: number[];
      if (lockedSets[s]) set = lockedSets[s]!;
      else {
        const cands = players.map((_, p) => p).filter((p) => avail[s][p]);
        cands.sort((a, b) => mins[a] - mins[b] || sits[b] - sits[a] || a - b);
        // Pairs go on together: take a kid's available partner with them when there's room for both.
        set = [];
        for (const p of cands) {
          if (set.length >= size[s] || set.includes(p)) continue;
          const q = partner[p];
          if (q >= 0 && avail[s][q]) {
            if (set.length + 2 <= size[s]) set.push(p, q);
          } else set.push(p);
        }
        for (const p of cands) if (set.length < size[s] && !set.includes(p)) set.push(p);
        if (!set.some((p) => lists(players[p], 1))) {
          const pg = cands.find((p) => lists(players[p], 1) && !set.includes(p));
          if (pg !== undefined && set.length) set[set.length - 1] = pg;
        }
      }
      for (let p = 0; p < n; p++) {
        if (set.includes(p)) {
          mins[p] += slots[s].durationMin;
          sits[p] = 0;
        } else sits[p]++;
      }
      sets.push(set);
    }
    return sets;
  };

  const rand = mulberry32(input.seed ?? 12345);
  const pick = <T,>(arr: T[]) => arr[Math.floor(rand() * arr.length)];

  const localSearch = (start: number[][], iters: number): { sets: number[][]; c: number } => {
    const sets = start.map((x) => x.slice());
    let c = cost(sets);
    for (let it = 0; it < iters && free.length; it++) {
      const s = pick(free);
      if (rand() < 0.6) {
        // Swap a court player with an available bench player in one shift.
        const bench = players.map((_, p) => p).filter((p) => avail[s][p] && !sets[s].includes(p));
        if (!bench.length || !sets[s].length) continue;
        const i = Math.floor(rand() * sets[s].length);
        const old = sets[s][i];
        const nw = pick(bench);
        sets[s][i] = nw;
        // Swap a whole pair for a whole pair (or a partner along with the kid) half the time.
        const po = partner[old];
        const pn = partner[nw];
        const j = po >= 0 ? sets[s].indexOf(po) : -1;
        const pair = j >= 0 && pn >= 0 && avail[s][pn] && !sets[s].includes(pn) && rand() < 0.5;
        if (pair) sets[s][j] = pn;
        const nc = cost(sets);
        if (nc <= c) c = nc;
        else {
          sets[s][i] = old;
          if (pair) sets[s][j] = po;
        }
      } else {
        // Trade shifts between two players (keeps their minutes unchanged).
        const t = pick(free);
        if (t === s) continue;
        const aOpts = sets[s].filter((p) => !sets[t].includes(p) && avail[t][p]);
        const bOpts = sets[t].filter((p) => !sets[s].includes(p) && avail[s][p]);
        if (!aOpts.length || !bOpts.length) continue;
        const a = pick(aOpts);
        const b = pick(bOpts);
        const ia = sets[s].indexOf(a);
        const ib = sets[t].indexOf(b);
        sets[s][ia] = b;
        sets[t][ib] = a;
        // Trade partners too, so a pair moves between shifts as a unit.
        const pa = partner[a];
        const pb = partner[b];
        const ja = pa >= 0 ? sets[s].indexOf(pa) : -1;
        const jb = pb >= 0 ? sets[t].indexOf(pb) : -1;
        const both =
          ja >= 0 && jb >= 0 && pa !== b && pb !== a && !sets[t].includes(pa) && !sets[s].includes(pb) && avail[t][pa] && avail[s][pb] && rand() < 0.5;
        if (both) {
          sets[s][ja] = pb;
          sets[t][jb] = pa;
        }
        const nc = cost(sets);
        if (nc <= c) c = nc;
        else {
          sets[s][ia] = a;
          sets[t][ib] = b;
          if (both) {
            sets[s][ja] = pa;
            sets[t][jb] = pb;
          }
        }
      }
    }
    return { sets, c };
  };

  const start = greedy();
  let best = localSearch(start, 12000);
  for (let r = 0; r < 12; r++) {
    // Restart from a perturbed copy of the best so far.
    const perturbed = best.sets.map((set, s) => {
      if (lockedSets[s]) return set;
      const cands = players.map((_, p) => p).filter((p) => avail[s][p]);
      const copy = set.slice();
      for (let k = 0; k < 2; k++) {
        const bench = cands.filter((p) => !copy.includes(p));
        if (bench.length && copy.length) copy[Math.floor(rand() * copy.length)] = pick(bench);
      }
      return copy;
    });
    const cand = localSearch(perturbed, 4000);
    if (cand.c < best.c) best = cand;
  }

  // If a preferred five made their shift intact, use the coach's spots for them.
  const finalLineup = (s: number): Lineup => {
    const set = best.sets[s];
    const pref = preferred.get(s);
    if (pref && pref.want.length === set.length && set.every((p) => pref.want.includes(p))) {
      const lu: Lineup = {};
      for (const spot of SPOTS) {
        const id = pref.lineup[spot];
        lu[spot] = id && idx.has(id) && pref.want.includes(idx.get(id)!) ? id : null;
      }
      return lu;
    }
    return assign(set).lineup;
  };

  const shifts: Shift[] = slots.map((slot, s) => ({
    half: slot.half,
    startMin: slot.startMin,
    durationMin: slot.durationMin,
    lineup: slot.locked ? { ...slot.locked } : finalLineup(s),
  }));
  const plan: Plan = { shifts };
  return { plan, ...validatePlan(input, plan) };
}

export function shiftLabel(shift: Pick<Shift, 'half' | 'startMin'>): string {
  const m = Math.floor(shift.startMin);
  const sec = Math.round((shift.startMin - m) * 60);
  return `H${shift.half + 1} ${m}:${String(sec).padStart(2, '0')}`;
}

export function lineupIds(lineup: Lineup): string[] {
  return SPOTS.map((s) => lineup[s]).filter((x): x is string => !!x);
}

/** Check a plan (generated or hand-edited) against the rules. Never throws or blocks. */
export function validatePlan(input: PlanInput, plan: Plan): { warnings: PlanWarning[]; minutes: Record<string, number> } {
  const { players, settings } = input;
  const byId = new Map(players.map((p) => [p.id, p]));
  const name = (id: string) => byId.get(id)?.name ?? 'Unknown player';
  const warnings: PlanWarning[] = [];
  const minutes: Record<string, number> = {};
  const reachable: Record<string, number> = {};
  for (const p of players) {
    minutes[p.id] = input.baseMinutes?.[p.id] ?? 0;
    reachable[p.id] = minutes[p.id];
  }

  // Roles nobody present plays (spot 1 has its own warnings below).
  for (const role of ROLES) {
    if (role !== 'point' && players.length && !players.some((p) => hasRole(p, role))) {
      warnings.push({
        code: 'nobody-lists-spot',
        level: 'low',
        message: `Nobody here is a ${ROLE_NAME[role]} (spots ${ROLE_SPOTS[role].join('/')}). Someone will have to fill in there.`,
      });
    }
  }
  const pgs = players.filter((p) => lists(p, 1));
  if (pgs.length === 1) {
    warnings.push({
      code: 'spot1-overload',
      level: 'low',
      playerId: pgs[0].id,
      message: `Only ${pgs[0].name} can play the 1, so ${pgs[0].name} is planned for every shift. Give someone else the 1 role too to give ${pgs[0].name} a rest.`,
    });
  }

  plan.shifts.forEach((shift, s) => {
    const label = shiftLabel(shift);
    const ids = lineupIds(shift.lineup);
    const seen = new Set<string>();
    for (const id of ids) {
      if (seen.has(id)) {
        warnings.push({ code: 'duplicate', level: 'high', shift: s, playerId: id, message: `${label}: ${name(id)} is listed twice.` });
      }
      seen.add(id);
    }
    for (const id of seen) {
      if (!byId.has(id) || !isAvailable(input, id, s)) {
        warnings.push({ code: 'unavailable', level: 'high', shift: s, playerId: id, message: `${label}: ${name(id)} isn't available.` });
      }
      if (id in minutes) minutes[id] += shift.durationMin;
    }
    const isLocked = input.shifts?.[s]?.locked;
    for (const p of players) {
      if (isLocked ? seen.has(p.id) : isAvailable(input, p.id, s)) reachable[p.id] += shift.durationMin;
    }
    const availableCount = players.filter((p) => isAvailable(input, p.id, s)).length;
    if (seen.size < Math.min(settings.onCourt, availableCount)) {
      warnings.push({ code: 'short-handed', level: 'high', shift: s, message: `${label}: only ${seen.size} on court.` });
    } else if (availableCount < settings.onCourt) {
      warnings.push({ code: 'short-handed', level: 'high', shift: s, message: `${label}: only ${availableCount} players available.` });
    }

    const pg = shift.lineup[1] ? byId.get(shift.lineup[1]) : undefined;
    if (!pg || !lists(pg, 1)) {
      warnings.push({ code: 'no-spot1', level: 'high', shift: s, message: `${label}: nobody who plays spot 1 is at the top.` });
    }
    for (const spot of SPOTS) {
      const id = shift.lineup[spot];
      const p = id ? byId.get(id) : undefined;
      if (p && !playsSpot(p, spot)) {
        warnings.push({
          code: 'unlisted-spot',
          level: 'low',
          shift: s,
          playerId: p.id,
          message: `${label}: ${p.name} is at spot ${spot} (${ROLE_NAME[roleOfSpot(spot)]}), which isn't one of their roles.`,
        });
      }
    }
  });

  const checkPreferred = (i: number, lineup: Lineup | null | undefined, what: string) => {
    const shift = plan.shifts[i];
    if (!lineup || !shift || input.shifts?.[i]?.locked) return;
    const missing = lineupIds(lineup).filter(
      (id) => byId.has(id) && isAvailable(input, id, i) && !lineupIds(shift.lineup).includes(id),
    );
    if (missing.length) {
      warnings.push({
        code: 'closing',
        level: 'low',
        shift: i,
        message: `${shiftLabel(shift)}: ${what} is missing ${missing.map(name).join(', ')}.`,
      });
    }
  };
  checkPreferred(0, input.opening, 'starting lineup');
  for (const i of closingShifts(plan.shifts, settings)) checkPreferred(i, input.closing, 'closing lineup');

  const minCore = settings.minCore ?? 0;
  if (minCore > 0) {
    plan.shifts.forEach((shift, s) => {
      if (input.shifts?.[s]?.locked) return;
      const ids = lineupIds(shift.lineup);
      const have = ids.filter((id) => byId.get(id)?.core).length;
      const could = Math.min(minCore, players.filter((p) => p.core && isAvailable(input, p.id, s)).length, ids.length);
      if (have < could) {
        warnings.push({
          code: 'few-core',
          level: 'high',
          shift: s,
          message: `${shiftLabel(shift)}: only ${have} core player${have === 1 ? '' : 's'} on court (want ${minCore}).`,
        });
      }
    });
  }

  // Pairs split up (one on, one off), once per pair.
  for (const [a, b] of pairsOf(players)) {
    const s = plan.shifts.findIndex((shift, i) => {
      if (input.shifts?.[i]?.locked || !isAvailable(input, a.id, i) || !isAvailable(input, b.id, i)) return false;
      const ids = lineupIds(shift.lineup);
      return ids.includes(a.id) !== ids.includes(b.id);
    });
    if (s >= 0) {
      const ids = lineupIds(plan.shifts[s].lineup);
      const [on, off] = ids.includes(a.id) ? [a, b] : [b, a];
      warnings.push({
        code: 'pair-split',
        level: 'low',
        shift: s,
        message: `${shiftLabel(plan.shifts[s])}: ${on.name} plays without partner ${off.name}.`,
      });
    }
  }

  for (const p of players) {
    if (reachable[p.id] < settings.minMinutes) {
      warnings.push({
        code: 'min-unreachable',
        level: 'high',
        playerId: p.id,
        message: `${p.name} can reach at most ${fmtMin(reachable[p.id])} min, under the ${settings.minMinutes}-minute minimum.`,
      });
    } else if (minutes[p.id] < settings.minMinutes) {
      warnings.push({
        code: 'min-minutes',
        level: 'high',
        playerId: p.id,
        message: `${p.name} is planned for ${fmtMin(minutes[p.id])} min, under the ${settings.minMinutes}-minute minimum.`,
      });
    }

    if (settings.maxSitMinutes !== undefined || settings.maxPlayMinutes !== undefined) {
      const sitCap = settings.maxSitMinutes ?? Infinity;
      const playCap = settings.maxPlayMinutes ?? 0;
      let sat = 0;
      let on = 0;
      let sitFlag = false;
      let playFlag = false;
      plan.shifts.forEach((shift, s) => {
        if (lineupIds(shift.lineup).includes(p.id)) {
          sat = 0;
          on += shift.durationMin;
          if (playCap > 0 && on > playCap + EPS && !playFlag) {
            playFlag = true;
            warnings.push({
              code: 'long-stint',
              level: 'low',
              playerId: p.id,
              shift: s,
              message: `${p.name} plays ${fmtMin(on)} min in a row (through ${shiftLabel(shift)}).`,
            });
          }
        } else {
          on = 0;
          if (!isAvailable(input, p.id, s)) {
            sat = 0;
            return;
          }
          sat += shift.durationMin;
          if (sat > sitCap + EPS && !sitFlag) {
            sitFlag = true;
            warnings.push({
              code: 'long-sit',
              level: 'low',
              playerId: p.id,
              shift: s,
              message: `${p.name} sits ${fmtMin(sat)} min in a row (through ${shiftLabel(shift)}).`,
            });
          }
        }
      });
      continue;
    }

    let run = input.initialSits?.[p.id] ?? 0;
    let flagged = false;
    plan.shifts.forEach((shift, s) => {
      if (!isAvailable(input, p.id, s)) {
        run = 0;
        return;
      }
      if (lineupIds(shift.lineup).includes(p.id)) run = 0;
      else if (++run > settings.maxConsecutiveSits && !flagged) {
        flagged = true;
        warnings.push({
          code: 'long-sit',
          level: 'low',
          playerId: p.id,
          shift: s,
          message: `${p.name} sits ${run} shifts in a row (through ${shiftLabel(shift)}).`,
        });
      }
    });

    const cap = settings.maxConsecutivePlays ?? 0;
    if (cap > 0) {
      let on = 0;
      let stintFlagged = false;
      plan.shifts.forEach((shift, s) => {
        if (lineupIds(shift.lineup).includes(p.id)) {
          if (++on > cap && !stintFlagged) {
            stintFlagged = true;
            warnings.push({
              code: 'long-stint',
              level: 'low',
              playerId: p.id,
              shift: s,
              message: `${p.name} plays ${on} shifts in a row (through ${shiftLabel(shift)}).`,
            });
          }
        } else on = 0;
      });
    }
  }

  return { warnings, minutes };
}

export function fmtMin(m: number): string {
  const r = Math.round(m * 2) / 2;
  return Number.isInteger(r) ? String(r) : r.toFixed(1);
}
