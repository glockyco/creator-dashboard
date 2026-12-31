import { gameVersionStatements } from '#lib/server/game-versions.js';
import type { FetcherOutput } from '#lib/types/domain.js';

/**
 * Stores what a collection returned, without recording how the run ended. Metrics, events, versions and
 * incidents are kept for good, so nothing deletes old rows.
 */
export function outputStatements(
  db: D1Database,
  sourceId: string,
  now: number,
  output: FetcherOutput
): D1PreparedStatement[] {
  return [
    ...output.metric_points.map((point) =>
      db
        .prepare(
          "INSERT INTO metric_points (source_id, metric, ts, value, dimensions) VALUES (?, ?, ?, ?, ?) ON CONFLICT(source_id, metric, ts, COALESCE(dimensions, '')) DO UPDATE SET value = excluded.value"
        )
        .bind(
          point.source_id,
          point.metric,
          point.ts,
          point.value,
          point.dimensions ? JSON.stringify(point.dimensions) : null
        )
    ),
    ...output.events.map((event) =>
      db
        .prepare(
          // Reviews can be edited or flip sentiment; keep the original event time and refresh the content.
          `INSERT INTO events (source_id, external_id, ts, kind, author, title, body, url, metadata)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
           ON CONFLICT(source_id, external_id) DO UPDATE SET
             author = excluded.author, title = excluded.title, body = excluded.body,
             url = excluded.url, metadata = excluded.metadata
           WHERE events.title IS NOT excluded.title OR events.body IS NOT excluded.body
             OR events.url IS NOT excluded.url OR events.metadata IS NOT excluded.metadata
             OR events.author IS NOT excluded.author`
        )
        .bind(
          event.source_id,
          event.external_id,
          event.ts,
          event.kind,
          event.author,
          event.title,
          event.body,
          event.url,
          event.metadata ? JSON.stringify(event.metadata) : null
        )
    ),
    ...(output.game_versions ?? []).flatMap((version) => gameVersionStatements(db, sourceId, now, version))
  ];
}

export function successStatements(
  db: D1Database,
  sourceId: string,
  now: number,
  output: FetcherOutput,
  /** A cron-dispatched run, which advances the cadence gate. Manual retries do not. */
  scheduled: boolean
): D1PreparedStatement[] {
  return [
    ...outputStatements(db, sourceId, now, output),
    db
      .prepare(
        `
      INSERT INTO fetcher_runs (
        source_id, last_run_at, last_scheduled_run_at, last_success_at, last_status, last_error, consecutive_failures
      )
      VALUES (?, ?, ?, ?, 'success', NULL, 0)
      ON CONFLICT(source_id) DO UPDATE SET
        last_run_at = excluded.last_run_at,
        last_scheduled_run_at = COALESCE(excluded.last_scheduled_run_at, fetcher_runs.last_scheduled_run_at),
        last_success_at = excluded.last_success_at,
        last_status = 'success',
        last_error = NULL,
        consecutive_failures = 0
    `
      )
      .bind(sourceId, now, scheduled ? now : null, now)
  ];
}
