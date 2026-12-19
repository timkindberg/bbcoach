import { describe, expect, it } from 'vitest';
import { makeShiftSlots, planGame, validatePlan, type PlanInput } from './planner';
import { DEFAULT_SETTINGS, SPOTS, type Player, type Plan, type Spot, type Tier } from './types';

const S = DEFAULT_SETTINGS;

function p(id: string, primary: Spot, secondary: Spot[] = [], tier?: Tier): Player {
  return { id, name: id, number: id.replace(/\D/g, '') || '0', primarySpot: primary, secondarySpots: secondary, tier };
}

/** A realistic roster: two kids who can bring the ball up, wings, bigs, and some flexible kids. */
const BASE_ROSTER: Player[] = [
  p('ava', 1, [2], 3),
  p('ben', 2, [3, 1], 2),
  p('cal', 3, [2, 4], 2),
  p('dee', 4, [5, 3], 2),
  p('eli', 5, [4], 1),
  p('fay', 2, [3, 5], 1),
  p('gus', 4, [3, 5], 3),
  p('hal', 3, [1, 2], 2),
  p('ivy', 5, [4], 2),
  p('jo', 1, [3], 1),
  p('kit', 2, [4], 3),
  p('lou', 4, [5, 2], 1),
];

function roster(n: number): Player[] {
  return BASE_ROSTER.slice(0, n);
}

function onCourt(plan: Plan, shift: number): string[] {
  return SPOTS.map((s) => plan.shifts[shift].lineup[s]).filter((x): x is string => !!x);
}

function lists(player: Player, spot: Spot) {
  return player.primarySpot === spot || player.secondarySpots.includes(spot);
}

function maxConsecutiveSits(plan: Plan, id: string, from = 0, until = plan.shifts.length): number {
  let run = 0;
  let max = 0;
  for (let i = from; i < until; i++) {
    if (onCourt(plan, i).includes(id)) run = 0;
    else max = Math.max(max, ++run);
  }
  return max;
}

/** Invariants every generated plan must satisfy. */
function expectSoundPlan(input: PlanInput, plan: Plan) {
  const ids = new Set(input.players.map((x) => x.id));
  plan.shifts.forEach((_shift, i) => {
    const court = onCourt(plan, i);
    expect(new Set(court).size, `shift ${i} has duplicates`).toBe(court.length);
    court.forEach((id) => expect(ids.has(id), `unknown player ${id}`).toBe(true));
    const available = input.players.filter((pl) => {
      const a = input.availability?.[pl.id];
      return (a?.from ?? 0) <= i && i < (a?.until ?? Infinity);
    }).length;
    expect(court.length, `shift ${i} size`).toBe(Math.min(5, available));
  });
}

describe('makeShiftSlots', () => {
  it('splits each half into equal shifts', () => {
    const slots = makeShiftSlots(S);
    expect(slots).toHaveLength(8);
    expect(slots.map((s) => s.half)).toEqual([0, 0, 0, 0, 1, 1, 1, 1]);
    expect(slots.map((s) => s.startMin)).toEqual([0, 5, 10, 15, 0, 5, 10, 15]);
    expect(slots.every((s) => s.durationMin === 5)).toBe(true);
  });

  it('respects a custom shift count', () => {
    const slots = makeShiftSlots({ ...S, shiftsPerHalf: 5 });
    expect(slots).toHaveLength(10);
    expect(slots[1].startMin).toBe(4);
  });
});

