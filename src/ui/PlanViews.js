import { Fragment as _Fragment, jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { SPOTS } from '../domain/types';
import { fmtMin } from '../domain/planner';
const GROUP = { 1: 'top', 2: 'wing', 3: 'wing', 4: 'low', 5: 'low' };
const halfName = (h) => (h === 0 ? '1st half' : h === 1 ? '2nd half' : `Half ${h + 1}`);
const clock = (m) => `${Math.floor(m)}:${String(Math.round((m % 1) * 60)).padStart(2, '0')}`;
function onCourt(sh) {
    const m = new Map();
    for (const sp of SPOTS) {
        const id = sh.lineup[sp];
        if (id)
            m.set(id, sp);
    }
    return m;
}
/** Option A: what the coach does at each whistle. Who goes in, who comes out. */
export function SubSheet({ shifts, names, current, played }) {
    return (_jsx("ol", { className: "subsheet", children: shifts.map((sh, i) => {
            const now = onCourt(sh);
            const first = i === 0 || shifts[i - 1].half !== sh.half;
            const prev = first ? new Map() : onCourt(shifts[i - 1]);
            const ins = [...now].filter(([id]) => !prev.has(id));
            const outs = [...prev.keys()].filter((id) => !now.has(id));
            const moved = [...now].filter(([id, sp]) => prev.has(id) && prev.get(id) !== sp);
            return (_jsxs("li", { className: `ss-row ${played(i) ? 'played' : ''} ${i === current ? 'now' : ''}`, children: [_jsxs("div", { className: "ss-time", children: [_jsx("b", { children: clock(sh.startMin) }), _jsx("span", { children: halfName(sh.half) })] }), _jsx("div", { className: "ss-body", children: first ? (_jsxs("div", { className: "ss-start", children: [_jsx("span", { className: "ss-label", children: "Start" }), [...now].sort((a, b) => a[1] - b[1]).map(([id, sp]) => (_jsxs("span", { className: "ss-name", children: [_jsx("i", { className: `sp ${GROUP[sp]}`, children: sp }), names.get(id)] }, id)))] })) : (_jsxs(_Fragment, { children: [_jsxs("div", { className: "ss-in", children: [_jsx("span", { className: "ss-label", children: "In" }), ins.sort((a, b) => a[1] - b[1]).map(([id, sp]) => (_jsxs("span", { className: "ss-name", children: [_jsx("i", { className: `sp ${GROUP[sp]}`, children: sp }), names.get(id)] }, id))), !ins.length && _jsx("span", { className: "muted", children: "no change" })] }), outs.length > 0 && (_jsxs("div", { className: "ss-out", children: [_jsx("span", { className: "ss-label", children: "Out" }), outs.map((id) => (_jsx("span", { className: "ss-name", children: names.get(id) }, id)))] })), moved.length > 0 && (_jsx("div", { className: "ss-moved", children: moved.map(([id, sp]) => `${names.get(id)} moves to ${sp}`).join(' · ') }))] })) })] }, i));
        }) }));
}
/** Option B: one row per shift, one column per spot. New arrivals highlighted. */
export function LineupTable({ shifts, names, current, played }) {
    return (_jsxs("table", { className: "lt", children: [_jsx("thead", { children: _jsxs("tr", { children: [_jsx("th", {}), SPOTS.map((sp) => (_jsx("th", { children: _jsx("i", { className: `sp ${GROUP[sp]}`, children: sp }) }, sp)))] }) }), _jsx("tbody", { children: shifts.map((sh, i) => {
                    const first = i === 0 || shifts[i - 1].half !== sh.half;
                    const prev = first ? null : onCourt(shifts[i - 1]);
                    return [
                        first ? (_jsx("tr", { className: "lt-half", children: _jsx("td", { colSpan: 6, children: halfName(sh.half) }) }, `h${i}`)) : null,
                        _jsxs("tr", { className: `${played(i) ? 'played' : ''} ${i === current ? 'now' : ''}`, children: [_jsx("td", { className: "lt-time", children: clock(sh.startMin) }), SPOTS.map((sp) => {
                                    const id = sh.lineup[sp];
                                    const isNew = !!id && !!prev && !prev.has(id);
                                    return (_jsx("td", { className: isNew ? 'new' : '', children: id ? names.get(id) : '—' }, sp));
                                })] }, i),
                    ];
                }) })] }));
}
/** Option C: each player's stints as bars on a game clock, so long stretches stand out. */
export function Timeline({ shifts, players, names, minutes, minMinutes, current, played, maxPlayMin }) {
    const halves = [...new Set(shifts.map((s) => s.half))];
    const halfLen = Math.max(...shifts.map((s) => s.startMin + s.durationMin));
    const GAP = 3; // % of width for halftime
    const span = (100 - GAP * (halves.length - 1)) / halves.length;
    const x = (half, min) => half * (span + GAP) + (min / halfLen) * span;
    const rows = players
        .map((p) => {
        const stints = [];
        shifts.forEach((sh, i) => {
            const sp = onCourt(sh).get(p.id);
            if (!sp)
                return;
            const last = stints[stints.length - 1];
            if (last && last.i1 === i - 1) {
                last.to = sh.startMin + sh.durationMin;
                last.i1 = i;
                if (!last.spots.includes(sp))
                    last.spots.push(sp);
                if (last.half !== sh.half)
                    last.to = sh.startMin + sh.durationMin;
            }
            else
                stints.push({ half: sh.half, from: sh.startMin, to: sh.startMin + sh.durationMin, spots: [sp], i0: i, i1: i });
        });
        return { p, stints };
    })
        .sort((a, b) => (a.stints[0]?.i0 ?? 99) - (b.stints[0]?.i0 ?? 99) || a.p.primarySpot - b.p.primarySpot);
    const nowX = current >= 0 && shifts[current] ? x(shifts[current].half, shifts[current].startMin) : null;
    return (_jsxs("div", { className: "tl", children: [_jsxs("div", { className: "tl-axis", children: [_jsx("span", {}), _jsx("div", { className: "tl-track", children: halves.map((h) => (_jsx("span", { className: "tl-halflabel", style: { left: `${x(h, 0)}%`, width: `${span}%` }, children: halfName(h) }, h))) }), _jsx("span", { className: "tl-min", children: "Min" })] }), rows.map(({ p, stints }) => {
                const m = minutes[p.id] ?? 0;
                return (_jsxs("div", { className: "tl-row", children: [_jsx("span", { className: "tl-name", children: names.get(p.id) }), _jsxs("div", { className: "tl-track", children: [halves.map((h) => (_jsx("span", { className: "tl-lane", style: { left: `${x(h, 0)}%`, width: `${span}%` } }, h))), stints.flatMap((st, k) => {
                                    // A stint that crosses halftime is drawn as two joined pieces.
                                    const pieces = [];
                                    for (let i = st.i0; i <= st.i1; i++) {
                                        const sh = shifts[i];
                                        const last = pieces[pieces.length - 1];
                                        if (last && last.half === sh.half)
                                            last.to = sh.startMin + sh.durationMin;
                                        else
                                            pieces.push({ half: sh.half, from: sh.startMin, to: sh.startMin + sh.durationMin });
                                    }
                                    const len = pieces.reduce((t, pc) => t + pc.to - pc.from, 0);
                                    const long = maxPlayMin ? len > maxPlayMin + 1e-6 : st.i1 - st.i0 + 1 > 2;
                                    const isPlayed = played(st.i1);
                                    return pieces.map((pc, j) => (_jsx("span", { className: `tl-bar ${GROUP[st.spots[0]]} ${long ? 'long' : ''} ${isPlayed ? 'played' : ''} ${pieces.length > 1 ? (j === 0 ? 'cont-r' : 'cont-l') : ''}`, style: { left: `${x(pc.half, pc.from)}%`, width: `${x(pc.half, pc.to) - x(pc.half, pc.from)}%` }, children: j === 0 ? `${st.spots.join('/')} · ${fmtMin(len)}m` : '' }, `${k}-${j}`)));
                                }), nowX !== null && _jsx("span", { className: "tl-now", style: { left: `${nowX}%` } })] }), _jsx("span", { className: `tl-min ${m < minMinutes ? 'under' : ''}`, children: fmtMin(m) })] }, p.id));
            }), _jsxs("p", { className: "hint", children: ["Bars are time on court, labeled spot \u00B7 minutes in a row. A red outline means ", maxPlayMin ? `more than ${fmtMin(maxPlayMin)} minutes straight` : 'more than 2 shifts straight', "."] })] }));
}
