import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { SPOTS } from '../domain/types';
import { SPOT_NAMES } from './common';
/** Choose a player for each spot. Picking someone already used moves them. */
export function LineupPicker(props) {
    const lu = props.value ?? {};
    const set = (spot, id) => {
        const next = { ...lu };
        for (const s of SPOTS)
            if (id && next[s] === id)
                next[s] = null;
        next[spot] = id || null;
        props.onChange(SPOTS.some((s) => next[s]) ? next : null);
    };
    return (_jsxs("div", { className: "lineup-picker", children: [SPOTS.map((s) => (_jsxs("label", { className: "lineup-row", children: [_jsx("span", { className: "chip-spot", children: s }), _jsx("span", { className: "lineup-spot-name", children: SPOT_NAMES[s] }), _jsxs("select", { value: lu[s] ?? '', onChange: (e) => set(s, e.target.value), children: [_jsx("option", { value: "", children: "\u2014" }), props.players.map((p) => (_jsx("option", { value: p.id, children: p.name }, p.id)))] })] }, s))), props.value && (_jsx("button", { type: "button", className: "btn ghost small", onClick: () => props.onChange(null), children: "Clear" }))] }));
}
