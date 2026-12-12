import { Fragment as _Fragment, jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { fmtMin } from '../domain/planner';
export const SPOT_GROUPS = [
    { label: '1', spots: [1] },
    { label: 'Cutters', spots: [2, 3] },
    { label: 'Screeners', spots: [4, 5] },
];
export const SPOT_NAMES = {
    1: 'Top: ball handler',
    2: 'Cutter, left',
    3: 'Cutter, right',
    4: 'Screener, left',
    5: 'Screener, right',
};
export function spotsText(p) {
    return [p.primarySpot, ...p.secondarySpots.filter((s) => s !== p.primarySpot)].join('/');
}
export function SpotGroupPicker(props) {
    return (_jsxs("fieldset", { className: "spot-picker", children: [_jsx("legend", { children: props.label }), _jsx("div", { className: "spot-groups", children: SPOT_GROUPS.map((g) => (_jsxs("div", { className: "spot-group", children: [_jsx("div", { className: "spot-group-label", children: g.label }), _jsx("div", { className: "spot-group-buttons", children: g.spots.map((s) => (_jsx("button", { type: "button", className: `spot-btn ${props.value.includes(s) ? 'on' : ''}`, "aria-pressed": props.value.includes(s), disabled: props.disabled?.includes(s), onClick: () => props.onToggle(s), children: s }, s))) })] }, g.label))) })] }));
}
export function Sheet(props) {
    return (_jsx("div", { className: "sheet-backdrop", onClick: props.onClose, children: _jsxs("div", { className: "sheet", role: "dialog", "aria-label": props.title, onClick: (e) => e.stopPropagation(), children: [_jsxs("div", { className: "sheet-head", children: [_jsx("h2", { children: props.title }), _jsx("button", { className: "btn ghost", onClick: props.onClose, children: "Done" })] }), _jsx("div", { className: "sheet-body", children: props.children })] }) }));
}
export function Min({ ms }) {
    return _jsx(_Fragment, { children: fmtMin(ms / 60000) });
}
export function clock(ms) {
    const total = Math.max(0, Math.floor(ms / 1000));
    return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`;
}
