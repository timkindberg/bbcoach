import { useState } from 'react';
import { encodeTeamLink, exportTeam, importTeam, parseTeamFile, remapIds } from '../domain/teamFile';
import { uid, useStore } from '../store';
import { Sheet } from './common';

export function ImportSheet(props: { initialText?: string; onClose: () => void }) {
  const { state, set } = useStore();
  const [text, setText] = useState(props.initialText ?? '');
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const preview = (() => {
    try {
      return text.trim() ? parseTeamFile(text) : null;
    } catch {
      return null;
    }
  })();

  const doImport = () => {
    try {
      const file = parseTeamFile(text);
      const res = importTeam(state.roster, file, uid);
      const fix = <T,>(v: T) => remapIds(v, res.merged);
      set((s) => ({
        ...s,
        roster: res.roster,
        opening: file.opening ? res.opening : fix(s.opening),
        closing: file.closing ? res.closing : fix(s.closing),
        game: fix(s.game),
        undo: fix(s.undo),
        savedPlans: fix(s.savedPlans),
      }));
      const np = file.pairs?.length ?? 0;
      const extras = [file.opening && 'starting five', file.closing && 'closing five', np && `${np} pair${np === 1 ? '' : 's'}`]
        .filter(Boolean)
        .join(' and ');
      const dupes = Object.keys(res.merged).length;
      setMsg({
        ok: true,
        text:
          `Imported: ${res.added} added, ${res.updated} updated${extras ? `, plus the ${extras}` : ''}.` +
          (dupes ? ` Removed ${dupes} duplicate player${dupes === 1 ? '' : 's'}.` : ''),
      });
      setText('');
    } catch (e) {
      setMsg({ ok: false, text: (e as Error).message });
    }
  };

  const copy = async (value: string, what: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setMsg({ ok: true, text: `${what} copied.` });
    } catch {
      setText(value);
      setMsg({ ok: true, text: `Couldn't reach the clipboard, so the ${what.toLowerCase()} is in the box above to copy by hand.` });
    }
  };

  const file = exportTeam(state.roster, state.closing, state.opening);
  const link = `${location.origin}${location.pathname}#import=${encodeTeamLink(file)}`;

  return (
    <Sheet title="Import / export team" onClose={props.onClose}>
      <div className="form">
        <p className="hint">
          Paste team text here. Players are matched by name, so importing again updates them instead of adding duplicates.
        </p>
        <textarea
          className="paste"
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder={'#22 Leo: 1\n#42 Ari: cutter\n#5 Theo: screener\n#40 Miles: 1, cutter'}
          spellCheck={false}
          autoCapitalize="off"
          autoCorrect="off"
        />
        <button className="btn big" onClick={doImport} disabled={!text.trim()}>
          {preview ? `Import ${preview.players.length} players` : 'Import'}
        </button>
        {msg && <p className={`banner ${msg.ok ? '' : 'warn'}`}>{msg.text}</p>}
        <h2>Back up or share</h2>
        <p className="hint">Your team is saved on this phone only. Copy it to keep a backup or to load it on another device.</p>
        <div className="btn-row">
          <button className="btn ghost" onClick={() => copy(JSON.stringify(file, null, 1), 'Team text')} disabled={!state.roster.length}>
            Copy team text
          </button>
          <button className="btn ghost" onClick={() => copy(link, 'Import link')} disabled={!state.roster.length}>
            Copy import link
          </button>
        </div>
      </div>
    </Sheet>
  );
}
