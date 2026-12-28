import { lineupIds, makeShiftSlots, planGame, shiftsInHalf, type ShiftSlot } from './planner.js';
import { SPOTS, type Lineup, type Plan, type Player, type Settings, type Spot } from './types.js';

export type Attendance = 'present' | 'late' | 'absent';
export type StatKey = 'defl' | 'reb' | 'ast';
export const STAT_LABELS: Record<StatKey, string> = { defl: 'Deflections', reb: 'Rebounds', ast: 'Assists' };

export interface PlayerGameState {
  ms: number;
  fouls: number;
  out?: 'fouled' | 'injured';
  stats: Record<StatKey, number>;
  /** Game time in the current stretch on court (or on the bench). Halftime doesn't reset it. */
  streakMs?: number;
}

export interface Game {
  id: string;
  createdAt: number;
  opponent: string;
  attendance: Record<string, Attendance>;
  plan: Plan | null;
  phase: 'pregame' | 'live' | 'final';
  half: number;
  /** Committed elapsed time in the current half. */
  halfElapsedMs: number;
  /** Epoch ms when the clock was last started, or null when paused. */
  runningSince: number | null;
  court: Lineup;
  /** Index of the plan shift most recently put on court. */
  appliedShift: number;
  players: Record<string, PlayerGameState>;
  teamFouls: number[];
  timeoutsUsed: number[];
  /** Set when reality drifted from the plan (foul-out, injury, arrival) and a re-plan would help. */
  needsReplan?: string;
  /** Free subs: the coach subs by hand and the plan stops prompting (offered once every kid has the minimum). */
  manual?: boolean;
}

export function newGame(roster: Player[], settings: Settings, now = Date.now()): Game {
  return {
    id: `g${now.toString(36)}`,
    createdAt: now,
    opponent: '',
    attendance: Object.fromEntries(roster.map((p) => [p.id, 'present' as Attendance])),
    plan: null,
    phase: 'pregame',
    half: 0,
    halfElapsedMs: 0,
    runningSince: null,
    court: emptyLineup(),
    appliedShift: -1,
    players: Object.fromEntries(roster.map((p) => [p.id, blankPlayer()])),
    teamFouls: Array(settings.halves).fill(0),
    timeoutsUsed: Array(settings.halves).fill(0),
  };
}

export function blankPlayer(): PlayerGameState {
  return { ms: 0, fouls: 0, stats: { defl: 0, reb: 0, ast: 0 } };
}

export function emptyLineup(): Lineup {
  return { 1: null, 2: null, 3: null, 4: null, 5: null };
}

export function ensurePlayer(g: Game, id: string): PlayerGameState {
  return g.players[id] ?? blankPlayer();
}

// ---------- clock ----------

export function halfElapsed(g: Game, now: number): number {
  return g.halfElapsedMs + (g.runningSince !== null ? Math.max(0, now - g.runningSince) : 0);
}

/** How long a player has been on court (if on court) or on the bench (if not) without a change. */
export function streakMs(g: Game, id: string, now: number): number {
  const base = g.players[id]?.streakMs ?? 0;
  return base + (g.runningSince !== null ? Math.max(0, now - g.runningSince) : 0);
}

/** Players who went on or came off between two lineups start a new streak. */
function resetStreaks(prev: Lineup, next: Game): Game {
  const before = new Set(lineupIds(prev));
  const after = new Set(lineupIds(next.court));
  const players = { ...next.players };
  let changed = false;
  for (const id of new Set([...before, ...after])) {
    if (before.has(id) !== after.has(id)) {
      players[id] = { ...ensurePlayer(next, id), streakMs: 0 };
      changed = true;
    }
  }
  return changed ? { ...next, players } : next;
}

export function playedMs(g: Game, id: string, now: number): number {
  const base = g.players[id]?.ms ?? 0;
  if (g.runningSince === null || !lineupIds(g.court).includes(id)) return base;
  return base + Math.max(0, now - g.runningSince);
}

