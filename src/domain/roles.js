export const ROLES = ['point', 'cutter', 'screener'];
export const ROLE_SPOTS = { point: [1], cutter: [2, 3], screener: [4, 5] };
export const ROLE_LABEL = { point: '1', cutter: 'Cutter', screener: 'Screener' };
/** In a sentence: "the 1", "cutter", "screener". */
export const ROLE_NAME = { point: 'the 1', cutter: 'cutter', screener: 'screener' };
export const ROLE_SHORT = { point: '1', cutter: 'Cut', screener: 'Scr' };
export const ROLE_HINT = { point: 'Ball handler', cutter: 'Spots 2/3', screener: 'Spots 4/5' };
export function roleOfSpot(spot) {
    return spot === 1 ? 'point' : spot <= 3 ? 'cutter' : 'screener';
}
/** A player's roles, main role first (from the spots they list). */
export function playerRoles(p) {
    const out = [];
    for (const s of [p.primarySpot, ...p.secondarySpots]) {
        const r = roleOfSpot(s);
        if (!out.includes(r))
            out.push(r);
    }
    return out;
}
export function hasRole(p, role) {
    return playerRoles(p).includes(role);
}
/** True when the player can stand at this spot in the set: they list it, or another spot in the same role. */
export function playsSpot(p, spot) {
    return hasRole(p, roleOfSpot(spot));
}
/** Spots for a list of roles (main role first). */
export function spotsForRoles(roles) {
    const spots = roles.flatMap((r) => ROLE_SPOTS[r]);
    return { primarySpot: spots[0] ?? 1, secondarySpots: spots.slice(1) };
}
/**
 * Turn a role on or off for a player, keeping their other spots as they were.
 * Turning on adds that role's spots; turning off removes them (a player always keeps at least one role).
 */
export function toggleRole(p, role) {
    const spots = [p.primarySpot, ...p.secondarySpots.filter((s) => s !== p.primarySpot)];
    let next;
    if (hasRole(p, role)) {
        next = spots.filter((s) => roleOfSpot(s) !== role);
        if (!next.length)
            return p;
    }
    else {
        next = [...spots, ...ROLE_SPOTS[role]];
    }
    return { ...p, primarySpot: next[0], secondarySpots: next.slice(1) };
}
/** Make this role the player's main one (adding it if needed). */
export function setMainRole(p, role) {
    const withIt = hasRole(p, role) ? p : toggleRole(p, role);
    const spots = [withIt.primarySpot, ...withIt.secondarySpots.filter((s) => s !== withIt.primarySpot)];
    const mine = spots.filter((s) => roleOfSpot(s) === role);
    const rest = spots.filter((s) => roleOfSpot(s) !== role);
    const next = [...mine, ...rest];
    return { ...withIt, primarySpot: next[0], secondarySpots: next.slice(1) };
}
export function rolesText(p) {
    return playerRoles(p).map((r) => ROLE_LABEL[r]).join(' / ');
}
