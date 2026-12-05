import { describe, expect, it } from 'vitest';
import { emptyDoc, isSharedDoc, mergeDocs, rosterOf, stampChanges } from './shared';
import { DEFAULT_SETTINGS, type Player } from './types';

const p = (id: string, name: string): Player => ({ id, name, number: '1', primarySpot: 1, secondarySpots: [] });
const local = (roster: Player[], extra: Partial<Parameters<typeof stampChanges>[1]> = {}) => ({
  roster, opening: null, closing: null, settings: DEFAULT_SETTINGS, past: [], ...extra,
});

describe('shared team doc', () => {
  it('stamps only what changed', () => {
    const d1 = stampChanges(emptyDoc(), local([p('a', 'Ann')]), 100);
    expect(d1.players.a).toEqual({ v: p('a', 'Ann'), t: 100 });
    expect(d1.settings.t).toBe(100);
    const d2 = stampChanges(d1, local([p('a', 'Ann')]), 200);
    expect(d2).toBe(d1);
    const d3 = stampChanges(d1, local([]), 300);
    expect(d3.players.a).toEqual({ v: null, t: 300 });
  });

  it('merges edits from two phones: newest wins per player, both additions kept', () => {
    const base = stampChanges(emptyDoc(), local([p('a', 'Ann'), p('b', 'Bo')]), 100);
    const phone1 = stampChanges(base, local([p('a', 'Annie'), p('b', 'Bo')]), 200);
    const phone2 = stampChanges(base, local([p('a', 'Ann'), p('b', 'Bobby'), p('c', 'Cy')]), 300);
    const merged = mergeDocs(phone1, phone2);
    expect(rosterOf(merged).map((x) => x.name).sort()).toEqual(['Annie', 'Bobby', 'Cy']);
    expect(mergeDocs(phone2, phone1)).toEqual(merged);
  });

  it('a later delete beats an earlier edit, a later edit beats an earlier delete', () => {
    const base = stampChanges(emptyDoc(), local([p('a', 'Ann')]), 100);
    const edited = stampChanges(base, local([p('a', 'Annie')]), 200);
    const deleted = stampChanges(base, local([]), 300);
    expect(rosterOf(mergeDocs(edited, deleted))).toEqual([]);
    const reEdited = stampChanges(base, local([p('a', 'Anna')]), 400);
    expect(rosterOf(mergeDocs(deleted, reEdited))[0].name).toBe('Anna');
  });

  it('combines past games and lineups', () => {
    const g = (id: string) => ({ id, date: 1, opponent: '', rows: [] });
    const a = stampChanges(emptyDoc(), local([], { past: [g('g1')], closing: { 1: 'a' } }), 100);
    const b = stampChanges(emptyDoc(), local([], { past: [g('g2')] }), 200);
    const m = mergeDocs(a, b);
    expect(Object.keys(m.past).sort()).toEqual(['g1', 'g2']);
    expect(m.closing.v).toEqual({ 1: 'a' });
  });

  it('validates network input', () => {
    expect(isSharedDoc(emptyDoc())).toBe(true);
    expect(isSharedDoc({ players: [] })).toBe(false);
    expect(isSharedDoc(null)).toBe(false);
  });
});
