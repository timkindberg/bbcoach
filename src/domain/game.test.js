import { describe, expect, it } from 'vitest';
import { addFoul, adjustClock, applyShift, endHalf, halfElapsed, minuteStatus, newGame, playedMs, pregamePlan, replan, streakMs, subChanges, subIn, toggleClock, useTimeout, noChangeShiftDue, pregameInput, } from './game';
import { lineupIds } from './planner';
import { DEFAULT_SETTINGS } from './types';
const S = DEFAULT_SETTINGS;
const MIN = 60000;
const mk = (id, a, b = []) => ({ id, name: id, number: '1', primarySpot: a, secondarySpots: b });
const roster = [
    mk('ava', 1, [2]), mk('ben', 2, [3, 1]), mk('cal', 3, [2, 4]), mk('dee', 4, [5, 3]),
    mk('eli', 5, [4]), mk('fay', 2, [3, 5]), mk('gus', 4, [3, 5]), mk('hal', 3, [1, 2]),
];
function started() {
    let g = newGame(roster, S, 0);
    g = { ...g, plan: pregamePlan(roster, g, S).plan };
    return applyShift(g, 0, 0);
}
describe('playing-time clock', () => {
    it('accrues only for on-court players while running', () => {
        let g = started();
        const court = lineupIds(g.court);
        const bench = roster.find((p) => !court.includes(p.id)).id;
        g = toggleClock(g, 0);
        expect(playedMs(g, court[0], 2 * MIN)).toBe(2 * MIN);
        expect(playedMs(g, bench, 2 * MIN)).toBe(0);
        g = toggleClock(g, 2 * MIN); // pause
        expect(halfElapsed(g, 10 * MIN)).toBe(2 * MIN);
        expect(playedMs(g, court[0], 10 * MIN)).toBe(2 * MIN);
    });
    it('credits the outgoing player up to the sub and the incoming player after', () => {
        let g = toggleClock(started(), 0);
        const out = g.court[3];
        const inc = roster.find((p) => !lineupIds(g.court).includes(p.id)).id;
        g = subIn(g, inc, 3, 3 * MIN);
        expect(g.court[3]).toBe(inc);
        expect(playedMs(g, out, 5 * MIN)).toBe(3 * MIN);
        expect(playedMs(g, inc, 5 * MIN)).toBe(2 * MIN);
    });
    it('adjusts the clock and on-court minutes together, never below zero', () => {
        let g = toggleClock(started(), 0);
        g = adjustClock(g, 30000, MIN);
        expect(halfElapsed(g, MIN)).toBe(1.5 * MIN);
        expect(playedMs(g, g.court[1], MIN)).toBe(1.5 * MIN);
        g = adjustClock(g, -5 * MIN, MIN);
        expect(halfElapsed(g, MIN)).toBe(0);
    });
    it('timeouts pause the clock; ending the half resets it', () => {
        let g = toggleClock(started(), 0);
        g = useTimeout(g, 4 * MIN);
        expect(g.runningSince).toBeNull();
        expect(g.timeoutsUsed[0]).toBe(1);
        g = endHalf(g, S, 5 * MIN);
        expect(g.half).toBe(1);
        expect(halfElapsed(g, 9 * MIN)).toBe(0);
        g = endHalf(g, S, 9 * MIN);
        expect(g.phase).toBe('final');
    });
});
describe('fouls', () => {
    it('counts team fouls per half and fouls a player out at 5', () => {
        let g = started();
        for (let i = 0; i < 5; i++)
            g = addFoul(g, 'ava', S);
        expect(g.players.ava.out).toBe('fouled');
        expect(g.teamFouls).toEqual([5, 0]);
    });
});
describe('live re-plan', () => {
    it('keeps played shifts, excludes fouled-out players and keeps minimums', () => {
        let g = toggleClock(started(), 0);
        g = applyShift(g, 1, 5 * MIN);
        g = applyShift(g, 2, 10 * MIN);
        for (let i = 0; i < 5; i++)
            g = addFoul(g, 'ben', S);
        const { plan, minutes } = replan(roster, g, S, 12 * MIN);
        expect(plan.shifts).toHaveLength(8);
        expect(plan.shifts.slice(0, 3)).toEqual(g.plan.shifts.slice(0, 3));
        for (const sh of plan.shifts.slice(3))
            expect(lineupIds(sh.lineup)).not.toContain('ben');
        for (const p of roster)
            if (p.id !== 'ben')
                expect(minutes[p.id]).toBeGreaterThanOrEqual(10);
    });
    it('fits in a player who arrives at halftime', () => {
        let g = newGame(roster, S, 0);
        g = { ...g, attendance: { ...g.attendance, hal: 'absent' } };
        g = { ...g, plan: pregamePlan(roster, g, S).plan };
        g = toggleClock(applyShift(g, 0, 0), 0);
        for (let i = 1; i < 4; i++)
            g = applyShift(g, i, i * 5 * MIN);
        g = endHalf(g, S, 20 * MIN);
        g = { ...g, attendance: { ...g.attendance, hal: 'present' } };
        const { plan, minutes } = replan(roster, g, S, 20 * MIN);
        expect(minutes.hal).toBeGreaterThanOrEqual(10);
        expect(plan.shifts.slice(4).filter((sh) => lineupIds(sh.lineup).includes('hal')).length).toBeGreaterThanOrEqual(2);
    });
});
describe('minuteStatus', () => {
    it('escalates as time runs out', () => {
        expect(minuteStatus(10 * MIN, 0, S)).toBe('met');
        expect(minuteStatus(0, 25 * MIN, S)).toBe('ok');
        expect(minuteStatus(5 * MIN, 9 * MIN, S)).toBe('warn');
        expect(minuteStatus(5 * MIN, 4 * MIN, S)).toBe('danger');
    });
});
describe('subChanges', () => {
    it('lists each changed spot as out -> in, including players moving spots', () => {
        let g = started();
        const next = g.plan.shifts[1].lineup;
        const changes = subChanges(g, 1);
        for (const c of changes) {
            expect(c.in).toBe(next[c.spot]);
            expect(c.out).toBe(g.court[c.spot]);
            if (c.inFrom)
                expect(g.court[c.inFrom]).toBe(c.in);
        }
        g = applyShift(g, 1, 0);
        expect(subChanges(g, 1)).toEqual([]);
    });
    it('keeps the current player on a spot whose planned sub fouled out', () => {
        let g = started();
        const planned = lineupIds(g.plan.shifts[1].lineup).find((id) => !lineupIds(g.court).includes(id));
        const spot = (Object.entries(g.plan.shifts[1].lineup).find(([, id]) => id === planned)[0]);
        for (let i = 0; i < 5; i++)
            g = addFoul(g, planned, S);
        const changes = subChanges(g, 1);
        expect(changes.some((c) => c.in === planned)).toBe(false);
        const after = applyShift(g, 1, 0).court;
        expect(lineupIds(after)).toHaveLength(5);
        expect(lineupIds(after)).not.toContain(planned);
        // Whoever fills the spot is flagged as a fill-in unless they were already standing there.
        const c = changes.find((x) => x.spot === Number(spot));
        if (c)
            expect(c.fillIn).toBe(true);
        else
            expect(after[spot]).toBe(g.court[spot]);
    });
});
describe('streaks (time on court / on the bench in a row)', () => {
    it('counts on-court and bench stretches and resets them on a sub', () => {
        let g = toggleClock(started(), 0);
        const out = g.court[3];
        const inc = roster.find((p) => !lineupIds(g.court).includes(p.id)).id;
        expect(streakMs(g, out, 4 * MIN)).toBe(4 * MIN);
        expect(streakMs(g, inc, 4 * MIN)).toBe(4 * MIN);
        g = subIn(g, inc, 3, 4 * MIN);
        expect(streakMs(g, out, 6 * MIN)).toBe(2 * MIN);
        expect(streakMs(g, inc, 6 * MIN)).toBe(2 * MIN);
    });
});
describe('ending a half', () => {
    it("puts the next half's planned starting five on court", () => {
        let g = toggleClock(started(), 0);
        const h2 = g.plan.shifts.findIndex((sh) => sh.half === 1);
        g = applyShift(g, h2 - 1, 15 * MIN);
        g = endHalf(g, S, 20 * MIN);
        expect(g.half).toBe(1);
        expect(g.appliedShift).toBe(h2);
        expect(new Set(lineupIds(g.court))).toEqual(new Set(lineupIds(g.plan.shifts[h2].lineup)));
    });
    it('starts the next half from its first shift even if subs ran ahead before the break', () => {
        let g = toggleClock(started(), 0);
        const last = g.plan.shifts.length - 1;
        g = applyShift(g, last, 10 * MIN);
        g = endHalf(g, S, 20 * MIN);
        const h2 = g.plan.shifts.findIndex((sh) => sh.half === 1);
        expect(g.appliedShift).toBe(h2);
        expect(new Set(lineupIds(g.court))).toEqual(new Set(lineupIds(g.plan.shifts[h2].lineup)));
    });
});
describe('no-change shifts', () => {
    it('reports a same-five shift as due once its start time passes, so Live can skip it', () => {
        let g = started();
        // Make shift 1 identical to shift 0.
        const shifts = g.plan.shifts.map((x, i) => (i === 1 ? { ...x, lineup: { ...g.plan.shifts[0].lineup } } : x));
        g = toggleClock({ ...g, plan: { shifts } }, 0);
        const start1 = shifts[1].startMin * MIN;
        expect(noChangeShiftDue(g, start1 - 1000)).toBe(null);
        expect(noChangeShiftDue(g, start1 + 1000)).toBe(1);
        g = applyShift(g, 1, start1 + 1000);
        expect(noChangeShiftDue(g, start1 + 2000)).toBe(null);
    });
    it('never reports a shift that has subs in it', () => {
        const g = toggleClock(started(), 0);
        expect(subChanges(g, 1).length).toBeGreaterThan(0);
        expect(noChangeShiftDue(g, 60 * MIN)).toBe(null);
    });
});
describe('per-half shift counts', () => {
    it('a 2nd-half arrival is available from the first 2nd-half shift', () => {
        const settings = { ...S, shiftsByHalf: [2, 4] };
        const g = { ...newGame(roster, settings, 0), attendance: { ...newGame(roster, settings, 0).attendance, hal: 'late' } };
        expect(pregameInput(roster, g, settings).availability).toEqual({ hal: { from: 2 } });
    });
});
describe('minimumsProgress', () => {
    it('counts kids at the league minimum and lists who is short', async () => {
        const { minimumsProgress } = await import('./game');
        let g = toggleClock(started(), 0);
        const court = lineupIds(g.court);
        let p = minimumsProgress(g, S, 0);
        expect(p).toMatchObject({ total: roster.length, met: 0, allMet: false });
        p = minimumsProgress(g, S, S.minMinutes * MIN);
        expect(p.met).toBe(court.length);
        expect(p.short.map((x) => x.id).sort()).toEqual(roster.map((r) => r.id).filter((id) => !court.includes(id)).sort());
        // Fouled-out kids and kids who aren't here don't hold it up.
        g = { ...g, attendance: { ...g.attendance, [p.short[0].id]: 'absent' } };
        for (const id of p.short.slice(1).map((x) => x.id))
            g = { ...g, players: { ...g.players, [id]: { ...g.players[id], out: 'fouled' } } };
        expect(minimumsProgress(g, S, S.minMinutes * MIN).allMet).toBe(true);
    });
});
describe('free subs', () => {
    it('back to plan skips shifts whose time has passed', async () => {
        const { resumePlan } = await import('./game');
        let g = toggleClock(started(), 0);
        g = { ...commitAt(g, 12 * MIN), manual: true };
        const { game } = resumePlan(roster, g, S, 12 * MIN);
        expect(game.manual).toBeUndefined();
        const next = game.plan.shifts[game.appliedShift + 1];
        expect(next.half > 0 || next.startMin * MIN > 12 * MIN).toBe(true);
    });
});
function commitAt(g, t) {
    return adjustClock(g, 0, t);
}
describe('subPlan', () => {
    it('pairs bench kids with who comes off and lists spot switches separately', async () => {
        const { subPlan } = await import('./game');
        let g = started();
        const [a, b, c, d, e] = [1, 2, 3, 4, 5].map((s) => g.court[s]);
        const bench = roster.map((p) => p.id).filter((id) => ![a, b, c, d, e].includes(id));
        // Next shift: d moves 4 -> 5, bench[0] takes 4, e comes off; bench[1] replaces b at 2.
        const lineup = { 1: a, 2: bench[1], 3: c, 4: bench[0], 5: d };
        g = { ...g, plan: { shifts: [g.plan.shifts[0], { ...g.plan.shifts[1], lineup }] } };
        const { subs, moves } = subPlan(g, 1);
        expect(subs).toEqual([
            { in: bench[1], out: b, spot: 2, fillIn: false },
            { in: bench[0], out: e, spot: 4, fillIn: false },
        ]);
        expect(moves).toEqual([{ id: d, from: 4, to: 5 }]);
    });
});