describe.each([6, 7, 10, 12])('planGame with %i players', (n) => {
  const input: PlanInput = { players: roster(n), settings: S };
  const { plan, warnings, minutes } = planGame(input);

  it('produces a full, valid lineup for every shift', () => {
    expect(plan.shifts).toHaveLength(8);
    expectSoundPlan(input, plan);
  });

  it('gives every player at least 10 minutes', () => {
    for (const pl of input.players) expect(minutes[pl.id]).toBeGreaterThanOrEqual(10);
    expect(warnings.filter((w) => w.code === 'min-minutes')).toEqual([]);
  });

  it('has a spot-1 player at spot 1 in every shift', () => {
    plan.shifts.forEach((shift) => {
      const id = shift.lineup[1]!;
      expect(lists(input.players.find((x) => x.id === id)!, 1)).toBe(true);
    });
  });

  it('puts everyone on a spot they list', () => {
    plan.shifts.forEach((shift) => {
      for (const spot of SPOTS) {
        const pl = input.players.find((x) => x.id === shift.lineup[spot])!;
        expect(lists(pl, spot), `${pl.id} at ${spot}`).toBe(true);
      }
    });
    expect(warnings.filter((w) => w.code === 'unlisted-spot')).toEqual([]);
  });

  it('keeps minutes as even as possible (within one shift)', () => {
    const values = Object.values(minutes);
    expect(Math.max(...values) - Math.min(...values)).toBeLessThanOrEqual(5);
    expect(values.reduce((a, b) => a + b, 0)).toBe(200);
  });

  it('never benches anyone for more than 2 shifts in a row', () => {
    for (const pl of input.players) expect(maxConsecutiveSits(plan, pl.id)).toBeLessThanOrEqual(2);
  });

  it.runIf(n >= 10)('never plays anyone more than 2 shifts in a row, across halftime too', () => {
    for (const pl of input.players) {
      let run = 0;
      let max = 0;
      plan.shifts.forEach((_, i) => {
        run = onCourt(plan, i).includes(pl.id) ? run + 1 : 0;
        max = Math.max(max, run);
      });
      expect(max, pl.id).toBeLessThanOrEqual(2);
    }
    expect(warnings.filter((w) => w.code === 'long-stint')).toEqual([]);
  });

  it('balances skill tiers across shifts', () => {
    const sums = plan.shifts.map((sh) =>
      onCourt({ shifts: [sh] }, 0).reduce((t, id) => t + (input.players.find((x) => x.id === id)!.tier ?? 2), 0),
    );
    expect(Math.max(...sums) - Math.min(...sums)).toBeLessThanOrEqual(3);
  });

  it('is deterministic', () => {
    expect(planGame(input).plan).toEqual(plan);
  });

  it('has no high-priority warnings', () => {
    expect(warnings.filter((w) => w.level === 'high')).toEqual([]);
  });
});

describe('only one player who can play spot 1', () => {
  const players = roster(10).map((pl) => ({
    ...pl,
    primarySpot: pl.id !== 'ava' && pl.primarySpot === 1 ? (3 as Spot) : pl.primarySpot,
    secondarySpots: pl.id === 'ava' ? pl.secondarySpots : pl.secondarySpots.filter((s) => s !== 1),
  }));
  const input: PlanInput = { players, settings: S };
  const { plan, warnings, minutes } = planGame(input);

  it('still produces a valid plan where everyone meets the minimum', () => {
    expectSoundPlan(input, plan);
    for (const pl of players) expect(minutes[pl.id]).toBeGreaterThanOrEqual(10);
  });

  it('puts that player at spot 1 every shift (spot 1 outranks even minutes)', () => {
    plan.shifts.forEach((shift) => expect(shift.lineup[1]).toBe('ava'));
    expect(warnings.filter((w) => w.code === 'no-spot1')).toEqual([]);
  });

  it('warns that the only spot-1 player never rests', () => {
    const w = warnings.find((x) => x.code === 'spot1-overload');
    expect(w).toBeDefined();
    expect(w!.playerId).toBe('ava');
  });

  it('warns per shift when nobody present can play spot 1', () => {
    const noPg = players.filter((x) => x.id !== 'ava');
    const res = planGame({ players: noPg, settings: S });
    expectSoundPlan({ players: noPg, settings: S }, res.plan);
    expect(res.warnings.filter((w) => w.code === 'no-spot1')).toHaveLength(8);
    expect(res.warnings.every((w) => w.code !== 'min-minutes')).toBe(true);
  });
});

