import type { SourceDef } from '#lib/sources/registry.js';

export type JsonRecord = Record<string, string | number | boolean | null>;

export type MetricPoint = {
  source_id: string;
  metric: string;
  ts: number;
  value: number;
  dimensions: JsonRecord | null;
};

export type EventRow = {
  source_id: string;
  external_id: string;
  ts: number;
  kind: string;
  author: string | null;
  title: string | null;
  body: string | null;
  url: string | null;
  metadata: Record<string, unknown> | null;
};

/** The version of a game that every player currently gets. */
export type GameVersion = {
  app_id: string;
  game: string;
  /** A newer build has a higher number. 0 stands for a game that is not out yet. */
  build_id: number;
  /** The build as the game itself names it, shown instead of the number. */
  build_name?: string;
  /** Orders answers, so that an outdated one is recognized. */
  change_number: number;
  published_at: number;
};

export type FetcherInput = { source: SourceDef; env: Env; now: number };
export type FetcherOutput = {
  metric_points: MetricPoint[];
  events: EventRow[];
  game_versions?: GameVersion[];
  /** Set when part of the collection failed. The rest is stored, and the run still counts as failed. */
  failure?: Error;
};
export type Fetcher = (input: FetcherInput) => Promise<FetcherOutput>;
export type SourceCategory = 'platform' | 'event_feed';
