import { useEffect, useRef, useState } from 'react';
import { alertCrossing } from '../domain/alerts';
import {
  addFoul, addStat, adjustClock, applyLineup, applyShift, endHalf, ensurePlayer, halfElapsed, minimumsProgress, resumePlan, minuteStatus, moveSpot,
  nextShiftIndex, noChangeShiftDue, playedMs, remainingGameMs, replan, setAttendance, setOut, setPlayedMinutes, shiftTarget, spotOf, streakMs,
  subChanges, subIn, subPlan, toggleClock, useTimeout, STAT_LABELS, type Game, type MinuteStatus, type StatKey,
} from '../domain/game';
import { fmtMin, lineupIds, lists, shiftLabel } from '../domain/planner';
import { fairness, suggestSubs, type ManualPick, type SubSuggestion } from '../domain/manual';
import { shortNames } from '../domain/names';
import { playsSpot } from '../domain/roles';
import { SPOTS, type Player, type Spot } from '../domain/types';
import { useNow, useStore } from '../store';
import { clock, Sheet } from './common';
import { Court, type CourtToken } from './Court';
import { playNow, playWarn, unlockAudio, useAlertPrefs, useWakeLock, type AlertPrefs } from '../sound';

type Mode = 'sub' | 'foul' | StatKey;
type Sel = { bench: string } | { spot: Spot } | null;

