import { describe, expect, it } from 'vitest';
import { decodeTeamLink, encodeTeamLink, exportTeam, formatTeamText, importTeam, parseTeamFile, remapIds, type TeamFile } from './teamFile';
import type { Player } from './types';

let n = 0;
const id = () => `id${++n}`;

const file: TeamFile = {
  players: [
    { name: 'Zoë Park', number: '3', spots: [1] },
    { name: 'Max Ruiz', number: '8', spots: [2, 3, 4] },
    { name: 'Ida Long', number: '12', spots: [5, 4] },
  ],
  closing: { '1': 'Zoë Park', '2': 'Max Ruiz', '5': 'ida long' },
};

describe('team import/export', () => {
  it('imports players with primary = first spot and resolves the closing lineup by name', () => {
    const res = importTeam([], parseTeamFile(JSON.stringify(file)), id);
    expect(res.added).toBe(3);
    const max = res.roster.find((p) => p.name === 'Max Ruiz')!;
    expect(max.primarySpot).toBe(2);
    expect(max.secondarySpots).toEqual([3, 4]);
    const ida = res.roster.find((p) => p.name === 'Ida Long')!;
    expect(res.closing).toEqual({ 1: res.roster[0].id, 2: max.id, 3: null, 4: null, 5: ida.id });
  });

  it('updates existing players by name instead of duplicating them', () => {
    const existing: Player[] = [{ id: 'keep', name: 'max ruiz', number: '0', primarySpot: 5, secondarySpots: [] }];
    const res = importTeam(existing, file, id);
    expect(res.updated).toBe(1);
    expect(res.roster.find((p) => p.id === 'keep')!.primarySpot).toBe(2);
    expect(res.roster).toHaveLength(3);
  });

  it('round-trips through a link, including non-ASCII names', () => {
    const { roster, closing } = importTeam([], file, id);
    const out = exportTeam(roster, closing);
    const back = parseTeamFile(decodeTeamLink(encodeTeamLink(out)));
    expect(back.players.map((p) => p.name)).toEqual(['Zoë Park', 'Max Ruiz', 'Ida Long']);
    expect(back.closing).toEqual({ '1': 'Zoë Park', '2': 'Max Ruiz', '5': 'Ida Long' });
    expect(encodeTeamLink(out)).toMatch(/^[A-Za-z0-9_-]+$/);
  });

  it('rejects bad input with a readable message', () => {
    expect(() => parseTeamFile('hello')).toThrow(/Line 1/);
    expect(() => parseTeamFile('{"players":')).toThrow(/cut off/);
    expect(() => parseTeamFile('{"players":[{"name":"A","spots":[7]}]}')).toThrow(/spot/);
  });
});

describe('plain-text team format', () => {
  const text = `
#22 Leo Park: 1
#20 Dan Cole: 1
#42 Ari Fox: 2, 3, 4 (tier 3)
#24 Owen King: 3/2/4
#50 Owen Shaw: 4 3
Wes Kerr: 3
Start: 1 Dan, 2 Ari, 3 Owen K, 4 Owen S, 5 Wes
Close: 1 Leo, 2 Ari Fox, 3 Owen King
`;

  it('parses players, spots in order, tiers, and lineups with short names', () => {
    const file = parseTeamFile(text);
    expect(file.players).toHaveLength(6);
    expect(file.players[2]).toEqual({ name: 'Ari Fox', number: '42', spots: [2, 3, 4], tier: 3 });
    expect(file.players[3].spots).toEqual([3, 2, 4]);
    expect(file.players[5]).toEqual({ name: 'Wes Kerr', number: '', spots: [3] });
    const res = importTeam([], file, id);
    const by = (n: string) => res.roster.find((p) => p.name === n)!.id;
    expect(res.opening).toEqual({ 1: by('Dan Cole'), 2: by('Ari Fox'), 3: by('Owen King'), 4: by('Owen Shaw'), 5: by('Wes Kerr') });
    expect(res.closing?.[1]).toBe(by('Leo Park'));
  });

  it('leaves an ambiguous short name empty instead of guessing', () => {
    const res = importTeam([], parseTeamFile('#1 Owen King: 3\n#2 Owen Shaw: 4\nClose: 3 Owen'), id);
    expect(res.closing?.[3]).toBeNull();
  });

  it('round-trips through formatTeamText', () => {
    const file = parseTeamFile(text);
    expect(parseTeamFile(formatTeamText(file))).toEqual(file);
  });

  it('points at the bad line', () => {
    expect(() => parseTeamFile('#22 Leo Park: 1\nLeo is great')).toThrow(/Line 2/);
  });

  it('accepts roles instead of spot numbers', () => {
    const file = parseTeamFile('#40 Miles: 1, cutter\n#42 Ari: Cutter (tier 3)\nTheo: screener\n#20 Danny: scr, 1');
    expect(file.players.map((p) => p.spots)).toEqual([[1, 2, 3], [2, 3], [4, 5], [4, 5, 1]]);
    expect(file.players[1].tier).toBe(3);
    expect(file.players[2].name).toBe('Theo');
  });
});