describe('no player lists spot 5', () => {
  const players = roster(8).map((pl) => ({
    ...pl,
    primarySpot: pl.primarySpot === 5 ? (4 as Spot) : pl.primarySpot,
    secondarySpots: pl.secondarySpots.filter((s) => s !== 5),
  }));
  const input: PlanInput = { players, settings: S };
  const { plan, warnings, minutes } = planGame(input);

  it('still fills all 5 spots and meets minimums', () => {
    expectSoundPlan(input, plan);
    plan.shifts.forEach((sh) => expect(sh.lineup[5]).toBeTruthy());
    for (const pl of players) expect(minutes[pl.id]).toBeGreaterThanOrEqual(10);
  });

  it("doesn't warn: anyone who lists 4 is a screener, and screeners play 4 or 5", () => {
    expect(warnings.filter((w) => w.code === 'nobody-lists-spot')).toHaveLength(0);
    expect(warnings.filter((w) => w.code === 'unlisted-spot')).toHaveLength(0);
  });

  it('warns once when nobody is a screener at all', () => {
    const noBigs = players.map((pl) => {
      const spots = [pl.primarySpot, ...pl.secondarySpots].filter((s) => s < 4) as Spot[];
      return { ...pl, primarySpot: spots[0] ?? (2 as Spot), secondarySpots: spots.slice(1) };
    });
    const res = planGame({ players: noBigs, settings: S });
    expect(res.warnings.filter((w) => w.code === 'nobody-lists-spot')).toHaveLength(1);
  });

  it('fills spot 5 with a screener (someone who lists 4) when possible', () => {
    plan.shifts.forEach((sh) => {
      const pl = players.find((x) => x.id === sh.lineup[5])!;
      expect(lists(pl, 4)).toBe(true);
    });
  });

  it('keeps every other spot filled by someone who lists it', () => {
    plan.shifts.forEach((sh) => {
      for (const spot of [1, 2, 3, 4] as Spot[]) {
        expect(lists(players.find((x) => x.id === sh.lineup[spot])!, spot)).toBe(true);
      }
    });
  });
});

describe('a player arriving at halftime', () => {
  const players = roster(9);
  const input: PlanInput = { players, settings: S, availability: { ivy: { from: 4 } } };
  const { plan, minutes, warnings } = planGame(input);

  it('does not schedule them in the first half', () => {
    for (let i = 0; i < 4; i++) expect(onCourt(plan, i)).not.toContain('ivy');
    expectSoundPlan(input, plan);
  });

  it('still gets them (and everyone else) to 10 minutes', () => {
    for (const pl of players) expect(minutes[pl.id]).toBeGreaterThanOrEqual(10);
    expect(warnings.filter((w) => w.level === 'high')).toEqual([]);
  });

  it('does not count the first half as sitting', () => {
    expect(maxConsecutiveSits(plan, 'ivy', 4)).toBeLessThanOrEqual(2);
  });

  it('warns when a late arrival can no longer reach the minimum', () => {
    const res = planGame({ players, settings: S, availability: { ivy: { from: 7 } } });
    const w = res.warnings.find((x) => x.code === 'min-unreachable' && x.playerId === 'ivy');
    expect(w).toBeDefined();
    expect(res.minutes.ivy).toBe(5);
  });
});

describe('a player fouling out mid-game (re-plan)', () => {
  const players = roster(8);
  const original = planGame({ players, settings: S });
  // Gus fouls out during shift 4 (first shift of the 2nd half). Re-plan from shift 5 on, keeping played shifts.
  const fouledOut = 'gus';
  const slots = makeShiftSlots(S).map((slot, i) => (i <= 4 ? { ...slot, locked: original.plan.shifts[i].lineup } : slot));
  // Shift 4 was cut short for Gus: replace him in the locked shift with whoever subbed in.
  const input: PlanInput = { players, settings: S, shifts: slots, availability: { [fouledOut]: { until: 5 } } };
  const { plan, minutes, warnings } = planGame(input);

  it('keeps the shifts already played exactly as they were', () => {
    for (let i = 0; i <= 4; i++) expect(plan.shifts[i].lineup).toEqual(original.plan.shifts[i].lineup);
  });

  it('never schedules the fouled-out player again', () => {
    for (let i = 5; i < 8; i++) expect(onCourt(plan, i)).not.toContain(fouledOut);
    expectSoundPlan(input, plan);
  });

  it('keeps everyone else at or above 10 minutes with spot 1 covered', () => {
    for (const pl of players) if (pl.id !== fouledOut) expect(minutes[pl.id]).toBeGreaterThanOrEqual(10);
    for (let i = 5; i < 8; i++) expect(lists(players.find((x) => x.id === plan.shifts[i].lineup[1])!, 1)).toBe(true);
  });

  it('works from actual minutes played (baseMinutes) instead of locked shifts', () => {
    // Live re-plan: 3 shifts left, Cal has played 0 (arrived late, sat), others have 15.
    const base = Object.fromEntries(players.map((x) => [x.id, x.id === 'cal' ? 0 : 15]));
    const res = planGame({
      players: players.filter((x) => x.id !== fouledOut),
      settings: S,
      shifts: makeShiftSlots(S).slice(5),
      baseMinutes: base,
    });
    expect(res.plan.shifts).toHaveLength(3);
    expect(res.minutes.cal).toBeGreaterThanOrEqual(10);
    expect(res.plan.shifts.filter((sh) => Object.values(sh.lineup).includes('cal')).length).toBeGreaterThanOrEqual(2);
  });

  it('warns when the fouled-out player ends under the minimum', () => {
    const early = { players, settings: S, availability: { eli: { until: 1 } } };
    const res = planGame(early);
    expect(res.minutes.eli).toBeLessThan(10);
    expect(res.warnings.some((w) => w.playerId === 'eli' && w.code === 'min-unreachable')).toBe(true);
    expect(warnings.some((w) => w.code === 'min-minutes')).toBe(false);
  });
});