export function Live() {
  const { state, set, act, undo } = useStore();
  const { game, roster, settings } = state;
  const running = game?.runningSince != null;
  const now = useNow(running);
  const [sel, setSel] = useState<Sel>(null);
  // Manual mode: kids the coach tapped off (court) and on (bench); the app suggests the rest.
  const [picks, setPicks] = useState<ManualPick>(NO_PICKS);
  const [alt, setAlt] = useState(0);
  const [mode, setMode] = useState<Mode>('sub');
  const [sheet, setSheet] = useState(false);
  const [confirmEnd, setConfirmEnd] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [showAdj, setShowAdj] = useState(false);
  const [showAlerts, setShowAlerts] = useState(false);
  const [alerts, setAlerts] = useAlertPrefs();
  useWakeLock(running && game?.phase !== 'final');

  // A half-finished sub selection shouldn't linger: a stray tap later would make a sub nobody meant.
  useEffect(() => {
    if (!sel) return;
    const t = setTimeout(() => setSel(null), 6000);
    return () => clearTimeout(t);
  }, [sel]);

  // Same for manual picks, with more time to read the suggestion.
  useEffect(() => {
    if (!picks.outs.length && !picks.ins.length) return;
    const t = setTimeout(() => setPicks(NO_PICKS), 30000);
    return () => clearTimeout(t);
  }, [picks]);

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

  // Quietly move past a planned shift that keeps the same five on, once its time comes, so the next real sub shows up.
  const skipTo = game ? noChangeShiftDue(game, now) : null;
  useEffect(() => {
    if (skipTo === null) return;
    set((s) => (s.game && noChangeShiftDue(s.game, Date.now()) === skipTo ? { ...s, game: applyShift(s.game, skipTo, Date.now()) } : s));
  }, [skipTo, set]);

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
  const names = shortNames(roster);
  const nm = (id: string | null | undefined) => (id ? (names.get(id) ?? '?') : '—');
  const elapsed = halfElapsed(game, now);
  const remaining = remainingGameMs(game, settings, now);
  const courtIds = lineupIds(game.court);
  const status = (id: string): MinuteStatus => minuteStatus(playedMs(game, id, now), remaining, settings);
  const final = game.phase === 'final';
  // Free subs: once every kid has the league minimum the coach can stop following the plan.
  const manual = !!game.manual && !final;
  const mins10 = minimumsProgress(game, settings, now);

  // Before the ball goes up in a half, just show who takes the floor: no OUT/IN marks yet.
  const preTip = !final && !running && game.halfElapsedMs === 0;
  const nextIdx = manual ? null : nextShiftIndex(game);
  const nextShift = nextIdx !== null ? game.plan!.shifts[nextIdx] : null;
  const changes = nextIdx !== null ? subChanges(game, nextIdx) : [];
  const target = nextIdx !== null ? shiftTarget(game, nextIdx) : null;
  const targetIds = target ? lineupIds(target) : [];
  const picking = manual && (picks.outs.length > 0 || picks.ins.length > 0);
  const suggestions = picking ? suggestSubs(game, roster, picks, now) : [];
  const suggestion = suggestions.length ? suggestions[alt % suggestions.length] : null;
  const suggestedIds = suggestion ? lineupIds(suggestion.court) : [];
  const goingOut = new Set(
    manual
      ? courtIds.filter((id) => suggestion && !suggestedIds.includes(id))
      : preTip ? [] : courtIds.filter((id) => target && !targetIds.includes(id)),
  );
  const plan = suggestion ? { subs: suggestion.subs, moves: suggestion.moves } : nextIdx !== null ? subPlan(game, nextIdx) : { subs: [], moves: [] };
  const comingIn = new Map(preTip && !manual ? [] : plan.subs.filter((c) => c.in).map((c) => [c.in!, c]));
  // A planned shift that keeps the same five on (e.g. the closing five's second shift) isn't a sub.
  const noChange = !!nextShift && nextShift.half === game.half && changes.length === 0 && !preTip;
  // Time until the next sub: negative when it's late. Next half's first shift is due at the break.
  const dueInMs = nextShift && !noChange
    ? nextShift.half > game.half
      ? settings.halfMinutes * 60000 - elapsed
      : nextShift.half < game.half
        ? -elapsed
        : nextShift.startMin * 60000 - elapsed
    : null;
  const dueState = dueInMs === null ? null : dueInMs > 30000 ? 'soon' : dueInMs > -30000 ? 'due' : 'late';
  const leadMs = alerts.leadSec * 1000;
  const getReady = dueInMs !== null && leadMs > 0 && dueInMs > 0 && dueInMs <= leadMs && !preTip;

  const present = roster.filter((p) => game.attendance[p.id] === 'present' || game.attendance[p.id] === 'late');
  const bench = present
    .filter((p) => !courtIds.includes(p.id))
    .sort((a, b) => {
      const na = comingIn.has(a.id);
      const nb = comingIn.has(b.id);
      if (na !== nb) return na ? -1 : 1;
      if (na && nb) return (comingIn.get(a.id)!.spot ?? 0) - (comingIn.get(b.id)!.spot ?? 0);
      if (!!game.players[a.id]?.out !== !!game.players[b.id]?.out) return game.players[a.id]?.out ? 1 : -1;
      return playedMs(game, a.id, now) - playedMs(game, b.id, now);
    });

  // Like-for-like sub suggestions for a half-made manual sub.
  const mins = (ms: number) => fmtMin(ms / 60000);
  const canSub = (p: Player) => !game.players[p.id]?.out && !(game.attendance[p.id] === 'late' && game.half === 0);
  const selSpot = mode === 'sub' && sel && 'spot' in sel ? sel.spot : null;
  const selBench = mode === 'sub' && sel && 'bench' in sel ? byId.get(sel.bench) : undefined;
  const bestBench =
    selSpot !== null
      ? bench
          .filter(canSub)
          .map((p) => ({ id: p.id, score: fit(p, selSpot) * 1e9 + streakMs(game, p.id, now) * 10 - playedMs(game, p.id, now) / 1000 }))
          .sort((a, b) => b.score - a.score)[0]?.id
      : undefined;
  const bestSpot = selBench
    ? SPOTS.filter((s) => game.court[s] && !game.players[game.court[s]!]?.out)
        .map((s) => ({ s, score: fit(selBench, s) * 1e9 + streakMs(game, game.court[s]!, now) }))
        .sort((a, b) => b.score - a.score)[0]?.s
    : undefined;

  const tapPlayer = (id: string): boolean => {
    if (mode === 'sub') return false;
    if (mode === 'foul') {
      const before = ensurePlayer(game, id).fouls;
      act((g) => addFoul(g, id, settings));
      setToast(before + 1 === settings.foulOutAt ? `${nm(id)} fouled out. Sub them, then re-plan.` : `Foul on ${nm(id)} (${before + 1}).`);
    } else {
      act((g) => addStat(g, id, mode));
      setToast(`+1 ${STAT_LABELS[mode].toLowerCase()} for ${nm(id)}.`);
    }
    setMode('sub');
    setSel(null);
    return true;
  };

  const togglePick = (side: keyof ManualPick, id: string) => {
    setAlt(0);
    setPicks((p) => ({ ...p, [side]: p[side].includes(id) ? p[side].filter((x) => x !== id) : [...p[side], id] }));
  };

  const doManualSub = () => {
    if (!suggestion) return;
    const court = suggestion.court;
    const first = suggestion.subs[0];
    act((g) => applyLineup(g, court, Date.now()));
    setPicks(NO_PICKS);
    setAlt(0);
    setToast(
      first?.in
        ? `${suggestion.subs.filter((c) => c.in).map((c) => nm(c.in)).join(', ')} in. Undo if that was a mistake.`
        : 'Done. Undo if that was a mistake.',
    );
  };

  const tapCourt = (spot: Spot) => {
    const id = game.court[spot];
    if (id && tapPlayer(id)) return;
    if (manual) {
      if (id) togglePick('outs', id);
      return;
    }
    if (sel && 'bench' in sel) {
      const b = sel.bench;
      act((g) => subIn(g, b, spot, Date.now()));
      setToast(`${nm(b)} in for ${nm(id)} at ${spot}.`);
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
      setToast(`${nm(p.id)} is here. Re-plan to fit them in.`);
      return;
    }
    if (tapPlayer(p.id)) return;
    if (game.players[p.id]?.out) {
      setToast(`${nm(p.id)} is ${game.players[p.id]?.out === 'fouled' ? 'fouled out' : 'out injured'}.`);
      return;
    }
    if (manual) return togglePick('ins', p.id);
    if (sel && 'spot' in sel) {
      const spot = sel.spot;
      const out = game.court[spot];
      act((g) => subIn(g, p.id, spot, Date.now()));
      setToast(`${nm(p.id)} in for ${nm(out)} at ${spot}.`);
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

  const doShift = () => {
    // Next half's shifts go on at the break (End half), never mid-half.
    if (nextIdx === null || nextShift!.half > game.half) return;
    act((g) => applyShift(g, nextIdx, Date.now()));
    setSel(null);
    setToast(changes.length ? 'Sub done. Undo if that was a mistake.' : 'Same five stay on.');
  };

  const tokens: Partial<Record<Spot, CourtToken | null>> = {};
  for (const s of SPOTS) {
    const id = game.court[s];
    const p = id ? byId.get(id) : undefined;
    tokens[s] = p
      ? {
          name: nm(p.id),
          number: p.number,
          minutes: fmtMin(playedMs(game, p.id, now) / 60000),
          fouls: ensurePlayer(game, p.id).fouls,
          status: status(p.id),
          out: !!game.players[p.id]?.out,
          offSpot: !lists(p, s),
          leaving: goingOut.has(p.id),
          starting: preTip && !goingOut.has(p.id),
          pick: bestSpot === s,
          dim: !!selBench && fit(selBench, s) === 0,
          subText: selBench ? `on ${mins(streakMs(game, p.id, now))}m · ${fmtMin(playedMs(game, p.id, now) / 60000)} tot` : undefined,
        }
      : null;
  }

  const timeoutsLeft = settings.timeoutsPerHalf - (game.timeoutsUsed[game.half] ?? 0);
  const selName = sel && 'bench' in sel ? nm(sel.bench) : sel ? nm(game.court[sel.spot]) : null;
  const hint =
    manual && mode === 'sub'
      ? null
      : mode === 'foul'
      ? 'Tap the player who fouled'
      : mode !== 'sub'
        ? `Tap a player: +1 ${STAT_LABELS[mode].toLowerCase()}`
        : sel && 'bench' in sel
          ? `${selName} in: tap who comes out`
          : sel
            ? `${selName} out: tap who goes in`
            : null;

  return (
    <div className="live">
      <header className="live-top">
        <button className={`clock-btn ${running ? 'running' : ''}`} onClick={() => {
            setShowAdj((x) => !x);
            setShowAlerts(false);
          }} aria-label="Game clock, tap to adjust">
          <span className="half-label">{final ? 'Final' : `H${game.half + 1}`}</span>
          <span className="clock">{clock(elapsed)}</span>
        </button>
        <span className="top-meta stack">
          <span>TF {game.teamFouls[game.half] ?? 0}</span>
          <span className={`mins-pill ${mins10.allMet ? 'met' : ''}`} title={`${mins10.met} of ${mins10.total} kids have ${settings.minMinutes} min`}>
            {mins10.allMet ? `✓ ${settings.minMinutes}m` : `${settings.minMinutes}m ${mins10.met}/${mins10.total}`}
          </span>
        </span>
        {dueState && !final && (
          <span className={`due-pill ${dueState} ${getReady ? 'ready' : ''}`}>
            {getReady ? `Get ready ${clock(dueInMs!)}` : dueState === 'soon' ? `Sub in ${clock(dueInMs!)}` : dueState === 'due' ? 'SUB NOW' : `Sub ${clock(-dueInMs!)} late`}
          </span>
        )}
        <button
          className={`bell-btn ${alerts.on ? 'on' : ''}`}
          onClick={() => {
            unlockAudio();
            setShowAlerts((x) => !x);
            setShowAdj(false);
          }}
          aria-label="Sub alert sounds"
        >
          {alerts.on ? '🔔' : '🔕'}
        </button>
        {showAlerts && <AlertsPop prefs={alerts} onChange={setAlerts} onClose={() => setShowAlerts(false)} />}
        {showAdj && (
          <div className="adj-pop">
            {[-60, -30, 30, 60].map((d) => (
              <button key={d} onClick={() => act((g) => adjustClock(g, d * 1000, Date.now()))} disabled={final}>
                {d > 0 ? '+' : '−'}
                {Math.abs(d) === 60 ? '1m' : '30s'}
              </button>
            ))}
            <button onClick={() => setShowAdj(false)}>Done</button>
          </div>
        )}
      </header>

      <SubAlerts
        dueInMs={running && !final && !preTip && changes.length > 0 ? dueInMs : null}
        shiftKey={`${game.half}:${nextIdx}`}
        prefs={alerts}
      />

      <div className="court-wrap">
        <Court
          tokens={tokens}
          selected={sel && 'spot' in sel ? sel.spot : null}
          highlightEmpty={!!sel || (manual && !!suggestion)}
          onTap={tapCourt}
        />
        {(hint || toast) && <div className={`court-hint ${toast && !hint ? 'toast' : ''}`}>{hint ?? toast}</div>}
      </div>

      {!manual && !final && !preTip && mins10.allMet && (
        <div className="mins-met">
          <span>
            <b>✓ All kids have {settings.minMinutes} min</b>
          </span>
          <button className="btn small go" onClick={() => {
              act((g) => ({ ...g, manual: true }));
              setSel(null);
              setToast('Free subs: tap a kid on court, then who goes in.');
            }}>
            Free subs
          </button>
        </div>
      )}
      {manual ? (
        <ManualCard
          game={game}
          names={nm}
          preTip={preTip}
          picking={picking}
          suggestion={suggestion}
          options={suggestions.length}
          nudges={manualNudges(game, roster, now, nm)}
          onGo={doManualSub}
          onOther={() => setAlt((a) => a + 1)}
          onClear={() => {
            setPicks(NO_PICKS);
            setAlt(0);
          }}
          onPlan={() => {
            const res = resumePlan(roster, game, settings, Date.now(), state.closing);
            act(() => res.game);
            setPicks(NO_PICKS);
            const high = res.warnings.filter((w) => w.level === 'high');
            setToast(high.length ? `On a plan now. ⚠ ${high[0].message}` : 'On a plan for the rest of the game.');
          }}
        />
      ) : game.needsReplan ? (
        <div className="next-card replan">
          <div className="next-head">
            <span>
              <b>{game.needsReplan}.</b> The plan is out of date.
            </span>
            <button className="btn small hot" onClick={doReplan}>
              Re-plan
            </button>
          </div>
        </div>
      ) : preTip ? (
        <div className="next-card starting">
          <div className="next-head">
            <span className="next-title">{game.half === 0 ? 'Starting five' : `Half ${game.half + 1} starting five`}</span>
          </div>
          <p className="sub-same">
            Tap Start when the ball goes up.
            {nextShift && nextShift.half === game.half ? ` First sub at ${shiftLabel(nextShift).replace(/^H\d /, '')}.` : ''}
          </p>
        </div>
      ) : nextShift && !final ? (
        <div className={`next-card ${dueState ?? ''}`}>
          <div className="next-head">
            <span className="next-title">
              {nextShift.half > game.half
                ? 'At halftime'
                : noChange
                  ? `No sub at ${shiftLabel(nextShift).replace(/^H\d /, '')}`
                  : `Next sub ${shiftLabel(nextShift).replace(/^H\d /, '')}`}
            </span>
            <button className="btn small ghost icon" onClick={doReplan} aria-label="Re-plan the rest of the game" title="Re-plan">
              ↻
            </button>
            {nextShift.half > game.half ? (
              <span className="muted next-later">On after End half</span>
            ) : (
              <button className="btn small do-sub" onClick={doShift}>
                {changes.length ? 'Do this sub' : 'Next shift'}
              </button>
            )}
          </div>
          {changes.length ? (
            <>
              <ul className="sub-rows">
                {plan.subs.map((c) => (
                  <li key={`${c.in}-${c.out}`}>
                    {c.spot ? <span className="chip-spot">{c.spot}</span> : <span />}
                    <span className="sub-in">
                      {c.in ? nm(c.in) : 'nobody'}
                      {c.fillIn ? <span className="sub-note"> fill-in</span> : null}
                    </span>
                    <span className="sub-arrow">{c.out ? (c.in ? 'for' : '') : 'in'}</span>
                    <span className="sub-out">{c.out ? nm(c.out) : ''}</span>
                  </li>
                ))}
              </ul>
              {plan.moves.length > 0 && (
                <ul className="move-rows">
                  {plan.moves.map((m) => (
                    <li key={m.id}>
                      <b>{nm(m.id)}</b> moves {m.from} → {m.to}
                    </li>
                  ))}
                </ul>
              )}
            </>
          ) : (
            <p className="sub-same">Same five stay on.</p>
          )}
        </div>
      ) : (
        <div className="next-card">
          <p className="sub-same">{final ? 'Game over.' : 'No more planned subs.'}</p>
        </div>
      )}

      <div className="bench">
        {bench.map((p) => {
          const ps = ensurePlayer(game, p.id);
          const ms = playedMs(game, p.id, now);
          const st = status(p.id);
          const need = settings.minMinutes - ms / 60000;
          const inChange = comingIn.get(p.id);
          const notHere = game.attendance[p.id] === 'late' && game.half === 0;
          return (
            <button
              key={p.id}
              className={`chip st-${st} ${(sel && 'bench' in sel && sel.bench === p.id) || picks.ins.includes(p.id) ? 'sel' : ''} ${ps.out || notHere ? 'out' : ''} ${inChange ? 'queued' : ''} ${bestBench === p.id ? 'pick' : ''} ${selSpot !== null && fit(p, selSpot) === 0 ? 'dim' : ''}`}
              onClick={() => tapBench(p)}
            >
              <span className="chip-name">{nm(p.id)}</span>
              <span className="chip-bot">
                {notHere
                  ? 'late'
                  : ps.out
                    ? (ps.out === 'fouled' ? 'FOULED' : 'HURT')
                    : selSpot !== null
                      ? `sat ${mins(streakMs(game, p.id, now))}m`
                      : manual && !preTip
                        ? `${fmtMin(ms / 60000)}m · sat ${mins(streakMs(game, p.id, now))}`
                        : `${fmtMin(ms / 60000)}m`}
                {selSpot === null && !ps.out && !notHere && (st === 'warn' || st === 'danger') && <span className="need"> -{fmtMin(need)}</span>}
                {!ps.out && ps.fouls > 0 && ` F${ps.fouls}`}
                {inChange?.spot && bestBench !== p.id && <span className="tag-spot">{inChange.spot}</span>}
              </span>
              {bestBench === p.id ? (
                <span className="pick-chip">BEST</span>
              ) : inChange ? (
                <span className="in-tag">
                  {inChange.out ? `for ${nm(inChange.out)}` : 'in'}
                </span>
              ) : null}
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
        <button className="tool" onClick={() => act((g) => useTimeout(g, Date.now()))} disabled={timeoutsLeft <= 0 || final} aria-label="Use a timeout">
          TO <b>{timeoutsLeft}</b>
        </button>
        <button
          className="tool"
          onClick={() => {
            undo();
            setSel(null);
            setToast('Undone.');
          }}
          disabled={!state.undo.length}
        >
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

const NO_PICKS: ManualPick = { outs: [], ins: [] };

/** Gentle hints for manual mode: no 1 on court, who has been on longest, who is behind an even share. */
function manualNudges(game: Game, roster: Player[], now: number, nm: (id: string) => string): string[] {
  const out: string[] = [];
  const byId = new Map(roster.map((p) => [p.id, p]));
  const courtIds = lineupIds(game.court);
  const one = game.court[1] ? byId.get(game.court[1]) : undefined;
  if (!one || !playsSpot(one, 1)) {
    const can = courtIds.map((id) => byId.get(id)).find((p) => p && playsSpot(p, 1));
    out.push(can ? `⚠ ${nm(can.id)} should be the 1. Tap anyone to fix it.` : '⚠ Nobody on court plays the 1.');
  }
  if (game.halfElapsedMs === 0 && game.runningSince === null) return out;
  const longest = courtIds
    .map((id) => ({ id, ms: streakMs(game, id, now) }))
    .sort((a, b) => b.ms - a.ms)[0];
  if (longest && longest.ms >= 4 * 60000) out.push(`${nm(longest.id)} has been on ${fmtMin(longest.ms / 60000)} min.`);
  const behind = fairness(game, roster, now).filter((f) => f.diffMs <= -2 * 60000 && !courtIds.includes(f.id)).slice(0, 3);
  if (behind.length) out.push(`Behind an even share: ${behind.map((b) => `${nm(b.id)} −${fmtMin(-b.diffMs / 60000)}`).join(', ')}`);
  return out;
}

function ManualCard(props: {
  game: Game;
  names: (id: string | null | undefined) => string;
  preTip: boolean;
  picking: boolean;
  suggestion: SubSuggestion | null;
  options: number;
  nudges: string[];
  onGo: () => void;
  onOther: () => void;
  onClear: () => void;
  onPlan: () => void;
}) {
  const { game, names: nm, preTip, picking, suggestion: sg } = props;
  return (
    <div className={`next-card free ${picking ? 'due' : ''}`}>
      <div className="next-head">
        <span className="next-title">{preTip ? (game.half === 0 ? 'Starting five' : `Half ${game.half + 1} five`) : 'Manual subs'}</span>
        {picking ? (
          <>
            <button className="btn small ghost" onClick={props.onClear}>
              Clear
            </button>
            {props.options > 1 && (
              <button className="btn small ghost" onClick={props.onOther}>
                Other
              </button>
            )}
            <button className="btn small do-sub" onClick={props.onGo} disabled={!sg}>
              Go
            </button>
          </>
        ) : (
          <button className="btn small ghost" onClick={props.onPlan}>
            {game.plan ? 'Back to plan' : 'Make a plan'}
          </button>
        )}
      </div>
      {picking && sg ? (
        <>
          <ul className="sub-rows">
            {sg.subs.map((c) => (
              <li key={`${c.in}-${c.out}`}>
                {c.spot ? <span className="chip-spot">{c.spot}</span> : <span />}
                <span className="sub-in">{c.in ? nm(c.in) : 'nobody'}</span>
                <span className="sub-arrow">{c.out ? (c.in ? 'for' : '') : 'in'}</span>
                <span className="sub-out">{c.out ? nm(c.out) : ''}</span>
              </li>
            ))}
          </ul>
          {sg.moves.length > 0 && (
            <ul className="move-rows">
              {sg.moves.map((m) => (
                <li key={m.id}>
                  <b>{nm(m.id)}</b> moves {m.from} → {m.to}
                </li>
              ))}
            </ul>
          )}
          {!sg.subs.length && !sg.moves.length && <p className="sub-same">No change.</p>}
          {sg.noPoint && <p className="sub-same">⚠ Nobody left on court plays the 1.</p>}
          {sg.offRole.length > 0 && <p className="sub-same">Out of role: {sg.offRole.map((id) => nm(id)).join(', ')}</p>}
        </>
      ) : picking ? (
        <p className="sub-same">No one on the bench can come in.</p>
      ) : (
        <>
          <p className="sub-same">
            {preTip
              ? 'Tap a kid to swap them out before Start. The app picks who comes in.'
              : 'Tap who looks tired (and anyone you want in). The app picks the rest.'}
          </p>
          {props.nudges.map((n) => (
            <p key={n} className="sub-same">
              {n}
            </p>
          ))}
        </>
      )}
    </div>
  );
}

/** 1 when the spot is in one of the player's roles (1, cutter 2/3, screener 4/5), else 0. Like-for-like subs are by role. */
function fit(p: Player, s: Spot): number {
  return playsSpot(p, s) ? 1 : 0;
}

/** Plays the "get ready" and "sub now" sounds as the clock crosses each mark for the next planned sub. */
function SubAlerts({ dueInMs, shiftKey, prefs }: { dueInMs: number | null; shiftKey: string; prefs: AlertPrefs }) {
  const prev = useRef<{ key: string; ms: number | null }>({ key: shiftKey, ms: null });
  useEffect(() => {
    const p = prev.current.key === shiftKey ? prev.current.ms : null;
    prev.current = { key: shiftKey, ms: dueInMs };
    if (!prefs.on) return;
    const kind = alertCrossing(p, dueInMs, prefs.leadSec * 1000);
    if (kind === 'warn') playWarn(prefs.vibrate);
    else if (kind === 'now') playNow(prefs.vibrate);
  }, [dueInMs, shiftKey, prefs]);
  return null;
}

function AlertsPop({ prefs, onChange, onClose }: { prefs: AlertPrefs; onChange: (p: AlertPrefs) => void; onClose: () => void }) {
  const setLead = (n: number) => onChange({ ...prefs, leadSec: Math.min(180, Math.max(0, n)) });
  return (
    <div className="alerts-pop">
      <label className="check-row">
        <input type="checkbox" checked={prefs.on} onChange={(e) => onChange({ ...prefs, on: e.target.checked })} />
        Sub sounds
      </label>
      <div className="stepper-row">
        <span>Get-ready sound before each sub</span>
        <div className="stepper">
          <button type="button" onClick={() => setLead(prefs.leadSec - 15)} aria-label="Earlier warning off">
            −
          </button>
          <output>{prefs.leadSec ? `${prefs.leadSec}s` : 'off'}</output>
          <button type="button" onClick={() => setLead(prefs.leadSec + 15)} aria-label="Warn earlier">
            +
          </button>
        </div>
      </div>
      <label className="check-row">
        <input type="checkbox" checked={prefs.vibrate} onChange={(e) => onChange({ ...prefs, vibrate: e.target.checked })} />
        Vibrate too (Android only)
      </label>
      <div className="alerts-test">
        <button type="button" onClick={() => playWarn(prefs.vibrate)}>
          Test get-ready
        </button>
        <button type="button" onClick={() => playNow(prefs.vibrate)}>
          Test sub now
        </button>
        <button type="button" onClick={onClose}>
          Done
        </button>
      </div>
      <p className="hint">Keep the app open: the screen stays on while the clock runs.</p>
    </div>
  );
}
