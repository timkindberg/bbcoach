import { SPOTS, type Player, type Shift, type Spot } from '../domain/types';
import { fmtMin } from '../domain/planner';

type ViewProps = {
  shifts: Shift[];
  players: Player[];
  names: Map<string, string>;
  minutes: Record<string, number>;
  minMinutes: number;
  current: number;
  played: (i: number) => boolean;
  /** Longest a kid should play in a row, in minutes (0/undefined: flag stints over 2 shifts). */
  maxPlayMin?: number;
};

const GROUP: Record<Spot, string> = { 1: 'top', 2: 'wing', 3: 'wing', 4: 'low', 5: 'low' };
const halfName = (h: number) => (h === 0 ? '1st half' : h === 1 ? '2nd half' : `Half ${h + 1}`);
const clock = (m: number) => `${Math.floor(m)}:${String(Math.round((m % 1) * 60)).padStart(2, '0')}`;

/** Core kids first, then balancing level (3 = strongest; no level counts as 2, like the planner), then name A–Z. */
export const byCoreLevelName = (names: Map<string, string>) => (a: Player, b: Player) =>
  Number(!!b.core) - Number(!!a.core) ||
  (b.tier ?? 2) - (a.tier ?? 2) ||
  (names.get(a.id) ?? '').localeCompare(names.get(b.id) ?? '');

function onCourt(sh: Shift): Map<string, Spot> {
  const m = new Map<string, Spot>();
  for (const sp of SPOTS) {
    const id = sh.lineup[sp];
    if (id) m.set(id, sp);
  }
  return m;
}

/** Option A: what the coach does at each whistle. Who goes in, who comes out. */
export function SubSheet({ shifts, names, current, played }: ViewProps) {
  return (
    <ol className="subsheet">
      {shifts.map((sh, i) => {
        const now = onCourt(sh);
        const first = i === 0 || shifts[i - 1].half !== sh.half;
        const prev = first ? new Map<string, Spot>() : onCourt(shifts[i - 1]);
        const ins = [...now].filter(([id]) => !prev.has(id));
        const outs = [...prev.keys()].filter((id) => !now.has(id));
        const moved = [...now].filter(([id, sp]) => prev.has(id) && prev.get(id) !== sp);
        return (
          <li key={i} className={`ss-row ${played(i) ? 'played' : ''} ${i === current ? 'now' : ''}`}>
            <div className="ss-time">
              <b>{clock(sh.startMin)}</b>
              <span>{halfName(sh.half)}</span>
            </div>
            <div className="ss-body">
              {first ? (
                <div className="ss-start">
                  <span className="ss-label">Start</span>
                  {[...now].sort((a, b) => a[1] - b[1]).map(([id, sp]) => (
                    <span key={id} className="ss-name">
                      <i className={`sp ${GROUP[sp]}`}>{sp}</i>
                      {names.get(id)}
                    </span>
                  ))}
                </div>
              ) : (
                <>
                  <div className="ss-in">
                    <span className="ss-label">In</span>
                    {ins.sort((a, b) => a[1] - b[1]).map(([id, sp]) => (
                      <span key={id} className="ss-name">
                        <i className={`sp ${GROUP[sp]}`}>{sp}</i>
                        {names.get(id)}
                      </span>
                    ))}
                    {!ins.length && <span className="muted">no change</span>}
                  </div>
                  {outs.length > 0 && (
                    <div className="ss-out">
                      <span className="ss-label">Out</span>
                      {outs.map((id) => (
                        <span key={id} className="ss-name">{names.get(id)}</span>
                      ))}
                    </div>
                  )}
                  {moved.length > 0 && (
                    <div className="ss-moved">
                      {moved.map(([id, sp]) => `${names.get(id)} moves to ${sp}`).join(' · ')}
                    </div>
                  )}
                </>
              )}
            </div>
          </li>
        );
      })}
    </ol>
  );
}

