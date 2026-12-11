export type AlertKind = 'warn' | 'now';

/**
 * Which sub alert (if any) to fire as the time-until-sub goes from `prevMs` to `dueMs`.
 * Fires only when a threshold is crossed, so opening the app late or re-rendering never replays it.
 * `leadMs` is how early the "get the subs ready" warning comes; 0 turns the warning off.
 */
export function alertCrossing(prevMs: number | null, dueMs: number | null, leadMs: number): AlertKind | null {
  if (prevMs === null || dueMs === null || dueMs >= prevMs) return null;
  if (prevMs > 0 && dueMs <= 0) return 'now';
  if (leadMs > 0 && prevMs > leadMs && dueMs <= leadMs && dueMs > 0) return 'warn';
  return null;
}
