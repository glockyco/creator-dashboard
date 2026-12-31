import { getSource } from '#lib/sources/registry.js';
import type { JobMsg } from '#lib/types/orchestration.js';
import { maybeSendFailureAlert, maybeSendRecoveryAlert } from '#lib/server/alerts/dedup.js';
import {
  getActiveIncident,
  prepareIncidentResolution,
  recordCollectionFailure,
  type CollectionIncident
} from '#lib/server/incidents/index.js';
import { sendGameVersionNotices } from '#lib/server/game-versions.js';
import { log } from '#lib/server/log.js';
import { classify } from './errors';
import { outputStatements, successStatements } from './persist';

export async function consumeMessage(message: Message<JobMsg>, env: Env, now = Date.now()): Promise<void> {
  const { source_id, force } = message.body;
  const source = getSource(source_id);
  if (!source) {
    log('warn', 'dropping unknown source job', { source_id });
    message.ack();
    return;
  }

  // Only a fresh scheduled dispatch is gated, and only by earlier scheduled runs: a redelivered retry follows
  // a failure that just ran, and a manual retry must not push the next hourly collection back.
  if (!force && message.attempts <= 1) {
    const run = await env.DB.prepare('SELECT last_scheduled_run_at FROM fetcher_runs WHERE source_id = ?')
      .bind(source_id)
      .first<{ last_scheduled_run_at: number | null }>();
    const cadenceMs = source.cadenceHours * 3_600_000;
    if (run?.last_scheduled_run_at != null && now - run.last_scheduled_run_at < cadenceMs - 300_000) {
      message.ack();
      return;
    }
  }

  try {
    const output = await source.fetcher({ source, env, now });
    if (output.failure) {
      const partial = outputStatements(env.DB, source_id, now, output);
      if (partial.length > 0) await env.DB.batch(partial);
      if (output.game_versions) await announceGameVersions(env, now);
      throw output.failure;
    }
    const activeIncident = await getActiveIncident(env.DB, source_id);
    const statements = successStatements(env.DB, source_id, now, output, !force);
    if (activeIncident) statements.push(prepareIncidentResolution(env.DB, activeIncident.id, now));
    await env.DB.batch(statements);
    log('info', 'source fetch succeeded', {
      source_id,
      metric_points: output.metric_points.length,
      events: output.events.length
    });

    if (activeIncident) {
      const resolvedIncident: CollectionIncident = {
        ...activeIncident,
        nextRetryAt: null,
        manualRetryQueuedAt: null,
        resolvedAt: now,
        recoveryNotificationState: activeIncident.failureNotificationState === 'sent' ? 'pending' : 'not_required'
      };
      try {
        await maybeSendRecoveryAlert(env, resolvedIncident, now);
      } catch (notificationError) {
        log('error', 'Discord recovery notification failed', {
          source_id,
          incident_id: activeIncident.id,
          error: notificationError instanceof Error ? notificationError.message : String(notificationError)
        });
      }
    }

    if (output.game_versions) await announceGameVersions(env, now);

    message.ack();
  } catch (err) {
    const failure = classify(err);
    const errorMessage = err instanceof Error ? err.message : String(err);
    log('warn', 'source fetch failed', {
      source_id,
      tier: failure.tier,
      status_code: failure.statusCode,
      error_class: failure.errorClass,
      attempt: message.attempts
    });
    const retryDelaySeconds = failure.tier === 'permanent' ? null : (failure.retryAfterSeconds ?? 300);
    const incident = await recordCollectionFailure(env.DB, {
      sourceId: source_id,
      ts: now,
      tier: failure.tier,
      statusCode: failure.statusCode,
      error: errorMessage,
      nextRetryAt: retryDelaySeconds === null ? null : now + retryDelaySeconds * 1_000,
      scheduled: !force,
      endsManualRetry: force && failure.tier === 'permanent'
    });

    if (failure.tier === 'permanent') {
      try {
        await maybeSendFailureAlert(env, incident, now);
      } catch (notificationError) {
        log('error', 'Discord failure notification failed', {
          source_id,
          incident_id: incident.id,
          error: notificationError instanceof Error ? notificationError.message : String(notificationError)
        });
      }
      message.ack();
      return;
    }

    message.retry({ delaySeconds: retryDelaySeconds ?? 300 });
  }
}

async function announceGameVersions(env: Env, now: number): Promise<void> {
  try {
    await sendGameVersionNotices(env, now);
  } catch (error) {
    // The versions are stored, so the hourly watchdog sends what is missing.
    log('error', 'reading unsent game versions failed', {
      error: error instanceof Error ? error.message : String(error)
    });
  }
}
