export function emptyDoc() {
    return {
        players: {},
        opening: { v: null, t: 0 },
        closing: { v: null, t: 0 },
        settings: { v: null, t: 0 },
        past: {},
    };
}
const newer = (a, b) => {
    if (!a)
        return b;
    if (!b)
        return a;
    if (b.t !== a.t)
        return b.t > a.t ? b : a;
    // Same timestamp: prefer a deletion, then a stable order so every device agrees.
    if ((a.v === null) !== (b.v === null))
        return a.v === null ? a : b;
    return JSON.stringify(a.v) >= JSON.stringify(b.v) ? a : b;
};
export function mergeDocs(a, b) {
    const players = {};
    for (const id of new Set([...Object.keys(a.players), ...Object.keys(b.players)])) {
        players[id] = newer(a.players[id], b.players[id]);
    }
    return {
        players,
        opening: newer(a.opening, b.opening),
        closing: newer(a.closing, b.closing),
        settings: newer(a.settings, b.settings),
        past: mergePast(a.past, b.past),
    };
}
/** Union of past games, where a deletion on either side wins. */
function mergePast(a, b) {
    const out = { ...a, ...b };
    for (const id of Object.keys(out)) {
        const da = a[id]?.deleted;
        const db = b[id]?.deleted;
        if (da || db)
            out[id] = da ? a[id] : b[id];
    }
    return out;
}
export function tombstone(g) {
    return { id: g.id, date: g.date, opponent: '', rows: [], deleted: true };
}
export function livePast(doc) {
    return Object.values(doc.past)
        .filter((g) => !g.deleted)
        .sort((a, b) => b.date - a.date);
}
/** Loose shape check for documents coming over the network. */
export function isSharedDoc(x) {
    const d = x;
    const stamped = (s) => !!s && typeof s.t === 'number' && 'v' in s;
    return (!!d &&
        typeof d.players === 'object' &&
        d.players !== null &&
        Object.values(d.players).every(stamped) &&
        stamped(d.opening) &&
        stamped(d.closing) &&
        stamped(d.settings) &&
        typeof d.past === 'object' &&
        d.past !== null);
}
export function rosterOf(doc) {
    return Object.values(doc.players)
        .map((s) => s.v)
        .filter((p) => !!p);
}
/**
 * Stamp whatever changed between two local versions of the team data.
 * `prev` is the doc as last stamped; returns a new doc only when something changed.
 */
export function stampChanges(prev, next, now) {
    let changed = false;
    const players = { ...prev.players };
    const seen = new Set();
    for (const p of next.roster) {
        seen.add(p.id);
        if (!same(players[p.id]?.v, p)) {
            players[p.id] = { v: p, t: now };
            changed = true;
        }
    }
    for (const [id, s] of Object.entries(players)) {
        if (!seen.has(id) && s.v !== null) {
            players[id] = { v: null, t: now };
            changed = true;
        }
    }
    const field = (cur, v) => {
        if (same(cur.v, v))
            return cur;
        changed = true;
        return { v, t: now };
    };
    const opening = field(prev.opening, next.opening);
    const closing = field(prev.closing, next.closing);
    const settings = field(prev.settings, next.settings);
    let past = prev.past;
    const kept = new Set();
    for (const g of next.past) {
        kept.add(g.id);
        if (!past[g.id]) {
            past = { ...past, [g.id]: g };
            changed = true;
        }
    }
    for (const [id, g] of Object.entries(past)) {
        if (!kept.has(id) && !g.deleted) {
            past = { ...past, [id]: tombstone(g) };
            changed = true;
        }
    }
    return changed ? { players, opening, closing, settings, past } : prev;
}
function same(a, b) {
    return JSON.stringify(a) === JSON.stringify(b);
}
