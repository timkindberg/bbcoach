import type { Client } from '@libsql/client';
import { emptyDoc, isSharedDoc, mergeDocs, type SharedDoc } from '../domain/shared.js';

const MAX_BYTES = 512 * 1024;
const ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; // no 0/O, 1/I/L

let schemaReady: Promise<unknown> | null = null;
export function ensureSchema(db: Client) {
  schemaReady ??= db.execute(
    `CREATE TABLE IF NOT EXISTS teams (
      code_hash TEXT PRIMARY KEY,
      doc TEXT NOT NULL,
      version INTEGER NOT NULL,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    )`,
  );
  return schemaReady;
}

/** For tests that use a fresh database each time. */
export function resetSchemaCache() {
  schemaReady = null;
}

export function newCode(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(10));
  const chars = Array.from(bytes, (b) => ALPHABET[b % ALPHABET.length]).join('');
  return `${chars.slice(0, 5)}-${chars.slice(5)}`;
}

export function normalizeCode(code: string): string {
  return code.toUpperCase().replace(/[^A-Z0-9]/g, '');
}

/** Only a hash of the code is stored, so the database alone can't be used to join a team. */
export async function hashCode(code: string): Promise<string> {
  const data = new TextEncoder().encode(`bbcoach:${normalizeCode(code)}`);
  const digest = await crypto.subtle.digest('SHA-256', data);
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
}

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json', 'cache-control': 'no-store' },
  });
}

async function readDoc(req: Request): Promise<SharedDoc | Response> {
  const text = await req.text();
  if (text.length > MAX_BYTES) return json({ error: 'Team data is too large.' }, 413);
  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    return json({ error: 'Bad request.' }, 400);
  }
  const doc = (body as { doc?: unknown })?.doc ?? emptyDoc();
  if (!isSharedDoc(doc)) return json({ error: 'Bad team data.' }, 400);
  return doc;
}

/** POST /api/team/create  { doc } -> { code, doc } */
export function handleCreate(req: Request, db: Client | null): Promise<Response> {
  return guard(() => create(req, db));
}

async function create(req: Request, db: Client | null): Promise<Response> {
  if (!db) return notConfigured();
  if (req.method !== 'POST') return json({ error: 'Method not allowed.' }, 405);
  const doc = await readDoc(req);
  if (doc instanceof Response) return doc;
  await ensureSchema(db);
  for (let i = 0; i < 5; i++) {
    const code = newCode();
    const now = Date.now();
    const res = await db.execute({
      sql: 'INSERT OR IGNORE INTO teams (code_hash, doc, version, created_at, updated_at) VALUES (?, ?, 1, ?, ?)',
      args: [await hashCode(code), JSON.stringify(doc), now, now],
    });
    if (res.rowsAffected === 1) return json({ code, doc });
  }
  return json({ error: 'Could not create a team code. Try again.' }, 500);
}

/** POST /api/team/sync  header x-team-code, { doc } -> { doc } (merged) */
export function handleSync(req: Request, db: Client | null): Promise<Response> {
  return guard(() => sync(req, db));
}

async function sync(req: Request, db: Client | null): Promise<Response> {
  if (!db) return notConfigured();
  if (req.method !== 'POST') return json({ error: 'Method not allowed.' }, 405);
  const code = req.headers.get('x-team-code') ?? '';
  if (normalizeCode(code).length !== 10) return json({ error: 'That team code is not valid.' }, 400);
  const client = await readDoc(req);
  if (client instanceof Response) return client;
  await ensureSchema(db);
  const key = await hashCode(code);
  // Optimistic concurrency: retry if another phone wrote between our read and write.
  for (let i = 0; i < 5; i++) {
    const row = (await db.execute({ sql: 'SELECT doc, version FROM teams WHERE code_hash = ?', args: [key] })).rows[0];
    if (!row) return json({ error: 'No team with that code.' }, 404);
    const server = JSON.parse(String(row.doc)) as SharedDoc;
    const merged = mergeDocs(server, client);
    const text = JSON.stringify(merged);
    if (text === JSON.stringify(server)) return json({ doc: server });
    const res = await db.execute({
      sql: 'UPDATE teams SET doc = ?, version = version + 1, updated_at = ? WHERE code_hash = ? AND version = ?',
      args: [text, Date.now(), key, Number(row.version)],
    });
    if (res.rowsAffected === 1) return json({ doc: merged });
  }
  return json({ error: 'The team is busy. Try again.' }, 409);
}

async function guard(fn: () => Promise<Response>): Promise<Response> {
  try {
    return await fn();
  } catch (e) {
    schemaReady = null; // retry schema setup next time
    console.error('team api error', e);
    return json({ error: `Server error: ${(e as Error)?.message ?? 'unknown'}` }, 500);
  }
}

function notConfigured() {
  return json({ error: 'Sharing is not set up on this server yet.' }, 503);
}
