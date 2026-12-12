import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { useState } from 'react';
import { emptyDoc } from '../domain/shared';
import { applyShared, useStore } from '../store';
import { createTeam, joinTeam } from '../sync';
import { Sheet } from './common';
function ago(t) {
    if (!t)
        return 'not yet';
    const s = Math.round((Date.now() - t) / 1000);
    if (s < 60)
        return 'just now';
    if (s < 3600)
        return `${Math.round(s / 60)} min ago`;
    return new Date(t).toLocaleString([], { weekday: 'short', hour: 'numeric', minute: '2-digit' });
}
export function ShareSheet(props) {
    const { state, set } = useStore();
    const { team } = state;
    const [joinCode, setJoinCode] = useState('');
    const [busy, setBusy] = useState(false);
    const [err, setErr] = useState(null);
    const [confirm, setConfirm] = useState(null);
    const [copied, setCopied] = useState(false);
    const run = async (fn) => {
        setErr(null);
        if (!navigator.onLine)
            return setErr("You're offline. Try again when you have a connection.");
        setBusy(true);
        try {
            await fn();
        }
        catch (e) {
            setErr(e.message);
        }
        finally {
            setBusy(false);
        }
    };
    const share = () => run(async () => {
        const { code } = await createTeam(state.shared);
        set((s) => ({ ...s, team: { code: code, lastSync: Date.now(), error: null } }));
    });
    const join = () => run(async () => {
        const code = joinCode.trim().toUpperCase();
        const { doc } = await joinTeam(code);
        set((s) => ({
            ...applyShared({ ...s, roster: [], shared: emptyDoc() }, doc),
            team: { code, lastSync: Date.now(), error: null },
        }));
        setConfirm(null);
    });
    if (team.code) {
        const offline = !navigator.onLine;
        return (_jsx(Sheet, { title: "Shared team", onClose: props.onClose, children: _jsxs("div", { className: "form", children: [_jsx("p", { className: "hint", children: "Anyone with this code can see and edit the roster, lineups and rules. Only give it to coaches." }), _jsx("div", { className: "team-code", children: team.code }), _jsx("button", { className: "btn ghost", onClick: async () => {
                            await navigator.clipboard?.writeText(team.code).catch(() => { });
                            setCopied(true);
                        }, children: copied ? 'Copied' : 'Copy code' }), _jsx("p", { className: `banner ${team.error ? 'warn' : ''}`, children: offline
                            ? `Offline. Changes stay on this phone and sync when you're back online. Last synced ${ago(team.lastSync)}.`
                            : team.error
                                ? `Couldn't sync: ${team.error}`
                                : `Synced ${ago(team.lastSync)}.` }), _jsx("button", { className: "btn", disabled: busy || offline, onClick: () => run(props.syncNow), children: "Sync now" }), _jsx("p", { className: "hint", children: "Live games stay on this phone. Finished game summaries are shared." }), confirm === 'leave' ? (_jsx("button", { className: "btn danger", onClick: () => {
                            set((s) => ({ ...s, team: { code: null, lastSync: null, error: null } }));
                            setConfirm(null);
                        }, children: "Tap again: stop syncing (keeps the team on this phone)" })) : (_jsx("button", { className: "btn ghost", onClick: () => setConfirm('leave'), children: "Stop sharing on this phone" })), err && _jsx("p", { className: "banner warn", children: err })] }) }));
    }
    return (_jsx(Sheet, { title: "Share team", onClose: props.onClose, children: _jsxs("div", { className: "form", children: [_jsx("p", { className: "hint", children: "Share your roster, lineups and rules with another coach. Each phone keeps working offline and syncs when it has a connection." }), _jsx("button", { className: "btn big", disabled: busy || !state.roster.length, onClick: share, children: "Share this team" }), _jsx("h2", { children: "Join a team" }), _jsxs("label", { children: ["Team code", _jsx("input", { value: joinCode, onChange: (e) => setJoinCode(e.target.value), placeholder: "ABCDE-FGHJK", autoCapitalize: "characters", autoCorrect: "off", spellCheck: false })] }), confirm === 'join' ? (_jsx("button", { className: "btn danger", disabled: busy, onClick: join, children: "Tap again: replace this phone's team with the shared one" })) : (_jsx("button", { className: "btn", disabled: busy || joinCode.replace(/[^a-z0-9]/gi, '').length !== 10, onClick: () => (state.roster.length ? setConfirm('join') : join()), children: "Join" })), err && _jsx("p", { className: "banner warn", children: err })] }) }));
}
