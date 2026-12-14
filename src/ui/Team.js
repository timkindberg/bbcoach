import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { useState } from 'react';
import { DEFAULT_SETTINGS } from '../domain/types';
import { uid, useStore } from '../store';
import { ROLE_HINT, ROLE_LABEL, ROLE_SHORT, ROLES, hasRole, playerRoles, setMainRole, toggleRole } from '../domain/roles';
import { Sheet, SpotGroupPicker, spotsText } from './common';
import { ImportSheet } from './ImportSheet';
import { ShareSheet } from './ShareSheet';
const SAMPLE = [
    { name: 'Ava', number: '3', primarySpot: 1, secondarySpots: [2] },
    { name: 'Ben', number: '5', primarySpot: 2, secondarySpots: [1, 3] },
    { name: 'Cam', number: '11', primarySpot: 3, secondarySpots: [2, 4] },
    { name: 'Dev', number: '14', primarySpot: 4, secondarySpots: [5, 3] },
    { name: 'Eli', number: '21', primarySpot: 5, secondarySpots: [4] },
    { name: 'Fran', number: '7', primarySpot: 2, secondarySpots: [3, 5] },
    { name: 'Gabe', number: '23', primarySpot: 4, secondarySpots: [3, 5] },
    { name: 'Hana', number: '10', primarySpot: 3, secondarySpots: [1, 2] },
    { name: 'Iris', number: '33', primarySpot: 5, secondarySpots: [4] },
];
export function Team({ pendingImport, clearPending, syncNow, }) {
    const { state, set } = useStore();
    const [editing, setEditing] = useState(null);
    const [showSettings, setShowSettings] = useState(false);
    const [showImport, setShowImport] = useState(false);
    const [showShare, setShowShare] = useState(false);
    const roster = [...state.roster].sort((a, b) => Number(a.number) - Number(b.number) || a.name.localeCompare(b.name));
    const save = (p) => set((s) => ({
        ...s,
        roster: s.roster.some((x) => x.id === p.id) ? s.roster.map((x) => (x.id === p.id ? p : x)) : [...s.roster, p],
    }));
    const remove = (id) => set((s) => ({ ...s, roster: s.roster.filter((x) => x.id !== id) }));
    return (_jsxs("div", { className: "screen scroll", children: [_jsxs("div", { className: "screen-head", children: [_jsx("h1", { children: "Team" }), _jsxs("div", { className: "btn-row", children: [_jsx("button", { className: `btn small ${state.team.code ? (state.team.error ? 'hot' : 'go') : 'ghost'}`, onClick: () => setShowShare(true), children: state.team.code ? 'Shared' : 'Share' }), _jsx("button", { className: "btn ghost small", onClick: () => setShowImport(true), children: "Import" }), _jsx("button", { className: "btn ghost small", onClick: () => setShowSettings(true), children: "Rules" })] })] }), roster.length === 0 && (_jsxs("div", { className: "empty", children: [_jsx("p", { children: "No players yet." }), _jsx("button", { className: "btn", onClick: () => set((s) => ({ ...s, roster: SAMPLE.map((p) => ({ ...p, id: uid() })) })), children: "Add a sample team to try it out" })] })), roster.length > 0 && (_jsxs("p", { className: "hint role-help", children: ["Tap ", _jsx("b", { children: "1" }), ", ", _jsx("b", { children: "Cut" }), " or ", _jsx("b", { children: "Scr" }), " to set each kid's roles (filled = main role). Cutters play spots 2/3, screeners 4/5, and plans keep kids in their roles. Tap ", _jsx("b", { children: "\u2605" }), " for core players.", _jsx("span", { className: "role-counts", children: ROLES.map((r) => `${ROLE_LABEL[r]}: ${roster.filter((p) => hasRole(p, r)).length}`).join(' · ') })] })), _jsx("ul", { className: "roster", children: roster.map((p) => {
                    const roles = playerRoles(p);
                    return (_jsxs("li", { className: "roster-row", children: [_jsxs("button", { className: "roster-open", onClick: () => setEditing(p), children: [_jsxs("span", { className: "jersey", children: ["#", p.number] }), _jsx("span", { className: "roster-name", children: p.name })] }), _jsxs("div", { className: "role-chips", role: "group", "aria-label": `${p.name}'s roles`, children: [ROLES.map((r) => (_jsx("button", { className: `role-chip ${roles[0] === r ? 'role-main' : roles.includes(r) ? 'on' : ''}`, "aria-pressed": roles.includes(r), title: `${ROLE_LABEL[r]} (${ROLE_HINT[r]})`, onClick: () => save(toggleRole(p, r)), children: ROLE_SHORT[r] }, r))), _jsx("button", { className: `role-chip core-chip ${p.core ? 'on' : ''}`, "aria-pressed": !!p.core, title: "Core player: plans keep a minimum number of core kids on court", onClick: () => save({ ...p, core: p.core ? undefined : true }), children: "\u2605" })] })] }, p.id));
                }) }), _jsx("button", { className: "btn big", onClick: () => setEditing('new'), children: "+ Add player" }), editing && (_jsx(PlayerEditor, { player: editing === 'new' ? null : editing, onClose: () => setEditing(null), onSave: (p) => {
                    save(p);
                    setEditing(null);
                }, onDelete: (id) => {
                    remove(id);
                    setEditing(null);
                } })), (showImport || pendingImport) && (_jsx(ImportSheet, { initialText: pendingImport ?? undefined, onClose: () => {
                    setShowImport(false);
                    clearPending?.();
                } })), showShare && _jsx(ShareSheet, { onClose: () => setShowShare(false), syncNow: syncNow }), showSettings && (_jsx(SettingsSheet, { settings: state.settings, onChange: (settings) => set((s) => ({ ...s, settings })), onClose: () => setShowSettings(false) }))] }));
}
function PlayerEditor(props) {
    const [name, setName] = useState(props.player?.name ?? '');
    const [number, setNumber] = useState(props.player?.number ?? '');
    const [primary, setPrimary] = useState(props.player?.primarySpot ?? 1);
    const [secondary, setSecondary] = useState(props.player?.secondarySpots ?? []);
    const [tier, setTier] = useState(props.player?.tier);
    const [confirmDelete, setConfirmDelete] = useState(false);
    const spotsNow = { primarySpot: primary, secondarySpots: secondary.filter((x) => x !== primary) };
    const roles = playerRoles(spotsNow);
    const setSpots = (x) => {
        setPrimary(x.primarySpot);
        setSecondary(x.secondarySpots);
    };
    const valid = name.trim().length > 0;
    return (_jsx(Sheet, { title: props.player ? 'Edit player' : 'Add player', onClose: props.onClose, children: _jsxs("form", { className: "form", onSubmit: (e) => {
                e.preventDefault();
                if (!valid)
                    return;
                props.onSave({
                    id: props.player?.id ?? uid(),
                    name: name.trim(),
                    number: number.trim(),
                    primarySpot: primary,
                    secondarySpots: secondary.filter((s) => s !== primary),
                    tier,
                    core: props.player?.core,
                });
            }, children: [_jsxs("div", { className: "row2", children: [_jsxs("label", { className: "grow", children: ["Name", _jsx("input", { value: name, onChange: (e) => setName(e.target.value), autoFocus: !props.player, required: true })] }), _jsxs("label", { className: "narrow", children: ["Jersey #", _jsx("input", { value: number, inputMode: "numeric", onChange: (e) => setNumber(e.target.value) })] })] }), _jsxs("fieldset", { className: "spot-picker", children: [_jsx("legend", { children: "Roles (tap any that fit)" }), _jsx("div", { className: "role-pick", children: ROLES.map((r) => (_jsxs("button", { type: "button", className: `role-btn ${roles.includes(r) ? 'on' : ''}`, "aria-pressed": roles.includes(r), onClick: () => setSpots(toggleRole(spotsNow, r)), children: [_jsx("b", { children: ROLE_LABEL[r] }), _jsx("small", { children: ROLE_HINT[r] })] }, r))) })] }), roles.length > 1 && (_jsxs("fieldset", { className: "spot-picker", children: [_jsx("legend", { children: "Main role" }), _jsx("div", { className: "seg small", children: roles.map((r) => (_jsx("button", { type: "button", className: roles[0] === r ? 'on' : '', onClick: () => setSpots(setMainRole(spotsNow, r)), children: ROLE_LABEL[r] }, r))) })] })), _jsxs("details", { className: "tier", children: [_jsxs("summary", { children: ["Exact spots (optional): ", spotsText(spotsNow)] }), _jsx("p", { className: "hint", children: "Roles cover this. Only change it if a kid should favour one side." }), _jsx(SpotGroupPicker, { label: "Primary spot", value: [primary], onToggle: (s) => {
                                setPrimary(s);
                                setSecondary((x) => x.filter((y) => y !== s));
                            } }), _jsx(SpotGroupPicker, { label: "Can also play", value: secondary, disabled: [primary], onToggle: (s) => setSecondary((x) => (x.includes(s) ? x.filter((y) => y !== s) : [...x, s])) })] }), _jsxs("details", { className: "tier", children: [_jsx("summary", { children: "Balancing (optional)" }), _jsx("p", { className: "hint", children: "Only used to spread players evenly across shifts. Never shown during games." }), _jsx("div", { className: "seg", children: [undefined, 1, 2, 3].map((t) => (_jsx("button", { type: "button", className: tier === t ? 'on' : '', onClick: () => setTier(t), children: t ?? 'None' }, t ?? 0))) })] }), _jsx("button", { className: "btn big", type: "submit", disabled: !valid, children: "Save" }), props.player &&
                    (confirmDelete ? (_jsxs("button", { type: "button", className: "btn danger", onClick: () => props.onDelete(props.player.id), children: ["Tap again to remove ", props.player.name] })) : (_jsx("button", { type: "button", className: "btn ghost", onClick: () => setConfirmDelete(true), children: "Remove player" })))] }) }));
}
const SETTING_FIELDS = [
    { key: 'halfMinutes', label: 'Minutes per half', min: 4, max: 30 },
    { key: 'halves', label: 'Halves', min: 1, max: 4 },
    { key: 'shiftsPerHalf', label: 'Shifts per half', min: 1, max: 8 },
    { key: 'minMinutes', label: 'Minimum minutes per player', min: 0, max: 40 },
    { key: 'onCourt', label: 'Players on court', min: 3, max: 5 },
    { key: 'foulOutAt', label: 'Foul out at', min: 1, max: 10 },
    { key: 'timeoutsPerHalf', label: 'Timeouts per half', min: 0, max: 6 },
    { key: 'maxConsecutiveSits', label: 'Max shifts sitting in a row', min: 1, max: 6 },
    { key: 'maxConsecutivePlays', label: 'Max shifts playing in a row (0 = no limit)', min: 0, max: 8 },
];
function SettingsSheet(props) {
    const s = props.settings;
    return (_jsx(Sheet, { title: "League rules", onClose: props.onClose, children: _jsxs("div", { className: "form", children: [SETTING_FIELDS.map((f) => {
                    const v = s[f.key];
                    const setV = (n) => props.onChange({
                        ...s,
                        [f.key]: Math.min(f.max, Math.max(f.min, n)),
                        // One shift count for every half replaces any per-half counts from the Plan screen.
                        ...(f.key === 'shiftsPerHalf' || f.key === 'halves' ? { shiftsByHalf: undefined } : {}),
                        // The shift-count stint limits replace the Plan screen's minute limits.
                        ...(f.key === 'maxConsecutiveSits' ? { maxSitMinutes: undefined } : {}),
                        ...(f.key === 'maxConsecutivePlays' ? { maxPlayMinutes: undefined } : {}),
                    });
                    return (_jsxs("div", { className: "stepper-row", children: [_jsx("span", { children: f.label }), _jsxs("div", { className: "stepper", children: [_jsx("button", { type: "button", onClick: () => setV(v - 1), "aria-label": `Decrease ${f.label}`, children: "\u2212" }), _jsx("output", { children: v }), _jsx("button", { type: "button", onClick: () => setV(v + 1), "aria-label": `Increase ${f.label}`, children: "+" })] })] }, f.key));
                }), _jsxs("label", { className: "check-row", children: [_jsx("input", { type: "checkbox", checked: s.effortStats, onChange: (e) => props.onChange({ ...s, effortStats: e.target.checked }) }), "Track effort stats (deflections, rebounds, assists)"] }), _jsx("button", { type: "button", className: "btn ghost", onClick: () => props.onChange(DEFAULT_SETTINGS), children: "Reset to defaults" })] }) }));
}
