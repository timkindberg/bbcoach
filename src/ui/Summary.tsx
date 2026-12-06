import { useState } from 'react';
import { STAT_LABELS, summarize, type StatKey, type SummaryRow } from '../domain/game';
import { fmtMin } from '../domain/planner';
import { useStore } from '../store';

export function Summary() {
  const { state, set } = useStore();
  const { game, roster, settings, past } = state;
  const [confirm, setConfirm] = useState(false);
  const [openPast, setOpenPast] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null);
  const rows = game && game.phase !== 'pregame' ? summarize(roster, game, settings, Date.now()) : [];
  const showStats = settings.effortStats || rows.some((r) => r.stats.defl + r.stats.reb + r.stats.ast > 0);

  return (
    <div className="screen scroll">
      <div className="screen-head">
        <h1>Summary</h1>
        {game?.opponent && <span className="muted">vs {game.opponent}</span>}
      </div>
      {rows.length ? (
        <>
          {game!.phase !== 'final' && <p className="banner">Game in progress. These numbers are live.</p>}
          <SummaryTable rows={rows} showStats={showStats} minMinutes={settings.minMinutes} />
          {game!.phase === 'final' &&
            (confirm ? (
              <button
                className="btn big"
                onClick={() =>
                  set((s) => ({
                    ...s,
                    past: [{ id: game!.id, date: game!.createdAt, opponent: game!.opponent, rows }, ...s.past],
                    game: null,
                    undo: [],
                    tab: 'plan',
                  }))
                }
              >
                Save and start a new game
              </button>
            ) : (
              <button className="btn big" onClick={() => setConfirm(true)}>
                Finish game
              </button>
            ))}
        </>
      ) : (
        <p className="empty">No game in progress.</p>
      )}

      {past.length > 0 && (
        <section>
          <h2>Past games</h2>
          <ul className="past">
            {past.map((g) => (
              <li key={g.id}>
                <button className="roster-row" onClick={() => setOpenPast(openPast === g.id ? null : g.id)}>
                  <span>{new Date(g.date).toLocaleDateString()}</span>
                  <span className="roster-name">{g.opponent ? `vs ${g.opponent}` : 'Game'}</span>
                  <span className="muted">{g.rows.filter((r) => !r.met).length ? `${g.rows.filter((r) => !r.met).length} under min` : 'all met'}</span>
                </button>
                {openPast === g.id && (
                  <>
                    <SummaryTable
                      rows={g.rows}
                      showStats={g.rows.some((r) => r.stats.defl + r.stats.reb + r.stats.ast > 0)}
                      minMinutes={settings.minMinutes}
                    />
                    <button
                      className={`btn ${confirmDelete === g.id ? 'danger' : 'ghost'} delete-past`}
                      onClick={() => {
                        if (confirmDelete !== g.id) return setConfirmDelete(g.id);
                        set((s) => ({ ...s, past: s.past.filter((x) => x.id !== g.id) }));
                        setConfirmDelete(null);
                        setOpenPast(null);
                      }}
                    >
                      {confirmDelete === g.id ? 'Tap again to delete this game' : 'Delete this game'}
                    </button>
                  </>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

function SummaryTable({ rows, showStats, minMinutes }: { rows: SummaryRow[]; showStats: boolean; minMinutes: number }) {
  const sorted = [...rows].sort((a, b) => b.minutes - a.minutes);
  const keys = Object.keys(STAT_LABELS) as StatKey[];
  return (
    <table className="summary">
      <thead>
        <tr>
          <th>Player</th>
          <th>Min</th>
          <th>Fouls</th>
          <th title={`At least ${minMinutes} minutes`}>{minMinutes}+</th>
          {showStats && keys.map((k) => <th key={k}>{k === 'defl' ? 'Defl' : k === 'reb' ? 'Reb' : 'Ast'}</th>)}
        </tr>
      </thead>
      <tbody>
        {sorted.map((r) => (
          <tr key={r.id} className={r.met ? '' : 'under'}>
            <td>
              <span className="jersey">#{r.number}</span> {r.name}
            </td>
            <td>{fmtMin(r.minutes)}</td>
            <td>{r.fouls}</td>
            <td>{r.met ? '✓' : '✗'}</td>
            {showStats && keys.map((k) => <td key={k}>{r.stats[k]}</td>)}
          </tr>
        ))}
      </tbody>
    </table>
  );
}
