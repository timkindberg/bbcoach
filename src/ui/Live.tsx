import { useEffect, useState } from 'react';
import {
  addFoul, addStat, adjustClock, applyShift, endHalf, ensurePlayer, halfElapsed, minuteStatus, moveSpot,
  nextShiftIndex, playedMs, remainingGameMs, replan, setAttendance, setOut, setPlayedMinutes, spotOf, subIn,
  toggleClock, useTimeout, STAT_LABELS, type MinuteStatus, type StatKey,
} from '../domain/game';
import { fmtMin, lineupIds, lists, shiftLabel } from '../domain/planner';
import { SPOTS, type Player, type Spot } from '../domain/types';
import { useNow, useStore } from '../store';
import { clock, Sheet } from './common';
import { Court, type CourtToken } from './Court';

type Mode = 'sub' | 'foul' | StatKey;
type Sel = { bench: string } | { spot: Spot } | null;

export function Live() {
  const { state, set, act, undo } = useStore();
  const { game, roster, settings } = state;
  const running = game?.runningSince != null;
  const now = useNow(running);
  const [sel, setSel] = useState<Sel>(null);
  const [mode, setMode] = useState<Mode>('sub');
  const [sheet, setSheet] = useState(false);
  const [confirmEnd, setConfirmEnd] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  useEffect(() => {
    if (!confirmEnd) return;
    const t = setTimeout(() => setConfirmEnd(false), 3000);
    return () => clearTimeout(t);
  }, [confirmEnd]);
  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 5000);
    return () => clearTimeout(t);
  }, [toast]);

  if (!game || game.phase === 'pregame') {
    return (
      <div className="screen scroll">
        <div className="screen-head">
          <h1>Live</h1>
        </div>
        <p className="empty">Set up attendance and a plan on the Plan tab, then tap Start game.</p>
        <button className="btn big" onClick={() => set((s) => ({ ...s, tab: 'plan' }))}>
          Go to Plan
        </button>
      </div>
    );
  }

  const byId = new Map(roster.map((p) => [p.id, p]));
  const elapsed = halfElapsed(game, now);
  const remaining = remainingGameMs(game, settings, now);
  const courtIds = lineupIds(game.court);
  const status = (id: string): MinuteStatus => minuteStatus(playedMs(game, id, now), remaining, settings);
  const final = game.phase === 'final';

  const nextIdx = nextShiftIndex(game);
  const nextShift = nextIdx !== null ? game.plan!.shifts[nextIdx] : null;
  const nextIn = nextShift
    ? SPOTS.map((s) => ({ spot: s, id: nextShift.lineup[s] })).filter(
        (x): x is { spot: Spot; id: string } => !!x.id && !courtIds.includes(x.id),
      )
    : [];
  const due =
    !!nextShift &&
    (nextShift.half < game.half || (nextShift.half === game.half && elapsed >= nextShift.startMin * 60000 - 15000));

  const present = roster.filter((p) => game.attendance[p.id] === 'present' || game.attendance[p.id] === 'late');
  const bench = present
    .filter((p) => !courtIds.includes(p.id))
    .sort((a, b) => {
      const na = nextIn.findIndex((x) => x.id === a.id);
      const nb = nextIn.findIndex((x) => x.id === b.id);
      if ((na >= 0) !== (nb >= 0)) return na >= 0 ? -1 : 1;
      if (!!game.players[a.id]?.out !== !!game.players[b.id]?.out) return game.players[a.id]?.out ? 1 : -1;
      return playedMs(game, a.id, now) - playedMs(game, b.id, now);
    });

  const tapPlayer = (id: string): boolean => {
    if (mode === 'sub') return false;
    if (mode === 'foul') {
      const before = ensurePlayer(game, id).fouls;
      act((g) => addFoul(g, id, settings));
      if (before + 1 === settings.foulOutAt) setToast(`${byId.get(id)?.name} fouled out. Sub them, then re-plan.`);
    } else act((g) => addStat(g, id, mode));
    setMode('sub');
    setSel(null);
    return true;
  };

  const tapCourt = (spot: Spot) => {
    const id = game.court[spot];
    if (id && tapPlayer(id)) return;
    if (sel && 'bench' in sel) {
      const b = sel.bench;
      act((g) => subIn(g, b, spot, Date.now()));
      setSel(null);
    } else if (sel && 'spot' in sel) {
      if (sel.spot !== spot) {
        const from = sel.spot;
        act((g) => moveSpot(g, from, spot));
      }
      setSel(null);
    } else if (id) setSel({ spot });
  };

  const tapBench = (p: Player) => {
    if (game.attendance[p.id] === 'late' && game.half === 0) {
      act((g) => setAttendance(g, p.id, 'present'));
      setToast(`${p.name} is here. Re-plan to fit them in.`);
      return;
    }
    if (tapPlayer(p.id)) return;
    if (game.players[p.id]?.out) {
      setToast(`${p.name} is ${game.players[p.id]?.out === 'fouled' ? 'fouled out' : 'out injured'}.`);
      return;
    }
    if (sel && 'spot' in sel) {
      const spot = sel.spot;
      act((g) => subIn(g, p.id, spot, Date.now()));
      setSel(null);
    } else if (sel && 'bench' in sel && sel.bench === p.id) setSel(null);
    else setSel({ bench: p.id });
  };

  const doReplan = () => {
    const res = replan(roster, game, settings, Date.now(), state.closing);
    act((g) => ({ ...g, plan: res.plan, needsReplan: undefined }));
    const high = res.warnings.filter((w) => w.level === 'high');
    setToast(high.length ? `Re-planned. ⚠ ${high[0].message}` : 'Re-planned the rest of the game.');
  };

  const tokens: Partial<Record<Spot, CourtToken | null>> = {};
  for (const s of SPOTS) {
    const id = game.court[s];
    const p = id ? byId.get(id) : undefined;
    tokens[s] = p
      ? {
          name: p.name,
          number: p.number,
          minutes: fmtMin(playedMs(game, p.id, now) / 60000),
          fouls: ensurePlayer(game, p.id).fouls,
          status: status(p.id),
          out: !!game.players[p.id]?.out,
          offSpot: !lists(p, s),
        }
      : null;
  }

  const timeoutsLeft = settings.timeoutsPerHalf - (game.timeoutsUsed[game.half] ?? 0);
  const selName = sel && 'bench' in sel ? byId.get(sel.bench)?.name : sel ? byId.get(game.court[sel.spot] ?? '')?.name : null;
  const hint =
    mode === 'foul'
      ? 'Tap the player who fouled'
      : mode !== 'sub'
        ? `Tap a player: +1 ${STAT_LABELS[mode].toLowerCase()}`
        : sel && 'bench' in sel
          ? `${selName}: tap the court player coming out`
          : sel
            ? `${selName}: tap a bench player to sub, or a spot to move`
            : null;

  return (
    <div className="live">
      <header className="live-top">
        <div className="half-label">{final ? 'Final' : `H${game.half + 1}`}</div>
        <div className={`clock ${running ? 'running' : ''}`}>{clock(elapsed)}</div>
        <div className="adj">
          {[-60, -30, 30, 60].map((d) => (
            <button key={d} onClick={() => act((g) => adjustClock(g, d * 1000, Date.now()))} disabled={final}>
              {d > 0 ? '+' : '−'}
              {Math.abs(d) === 60 ? '1m' : '30s'}
            </button>
          ))}
        </div>
      </header>

      <div className="court-wrap">
        <Court
          tokens={tokens}
          selected={sel && 'spot' in sel ? sel.spot : null}
          highlightEmpty={!!sel}
          onTap={tapCourt}
        />
        {(hint || toast) && <div className={`court-hint ${toast && !hint ? 'toast' : ''}`}>{hint ?? toast}</div>}
      </div>

      <div className={`next-bar ${due ? 'due' : ''} ${game.needsReplan ? 'replan' : ''}`}>
        {game.needsReplan ? (
          <>
            <span className="next-text">
              <b>{game.needsReplan}.</b> Plan is out of date.
            </span>
            <button className="btn small hot" onClick={doReplan}>
              Re-plan
            </button>
          </>
        ) : nextShift ? (
          <>
            <span className="next-text">
              <b>{due ? 'Sub now' : `Next ${shiftLabel(nextShift)}`}</b>
              {nextIn.length
                ? ' ' + nextIn.map((x) => `${byId.get(x.id)?.name ?? '?'}→${x.spot}`).join(', ')
                : ' same five'}
            </span>
            <button className="btn small" onClick={() => act((g) => applyShift(g, nextIdx!, Date.now()))}>
              Sub all
            </button>
            <button className="btn small ghost" onClick={doReplan} aria-label="Re-plan rest of game">
              ↻
            </button>
          </>
        ) : (
          <span className="next-text muted">No more planned shifts</span>
        )}
      </div>

      <div className="bench">
        {bench.map((p) => {
          const ps = ensurePlayer(game, p.id);
          const ms = playedMs(game, p.id, now);
          const st = status(p.id);
          const need = settings.minMinutes - ms / 60000;
          const queued = nextIn.find((x) => x.id === p.id);
          const notHere = game.attendance[p.id] === 'late' && game.half === 0;
          return (
            <button
              key={p.id}
              className={`chip st-${st} ${sel && 'bench' in sel && sel.bench === p.id ? 'sel' : ''} ${ps.out || notHere ? 'out' : ''} ${queued ? 'queued' : ''}`}
              onClick={() => tapBench(p)}
            >
              <span className="chip-top">
                <span className="chip-spot">{p.primarySpot}</span>
                <span className="chip-name">{p.name}</span>
              </span>
              <span className="chip-bot">
                {notHere ? 'Tap when here' : ps.out ? (ps.out === 'fouled' ? 'FOULED OUT' : 'INJURED') : `${fmtMin(ms / 60000)}m`}
                {!ps.out && !notHere && st !== 'met' && <span className="need"> need {fmtMin(need)}</span>}
                {!ps.out && ps.fouls > 0 && ` F${ps.fouls}`}
                {queued && <span className="q"> →{queued.spot}</span>}
              </span>
            </button>
          );
        })}
        {bench.length === 0 && <span className="muted">No one on the bench</span>}
      </div>

      <div className="tools">
        <button className={`tool ${mode === 'foul' ? 'on' : ''}`} onClick={() => setMode(mode === 'foul' ? 'sub' : 'foul')} disabled={final}>
          Foul+
        </button>
        {settings.effortStats &&
          (Object.keys(STAT_LABELS) as StatKey[]).map((k) => (
            <button key={k} className={`tool ${mode === k ? 'on' : ''}`} onClick={() => setMode(mode === k ? 'sub' : k)}>
              {k === 'defl' ? 'Defl' : k === 'reb' ? 'Reb' : 'Ast'}
            </button>
          ))}
        <button
          className="tool"
          onClick={() => act((g) => useTimeout(g, Date.now()))}
          disabled={timeoutsLeft <= 0 || final}
          aria-label="Use a timeout"
        >
          TO <b>{timeoutsLeft}</b>
        </button>
        <span className="tool stat" aria-label="Team fouls this half">
          TF <b>{game.teamFouls[game.half] ?? 0}</b>
        </span>
        <button className="tool" onClick={() => { undo(); setSel(null); }} disabled={!state.undo.length}>
          Undo
        </button>
      </div>

      <footer className="live-bottom">
        {final ? (
          <button className="btn huge" onClick={() => set((s) => ({ ...s, tab: 'summary' }))}>
            Game over: see summary
          </button>
        ) : (
          <>
            <button className={`btn huge ${running ? 'pause' : 'go'}`} onClick={() => act((g) => toggleClock(g, Date.now()))}>
              {running ? 'Pause' : elapsed === 0 ? 'Start' : 'Resume'}
            </button>
            <button
              className={`btn side ${confirmEnd ? 'danger' : ''}`}
              onClick={() => {
                if (!confirmEnd) return setConfirmEnd(true);
                setConfirmEnd(false);
                act((g) => endHalf(g, settings, Date.now()));
              }}
            >
              {confirmEnd ? 'Sure?' : game.half + 1 < settings.halves ? 'End half' : 'End game'}
            </button>
          </>
        )}
        <button className="btn side" onClick={() => setSheet(true)}>
          Players
        </button>
      </footer>

      {sheet && <PlayersSheet onClose={() => setSheet(false)} now={now} />}
    </div>
  );
}

