import type { ReactNode } from 'react';
import { fmtMin } from '../domain/planner';
import type { Player, Spot } from '../domain/types';

export const SPOT_GROUPS: { label: string; spots: Spot[] }[] = [
  { label: '1', spots: [1] },
  { label: 'Cutters', spots: [2, 3] },
  { label: 'Screeners', spots: [4, 5] },
];

export const SPOT_NAMES: Record<Spot, string> = {
  1: 'Top: ball handler',
  2: 'Cutter, left',
  3: 'Cutter, right',
  4: 'Screener, left',
  5: 'Screener, right',
};

export function spotsText(p: Pick<Player, 'primarySpot' | 'secondarySpots'>): string {
  return [p.primarySpot, ...p.secondarySpots.filter((s) => s !== p.primarySpot)].join('/');
}

export function SpotGroupPicker(props: {
  value: Spot[];
  onToggle: (s: Spot) => void;
  disabled?: Spot[];
  label: string;
}) {
  return (
    <fieldset className="spot-picker">
      <legend>{props.label}</legend>
      <div className="spot-groups">
        {SPOT_GROUPS.map((g) => (
          <div key={g.label} className="spot-group">
            <div className="spot-group-label">{g.label}</div>
            <div className="spot-group-buttons">
              {g.spots.map((s) => (
                <button
                  type="button"
                  key={s}
                  className={`spot-btn ${props.value.includes(s) ? 'on' : ''}`}
                  aria-pressed={props.value.includes(s)}
                  disabled={props.disabled?.includes(s)}
                  onClick={() => props.onToggle(s)}
                >
                  {s}
                </button>
              ))}
            </div>
          </div>
        ))}
      </div>
    </fieldset>
  );
}

export function Sheet(props: { title: string; onClose: () => void; children: ReactNode }) {
  return (
    <div className="sheet-backdrop" onClick={props.onClose}>
      <div className="sheet" role="dialog" aria-label={props.title} onClick={(e) => e.stopPropagation()}>
        <div className="sheet-head">
          <h2>{props.title}</h2>
          <button className="btn ghost" onClick={props.onClose}>
            Done
          </button>
        </div>
        <div className="sheet-body">{props.children}</div>
      </div>
    </div>
  );
}

export function Min({ ms }: { ms: number }) {
  return <>{fmtMin(ms / 60000)}</>;
}

export function clock(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`;
}
