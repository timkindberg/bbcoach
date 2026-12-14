import { Fragment as _Fragment, jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { useEffect, useRef, useState } from 'react';
import { alertCrossing } from '../domain/alerts';
import { addFoul, addStat, adjustClock, applyShift, endHalf, ensurePlayer, halfElapsed, minimumsProgress, resumePlan, minuteStatus, moveSpot, nextShiftIndex, noChangeShiftDue, playedMs, remainingGameMs, replan, setAttendance, setOut, setPlayedMinutes, shiftTarget, spotOf, streakMs, subChanges, subIn, subPlan, toggleClock, useTimeout, STAT_LABELS, } from '../domain/game';
import { fmtMin, lineupIds, lists, shiftLabel } from '../domain/planner';
import { shortNames } from '../domain/names';
import { playsSpot } from '../domain/roles';
import { SPOTS } from '../domain/types';
import { useNow, useStore } from '../store';
import { clock, Sheet } from './common';
import { Court } from './Court';
import { playNow, playWarn, unlockAudio, useAlertPrefs, useWakeLock } from '../sound';
export function Live() {
    const { state, set, act, undo } = useStore();
    const { game, roster, settings } = state;
    const running = game?.runningSince != null;
    const now = useNow(running);
    const [sel, setSel] = useState(null);
    const [mode, setMode] = useState('sub');
    const [sheet, setSheet] = useState(false);
    const [confirmEnd, setConfirmEnd] = useState(false);
    const [toast, setToast] = useState(null);
    const [showAdj, setShowAdj] = useState(false);
    const [showAlerts, setShowAlerts] = useState(false);
    const [alerts, setAlerts] = useAlertPrefs();
    useWakeLock(running && game?.phase !== 'final');
    // A half-finished sub selection shouldn't linger: a stray tap later would make a sub nobody meant.
    useEffect(() => {
        if (!sel)
            return;
        const t = setTimeout(() => setSel(null), 6000);
        return () => clearTimeout(t);
    }, [sel]);
    useEffect(() => {
        if (!confirmEnd)
            return;
        const t = setTimeout(() => setConfirmEnd(false), 3000);
        return () => clearTimeout(t);
    }, [confirmEnd]);
    useEffect(() => {
        if (!toast)
            return;
        const t = setTimeout(() => setToast(null), 5000);
        return () => clearTimeout(t);
    }, [toast]);
    // Quietly move past a planned shift that keeps the same five on, once its time comes, so the next real sub shows up.
    const skipTo = game ? noChangeShiftDue(game, now) : null;
    useEffect(() => {
        if (skipTo === null)
            return;
        set((s) => (s.game && noChangeShiftDue(s.game, Date.now()) === skipTo ? { ...s, game: applyShift(s.game, skipTo, Date.now()) } : s));
    }, [skipTo, set]);
    if (!game || game.phase === 'pregame') {
        return (_jsxs("div", { className: "screen scroll", children: [_jsx("div", { className: "screen-head", children: _jsx("h1", { children: "Live" }) }), _jsx("p", { className: "empty", children: "Set up attendance and a plan on the Plan tab, then tap Start game." }), _jsx("button", { className: "btn big", onClick: () => set((s) => ({ ...s, tab: 'plan' })), children: "Go to Plan" })] }));
    }
    const byId = new Map(roster.map((p) => [p.id, p]));
    const names = shortNames(roster);
    const nm = (id) => (id ? (names.get(id) ?? '?') : '—');
    const elapsed = halfElapsed(game, now);
    const remaining = remainingGameMs(game, settings, now);
    const courtIds = lineupIds(game.court);
    const status = (id) => minuteStatus(playedMs(game, id, now), remaining, settings);
    const final = game.phase === 'final';
    // Free subs: once every kid has the league minimum the coach can stop following the plan.
    const manual = !!game.manual && !final;
    const mins10 = minimumsProgress(game, settings, now);
    // Before the ball goes up in a half, just show who takes the floor: no OUT/IN marks yet.
    const preTip = !final && !running && game.halfElapsedMs === 0;
    const nextIdx = manual ? null : nextShiftIndex(game);
    const nextShift = nextIdx !== null ? game.plan.shifts[nextIdx] : null;
    const changes = nextIdx !== null ? subChanges(game, nextIdx) : [];
    const target = nextIdx !== null ? shiftTarget(game, nextIdx) : null;
    const targetIds = target ? lineupIds(target) : [];
    const goingOut = new Set(preTip ? [] : courtIds.filter((id) => target && !targetIds.includes(id)));
    const plan = nextIdx !== null ? subPlan(game, nextIdx) : { subs: [], moves: [] };
    const comingIn = new Map(preTip ? [] : plan.subs.filter((c) => c.in).map((c) => [c.in, c]));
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
        if (na !== nb)
            return na ? -1 : 1;
        if (na && nb)
            return (comingIn.get(a.id).spot ?? 0) - (comingIn.get(b.id).spot ?? 0);
        if (!!game.players[a.id]?.out !== !!game.players[b.id]?.out)
            return game.players[a.id]?.out ? 1 : -1;
        return playedMs(game, a.id, now) - playedMs(game, b.id, now);
    });
    // Like-for-like sub suggestions for a half-made manual sub.
    const mins = (ms) => fmtMin(ms / 60000);
    const canSub = (p) => !game.players[p.id]?.out && !(game.attendance[p.id] === 'late' && game.half === 0);
    const selSpot = mode === 'sub' && sel && 'spot' in sel ? sel.spot : null;
    const selBench = mode === 'sub' && sel && 'bench' in sel ? byId.get(sel.bench) : undefined;
    const bestBench = selSpot !== null
        ? bench
            .filter(canSub)
            .map((p) => ({ id: p.id, score: fit(p, selSpot) * 1e9 + streakMs(game, p.id, now) * 10 - playedMs(game, p.id, now) / 1000 }))
            .sort((a, b) => b.score - a.score)[0]?.id
        : undefined;
    const bestSpot = selBench
        ? SPOTS.filter((s) => game.court[s] && !game.players[game.court[s]]?.out)
            .map((s) => ({ s, score: fit(selBench, s) * 1e9 + streakMs(game, game.court[s], now) }))
            .sort((a, b) => b.score - a.score)[0]?.s
        : undefined;
    const tapPlayer = (id) => {
        if (mode === 'sub')
            return false;
        if (mode === 'foul') {
            const before = ensurePlayer(game, id).fouls;
            act((g) => addFoul(g, id, settings));
            setToast(before + 1 === settings.foulOutAt ? `${nm(id)} fouled out. Sub them, then re-plan.` : `Foul on ${nm(id)} (${before + 1}).`);
        }
        else {
            act((g) => addStat(g, id, mode));
            setToast(`+1 ${STAT_LABELS[mode].toLowerCase()} for ${nm(id)}.`);
        }
        setMode('sub');
        setSel(null);
        return true;
    };
    const tapCourt = (spot) => {
        const id = game.court[spot];
        if (id && tapPlayer(id))
            return;
        if (sel && 'bench' in sel) {
            const b = sel.bench;
            act((g) => subIn(g, b, spot, Date.now()));
            setToast(`${nm(b)} in for ${nm(id)} at ${spot}.`);
            setSel(null);
        }
        else if (sel && 'spot' in sel) {
            if (sel.spot !== spot) {
                const from = sel.spot;
                act((g) => moveSpot(g, from, spot));
            }
            setSel(null);
        }
        else if (id)
            setSel({ spot });
    };
    const tapBench = (p) => {
        if (game.attendance[p.id] === 'late' && game.half === 0) {
            act((g) => setAttendance(g, p.id, 'present'));
            setToast(`${nm(p.id)} is here. Re-plan to fit them in.`);
            return;
        }
        if (tapPlayer(p.id))
            return;
        if (game.players[p.id]?.out) {
            setToast(`${nm(p.id)} is ${game.players[p.id]?.out === 'fouled' ? 'fouled out' : 'out injured'}.`);
            return;
        }
        if (sel && 'spot' in sel) {
            const spot = sel.spot;
            const out = game.court[spot];
            act((g) => subIn(g, p.id, spot, Date.now()));
            setToast(`${nm(p.id)} in for ${nm(out)} at ${spot}.`);
            setSel(null);
        }
        else if (sel && 'bench' in sel && sel.bench === p.id)
            setSel(null);
        else
            setSel({ bench: p.id });
    };
    const doReplan = () => {
        const res = replan(roster, game, settings, Date.now(), state.closing);
        act((g) => ({ ...g, plan: res.plan, needsReplan: undefined }));
        const high = res.warnings.filter((w) => w.level === 'high');
        setToast(high.length ? `Re-planned. ⚠ ${high[0].message}` : 'Re-planned the rest of the game.');
    };
    const doShift = () => {
        // Next half's shifts go on at the break (End half), never mid-half.
        if (nextIdx === null || nextShift.half > game.half)
            return;
        act((g) => applyShift(g, nextIdx, Date.now()));
        setSel(null);
        setToast(changes.length ? 'Sub done. Undo if that was a mistake.' : 'Same five stay on.');
    };
    const tokens = {};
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
                starting: preTip,
                pick: bestSpot === s,
                dim: !!selBench && fit(selBench, s) === 0,
                subText: selBench ? `on ${mins(streakMs(game, p.id, now))}m · ${fmtMin(playedMs(game, p.id, now) / 60000)} tot` : undefined,
            }
            : null;
    }
    const timeoutsLeft = settings.timeoutsPerHalf - (game.timeoutsUsed[game.half] ?? 0);
    const selName = sel && 'bench' in sel ? nm(sel.bench) : sel ? nm(game.court[sel.spot]) : null;
    const hint = mode === 'foul'
        ? 'Tap the player who fouled'
        : mode !== 'sub'
            ? `Tap a player: +1 ${STAT_LABELS[mode].toLowerCase()}`
            : sel && 'bench' in sel
                ? `${selName} in: tap who comes out`
                : sel
                    ? `${selName} out: tap who goes in`
                    : null;
    return (_jsxs("div", { className: "live", children: [_jsxs("header", { className: "live-top", children: [_jsxs("button", { className: `clock-btn ${running ? 'running' : ''}`, onClick: () => {
                            setShowAdj((x) => !x);
                            setShowAlerts(false);
                        }, "aria-label": "Game clock, tap to adjust", children: [_jsx("span", { className: "half-label", children: final ? 'Final' : `H${game.half + 1}` }), _jsx("span", { className: "clock", children: clock(elapsed) })] }), _jsxs("span", { className: "top-meta stack", children: [_jsxs("span", { children: ["TF ", game.teamFouls[game.half] ?? 0] }), _jsx("span", { className: `mins-pill ${mins10.allMet ? 'met' : ''}`, title: `${mins10.met} of ${mins10.total} kids have ${settings.minMinutes} min`, children: mins10.allMet ? `✓ ${settings.minMinutes}m` : `${settings.minMinutes}m ${mins10.met}/${mins10.total}` })] }), dueState && !final && (_jsx("span", { className: `due-pill ${dueState} ${getReady ? 'ready' : ''}`, children: getReady ? `Get ready ${clock(dueInMs)}` : dueState === 'soon' ? `Sub in ${clock(dueInMs)}` : dueState === 'due' ? 'SUB NOW' : `Sub ${clock(-dueInMs)} late` })), _jsx("button", { className: `bell-btn ${alerts.on ? 'on' : ''}`, onClick: () => {
                            unlockAudio();
                            setShowAlerts((x) => !x);
                            setShowAdj(false);
                        }, "aria-label": "Sub alert sounds", children: alerts.on ? '🔔' : '🔕' }), showAlerts && _jsx(AlertsPop, { prefs: alerts, onChange: setAlerts, onClose: () => setShowAlerts(false) }), showAdj && (_jsxs("div", { className: "adj-pop", children: [[-60, -30, 30, 60].map((d) => (_jsxs("button", { onClick: () => act((g) => adjustClock(g, d * 1000, Date.now())), disabled: final, children: [d > 0 ? '+' : '−', Math.abs(d) === 60 ? '1m' : '30s'] }, d))), _jsx("button", { onClick: () => setShowAdj(false), children: "Done" })] }))] }), _jsx(SubAlerts, { dueInMs: running && !final && !preTip && changes.length > 0 ? dueInMs : null, shiftKey: `${game.half}:${nextIdx}`, prefs: alerts }), _jsxs("div", { className: "court-wrap", children: [_jsx(Court, { tokens: tokens, selected: sel && 'spot' in sel ? sel.spot : null, highlightEmpty: !!sel, onTap: tapCourt }), (hint || toast) && _jsx("div", { className: `court-hint ${toast && !hint ? 'toast' : ''}`, children: hint ?? toast })] }), !manual && !final && !preTip && mins10.allMet && (_jsxs("div", { className: "mins-met", children: [_jsx("span", { children: _jsxs("b", { children: ["\u2713 All kids have ", settings.minMinutes, " min"] }) }), _jsx("button", { className: "btn small go", onClick: () => {
                            act((g) => ({ ...g, manual: true }));
                            setSel(null);
                            setToast('Free subs: tap a kid on court, then who goes in.');
                        }, children: "Free subs" })] })), manual ? (_jsxs("div", { className: "next-card free", children: [_jsxs("div", { className: "next-head", children: [_jsx("span", { className: "next-title", children: "Free subs" }), _jsx("button", { className: "btn small ghost", onClick: () => {
                                    const res = resumePlan(roster, game, settings, Date.now(), state.closing);
                                    act(() => res.game);
                                    const high = res.warnings.filter((w) => w.level === 'high');
                                    setToast(high.length ? `Back on the plan. ⚠ ${high[0].message}` : 'Back on the plan for the rest of the game.');
                                }, children: "Back to plan" })] }), _jsx("p", { className: "sub-same", children: mins10.short.length
                            ? `⚠ Still short: ${mins10.short.map((x) => `${nm(x.id)} ${fmtMin(x.needMs / 60000)}m`).join(', ')}`
                            : 'No planned subs. Tap a kid on court, then who goes in.' })] })) : game.needsReplan ? (_jsx("div", { className: "next-card replan", children: _jsxs("div", { className: "next-head", children: [_jsxs("span", { children: [_jsxs("b", { children: [game.needsReplan, "."] }), " The plan is out of date."] }), _jsx("button", { className: "btn small hot", onClick: doReplan, children: "Re-plan" })] }) })) : preTip ? (_jsxs("div", { className: "next-card starting", children: [_jsx("div", { className: "next-head", children: _jsx("span", { className: "next-title", children: game.half === 0 ? 'Starting five' : `Half ${game.half + 1} starting five` }) }), _jsxs("p", { className: "sub-same", children: ["Tap Start when the ball goes up.", nextShift && nextShift.half === game.half ? ` First sub at ${shiftLabel(nextShift).replace(/^H\d /, '')}.` : ''] })] })) : nextShift && !final ? (_jsxs("div", { className: `next-card ${dueState ?? ''}`, children: [_jsxs("div", { className: "next-head", children: [_jsx("span", { className: "next-title", children: nextShift.half > game.half
                                    ? 'At halftime'
                                    : noChange
                                        ? `No sub at ${shiftLabel(nextShift).replace(/^H\d /, '')}`
                                        : `Next sub ${shiftLabel(nextShift).replace(/^H\d /, '')}` }), _jsx("button", { className: "btn small ghost icon", onClick: doReplan, "aria-label": "Re-plan the rest of the game", title: "Re-plan", children: "\u21BB" }), nextShift.half > game.half ? (_jsx("span", { className: "muted next-later", children: "On after End half" })) : (_jsx("button", { className: "btn small do-sub", onClick: doShift, children: changes.length ? 'Do this sub' : 'Next shift' }))] }), changes.length ? (_jsxs(_Fragment, { children: [_jsx("ul", { className: "sub-rows", children: plan.subs.map((c) => (_jsxs("li", { children: [c.spot ? _jsx("span", { className: "chip-spot", children: c.spot }) : _jsx("span", {}), _jsxs("span", { className: "sub-in", children: [c.in ? nm(c.in) : 'nobody', c.fillIn ? _jsx("span", { className: "sub-note", children: " fill-in" }) : null] }), _jsx("span", { className: "sub-arrow", children: c.out ? (c.in ? 'for' : '') : 'in' }), _jsx("span", { className: "sub-out", children: c.out ? nm(c.out) : '' })] }, `${c.in}-${c.out}`))) }), plan.moves.length > 0 && (_jsx("ul", { className: "move-rows", children: plan.moves.map((m) => (_jsxs("li", { children: [_jsx("b", { children: nm(m.id) }), " moves ", m.from, " \u2192 ", m.to] }, m.id))) }))] })) : (_jsx("p", { className: "sub-same", children: "Same five stay on." }))] })) : (_jsx("div", { className: "next-card", children: _jsx("p", { className: "sub-same", children: final ? 'Game over.' : 'No more planned subs.' }) })), _jsxs("div", { className: "bench", children: [bench.map((p) => {
                        const ps = ensurePlayer(game, p.id);
                        const ms = playedMs(game, p.id, now);
                        const st = status(p.id);
                        const need = settings.minMinutes - ms / 60000;
                        const inChange = comingIn.get(p.id);
                        const notHere = game.attendance[p.id] === 'late' && game.half === 0;
                        return (_jsxs("button", { className: `chip st-${st} ${sel && 'bench' in sel && sel.bench === p.id ? 'sel' : ''} ${ps.out || notHere ? 'out' : ''} ${inChange ? 'queued' : ''} ${bestBench === p.id ? 'pick' : ''} ${selSpot !== null && fit(p, selSpot) === 0 ? 'dim' : ''}`, onClick: () => tapBench(p), children: [_jsx("span", { className: "chip-name", children: nm(p.id) }), _jsxs("span", { className: "chip-bot", children: [notHere
                                            ? 'late'
                                            : ps.out
                                                ? (ps.out === 'fouled' ? 'FOULED' : 'HURT')
                                                : selSpot !== null
                                                    ? `sat ${mins(streakMs(game, p.id, now))}m`
                                                    : `${fmtMin(ms / 60000)}m`, selSpot === null && !ps.out && !notHere && (st === 'warn' || st === 'danger') && _jsxs("span", { className: "need", children: [" -", fmtMin(need)] }), !ps.out && ps.fouls > 0 && ` F${ps.fouls}`, inChange?.spot && bestBench !== p.id && _jsx("span", { className: "tag-spot", children: inChange.spot })] }), bestBench === p.id ? (_jsx("span", { className: "pick-chip", children: "BEST" })) : inChange ? (_jsx("span", { className: "in-tag", children: inChange.out ? `for ${nm(inChange.out)}` : 'in' })) : null] }, p.id));
                    }), bench.length === 0 && _jsx("span", { className: "muted", children: "No one on the bench" })] }), _jsxs("div", { className: "tools", children: [_jsx("button", { className: `tool ${mode === 'foul' ? 'on' : ''}`, onClick: () => setMode(mode === 'foul' ? 'sub' : 'foul'), disabled: final, children: "Foul+" }), settings.effortStats &&
                        Object.keys(STAT_LABELS).map((k) => (_jsx("button", { className: `tool ${mode === k ? 'on' : ''}`, onClick: () => setMode(mode === k ? 'sub' : k), children: k === 'defl' ? 'Defl' : k === 'reb' ? 'Reb' : 'Ast' }, k))), _jsxs("button", { className: "tool", onClick: () => act((g) => useTimeout(g, Date.now())), disabled: timeoutsLeft <= 0 || final, "aria-label": "Use a timeout", children: ["TO ", _jsx("b", { children: timeoutsLeft })] }), _jsx("button", { className: "tool", onClick: () => {
                            undo();
                            setSel(null);
                            setToast('Undone.');
                        }, disabled: !state.undo.length, children: "Undo" })] }), _jsxs("footer", { className: "live-bottom", children: [final ? (_jsx("button", { className: "btn huge", onClick: () => set((s) => ({ ...s, tab: 'summary' })), children: "Game over: see summary" })) : (_jsxs(_Fragment, { children: [_jsx("button", { className: `btn huge ${running ? 'pause' : 'go'}`, onClick: () => act((g) => toggleClock(g, Date.now())), children: running ? 'Pause' : elapsed === 0 ? 'Start' : 'Resume' }), _jsx("button", { className: `btn side ${confirmEnd ? 'danger' : ''}`, onClick: () => {
                                    if (!confirmEnd)
                                        return setConfirmEnd(true);
                                    setConfirmEnd(false);
                                    act((g) => endHalf(g, settings, Date.now()));
                                }, children: confirmEnd ? 'Sure?' : game.half + 1 < settings.halves ? 'End half' : 'End game' })] })), _jsx("button", { className: "btn side", onClick: () => setSheet(true), children: "Players" })] }), sheet && _jsx(PlayersSheet, { onClose: () => setSheet(false), now: now })] }));
}
function PlayersSheet({ onClose, now }) {
    const { state, act } = useStore();
    const { game, roster, settings } = state;
    if (!game)
        return null;
    return (_jsxs(Sheet, { title: "Players", onClose: onClose, children: [_jsx("p", { className: "hint", children: "Fix minutes or fouls, mark injuries and late arrivals. Then re-plan from the live screen." }), _jsx("ul", { className: "pl-list", children: roster.map((p) => {
                    const ps = ensurePlayer(game, p.id);
                    const here = game.attendance[p.id] === 'present' || game.attendance[p.id] === 'late';
                    const ms = playedMs(game, p.id, now);
                    const onCourt = !!spotOf(game.court, p.id);
                    return (_jsxs("li", { className: here ? '' : 'away', children: [_jsxs("div", { className: "pl-head", children: [_jsxs("span", { className: "jersey", children: ["#", p.number] }), _jsx("b", { children: p.name }), onCourt && _jsx("span", { className: "tag", children: "on court" }), ps.out && _jsx("span", { className: "tag bad", children: ps.out === 'fouled' ? 'fouled out' : 'injured' })] }), here ? (_jsxs("div", { className: "pl-controls", children: [_jsxs("div", { className: "stepper", children: [_jsx("button", { onClick: () => act((g) => setPlayedMinutes(g, p.id, ms / 60000 - 0.5, Date.now())), children: "\u2212\u00BD" }), _jsxs("output", { className: ms < settings.minMinutes * 60000 ? 'under' : 'ok', children: [fmtMin(ms / 60000), "m"] }), _jsx("button", { onClick: () => act((g) => setPlayedMinutes(g, p.id, ms / 60000 + 0.5, Date.now())), children: "+\u00BD" })] }), _jsxs("div", { className: "stepper", children: [_jsx("button", { onClick: () => act((g) => {
                                                    const cur = ensurePlayer(g, p.id);
                                                    const fouls = Math.max(0, cur.fouls - 1);
                                                    const teamFouls = g.teamFouls.slice();
                                                    teamFouls[g.half] = Math.max(0, (teamFouls[g.half] ?? 0) - 1);
                                                    return {
                                                        ...g,
                                                        teamFouls,
                                                        players: { ...g.players, [p.id]: { ...cur, fouls, out: cur.out === 'fouled' && fouls < settings.foulOutAt ? undefined : cur.out } },
                                                    };
                                                }), children: "\u2212" }), _jsxs("output", { children: ["F", ps.fouls] }), _jsx("button", { onClick: () => act((g) => addFoul(g, p.id, settings)), children: "+" })] }), _jsx("button", { className: `btn small ${ps.out === 'injured' ? 'hot' : 'ghost'}`, onClick: () => act((g) => setOut(g, p.id, ps.out === 'injured' ? undefined : 'injured', Date.now())), children: ps.out === 'injured' ? 'Back in' : 'Injured' }), !onCourt && (_jsx("button", { className: "btn small ghost", onClick: () => act((g) => setAttendance(g, p.id, 'absent')), children: "Left" }))] })) : (_jsx("button", { className: "btn small", onClick: () => act((g) => setAttendance(g, p.id, 'present')), children: "Arrived" }))] }, p.id));
                }) })] }));
}
/** 1 when the spot is in one of the player's roles (1, cutter 2/3, screener 4/5), else 0. Like-for-like subs are by role. */
function fit(p, s) {
    return playsSpot(p, s) ? 1 : 0;
}
/** Plays the "get ready" and "sub now" sounds as the clock crosses each mark for the next planned sub. */
function SubAlerts({ dueInMs, shiftKey, prefs }) {
    const prev = useRef({ key: shiftKey, ms: null });
    useEffect(() => {
        const p = prev.current.key === shiftKey ? prev.current.ms : null;
        prev.current = { key: shiftKey, ms: dueInMs };
        if (!prefs.on)
            return;
        const kind = alertCrossing(p, dueInMs, prefs.leadSec * 1000);
        if (kind === 'warn')
            playWarn(prefs.vibrate);
        else if (kind === 'now')
            playNow(prefs.vibrate);
    }, [dueInMs, shiftKey, prefs]);
    return null;
}
function AlertsPop({ prefs, onChange, onClose }) {
    const setLead = (n) => onChange({ ...prefs, leadSec: Math.min(180, Math.max(0, n)) });
    return (_jsxs("div", { className: "alerts-pop", children: [_jsxs("label", { className: "check-row", children: [_jsx("input", { type: "checkbox", checked: prefs.on, onChange: (e) => onChange({ ...prefs, on: e.target.checked }) }), "Sub sounds"] }), _jsxs("div", { className: "stepper-row", children: [_jsx("span", { children: "Get-ready sound before each sub" }), _jsxs("div", { className: "stepper", children: [_jsx("button", { type: "button", onClick: () => setLead(prefs.leadSec - 15), "aria-label": "Earlier warning off", children: "\u2212" }), _jsx("output", { children: prefs.leadSec ? `${prefs.leadSec}s` : 'off' }), _jsx("button", { type: "button", onClick: () => setLead(prefs.leadSec + 15), "aria-label": "Warn earlier", children: "+" })] })] }), _jsxs("label", { className: "check-row", children: [_jsx("input", { type: "checkbox", checked: prefs.vibrate, onChange: (e) => onChange({ ...prefs, vibrate: e.target.checked }) }), "Vibrate too (Android only)"] }), _jsxs("div", { className: "alerts-test", children: [_jsx("button", { type: "button", onClick: () => playWarn(prefs.vibrate), children: "Test get-ready" }), _jsx("button", { type: "button", onClick: () => playNow(prefs.vibrate), children: "Test sub now" }), _jsx("button", { type: "button", onClick: onClose, children: "Done" })] }), _jsx("p", { className: "hint", children: "Keep the app open: the screen stays on while the clock runs." })] }));
}