/** Bank the running time into the clock and on-court players. Call before any lineup change. */
export function commit(g: Game, now: number): Game {
  if (g.runningSince === null) return g;
  const delta = Math.max(0, now - g.runningSince);
  const players = { ...g.players };
  for (const id of Object.keys(players)) players[id] = { ...players[id], streakMs: (players[id].streakMs ?? 0) + delta };
  for (const id of lineupIds(g.court)) players[id] = { ...ensurePlayer(g, id), ms: ensurePlayer(g, id).ms + delta, streakMs: (players[id]?.streakMs ?? 0) };
  return { ...g, players, halfElapsedMs: g.halfElapsedMs + delta, runningSince: now };
}

export function toggleClock(g: Game, now: number): Game {
  if (g.runningSince !== null) return { ...commit(g, now), runningSince: null };
  return { ...g, runningSince: now, phase: g.phase === 'pregame' ? 'live' : g.phase };
}

/** Nudge the clock to match the scoreboard. On-court players get (or lose) the same time. */
export function adjustClock(g: Game, deltaMs: number, now: number): Game {
  const c = commit(g, now);
  const applied = Math.max(-c.halfElapsedMs, deltaMs);
  const players = { ...c.players };
  for (const id of lineupIds(c.court)) {
    const ps = ensurePlayer(c, id);
    players[id] = { ...ps, ms: Math.max(0, ps.ms + applied) };
  }
  return { ...c, players, halfElapsedMs: c.halfElapsedMs + applied };
}

export function endHalf(g: Game, settings: Settings, now: number): Game {
  const c = { ...commit(g, now), runningSince: null };
  if (c.half + 1 >= settings.halves) return { ...c, phase: 'final' };
  const next: Game = { ...c, half: c.half + 1, halfElapsedMs: 0 };
  // Put the new half's planned starting five on court, so the coach sees who goes out after the break.
  // This also resets the plan position if subs were run ahead into this half before the break.
  const i = next.plan?.shifts.findIndex((sh) => sh.half === next.half) ?? -1;
  const shift = i >= 0 ? next.plan!.shifts[i] : undefined;
  if (shift && shift.startMin === 0 && !next.needsReplan && !next.manual) {
    const court = shiftTarget(next, i);
    if (court) return resetStreaks(next.court, { ...next, court, appliedShift: i });
  }
  return next;
}

// ---------- lineup ----------

export function spotOf(lineup: Lineup, id: string): Spot | undefined {
  return SPOTS.find((s) => lineup[s] === id);
}

/** Put a bench player in at a spot. Whoever was there goes to the bench. */
export function subIn(g: Game, benchId: string, spot: Spot, now: number): Game {
  const c = commit(g, now);
  const court = { ...c.court };
  const existing = spotOf(court, benchId);
  if (existing) court[existing] = null;
  court[spot] = benchId;
  return advanceIfMatches(resetStreaks(c.court, { ...c, court, players: { ...c.players, [benchId]: ensurePlayer(c, benchId) } }));
}

/** Put a whole new five on court at once (a manual sub with spot switches). */
export function applyLineup(g: Game, court: Lineup, now: number): Game {
  const c = commit(g, now);
  const players = { ...c.players };
  for (const id of lineupIds(court)) players[id] = ensurePlayer(c, id);
  return resetStreaks(c.court, { ...c, court: { ...emptyLineup(), ...court }, players });
}

/** Move a court player to another spot, swapping with whoever is there. */
export function moveSpot(g: Game, from: Spot, to: Spot): Game {
  const court = { ...g.court };
  [court[from], court[to]] = [court[to] ?? null, court[from] ?? null];
  return { ...g, court };
}

export function benchPlayer(g: Game, spot: Spot, now: number): Game {
  const c = commit(g, now);
  return resetStreaks(c.court, { ...c, court: { ...c.court, [spot]: null } });
}

export function canPlay(g: Game, id: string): boolean {
  const a = g.attendance[id];
  return (a === 'present' || a === 'late') && !g.players[id]?.out;
}

