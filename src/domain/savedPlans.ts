import type { Attendance, Game } from './game.js';
import type { Lineup, Plan, Settings } from './types.js';

/** A plan made ahead of a game, kept on this phone so the coach can pick it at game time. */
export interface SavedPlan {
  id: string;
  name: string;
  savedAt: number;
  plan: Plan;
  attendance: Record<string, Attendance>;
  /** Rotation settings the plan was made with, restored when it's used. */
  settings: Settings;
  opening: Lineup | null;
  closing: Lineup | null;
}

export function savePlan(
  list: SavedPlan[],
  name: string,
  game: Game,
  settings: Settings,
  opening: Lineup | null,
  closing: Lineup | null,
  id: string,
  now = Date.now(),
): SavedPlan[] {
  if (!game.plan) return list;
  const clean = name.trim() || 'Plan';
  const entry: SavedPlan = {
    id,
    name: clean,
    savedAt: now,
    plan: structuredClone(game.plan),
    attendance: { ...game.attendance },
    settings: { ...settings },
    opening,
    closing,
  };
  // Saving under an existing name replaces that plan.
  const same = list.findIndex((p) => p.name.toLowerCase() === clean.toLowerCase());
  if (same >= 0) return list.map((p, i) => (i === same ? { ...entry, id: p.id } : p));
  return [...list, entry];
}

/** Put a saved plan on a pre-game game: its plan and attendance. Kids added since default to "here". */
export function applySavedPlan(game: Game, saved: SavedPlan, rosterIds: string[]): Game {
  const attendance: Record<string, Attendance> = {};
  for (const id of rosterIds) attendance[id] = saved.attendance[id] ?? game.attendance[id] ?? 'present';
  const missing = rosterIds.some((id) => !(id in saved.attendance));
  return {
    ...game,
    attendance,
    plan: structuredClone(saved.plan),
    needsReplan: missing ? 'A player was added' : undefined,
  };
}