describe('validatePlan (manual edits)', () => {
  const players = roster(10);
  const input: PlanInput = { players, settings: S };
  const { plan } = planGame(input);

  it('reports no high warnings on a generated plan', () => {
    expect(validatePlan(input, plan).warnings.filter((w) => w.level === 'high')).toEqual([]);
  });

  it('flags a manual edit that leaves a player under 10 minutes but still returns the plan', () => {
    const edited: Plan = structuredClone(plan);
    // Bench Jo everywhere by swapping her with someone on the bench in each shift she plays.
    edited.shifts.forEach((sh) => {
      const spot = SPOTS.find((s) => sh.lineup[s] === 'jo');
      if (!spot) return;
      const bench = players.find((x) => !Object.values(sh.lineup).includes(x.id))!;
      sh.lineup[spot] = bench.id;
    });
    const res = validatePlan(input, edited);
    expect(res.minutes.jo).toBe(0);
    expect(res.warnings.some((w) => w.code === 'min-minutes' && w.playerId === 'jo' && w.level === 'high')).toBe(true);
  });

  it('flags a player on an unlisted spot and a shift with no spot-1 player', () => {
    const edited: Plan = structuredClone(plan);
    const sh = edited.shifts[0];
    const eli = 'eli';
    const benchEli = !Object.values(sh.lineup).includes(eli);
    if (benchEli) sh.lineup[1] = eli;
    else {
      const at = SPOTS.find((s) => sh.lineup[s] === eli)!;
      [sh.lineup[1], sh.lineup[at]] = [sh.lineup[at], sh.lineup[1]];
    }
    const res = validatePlan(input, edited);
    expect(res.warnings.some((w) => w.code === 'no-spot1' && w.shift === 0)).toBe(true);
    expect(res.warnings.some((w) => w.code === 'unlisted-spot' && w.shift === 0 && w.playerId === eli)).toBe(true);
  });

  it('flags duplicates and players who are not available', () => {
    const edited: Plan = structuredClone(plan);
    edited.shifts[2].lineup[2] = edited.shifts[2].lineup[3];
    edited.shifts[3].lineup[4] = 'ghost';
    const res = validatePlan(input, edited);
    expect(res.warnings.some((w) => w.code === 'duplicate' && w.shift === 2)).toBe(true);
    expect(res.warnings.some((w) => w.code === 'unavailable' && w.shift === 3)).toBe(true);
  });

  it('flags a player benched for more than 2 shifts in a row', () => {
    const edited: Plan = structuredClone(plan);
    for (let i = 0; i < 4; i++) {
      const sh = edited.shifts[i];
      const spot = SPOTS.find((s) => sh.lineup[s] === 'ava');
      if (spot) sh.lineup[spot] = players.find((x) => !Object.values(sh.lineup).includes(x.id))!.id;
    }
    const res = validatePlan(input, edited);
    expect(res.warnings.some((w) => w.code === 'long-sit' && w.playerId === 'ava' && w.level === 'low')).toBe(true);
  });
});

