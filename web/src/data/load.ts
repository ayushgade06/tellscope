import { SCHEMA_VERSION, type Core, type Manifest, type ReplayFile, type TrailFile } from '../engine/types';

export class ArtifactMissingError extends Error {
  path: string;
  status?: number;
  constructor(path: string, status?: number) {
    super(`Data file ${path} is missing (${status ?? 'network error'}).`);
    this.path = path;
    this.status = status;
  }
}
export class SchemaMismatchError extends Error {
  path: string;
  constructor(path: string, found: unknown) {
    super(`Data file ${path} has schema ${String(found)}; this app reads schema ${SCHEMA_VERSION}.`);
    this.path = path;
  }
}

const BASE = `${import.meta.env.BASE_URL}data/`;
const cache = new Map<string, Promise<unknown>>();

async function fetchJson<T extends { schemaVersion?: number }>(path: string, check = true): Promise<T> {
  let res: Response;
  try {
    res = await fetch(BASE + path);
  } catch {
    throw new ArtifactMissingError(path);
  }
  if (!res.ok) throw new ArtifactMissingError(path, res.status);
  const body = (await res.json()) as T;
  if (check && body.schemaVersion !== SCHEMA_VERSION) throw new SchemaMismatchError(path, body.schemaVersion);
  return body;
}

/** Typed, memoized artifact fetch. Failed fetches are evicted so "Retry" works. */
export function load<T extends { schemaVersion?: number }>(path: string, check = true): Promise<T> {
  if (!cache.has(path)) {
    const p = fetchJson<T>(path, check);
    p.catch(() => cache.delete(path));
    cache.set(path, p);
  }
  return cache.get(path) as Promise<T>;
}

export const loadManifest = () => load<Manifest>('manifest.json');
export const loadCore = () => load<Core>('core.json');
export const loadTrails = (teamId: string) => load<TrailFile>(`trails/${teamId}.json`);
export const loadReplay = (gameId: string) => load<ReplayFile>(`replays/${gameId}.json`);

export interface BacktestFile {
  schemaVersion: number; generatedAt: string;
  window: { cutoff: string; from: string; to: string; tuneGames: number; holdoutGames: number; historyDays: number };
  chosen: { kappas: { team: number; archetype: number; champion: number }; pickWeights: Record<string, number> };
  metrics: { target: string; model: string; n: number; acc: number; logloss: number; brier: number; ci95: { acc: [number, number]; logloss: [number, number] } }[];
  picks: { n: number; model: { top1: number; top5: number; ci95top5: [number, number] }; metaOnly: { top1: number; top5: number; ci95top5: [number, number] } };
  notes: string;
}
export const loadBacktest = () => load<BacktestFile>('backtest.json');
