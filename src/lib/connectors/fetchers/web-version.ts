import { z } from 'zod';
import { fetchJson } from '../http';
import type { FetcherInput, FetcherOutput } from '../types';

const Config = z.object({ appid: z.string(), game: z.string(), versionUrl: z.string() });
const Version = z.object({
  version: z.string().min(1),
  displayVersion: z.string().min(1),
  builtAt: z.iso.datetime()
});

/** Reads the version file that a browser game publishes next to its files. */
export async function fetchWebVersion({ source, now }: FetcherInput): Promise<FetcherOutput> {
  const { appid, game, versionUrl } = Config.parse(source.config);
  const { version, displayVersion, builtAt } = await fetchJson(versionUrl, {
    schema: Version,
    headers: { 'User-Agent': 'creator-dashboard/1.0 (+https://dashboard.glockyco.com)' }
  });
  const builtAtMs = Date.parse(builtAt);
  return {
    metric_points: [],
    events: [],
    game_versions: [
      {
        app_id: appid,
        game,
        // The file has no numbers that rise with each build. Its build time orders builds, and the time of this
        // request orders answers, because the game's own server always returns the current file.
        build_id: builtAtMs,
        build_name: `${displayVersion} (${version})`,
        change_number: now,
        published_at: builtAtMs
      }
    ]
  };
}
