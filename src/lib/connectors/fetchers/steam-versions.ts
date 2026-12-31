import { z } from 'zod';
import { fetchJson, InvalidResponseError } from '../http';
import type { FetcherInput, FetcherOutput, GameVersion } from '../types';

const Game = z.object({ appid: z.string(), game: z.string() });
const Config = z.object({ games: z.array(Game).min(1) });
const Digits = z
  .string()
  .regex(/^[1-9]\d*$/)
  .transform(Number);
// An unknown app is an empty object, and an app without a public release has no public branch.
const App = z.object({
  _change_number: z.number().int().positive().optional(),
  depots: z
    .object({
      branches: z.object({ public: z.object({ buildid: Digits, timeupdated: Digits }).optional() }).optional()
    })
    .optional()
});
const Response = z.object({ data: z.record(z.string(), App) });

// Keeps every failed game readable when the source answers with whole error pages.
const MAX_REASON = 200;

export async function fetchSteamVersions({ source }: FetcherInput): Promise<FetcherOutput> {
  const { games } = Config.parse(source.config);
  const versions: GameVersion[] = [];
  const failures: { game: string; error: unknown }[] = [];
  for (const { game, appid } of games) {
    try {
      versions.push(await fetchVersion(game, appid));
    } catch (error) {
      failures.push({ game, error });
    }
  }

  const output: FetcherOutput = { metric_points: [], events: [], game_versions: versions };
  if (failures.length > 0) {
    // The names come first, because Discord shows only the start of a long error.
    const names = failures.map(({ game }) => game).join(', ');
    const reasons = failures.map(({ game, error }) => `${game}: ${reason(error).slice(0, MAX_REASON)}`);
    output.failure = new AggregateError(
      failures.map(({ error }) => error),
      [`Could not check the version of ${names}.`, ...reasons].join('\n')
    );
  }
  return output;
}

async function fetchVersion(game: string, appid: string): Promise<GameVersion> {
  const { data } = await fetchJson(`https://api.steamcmd.net/v1/info/${appid}`, {
    schema: Response,
    headers: { 'User-Agent': 'creator-dashboard/1.0 (+https://dashboard.glockyco.com)' }
  });
  const app = data[appid];
  const branch = app?.depots?.branches?.public;
  if (!branch || app._change_number === undefined)
    throw new InvalidResponseError(`api.steamcmd.net returned no public version of app ${appid}`);
  return {
    app_id: appid,
    game,
    build_id: branch.buildid,
    change_number: app._change_number,
    published_at: branch.timeupdated * 1000
  };
}

function reason(error: unknown): string {
  if (error instanceof z.ZodError) return `unexpected answer from api.steamcmd.net, ${z.prettifyError(error)}`;
  return error instanceof Error ? error.message : String(error);
}
