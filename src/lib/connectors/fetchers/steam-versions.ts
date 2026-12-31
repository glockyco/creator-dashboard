import { z } from 'zod';
import { InvalidResponseError } from '../http';
import { fetchProductInfo, type ProductInfo } from '../steam/product-info';
import { parseVdf } from '../steam/vdf';
import type { FetcherInput, FetcherOutput, GameVersion } from '../types';

const Game = z.object({ appid: z.string(), game: z.string() });
const Config = z.object({ games: z.array(Game).min(1) });
const Digits = z
  .string()
  .regex(/^[1-9]\d*$/)
  .transform(Number);
// An app without a public release has no public branch.
const AppInfo = z.object({
  appinfo: z.object({
    depots: z
      .object({
        branches: z.object({ public: z.object({ buildid: Digits, timeupdated: Digits }).optional() }).optional()
      })
      .optional()
  })
});

export async function fetchSteamVersions({ source }: FetcherInput): Promise<FetcherOutput> {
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

  const versions: GameVersion[] = [];
  const failures: { game: string; error: unknown }[] = [];
  for (const { game, appid } of games) {
    try {
      versions.push(readVersion(game, appid, products.get(appid)));
    } catch (error) {
      failures.push({ game, error });
    }
  }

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

function readVersion(game: string, appid: string, product: ProductInfo | undefined): GameVersion {
  if (!product) throw new InvalidResponseError(`Steam returned no information about app ${appid}`);
  const { appinfo } = AppInfo.parse(parseVdf(product.text));
  const branch = appinfo.depots?.branches?.public;
  if (!branch) throw new InvalidResponseError(`Steam lists no public version of app ${appid}`);
  return {
    app_id: appid,
    game,
    build_id: branch.buildid,
    change_number: product.changeNumber,
    published_at: branch.timeupdated * 1000
  };
}

/** Names the games first, because Discord shows only the start of a long error. */
function collectionError(games: string[], errors: unknown[], reasons: string[]): AggregateError {
  return new AggregateError(errors, [`Could not check the version of ${games.join(', ')}.`, ...reasons].join('\n'));
}

function reason(error: unknown): string {
  if (error instanceof z.ZodError) return `unexpected app info from Steam, ${z.prettifyError(error)}`;
  return error instanceof Error ? error.message : String(error);
}
