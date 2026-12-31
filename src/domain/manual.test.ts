import { describe, expect, it } from 'vitest';
import { applyLineup, newGame, playedMs, pregameInput, resumePlan, toggleClock, type Game } from './game';
import { manualStartingFive, suggestSubs } from './manual';
import { lineupIds, planGame, validatePlan } from './planner';
import { DEFAULT_SETTINGS, type Lineup, type Player, type Spot } from './types';

const S = DEFAULT_SETTINGS;
const MIN = 60000;
const mk = (id: string, a: Spot, b: Spot[] = []): Player => ({ id, name: id, number: '1', primarySpot: a, secondarySpots: b });
// pg = point guard; c* = cutters (2/3); s* = screeners (4/5); "flex" plays cutter and the 1.
const roster = [
  mk('pg', 1), mk('flex', 2, [3, 1]), mk('c1', 2, [3]), mk('c2', 3, [2]), mk('c3', 2, [3]),
  mk('s1', 4, [5]), mk('s2', 5, [4]), mk('s3', 4, [5]),
];

function onCourt(court: Lineup, now = 0): Game {
  const g = newGame(roster, S, 0);
  return toggleClock({ ...g, phase: 'live', manual: true, court }, now);
}

const base: Lineup = { 1: 'pg', 2: 'c1', 3: 'c2', 4: 's1', 5: 's2' };

