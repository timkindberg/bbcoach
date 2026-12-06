import { useMemo, useState } from 'react';
import {
  applyShift, newGame, pregameInput, pregamePlan, presentPlayers, setAttendance, type Attendance,
} from '../domain/game';
import { cellPlayer, swapCells, type Cell } from '../domain/planEdit';
import { fmtMin, lineupIds, shiftLabel, validatePlan } from '../domain/planner';
import { SPOTS, type PlanWarning } from '../domain/types';
import { useStore } from '../store';
import { LineupPicker } from './LineupPicker';
import { shortNames } from '../domain/names';

const ATT: { v: Attendance; label: string }[] = [
  { v: 'present', label: 'Here' },
  { v: 'late', label: '2nd half' },
  { v: 'absent', label: 'Out' },
];

export function PlanScreen() {
  const { state, set, act } = useStore();
  const { game, roster, settings } = state;
  const [sel, setSel] = useState<Cell | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [confirmDiscard, setConfirmDiscard] = useState(false);

  const validation = useMemo(() => {
    if (!game?.plan) return null;
    return validatePlan(pregameInput(roster, game, settings, state.closing, state.opening), game.plan);
  }, [game, roster, settings, state.closing, state.opening]);

  if (!game) {
    return (
      <div className="screen scroll">
        <div className="screen-head">
          <h1>Game plan</h1>
        </div>
        {roster.length < 5 ? (
          <p className="empty">Add at least 5 players on the Team tab first.</p>
        ) : (
          <button
            className="btn big"
            onClick={() => set((s) => ({ ...s, game: newGame(s.roster, s.settings), undo: [] }))}
          >
            Start a new game
          </button>
        )}
      </div>
    );
  }

  const present = presentPlayers(roster, game);
  const byId = new Map(roster.map((p) => [p.id, p]));
  const names = shortNames(roster);
  const live = game.phase !== 'pregame';
  const locked = (shift: number) => live && shift <= game.appliedShift;

  const generate = () => {
    const { plan } = pregamePlan(roster, game, settings, state.closing, state.opening);
    act((g) => ({ ...g, plan, needsReplan: undefined }));
    setSel(null);
  };

  const tap = (c: Cell) => {
    setMsg(null);
    if (!game.plan || locked(c.shift)) return;
    if (!sel) {
      if (cellPlayer(game.plan, c) || 'spot' in c) setSel(c);
      return;
    }
    if (sameCell(sel, c)) {
      setSel(null);
      return;
    }
    const res = swapCells(game.plan, sel, c);
    if (typeof res === 'string') setMsg(res);
    else act((g) => ({ ...g, plan: res }));
    setSel(null);
  };

  const shiftWarnings = (i: number) => validation?.warnings.filter((w) => w.shift === i) ?? [];
  const general = validation?.warnings.filter((w) => w.shift === undefined) ?? [];

  return (
    <div className="screen scroll">
      <div className="screen-head">
        <h1>Game plan</h1>
        {!live && (
          <input
            className="opponent"
            placeholder="Opponent (optional)"
            value={game.opponent}
            onChange={(e) => act((g) => ({ ...g, opponent: e.target.value }))}
          />
        )}
      </div>

      {!live && (
        <section>
          <h2>Who's here? <span className="muted">{present.length} players</span></h2>
          <ul className="attendance">
            {roster.map((p) => (
              <li key={p.id}>
                <span className="jersey">#{p.number}</span>
                <span className="att-name">{p.name}</span>
                <div className="seg small">
                  {ATT.map((a) => (
                    <button
                      key={a.v}
                      className={game.attendance[p.id] === a.v ? 'on' : ''}
                      onClick={() => act((g) => ({ ...setAttendance(g, p.id, a.v), needsReplan: g.plan ? 'Attendance changed' : undefined }))}
                    >
                      {a.label}
                    </button>
                  ))}
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}

      {!live && (
        <details className="lineups">
          <summary>
            Starting &amp; closing lineups
            <span className="muted" style={{ marginLeft: 8 }}>
              {[state.opening && 'start set', state.closing && 'close set'].filter(Boolean).join(', ') || 'optional'}
            </span>
          </summary>
          <p className="hint">The plan tries to start with the first five and finish with the second, as long as everyone still gets their minutes.</p>
          <h2>Starting five</h2>
          <LineupPicker players={roster} value={state.opening} onChange={(opening) => set((s) => ({ ...s, opening }))} />
          <h2>Closing five</h2>
          <LineupPicker players={roster} value={state.closing} onChange={(closing) => set((s) => ({ ...s, closing }))} />
        </details>
      )}

      {!live && (
        <button className="btn big" onClick={generate} disabled={present.length < 1}>
          {game.plan ? 'Re-generate plan' : 'Generate plan'}
        </button>
      )}
      {!live && game.plan && game.needsReplan && (
        <p className="banner warn">Attendance changed since this plan was made. Re-generate to update it.</p>
      )}

      {game.plan && validation && (
        <>
          <section className="proj">
            <h2>Planned minutes</h2>
            <div className="proj-chips">
              {present.map((p) => {
                const m = validation.minutes[p.id] ?? 0;
                return (
                  <span key={p.id} className={`proj-chip ${m < settings.minMinutes ? 'under' : ''}`}>
                    {names.get(p.id)} <b>{fmtMin(m)}</b>
                  </span>
                );
              })}
            </div>
          </section>
          <Warnings list={general} />
          <p className="hint">Tap two players to swap them. Same shift swaps spots or subs from the bench; different shifts trade places.</p>
          {msg && <p className="banner warn">{msg}</p>}
          <div className="plan-grid">
            {game.plan.shifts.map((shift, i) => {
              const ws = shiftWarnings(i);
              const ids = lineupIds(shift.lineup);
              const bench = present.filter((p) => !ids.includes(p.id));
              return (
                <div key={i} className={`plan-shift ${locked(i) ? 'locked' : ''} ${i === game.appliedShift && live ? 'current' : ''}`}>
                  <div className="plan-shift-head">
                    <b>Shift {i + 1}</b> <span className="muted">{shiftLabel(shift)} · {fmtMin(shift.durationMin)} min</span>
                    {locked(i) && <span className="muted"> · played</span>}
                  </div>
                  {locked(i) && i !== game.appliedShift ? null : (<>
                  <div className="plan-cells">
                    {SPOTS.map((spot) => {
                      const id = shift.lineup[spot] ?? null;
                      const p = id ? byId.get(id) : undefined;
                      const bad = ws.some((w) => (w.code === 'unlisted-spot' && w.playerId === id) || (w.code === 'no-spot1' && spot === 1));
                      const c: Cell = { shift: i, spot };
                      return (
                        <button
                          key={spot}
                          className={`plan-cell ${bad ? 'bad' : ''} ${sel && sameCell(sel, c) ? 'sel' : ''}`}
                          onClick={() => tap(c)}
                        >
                          <span className="spot-num">{spot}</span>
                          <span className="plan-cell-name">{p ? names.get(p.id) : id ? '?' : '—'}</span>
                        </button>
                      );
                    })}
                  </div>
                  {bench.length > 0 && (
                    <div className="plan-bench">
                      <span className="muted">Bench:</span>
                      {bench.map((p) => {
                        const c: Cell = { shift: i, bench: p.id };
                        return (
                          <button key={p.id} className={`bench-mini ${sel && sameCell(sel, c) ? 'sel' : ''}`} onClick={() => tap(c)}>
                            {names.get(p.id)}
                          </button>
                        );
                      })}
                    </div>
                  )}
                  {ws.length > 0 && <Warnings list={ws} compact />}
                  </>)}
                </div>
              );
            })}
          </div>
          {!live && (
            <button
              className="btn big go"
              onClick={() =>
                set((s) => ({
                  ...s,
                  tab: 'live',
                  undo: [],
                  game: s.game ? { ...applyShift(s.game, 0, Date.now()), phase: 'live' } : s.game,
                }))
              }
            >
              Start game
            </button>
          )}
        </>
      )}
      {!live && (
        <button
          className={`btn ${confirmDiscard ? 'danger' : 'ghost'}`}
          onClick={() => (confirmDiscard ? set((s) => ({ ...s, game: null, undo: [] })) : setConfirmDiscard(true))}
        >
          {confirmDiscard ? 'Tap again to discard' : 'Discard this game'}
        </button>
      )}
    </div>
  );
}

function sameCell(a: Cell, b: Cell) {
  if (a.shift !== b.shift) return false;
  if ('spot' in a && 'spot' in b) return a.spot === b.spot;
  if ('bench' in a && 'bench' in b) return a.bench === b.bench;
  return false;
}

export function Warnings({ list, compact }: { list: PlanWarning[]; compact?: boolean }) {
  if (!list.length) return null;
  return (
    <ul className={`warnings ${compact ? 'compact' : ''}`}>
      {list.map((w, i) => (
        <li key={i} className={w.level}>
          {w.level === 'high' ? '⚠ ' : '• '}
          {compact ? w.message.replace(/^H\d [\d:]+: /, '') : w.message}
        </li>
      ))}
    </ul>
  );
}
