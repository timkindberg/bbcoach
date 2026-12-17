import type { Player, Spot } from './types.js';

/**
 * Cutter + screener pairs: two kids who practise the screen-and-cut together. Plans keep a pair on court
 * together and sub them in and out at the same time. Each player stores their partner's id (both ways).
 */

/** The partner of `p` among `players`, if any. A one-way link counts while the other kid has no partner of their own. */
export function partnerOf<P extends Pick<Player, 'id' | 'partner'>>(p: P, players: P[]): P | undefined {
  if (!p.partner || p.partner === p.id) return undefined;
  const q = players.find((x) => x.id === p.partner);
  if (!q) return undefined;
  return !q.partner || q.partner === p.id ? q : undefined;
}

/** Every pair among `players`, each once, in roster order. */
export function pairsOf<P extends Pick<Player, 'id' | 'partner'>>(players: P[]): [P, P][] {
  const out: [P, P][] = [];
  const seen = new Set<string>();
  for (const p of players) {
    if (seen.has(p.id)) continue;
    const q = partnerOf(p, players);
    if (q && !seen.has(q.id)) {
      out.push([p, q]);
      seen.add(p.id);
      seen.add(q.id);
    }
  }
  return out;
}

/** Link `id` with `partnerId` (or unlink when null), clearing anyone either kid was paired with before. */
export function setPartner<P extends Pick<Player, 'id' | 'partner'>>(roster: P[], id: string, partnerId: string | null): P[] {
  const me = roster.find((p) => p.id === id);
  const oldIds = new Set([me?.partner, partnerId ? roster.find((p) => p.id === partnerId)?.partner : undefined].filter(Boolean));
  return roster.map((p) => {
    if (p.id === id) return withPartner(p, partnerId ?? undefined);
    if (partnerId && p.id === partnerId) return withPartner(p, id);
    if (oldIds.has(p.id) || p.partner === id || (partnerId && p.partner === partnerId)) return withPartner(p, undefined);
    return p;
  });
}

function withPartner<P extends Pick<Player, 'partner'>>(p: P, partner: string | undefined): P {
  if (p.partner === partner) return p;
  const next = { ...p };
  if (partner) next.partner = partner;
  else delete next.partner;
  return next;
}

/** Left side of the set is spots 2 (cutter) and 4 (screener); right side is 3 and 5. A pair works one side. */
export function sideOf(spot: Spot): 'left' | 'right' | null {
  return spot === 2 || spot === 4 ? 'left' : spot === 3 || spot === 5 ? 'right' : null;
}