/** The lineup a planned shift would put on court, filling holes left by players who can't play. */
export function shiftTarget(g: Game, index: number): Lineup | null {
  const shift = g.plan?.shifts[index];
  if (!shift) return null;
  const court = emptyLineup();
  for (const s of SPOTS) {
    const id = shift.lineup[s];
    court[s] = id && canPlay(g, id) ? id : null;
  }
  // Fill holes with available bench players, preferring whoever is already on that spot.
  const used = new Set(lineupIds(court));
  const spare = Object.keys(g.attendance).filter((id) => canPlay(g, id) && !used.has(id));
  for (const s of SPOTS) {
    if (court[s] || !spare.length) continue;
    const here = g.court[s];
    const pick = here && spare.includes(here) ? here : spare[0];
    court[s] = pick;
    spare.splice(spare.indexOf(pick), 1);
  }
  return court;
}

export interface SpotChange {
  spot: Spot;
  out: string | null;
  in: string | null;
  /** Spot the incoming player is moving from, if they're already on court. */
  inFrom?: Spot;
  /** True when the incoming player isn't the one the plan named (filled in for someone who can't play). */
  fillIn?: boolean;
}

/** What changes, spot by spot, if the given planned shift goes on court now. */
export function subChanges(g: Game, index: number): SpotChange[] {
  const target = shiftTarget(g, index);
  const shift = g.plan?.shifts[index];
  if (!target || !shift) return [];
  const changes: SpotChange[] = [];
  for (const s of SPOTS) {
    const cur = g.court[s] ?? null;
    const next = target[s] ?? null;
    if (cur === next) continue;
    changes.push({
      spot: s,
      out: cur,
      in: next,
      inFrom: next ? spotOf(g.court, next) : undefined,
      fillIn: !!next && shift.lineup[s] !== next,
    });
  }
  return changes;
}

export interface BenchSub {
  /** Bench player going in (null when nobody replaces the one coming off). */
  in: string | null;
  /** Court player coming off (null when the spot was empty). */
  out: string | null;
  /** Spot the incoming player will play. */
  spot: Spot | null;
  /** True when the incoming player isn't the one the plan named (filled in for someone who can't play). */
  fillIn?: boolean;
}

export interface SpotMove {
  id: string;
  from: Spot;
  to: Spot;
}

/**
 * The next sub told the way kids ask about it: who comes in from the bench, for whom, at which spot;
 * plus kids who stay on court but switch spots, listed separately.
 */
export function subPlan(g: Game, index: number): { subs: BenchSub[]; moves: SpotMove[] } {
  const target = shiftTarget(g, index);
  const shift = g.plan?.shifts[index];
  if (!target || !shift) return { subs: [], moves: [] };
  const onCourt = new Set(lineupIds(g.court));
  const staying = new Set(lineupIds(target));
  const outs = SPOTS.filter((s) => g.court[s] && !staying.has(g.court[s]!)).map((s) => ({ id: g.court[s]!, spot: s }));
  const ins = SPOTS.filter((s) => target[s] && !onCourt.has(target[s]!)).map((s) => ({ id: target[s]!, spot: s }));
  const moves: SpotMove[] = [];
  for (const s of SPOTS) {
    const id = target[s];
    const from = id ? spotOf(g.court, id) : undefined;
    if (id && from && from !== s) moves.push({ id, from, to: s });
  }
  // Pair each incoming kid with the kid leaving their spot; otherwise with any other kid coming off.
  const left = outs.slice();
  const subs: BenchSub[] = ins.map((i) => {
    const k = left.findIndex((o) => o.spot === i.spot);
    const o = k >= 0 ? left.splice(k, 1)[0] : left.shift();
    return { in: i.id, out: o?.id ?? null, spot: i.spot, fillIn: shift.lineup[i.spot] !== i.id };
  });
  for (const o of left) subs.push({ in: null, out: o.id, spot: null });
  return { subs, moves };
}

/** Put a whole planned shift on court (skipping anyone who can't play). */
export function applyShift(g: Game, index: number, now: number): Game {
  const c = commit(g, now);
  const court = shiftTarget(c, index);
  if (!court) return g;
  return resetStreaks(c.court, { ...c, court, appliedShift: index });
}

/** If the court now matches the next planned shift, count it as applied. */
function advanceIfMatches(g: Game): Game {
  const next = g.plan?.shifts[g.appliedShift + 1];
  if (!next) return g;
  const want = new Set(lineupIds(next.lineup));
  const have = lineupIds(g.court);
  if (have.length === want.size && have.every((id) => want.has(id))) return { ...g, appliedShift: g.appliedShift + 1 };
  return g;
}

