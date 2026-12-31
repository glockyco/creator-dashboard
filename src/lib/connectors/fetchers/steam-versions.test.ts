import { z } from 'zod';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { InvalidResponseError } from '../http';
import { fetchSteamVersions } from './steam-versions';

const steam = vi.hoisted(() => ({ fetchProductInfo: vi.fn() }));
vi.mock('../steam/product-info', () => steam);

const source = {
  id: 'steam-versions',
  name: 'Steam Versions',
  identity: 'WoW_Much',
  category: 'event_feed',
  cadenceHours: 1,
  fetcher: fetchSteamVersions,
  config: {
    games: [
      { game: 'Afallon', appid: '2597810' },
      { game: 'Erenshor', appid: '2382520' }
    ]
  }
} as const;
const collect = () => fetchSteamVersions({ source, env: {} as Env, now: 1_798_700_000_000 });

const appInfo = (branches: string) => ({
  changeNumber: 9,
  text: `"appinfo" { "depots" { "branches" { ${branches} } } }`
});
const erenshorInfo = appInfo('"public" { "buildid" "27574246" "timeupdated" "1797868525" }');
const erenshor = {
  app_id: '2382520',
  game: 'Erenshor',
  build_id: 27574246,
  change_number: 9,
  published_at: 1_797_868_525_000
};

beforeEach(() => {
  steam.fetchProductInfo.mockReset();
});

describe('fetchSteamVersions', () => {
  it.each([
    ['no answer for the app', undefined, InvalidResponseError],
    ['no public branch', appInfo('"beta" { "buildid" "5" "timeupdated" "7" }'), InvalidResponseError],
    ['incomplete app info', { changeNumber: 9, text: '"appinfo" {' }, InvalidResponseError],
    ['a build that is not a number', appInfo('"public" { "buildid" "" "timeupdated" "7" }'), z.ZodError],
    ['no publication time', appInfo('"public" { "buildid" "5" }'), z.ZodError]
  ])('names the game that has %s and keeps the other', async (_case, afallon, errorClass) => {
    steam.fetchProductInfo.mockResolvedValue(
      new Map([['2382520', erenshorInfo], ...(afallon ? [['2597810', afallon] as const] : [])])
    );

    const { game_versions, failure } = await collect();

    expect(game_versions).toEqual([erenshor]);
    expect(failure?.message).toMatch(/^Could not check the version of Afallon\.\nAfallon: /);
    expect((failure as AggregateError).errors).toEqual([expect.any(errorClass)]);
  });

  it('names every game when Steam cannot be asked', async () => {
    steam.fetchProductInfo.mockRejectedValue(new Error('The connection to Steam failed'));

    await expect(collect()).rejects.toThrow(
      'Could not check the version of Afallon, Erenshor.\nThe connection to Steam failed'
    );
  });
});
