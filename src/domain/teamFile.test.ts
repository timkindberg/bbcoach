import { describe, expect, it } from 'vitest';
import { decodeTeamLink, encodeTeamLink, exportTeam, importTeam, parseTeamFile, type TeamFile } from './teamFile';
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
    expect(() => parseTeamFile('hello')).toThrow(/team file/);
    expect(() => parseTeamFile('{"players":[{"name":"A","spots":[7]}]}')).toThrow(/spot/);
  });
});