describe('closing lineup', () => {
  const players = roster(10);
  const closing = { 1: 'ava', 2: 'ben', 3: 'cal', 4: 'gus', 5: 'eli' } as const;
  const input: PlanInput = { players, settings: S, closing };
  const { plan, minutes, warnings } = planGame(input);

  it("puts the closing five on court in the last shift, on the coach's spots", () => {
    expect(plan.shifts[7].lineup).toEqual(closing);
    expect(warnings.some((w) => w.code === 'closing')).toBe(false);
  });

  it('still gets everyone to the minimum and keeps the plan sound', () => {
    expectSoundPlan(input, plan);
    for (const pl of players) expect(minutes[pl.id]).toBeGreaterThanOrEqual(10);
  });

  it('fills in around a closing player who fouled out', () => {
    const res = planGame({ ...input, availability: { gus: { until: 6 } } });
    const last = onCourt(res.plan, 7);
    expect(last).not.toContain('gus');
    for (const id of ['ava', 'ben', 'cal', 'eli']) expect(last).toContain(id);
  });

  it('warns when a manual edit drops a closing player from the last shift', () => {
    const edited: Plan = structuredClone(plan);
    edited.shifts[7].lineup[2] = players.find((x) => !Object.values(closing).includes(x.id as never))!.id;
    expect(validatePlan(input, edited).warnings.some((w) => w.code === 'closing' && w.level === 'low')).toBe(true);
  });
});

describe('opening (starting) lineup', () => {
  const players = roster(10);
  const opening = { 1: 'jo', 2: 'fay', 3: 'hal', 4: 'dee', 5: 'ivy' } as const;
  const closing = { 1: 'ava', 2: 'ben', 3: 'cal', 4: 'gus', 5: 'eli' } as const;
  const input: PlanInput = { players, settings: S, opening, closing };
  const { plan, minutes } = planGame(input);

  it('starts with the opening five and ends with the closing five', () => {
    expect(plan.shifts[0].lineup).toEqual(opening);
    expect(plan.shifts[7].lineup).toEqual(closing);
    expectSoundPlan(input, plan);
    for (const pl of players) expect(minutes[pl.id]).toBeGreaterThanOrEqual(10);
  });
});

describe('practised roles: one 1, two cutters (2/3), two screeners (4/5)', () => {
  const pg = (id: string) => p(id, 1);
  const cut = (id: string) => p(id, 2, [3]);
  const scr = (id: string) => p(id, 4, [5]);
  const full = [pg('miles'), pg('leo'), cut('ari'), cut('owen'), cut('roman'), cut('wayne'), scr('shrimpy'), scr('theo'), scr('judah'), scr('danny')];
  const role = (pl: Player) => (pl.primarySpot === 1 ? 'point' : pl.primarySpot <= 3 ? 'cutter' : 'screener');

  function expectInRole(players: Player[], plan: Plan) {
    const byId = new Map(players.map((x) => [x.id, x]));
    plan.shifts.forEach((sh, i) => {
      expect(role(byId.get(sh.lineup[1]!)!), `shift ${i} spot 1`).toBe('point');
      for (const s of [2, 3] as Spot[]) expect(role(byId.get(sh.lineup[s]!)!), `shift ${i} spot ${s}`).toBe('cutter');
      for (const s of [4, 5] as Spot[]) expect(role(byId.get(sh.lineup[s]!)!), `shift ${i} spot ${s}`).toBe('screener');
    });
  }

  it('keeps everyone in their role with the full roster, minutes even and no long stints', () => {
    const input: PlanInput = { players: full, settings: S };
    const { plan, warnings, minutes } = planGame(input);
    expectSoundPlan(input, plan);
    expectInRole(full, plan);
    for (const pl of full) expect(minutes[pl.id]).toBe(20);
    expect(warnings.filter((w) => w.code === 'unlisted-spot' || w.code === 'long-stint' || w.code === 'long-sit')).toEqual([]);
  });

  it('keeps roles when two kids are missing (cutters and screeners just play more)', () => {
    const players = full.filter((x) => x.id !== 'wayne' && x.id !== 'danny');
    const input: PlanInput = { players, settings: S };
    const { plan, warnings } = planGame(input);
    expectSoundPlan(input, plan);
    expectInRole(players, plan);
    expect(warnings.filter((w) => w.level === 'high')).toEqual([]);
  });

  it('keeps roles even when the roles are lopsided (3 cutters, 5 screeners)', () => {
    const players = full.map((x) => (x.id === 'wayne' ? scr('wayne') : x));
    const input: PlanInput = { players, settings: S };
    const { plan, minutes } = planGame(input);
    expectInRole(players, plan);
    for (const pl of players) expect(minutes[pl.id]).toBeGreaterThanOrEqual(10);
  });

  it('a kid with two roles fills whichever role is short', () => {
    // Only one other cutter: Miles (1 + cutter) has to cut when Leo has the ball.
    const players = [pg('leo'), p('miles', 1, [2, 3]), cut('ari'), scr('shrimpy'), scr('theo'), scr('judah')];
    const input: PlanInput = { players, settings: S };
    const { plan, warnings } = planGame(input);
    expectSoundPlan(input, plan);
    // Roles win over even minutes: Leo runs the point so Miles and Ari can be the two cutters every shift.
    expect(warnings.filter((w) => w.code === 'unlisted-spot')).toEqual([]);
    plan.shifts.forEach((sh) => {
      expect(sh.lineup[1]).toBe('leo');
      expect([sh.lineup[2], sh.lineup[3]].sort()).toEqual(['ari', 'miles']);
    });
  });

  it('suggests a same-role spot (2<->3) without a warning', () => {
    const input: PlanInput = { players: full, settings: S };
    const { plan } = planGame(input);
    const edited: Plan = structuredClone(plan);
    const sh = edited.shifts[0];
    [sh.lineup[2], sh.lineup[3]] = [sh.lineup[3], sh.lineup[2]];
    [sh.lineup[4], sh.lineup[5]] = [sh.lineup[5], sh.lineup[4]];
    expect(validatePlan(input, edited).warnings.filter((w) => w.code === 'unlisted-spot')).toEqual([]);
  });
});

