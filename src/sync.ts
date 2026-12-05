import { useEffect, useRef } from 'react';
import { emptyDoc, mergeDocs, type SharedDoc } from './domain/shared';
import { applyShared, useStore, type AppState } from './store';

async function call(path: string, body: unknown, code?: string): Promise<{ doc: SharedDoc; code?: string }> {
  const res = await fetch(path, {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...(code ? { 'x-team-code': code } : {}) },
    body: JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error ?? `Sync failed (${res.status}).`);
  return data;
}

export async function createTeam(doc: SharedDoc) {
  return call('/api/team/create', { doc });
}

/** Join an existing team: this phone's team data is replaced by the shared one. */
export async function joinTeam(code: string) {
  return call('/api/team/sync', { doc: emptyDoc() }, code);
}

/** Merge a server response with edits made while the request was in flight. */
function absorb(s: AppState, serverDoc: SharedDoc, now: number): AppState {
  const merged = mergeDocs(serverDoc, s.shared);
  return { ...applyShared(s, merged), team: { ...s.team, lastSync: now, error: null } };
}

/** Keeps the shared team in sync in the background. Never blocks anything when offline. */
export function useTeamSync() {
  const { state, set } = useStore();
  const code = state.team.code;
  const inFlight = useRef(false);
  const sentShared = useRef<SharedDoc | null>(null);
  const latest = useRef(state);
  latest.current = state;

  const syncNow = useRef(async () => {});
  syncNow.current = async () => {
    const s = latest.current;
    if (!s.team.code || inFlight.current || !navigator.onLine) return;
    inFlight.current = true;
    const sending = s.shared;
    try {
      const { doc } = await call('/api/team/sync', { doc: sending }, s.team.code);
      sentShared.current = doc;
      set((cur) => (cur.team.code === s.team.code ? absorb(cur, doc, Date.now()) : cur));
    } catch (e) {
      set((cur) => ({ ...cur, team: { ...cur.team, error: (e as Error).message } }));
    } finally {
      inFlight.current = false;
    }
  };

  // Sync on start, when the connection comes back, when the app comes to the front, and every minute.
  useEffect(() => {
    if (!code) return;
    const run = () => void syncNow.current();
    run();
    const onVisible = () => document.visibilityState === 'visible' && run();
    window.addEventListener('online', run);
    document.addEventListener('visibilitychange', onVisible);
    const t = setInterval(run, 60_000);
    return () => {
      window.removeEventListener('online', run);
      document.removeEventListener('visibilitychange', onVisible);
      clearInterval(t);
    };
  }, [code]);

  // Push local edits shortly after they happen.
  useEffect(() => {
    if (!code || JSON.stringify(state.shared) === JSON.stringify(sentShared.current)) return;
    const t = setTimeout(() => void syncNow.current(), 1500);
    return () => clearTimeout(t);
  }, [code, state.shared]);

  return () => syncNow.current();
}
