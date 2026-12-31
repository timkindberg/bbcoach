import { useMemo, useState } from 'react';
import {
  applyShift, newGame, pregameInput, pregamePlan, presentPlayers, setAttendance, type Attendance,
} from '../domain/game';
import { cellPlayer, swapCells, type Cell } from '../domain/planEdit';
import { fmtMin, lineupIds, shiftLabel, shiftsInHalf, validatePlan } from '../domain/planner';
import { SPOTS, type PlanWarning, type Player, type Settings, type Shift, type Spot } from '../domain/types';
import { uid, useStore } from '../store';
import { applySavedPlan, savePlan, type SavedPlan } from '../domain/savedPlans';
import { LineupPicker } from './LineupPicker';
import { manualStartingFive } from '../domain/manual';
import { shortNames } from '../domain/names';
import { LineupTable, SubSheet, Timeline, byCoreLevelName } from './PlanViews';

type View = 'subs' | 'table' | 'timeline' | 'chart' | 'shifts';
const VIEWS: { v: View; label: string }[] = [
  { v: 'subs', label: 'A · Sub sheet' },
  { v: 'table', label: 'B · Lineup table' },
  { v: 'timeline', label: 'C · Timeline' },
  { v: 'chart', label: 'Grid' },
  { v: 'shifts', label: 'Edit by shift' },
];

const ATT: { v: Attendance; label: string }[] = [
  { v: 'present', label: 'Here' },
  { v: 'late', label: '2nd half' },
  { v: 'absent', label: 'Out' },
];

