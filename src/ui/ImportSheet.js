import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { useState } from 'react';
import { encodeTeamLink, exportTeam, importTeam, parseTeamFile, remapIds } from '../domain/teamFile';
import { uid, useStore } from '../store';
import { Sheet } from './common';
export function ImportSheet(props) {
    const { state, set } = useStore();
    const [text, setText] = useState(props.initialText ?? '');
    const [msg, setMsg] = useState(null);
    const preview = (() => {
        try {
            return text.trim() ? parseTeamFile(text) : null;
        }
        catch {
            return null;
        }
    })();
    const doImport = () => {
        try {
            const file = parseTeamFile(text);
            const res = importTeam(state.roster, file, uid);
            const fix = (v) => remapIds(v, res.merged);
            set((s) => ({
                ...s,
                roster: res.roster,
                opening: file.opening ? res.opening : fix(s.opening),
                closing: file.closing ? res.closing : fix(s.closing),
                game: fix(s.game),
                undo: fix(s.undo),
                savedPlans: fix(s.savedPlans),
            }));
            const extras = [file.opening && 'starting five', file.closing && 'closing five'].filter(Boolean).join(' and ');
            const dupes = Object.keys(res.merged).length;
            setMsg({
                ok: true,
                text: `Imported: ${res.added} added, ${res.updated} updated${extras ? `, plus the ${extras}` : ''}.` +
                    (dupes ? ` Removed ${dupes} duplicate player${dupes === 1 ? '' : 's'}.` : ''),
            });
            setText('');
        }
        catch (e) {
            setMsg({ ok: false, text: e.message });
        }
    };
    const copy = async (value, what) => {
        try {
            await navigator.clipboard.writeText(value);
            setMsg({ ok: true, text: `${what} copied.` });
        }
        catch {
            setText(value);
            setMsg({ ok: true, text: `Couldn't reach the clipboard, so the ${what.toLowerCase()} is in the box above to copy by hand.` });
        }
    };
    const file = exportTeam(state.roster, state.closing, state.opening);
    const link = `${location.origin}${location.pathname}#import=${encodeTeamLink(file)}`;
    return (_jsx(Sheet, { title: "Import / export team", onClose: props.onClose, children: _jsxs("div", { className: "form", children: [_jsx("p", { className: "hint", children: "Paste team text here. Players are matched by name, so importing again updates them instead of adding duplicates." }), _jsx("textarea", { className: "paste", value: text, onChange: (e) => setText(e.target.value), placeholder: '#22 Leo: 1\n#42 Ari: cutter\n#5 Theo: screener\n#40 Miles: 1, cutter', spellCheck: false, autoCapitalize: "off", autoCorrect: "off" }), _jsx("button", { className: "btn big", onClick: doImport, disabled: !text.trim(), children: preview ? `Import ${preview.players.length} players` : 'Import' }), msg && _jsx("p", { className: `banner ${msg.ok ? '' : 'warn'}`, children: msg.text }), _jsx("h2", { children: "Back up or share" }), _jsx("p", { className: "hint", children: "Your team is saved on this phone only. Copy it to keep a backup or to load it on another device." }), _jsxs("div", { className: "btn-row", children: [_jsx("button", { className: "btn ghost", onClick: () => copy(JSON.stringify(file, null, 1), 'Team text'), disabled: !state.roster.length, children: "Copy team text" }), _jsx("button", { className: "btn ghost", onClick: () => copy(link, 'Import link'), disabled: !state.roster.length, children: "Copy import link" })] })] }) }));
}
