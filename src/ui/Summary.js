import { Fragment as _Fragment, jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { useState } from 'react';
import { STAT_LABELS, summarize } from '../domain/game';
import { fmtMin } from '../domain/planner';
import { useStore } from '../store';
export function Summary() {
    const { state, set } = useStore();
    const { game, roster, settings, past } = state;
    const [confirm, setConfirm] = useState(false);
    const [openPast, setOpenPast] = useState(null);
    const [confirmDelete, setConfirmDelete] = useState(null);
    const rows = game && game.phase !== 'pregame' ? summarize(roster, game, settings, Date.now()) : [];
    const showStats = settings.effortStats || rows.some((r) => r.stats.defl + r.stats.reb + r.stats.ast > 0);
    return (_jsxs("div", { className: "screen scroll", children: [_jsxs("div", { className: "screen-head", children: [_jsx("h1", { children: "Summary" }), game?.opponent && _jsxs("span", { className: "muted", children: ["vs ", game.opponent] })] }), rows.length ? (_jsxs(_Fragment, { children: [game.phase !== 'final' && _jsx("p", { className: "banner", children: "Game in progress. These numbers are live." }), _jsx(SummaryTable, { rows: rows, showStats: showStats, minMinutes: settings.minMinutes }), game.phase === 'final' &&
                        (confirm ? (_jsx("button", { className: "btn big", onClick: () => set((s) => ({
                                ...s,
                                past: [{ id: game.id, date: game.createdAt, opponent: game.opponent, rows }, ...s.past],
                                game: null,
                                undo: [],
                                tab: 'plan',
                            })), children: "Save and start a new game" })) : (_jsx("button", { className: "btn big", onClick: () => setConfirm(true), children: "Finish game" })))] })) : (_jsx("p", { className: "empty", children: "No game in progress." })), past.length > 0 && (_jsxs("section", { children: [_jsx("h2", { children: "Past games" }), _jsx("ul", { className: "past", children: past.map((g) => (_jsxs("li", { children: [_jsxs("button", { className: "roster-row", onClick: () => setOpenPast(openPast === g.id ? null : g.id), children: [_jsx("span", { children: new Date(g.date).toLocaleDateString() }), _jsx("span", { className: "roster-name", children: g.opponent ? `vs ${g.opponent}` : 'Game' }), _jsx("span", { className: "muted", children: g.rows.filter((r) => !r.met).length ? `${g.rows.filter((r) => !r.met).length} under min` : 'all met' })] }), openPast === g.id && (_jsxs(_Fragment, { children: [_jsx(SummaryTable, { rows: g.rows, showStats: g.rows.some((r) => r.stats.defl + r.stats.reb + r.stats.ast > 0), minMinutes: settings.minMinutes }), _jsx("button", { className: `btn ${confirmDelete === g.id ? 'danger' : 'ghost'} delete-past`, onClick: () => {
                                                if (confirmDelete !== g.id)
                                                    return setConfirmDelete(g.id);
                                                set((s) => ({ ...s, past: s.past.filter((x) => x.id !== g.id) }));
                                                setConfirmDelete(null);
                                                setOpenPast(null);
                                            }, children: confirmDelete === g.id ? 'Tap again to delete this game' : 'Delete this game' })] }))] }, g.id))) })] }))] }));
}
function SummaryTable({ rows, showStats, minMinutes }) {
    const sorted = [...rows].sort((a, b) => b.minutes - a.minutes);
    const keys = Object.keys(STAT_LABELS);
    return (_jsxs("table", { className: "summary", children: [_jsx("thead", { children: _jsxs("tr", { children: [_jsx("th", { children: "Player" }), _jsx("th", { children: "Min" }), _jsx("th", { children: "Fouls" }), _jsxs("th", { title: `At least ${minMinutes} minutes`, children: [minMinutes, "+"] }), showStats && keys.map((k) => _jsx("th", { children: k === 'defl' ? 'Defl' : k === 'reb' ? 'Reb' : 'Ast' }, k))] }) }), _jsx("tbody", { children: sorted.map((r) => (_jsxs("tr", { className: r.met ? '' : 'under', children: [_jsxs("td", { children: [_jsxs("span", { className: "jersey", children: ["#", r.number] }), " ", r.name] }), _jsx("td", { children: fmtMin(r.minutes) }), _jsx("td", { children: r.fouls }), _jsx("td", { children: r.met ? '✓' : '✗' }), showStats && keys.map((k) => _jsx("td", { children: r.stats[k] }, k))] }, r.id))) })] }));
}
