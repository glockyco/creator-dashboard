import { z } from 'zod';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { InvalidResponseError } from '../http';
import recorded from './steam-versions.fixture.json';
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

  describe('with a game that is not out yet', () => {
    const game = { game: 'Ardenfall', appid: '1154960', unreleased: true };
    const demo = { game: 'Ardenfall Demo', appid: '1837770', until: '1154960' };
    const follow = (
      ardenfall: unknown,
      games: unknown[] = [game, demo],
      demoInfo: unknown = recorded.ardenfallDemo
    ) => {
      steam.fetchProductInfo.mockResolvedValue(
        new Map([
          ['1154960', ardenfall],
          ['1837770', demoInfo]
        ])
      );
      return fetchSteamVersions({ source: { ...source, config: { games } }, env: {} as Env, now: 7 });
    };
    const builds = async (output: ReturnType<typeof follow>) =>
      (await output).game_versions?.map(({ game, build_id }) => [game, build_id]);

    it('accepts the missing version and keeps following the demo', async () => {
      const output = follow(recorded.ardenfallBeforeRelease);

      expect(await builds(output)).toEqual([
        ['Ardenfall', 0],
        ['Ardenfall Demo', 22145060]
      ]);
      expect((await output).failure).toBeUndefined();
    });

    it('does not take a preloaded version for the release', async () => {
      const preload = recorded.erenshor.text.replace('"released"', '"preloadonly"');
      expect(await builds(follow({ changeNumber: 9, text: preload }))).toContainEqual(['Ardenfall', 0]);
    });

    it('drops the demo once the game is out, even if the demo is gone', async () => {
      const output = follow(recorded.erenshor, [demo, game], undefined);

      expect(await builds(output)).toEqual([['Ardenfall', 27574246]]);
      expect((await output).failure).toBeUndefined();
    });

    it('fails when a released game has no version', async () => {
      const text = recorded.ardenfallBeforeRelease.text.replace('"prerelease"', '"released"');
      expect((await follow({ changeNumber: 9, text })).failure?.message).toContain('Ardenfall');
      expect(
        (await follow(recorded.ardenfallBeforeRelease, [{ ...game, unreleased: undefined }])).failure?.message
      ).toContain('Steam lists no public version of app 1154960');
    });

    it('dates a version that was uploaded before the release to the release', async () => {
      const text = recorded.erenshor.text.replace(/("steam_release_date"\s+)"\d+"/, '$1"1800000000"');
      expect((await follow({ changeNumber: 9, text })).game_versions?.[0].published_at).toBe(1_800_000_000_000);
    });
  });

  it('names every game when Steam cannot be asked', async () => {
    steam.fetchProductInfo.mockRejectedValue(new Error('The connection to Steam failed'));

    await expect(collect()).rejects.toThrow(
      'Could not check the version of Afallon, Erenshor.\nThe connection to Steam failed'
    );
  });
});
