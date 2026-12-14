export function cellPlayer(plan, c) {
    return 'spot' in c ? (plan.shifts[c.shift].lineup[c.spot] ?? null) : c.bench;
}
/**
 * Swap two cells of a plan. Same shift: swap spots, or bring a bench player onto a spot.
 * Different shifts: swap the two court players between shifts.
 * Returns an error message instead when the swap makes no sense.
 */
export function swapCells(plan, a, b) {
    const next = { shifts: plan.shifts.map((s) => ({ ...s, lineup: { ...s.lineup } })) };
    const pa = cellPlayer(plan, a);
    const pb = cellPlayer(plan, b);
    if (a.shift === b.shift) {
        const lu = next.shifts[a.shift].lineup;
        if ('spot' in a && 'spot' in b) {
            [lu[a.spot], lu[b.spot]] = [pb, pa];
        }
        else if ('spot' in a) {
            lu[a.spot] = pb;
        }
        else if ('spot' in b) {
            lu[b.spot] = pa;
        }
        else
            return 'Pick a spot on the court to swap with.';
        return next;
    }
    if (!('spot' in a) || !('spot' in b))
        return 'To move someone to another shift, swap two court spots.';
    const la = next.shifts[a.shift].lineup;
    const lb = next.shifts[b.shift].lineup;
    const inA = (id) => !!id && Object.values(plan.shifts[a.shift].lineup).includes(id);
    const inB = (id) => !!id && Object.values(plan.shifts[b.shift].lineup).includes(id);
    if (pa && pb && pa === pb)
        return 'That is the same player.';
    if (inA(pb))
        return 'They are already on court in that shift.';
    if (inB(pa))
        return 'They are already on court in that shift.';
    la[a.spot] = pb;
    lb[b.spot] = pa;
    return next;
}