describe('core players in the team text', () => {
  it('reads "(core)" or ", core" and writes it back', () => {
    const f = parseTeamFile('#22 Leo: 1 (core)\n#42 Ari: cutter, core\n#45 Wayne: cutter\n#24 Owen K: cutter (tier 3) (core)');
    expect(f.players.map((p) => [p.name, p.spots, !!p.core, p.tier])).toEqual([
      ['Leo', [1], true, undefined],
      ['Ari', [2, 3], true, undefined],
      ['Wayne', [2, 3], false, undefined],
      ['Owen K', [2, 3], true, 3],
    ]);
    const { roster } = importTeam([], f, (() => { let i = 0; return () => `id${i++}`; })());
    expect(roster.map((p) => !!p.core)).toEqual([true, true, false, true]);
    expect(formatTeamText(exportTeam(roster, null))).toContain('#22 Leo: 1 (core)');
    expect(formatTeamText(exportTeam(roster, null))).toContain('#45 Wayne: 2, 3\n');
  });
});

describe('re-importing a team', () => {
  const p = (id: string, name: string, number: string): Player => ({ id, name, number, primarySpot: 2, secondarySpots: [] });

  it('matches names that differ only by invisible or non-breaking spaces', () => {
    const roster = [p('a', 'Leo Shova', '22'), p('b', 'Owen Kindberg', '24')];
    const res = importTeam(roster, parseTeamFile('#22 Leo Shova: 1 (core)\n#24 Owen​  Kindberg: cutter'), id);
    expect(res.added).toBe(0);
    expect(res.roster.map((x) => x.id)).toEqual(['a', 'b']);
    expect(res.roster[0]).toMatchObject({ name: 'Leo Shova', primarySpot: 1, core: true });
    expect(res.roster[1].name).toBe('Owen Kindberg');
  });

  it('matches by jersey number and first name, or a first-name-only player', () => {
    const roster = [p('a', 'Leo S', '22'), p('b', 'Theo', '5')];
    const res = importTeam(roster, parseTeamFile('#22 Leo Shova: 1\n#5 Theo Socrates: 5'), id);
    expect(res.added).toBe(0);
    expect(res.roster.map((x) => x.name)).toEqual(['Leo Shova', 'Theo Socrates']);
  });

  it('does not guess between two players with the same first name', () => {
    const roster = [p('a', 'Owen', '24'), p('b', 'Owen', '50')];
    const res = importTeam(roster, parseTeamFile('#24 Owen Kindberg: cutter\n#50 Owen Shrimpton: screener'), id);
    // number + first name picks each one
    expect(res.added).toBe(0);
    expect(res.roster.find((x) => x.id === 'b')!.name).toBe('Owen Shrimpton');
  });

  it('folds players already listed twice into one and reports the merge', () => {
    const roster = [p('a', 'Leo Shova', '22'), p('b', 'Ari', '42'), p('a2', 'Leo Shova', '22')];
    const res = importTeam(roster, parseTeamFile('#22 Leo Shova: 1\n#42 Ari: cutter\nClose: 1 Leo Shova, 2 Ari'), id);
    expect(res.roster.map((x) => x.id)).toEqual(['a', 'b']);
    expect(res.merged).toEqual({ a2: 'a' });
    expect(res.closing).toMatchObject({ 1: 'a', 2: 'b' });
  });

  it('remaps ids in plans and lineups after a merge', () => {
    const plan = { attendance: { a2: 'present', b: 'absent' }, shifts: [{ 1: 'a2', 2: 'b' }], name: 'a2 plan' };
    expect(remapIds(plan, { a2: 'a' })).toEqual({ attendance: { a: 'present', b: 'absent' }, shifts: [{ 1: 'a', 2: 'b' }], name: 'a2 plan' });
    expect(remapIds(null, { a2: 'a' })).toBeNull();
  });

  it('importing the same text twice never duplicates', () => {
    const text = '#22 Leo Shova: 1 (core)\n#20 Danny Clemandot: 1 (core)\n#50 Owen Shrimpton: screener';
    const once = importTeam([], parseTeamFile(text), id);
    const twice = importTeam(once.roster, parseTeamFile(text), id);
    expect(twice.roster).toHaveLength(3);
    expect(twice.added).toBe(0);
  });
});

describe('cutter + screener pairs in team text', () => {
  const text = [
    '#5 Theo Socrates: 5, 4',
    '#24 Owen Kindberg: cutter',
    '#12 Roman Rosfeld: 4, 5',
    '#42 Ari Proctor: cutter',
    'Pair: Theo + Owen',
    'Pairs: Roman Rosfeld + Ari',
  ].join('\n');

  it('parses Pair lines', () => {
    expect(parseTeamFile(text).pairs).toEqual([
      ['Theo', 'Owen'],
      ['Roman Rosfeld', 'Ari'],
    ]);
  });

  it('links the kids on import and writes the pairs back out', () => {
    let n = 0;
    const res = importTeam([], parseTeamFile(text), () => `id${n++}`);
    const by = (name: string) => res.roster.find((p) => p.name.startsWith(name))!;
    expect(by('Theo').partner).toBe(by('Owen').id);
    expect(by('Ari').partner).toBe(by('Roman').id);
    const out = formatTeamText(exportTeam(res.roster, null));
    expect(out).toContain('Pair: Theo Socrates + Owen Kindberg');
    expect(out).toContain('Pair: Roman Rosfeld + Ari Proctor');
  });

  it('re-importing text without Pair lines clears the pairs', () => {
    let n = 0;
    const first = importTeam([], parseTeamFile(text), () => `id${n++}`);
    const again = importTeam(first.roster, parseTeamFile(text.split('\n').slice(0, 4).join('\n')), () => `id${n++}`);
    expect(again.roster.every((p) => !p.partner)).toBe(true);
  });

  it('says which name in a pair it could not find', () => {
    expect(() => importTeam([], parseTeamFile(text + '\nPair: Zed + Ari'), () => 'x' + Math.random())).toThrow('no player called "Zed"');
  });
});