export function nextShiftIndex(g: Game): number | null {
  const i = g.appliedShift + 1;
  return g.plan && i < g.plan.shifts.length ? i : null;
}

/** The next shift's index if it keeps the same five on, is in this half, and its start time has passed. */
export function noChangeShiftDue(g: Game, now: number): number | null {
  const i = nextShiftIndex(g);
  if (i === null || g.phase !== 'live' || g.manual) return null;
  const shift = g.plan!.shifts[i];
  if (shift.half !== g.half || shift.startMin <= 0) return null;
  if (subChanges(g, i).length) return null;
  return halfElapsed(g, now) >= shift.startMin * 60000 ? i : null;
}

// ---------- fouls, stats, timeouts ----------

export function addFoul(g: Game, id: string, settings: Settings): Game {
  const ps = ensurePlayer(g, id);
  const fouls = ps.fouls + 1;
  const teamFouls = g.teamFouls.slice();
  teamFouls[g.half] = (teamFouls[g.half] ?? 0) + 1;
  return {
    ...g,
    teamFouls,
    players: { ...g.players, [id]: { ...ps, fouls, out: fouls >= settings.foulOutAt ? 'fouled' : ps.out } },
    needsReplan: fouls === settings.foulOutAt ? 'Fouled out' : g.needsReplan,
  };
}

export function addStat(g: Game, id: string, key: StatKey): Game {
  const ps = ensurePlayer(g, id);
  return { ...g, players: { ...g.players, [id]: { ...ps, stats: { ...ps.stats, [key]: ps.stats[key] + 1 } } } };
}

export function useTimeout(g: Game, now: number): Game {
  const c = { ...commit(g, now), runningSince: null };
  const timeoutsUsed = c.timeoutsUsed.slice();
  timeoutsUsed[c.half] = (timeoutsUsed[c.half] ?? 0) + 1;
  return { ...c, timeoutsUsed };
}

export function setPlayedMinutes(g: Game, id: string, minutes: number, now: number): Game {
  const c = commit(g, now);
  const ps = ensurePlayer(c, id);
  return { ...c, players: { ...c.players, [id]: { ...ps, ms: Math.max(0, Math.round(minutes * 60000)) } } };
}

export function setOut(g: Game, id: string, out: PlayerGameState['out'], now: number): Game {
  const c = commit(g, now);
  const ps = ensurePlayer(c, id);
  let court = c.court;
  if (out) {
    const s = spotOf(court, id);
    if (s) court = { ...court, [s]: null };
  }
  return resetStreaks(c.court, { ...c, court, players: { ...c.players, [id]: { ...ps, out } }, needsReplan: out ? 'Player out' : 'Player back' });
}

export function setAttendance(g: Game, id: string, a: Attendance): Game {
  return {
    ...g,
    attendance: { ...g.attendance, [id]: a },
    players: { ...g.players, [id]: ensurePlayer(g, id) },
    needsReplan: g.phase === 'pregame' ? g.needsReplan : a === 'absent' ? 'Player left' : 'Player arrived',
  };
}

// ---------- minutes status ----------

export type MinuteStatus = 'met' | 'ok' | 'warn' | 'danger';

export function remainingGameMs(g: Game, settings: Settings, now: number): number {
  const halfMs = settings.halfMinutes * 60000;
  return Math.max(0, halfMs - halfElapsed(g, now)) + Math.max(0, settings.halves - g.half - 1) * halfMs;
}

/**
 * met: reached the minimum. ok: under, plenty of time. warn: needs to be on court for nearly
 * all remaining time (5 min of slack or less). danger: can no longer reach it.
 */
export function minuteStatus(played: number, remaining: number, settings: Settings): MinuteStatus {
  const need = settings.minMinutes * 60000 - played;
  if (need <= 0) return 'met';
  const slack = remaining - need;
  if (slack < 0) return 'danger';
  if (slack <= 5 * 60000) return 'warn';
  return 'ok';
}

/**
 * League-minimum progress for the kids who can still play: how many have reached the minimum,
 * and who is still short (with minutes still needed), neediest first.
 */
