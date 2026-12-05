import { SPOTS, type Lineup, type Player, type Spot } from '../domain/types';
import { SPOT_NAMES } from './common';

/** Choose a player for each spot. Picking someone already used moves them. */
export function LineupPicker(props: { players: Player[]; value: Lineup | null; onChange: (l: Lineup | null) => void }) {
  const lu = props.value ?? {};
  const set = (spot: Spot, id: string) => {
    const next: Lineup = { ...lu };
    for (const s of SPOTS) if (id && next[s] === id) next[s] = null;
    next[spot] = id || null;
    props.onChange(SPOTS.some((s) => next[s]) ? next : null);
  };
  return (
    <div className="lineup-picker">
      {SPOTS.map((s) => (
        <label key={s} className="lineup-row">
          <span className="chip-spot">{s}</span>
          <span className="lineup-spot-name">{SPOT_NAMES[s]}</span>
          <select value={lu[s] ?? ''} onChange={(e) => set(s, e.target.value)}>
            <option value="">—</option>
            {props.players.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </label>
      ))}
      {props.value && (
        <button type="button" className="btn ghost small" onClick={() => props.onChange(null)}>
          Clear
        </button>
      )}
    </div>
  );
}
