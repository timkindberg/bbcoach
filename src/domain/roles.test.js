import { describe, expect, it } from 'vitest';
import { playerRoles, playsSpot, rolesText, setMainRole, toggleRole } from './roles';
const pl = (primarySpot, secondarySpots = []) => ({ primarySpot, secondarySpots });
describe('roles', () => {
    it('reads roles from spots, main role first', () => {
        expect(playerRoles(pl(4, [2, 3]))).toEqual(['screener', 'cutter']);
        expect(rolesText(pl(1, [2]))).toBe('1 / Cutter');
    });
    it('treats both spots of a role as playable', () => {
        expect(playsSpot(pl(2), 3)).toBe(true);
        expect(playsSpot(pl(2), 4)).toBe(false);
    });
    it('toggles a role on and off, never leaving a player with none', () => {
        const p = toggleRole(pl(1), 'cutter');
        expect(p).toEqual(pl(1, [2, 3]));
        expect(toggleRole(p, 'point')).toEqual(pl(2, [3]));
        expect(toggleRole(pl(4, [5]), 'screener')).toEqual(pl(4, [5]));
    });
    it('makes a role the main one', () => {
        expect(setMainRole(pl(1, [2, 3]), 'cutter')).toEqual(pl(2, [3, 1]));
        expect(setMainRole(pl(1), 'screener')).toEqual(pl(4, [5, 1]));
    });
});