export function PlanScreen() {
  const { state, set, act } = useStore();
  const { game, roster, settings } = state;
  const [sel, setSel] = useState<Cell | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const [view, setView] = useState<View>('subs');

  const validation = useMemo(() => {
    if (!game?.plan) return null;
    return validatePlan(pregameInput(roster, game, settings, state.closing, state.opening), game.plan);
  }, [game, roster, settings, state.closing, state.opening]);

  if (!game) {
    return (
      <div className="screen scroll">
        <div className="screen-head">
          <h1>Game plan</h1>
        </div>
        {roster.length < 5 ? (
          <p className="empty">Add at least 5 players on the Team tab first.</p>
        ) : (
          <>
            <button
              className="btn big"
              onClick={() => set((s) => ({ ...s, game: newGame(s.roster, s.settings), undo: [] }))}
            >
              Start a new game
            </button>
            <SavedPlans
              saved={state.savedPlans ?? []}
              canSave={false}
              onUse={(sp) => set((s) => withSavedPlan(s, sp, newGame(s.roster, s.settings)))}
              onDelete={(id) => set((s) => ({ ...s, savedPlans: (s.savedPlans ?? []).filter((x) => x.id !== id) }))}
            />
          </>
        )}
      </div>
    );
  }

  const present = presentPlayers(roster, game);
  const byId = new Map(roster.map((p) => [p.id, p]));
  const names = shortNames(roster);
  const live = game.phase !== 'pregame';
  const locked = (shift: number) => live && shift <= game.appliedShift;

  const generate = () => {
    const { plan } = pregamePlan(roster, game, settings, state.closing, state.opening);
    act((g) => ({ ...g, plan, needsReplan: undefined }));
    setSel(null);
  };

  const tap = (c: Cell) => {
    setMsg(null);
    if (!game.plan || locked(c.shift)) return;
    if (!sel) {
      if (cellPlayer(game.plan, c) || 'spot' in c) setSel(c);
      return;
    }
    if (sameCell(sel, c)) {
      setSel(null);
      return;
    }
    const res = swapCells(game.plan, sel, c);
    if (typeof res === 'string') setMsg(res);
    else act((g) => ({ ...g, plan: res }));
    setSel(null);
  };

  const shiftWarnings = (i: number) => validation?.warnings.filter((w) => w.shift === i) ?? [];
  const general = validation?.warnings.filter((w) => w.shift === undefined) ?? [];

  return (
    <div className="screen scroll">
      <div className="screen-head">
        <h1>Game plan</h1>
        {!live && (
          <input
            className="opponent"
            placeholder="Opponent (optional)"
            value={game.opponent}
            onChange={(e) => act((g) => ({ ...g, opponent: e.target.value }))}
          />
        )}
      </div>

      {!live && (
        <section>
          <h2>Who's here? <span className="muted">{present.length} players</span></h2>
          <ul className="attendance">
            {roster.map((p) => (
              <li key={p.id}>
                <span className="jersey">#{p.number}</span>
                <span className="att-name">{p.name}</span>
                <div className="seg small">
                  {ATT.map((a) => (
                    <button
                      key={a.v}
                      className={game.attendance[p.id] === a.v ? 'on' : ''}
                      onClick={() => act((g) => ({ ...setAttendance(g, p.id, a.v), needsReplan: g.plan ? 'Attendance changed' : undefined }))}
                    >
                      {a.label}
                    </button>
                  ))}
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}

      {!live && (
        <details className="lineups">
          <summary>
            Starting &amp; closing lineups
            <span className="muted" style={{ marginLeft: 8 }}>
              {[state.opening && 'start set', state.closing && 'close set'].filter(Boolean).join(', ') || 'optional'}
            </span>
          </summary>
          <p className="hint">The plan tries to start with the first five and finish with the second, as long as everyone still gets their minutes.</p>
          <h2>Starting five</h2>
          <LineupPicker players={roster} value={state.opening} onChange={(opening) => set((s) => ({ ...s, opening }))} />
          <h2>Closing five</h2>
          <LineupPicker players={roster} value={state.closing} onChange={(closing) => set((s) => ({ ...s, closing }))} />
        </details>
      )}

      {!live && (
        <SavedPlans
          saved={state.savedPlans ?? []}
          canSave={!!game.plan}
          onSave={(name) =>
            set((s) =>
              s.game
                ? { ...s, savedPlans: savePlan(s.savedPlans ?? [], name, s.game, s.settings, s.opening, s.closing, uid()) }
                : s,
            )
          }
          onUse={(sp) => set((s) => (s.game ? withSavedPlan(s, sp, s.game) : s))}
          onDelete={(id) => set((s) => ({ ...s, savedPlans: (s.savedPlans ?? []).filter((x) => x.id !== id) }))}
        />
      )}

      {!live && (
        <RotationKnobs
          settings={settings}
          hasClosing={!!state.closing && Object.values(state.closing).some(Boolean)}
          onChange={(patch) => {
            set((s) => ({ ...s, settings: { ...s.settings, ...patch } }));
            if (game.plan) act((g) => ({ ...g, needsReplan: 'Rotation settings changed' }));
          }}
        />
      )}

      {!live && (
        <button className="btn big" onClick={generate} disabled={present.length < 1}>
          {game.plan ? 'Re-generate plan' : 'Generate plan'}
        </button>
      )}
      {!live && (
        <button
          className="btn big ghost"
          disabled={present.length < 1}
          onClick={() =>
            set((s) =>
              s.game
                ? {
                    ...s,
                    tab: 'live',
                    undo: [],
                    game: { ...s.game, manual: true, phase: 'live', appliedShift: -1, court: manualStartingFive(s.game, s.roster, s.opening) },
                  }
                : s,
            )
          }
        >
          Start in manual mode
        </button>
      )}
      {!live && (
        <p className="hint">Manual mode: no plan. You sub by feel, the app tracks minutes and suggests who comes in.</p>
      )}
      {!live && game.plan && game.needsReplan && (
        <p className="banner warn">{game.needsReplan} since this plan was made. Re-generate to update it.</p>
      )}

      {game.plan && validation && (
        <>
          <Warnings list={general} />
          <div className="view-chips">
            {VIEWS.map((v) => (
              <button key={v.v} className={`vchip ${view === v.v ? 'on' : ''}`} onClick={() => { setView(v.v); setSel(null); }}>
                {v.label}
              </button>
            ))}
          </div>
          {['subs', 'table', 'timeline'].includes(view) && (() => {
            const vp = {
              shifts: game.plan.shifts,
              players: present,
              names,
              minutes: validation.minutes,
              minMinutes: settings.minMinutes,
              current: live ? game.appliedShift : -1,
              played: (i: number) => locked(i) && i !== game.appliedShift,
              maxPlayMin: settings.maxPlayMinutes,
            };
            return (
              <>
                {view === 'subs' && <SubSheet {...vp} />}
                {view === 'table' && <LineupTable {...vp} />}
                {view === 'timeline' && <Timeline {...vp} />}
                <Warnings list={validation.warnings.filter((w) => w.shift !== undefined)} />
              </>
            );
          })()}
          {msg && <p className="banner warn">{msg}</p>}
          {view === 'chart' && (
            <RotationChart
              shifts={game.plan.shifts}
              players={present}
              names={names}
              minutes={validation.minutes}
              minMinutes={settings.minMinutes}
              warnings={validation.warnings}
              locked={locked}
              current={live ? game.appliedShift : -1}
              lateIds={new Set(present.filter((p) => game.attendance[p.id] === 'late').map((p) => p.id))}
              sel={sel}
              onTap={tap}
            />
          )}
          {view === 'chart' && <Warnings list={validation.warnings.filter((w) => w.shift !== undefined)} />}
          {view === 'shifts' && (<>
          <p className="hint">Tap two players to swap them. Same shift swaps spots or subs from the bench; different shifts trade places.</p>
          <div className="plan-grid">
            {game.plan.shifts.map((shift, i) => {
              const ws = shiftWarnings(i);
              const ids = lineupIds(shift.lineup);
              const bench = present.filter((p) => !ids.includes(p.id));
              return (
                <div key={i} className={`plan-shift ${locked(i) ? 'locked' : ''} ${i === game.appliedShift && live ? 'current' : ''}`}>
                  <div className="plan-shift-head">
                    <b>Shift {i + 1}</b> <span className="muted">{shiftLabel(shift)} · {fmtMin(shift.durationMin)} min</span>
                    {locked(i) && <span className="muted"> · played</span>}
                  </div>
                  {locked(i) && i !== game.appliedShift ? null : (<>
                  <div className="plan-cells">
                    {SPOTS.map((spot) => {
                      const id = shift.lineup[spot] ?? null;
                      const p = id ? byId.get(id) : undefined;
                      const bad = ws.some((w) => (w.code === 'unlisted-spot' && w.playerId === id) || (w.code === 'no-spot1' && spot === 1));
                      const c: Cell = { shift: i, spot };
                      return (
                        <button
                          key={spot}
                          className={`plan-cell ${bad ? 'bad' : ''} ${sel && sameCell(sel, c) ? 'sel' : ''}`}
                          onClick={() => tap(c)}
                        >
                          <span className="spot-num">{spot}</span>
                          <span className="plan-cell-name">{p ? names.get(p.id) : id ? '?' : '—'}</span>
                        </button>
                      );
                    })}
                  </div>
                  {bench.length > 0 && (
                    <div className="plan-bench">
                      <span className="muted">Bench:</span>
                      {bench.map((p) => {
                        const c: Cell = { shift: i, bench: p.id };
                        return (
                          <button key={p.id} className={`bench-mini ${sel && sameCell(sel, c) ? 'sel' : ''}`} onClick={() => tap(c)}>
                            {names.get(p.id)}
                          </button>
                        );
                      })}
                    </div>
                  )}
                  {ws.length > 0 && <Warnings list={ws} compact />}
                  </>)}
                </div>
              );
            })}
          </div>
          </>)}
          {!live && (
            <button
              className="btn big go"
              onClick={() =>
                set((s) => ({
                  ...s,
                  tab: 'live',
                  undo: [],
                  game: s.game ? { ...applyShift(s.game, 0, Date.now()), phase: 'live' } : s.game,
                }))
              }
            >
              Start game
            </button>
          )}
        </>
      )}
      {!live && (
        <button
          className={`btn ${confirmDiscard ? 'danger' : 'ghost'}`}
          onClick={() => (confirmDiscard ? set((s) => ({ ...s, game: null, undo: [] })) : setConfirmDiscard(true))}
        >
          {confirmDiscard ? 'Tap again to discard' : 'Discard this game'}
        </button>
      )}
    </div>
  );
}

const GROUP: Record<Spot, string> = { 1: 'top', 2: 'wing', 3: 'wing', 4: 'low', 5: 'low' };

/** Players down the side, shifts across the top: a filled box is on court (with their spot), blank is the bench. */
function RotationChart(props: {
  shifts: Shift[];
  players: Player[];
  names: Map<string, string>;
  minutes: Record<string, number>;
  minMinutes: number;
  warnings: PlanWarning[];
  locked: (shift: number) => boolean;
  current: number;
  lateIds: Set<string>;
  sel: Cell | null;
  onTap: (c: Cell) => void;
}) {
  const { shifts, names, minutes, minMinutes, warnings, locked, current, lateIds, sel, onTap } = props;
  const rows = [...props.players].sort(byCoreLevelName(names));
  const spotOf = shifts.map((sh) => {
    const m = new Map<string, Spot>();
    for (const sp of SPOTS) {
      const id = sh.lineup[sp];
      if (id) m.set(id, sp);
    }
    return m;
  });
  const halves = [...new Set(shifts.map((s) => s.half))];
  const changes = shifts.map((_, i) =>
    i === 0 || shifts[i].half !== shifts[i - 1].half
      ? null
      : [...spotOf[i].keys()].filter((id) => !spotOf[i - 1].has(id)).length,
  );
  const bad = (i: number, id: string) =>
    warnings.some((w) => w.shift === i && w.playerId === id && w.code === 'unlisted-spot');
  const halfStart = (i: number) => i > 0 && shifts[i].half !== shifts[i - 1].half;
  const cols = [
    'minmax(56px, max-content)',
    ...shifts.map((_, i) => (halfStart(i) ? '6px minmax(28px, 1fr)' : 'minmax(28px, 1fr)')),
    '30px',
  ].join(' ');
  const gap = (i: number, key: string) => (halfStart(i) ? <div key={`gap-${key}-${i}`} className="rot-gap" /> : null);
  const colCls = (i: number) =>
    `${locked(i) && i !== current ? 'played' : ''} ${i === current ? 'now' : ''}`;

  return (
    <div className="rot-wrap">
      <div className="rot" style={{ gridTemplateColumns: cols }}>
        <div className="rot-corner" />
        {halves.map((h) => {
          const n = shifts.filter((s) => s.half === h).length;
          return (
            <div key={h} className="rot-half" style={{ gridColumn: `span ${n + (h > 0 ? 1 : 0)}` }}>
              {h === 0 ? '1st half' : h === 1 ? '2nd half' : `Half ${h + 1}`}
            </div>
          );
        })}
        <div className="rot-corner" />

        <div className="rot-head rot-name-head">Player</div>
        {shifts.map((s, i) => [
          gap(i, 'h'),
          <div key={i} className={`rot-head ${colCls(i)}`}>
            {Math.round(s.startMin)}′
          </div>,
        ])}
        <div className="rot-head rot-total">Min</div>

        {rows.map((p) => {
          const m = minutes[p.id] ?? 0;
          return (
            <div key={p.id} className="rot-row">
              <div className="rot-name">{names.get(p.id)}</div>
              {shifts.map((s, i) => {
                const sp = spotOf[i].get(p.id);
                const c: Cell = sp ? { shift: i, spot: sp } : { shift: i, bench: p.id };
                const away = lateIds.has(p.id) && s.half === 0;
                const isSel = !!sel && sameCell(sel, c);
                return [
                  gap(i, p.id),
                  <button
                    key={i}
                    className={`rot-cell ${colCls(i)} ${sp ? `on ${GROUP[sp]}` : 'off'} ${away ? 'away' : ''} ${sp && bad(i, p.id) ? 'bad' : ''} ${isSel ? 'sel' : ''}`}
                    onClick={() => onTap(c)}
                    aria-label={`${names.get(p.id)} ${sp ? `plays ${sp}` : 'sits'} in shift ${i + 1}`}
                  >
                    {sp ?? (away ? '–' : '')}
                  </button>,
                ];
              })}
              <div className={`rot-total ${m < minMinutes ? 'under' : ''}`}>{fmtMin(m)}</div>
            </div>
          );
        })}

        <div className="rot-foot rot-name">Subs</div>
        {changes.map((n, i) => [
          gap(i, 'f'),
          <div key={i} className={`rot-foot ${colCls(i)}`}>{n === null ? '' : n}</div>,
        ])}
        <div className="rot-foot" />
      </div>
      <p className="hint rot-legend">
        Number = the spot they play (<span className="lg top">1</span> top, <span className="lg wing">2·3</span> cutters,{' '}
        <span className="lg low">4·5</span> screeners). Blank = bench. Tap two boxes in the same column to swap, or two numbers in
        different columns to trade shifts.
      </p>
    </div>
  );
}

function sameCell(a: Cell, b: Cell) {
  if (a.shift !== b.shift) return false;
  if ('spot' in a && 'spot' in b) return a.spot === b.spot;
  if ('bench' in a && 'bench' in b) return a.bench === b.bench;
  return false;
}

export function Warnings({ list, compact }: { list: PlanWarning[]; compact?: boolean }) {
  if (!list.length) return null;
  return (
    <ul className={`warnings ${compact ? 'compact' : ''}`}>
      {list.map((w, i) => (
        <li key={i} className={w.level}>
          {w.level === 'high' ? '⚠ ' : '• '}
          {compact ? w.message.replace(/^H\d [\d:]+: /, '') : w.message}
        </li>
      ))}
    </ul>
  );
}

/** m:ss for a fractional number of minutes (4 -> "4:00", 3.333 -> "3:20"). */
function clock(min: number): string {
  const total = Math.round(min * 60);
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`;
}

const HALF_NAME = ['1st half', '2nd half', '3rd quarter', '4th quarter'];

/** One row of segmented chips. */
function Knob<T extends number>(props: { label: string; value: T; options: { v: T; label: string }[]; onPick: (v: T) => void }) {
  return (
    <div className="knob">
      <span className="knob-label">{props.label}</span>
      <div className="seg small">
        {props.options.map((o) => (
          <button key={o.v} className={props.value === o.v ? 'on' : ''} onClick={() => props.onPick(o.v)}>
            {o.label}
          </button>
        ))}
      </div>
    </div>
  );
}

/** Quick rotation settings right above Generate: shift length per half, closing stretch, core kids, stint limits. */
function RotationKnobs(props: { settings: Settings; hasClosing: boolean; onChange: (patch: Partial<Settings>) => void }) {
  const { settings, onChange } = props;
  const halves = Array.from({ length: settings.halves }, (_, h) => h);
  const counts = halves.map((h) => shiftsInHalf(settings, h));
  const setCount = (h: number, n: number) => onChange({ shiftsByHalf: halves.map((x) => (x === h ? n : counts[x])) });
  return (
    <section className="knobs">
      <h2>Rotation</h2>
      {halves.map((h) => (
        <Knob
          key={h}
          label={`${HALF_NAME[h] ?? `Period ${h + 1}`} shift length`}
          value={counts[h]}
          options={[...new Set([2, 3, 4, 5, counts[h]])].sort((a, b) => a - b).map((n) => ({ v: n, label: clock(settings.halfMinutes / n) }))}
          onPick={(n) => setCount(h, n)}
        />
      ))}
      <Knob
        label={`Closing five plays the last${props.hasClosing ? '' : ' (set a closing five above)'}`}
        value={settings.closingMinutes ?? 0}
        options={[
          { v: 0, label: 'Last shift' },
          { v: 5, label: '5:00' },
          { v: 10, label: '10:00' },
        ]}
        onPick={(v) => onChange({ closingMinutes: v })}
      />
      <Knob
        label="Core kids on court, at least (tap ★ on the Team tab)"
        value={settings.minCore ?? 0}
        options={[0, 1, 2, 3].map((n) => ({ v: n, label: n ? String(n) : 'Off' }))}
        onPick={(v) => onChange({ minCore: v })}
      />
      <Knob
        label="Longest on the bench"
        value={settings.maxSitMinutes ?? -1}
        options={[5, 8, 10, 15].map((n) => ({ v: n, label: clock(n) }))}
        onPick={(v) => onChange({ maxSitMinutes: v })}
      />
      <Knob
        label="Longest on court (halftime doesn't reset it)"
        value={settings.maxPlayMinutes ?? -1}
        options={[5, 8, 10, 15, 0].map((n) => ({ v: n, label: n ? clock(n) : 'No limit' }))}
        onPick={(v) => onChange({ maxPlayMinutes: v })}
      />
      <p className="hint">
        {counts.map((c, h) => `${c} shift${c === 1 ? '' : 's'} in the ${HALF_NAME[h] ?? `period ${h + 1}`}`).join(', ')}. Longer
        shifts mean fewer subs; shorter ones mean shorter sits and fresher legs.
      </p>
    </section>
  );
}

/** Rotation settings a saved plan brings back (league rules like halves and minutes stay as they are). */
const ROTATION_KEYS = [
  'shiftsPerHalf', 'shiftsByHalf', 'closingMinutes', 'minCore', 'maxSitMinutes', 'maxPlayMinutes',
  'maxConsecutiveSits', 'maxConsecutivePlays',
] as const;

function withSavedPlan<S extends { roster: Player[]; settings: Settings; opening: unknown; closing: unknown; game: unknown; undo: unknown }>(
  s: S,
  sp: SavedPlan,
  game: Parameters<typeof applySavedPlan>[0],
): S {
  const settings = { ...s.settings };
  for (const k of ROTATION_KEYS) (settings as Record<string, unknown>)[k] = sp.settings[k];
  return {
    ...s,
    settings,
    opening: sp.opening,
    closing: sp.closing,
    game: applySavedPlan(game, sp, s.roster.map((p) => p.id)),
    undo: [],
  };
}

function SavedPlans(props: {
  saved: SavedPlan[];
  canSave: boolean;
  onSave?: (name: string) => void;
  onUse: (sp: SavedPlan) => void;
  onDelete: (id: string) => void;
}) {
  const [name, setName] = useState('');
  const [confirm, setConfirm] = useState<string | null>(null);
  const [flash, setFlash] = useState<string | null>(null);
  if (!props.onSave && !props.saved.length) return null;
  const when = (t: number) => new Date(t).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
  return (
    <details className="lineups saved-plans" open={!props.onSave && props.saved.length > 0}>
      <summary>
        Saved plans
        <span className="muted" style={{ marginLeft: 8 }}>{props.saved.length ? props.saved.length : 'none yet'}</span>
      </summary>
      {props.onSave && (
        <div className="save-row">
          <input
            placeholder={props.canSave ? 'Name this plan, e.g. Full squad' : 'Generate a plan first'}
            value={name}
            disabled={!props.canSave}
            onChange={(e) => setName(e.target.value)}
          />
          <button
            className="btn small"
            disabled={!props.canSave}
            onClick={() => {
              props.onSave!(name);
              setFlash(`Saved "${name.trim() || 'Plan'}"`);
              setName('');
            }}
          >
            Save
          </button>
        </div>
      )}
      {flash && <p className="hint">{flash}. Saving with the same name replaces it.</p>}
      {props.saved.length > 0 && (
        <ul className="saved-list">
          {props.saved.map((sp) => (
            <li key={sp.id}>
              <span className="saved-name">
                {sp.name}
                <span className="muted"> · {when(sp.savedAt)}</span>
              </span>
              <button className="btn small" onClick={() => { props.onUse(sp); setFlash(`Using "${sp.name}"`); }}>
                Use
              </button>
              <button
                className={`btn small ${confirm === sp.id ? 'danger' : 'ghost'}`}
                onClick={() => (confirm === sp.id ? (props.onDelete(sp.id), setConfirm(null)) : setConfirm(sp.id))}
              >
                {confirm === sp.id ? 'Sure?' : 'Delete'}
              </button>
            </li>
          ))}
        </ul>
      )}
      <p className="hint">Saved on this phone. Using one brings back its plan, who's here, start/close fives and rotation settings.</p>
    </details>
  );
}
