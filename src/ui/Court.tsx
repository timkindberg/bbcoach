import type { MinuteStatus } from '../domain/game';
import { SPOTS, type Spot } from '../domain/types';

export interface CourtToken {
  name: string;
  number: string;
  minutes: string;
  fouls: number;
  status: MinuteStatus;
  out: boolean;
  offSpot: boolean;
  /** Coming off at the next sub. */
  leaving?: boolean;
  /** Before tip-off: part of the five taking the floor. */
  starting?: boolean;
  /** Suggested player to take off for the selected bench player. */
  pick?: boolean;
  /** Selected bench player doesn't list this spot. */
  dim?: boolean;
  /** Replaces the minutes line. */
  subText?: string;
  /** Who takes this spot at the next sub, drawn as a ghost chip stuck to this one. */
  ghost?: string;
}

// Basket at the top, as if standing at half court facing the hoop.
// The coach's set: cutters (2/3) start down by the basket, screeners (4/5) start up high and come down to screen.
const POS: Record<Spot, [number, number]> = {
  1: [50, 66],
  2: [22, 17],
  3: [78, 17],
  4: [17, 44],
  5: [83, 44],
};

const W = 32;
const H = 17;
const GW = 30;
const GH = 11;

/** Ghost chips hang under their spot, except spot 1 (bottom of the court), whose ghost sits just above it, clear of its OUT tag. */
function ghostBox(s: Spot): [number, number] {
  const [cx, cy] = POS[s];
  return [cx - GW / 2, s === 1 ? cy - H / 2 - GH - 2.5 : cy + H / 2 - 1.5];
}

export function Court(props: {
  tokens: Partial<Record<Spot, CourtToken | null>>;
  selected: Spot | null;
  highlightEmpty: boolean;
  /** Ghost chips for empty spots (a token carries its own). */
  ghosts?: Partial<Record<Spot, string>>;
  onTap: (s: Spot) => void;
}) {
  return (
    <svg className="court" viewBox="0 0 100 80" preserveAspectRatio="xMidYMid meet" role="group" aria-label="Court">
      <rect x="0.5" y="0.5" width="99" height="79" rx="2" className="court-floor" />
      {/* lane */}
      <rect x="34" y="0.5" width="32" height="38" className="court-line" />
      <path d="M34 38.5 A16 16 0 0 0 66 38.5" className="court-line" />
      {/* 3pt arc */}
      <path d="M6 0.5 L6 14 A44 44 0 0 0 94 14 L94 0.5" className="court-line" />
      {/* basket */}
      <line x1="42" y1="4" x2="58" y2="4" className="court-line strong" />
      <circle cx="50" cy="7" r="2.6" className="court-rim" />
      {SPOTS.map((s) => {
        const [cx, cy] = POS[s];
        const t = props.tokens[s];
        const sel = props.selected === s;
        return (
          <g
            key={s}
            className={`token ${t ? `st-${t.status}` : 'empty'} ${t?.leaving ? 'leaving' : ''} ${t?.starting ? 'starting' : ''} ${t?.pick ? 'pick' : ''} ${t?.dim ? 'dim' : ''} ${sel ? 'sel' : ''} ${t?.out ? 'out' : ''} ${!t && props.highlightEmpty ? 'target' : ''}`}
            onClick={() => props.onTap(s)}
            role="button"
            aria-label={t ? `Spot ${s}: ${t.name}` : `Spot ${s}: empty`}
          >
            <rect x={cx - W / 2} y={cy - H / 2} width={W} height={H} rx="3" className="token-bg" />
            <circle cx={cx - W / 2 + 1} cy={cy - H / 2 + 1} r="3.6" className={`token-spot ${t?.offSpot ? 'off' : ''}`} />
            <text x={cx - W / 2 + 1} y={cy - H / 2 + 2.3} className="token-spot-num">
              {s}
            </text>
            {t ? (
              <>
                <text
                  x={cx + 1.5}
                  y={cy - 0.6}
                  className="token-name"
                  {...(t.name.length > 7 ? { textLength: W - 7, lengthAdjust: 'spacingAndGlyphs' } : {})}
                >
                  {t.name}
                </text>
                {t.pick && (
                  <>
                    <rect x={cx + W / 2 - 11} y={cy - H / 2 - 2.5} width="12" height="5" rx="1.2" className="pick-tag" />
                    <text x={cx + W / 2 - 5} y={cy - H / 2 + 1.3} className="pick-text">
                      BEST
                    </text>
                  </>
                )}
                {t.leaving && !t.pick && (
                  <>
                    <rect x={cx + W / 2 - 9} y={cy - H / 2 - 2.5} width="10" height="5" rx="1.2" className="leaving-tag" />
                    <text x={cx + W / 2 - 4} y={cy - H / 2 + 1.3} className="leaving-text">
                      OUT
                    </text>
                  </>
                )}
                <text x={cx} y={cy + 5.4} className="token-sub">
                  {t.out ? 'FOULED OUT' : (t.subText ?? `${t.minutes}m${t.fouls ? ` · F${t.fouls}` : ''}`)}
                </text>
              </>
            ) : (
              <text x={cx} y={cy + 1.8} className="token-sub">
                empty
              </text>
            )}
          </g>
        );
      })}
      {SPOTS.map((s) => {
        const g = props.tokens[s]?.ghost ?? (props.ghosts?.[s] || undefined);
        if (!g) return null;
        const [x, y] = ghostBox(s);
        return (
          <g key={`g${s}`} className="ghost" onClick={() => props.onTap(s)} aria-label={`${g} goes in at spot ${s}`}>
            {s === 1 && <line x1={x + GW / 2} y1={y + GH} x2={x + GW / 2} y2={y + GH + 4} className="ghost-link" />}
            <rect x={x} y={y} width={GW} height={GH} rx="2.5" className="ghost-bg" />
            <rect x={x + 1.4} y={y + 2.3} width="7.6" height={GH - 4.6} rx="1.2" className="ghost-tag" />
            <text x={x + 5.2} y={y + GH / 2 + 1.3} className="ghost-tag-text">
              IN
            </text>
            <text
              x={x + 9 + (GW - 9) / 2}
              y={y + GH / 2 + 1.9}
              className="ghost-name"
              {...(g.length > 5 ? { textLength: GW - 11.5, lengthAdjust: 'spacingAndGlyphs' } : {})}
            >
              {g}
            </text>
          </g>
        );
      })}
    </svg>
  );
}
