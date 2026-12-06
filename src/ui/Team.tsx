import { useState } from 'react';
import { DEFAULT_SETTINGS, type Player, type Settings, type Spot, type Tier } from '../domain/types';
import { uid, useStore } from '../store';
import { Sheet, SpotGroupPicker, spotsText } from './common';
import { ImportSheet } from './ImportSheet';
import { ShareSheet } from './ShareSheet';

const SAMPLE: Omit<Player, 'id'>[] = [
  { name: 'Ava', number: '3', primarySpot: 1, secondarySpots: [2] },
  { name: 'Ben', number: '5', primarySpot: 2, secondarySpots: [1, 3] },
  { name: 'Cam', number: '11', primarySpot: 3, secondarySpots: [2, 4] },
  { name: 'Dev', number: '14', primarySpot: 4, secondarySpots: [5, 3] },
  { name: 'Eli', number: '21', primarySpot: 5, secondarySpots: [4] },
  { name: 'Fran', number: '7', primarySpot: 2, secondarySpots: [3, 5] },
  { name: 'Gabe', number: '23', primarySpot: 4, secondarySpots: [3, 5] },
  { name: 'Hana', number: '10', primarySpot: 3, secondarySpots: [1, 2] },
  { name: 'Iris', number: '33', primarySpot: 5, secondarySpots: [4] },
];

export function Team({
  pendingImport,
  clearPending,
  syncNow,
}: {
  pendingImport?: string | null;
  clearPending?: () => void;
  syncNow: () => Promise<void>;
}) {
  const { state, set } = useStore();
  const [editing, setEditing] = useState<Player | 'new' | null>(null);
  const [showSettings, setShowSettings] = useState(false);
  const [showImport, setShowImport] = useState(false);
  const [showShare, setShowShare] = useState(false);
  const roster = [...state.roster].sort((a, b) => Number(a.number) - Number(b.number) || a.name.localeCompare(b.name));

  const save = (p: Player) =>
    set((s) => ({
      ...s,
      roster: s.roster.some((x) => x.id === p.id) ? s.roster.map((x) => (x.id === p.id ? p : x)) : [...s.roster, p],
    }));
  const remove = (id: string) => set((s) => ({ ...s, roster: s.roster.filter((x) => x.id !== id) }));

  return (
    <div className="screen scroll">
      <div className="screen-head">
        <h1>Team</h1>
        <div className="btn-row">
          <button className={`btn small ${state.team.code ? (state.team.error ? 'hot' : 'go') : 'ghost'}`} onClick={() => setShowShare(true)}>
            {state.team.code ? 'Shared' : 'Share'}
          </button>
          <button className="btn ghost small" onClick={() => setShowImport(true)}>
            Import
          </button>
          <button className="btn ghost small" onClick={() => setShowSettings(true)}>
            Rules
          </button>
        </div>
      </div>
      {roster.length === 0 && (
        <div className="empty">
          <p>No players yet.</p>
          <button
            className="btn"
            onClick={() => set((s) => ({ ...s, roster: SAMPLE.map((p) => ({ ...p, id: uid() })) }))}
          >
            Add a sample team to try it out
          </button>
        </div>
      )}
      <ul className="roster">
        {roster.map((p) => (
          <li key={p.id}>
            <button className="roster-row" onClick={() => setEditing(p)}>
              <span className="jersey">#{p.number}</span>
              <span className="roster-name">{p.name}</span>
              <span className="spot-badge" title="Spots">
                {spotsText(p)}
              </span>
            </button>
          </li>
        ))}
      </ul>
      <button className="btn big" onClick={() => setEditing('new')}>
        + Add player
      </button>
      {editing && (
        <PlayerEditor
          player={editing === 'new' ? null : editing}
          onClose={() => setEditing(null)}
          onSave={(p) => {
            save(p);
            setEditing(null);
          }}
          onDelete={(id) => {
            remove(id);
            setEditing(null);
          }}
        />
      )}
      {(showImport || pendingImport) && (
        <ImportSheet
          initialText={pendingImport ?? undefined}
          onClose={() => {
            setShowImport(false);
            clearPending?.();
          }}
        />
      )}
      {showShare && <ShareSheet onClose={() => setShowShare(false)} syncNow={syncNow} />}
      {showSettings && (
        <SettingsSheet
          settings={state.settings}
          onChange={(settings) => set((s) => ({ ...s, settings }))}
          onClose={() => setShowSettings(false)}
        />
      )}
    </div>
  );
}

