import { Fragment as _Fragment, jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { useMemo, useState } from 'react';
import { applyShift, newGame, pregameInput, pregamePlan, presentPlayers, setAttendance, } from '../domain/game';
import { cellPlayer, swapCells } from '../domain/planEdit';
import { fmtMin, lineupIds, shiftLabel, shiftsInHalf, validatePlan } from '../domain/planner';
import { SPOTS } from '../domain/types';
import { uid, useStore } from '../store';
import { applySavedPlan, savePlan } from '../domain/savedPlans';
import { LineupPicker } from './LineupPicker';
import { shortNames } from '../domain/names';
import { LineupTable, SubSheet, Timeline } from './PlanViews';
const VIEWS = [
    { v: 'subs', label: 'A · Sub sheet' },
    { v: 'table', label: 'B · Lineup table' },
    { v: 'timeline', label: 'C · Timeline' },
    { v: 'chart', label: 'Grid' },
    { v: 'shifts', label: 'Edit by shift' },
];
const ATT = [
    { v: 'present', label: 'Here' },
    { v: 'late', label: '2nd half' },
    { v: 'absent', label: 'Out' },
];
export function PlanScreen() {
    const { state, set, act } = useStore();
    const { game, roster, settings } = state;
    const [sel, setSel] = useState(null);
    const [msg, setMsg] = useState(null);
    const [confirmDiscard, setConfirmDiscard] = useState(false);
    const [view, setView] = useState('subs');
    const validation = useMemo(() => {
        if (!game?.plan)
            return null;
        return validatePlan(pregameInput(roster, game, settings, state.closing, state.opening), game.plan);
    }, [game, roster, settings, state.closing, state.opening]);
    if (!game) {
        return (_jsxs("div", { className: "screen scroll", children: [_jsx("div", { className: "screen-head", children: _jsx("h1", { children: "Game plan" }) }), roster.length < 5 ? (_jsx("p", { className: "empty", children: "Add at least 5 players on the Team tab first." })) : (_jsxs(_Fragment, { children: [_jsx("button", { className: "btn big", onClick: () => set((s) => ({ ...s, game: newGame(s.roster, s.settings), undo: [] })), children: "Start a new game" }), _jsx(SavedPlans, { saved: state.savedPlans ?? [], canSave: false, onUse: (sp) => set((s) => withSavedPlan(s, sp, newGame(s.roster, s.settings))), onDelete: (id) => set((s) => ({ ...s, savedPlans: (s.savedPlans ?? []).filter((x) => x.id !== id) })) })] }))] }));
    }
    const present = presentPlayers(roster, game);
    const byId = new Map(roster.map((p) => [p.id, p]));
    const names = shortNames(roster);
    const live = game.phase !== 'pregame';
    const locked = (shift) => live && shift <= game.appliedShift;
    const generate = () => {
        const { plan } = pregamePlan(roster, game, settings, state.closing, state.opening);
        act((g) => ({ ...g, plan, needsReplan: undefined }));
        setSel(null);
    };
    const tap = (c) => {
        setMsg(null);
        if (!game.plan || locked(c.shift))
            return;
        if (!sel) {
            if (cellPlayer(game.plan, c) || 'spot' in c)
                setSel(c);
            return;
        }
        if (sameCell(sel, c)) {
            setSel(null);
            return;
        }
        const res = swapCells(game.plan, sel, c);
        if (typeof res === 'string')
            setMsg(res);
        else
            act((g) => ({ ...g, plan: res }));
        setSel(null);
    };
    const shiftWarnings = (i) => validation?.warnings.filter((w) => w.shift === i) ?? [];
    const general = validation?.warnings.filter((w) => w.shift === undefined) ?? [];
    return (_jsxs("div", { className: "screen scroll", children: [_jsxs("div", { className: "screen-head", children: [_jsx("h1", { children: "Game plan" }), !live && (_jsx("input", { className: "opponent", placeholder: "Opponent (optional)", value: game.opponent, onChange: (e) => act((g) => ({ ...g, opponent: e.target.value })) }))] }), !live && (_jsxs("section", { children: [_jsxs("h2", { children: ["Who's here? ", _jsxs("span", { className: "muted", children: [present.length, " players"] })] }), _jsx("ul", { className: "attendance", children: roster.map((p) => (_jsxs("li", { children: [_jsxs("span", { className: "jersey", children: ["#", p.number] }), _jsx("span", { className: "att-name", children: p.name }), _jsx("div", { className: "seg small", children: ATT.map((a) => (_jsx("button", { className: game.attendance[p.id] === a.v ? 'on' : '', onClick: () => act((g) => ({ ...setAttendance(g, p.id, a.v), needsReplan: g.plan ? 'Attendance changed' : undefined })), children: a.label }, a.v))) })] }, p.id))) })] })), !live && (_jsxs("details", { className: "lineups", children: [_jsxs("summary", { children: ["Starting & closing lineups", _jsx("span", { className: "muted", style: { marginLeft: 8 }, children: [state.opening && 'start set', state.closing && 'close set'].filter(Boolean).join(', ') || 'optional' })] }), _jsx("p", { className: "hint", children: "The plan tries to start with the first five and finish with the second, as long as everyone still gets their minutes." }), _jsx("h2", { children: "Starting five" }), _jsx(LineupPicker, { players: roster, value: state.opening, onChange: (opening) => set((s) => ({ ...s, opening })) }), _jsx("h2", { children: "Closing five" }), _jsx(LineupPicker, { players: roster, value: state.closing, onChange: (closing) => set((s) => ({ ...s, closing })) })] })), !live && (_jsx(SavedPlans, { saved: state.savedPlans ?? [], canSave: !!game.plan, onSave: (name) => set((s) => s.game
                    ? { ...s, savedPlans: savePlan(s.savedPlans ?? [], name, s.game, s.settings, s.opening, s.closing, uid()) }
                    : s), onUse: (sp) => set((s) => (s.game ? withSavedPlan(s, sp, s.game) : s)), onDelete: (id) => set((s) => ({ ...s, savedPlans: (s.savedPlans ?? []).filter((x) => x.id !== id) })) })), !live && (_jsx(RotationKnobs, { settings: settings, hasClosing: !!state.closing && Object.values(state.closing).some(Boolean), onChange: (patch) => {
                    set((s) => ({ ...s, settings: { ...s.settings, ...patch } }));
                    if (game.plan)
                        act((g) => ({ ...g, needsReplan: 'Rotation settings changed' }));
                } })), !live && (_jsx("button", { className: "btn big", onClick: generate, disabled: present.length < 1, children: game.plan ? 'Re-generate plan' : 'Generate plan' })), !live && game.plan && game.needsReplan && (_jsxs("p", { className: "banner warn", children: [game.needsReplan, " since this plan was made. Re-generate to update it."] })), game.plan && validation && (_jsxs(_Fragment, { children: [_jsx(Warnings, { list: general }), _jsx("div", { className: "view-chips", children: VIEWS.map((v) => (_jsx("button", { className: `vchip ${view === v.v ? 'on' : ''}`, onClick: () => { setView(v.v); setSel(null); }, children: v.label }, v.v))) }), ['subs', 'table', 'timeline'].includes(view) && (() => {
                        const vp = {
                            shifts: game.plan.shifts,
                            players: present,
                            names,
                            minutes: validation.minutes,
                            minMinutes: settings.minMinutes,
                            current: live ? game.appliedShift : -1,
                            played: (i) => locked(i) && i !== game.appliedShift,
                            maxPlayMin: settings.maxPlayMinutes,
                        };
                        return (_jsxs(_Fragment, { children: [view === 'subs' && _jsx(SubSheet, { ...vp }), view === 'table' && _jsx(LineupTable, { ...vp }), view === 'timeline' && _jsx(Timeline, { ...vp }), _jsx(Warnings, { list: validation.warnings.filter((w) => w.shift !== undefined) })] }));
                    })(), msg && _jsx("p", { className: "banner warn", children: msg }), view === 'chart' && (_jsx(RotationChart, { shifts: game.plan.shifts, players: present, names: names, minutes: validation.minutes, minMinutes: settings.minMinutes, warnings: validation.warnings, locked: locked, current: live ? game.appliedShift : -1, lateIds: new Set(present.filter((p) => game.attendance[p.id] === 'late').map((p) => p.id)), sel: sel, onTap: tap })), view === 'chart' && _jsx(Warnings, { list: validation.warnings.filter((w) => w.shift !== undefined) }), view === 'shifts' && (_jsxs(_Fragment, { children: [_jsx("p", { className: "hint", children: "Tap two players to swap them. Same shift swaps spots or subs from the bench; different shifts trade places." }), _jsx("div", { className: "plan-grid", children: game.plan.shifts.map((shift, i) => {
                                    const ws = shiftWarnings(i);
                                    const ids = lineupIds(shift.lineup);
                                    const bench = present.filter((p) => !ids.includes(p.id));
                                    return (_jsxs("div", { className: `plan-shift ${locked(i) ? 'locked' : ''} ${i === game.appliedShift && live ? 'current' : ''}`, children: [_jsxs("div", { className: "plan-shift-head", children: [_jsxs("b", { children: ["Shift ", i + 1] }), " ", _jsxs("span", { className: "muted", children: [shiftLabel(shift), " \u00B7 ", fmtMin(shift.durationMin), " min"] }), locked(i) && _jsx("span", { className: "muted", children: " \u00B7 played" })] }), locked(i) && i !== game.appliedShift ? null : (_jsxs(_Fragment, { children: [_jsx("div", { className: "plan-cells", children: SPOTS.map((spot) => {
                                                            const id = shift.lineup[spot] ?? null;
                                                            const p = id ? byId.get(id) : undefined;
                                                            const bad = ws.some((w) => (w.code === 'unlisted-spot' && w.playerId === id) || (w.code === 'no-spot1' && spot === 1));
                                                            const c = { shift: i, spot };
                                                            return (_jsxs("button", { className: `plan-cell ${bad ? 'bad' : ''} ${sel && sameCell(sel, c) ? 'sel' : ''}`, onClick: () => tap(c), children: [_jsx("span", { className: "spot-num", children: spot }), _jsx("span", { className: "plan-cell-name", children: p ? names.get(p.id) : id ? '?' : '—' })] }, spot));
                                                        }) }), bench.length > 0 && (_jsxs("div", { className: "plan-bench", children: [_jsx("span", { className: "muted", children: "Bench:" }), bench.map((p) => {
                                                                const c = { shift: i, bench: p.id };
                                                                return (_jsx("button", { className: `bench-mini ${sel && sameCell(sel, c) ? 'sel' : ''}`, onClick: () => tap(c), children: names.get(p.id) }, p.id));
                                                            })] })), ws.length > 0 && _jsx(Warnings, { list: ws, compact: true })] }))] }, i));
                                }) })] })), !live && (_jsx("button", { className: "btn big go", onClick: () => set((s) => ({
                            ...s,
                            tab: 'live',
                            undo: [],
                            game: s.game ? { ...applyShift(s.game, 0, Date.now()), phase: 'live' } : s.game,
                        })), children: "Start game" }))] })), !live && (_jsx("button", { className: `btn ${confirmDiscard ? 'danger' : 'ghost'}`, onClick: () => (confirmDiscard ? set((s) => ({ ...s, game: null, undo: [] })) : setConfirmDiscard(true)), children: confirmDiscard ? 'Tap again to discard' : 'Discard this game' }))] }));
}
const GROUP = { 1: 'top', 2: 'wing', 3: 'wing', 4: 'low', 5: 'low' };
/** Players down the side, shifts across the top: a filled box is on court (with their spot), blank is the bench. */
function RotationChart(props) {
    const { shifts, names, minutes, minMinutes, warnings, locked, current, lateIds, sel, onTap } = props;
    const rows = [...props.players].sort((a, b) => a.primarySpot - b.primarySpot || (names.get(a.id) ?? '').localeCompare(names.get(b.id) ?? ''));
    const spotOf = shifts.map((sh) => {
        const m = new Map();
        for (const sp of SPOTS) {
            const id = sh.lineup[sp];
            if (id)
                m.set(id, sp);
        }
        return m;
    });
    const halves = [...new Set(shifts.map((s) => s.half))];
    const changes = shifts.map((_, i) => i === 0 || shifts[i].half !== shifts[i - 1].half
        ? null
        : [...spotOf[i].keys()].filter((id) => !spotOf[i - 1].has(id)).length);
    const bad = (i, id) => warnings.some((w) => w.shift === i && w.playerId === id && w.code === 'unlisted-spot');
    const halfStart = (i) => i > 0 && shifts[i].half !== shifts[i - 1].half;
    const cols = [
        'minmax(56px, max-content)',
        ...shifts.map((_, i) => (halfStart(i) ? '6px minmax(28px, 1fr)' : 'minmax(28px, 1fr)')),
        '30px',
    ].join(' ');
    const gap = (i, key) => (halfStart(i) ? _jsx("div", { className: "rot-gap" }, `gap-${key}-${i}`) : null);
    const colCls = (i) => `${locked(i) && i !== current ? 'played' : ''} ${i === current ? 'now' : ''}`;
    return (_jsxs("div", { className: "rot-wrap", children: [_jsxs("div", { className: "rot", style: { gridTemplateColumns: cols }, children: [_jsx("div", { className: "rot-corner" }), halves.map((h) => {
                        const n = shifts.filter((s) => s.half === h).length;
                        return (_jsx("div", { className: "rot-half", style: { gridColumn: `span ${n + (h > 0 ? 1 : 0)}` }, children: h === 0 ? '1st half' : h === 1 ? '2nd half' : `Half ${h + 1}` }, h));
                    }), _jsx("div", { className: "rot-corner" }), _jsx("div", { className: "rot-head rot-name-head", children: "Player" }), shifts.map((s, i) => [
                        gap(i, 'h'),
                        _jsxs("div", { className: `rot-head ${colCls(i)}`, children: [Math.round(s.startMin), "\u2032"] }, i),
                    ]), _jsx("div", { className: "rot-head rot-total", children: "Min" }), rows.map((p) => {
                        const m = minutes[p.id] ?? 0;
                        return (_jsxs("div", { className: "rot-row", children: [_jsx("div", { className: "rot-name", children: names.get(p.id) }), shifts.map((s, i) => {
                                    const sp = spotOf[i].get(p.id);
                                    const c = sp ? { shift: i, spot: sp } : { shift: i, bench: p.id };
                                    const away = lateIds.has(p.id) && s.half === 0;
                                    const isSel = !!sel && sameCell(sel, c);
                                    return [
                                        gap(i, p.id),
                                        _jsx("button", { className: `rot-cell ${colCls(i)} ${sp ? `on ${GROUP[sp]}` : 'off'} ${away ? 'away' : ''} ${sp && bad(i, p.id) ? 'bad' : ''} ${isSel ? 'sel' : ''}`, onClick: () => onTap(c), "aria-label": `${names.get(p.id)} ${sp ? `plays ${sp}` : 'sits'} in shift ${i + 1}`, children: sp ?? (away ? '–' : '') }, i),
                                    ];
                                }), _jsx("div", { className: `rot-total ${m < minMinutes ? 'under' : ''}`, children: fmtMin(m) })] }, p.id));
                    }), _jsx("div", { className: "rot-foot rot-name", children: "Subs" }), changes.map((n, i) => [
                        gap(i, 'f'),
                        _jsx("div", { className: `rot-foot ${colCls(i)}`, children: n === null ? '' : n }, i),
                    ]), _jsx("div", { className: "rot-foot" })] }), _jsxs("p", { className: "hint rot-legend", children: ["Number = the spot they play (", _jsx("span", { className: "lg top", children: "1" }), " top, ", _jsx("span", { className: "lg wing", children: "2\u00B73" }), " cutters,", ' ', _jsx("span", { className: "lg low", children: "4\u00B75" }), " screeners). Blank = bench. Tap two boxes in the same column to swap, or two numbers in different columns to trade shifts."] })] }));
}
function sameCell(a, b) {
    if (a.shift !== b.shift)
        return false;
    if ('spot' in a && 'spot' in b)
        return a.spot === b.spot;
    if ('bench' in a && 'bench' in b)
        return a.bench === b.bench;
    return false;
}
export function Warnings({ list, compact }) {
    if (!list.length)
        return null;
    return (_jsx("ul", { className: `warnings ${compact ? 'compact' : ''}`, children: list.map((w, i) => (_jsxs("li", { className: w.level, children: [w.level === 'high' ? '⚠ ' : '• ', compact ? w.message.replace(/^H\d [\d:]+: /, '') : w.message] }, i))) }));
}
/** m:ss for a fractional number of minutes (4 -> "4:00", 3.333 -> "3:20"). */
function clock(min) {
    const total = Math.round(min * 60);
    return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`;
}
const HALF_NAME = ['1st half', '2nd half', '3rd quarter', '4th quarter'];
/** One row of segmented chips. */
function Knob(props) {
    return (_jsxs("div", { className: "knob", children: [_jsx("span", { className: "knob-label", children: props.label }), _jsx("div", { className: "seg small", children: props.options.map((o) => (_jsx("button", { className: props.value === o.v ? 'on' : '', onClick: () => props.onPick(o.v), children: o.label }, o.v))) })] }));
}
/** Quick rotation settings right above Generate: shift length per half, closing stretch, core kids, stint limits. */
function RotationKnobs(props) {
    const { settings, onChange } = props;
    const halves = Array.from({ length: settings.halves }, (_, h) => h);
    const counts = halves.map((h) => shiftsInHalf(settings, h));
    const setCount = (h, n) => onChange({ shiftsByHalf: halves.map((x) => (x === h ? n : counts[x])) });
    return (_jsxs("section", { className: "knobs", children: [_jsx("h2", { children: "Rotation" }), halves.map((h) => (_jsx(Knob, { label: `${HALF_NAME[h] ?? `Period ${h + 1}`} shift length`, value: counts[h], options: [...new Set([2, 3, 4, 5, counts[h]])].sort((a, b) => a - b).map((n) => ({ v: n, label: clock(settings.halfMinutes / n) })), onPick: (n) => setCount(h, n) }, h))), _jsx(Knob, { label: `Closing five plays the last${props.hasClosing ? '' : ' (set a closing five above)'}`, value: settings.closingMinutes ?? 0, options: [
                    { v: 0, label: 'Last shift' },
                    { v: 5, label: '5:00' },
                    { v: 10, label: '10:00' },
                ], onPick: (v) => onChange({ closingMinutes: v }) }), _jsx(Knob, { label: "Core kids on court, at least (tap \u2605 on the Team tab)", value: settings.minCore ?? 0, options: [0, 1, 2, 3].map((n) => ({ v: n, label: n ? String(n) : 'Off' })), onPick: (v) => onChange({ minCore: v }) }), _jsx(Knob, { label: "Longest on the bench", value: settings.maxSitMinutes ?? -1, options: [5, 8, 10, 15].map((n) => ({ v: n, label: clock(n) })), onPick: (v) => onChange({ maxSitMinutes: v }) }), _jsx(Knob, { label: "Longest on court (halftime doesn't reset it)", value: settings.maxPlayMinutes ?? -1, options: [5, 8, 10, 15, 0].map((n) => ({ v: n, label: n ? clock(n) : 'No limit' })), onPick: (v) => onChange({ maxPlayMinutes: v }) }), _jsxs("p", { className: "hint", children: [counts.map((c, h) => `${c} shift${c === 1 ? '' : 's'} in the ${HALF_NAME[h] ?? `period ${h + 1}`}`).join(', '), ". Longer shifts mean fewer subs; shorter ones mean shorter sits and fresher legs."] })] }));
}
/** Rotation settings a saved plan brings back (league rules like halves and minutes stay as they are). */
const ROTATION_KEYS = [
    'shiftsPerHalf', 'shiftsByHalf', 'closingMinutes', 'minCore', 'maxSitMinutes', 'maxPlayMinutes',
    'maxConsecutiveSits', 'maxConsecutivePlays',
];
function withSavedPlan(s, sp, game) {
    const settings = { ...s.settings };
    for (const k of ROTATION_KEYS)
        settings[k] = sp.settings[k];
    return {
        ...s,
        settings,
        opening: sp.opening,
        closing: sp.closing,
        game: applySavedPlan(game, sp, s.roster.map((p) => p.id)),
        undo: [],
    };
}
function SavedPlans(props) {
    const [name, setName] = useState('');
    const [confirm, setConfirm] = useState(null);
    const [flash, setFlash] = useState(null);
    if (!props.onSave && !props.saved.length)
        return null;
    const when = (t) => new Date(t).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
    return (_jsxs("details", { className: "lineups saved-plans", open: !props.onSave && props.saved.length > 0, children: [_jsxs("summary", { children: ["Saved plans", _jsx("span", { className: "muted", style: { marginLeft: 8 }, children: props.saved.length ? props.saved.length : 'none yet' })] }), props.onSave && (_jsxs("div", { className: "save-row", children: [_jsx("input", { placeholder: props.canSave ? 'Name this plan, e.g. Full squad' : 'Generate a plan first', value: name, disabled: !props.canSave, onChange: (e) => setName(e.target.value) }), _jsx("button", { className: "btn small", disabled: !props.canSave, onClick: () => {
                            props.onSave(name);
                            setFlash(`Saved "${name.trim() || 'Plan'}"`);
                            setName('');
                        }, children: "Save" })] })), flash && _jsxs("p", { className: "hint", children: [flash, ". Saving with the same name replaces it."] }), props.saved.length > 0 && (_jsx("ul", { className: "saved-list", children: props.saved.map((sp) => (_jsxs("li", { children: [_jsxs("span", { className: "saved-name", children: [sp.name, _jsxs("span", { className: "muted", children: [" \u00B7 ", when(sp.savedAt)] })] }), _jsx("button", { className: "btn small", onClick: () => { props.onUse(sp); setFlash(`Using "${sp.name}"`); }, children: "Use" }), _jsx("button", { className: `btn small ${confirm === sp.id ? 'danger' : 'ghost'}`, onClick: () => (confirm === sp.id ? (props.onDelete(sp.id), setConfirm(null)) : setConfirm(sp.id)), children: confirm === sp.id ? 'Sure?' : 'Delete' })] }, sp.id))) })), _jsx("p", { className: "hint", children: "Saved on this phone. Using one brings back its plan, who's here, start/close fives and rotation settings." })] }));
}
