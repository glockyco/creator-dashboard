import { followedGames, idleRaidersWeb } from '#lib/sources/registry-data.js';
import type { GameVersion } from '#lib/types/domain.js';
import { postDiscord } from './alerts/discord';
import { log } from './log';

// Shared by the Discord message and the Activity event. Steam gives newer builds higher IDs.
// Build 0 is stored while a game is not out, so the version after it is the release.
const titleSql = `game || CASE
  WHEN previous_build_id = 0 THEN ' is out'
  WHEN build_id < previous_build_id THEN ' went back to an older version'
  ELSE ' has a new version' END`;

const buildSql = "'Build ' || COALESCE(build_name, build_id)";

function links(appId: string): { patchNotes: string; news: string } {
  if (appId === idleRaidersWeb.appid) return { patchNotes: idleRaidersWeb.patchNotesUrl, news: idleRaidersWeb.newsUrl };
  return {
    patchNotes: `https://steamdb.info/app/${appId}/patchnotes/`,
    news: `https://store.steampowered.com/news/app/${appId}`
  };
}

const nextStep = (appId: string) => [...followedGames, idleRaidersWeb].find(({ appid }) => appid === appId)?.nextStep;

/**
 * Stores a version only if it differs from the app's latest one and comes from a later answer. The comparison
 * happens inside the insert, so two deliveries of the same job cannot both record a change. A released game
 * cannot become unreleased again.
 */
export function gameVersionStatements(
  db: D1Database,
  sourceId: string,
  now: number,
  version: GameVersion
): D1PreparedStatement[] {
  return [
    db
      .prepare(
        `INSERT INTO game_versions (
           app_id, game, build_id, build_name, change_number, published_at, seen_at, previous_build_id, notification_state
         )
         SELECT ?, ?, ?, ?, ?, ?, ?, latest.build_id,
           CASE WHEN latest.build_id IS NULL THEN 'not_required' ELSE 'pending' END
         FROM (SELECT 1)
         LEFT JOIN (
           SELECT build_id, change_number FROM game_versions WHERE app_id = ? ORDER BY id DESC LIMIT 1
         ) AS latest ON TRUE
         WHERE latest.build_id IS NULL OR (? NOT IN (0, latest.build_id) AND latest.change_number < ?)`
      )
      .bind(
        version.app_id,
        version.game,
        version.build_id,
        version.build_name ?? null,
        version.change_number,
        version.published_at,
        now,
        version.app_id,
        version.build_id,
        version.change_number
      ),
    db
      .prepare(
        `INSERT INTO events (source_id, external_id, ts, kind, author, title, body, url, metadata)
         SELECT ?, CAST(id AS TEXT), published_at, 'game_version', NULL, ${titleSql}, ${buildSql}, ?,
           json_object('game', game)
         FROM game_versions
         WHERE id = (SELECT MAX(id) FROM game_versions WHERE app_id = ?) AND previous_build_id IS NOT NULL
         ON CONFLICT(source_id, external_id) DO NOTHING`
      )
      .bind(sourceId, links(version.app_id).patchNotes, version.app_id)
  ];
}

type NoticeRow = { id: number; app_id: string; build: string; published_at: number; title: string };

/** Sends one Discord message for each change that has none yet. */
export async function sendGameVersionNotices(env: Env, now: number): Promise<void> {
  const unsent = await env.DB.prepare(
    `SELECT id, app_id, ${buildSql} AS build, published_at, ${titleSql} AS title FROM game_versions
     WHERE notification_state IN ('pending', 'failed')
     ORDER BY id`
  ).all<NoticeRow>();
  for (const notice of unsent.results) {
    try {
      await sendNotice(env, notice, now);
    } catch (error) {
      log('error', 'Discord game version notification failed', {
        game_version_id: notice.id,
        error: error instanceof Error ? error.message : String(error)
      });
    }
  }
}

async function sendNotice(env: Env, notice: NoticeRow, now: number): Promise<void> {
  const claim = await env.DB.prepare(
    `UPDATE game_versions SET notification_state = 'sending', notification_attempted_at = ?
     WHERE id = ? AND notification_state IN ('pending', 'failed')`
  )
    .bind(now, notice.id)
    .run();
  if (claim.meta.changes !== 1) return;

  try {
    await postDiscord(env.DISCORD_ALERTS_WEBHOOK, noticeContent(notice));
  } catch (error) {
    await env.DB.prepare(
      "UPDATE game_versions SET notification_state = 'failed' WHERE id = ? AND notification_state = 'sending'"
    )
      .bind(notice.id)
      .run();
    throw error;
  }

  await env.DB.prepare("UPDATE game_versions SET notification_state = 'sent', notified_at = ? WHERE id = ?")
    .bind(now, notice.id)
    .run();
}

function noticeContent(notice: NoticeRow): string {
  const published = Math.floor(notice.published_at / 1000);
  const { patchNotes, news } = links(notice.app_id);
  const step = nextStep(notice.app_id);
  // Angle brackets around a link stop Discord from adding a preview card.
  return [
    `**${notice.title}**`,
    `Published <t:${published}:f> (<t:${published}:R>)`,
    ...(step ? [step] : []),
    `[Patch notes](<${patchNotes}>) · [Steam news](<${news}>)`,
    `-# ${notice.build}`
  ].join('\n');
}