function PlayersSheet({ onClose, now }: { onClose: () => void; now: number }) {
  const { state, act } = useStore();
  const { game, roster, settings } = state;
  if (!game) return null;
  return (
    <Sheet title="Players" onClose={onClose}>
      <p className="hint">Fix minutes or fouls, mark injuries and late arrivals. Then re-plan from the live screen.</p>
      <ul className="pl-list">
        {roster.map((p) => {
          const ps = ensurePlayer(game, p.id);
          const here = game.attendance[p.id] === 'present' || game.attendance[p.id] === 'late';
          const ms = playedMs(game, p.id, now);
          const onCourt = !!spotOf(game.court, p.id);
          return (
            <li key={p.id} className={here ? '' : 'away'}>
              <div className="pl-head">
                <span className="jersey">#{p.number}</span>
                <b>{p.name}</b>
                {onCourt && <span className="tag">on court</span>}
                {ps.out && <span className="tag bad">{ps.out === 'fouled' ? 'fouled out' : 'injured'}</span>}
              </div>
              {here ? (
                <div className="pl-controls">
                  <div className="stepper">
                    <button onClick={() => act((g) => setPlayedMinutes(g, p.id, ms / 60000 - 0.5, Date.now()))}>−½</button>
                    <output className={ms < settings.minMinutes * 60000 ? 'under' : 'ok'}>{fmtMin(ms / 60000)}m</output>
                    <button onClick={() => act((g) => setPlayedMinutes(g, p.id, ms / 60000 + 0.5, Date.now()))}>+½</button>
                  </div>
                  <div className="stepper">
                    <button
                      onClick={() =>
                        act((g) => {
                          const cur = ensurePlayer(g, p.id);
                          const fouls = Math.max(0, cur.fouls - 1);
                          const teamFouls = g.teamFouls.slice();
                          teamFouls[g.half] = Math.max(0, (teamFouls[g.half] ?? 0) - 1);
                          return {
                            ...g,
                            teamFouls,
                            players: { ...g.players, [p.id]: { ...cur, fouls, out: cur.out === 'fouled' && fouls < settings.foulOutAt ? undefined : cur.out } },
                          };
                        })
                      }
                    >
                      −
                    </button>
                    <output>F{ps.fouls}</output>
                    <button onClick={() => act((g) => addFoul(g, p.id, settings))}>+</button>
                  </div>
                  <button
                    className={`btn small ${ps.out === 'injured' ? 'hot' : 'ghost'}`}
                    onClick={() => act((g) => setOut(g, p.id, ps.out === 'injured' ? undefined : 'injured', Date.now()))}
                  >
                    {ps.out === 'injured' ? 'Back in' : 'Injured'}
                  </button>
                  {!onCourt && (
                    <button className="btn small ghost" onClick={() => act((g) => setAttendance(g, p.id, 'absent'))}>
                      Left
                    </button>
                  )}
                </div>
              ) : (
                <button className="btn small" onClick={() => act((g) => setAttendance(g, p.id, 'present'))}>
                  Arrived
                </button>
              )}
            </li>
          );
        })}
      </ul>
    </Sheet>
  );
}