describe('short bench stints', () => {
  it.each([5, 6])('with %i shifts per half and a 1-shift sit limit, nobody sits two shifts in a row', (shiftsPerHalf) => {
    const settings = { ...S, shiftsPerHalf, maxConsecutiveSits: 1 };
    const res = planGame({ players: roster(10), settings });
    for (const pl of roster(10)) expect(maxConsecutiveSits(res.plan, pl.id), pl.id).toBeLessThanOrEqual(1);
    expect(res.warnings.filter((w) => w.code === 'long-sit')).toEqual([]);
  });

  it('holds the sit limit with a role-based roster and fixed start/close fives', () => {
    // Two 1s, four cutters, four screeners; the same four kids start and close.
    const team = [
      p('pg1', 1), p('pg2', 1),
      p('c1', 2, [3]), p('c2', 2, [3]), p('c3', 2, [3]), p('c4', 2, [3]),
      p('s1', 4, [5]), p('s2', 4, [5]), p('s3', 4, [5]), p('s4', 4, [5]),
    ];
    const opening = { 1: 'pg1', 2: 'c1', 3: 'c2', 4: 's1', 5: 's2' };
    const closing = { 1: 'pg1', 2: 'c1', 3: 'c2', 4: 'pg2', 5: 's2' };
    const settings = { ...S, shiftsPerHalf: 5, maxConsecutiveSits: 1 };
    const res = planGame({ players: team, settings, opening, closing });
    // The coach's closing five wins over the sit limit.
    expect(res.warnings.filter((w) => w.code === 'closing')).toEqual([]);
    // Nobody sits more than 2 shifts, and most kids never sit more than 1.
    for (const pl of team) expect(maxConsecutiveSits(res.plan, pl.id), pl.id).toBeLessThanOrEqual(2);
    expect(team.filter((pl) => maxConsecutiveSits(res.plan, pl.id) > 1).length).toBeLessThanOrEqual(5);
  });
});

