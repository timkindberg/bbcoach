import { describe, expect, it } from 'vitest';
import { alertCrossing } from './alerts';
describe('alertCrossing', () => {
    it('warns once when crossing the lead time', () => {
        expect(alertCrossing(46000, 45000, 45000)).toBe('warn');
        expect(alertCrossing(45000, 44500, 45000)).toBe(null);
    });
    it('fires sub-now when reaching zero', () => {
        expect(alertCrossing(500, 0, 45000)).toBe('now');
        expect(alertCrossing(0, -500, 45000)).toBe(null);
    });
    it('a big jump past both thresholds plays sub-now', () => {
        expect(alertCrossing(60000, -1000, 45000)).toBe('now');
    });
    it('never fires when time goes backwards, is unknown, or the warning is off', () => {
        expect(alertCrossing(10000, 40000, 45000)).toBe(null);
        expect(alertCrossing(null, 1000, 45000)).toBe(null);
        expect(alertCrossing(46000, 44000, 0)).toBe(null);
    });
});
