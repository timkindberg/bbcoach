import { describe, expect, it } from 'vitest';
import { decodeTeamLink, encodeTeamLink, exportTeam, formatTeamText, importTeam, parseTeamFile, type TeamFile } from './teamFile';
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
