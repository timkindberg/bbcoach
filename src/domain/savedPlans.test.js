import { describe, expect, it } from 'vitest';
import { newGame, pregamePlan } from './game';
import { applySavedPlan, savePlan } from './savedPlans';
import { DEFAULT_SETTINGS } from './types';
const mk = (id, s) => ({ id, name: id, number: '1', primarySpot: s, secondarySpots: [] });
const roster = [mk('a', 1), mk('b', 2), mk('c', 3), mk('d', 4), mk('e', 5), mk('f', 2), mk('g', 4)];
function planned() {
    const g = { ...newGame(roster, DEFAULT_SETTINGS, 0), attendance: { ...newGame(roster, DEFAULT_SETTINGS, 0).attendance, g: 'absent' } };
    return { ...g, plan: pregamePlan(roster, g, DEFAULT_SETTINGS).plan };
}
describe('saved plans', () => {
    it('saves a copy, and saving under the same name replaces it', () => {
        const g = planned();
        let list = savePlan([], 'Full squad', g, DEFAULT_SETTINGS, null, null, 'x1', 100);
        expect(list).toHaveLength(1);
        expect(list[0].plan).toEqual(g.plan);
        expect(list[0].plan).not.toBe(g.plan);
        list = savePlan(list, ' full SQUAD ', g, { ...DEFAULT_SETTINGS, minCore: 2 }, null, null, 'x2', 200);
        expect(list).toHaveLength(1);
        expect(list[0]).toMatchObject({ id: 'x1', savedAt: 200, settings: { minCore: 2 } });
        list = savePlan(list, 'No Wayne', g, DEFAULT_SETTINGS, null, null, 'x3', 300);
        expect(list.map((p) => p.name)).toEqual(['full SQUAD', 'No Wayne']);
    });
    it('using one restores its plan and attendance; kids added since count as here and flag a re-plan', () => {
        const g = planned();
        const [sp] = savePlan([], 'A', g, DEFAULT_SETTINGS, null, null, 'x', 0);
        const fresh = newGame(roster, DEFAULT_SETTINGS, 5);
        const used = applySavedPlan(fresh, sp, roster.map((p) => p.id));
        expect(used.plan).toEqual(g.plan);
        expect(used.attendance.g).toBe('absent');
        expect(used.needsReplan).toBeUndefined();
        const withNew = applySavedPlan(fresh, sp, [...roster.map((p) => p.id), 'h']);
        expect(withNew.attendance.h).toBe('present');
        expect(withNew.needsReplan).toBeTruthy();
    });
    it('does nothing without a plan', () => {
        expect(savePlan([], 'A', newGame(roster, DEFAULT_SETTINGS, 0), DEFAULT_SETTINGS, null, null, 'x')).toEqual([]);
    });
});