describe('manual subs', () => {
  it('replaces a tired kid like for like', () => {
    const g = onCourt(base);
    const [best] = suggestSubs(g, roster, { outs: ['c1'], ins: [] }, 5 * MIN);
    expect(best.court[2] === 'c3' || best.court[2] === 'flex').toBe(true);
    expect(best.moves).toEqual([]);
    expect(best.subs).toEqual([{ in: best.court[2], out: 'c1', spot: 2 }]);
  });

  it('keeps a 1 on court by sliding a cutter over when the point guard sits', () => {
    const g = onCourt({ 1: 'pg', 2: 'flex', 3: 'c2', 4: 's1', 5: 's2' });
    const [best] = suggestSubs(g, roster, { outs: ['pg'], ins: [] }, 5 * MIN);
    expect(best.court[1]).toBe('flex');
    expect(best.noPoint).toBe(false);
    expect(best.moves).toEqual([{ id: 'flex', from: 2, to: 1 }]);
  });

  it('two off, two on, with a spot switch', () => {
    const g = onCourt({ 1: 'pg', 2: 'flex', 3: 'c2', 4: 's1', 5: 's2' });
    const [best] = suggestSubs(g, roster, { outs: ['pg', 's1'], ins: [] }, 5 * MIN);
    expect(best.court[1]).toBe('flex');
    expect(lineupIds(best.court)).toContain('s3');
    expect(best.subs.filter((s) => s.in)).toHaveLength(2);
    expect(best.offRole).toEqual([]);
  });

  it('picks who comes off when the coach only taps a bench kid', () => {
    let g = onCourt(base);
    g = applyLineup(g, base, 6 * MIN); // nothing changes; everyone on 6 minutes
    g = applyLineup(g, { ...base, 4: 's3' }, 6 * MIN); // s3 just came on
    const [best] = suggestSubs(g, roster, { outs: [], ins: ['s1'] }, 7 * MIN);
    expect(best.court[4] === 's1' || best.court[5] === 's1').toBe(true);
    // s2 has been on longest of the screeners, so s2 comes off rather than s3.
    expect(lineupIds(best.court)).not.toContain('s2');
  });

  it('prefers the kid with the fewest minutes', () => {
    let g = onCourt({ 1: 'pg', 2: 'c3', 3: 'c2', 4: 's1', 5: 's2' });
    g = applyLineup(g, base, 8 * MIN); // c3 played 8 min, c1 none
    const [best] = suggestSubs(g, roster, { outs: ['c2'], ins: [] }, 10 * MIN);
    expect(best.court[3]).not.toBe('c3');
  });

  it('applies the new five and tracks minutes', () => {
    let g = onCourt(base);
    const [best] = suggestSubs(g, roster, { outs: ['c1'], ins: [] }, 5 * MIN);
    g = applyLineup(g, best.court, 5 * MIN);
    expect(playedMs(g, 'c1', 9 * MIN)).toBe(5 * MIN);
    expect(playedMs(g, best.court[2]!, 9 * MIN)).toBe(4 * MIN);
  });

  it('builds a starting five with a 1 and kids in their roles', () => {
    const g = newGame(roster, S, 0);
    const five = manualStartingFive(g, roster, { 4: 's3' });
    expect(five[4]).toBe('s3');
    expect(five[1] === 'pg' || five[1] === 'flex').toBe(true);
    expect(lineupIds(five)).toHaveLength(5);
  });

  it('can switch to a plan mid-game with no plan made', () => {
    const g = onCourt(base);
    const { game } = resumePlan(roster, g, S, 7 * MIN);
    expect(game.manual).toBeUndefined();
    expect(game.plan?.shifts.length).toBeGreaterThan(1);
    expect(game.plan!.shifts[game.appliedShift].lineup).toEqual(base);
    // The plan starts now: no empty shifts for the time played by hand, and it knows the minutes so far.
    expect(game.plan!.shifts[0].startMin).toBe(7);
    expect(game.plan!.shifts.every((s) => lineupIds(s.lineup).length === 5)).toBe(true);
    expect(game.plan!.base?.minutes.pg).toBe(7);
  });

  it('cuts a long shift so the plan can sub before it ends', () => {
    const settings = { ...S, shiftsByHalf: [2, 4] }; // 10-minute shifts in the 1st half
    const g = onCourt(base);
    const { game } = resumePlan(roster, g, settings, 12 * MIN);
    const [now, next] = game.plan!.shifts;
    expect([now.startMin, now.durationMin]).toEqual([12, 3]);
    expect([next.startMin, next.durationMin, next.half]).toEqual([15, 5, 0]);
  });

  it('checks a plan made mid-game against the minutes played by hand', () => {
    let g = onCourt(base);
    ({ game: g } = resumePlan(roster, g, S, 12 * MIN));
    const v = validatePlan(pregameInput(roster, g, S), g.plan!);
    expect(v.minutes.pg).toBeGreaterThanOrEqual(12);
    expect(v.warnings.filter((w) => w.code === 'short-handed' || w.code === 'no-spot1')).toEqual([]);
  });

  it('a plan made mid-game counts how long kids have already been on', () => {
    const settings = { ...S, halfMinutes: 20, shiftsPerHalf: 4, maxPlayMinutes: 8 };
    // Six kids who can all play everywhere; one must sit the next shift.
    const all = (id: string) => mk(id, 1, [2, 3, 4, 5]);
    const six = ['a', 'b', 'c', 'd', 'e', 'f'].map(all);
    const slots = [{ half: 0, startMin: 10, durationMin: 5 }, { half: 0, startMin: 15, durationMin: 5 }];
    for (const tired of ['a', 'd', 'f']) {
      const initialOnMinutes = Object.fromEntries(six.map((p) => [p.id, p.id === tired ? 9 : 0]));
      const { plan } = planGame({ players: six, settings, shifts: slots, initialOnMinutes });
      expect(lineupIds(plan.shifts[0].lineup)).not.toContain(tired);
    }
  });

  it('a re-plan passes each kid\'s current stretch to the planner', () => {
    const settings = { ...S, halfMinutes: 20, shiftsPerHalf: 4, maxPlayMinutes: 8 };
    let g = onCourt(base);
    g = applyLineup(g, { ...base, 4: 's3' }, 9 * MIN); // s3 just came on for s1
    const { game } = resumePlan(roster, g, settings, 10 * MIN);
    const next = lineupIds(game.plan!.shifts[game.appliedShift + 1].lineup);
    // s3 has been on 1 minute and stays; the kids on for 10 straight minutes are the ones who sit.
    expect(next).toContain('s3');
  });
});
