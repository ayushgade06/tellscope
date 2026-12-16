import { createContext, use, type ReactNode } from 'react';
import { indexPlayers, type PlayerIndexEntry } from '../engine/pools';
import type { ChampionInfo, Core, GameRow, Manifest, PlayerInfo, TeamInfo } from '../engine/types';
import type { BacktestFile } from './load';
import { DEFAULT_KAPPAS, type Kappas } from '../engine/planRead';
import { DEFAULT_WEIGHTS, type PickWeights } from '../engine/predictPick';

export interface Data {
  core: Core;
  manifest: Manifest;
  backtest: BacktestFile | null;
  games: GameRow[];
  gameById: Map<string, GameRow>;
  team: (id: string) => TeamInfo | undefined;
  teamName: (id: string) => string;
  champ: (id: string) => ChampionInfo | undefined;
  champName: (id: string) => string;
  player: (id: string) => PlayerInfo | undefined;
  playerName: (id: string) => string;
  players: Map<string, PlayerIndexEntry[]>;
  archetypeOf: (championId: string) => string | null;
  latestDate: string;
  kappas: Kappas;
  pickWeights: PickWeights;
  portrait: (championId: string) => string | null;
}

export function buildData(core: Core, manifest: Manifest, backtest: BacktestFile | null): Data {
  const teams = new Map(core.teams.map((t) => [t.id, t]));
  const champs = new Map(core.champions.map((c) => [c.id, c]));
  const players = new Map(core.players.map((p) => [p.id, p]));
  const gameById = new Map(core.games.map((g) => [g.gameId, g]));
  const ver = manifest.ddragonVersion;
  return {
    core, manifest, backtest, games: core.games, gameById,
    team: (id) => teams.get(id),
    teamName: (id) => teams.get(id)?.name ?? id,
    champ: (id) => champs.get(id),
    champName: (id) => champs.get(id)?.name ?? id,
    player: (id) => players.get(id),
    playerName: (id) => players.get(id)?.name ?? id,
    players: indexPlayers(core.games),
    archetypeOf: (id) => champs.get(id)?.archetype ?? null,
    latestDate: core.games.at(-1)?.date ?? new Date().toISOString(),
    kappas: backtest?.chosen.kappas ?? DEFAULT_KAPPAS,
    pickWeights: { ...DEFAULT_WEIGHTS, ...(backtest?.chosen.pickWeights ?? {}) },
    portrait: (id) => {
      const dd = champs.get(id)?.ddragon;
      return dd && ver ? `https://ddragon.leagueoflegends.com/cdn/${ver}/img/champion/${dd}.png` : null;
    },
  };
}

const Ctx = createContext<Data | null>(null);

export function DataProvider({ data, children }: { data: Data; children: ReactNode }) {
  return <Ctx value={data}>{children}</Ctx>;
}

export function useData(): Data {
  const d = use(Ctx);
  if (!d) throw new Error('useData outside DataProvider');
  return d;
}

