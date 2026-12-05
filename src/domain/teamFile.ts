import { SPOTS, type Lineup, type Player, type Spot, type Tier } from './types';

/**
 * Portable team format for import/export (paste box or #import= link).
 * `spots` is ordered: the first is the primary spot, the rest are secondary.
 * `opening` / `closing` map spot -> player name (the starting five and the five to finish games).
 */
export interface TeamFile {
  players: { name: string; number?: string; spots: number[]; tier?: number }[];
  opening?: Record<string, string>;
  closing?: Record<string, string>;
}

export interface ImportResult {
  roster: Player[];
  opening: Lineup | null;
  closing: Lineup | null;
  added: number;
  updated: number;
}

const isSpot = (n: unknown): n is Spot => SPOTS.includes(n as Spot);

export function parseTeamFile(text: string): TeamFile {
  let data: unknown;
  try {
    data = JSON.parse(text.trim());
  } catch {
    throw new Error("That doesn't look like a team file. Paste the whole text, starting with {.");
  }
  const d = data as TeamFile;
  if (!d || !Array.isArray(d.players)) throw new Error('No players found in that text.');
  d.players.forEach((p, i) => {
    if (!p || typeof p.name !== 'string' || !p.name.trim()) throw new Error(`Player ${i + 1} has no name.`);
    if (!Array.isArray(p.spots) || !p.spots.length || !p.spots.every(isSpot)) {
      throw new Error(`${p.name} needs at least one spot from 1 to 5.`);
    }
  });
  return d;
}

/** Merge a team file into a roster, matching players by name (case-insensitive) so ids and history survive. */
export function importTeam(roster: Player[], file: TeamFile, makeId: () => string): ImportResult {
  const out = roster.map((p) => ({ ...p }));
  const key = (s: string) => s.trim().toLowerCase();
  let added = 0;
  let updated = 0;
  for (const fp of file.players) {
    const spots = [...new Set(fp.spots)] as Spot[];
    const fields = {
      name: fp.name.trim(),
      number: String(fp.number ?? '').trim(),
      primarySpot: spots[0],
      secondarySpots: spots.slice(1),
      tier: [1, 2, 3].includes(fp.tier as number) ? (fp.tier as Tier) : undefined,
    };
    const existing = out.find((p) => key(p.name) === key(fp.name));
    if (existing) {
      Object.assign(existing, fields);
      updated++;
    } else {
      out.push({ id: makeId(), ...fields });
      added++;
    }
  }
  const resolve = (m?: Record<string, string>): Lineup | null => {
    if (!m) return null;
    const lu: Lineup = {};
    for (const s of SPOTS) {
      const name = m[String(s)];
      lu[s] = (name && out.find((x) => key(x.name) === key(name))?.id) || null;
    }
    return lu;
  };
  const opening = resolve(file.opening);
  const closing = resolve(file.closing);
  return { roster: out, opening, closing, added, updated };
}

export function exportTeam(roster: Player[], closing: Lineup | null, opening: Lineup | null = null): TeamFile {
  const byId = new Map(roster.map((p) => [p.id, p]));
  const file: TeamFile = {
    players: roster.map((p) => ({
      name: p.name,
      number: p.number,
      spots: [p.primarySpot, ...p.secondarySpots],
      ...(p.tier ? { tier: p.tier } : {}),
    })),
  };
  const names = (lu: Lineup | null) => {
    if (!lu || !SPOTS.some((s) => lu[s])) return undefined;
    const m: Record<string, string> = {};
    for (const s of SPOTS) {
      const p = lu[s] ? byId.get(lu[s]!) : undefined;
      if (p) m[String(s)] = p.name;
    }
    return m;
  };
  const o = names(opening);
  const c = names(closing);
  if (o) file.opening = o;
  if (c) file.closing = c;
  return file;
}

/** base64url so the file fits in a link: https://…/#import=<encoded> */
export function encodeTeamLink(file: TeamFile): string {
  const bytes = new TextEncoder().encode(JSON.stringify(file));
  let bin = '';
  bytes.forEach((b) => (bin += String.fromCharCode(b)));
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function decodeTeamLink(encoded: string): string {
  const b64 = encoded.replace(/-/g, '+').replace(/_/g, '/');
  const bin = atob(b64 + '='.repeat((4 - (b64.length % 4)) % 4));
  return new TextDecoder().decode(Uint8Array.from(bin, (c) => c.charCodeAt(0)));
}