export function minimumsProgress(g: Game, settings: Settings, now: number) {
  const ids = Object.keys(g.attendance).filter((id) => (g.attendance[id] === 'present' || (g.attendance[id] === 'late' && g.half > 0)) && !g.players[id]?.out);
  const goal = settings.minMinutes * 60000;
  const short = ids
    .map((id) => ({ id, needMs: goal - playedMs(g, id, now) }))
    .filter((x) => x.needMs > 0)
    .sort((a, b) => b.needMs - a.needMs);
  return { total: ids.length, met: ids.length - short.length, short, allMet: ids.length > 0 && short.length === 0 };
}

// ---------- planning ----------

export function presentPlayers(roster: Player[], g: Game): Player[] {
  return roster.filter((p) => g.attendance[p.id] === 'present' || g.attendance[p.id] === 'late');
}

/** Planner input for a pre-game plan: present players, with late ones arriving at halftime. */
export function pregameInput(roster: Player[], g: Game, settings: Settings, closing?: Lineup | null, opening?: Lineup | null) {
  const players = presentPlayers(roster, g);
  const base = g.plan?.base;
  // A plan made mid-game starts at that point, so its 2nd half starts at a different shift number.
  const secondHalf = base ? Math.max(0, g.plan!.shifts.findIndex((s) => s.half > 0)) : shiftsInHalf(settings, 0);
  const availability = Object.fromEntries(
    players.filter((p) => g.attendance[p.id] === 'late').map((p) => [p.id, { from: secondHalf }]),
  );
  if (base) {
    return {
      players, settings, availability, closing, opening,
      shifts: g.plan!.shifts.map((s) => ({ half: s.half, startMin: s.startMin, durationMin: s.durationMin })),
      baseMinutes: base.minutes, initialOnMinutes: base.onMin, initialSitMinutes: base.sitMin,
    };
  }
  return { players, settings, availability, closing, opening };
}

export function pregamePlan(roster: Player[], g: Game, settings: Settings, closing?: Lineup | null, opening?: Lineup | null) {
  return planGame(pregameInput(roster, g, settings, closing, opening));
}

/**
 * Re-plan the rest of the game from what actually happened: real minutes played, the current
 * lineup kept for the rest of its shift, and only players who can still play.
 */
export function replan(roster: Player[], g: Game, settings: Settings, now: number, closing?: Lineup | null) {
  const plan = g.plan ?? { shifts: makeShiftSlots(settings).map((s) => ({ ...s, lineup: emptyLineup() })) };
  const elapsedMin = halfElapsed(g, now) / 60000;
  const players = roster.filter((p) => canPlay(g, p.id));
  const baseMinutes = Object.fromEntries(players.map((p) => [p.id, playedMs(g, p.id, now) / 60000]));
  const cur = plan.shifts[g.appliedShift];
  const slots: ShiftSlot[] = [];
  if (cur && cur.half === g.half) {
    const remaining = Math.max(0, cur.startMin + cur.durationMin - elapsedMin);
    slots.push({ ...cur, durationMin: remaining, locked: g.court });
  }
  const future = plan.shifts.slice(g.appliedShift + 1);
  for (const s of future) slots.push({ half: s.half, startMin: s.startMin, durationMin: s.durationMin });
  // Players marked "2nd half" who haven't arrived yet only count from the first 2nd-half shift.
  const firstLaterHalf = slots.findIndex((s) => s.half > g.half);
  const availability = Object.fromEntries(
    players
      .filter((p) => g.attendance[p.id] === 'late' && g.half === 0)
      .map((p) => [p.id, { from: firstLaterHalf < 0 ? slots.length : firstLaterHalf }]),
  );
  // Where each kid's current stretch stands, so the stint and sit limits count time already on or sitting
  // (e.g. after a stretch of manual subs). The rest of the current shift is the locked first slot.
  const onNow = new Set(lineupIds(g.court));
  const initialOnMinutes: Record<string, number> = {};
  const initialSitMinutes: Record<string, number> = {};
  for (const p of players) {
    const m = streakMs(g, p.id, now) / 60000;
    if (onNow.has(p.id)) initialOnMinutes[p.id] = m;
    else initialSitMinutes[p.id] = m;
  }
  const result = planGame({ players, settings, shifts: slots, baseMinutes, availability, closing, initialOnMinutes, initialSitMinutes });
  const newFuture = result.plan.shifts.slice(slots.length - future.length);
  const shifts = [...plan.shifts.slice(0, g.appliedShift + 1), ...newFuture];
  return { plan: { ...plan, shifts }, warnings: result.warnings, minutes: result.minutes };
}

