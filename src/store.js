import { jsx as _jsx } from "react/jsx-runtime";
import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { emptyDoc, livePast, rosterOf, stampChanges } from './domain/shared';
import { DEFAULT_SETTINGS } from './domain/types';
const KEY = 'bbcoach:v1';
const UNDO_LIMIT = 40;
function initial() {
    return {
        version: 1,
        roster: [],
        closing: null,
        opening: null,
        settings: DEFAULT_SETTINGS,
        game: null,
        undo: [],
        past: [],
        tab: 'team',
        shared: emptyDoc(),
        team: { code: null, lastSync: null, error: null },
    };
}
/** Record which shared fields changed so other phones can merge them. */
export function withStamps(s, now = Date.now()) {
    const shared = stampChanges(s.shared, s, now);
    return shared === s.shared ? s : { ...s, shared };
}
/** Replace the local team data with a (merged) shared doc. */
export function applyShared(s, doc) {
    const incoming = rosterOf(doc);
    const byId = new Map(incoming.map((p) => [p.id, p]));
    const roster = [
        ...s.roster.filter((p) => byId.has(p.id)).map((p) => byId.get(p.id)),
        ...incoming.filter((p) => !s.roster.some((x) => x.id === p.id)),
    ];
    const next = {
        ...s,
        roster,
        opening: doc.opening.v,
        closing: doc.closing.v,
        settings: doc.settings.v ? { ...DEFAULT_SETTINGS, ...doc.settings.v } : s.settings,
        past: livePast(doc),
        shared: doc,
    };
    // Anything the doc didn't cover (e.g. settings missing) gets stamped now.
    return withStamps(next);
}
export function load() {
    try {
        const raw = localStorage.getItem(KEY);
        if (!raw)
            return initial();
        const parsed = JSON.parse(raw);
        if (parsed.version !== 1)
            return initial();
        return withStamps({ ...initial(), ...parsed, settings: { ...DEFAULT_SETTINGS, ...parsed.settings } });
    }
    catch {
        return initial();
    }
}
const StoreCtx = createContext(null);
export function StoreProvider({ children }) {
    const [state, setState] = useState(load);
    const first = useRef(true);
    useEffect(() => {
        if (first.current) {
            first.current = false;
            return;
        }
        try {
            localStorage.setItem(KEY, JSON.stringify(state));
        }
        catch {
            // Storage full or blocked: keep working in memory.
        }
    }, [state]);
    const set = useCallback((fn) => setState((s) => withStamps(fn(s))), []);
    const act = useCallback((fn) => setState((s) => {
        if (!s.game)
            return s;
        const next = fn(s.game);
        if (next === s.game)
            return s;
        return { ...s, game: next, undo: [...s.undo, s.game].slice(-UNDO_LIMIT) };
    }), []);
    const undo = useCallback(() => setState((s) => {
        if (!s.undo.length)
            return s;
        return { ...s, game: s.undo[s.undo.length - 1], undo: s.undo.slice(0, -1) };
    }), []);
    return _jsx(StoreCtx.Provider, { value: { state, set, act, undo }, children: children });
}
export function useStore() {
    const c = useContext(StoreCtx);
    if (!c)
        throw new Error('StoreProvider missing');
    return c;
}
/** Current time, ticking while `active`. */
export function useNow(active, ms = 500) {
    const [now, setNow] = useState(() => Date.now());
    useEffect(() => {
        setNow(Date.now());
        if (!active)
            return;
        const t = setInterval(() => setNow(Date.now()), ms);
        return () => clearInterval(t);
    }, [active, ms]);
    return now;
}
export function uid() {
    return Math.random().toString(36).slice(2, 10);
}