describe("Greg's game shape", () => {
  const team = [
    { ...p('leo', 1), core: true }, { ...p('dan', 1), core: true },
    p('mil', 2, [3, 4]), { ...p('ari', 2, [3]), core: true }, { ...p('owe', 2, [3]), core: true }, p('way', 2, [3]),
    { ...p('rom', 4, [5, 2, 3]), core: true }, { ...p('the', 4, [5]), core: true }, p('shr', 4, [5]), p('jud', 4, [5]),
  ];
  const closing = { 1: 'leo', 2: 'ari', 3: 'owe', 4: 'the', 5: 'rom' };
  const settings = { ...S, shiftsByHalf: [2, 4], closingMinutes: 10, minCore: 2, maxConsecutiveSits: 2, maxConsecutivePlays: 3 };
  const res = planGame({ players: team, settings, closing });

  it('uses each half its own shift length', () => {
    expect(makeShiftSlots(settings).map((s) => [s.half, s.startMin, s.durationMin])).toEqual([
      [0, 0, 10], [0, 10, 10], [1, 0, 5], [1, 5, 5], [1, 10, 5], [1, 15, 5],
    ]);
  });

  it('plays the closing five for the last 10 minutes', () => {
    for (const s of [4, 5]) expect(onCourt(res.plan, s).sort()).toEqual(['ari', 'leo', 'owe', 'rom', 'the']);
    expect(res.warnings.filter((w) => w.code === 'closing')).toEqual([]);
  });

  it('keeps at least 2 core players on court every shift, and never both 1s together', () => {
    res.plan.shifts.forEach((_, s) => {
      const on = onCourt(res.plan, s);
      expect(on.filter((id) => team.find((x) => x.id === id)!.core).length, `shift ${s}`).toBeGreaterThanOrEqual(2);
      expect(on.includes('leo') && on.includes('dan'), `shift ${s}`).toBe(false);
    });
    expect(res.warnings.filter((w) => w.code === 'few-core')).toEqual([]);
  });

  it('still gets everyone the 10-minute minimum', () => {
    for (const pl of team) expect(res.minutes[pl.id], pl.id).toBeGreaterThanOrEqual(10);
  });

  it('warns when a hand-edited shift drops below the core minimum', () => {
    const plan = { shifts: res.plan.shifts.map((s) => ({ ...s, lineup: { ...s.lineup } })) };
    plan.shifts[0].lineup = { 1: 'dan', 2: 'mil', 3: 'way', 4: 'shr', 5: 'jud' };
    const { warnings } = validatePlan({ players: team, settings, closing }, plan);
    expect(warnings.some((w) => w.code === 'few-core' && w.shift === 0)).toBe(true);
  });
});

describe('minute-based stint limits', () => {
  it('keeps kids from playing or sitting past the limits in minutes, across halftime too', () => {
    const settings = { ...S, shiftsByHalf: [2, 4], maxSitMinutes: 10, maxPlayMinutes: 10 };
    const res = planGame({ players: roster(10), settings });
    for (const pl of roster(10)) {
      let on = 0;
      let off = 0;
      for (const sh of res.plan.shifts) {
        if (onCourt(res.plan, res.plan.shifts.indexOf(sh)).includes(pl.id)) {
          on += sh.durationMin;
          off = 0;
        } else {
          off += sh.durationMin;
          on = 0;
        }
        expect(on, `${pl.id} on`).toBeLessThanOrEqual(10);
        expect(off, `${pl.id} off`).toBeLessThanOrEqual(10);
      }
    }
    expect(res.warnings.filter((w) => w.code === 'long-stint' || w.code === 'long-sit')).toEqual([]);
  });

  it('warns in minutes', () => {
    const settings = { ...S, maxPlayMinutes: 5 };
    const plan = { shifts: makeShiftSlots(settings).map((s) => ({ ...s, lineup: { 1: 'ava', 2: 'ben', 3: 'cal', 4: 'dee', 5: 'eli' } })) };
    const { warnings } = validatePlan({ players: roster(5), settings }, plan);
    expect(warnings.find((w) => w.code === 'long-stint')?.message).toBe('ava plays 10 min in a row (through H1 5:00).');
  });
});