/** When switching to a plan mid-shift, the current shift is cut at the next multiple of this many minutes. */
const SPLIT_MIN = 5;

/**
 * Leave free subs and follow a plan again: skip planned shifts whose time has passed, then
 * re-plan the rest of the game around who is on court now.
 */
export function resumePlan(roster: Player[], g: Game, settings: Settings, now: number, closing?: Lineup | null) {
  const elapsed = halfElapsed(g, now);
  let applied = g.appliedShift;
  // A game run by hand from tip-off has no plan yet: start from empty shifts, then skip the ones already played.
  const wasPlanned = !!g.plan;
  const plan = g.plan ?? { shifts: makeShiftSlots(settings).map((s) => ({ ...s, lineup: emptyLineup() })) };
  g = { ...g, plan };
  plan.shifts.forEach((sh, i) => {
    if (i > applied && (sh.half < g.half || (sh.half === g.half && sh.startMin * 60000 <= elapsed))) applied = i;
  });
  let shifts = plan.shifts.slice();
  let base: Plan['base'] = g.plan === plan ? plan.base : undefined;
  const cur = shifts[applied];
  if (cur) {
    const elapsedMin = elapsed / 60000;
    const end = cur.startMin + cur.durationMin;
    if (!wasPlanned) {
      // Nothing is known about the shifts played by hand: start the plan now, from what actually happened.
      const startMin = cur.half === g.half ? Math.min(elapsedMin, end) : cur.startMin;
      shifts = [{ ...cur, startMin, durationMin: end - startMin, lineup: { ...g.court } }, ...shifts.slice(applied + 1)];
      applied = 0;
      const ids = Object.keys(g.attendance);
      const court = new Set(lineupIds(g.court));
      base = {
        minutes: Object.fromEntries(ids.map((id) => [id, playedMs(g, id, now) / 60000])),
        onMin: Object.fromEntries(ids.filter((id) => court.has(id)).map((id) => [id, streakMs(g, id, now) / 60000])),
        sitMin: Object.fromEntries(ids.filter((id) => !court.has(id)).map((id) => [id, streakMs(g, id, now) / 60000])),
      };
    }
    // A long shift (e.g. 10 minutes) would keep the kids on now for all of its remaining time. Cut it at the next
    // 5-minute mark (at least a minute away) so the plan can sub sooner.
    const first = shifts[applied];
    const cut = cur.startMin + SPLIT_MIN * Math.ceil((elapsedMin + 1 - cur.startMin) / SPLIT_MIN);
    if (cur.half === g.half && cut < end - 0.01 && cut > first.startMin) {
      shifts = [
        ...shifts.slice(0, applied),
        { ...first, durationMin: cut - first.startMin },
        { ...cur, startMin: cut, durationMin: end - cut },
        ...shifts.slice(applied + 1),
      ];
    }
  }
  const next: Game = { ...g, plan: { shifts, ...(base ? { base } : {}) }, appliedShift: applied, manual: undefined };
  const res = replan(roster, next, settings, now, closing);
  return { game: { ...next, plan: res.plan, needsReplan: undefined }, warnings: res.warnings };
}

export interface SummaryRow {
  id: string;
  name: string;
  number: string;
  minutes: number;
  fouls: number;
  met: boolean;
  stats: Record<StatKey, number>;
  attendance: Attendance;
}

export function summarize(roster: Player[], g: Game, settings: Settings, now: number): SummaryRow[] {
  return presentPlayers(roster, g).map((p) => {
    const ps = ensurePlayer(g, p.id);
    const ms = playedMs(g, p.id, now);
    return {
      id: p.id,
      name: p.name,
      number: p.number,
      minutes: ms / 60000,
      fouls: ps.fouls,
      met: ms >= settings.minMinutes * 60000,
      stats: ps.stats,
      attendance: g.attendance[p.id],
    };
  });
}
