import { describe, expect, it } from 'vitest';
import { shortNames } from './names';
import type { Player } from './types';

const p = (id: string, name: string, number = '1'): Player => ({ id, name, number, primarySpot: 1, secondarySpots: [] });

describe('shortNames', () => {
  it('uses first names, adding last initials only when first names clash', () => {
    const m = shortNames([p('a', 'Owen Kindberg'), p('b', 'Owen Shrimpton'), p('c', 'Leo Shova'), p('d', 'Theo')]);
    expect([...m.values()]).toEqual(['Owen K', 'Owen S', 'Leo', 'Theo']);
  });

  it('uses more letters, then jersey numbers, when initials still clash', () => {
    expect([...shortNames([p('a', 'Sam Smith'), p('b', 'Sam Snow')]).values()]).toEqual(['Sam Sm', 'Sam Sn']);
    expect([...shortNames([p('a', 'Max Lee', '4'), p('b', 'Max Lee', '9')]).values()]).toEqual(['Max #4', 'Max #9']);
  });
});
