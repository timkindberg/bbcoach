import { createClient } from '@libsql/client';
import { beforeEach, describe, expect, it } from 'vitest';
import { emptyDoc, rosterOf, stampChanges } from '../domain/shared';
import { DEFAULT_SETTINGS } from '../domain/types';
import { handleCreate, handleSync, hashCode, resetSchemaCache } from './teamApi';

const doc = (names: string[], t: number) =>
  stampChanges(
    emptyDoc(),
    {
      roster: names.map((n) => ({ id: n, name: n, number: '', primarySpot: 1 as const, secondarySpots: [] })),
      opening: null, closing: null, settings: DEFAULT_SETTINGS, past: [],
    },
    t,
  );
const post = (path: string, body: unknown, code?: string) =>
  new Request(`http://x${path}`, {
    method: 'POST',
    body: JSON.stringify(body),
    headers: code ? { 'x-team-code': code } : {},
  });

describe('team API', () => {
  let db: ReturnType<typeof createClient>;
  beforeEach(() => {
    resetSchemaCache();
    db = createClient({ url: ':memory:' });
  });

  it('creates a team and returns a readable code', async () => {
    const res = await handleCreate(post('/api/team/create', { doc: doc(['Ann'], 1) }), db);
    expect(res.status).toBe(200);
    const { code } = await res.json();
    expect(code).toMatch(/^[A-Z2-9]{5}-[A-Z2-9]{5}$/);
    const stored = await db.execute('SELECT code_hash FROM teams');
    expect(stored.rows[0].code_hash).toBe(await hashCode(code));
    expect(JSON.stringify(stored.rows)).not.toContain(code);
  });

  it('merges syncs from two phones and returns the merged team', async () => {
    const { code } = await (await handleCreate(post('/c', { doc: doc(['Ann'], 1) }), db)).json();
    const r1 = await (await handleSync(post('/s', { doc: doc(['Bo'], 2) }, code), db)).json();
    expect(rosterOf(r1.doc).map((p) => p.name).sort()).toEqual(['Ann', 'Bo']);
    // Join from a new phone with nothing local; lowercase and no dash still works.
    const r2 = await (await handleSync(post('/s', {}, code.toLowerCase().replace('-', '')), db)).json();
    expect(rosterOf(r2.doc)).toHaveLength(2);
  });

  it('rejects unknown codes, bad data and missing config', async () => {
    expect((await handleSync(post('/s', {}, 'ABCDE-FGHJK'), db)).status).toBe(404);
    expect((await handleSync(post('/s', {}, 'short'), db)).status).toBe(400);
    expect((await handleCreate(post('/c', { doc: { players: 'x' } }), db)).status).toBe(400);
    expect((await handleSync(post('/s', {}, 'ABCDE-FGHJK'), null)).status).toBe(503);
  });
});