function PlayerEditor(props: {
  player: Player | null;
  onClose: () => void;
  onSave: (p: Player) => void;
  onDelete: (id: string) => void;
}) {
  const [name, setName] = useState(props.player?.name ?? '');
  const [number, setNumber] = useState(props.player?.number ?? '');
  const [primary, setPrimary] = useState<Spot>(props.player?.primarySpot ?? 1);
  const [secondary, setSecondary] = useState<Spot[]>(props.player?.secondarySpots ?? []);
  const [tier, setTier] = useState<Tier | undefined>(props.player?.tier);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const valid = name.trim().length > 0;

  return (
    <Sheet title={props.player ? 'Edit player' : 'Add player'} onClose={props.onClose}>
      <form
        className="form"
        onSubmit={(e) => {
          e.preventDefault();
          if (!valid) return;
          props.onSave({
            id: props.player?.id ?? uid(),
            name: name.trim(),
            number: number.trim(),
            primarySpot: primary,
            secondarySpots: secondary.filter((s) => s !== primary),
            tier,
          });
        }}
      >
        <div className="row2">
          <label className="grow">
            Name
            <input value={name} onChange={(e) => setName(e.target.value)} autoFocus={!props.player} required />
          </label>
          <label className="narrow">
            Jersey #
            <input value={number} inputMode="numeric" onChange={(e) => setNumber(e.target.value)} />
          </label>
        </div>
        <SpotGroupPicker
          label="Primary spot"
          value={[primary]}
          onToggle={(s) => {
            setPrimary(s);
            setSecondary((x) => x.filter((y) => y !== s));
          }}
        />
        <SpotGroupPicker
          label="Can also play (optional)"
          value={secondary}
          disabled={[primary]}
          onToggle={(s) => setSecondary((x) => (x.includes(s) ? x.filter((y) => y !== s) : [...x, s]))}
        />
        <details className="tier">
          <summary>Balancing (optional)</summary>
          <p className="hint">Only used to spread players evenly across shifts. Never shown during games.</p>
          <div className="seg">
            {([undefined, 1, 2, 3] as (Tier | undefined)[]).map((t) => (
              <button type="button" key={t ?? 0} className={tier === t ? 'on' : ''} onClick={() => setTier(t)}>
                {t ?? 'None'}
              </button>
            ))}
          </div>
        </details>
        <button className="btn big" type="submit" disabled={!valid}>
          Save
        </button>
        {props.player &&
          (confirmDelete ? (
            <button type="button" className="btn danger" onClick={() => props.onDelete(props.player!.id)}>
              Tap again to remove {props.player.name}
            </button>
          ) : (
            <button type="button" className="btn ghost" onClick={() => setConfirmDelete(true)}>
              Remove player
            </button>
          ))}
      </form>
    </Sheet>
  );
}

const SETTING_FIELDS: { key: keyof Settings; label: string; min: number; max: number; step?: number }[] = [
  { key: 'halfMinutes', label: 'Minutes per half', min: 4, max: 30 },
  { key: 'halves', label: 'Halves', min: 1, max: 4 },
  { key: 'shiftsPerHalf', label: 'Shifts per half', min: 1, max: 8 },
  { key: 'minMinutes', label: 'Minimum minutes per player', min: 0, max: 40 },
  { key: 'onCourt', label: 'Players on court', min: 3, max: 5 },
  { key: 'foulOutAt', label: 'Foul out at', min: 1, max: 10 },
  { key: 'timeoutsPerHalf', label: 'Timeouts per half', min: 0, max: 6 },
  { key: 'maxConsecutiveSits', label: 'Max shifts sitting in a row', min: 1, max: 6 },
  { key: 'maxConsecutivePlays', label: 'Max shifts playing in a row (0 = no limit)', min: 0, max: 8 },
];

function SettingsSheet(props: { settings: Settings; onChange: (s: Settings) => void; onClose: () => void }) {
  const s = props.settings;
  return (
    <Sheet title="League rules" onClose={props.onClose}>
      <div className="form">
        {SETTING_FIELDS.map((f) => {
          const v = s[f.key] as number;
          const setV = (n: number) => props.onChange({ ...s, [f.key]: Math.min(f.max, Math.max(f.min, n)) });
          return (
            <div className="stepper-row" key={f.key}>
              <span>{f.label}</span>
              <div className="stepper">
                <button type="button" onClick={() => setV(v - 1)} aria-label={`Decrease ${f.label}`}>
                  −
                </button>
                <output>{v}</output>
                <button type="button" onClick={() => setV(v + 1)} aria-label={`Increase ${f.label}`}>
                  +
                </button>
              </div>
            </div>
          );
        })}
        <label className="check-row">
          <input
            type="checkbox"
            checked={s.effortStats}
            onChange={(e) => props.onChange({ ...s, effortStats: e.target.checked })}
          />
          Track effort stats (deflections, rebounds, assists)
        </label>
        <button type="button" className="btn ghost" onClick={() => props.onChange(DEFAULT_SETTINGS)}>
          Reset to defaults
        </button>
      </div>
    </Sheet>
  );
}
