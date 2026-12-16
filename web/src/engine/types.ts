// Data contract between the pipeline (export.py) and the app. schemaVersion 1. Source of truth.
export const SCHEMA_VERSION = 1;

export type Side = 'blue' | 'red';
export type Role = 'TOP' | 'JGL' | 'MID' | 'BOT' | 'SUP';
export const ROLES: Role[] = ['TOP', 'JGL', 'MID', 'BOT', 'SUP'];

export interface DraftAction { seq: number; kind: 'ban' | 'pick'; teamId: string; championId: string | null }
export interface RosterEntry { playerId: string; role: Role; championId: string; roleConf: number }

export interface TeamGameFeatures {
  lvl1Invade: boolean | null;
  lvl1Shape: 'invade' | 'river_cover' | 'default' | null;
  jgStartSide: 'top' | 'bot' | null;
  jgPathZones: string | null;
  jgFirstGankLane: 'top' | 'mid' | 'bot' | 'none' | null;
  jgFirstGankT: number | null;
  jgFirstGankResult: 'kill' | 'no_kill' | null;
  firstScuttleSide: 'top' | 'bot' | 'none' | null;
  firstScuttleT: number | null;
  laneSwap: boolean | null;
  firstEpic: 'grubs' | 'drake' | 'herald' | 'none' | null;
  tookFirstDrake: boolean | null;
  grubsFirstSet: number | null;
  drake1Presence: number | null;
  grubs1Presence: number | null;
  firstBlood: { got: boolean; lane: string | null; t: number | null } | null;
  firstTower: { got: boolean; lane: string | null; t: number | null } | null;
  gd10: number | null;
  gd15: number | null;
  jgKpPre10: number | null;
}

export interface TeamSideOfGame {
  teamId: string; side: Side; firstPick: boolean; win: boolean;
  roster: RosterEntry[]; features: TeamGameFeatures;
}

export interface GameRow {
  gameId: string; seriesId: string; date: string; event: string; league: string; stage: string;
  bestOf: number; fearless: boolean; gameNumber: number; patch: string;
  draft: DraftAction[]; teams: [TeamSideOfGame, TeamSideOfGame];
}

export interface TeamInfo { id: string; name: string; league: string; games: number; lastPlayed: string }
export interface PlayerInfo { id: string; name: string; teamIds: string[] }
export interface ChampionInfo { id: string; name: string; ddragon: string | null; archetype: string | null; archetypeGames: number }
export interface EventInfo { name: string; league: string; series: number; games: number; from: string; to: string }

export interface Core {
  schemaVersion: number;
  teams: TeamInfo[];
  players: PlayerInfo[];
  champions: ChampionInfo[];
  archetypes: { members: Record<string, string[]>; profiles: Record<string, Record<string, number>>; backtest: { cutoff: string; members: Record<string, string[]> } };
  events: EventInfo[];
  games: GameRow[];
}

export interface Manifest {
  schemaVersion: number; builtAt: string; gridRepoCommit: string | null; ddragonVersion: string | null;
  synthetic: boolean;
  coverage: { series: number; games: number; gamesInFeeds: number; byEvent: EventInfo[] };
  excluded: { invalid: number; incomplete: number };
  attribution: string;
}

export interface TrailFile { schemaVersion: number; teamId: string; step: number; trails: Record<string, { xy: number[]; gap: string }> }

export interface ReplayPlayer { playerId: string; name: string | null; role: Role; championId: string; side: Side; teamId: string; xy: (number | null)[]; gap: string }
export interface ReplayEvent { t: number; kind: string; x?: number | null; y?: number | null; team: string | null; lane?: string; tower?: string }
export interface ReplayFile { schemaVersion: number; gameId: string; step: number; players: ReplayPlayer[]; events: ReplayEvent[] }

export type Confidence = 'high' | 'medium' | 'low';
export interface Tell {
  id: string; family: 'draft' | 'fearless' | 'macro'; text: string;
  k: number; n: number; rate: number; leagueRate: number; z: number; confidence: Confidence;
  sourceGameIds: string[]; sampleGameIds: string[];
  championId?: string;
}

export type PlanFeature = 'jgStartSide' | 'jgFirstGankLane' | 'firstEpic' | 'lvl1Shape' | 'firstScuttleSide';
export interface EvidenceLevel { level: 'champion' | 'archetype' | 'team' | 'league'; n: number; weight: number }
export interface PlanPrediction {
  feature: PlanFeature;
  distribution: Record<string, number>;
  evidenceMix: EvidenceLevel[];
  sourceGameIds: string[];
  sourceLevel: EvidenceLevel['level'];
  draftInvariant: boolean;
  teamDistribution: Record<string, number>;
  leagueDistribution: Record<string, number>;
}
