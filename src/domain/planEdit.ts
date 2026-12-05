import type { Plan, Spot } from './types.js';

export type Cell = { shift: number; spot: Spot } | { shift: number; bench: string };

export function cellPlayer(plan: Plan, c: Cell): string | null {
  return 'spot' in c ? (plan.shifts[c.shift].lineup[c.spot] ?? null) : c.bench;
}

/**
 * Swap two cells of a plan. Same shift: swap spots, or bring a bench player onto a spot.
 * Different shifts: swap the two court players between shifts.
 * Returns an error message instead when the swap makes no sense.
 */
export function swapCells(plan: Plan, a: Cell, b: Cell): Plan | string {
  const next: Plan = { shifts: plan.shifts.map((s) => ({ ...s, lineup: { ...s.lineup } })) };
  const pa = cellPlayer(plan, a);
  const pb = cellPlayer(plan, b);
  if (a.shift === b.shift) {
    const lu = next.shifts[a.shift].lineup;
    if ('spot' in a && 'spot' in b) {
      [lu[a.spot], lu[b.spot]] = [pb, pa];
    } else if ('spot' in a) {
      lu[a.spot] = pb;
    } else if ('spot' in b) {
      lu[b.spot] = pa;
    } else return 'Pick a spot on the court to swap with.';
    return next;
  }
  if (!('spot' in a) || !('spot' in b)) return 'To move someone to another shift, swap two court spots.';
  const la = next.shifts[a.shift].lineup;
  const lb = next.shifts[b.shift].lineup;
  const inA = (id: string | null) => !!id && Object.values(plan.shifts[a.shift].lineup).includes(id);
  const inB = (id: string | null) => !!id && Object.values(plan.shifts[b.shift].lineup).includes(id);
  if (pa && pb && pa === pb) return 'That is the same player.';
  if (inA(pb)) return 'They are already on court in that shift.';
  if (inB(pa)) return 'They are already on court in that shift.';
  la[a.spot] = pb;
  lb[b.spot] = pa;
  return next;
}
