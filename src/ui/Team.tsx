import { useState } from 'react';
import { DEFAULT_SETTINGS, type Player, type Settings, type Spot, type Tier } from '../domain/types';
import { uid, useStore } from '../store';
import { ROLE_HINT, ROLE_LABEL, ROLE_SHORT, ROLES, hasRole, playerRoles, setMainRole, toggleRole, type Role } from '../domain/roles';
import { Sheet, SpotGroupPicker, spotsText } from './common';
import { pairsOf, partnerOf, setPartner } from '../domain/pairs';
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
  const [showPairs, setShowPairs] = useState(false);
  const pairCount = pairsOf(state.roster).length;
  const roster = [...state.roster].sort((a, b) => Number(a.number) - Number(b.number) || a.name.localeCompare(b.name));

  const save = (p: Player) =>
    set((s) => ({
      ...s,
      roster: s.roster.some((x) => x.id === p.id) ? s.roster.map((x) => (x.id === p.id ? p : x)) : [...s.roster, p],
    }));
  const remove = (id: string) => set((s) => ({ ...s, roster: setPartner(s.roster, id, null).filter((x) => x.id !== id) }));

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
      {roster.length > 0 && (
        <p className="hint role-help">
          Tap <b>1</b>, <b>Cut</b> or <b>Scr</b> to set each kid's roles (filled = main role). Cutters play spots 2/3, screeners 4/5,
          and plans keep kids in their roles. Tap <b>★</b> for core players.
          <span className="role-counts">
            {ROLES.map((r) => `${ROLE_LABEL[r]}: ${roster.filter((p) => hasRole(p, r)).length}`).join(' · ')}
          </span>
        </p>
      )}
      <ul className="roster">
        {roster.map((p) => {
          const roles = playerRoles(p);
          return (
            <li key={p.id} className="roster-row">
              <button className="roster-open" onClick={() => setEditing(p)}>
                <span className="jersey">#{p.number}</span>
                <span className="roster-name">
                  {p.name}
                  {partnerOf(p, state.roster) && <small className="pair-note">pair: {shortName(partnerOf(p, state.roster)!.name)}</small>}
                </span>
              </button>
              <div className="role-chips" role="group" aria-label={`${p.name}'s roles`}>
                {ROLES.map((r) => (
                  <button
                    key={r}
                    className={`role-chip ${roles[0] === r ? 'role-main' : roles.includes(r) ? 'on' : ''}`}
                    aria-pressed={roles.includes(r)}
                    title={`${ROLE_LABEL[r]} (${ROLE_HINT[r]})`}
                    onClick={() => save(toggleRole(p, r))}
                  >
                    {ROLE_SHORT[r]}
                  </button>
                ))}
                <button
                  className={`role-chip core-chip ${p.core ? 'on' : ''}`}
                  aria-pressed={!!p.core}
                  title="Core player: plans keep a minimum number of core kids on court"
                  onClick={() => save({ ...p, core: p.core ? undefined : true })}
                >
                  ★
                </button>
              </div>
            </li>
          );
        })}
      </ul>
      <button className="btn big" onClick={() => setEditing('new')}>
        + Add player
      </button>
      {roster.length > 1 && (
        <button className="btn ghost pairs-btn" onClick={() => setShowPairs(true)}>
          Cutter + screener pairs{pairCount ? ` (${pairCount})` : ''}
        </button>
      )}
      {showPairs && <PairsSheet onClose={() => setShowPairs(false)} />}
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
  const spotsNow = { primarySpot: primary, secondarySpots: secondary.filter((x) => x !== primary) };
  const roles: Role[] = playerRoles(spotsNow);
  const setSpots = (x: { primarySpot: Spot; secondarySpots: Spot[] }) => {
    setPrimary(x.primarySpot);
    setSecondary(x.secondarySpots);
  };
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
            core: props.player?.core,
            partner: props.player?.partner,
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
        <fieldset className="spot-picker">
          <legend>Roles (tap any that fit)</legend>
          <div className="role-pick">
            {ROLES.map((r) => (
              <button
                type="button"
                key={r}
                className={`role-btn ${roles.includes(r) ? 'on' : ''}`}
                aria-pressed={roles.includes(r)}
                onClick={() => setSpots(toggleRole(spotsNow, r))}
              >
                <b>{ROLE_LABEL[r]}</b>
                <small>{ROLE_HINT[r]}</small>
              </button>
            ))}
          </div>
        </fieldset>
        {roles.length > 1 && (
          <fieldset className="spot-picker">
            <legend>Main role</legend>
            <div className="seg small">
              {roles.map((r) => (
                <button type="button" key={r} className={roles[0] === r ? 'on' : ''} onClick={() => setSpots(setMainRole(spotsNow, r))}>
                  {ROLE_LABEL[r]}
                </button>
              ))}
            </div>
          </fieldset>
        )}
        <details className="tier">
          <summary>Exact spots (optional): {spotsText(spotsNow)}</summary>
          <p className="hint">Roles cover this. Only change it if a kid should favour one side.</p>
          <SpotGroupPicker
            label="Primary spot"
            value={[primary]}
            onToggle={(s) => {
              setPrimary(s);
              setSecondary((x) => x.filter((y) => y !== s));
            }}
          />
          <SpotGroupPicker
            label="Can also play"
            value={secondary}
            disabled={[primary]}
            onToggle={(s) => setSecondary((x) => (x.includes(s) ? x.filter((y) => y !== s) : [...x, s]))}
          />
        </details>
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
          const setV = (n: number) =>
            props.onChange({
              ...s,
              [f.key]: Math.min(f.max, Math.max(f.min, n)),
              // One shift count for every half replaces any per-half counts from the Plan screen.
              ...(f.key === 'shiftsPerHalf' || f.key === 'halves' ? { shiftsByHalf: undefined } : {}),
              // The shift-count stint limits replace the Plan screen's minute limits.
              ...(f.key === 'maxConsecutiveSits' ? { maxSitMinutes: undefined } : {}),
              ...(f.key === 'maxConsecutivePlays' ? { maxPlayMinutes: undefined } : {}),
            });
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

