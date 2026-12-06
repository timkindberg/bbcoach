export type Spot = 1 | 2 | 3 | 4 | 5;
export const SPOTS: Spot[] = [1, 2, 3, 4, 5];

export type Tier = 1 | 2 | 3;

export interface Player {
  id: string;
  name: string;
  number: string;
  primarySpot: Spot;
  secondarySpots: Spot[];
  /** Optional skill tier, used only for balancing shifts. */
  tier?: Tier;
}

export interface Settings {
  halves: number;
  halfMinutes: number;
  onCourt: number;
  minMinutes: number;
  foulOutAt: number;
  timeoutsPerHalf: number;
  shiftsPerHalf: number;
  maxConsecutiveSits: number;
  /** Most shifts a player should play in a row (halftime does not reset it). */
  maxConsecutivePlays: number;
  effortStats: boolean;
}

export const DEFAULT_SETTINGS: Settings = {
  halves: 2,
  halfMinutes: 20,
  onCourt: 5,
  minMinutes: 10,
  foulOutAt: 5,
  timeoutsPerHalf: 2,
  shiftsPerHalf: 4,
  maxConsecutiveSits: 2,
  maxConsecutivePlays: 2,
  effortStats: false,
};

/** Spot -> player id (or null when the spot is empty). */
export type Lineup = Partial<Record<Spot, string | null>>;

export interface Shift {
  half: number; // 0-based
  /** Minutes from the start of the half. */
  startMin: number;
  durationMin: number;
  lineup: Lineup;
}

export interface Plan {
  shifts: Shift[];
}

export type WarningCode =
  | 'min-minutes'
  | 'min-unreachable'
  | 'no-spot1'
  | 'spot1-overload'
  | 'unlisted-spot'
  | 'nobody-lists-spot'
  | 'long-sit'
  | 'long-stint'
  | 'short-handed'
  | 'unavailable'
  | 'duplicate'
  | 'closing';

export interface PlanWarning {
  code: WarningCode;
  /** 'high' for hard/near-hard rules, 'low' for soft ones. */
  level: 'high' | 'low';
  message: string;
  playerId?: string;
  shift?: number;
}
