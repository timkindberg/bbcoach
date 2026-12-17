import { describe, expect, it } from 'vitest';
import { pairsOf, partnerOf, setPartner } from './pairs';
import { lineupIds, planGame, validatePlan } from './planner';
import { DEFAULT_SETTINGS, SPOTS, type Player, type Spot } from './types';

const p = (id: string, spots: Spot[], extra: Partial<Player> = {}): Player => ({
  id,
  name: id,
  number: '',
  primarySpot: spots[0],
  secondarySpots: spots.slice(1),
  ...extra,
});

describe('setPartner', () => {
  const base = [p('a', [2]), p('b', [4]), p('c', [3]), p('d', [5])];

  it('links both kids', () => {
    const r = setPartner(base, 'a', 'b');
    expect(r.find((x) => x.id === 'a')!.partner).toBe('b');
    expect(r.find((x) => x.id === 'b')!.partner).toBe('a');
    expect(pairsOf(r).map(([x, y]) => [x.id, y.id])).toEqual([['a', 'b']]);
  });

  it('re-pairing frees the old partners, and null unlinks', () => {
    let r = setPartner(setPartner(base, 'a', 'b'), 'c', 'd');
    r = setPartner(r, 'a', 'c');
    expect(r.map((x) => x.partner ?? null)).toEqual(['c', null, 'a', null]);
    r = setPartner(r, 'c', null);
    expect(r.every((x) => !x.partner)).toBe(true);
  });

  it('ignores a one-way link to a kid paired with someone else', () => {
    const r = [{ ...base[0], partner: 'b' }, { ...base[1], partner: 'c' }, { ...base[2], partner: 'b' }];
    expect(partnerOf(r[0], r)).toBeUndefined();
    expect(partnerOf(r[2], r)?.id).toBe('b');
  });
});

describe('planning with cutter + screener pairs', () => {
  let team: Player[] = [
    p('leo', [1], { core: true }), p('dan', [1], { core: true }),
    p('mil', [2, 3, 4]), p('ari', [2, 3], { core: true, tier: 3 }), p('owe', [2, 3], { core: true, tier: 3 }), p('way', [2, 3], { tier: 1 }),
    p('rom', [4, 5], { core: true, tier: 3 }), p('the', [5, 4], { core: true }), p('shr', [4, 5], { tier: 1 }), p('jud', [4, 5]),
  ];
  const pairs = [['the', 'owe'], ['rom', 'ari'], ['mil', 'jud'], ['shr', 'way']];
  for (const [a, b] of pairs) team = setPartner(team, a, b);
  const closing = { 1: 'leo', 2: 'ari', 3: 'owe', 4: 'rom', 5: 'the' };
  const settings = { ...DEFAULT_SETTINGS, shiftsPerHalf: 4, minCore: 2, maxSitMinutes: 5, maxPlayMinutes: 10 };
  const res = planGame({ players: team, settings, closing });
  const on = (s: number) => lineupIds(res.plan.shifts[s].lineup);

  it('keeps every pair on and off the court together', () => {
    res.plan.shifts.forEach((_, s) => {
      for (const [a, b] of pairs) expect(on(s).includes(a), `${a}+${b} shift ${s}`).toBe(on(s).includes(b));
    });
    expect(res.warnings.filter((w) => w.code === 'pair-split')).toEqual([]);
  });

  it('still closes with the closing five and gets everyone the minimum', () => {
    expect(on(res.plan.shifts.length - 1).sort()).toEqual(['ari', 'leo', 'owe', 'rom', 'the']);
    for (const pl of team) expect(res.minutes[pl.id], pl.id).toBeGreaterThanOrEqual(10);
  });

  it('never puts the two weaker pairs on court together', () => {
    res.plan.shifts.forEach((_, s) => expect(on(s).includes('jud') && on(s).includes('shr'), `shift ${s}`).toBe(false));
  });

  it('has no weaker pairs when no levels are set', () => {
    const flat = team.map(({ tier: _t, ...rest }) => rest);
    const r = planGame({ players: flat, settings, closing });
    expect(r.warnings.filter((w) => w.code === 'pair-split')).toEqual([]);
  });

  it('puts a pair on the same side of the set (2 with 4, 3 with 5)', () => {
    for (const shift of res.plan.shifts) {
      for (const [a, b] of pairs) {
        const sa = SPOTS.find((x) => shift.lineup[x] === a);
        const sb = SPOTS.find((x) => shift.lineup[x] === b);
        if (!sa || !sb) continue;
        expect([sa, sb].sort().join(), `${a}+${b}`).toMatch(/^(2,4|3,5)$/);
      }
    }
  });

  it('warns when a hand-edited plan splits a pair', () => {
    const plan = { shifts: res.plan.shifts.map((s) => ({ ...s, lineup: { ...s.lineup } })) };
    plan.shifts[0].lineup = { 1: 'dan', 2: 'ari', 3: 'owe', 4: 'jud', 5: 'the' };
    const { warnings } = validatePlan({ players: team, settings, closing }, plan);
    expect(warnings.filter((w) => w.code === 'pair-split').map((w) => w.message)).toContain('H1 0:00: ari plays without partner rom.');
  });
});
