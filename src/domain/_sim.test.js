import { test } from 'vitest';
import { readFileSync } from 'node:fs';
import { parseTeamText, importTeam } from './teamFile.js';
import { planGame, lineupIds } from './planner.js';
import { DEFAULT_SETTINGS } from './types.js';
test('sim', () => {
    const f = parseTeamText(readFileSync('/mnt/project-files/team/4b-proctor-game-12-12.txt', 'utf8'));
    let i = 0;
    const r = importTeam([], f, () => 'p' + (i++));
    for (const sph of [4, 5, 6])
        for (const ms of [1]) {
            const settings = { ...DEFAULT_SETTINGS, shiftsPerHalf: sph, maxConsecutiveSits: ms };
            const res = planGame({ players: r.roster, settings, opening: r.opening, closing: r.closing });
            const sh = res.plan.shifts;
            let worst = 0;
            const per = [];
            for (const p of r.roster) {
                let run = 0, mx = 0, onrun = 0, onmx = 0;
                for (const s of sh) {
                    if (lineupIds(s.lineup).includes(p.id)) {
                        run = 0;
                        onrun += s.durationMin;
                        onmx = Math.max(onmx, onrun);
                    }
                    else {
                        run += s.durationMin;
                        onrun = 0;
                        mx = Math.max(mx, run);
                    }
                }
                per.push(`${p.name.split(' ')[0]} ${res.minutes[p.id]}m sit${mx} on${onmx}`);
                worst = Math.max(worst, mx);
            }
            console.log(res.warnings.map(w => w.code === "closing" || w.code === "long-sit" ? w.message : w.code).join(" ; "));
            console.log(`shifts/half=${sph} maxSits=${ms} worstSit=${worst}min\n  ${per.join(' | ')}`);
        }
});
