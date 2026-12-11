import type { Player, Spot } from './types.js';

/**
 * The coach's set: one ball handler at the top (spot 1), two cutters on the wings (spots 2/3)
 * who cut to the basket, and two screeners down low (spots 4/5) who come up to screen for them.
 * Kids practise as a cutter or a screener, so the two spots inside a role are interchangeable.
 */
export type Role = 'point' | 'cutter' | 'screener';
export const ROLES: Role[] = ['point', 'cutter', 'screener'];

export const ROLE_SPOTS: Record<Role, Spot[]> = { point: [1], cutter: [2, 3], screener: [4, 5] };
export const ROLE_LABEL: Record<Role, string> = { point: '1', cutter: 'Cutter', screener: 'Screener' };
/** In a sentence: "the 1", "cutter", "screener". */
export const ROLE_NAME: Record<Role, string> = { point: 'the 1', cutter: 'cutter', screener: 'screener' };
export const ROLE_SHORT: Record<Role, string> = { point: '1', cutter: 'Cut', screener: 'Scr' };
export const ROLE_HINT: Record<Role, string> = { point: 'Ball handler', cutter: 'Spots 2/3', screener: 'Spots 4/5' };

export function roleOfSpot(spot: Spot): Role {
  return spot === 1 ? 'point' : spot <= 3 ? 'cutter' : 'screener';
}

/** A player's roles, main role first (from the spots they list). */
export function playerRoles(p: Pick<Player, 'primarySpot' | 'secondarySpots'>): Role[] {
  const out: Role[] = [];
  for (const s of [p.primarySpot, ...p.secondarySpots]) {
    const r = roleOfSpot(s);
    if (!out.includes(r)) out.push(r);
  }
  return out;
}

export function hasRole(p: Pick<Player, 'primarySpot' | 'secondarySpots'>, role: Role): boolean {
  return playerRoles(p).includes(role);
}

/** True when the player can stand at this spot in the set: they list it, or another spot in the same role. */
export function playsSpot(p: Pick<Player, 'primarySpot' | 'secondarySpots'>, spot: Spot): boolean {
  return hasRole(p, roleOfSpot(spot));
}

/** Spots for a list of roles (main role first). */
export function spotsForRoles(roles: Role[]): { primarySpot: Spot; secondarySpots: Spot[] } {
  const spots = roles.flatMap((r) => ROLE_SPOTS[r]);
  return { primarySpot: spots[0] ?? 1, secondarySpots: spots.slice(1) };
}

/**
 * Turn a role on or off for a player, keeping their other spots as they were.
 * Turning on adds that role's spots; turning off removes them (a player always keeps at least one role).
 */
export function toggleRole<P extends Pick<Player, 'primarySpot' | 'secondarySpots'>>(p: P, role: Role): P {
  const spots = [p.primarySpot, ...p.secondarySpots.filter((s) => s !== p.primarySpot)];
  let next: Spot[];
  if (hasRole(p, role)) {
    next = spots.filter((s) => roleOfSpot(s) !== role);
    if (!next.length) return p;
  } else {
    next = [...spots, ...ROLE_SPOTS[role]];
  }
  return { ...p, primarySpot: next[0], secondarySpots: next.slice(1) };
}

/** Make this role the player's main one (adding it if needed). */
export function setMainRole<P extends Pick<Player, 'primarySpot' | 'secondarySpots'>>(p: P, role: Role): P {
  const withIt = hasRole(p, role) ? p : toggleRole(p, role);
  const spots = [withIt.primarySpot, ...withIt.secondarySpots.filter((s) => s !== withIt.primarySpot)];
  const mine = spots.filter((s) => roleOfSpot(s) === role);
  const rest = spots.filter((s) => roleOfSpot(s) !== role);
  const next = [...mine, ...rest];
  return { ...withIt, primarySpot: next[0], secondarySpots: next.slice(1) };
}

export function rolesText(p: Pick<Player, 'primarySpot' | 'secondarySpots'>): string {
  return playerRoles(p).map((r) => ROLE_LABEL[r]).join(' / ');
}