/** "Owen Kindberg" -> "Owen K." (two kids can share a first name). */
function shortName(name: string): string {
  const [first, ...rest] = name.trim().split(/\s+/);
  return rest.length ? `${first} ${rest[rest.length - 1][0]}.` : first;
}

/** Link kids who practise the screen and cut together. Plans keep a pair on court together and sub them as a pair. */
function PairsSheet(props: { onClose: () => void }) {
  const { state, set } = useStore();
  const roster = [...state.roster].sort((a, b) => a.name.localeCompare(b.name));
  const pairs = pairsOf(roster);
  const paired = new Set(pairs.flat().map((p) => p.id));
  const free = roster.filter((p) => !paired.has(p.id));
  const [a, setA] = useState('');
  const [b, setB] = useState('');
  const link = (id: string, partner: string | null) => set((s) => ({ ...s, roster: setPartner(s.roster, id, partner) }));
  const label = (p: Player) => `${p.name} (${playerRoles(p).map((r) => ROLE_SHORT[r]).join('/')})`;

  return (
    <Sheet title="Cutter + screener pairs" onClose={props.onClose}>
      <div className="form">
        <p className="hint">
          Link two kids who practise the screen and cut together. Plans keep each pair on court together and sub them in and
          out as a pair. The 1s rotate on their own. Pairs give way to the minimum minutes, core kids and the start and close
          fives. With Balancing levels set (in each kid's editor), plans keep the two weaker pairs off the court together.
        </p>
        {pairs.length > 0 && (
          <ul className="pair-list">
            {pairs.map(([x, y]) => (
              <li key={x.id} className="pair-row">
                <span>
                  <b>{x.name}</b> + <b>{y.name}</b>
                </span>
                <button type="button" className="btn ghost small" onClick={() => link(x.id, null)}>
                  Unpair
                </button>
              </li>
            ))}
          </ul>
        )}
        {free.length >= 2 ? (
          <div className="pair-make">
            <select value={a} onChange={(e) => setA(e.target.value)} aria-label="First kid">
              <option value="">Pick a kid…</option>
              {free.filter((p) => p.id !== b).map((p) => (
                <option key={p.id} value={p.id}>
                  {label(p)}
                </option>
              ))}
            </select>
            <span className="pair-plus">+</span>
            <select value={b} onChange={(e) => setB(e.target.value)} aria-label="Partner">
              <option value="">Partner…</option>
              {free.filter((p) => p.id !== a).map((p) => (
                <option key={p.id} value={p.id}>
                  {label(p)}
                </option>
              ))}
            </select>
            <button
              type="button"
              className="btn"
              disabled={!a || !b || a === b}
              onClick={() => {
                link(a, b);
                setA('');
                setB('');
              }}
            >
              Pair
            </button>
          </div>
        ) : (
          <p className="hint">Everyone who can be paired is paired.</p>
        )}
      </div>
    </Sheet>
  );
}