describe('two kids absent (8 here, 6:40 then 5:00 shifts, 8:00 court limit)', () => {
  // Tim's 12/19 game: Miles and Shrimpy out. The plan gave Theo 35 min while Judah got 16.5, less than Wayne,
  // who is a lower level.
  const q = (id: string, primary: Spot, sec: Spot[], tier?: Tier, core = false): Player => ({ ...p(id, primary, sec, tier), core });
  const players: Player[] = [
    q('leo', 1, [], undefined, true),
    q('danny', 1, [], undefined, true),
    q('ari', 2, [3], 3, true),
    q('owen', 2, [3], 3, true),
    q('roman', 4, [5], 3, true),
    q('wayne', 2, [3], 1),
    q('theo', 5, [4], undefined, true),
    q('judah', 4, [5]),
  ];
  const five = { 1: 'leo', 2: 'ari', 3: 'owen', 4: 'roman', 5: 'theo' };
  const base = { ...S, shiftsByHalf: [3, 4], minCore: 3, maxSitMinutes: 10, maxPlayMinutes: 8 };
  const longest = (plan: Plan, id: string) => {
    let on = 0;
    let max = 0;
    for (const sh of plan.shifts) {
      on = Object.values(sh.lineup).includes(id) ? on + sh.durationMin : 0;
      max = Math.max(max, on);
    }
    return max;
  };

  it('closing five for the last 5:00: minutes 23-28, nobody past 13:20 straight, Judah not below Wayne', () => {
    const input: PlanInput = { players, settings: { ...base, closingMinutes: 5 }, opening: five, closing: five };
    const { plan, minutes, warnings } = planGame(input);
    expectSoundPlan(input, plan);
    expect(warnings.filter((w) => w.code === 'unlisted-spot' || w.code === 'closing')).toEqual([]);
    for (const pl of players) {
      expect(minutes[pl.id], pl.id).toBeLessThanOrEqual(29);
      expect(longest(plan, pl.id), pl.id).toBeLessThan(14);
    }
    expect(minutes.judah).toBeGreaterThanOrEqual(minutes.wayne);
  });

  it('closing five for the last 10:00 (same five as the start): the best that fits, roles and close kept', () => {
    // With 3 cutters and 3 screeners and the same five starting and closing, one cutter and one screener have to
    // play 20 straight. The planner should still not go past that, and Judah shouldn't drop below Wayne.
    const input: PlanInput = { players, settings: { ...base, closingMinutes: 10 }, opening: five, closing: five };
    const { plan, minutes, warnings } = planGame(input);
    expectSoundPlan(input, plan);
    expect(warnings.filter((w) => w.code === 'unlisted-spot' || w.code === 'closing')).toEqual([]);
    for (const pl of players) {
      expect(minutes[pl.id], pl.id).toBeLessThanOrEqual(33.4);
      expect(longest(plan, pl.id), pl.id).toBeLessThanOrEqual(20.01);
    }
    expect(minutes.judah).toBeGreaterThanOrEqual(minutes.wayne);
  });
});

describe('levels: a weaker kid never out-plays a stronger one (8 here, 5:00 shifts, 10:00 limits)', () => {
  // Tim's 12/19 plan after PR 20: Wayne (level 1) got 25 while Leo and Danny (level 2) got 20.
  const q = (id: string, primary: Spot, sec: Spot[], tier?: Tier, core = false): Player => ({ ...p(id, primary, sec, tier), core });
  const settings = { ...S, shiftsByHalf: [4, 4], closingMinutes: 5, minCore: 3, maxSitMinutes: 10, maxPlayMinutes: 10 };
  const opening = { 1: 'leo', 2: 'ari', 3: 'owen', 4: 'judah', 5: 'theo' };
  const closing = { 1: 'leo', 2: 'ari', 3: 'owen', 4: 'roman', 5: 'theo' };
  const team = (leoTier?: Tier, dannySpots: Spot[] = []): Player[] => [
    q('leo', 1, [], leoTier, true),
    q('danny', 1, dannySpots, undefined, true),
    q('ari', 2, [3], 3, true),
    q('owen', 2, [3], 3, true),
    q('roman', 4, [5], 3, true),
    q('wayne', 2, [3, 4, 5], 1),
    q('theo', 5, [4], undefined, true),
    q('judah', 4, [5, 2, 3]),
  ];
  const expectLevelOrder = (players: Player[], minutes: Record<string, number>) => {
    for (const a of players)
      for (const b of players)
        if ((a.tier ?? 2) < (b.tier ?? 2)) expect(minutes[a.id], `${a.id} vs ${b.id}`).toBeLessThanOrEqual(minutes[b.id] + 1e-6);
  };

  it('Wayne plays no more than Leo and Danny', () => {
    const players = team();
    const input: PlanInput = { players, settings, opening, closing };
    const { plan, minutes, warnings } = planGame(input);
    expectSoundPlan(input, plan);
    expect(warnings.filter((w) => w.code === 'unlisted-spot')).toEqual([]);
    // (Roman, level 3, can't reach Theo's 30 here: he isn't in the starting five and the 10:00 limit caps him.)
    for (const id of ['leo', 'danny', 'judah']) expect(minutes.wayne, id).toBeLessThanOrEqual(minutes[id]);
  });

  it('Leo at level 3 with Danny as a backup cutter: Leo plays the most at the 1, order still holds', () => {
    const players = team(3, [2, 3]);
    const input: PlanInput = { players, settings, opening, closing };
    const { plan, minutes, warnings } = planGame(input);
    expectSoundPlan(input, plan);
    expect(warnings.filter((w) => w.code === 'unlisted-spot')).toEqual([]);
    expectLevelOrder(players, minutes);
    expect(minutes.leo).toBeGreaterThan(minutes.danny);
  });
});
