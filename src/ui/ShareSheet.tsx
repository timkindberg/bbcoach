import { useState } from 'react';
import { emptyDoc } from '../domain/shared';
import { applyShared, useStore } from '../store';
import { createTeam, joinTeam } from '../sync';
import { Sheet } from './common';

function ago(t: number | null) {
  if (!t) return 'not yet';
  const s = Math.round((Date.now() - t) / 1000);
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.round(s / 60)} min ago`;
  return new Date(t).toLocaleString([], { weekday: 'short', hour: 'numeric', minute: '2-digit' });
}

export function ShareSheet(props: { onClose: () => void; syncNow: () => Promise<void> }) {
  const { state, set } = useStore();
  const { team } = state;
  const [joinCode, setJoinCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<'join' | 'leave' | null>(null);
  const [copied, setCopied] = useState(false);

  const run = async (fn: () => Promise<void>) => {
    setErr(null);
    if (!navigator.onLine) return setErr("You're offline. Try again when you have a connection.");
    setBusy(true);
    try {
      await fn();
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const share = () =>
    run(async () => {
      const { code } = await createTeam(state.shared);
      set((s) => ({ ...s, team: { code: code!, lastSync: Date.now(), error: null } }));
    });

  const join = () =>
    run(async () => {
      const code = joinCode.trim().toUpperCase();
      const { doc } = await joinTeam(code);
      set((s) => ({
        ...applyShared({ ...s, roster: [], shared: emptyDoc() }, doc),
        team: { code, lastSync: Date.now(), error: null },
      }));
      setConfirm(null);
    });

  if (team.code) {
    const offline = !navigator.onLine;
    return (
      <Sheet title="Shared team" onClose={props.onClose}>
        <div className="form">
          <p className="hint">Anyone with this code can see and edit the roster, lineups and rules. Only give it to coaches.</p>
          <div className="team-code">{team.code}</div>
          <button
            className="btn ghost"
            onClick={async () => {
              await navigator.clipboard?.writeText(team.code!).catch(() => {});
              setCopied(true);
            }}
          >
            {copied ? 'Copied' : 'Copy code'}
          </button>
          <p className={`banner ${team.error ? 'warn' : ''}`}>
            {offline
              ? `Offline. Changes stay on this phone and sync when you're back online. Last synced ${ago(team.lastSync)}.`
              : team.error
                ? `Couldn't sync: ${team.error}`
                : `Synced ${ago(team.lastSync)}.`}
          </p>
          <button className="btn" disabled={busy || offline} onClick={() => run(props.syncNow)}>
            Sync now
          </button>
          <p className="hint">Live games stay on this phone. Finished game summaries are shared.</p>
          {confirm === 'leave' ? (
            <button
              className="btn danger"
              onClick={() => {
                set((s) => ({ ...s, team: { code: null, lastSync: null, error: null } }));
                setConfirm(null);
              }}
            >
              Tap again: stop syncing (keeps the team on this phone)
            </button>
          ) : (
            <button className="btn ghost" onClick={() => setConfirm('leave')}>
              Stop sharing on this phone
            </button>
          )}
          {err && <p className="banner warn">{err}</p>}
        </div>
      </Sheet>
    );
  }

  return (
    <Sheet title="Share team" onClose={props.onClose}>
      <div className="form">
        <p className="hint">
          Share your roster, lineups and rules with another coach. Each phone keeps working offline and syncs when it has a
          connection.
        </p>
        <button className="btn big" disabled={busy || !state.roster.length} onClick={share}>
          Share this team
        </button>
        <h2>Join a team</h2>
        <label>
          Team code
          <input
            value={joinCode}
            onChange={(e) => setJoinCode(e.target.value)}
            placeholder="ABCDE-FGHJK"
            autoCapitalize="characters"
            autoCorrect="off"
            spellCheck={false}
          />
        </label>
        {confirm === 'join' ? (
          <button className="btn danger" disabled={busy} onClick={join}>
            Tap again: replace this phone's team with the shared one
          </button>
        ) : (
          <button
            className="btn"
            disabled={busy || joinCode.replace(/[^a-z0-9]/gi, '').length !== 10}
            onClick={() => (state.roster.length ? setConfirm('join') : join())}
          >
            Join
          </button>
        )}
        {err && <p className="banner warn">{err}</p>}
      </div>
    </Sheet>
  );
}
