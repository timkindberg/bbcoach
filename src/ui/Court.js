import { Fragment as _Fragment, jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { SPOTS } from '../domain/types';
// Basket at the top, as if standing at half court facing the hoop.
// The coach's set: cutters (2/3) start down by the basket, screeners (4/5) start up high and come down to screen.
const POS = {
    1: [50, 66],
    2: [22, 17],
    3: [78, 17],
    4: [17, 44],
    5: [83, 44],
};
const W = 32;
const H = 17;
export function Court(props) {
    return (_jsxs("svg", { className: "court", viewBox: "0 0 100 80", preserveAspectRatio: "xMidYMid meet", role: "group", "aria-label": "Court", children: [_jsx("rect", { x: "0.5", y: "0.5", width: "99", height: "79", rx: "2", className: "court-floor" }), _jsx("rect", { x: "34", y: "0.5", width: "32", height: "38", className: "court-line" }), _jsx("path", { d: "M34 38.5 A16 16 0 0 0 66 38.5", className: "court-line" }), _jsx("path", { d: "M6 0.5 L6 14 A44 44 0 0 0 94 14 L94 0.5", className: "court-line" }), _jsx("line", { x1: "42", y1: "4", x2: "58", y2: "4", className: "court-line strong" }), _jsx("circle", { cx: "50", cy: "7", r: "2.6", className: "court-rim" }), SPOTS.map((s) => {
                const [cx, cy] = POS[s];
                const t = props.tokens[s];
                const sel = props.selected === s;
                return (_jsxs("g", { className: `token ${t ? `st-${t.status}` : 'empty'} ${t?.leaving ? 'leaving' : ''} ${t?.starting ? 'starting' : ''} ${t?.pick ? 'pick' : ''} ${t?.dim ? 'dim' : ''} ${sel ? 'sel' : ''} ${t?.out ? 'out' : ''} ${!t && props.highlightEmpty ? 'target' : ''}`, onClick: () => props.onTap(s), role: "button", "aria-label": t ? `Spot ${s}: ${t.name}` : `Spot ${s}: empty`, children: [_jsx("rect", { x: cx - W / 2, y: cy - H / 2, width: W, height: H, rx: "3", className: "token-bg" }), _jsx("circle", { cx: cx - W / 2 + 1, cy: cy - H / 2 + 1, r: "3.6", className: `token-spot ${t?.offSpot ? 'off' : ''}` }), _jsx("text", { x: cx - W / 2 + 1, y: cy - H / 2 + 2.3, className: "token-spot-num", children: s }), t ? (_jsxs(_Fragment, { children: [_jsx("text", { x: cx + 1.5, y: cy - 0.6, className: "token-name", ...(t.name.length > 7 ? { textLength: W - 7, lengthAdjust: 'spacingAndGlyphs' } : {}), children: t.name }), t.pick && (_jsxs(_Fragment, { children: [_jsx("rect", { x: cx + W / 2 - 11, y: cy - H / 2 - 2.5, width: "12", height: "5", rx: "1.2", className: "pick-tag" }), _jsx("text", { x: cx + W / 2 - 5, y: cy - H / 2 + 1.3, className: "pick-text", children: "BEST" })] })), t.leaving && !t.pick && (_jsxs(_Fragment, { children: [_jsx("rect", { x: cx + W / 2 - 9, y: cy - H / 2 - 2.5, width: "10", height: "5", rx: "1.2", className: "leaving-tag" }), _jsx("text", { x: cx + W / 2 - 4, y: cy - H / 2 + 1.3, className: "leaving-text", children: "OUT" })] })), _jsx("text", { x: cx, y: cy + 5.4, className: "token-sub", children: t.out ? 'FOULED OUT' : (t.subText ?? `${t.minutes}m${t.fouls ? ` · F${t.fouls}` : ''}`) })] })) : (_jsx("text", { x: cx, y: cy + 1.8, className: "token-sub", children: "empty" }))] }, s));
            })] }));
}
