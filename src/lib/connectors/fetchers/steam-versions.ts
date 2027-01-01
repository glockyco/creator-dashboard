import { z } from 'zod';
import { InvalidResponseError } from '../http';
import { fetchProductInfo, type ProductInfo } from '../steam/product-info';
import { parseVdf } from '../steam/vdf';
import type { FetcherInput, FetcherOutput, GameVersion } from '../types';

const Game = z.object({
  appid: z.string(),
  game: z.string(),
  unreleased: z.boolean().default(false),
  until: z.string().optional()
});
const Config = z.object({ games: z.array(Game).min(1) });
const Digits = z
  .string()
  .regex(/^[1-9]\d*$/)
  .transform(Number);
// Before its release, Steam shows an app's name and state but no public branch. A preload can already show one.
const NOT_OUT = ['prerelease', 'preloadonly'];
const AppInfo = z.object({
  appinfo: z.object({
    common: z
      .object({ releasestate: z.string().optional(), steam_release_date: Digits.optional().catch(undefined) })
      .default({}),
    depots: z
      .object({
        branches: z.object({ public: z.object({ buildid: Digits, timeupdated: Digits }).optional() }).optional()
      })
      .optional()
  })
});

export async function fetchSteamVersions({ source, now }: FetcherInput): Promise<FetcherOutput> {
  const { games } = Config.parse(source.config);
  let products: Map<string, ProductInfo>;
  try {
    products = await fetchProductInfo(games.map(({ appid }) => appid));
  } catch (error) {
    throw collectionError(
      games.map(({ game }) => game),
      [error],
      [reason(error)]
    );
  }

  const results = games.map((game) => {
    try {
      return { game, version: readVersion(game, products.get(game.appid), now) };
    } catch (error) {
      return { game, error };
    }
  });
  const released = new Set(results.flatMap(({ version }) => (version?.build_id ? [version.app_id] : [])));
  const followed = results.filter(({ game }) => !game.until || !released.has(game.until));
  const versions = followed.flatMap(({ version }) => version ?? []);
  const failures = followed.flatMap(({ game: { game }, version, error }) => (version ? [] : [{ game, error }]));

  const output: FetcherOutput = { metric_points: [], events: [], game_versions: versions };
  if (failures.length > 0) {
    output.failure = collectionError(
      failures.map(({ game }) => game),
      failures.map(({ error }) => error),
      failures.map(({ game, error }) => `${game}: ${reason(error)}`)
    );
  }
  return output;
}

function readVersion(
  { game, appid, unreleased }: z.infer<typeof Game>,
  product: ProductInfo | undefined,
  now: number
): GameVersion {
  if (!product) throw new InvalidResponseError(`Steam returned no information about app ${appid}`);
  const { appinfo } = AppInfo.parse(parseVdf(product.text));
  const { releasestate, steam_release_date = 0 } = appinfo.common;
  const shared = { app_id: appid, game, change_number: product.changeNumber };
  if (unreleased && releasestate !== undefined && NOT_OUT.includes(releasestate))
    return { ...shared, build_id: 0, published_at: now };

  const branch = appinfo.depots?.branches?.public;
  if (!branch) throw new InvalidResponseError(`Steam lists no public version of app ${appid}`);
  // The first version is often uploaded days before the release, and nobody could play it until then.
  return { ...shared, build_id: branch.buildid, published_at: Math.max(branch.timeupdated, steam_release_date) * 1000 };
}

/** Names the games first, because Discord shows only the start of a long error. */
function collectionError(games: string[], errors: unknown[], reasons: string[]): AggregateError {
  return new AggregateError(errors, [`Could not check the version of ${games.join(', ')}.`, ...reasons].join('\n'));
}

function reason(error: unknown): string {
  if (error instanceof z.ZodError) return `unexpected app info from Steam, ${z.prettifyError(error)}`;
  return error instanceof Error ? error.message : String(error);
}
