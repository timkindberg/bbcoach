import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { useEffect, useState } from 'react';
import { decodeTeamLink } from './domain/teamFile';
import { StoreProvider, useStore } from './store';
import { useTeamSync } from './sync';
import { Live } from './ui/Live';
import { PlanScreen } from './ui/PlanScreen';
import { Summary } from './ui/Summary';
import { Team } from './ui/Team';
const TABS = [
    { id: 'team', label: 'Team' },
    { id: 'plan', label: 'Plan' },
    { id: 'live', label: 'Live' },
    { id: 'summary', label: 'Summary' },
];
/** Read and clear a #import=… link so the team loads in one tap. */
function takeImportLink() {
    const m = location.hash.match(/^#import=([A-Za-z0-9_-]+)/);
    if (!m)
        return null;
    history.replaceState(null, '', location.pathname + location.search);
    try {
        return decodeTeamLink(m[1]);
    }
    catch {
        return null;
    }
}
function Shell() {
    const { state, set } = useStore();
    const syncNow = useTeamSync();
    const [pendingImport, setPendingImport] = useState(takeImportLink);
    const tab = pendingImport ? 'team' : state.tab;
    useEffect(() => {
        const onHash = () => {
            const text = takeImportLink();
            if (text)
                setPendingImport(text);
        };
        window.addEventListener('hashchange', onHash);
        return () => window.removeEventListener('hashchange', onHash);
    }, []);
    const running = state.game?.runningSince != null;
    return (_jsxs("div", { className: "app", children: [_jsxs("main", { className: "main", children: [tab === 'team' && _jsx(Team, { syncNow: syncNow, pendingImport: pendingImport, clearPending: () => { setPendingImport(null); set((s) => ({ ...s, tab: 'team' })); } }), tab === 'plan' && _jsx(PlanScreen, {}), tab === 'live' && _jsx(Live, {}), tab === 'summary' && _jsx(Summary, {})] }), _jsx("nav", { className: "nav", children: TABS.map((t) => (_jsxs("button", { className: tab === t.id ? 'on' : '', "aria-current": tab === t.id ? 'page' : undefined, onClick: () => {
                        setPendingImport(null);
                        set((s) => ({ ...s, tab: t.id }));
                    }, children: [t.label, t.id === 'live' && running && _jsx("span", { className: "dot", "aria-label": "clock running" })] }, t.id))) })] }));
}
export default function App() {
    return (_jsx(StoreProvider, { children: _jsx(Shell, {}) }));
}
