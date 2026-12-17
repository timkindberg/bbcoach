import { pairsOf, setPartner } from './pairs.js';
import { SPOTS, type Lineup, type Player, type Spot, type Tier } from './types.js';

/**
 * Portable team format for import/export (paste box or #import= link).
 * `spots` is ordered: the first is the primary spot, the rest are secondary.
 * `opening` / `closing` map spot -> player name (the starting five and the five to finish games).
 */
export interface TeamFile {
  players: { name: string; number?: string; spots: number[]; tier?: number; core?: boolean }[];
  opening?: Record<string, string>;
  closing?: Record<string, string>;
  /** Cutter + screener pairs, by name. */
  pairs?: [string, string][];
}

export interface ImportResult {
  roster: Player[];
  opening: Lineup | null;
  closing: Lineup | null;
  added: number;
  updated: number;
  /** Duplicate players folded into one: removed id -> the id that was kept. */
  merged: Record<string, string>;
}

/**
 * Name key for matching: ignores case, accents' encoding, doubled spaces, and the invisible or
 * non-breaking spaces that copying from a chat or notes app can slip in ("Leo\u00a0Shova").
 */
export function nameKey(name: string): string {
  return name
    .normalize('NFKC')
    .replace(/[\u200b-\u200d\u2060\ufeff]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

const cleanName = (name: string) => name.normalize('NFKC').replace(/[\u200b-\u200d\u2060\ufeff]/g, '').replace(/\s+/g, ' ').trim();
const firstName = (name: string) => nameKey(name).split(' ')[0];
const jersey = (n: unknown) => String(n ?? '').replace(/^#/, '').trim();

const isSpot = (n: unknown): n is Spot => SPOTS.includes(n as Spot);

/** Accepts the JSON format or the plain-text format (see formatTeamText). */
export function parseTeamFile(text: string): TeamFile {
  const t = text.trim();
  const d = t.startsWith('{') ? parseJson(t) : parseTeamText(t);
  if (!d || !Array.isArray(d.players) || !d.players.length) throw new Error('No players found in that text.');
  d.players.forEach((p, i) => {
    if (!p || typeof p.name !== 'string' || !p.name.trim()) throw new Error(`Player ${i + 1} has no name.`);
    if (!Array.isArray(p.spots) || !p.spots.length || !p.spots.every(isSpot)) {
      throw new Error(`${p.name} needs at least one spot from 1 to 5.`);
    }
  });
  return d;
}

function parseJson(t: string): TeamFile {
  try {
    return JSON.parse(t) as TeamFile;
  } catch {
    throw new Error("That team text is cut off or garbled. Copy the whole thing and try again.");
  }
}

const PAIR_LINE = /^pairs?\s*:\s*(.*)$/i;
const LINEUP_LINE = /^(start(?:ing)?|open(?:ing)?|clos(?:e|ing))(?:\s+five|\s+lineup)?\s*:\s*(.*)$/i;
const SPOT_WORDS = String.raw`(?:[1-5]|cutters?|cut|screeners?|scr|point|pg)`;
const SPOT_LIST = String.raw`(${SPOT_WORDS}(?:[\s,/]+${SPOT_WORDS})*)`;
const TIER = String.raw`\s*(?:\(?\s*tier\s*([123])\s*\)?)?$`;
const PLAYER_LINE = new RegExp(String.raw`^#?\s*(\d*)\s+(.+?)\s*:\s*` + SPOT_LIST + TIER, 'i');
const PLAYER_LINE_NO_NUMBER = new RegExp(String.raw`^()(.+?)\s*:\s*` + SPOT_LIST + TIER, 'i');

/** "2, 3" -> [2, 3]; role words expand to their spots: "cutter" -> 2, 3; "screener" -> 4, 5. */
function parseSpots(text: string): number[] {
  const out: number[] = [];
  for (const tok of text.toLowerCase().split(/[\s,/]+/).filter(Boolean)) {
    const spots = /^cut/.test(tok) ? [2, 3] : /^scr/.test(tok) ? [4, 5] : /^(point|pg)$/.test(tok) ? [1] : [Number(tok)];
    for (const n of spots) if (!out.includes(n)) out.push(n);
  }
  return out;
}

/**
 * Plain-text team format, easy to type, edit and text to someone:
 *
 *   #22 Leo Shova: 1
 *   #42 Ari Proctor: cutter (tier 3)
 *   #24 Owen K: cutter (core)
 *   #5 Theo Socrates: screener
 *   #40 Miles: 1, cutter
 *   Start: 1 Leo, 2 Miles, 3 Ari, 4 Wayne, 5 Roman
 *   Close: 1 Leo, 2 Ari, 3 Owen K, 4 Miles, 5 Roman
 *   Pair: Theo + Owen K
 *
 * Spots (or roles: 1, cutter = 2/3, screener = 4/5) after the colon are in order: main first. Lineup names can be shortened
 * to anything that matches only one player ("Owen K").
 */
export function parseTeamText(text: string): TeamFile {
  const file: TeamFile = { players: [] };
  text.split(/\r?\n/).forEach((raw, i) => {
    const line = raw.replace(/[\u2018\u2019]/g, "'").trim();
    if (!line || line.startsWith('//')) return;
    const pl = line.match(PAIR_LINE);
    if (pl) {
      // "Pair: Theo + Owen K" or "Pairs: Theo + Owen K, Roman + Ari"
      for (const part of pl[1].split(/[,;]/).map((x) => x.trim()).filter(Boolean)) {
        const names = part.split(/\s*(?:\+|&|\/|\bwith\b|\band\b)\s*/i).map((x) => x.trim()).filter(Boolean);
        if (names.length !== 2) throw new Error(`Line ${i + 1}: write each pair as two names, like "Pair: Theo + Owen K".`);
        (file.pairs ??= []).push([names[0], names[1]]);
      }
      return;
    }
    const lm = line.match(LINEUP_LINE);
    if (lm) {
      const lu: Record<string, string> = {};
      for (const part of lm[2].split(',')) {
        const m = part.trim().match(/^([1-5])\s*[:.)-]?\s+(.+)$/);
        if (!m) throw new Error(`Line ${i + 1}: write each lineup entry as "spot name", like "1 Leo".`);
        lu[m[1]] = m[2].trim();
      }
      if (/^s/i.test(lm[1]) || /^o/i.test(lm[1])) file.opening = lu;
      else file.closing = lu;
      return;
    }
    // "(core)" or ", core" after the colon marks one of the coach's core players.
    const colon = line.indexOf(':');
    const after = colon < 0 ? '' : line.slice(colon + 1);
    const core = /\bcore\b/i.test(after);
    const plain = core ? line.slice(0, colon + 1) + after.replace(/[\s,]*\(?\s*core\s*\)?/i, '') : line;
    const pm = plain.match(PLAYER_LINE) ?? plain.match(PLAYER_LINE_NO_NUMBER);
    if (!pm) throw new Error(`Line ${i + 1} should look like "#22 Leo Shova: 1" or "#42 Ari: cutter". Got: ${line}`);
    file.players.push({
      name: pm[2].trim(),
      number: pm[1] || '',
      spots: parseSpots(pm[3]),
      ...(pm[4] ? { tier: Number(pm[4]) } : {}),
      ...(core ? { core: true } : {}),
    });
  });
  return file;
}

export function formatTeamText(file: TeamFile): string {
  const lines = file.players.map(
    (p) => `${p.number ? `#${p.number} ` : ''}${p.name}: ${p.spots.join(', ')}${p.tier ? ` (tier ${p.tier})` : ''}${p.core ? ' (core)' : ''}`,
  );
  const lu = (label: string, m?: Record<string, string>) => {
    if (!m || !Object.keys(m).length) return;
    lines.push(`${label}: ${SPOTS.filter((s) => m[String(s)]).map((s) => `${s} ${m[String(s)]}`).join(', ')}`);
  };
  lu('Start', file.opening);
  lu('Close', file.closing);
  for (const [a, b] of file.pairs ?? []) lines.push(`Pair: ${a} + ${b}`);
  return lines.join('\n');
}

/** Exact (case-insensitive) name match, else the only player whose name starts with it ("Owen K"). */
function findByName(roster: Player[], name: string): Player | undefined {
  const k = nameKey(name);
  const exact = roster.find((p) => nameKey(p.name) === k);
  if (exact) return exact;
  const starts = roster.filter((p) => nameKey(p.name).startsWith(k));
  return starts.length === 1 ? starts[0] : undefined;
}

/**
 * The existing player an imported line refers to: same name, else same jersey number and first name
 * ("Leo" #22 is "Leo Shova" #22), else the only player with that first name and no last name yet.
 */
function findExisting(roster: Player[], name: string, number: string, taken: Set<string>): Player | undefined {
  const free = roster.filter((p) => !taken.has(p.id));
  const k = nameKey(name);
  const exact = free.find((p) => nameKey(p.name) === k);
  if (exact) return exact;
  const first = firstName(name);
  if (number) {
    const byNumber = free.filter((p) => jersey(p.number) === number && firstName(p.name) === first);
    if (byNumber.length === 1) return byNumber[0];
  }
  const short = free.filter((p) => nameKey(p.name) === first);
  return short.length === 1 ? short[0] : undefined;
}

/**
 * Merge a team file into a roster, matching players by name so ids and history survive.
 * Players already in the roster twice under the same name and number (from an earlier import that didn't match)
 * are folded into one, keeping the first; `merged` says which ids went away.
 */
export function importTeam(roster: Player[], file: TeamFile, makeId: () => string): ImportResult {
  const merged: Record<string, string> = {};
  const keptByKey = new Map<string, Player>();
  const out: Player[] = [];
  for (const p of roster) {
    // Same name and same jersey: one kid entered twice. Two kids can share a first name, so the number counts.
    const k = `${nameKey(p.name)}#${jersey(p.number)}`;
    const first = keptByKey.get(k);
    if (first) merged[p.id] = first.id;
    else {
      const copy = { ...p };
      keptByKey.set(k, copy);
      out.push(copy);
    }
  }
  let added = 0;
  let updated = 0;
  const taken = new Set<string>();
  for (const fp of file.players) {
    const spots = [...new Set(fp.spots)] as Spot[];
    const fields = {
      name: cleanName(fp.name),
      number: jersey(fp.number),
      primarySpot: spots[0],
      secondarySpots: spots.slice(1),
      tier: [1, 2, 3].includes(fp.tier as number) ? (fp.tier as Tier) : undefined,
      core: fp.core ? true : undefined,
    };
    const existing = findExisting(out, fields.name, fields.number, taken);
    if (existing) {
      Object.assign(existing, fields);
      taken.add(existing.id);
      updated++;
    } else {
      const p = { id: makeId(), ...fields };
      out.push(p);
      taken.add(p.id);
      added++;
    }
  }
  const resolve = (m?: Record<string, string>): Lineup | null => {
    if (!m) return null;
    const lu: Lineup = {};
    for (const s of SPOTS) {
      const name = m[String(s)];
      lu[s] = (name && findByName(out, name)?.id) || null;
    }
    return lu;
  };
  const opening = resolve(file.opening);
  const closing = resolve(file.closing);
  // The pasted text is the team: kids in it get exactly the pairs it lists (none if it lists none).
  let team = out;
  for (const p of out) if (taken.has(p.id) && p.partner) team = setPartner(team, p.id, null);
  for (const [a, b] of file.pairs ?? []) {
    const pa = findByName(team, a);
    const pb = findByName(team, b);
    if (!pa) throw new Error(`Pair: no player called "${a}".`);
    if (!pb) throw new Error(`Pair: no player called "${b}".`);
    if (pa.id !== pb.id) team = setPartner(team, pa.id, pb.id);
  }
  return { roster: team, opening, closing, added, updated, merged };
}

/** Point every reference to a merged-away player at the one that was kept (lineups, plans, games). */
export function remapIds<T>(value: T, merged: Record<string, string>): T {
  if (value == null || !Object.keys(merged).length) return value;
  const json = JSON.stringify(value).replace(/"([^"\\]*)"/g, (m, s: string) => (Object.hasOwn(merged, s) ? JSON.stringify(merged[s]) : m));
  return JSON.parse(json) as T;
}

export function exportTeam(roster: Player[], closing: Lineup | null, opening: Lineup | null = null): TeamFile {
  const byId = new Map(roster.map((p) => [p.id, p]));
  const file: TeamFile = {
    players: roster.map((p) => ({
      name: p.name,
      number: p.number,
      spots: [p.primarySpot, ...p.secondarySpots],
      ...(p.tier ? { tier: p.tier } : {}),
      ...(p.core ? { core: true } : {}),
    })),
  };
  const pairs = pairsOf(roster).map(([a, b]): [string, string] => [a.name, b.name]);
  if (pairs.length) file.pairs = pairs;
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
