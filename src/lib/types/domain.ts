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

/** The version of a game that Steam currently gives to every player. */
export type GameVersion = {
  app_id: string;
  game: string;
  build_id: number;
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