/** Option B: one row per shift, one column per spot. New arrivals highlighted. */
export function LineupTable({ shifts, names, current, played }: ViewProps) {
  return (
    <table className="lt">
      <thead>
        <tr>
          <th />
          {SPOTS.map((sp) => (
            <th key={sp}>
              <i className={`sp ${GROUP[sp]}`}>{sp}</i>
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {shifts.map((sh, i) => {
          const first = i === 0 || shifts[i - 1].half !== sh.half;
          const prev = first ? null : onCourt(shifts[i - 1]);
          return [
            first ? (
              <tr key={`h${i}`} className="lt-half">
                <td colSpan={6}>{halfName(sh.half)}</td>
              </tr>
            ) : null,
            <tr key={i} className={`${played(i) ? 'played' : ''} ${i === current ? 'now' : ''}`}>
              <td className="lt-time">{clock(sh.startMin)}</td>
              {SPOTS.map((sp) => {
                const id = sh.lineup[sp];
                const isNew = !!id && !!prev && !prev.has(id);
                return (
                  <td key={sp} className={isNew ? 'new' : ''}>
                    {id ? (
                      <>
                        <i className={`sp ${GROUP[sp]}`}>{sp}</i>
                        {names.get(id)}
                      </>
                    ) : (
                      '—'
                    )}
                  </td>
                );
              })}
            </tr>,
          ];
        })}
      </tbody>
    </table>
  );
}

/** Option C: each player's stints as bars on a game clock, so long stretches stand out. */
export function Timeline({ shifts, players, names, minutes, minMinutes, current, played, maxPlayMin }: ViewProps) {
  const halves = [...new Set(shifts.map((s) => s.half))];
  const halfLen = Math.max(...shifts.map((s) => s.startMin + s.durationMin));
  const GAP = 3; // % of width for halftime
  const span = (100 - GAP * (halves.length - 1)) / halves.length;
  const x = (half: number, min: number) => half * (span + GAP) + (min / halfLen) * span;
  const rows = players
    .map((p) => {
      const stints: { half: number; from: number; to: number; spots: Spot[]; i0: number; i1: number }[] = [];
      shifts.forEach((sh, i) => {
        const sp = onCourt(sh).get(p.id);
        if (!sp) return;
        const last = stints[stints.length - 1];
        if (last && last.i1 === i - 1) {
          last.to = sh.startMin + sh.durationMin;
          last.i1 = i;
          if (!last.spots.includes(sp)) last.spots.push(sp);
          if (last.half !== sh.half) last.to = sh.startMin + sh.durationMin;
        } else stints.push({ half: sh.half, from: sh.startMin, to: sh.startMin + sh.durationMin, spots: [sp], i0: i, i1: i });
      });
      return { p, stints };
    })
    .sort((a, b) => byCoreLevelName(names)(a.p, b.p));
  const nowX = current >= 0 && shifts[current] ? x(shifts[current].half, shifts[current].startMin) : null;

  return (
    <div className="tl">
      <div className="tl-axis">
        <span />
        <div className="tl-track">
          {halves.map((h) => (
            <span key={h} className="tl-halflabel" style={{ left: `${x(h, 0)}%`, width: `${span}%` }}>
              {halfName(h)}
            </span>
          ))}
        </div>
        <span className="tl-min">Min</span>
      </div>
      {rows.map(({ p, stints }) => {
        const m = minutes[p.id] ?? 0;
        return (
          <div key={p.id} className="tl-row">
            <span className="tl-name">{names.get(p.id)}</span>
            <div className="tl-track">
              {halves.map((h) => (
                <span key={h} className="tl-lane" style={{ left: `${x(h, 0)}%`, width: `${span}%` }} />
              ))}
              {stints.flatMap((st, k) => {
                // A stint that crosses halftime is drawn as two joined pieces.
                const pieces: { half: number; from: number; to: number }[] = [];
                for (let i = st.i0; i <= st.i1; i++) {
                  const sh = shifts[i];
                  const last = pieces[pieces.length - 1];
                  if (last && last.half === sh.half) last.to = sh.startMin + sh.durationMin;
                  else pieces.push({ half: sh.half, from: sh.startMin, to: sh.startMin + sh.durationMin });
                }
                const len = pieces.reduce((t, pc) => t + pc.to - pc.from, 0);
                const long = maxPlayMin ? len > maxPlayMin + 1e-6 : st.i1 - st.i0 + 1 > 2;
                const isPlayed = played(st.i1);
                return pieces.map((pc, j) => (
                  <span
                    key={`${k}-${j}`}
                    className={`tl-bar ${GROUP[st.spots[0]]} ${long ? 'long' : ''} ${isPlayed ? 'played' : ''} ${pieces.length > 1 ? (j === 0 ? 'cont-r' : 'cont-l') : ''}`}
                    style={{ left: `${x(pc.half, pc.from)}%`, width: `${x(pc.half, pc.to) - x(pc.half, pc.from)}%` }}
                  >
                    {j === 0 ? `${st.spots.join('/')} · ${fmtMin(len)}m` : ''}
                  </span>
                ));
              })}
              {nowX !== null && <span className="tl-now" style={{ left: `${nowX}%` }} />}
            </div>
            <span className={`tl-min ${m < minMinutes ? 'under' : ''}`}>{fmtMin(m)}</span>
          </div>
        );
      })}
      <p className="hint">Bars are time on court, labeled spot · minutes in a row. A red outline means {maxPlayMin ? `more than ${fmtMin(maxPlayMin)} minutes straight` : 'more than 2 shifts straight'}.</p>
    </div>
  );
}
