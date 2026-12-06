import type { Player } from './types.js';

/**
 * Short names for tight spaces: first name, plus last initial(s) when first names clash
 * ("Owen K" / "Owen S"), falling back to the jersey number if that still clashes.
 */
export function shortNames(players: Player[]): Map<string, string> {
  const parts = (p: Player) => p.name.trim().split(/\s+/);
  const first = (p: Player) => parts(p)[0] ?? p.name;
  const out = new Map<string, string>();
  const byFirst = new Map<string, Player[]>();
  for (const p of players) {
    const k = first(p).toLowerCase();
    byFirst.set(k, [...(byFirst.get(k) ?? []), p]);
  }
  for (const group of byFirst.values()) {
    if (group.length === 1) {
      out.set(group[0].id, first(group[0]));
      continue;
    }
    for (let n = 1; n <= 3; n++) {
      const names = group.map((p) => {
        const last = parts(p).slice(1).join(' ');
        return last ? `${first(p)} ${last.slice(0, n)}` : first(p);
      });
      if (new Set(names.map((x) => x.toLowerCase())).size === names.length || n === 3) {
        const unique = new Set(names.map((x) => x.toLowerCase())).size === names.length;
        group.forEach((p, i) => out.set(p.id, unique ? names[i] : `${first(p)} #${p.number}`));
        break;
      }
    }
  }
  return out;
}
