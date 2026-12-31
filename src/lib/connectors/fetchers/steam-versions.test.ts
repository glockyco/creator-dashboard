import { z } from 'zod';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { InvalidResponseError } from '../http';
import fixture from './steam-versions.fixture.json';
import { fetchSteamVersions } from './steam-versions';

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

/** Answers for Afallon with the given body and for Erenshor with the fixture. */
function collect(afallon: unknown) {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string) => new Response(JSON.stringify(url.endsWith('/2597810') ? afallon : fixture)))
  );
  return fetchSteamVersions({ source, env: {} as Env, now: 1_798_700_000_000 });
}

const erenshor = {
  app_id: '2382520',
  game: 'Erenshor',
  build_id: 27574246,
  change_number: 42515324,
  published_at: 1_797_868_525_000
};
const branch = (value: unknown) => ({ data: { '2597810': { _change_number: 1, depots: { branches: value } } } });

afterEach(() => vi.unstubAllGlobals());

describe('fetchSteamVersions', () => {
  it('reads the public version of every game and when it was published', async () => {
    const output = await collect(branch({ public: { buildid: '5', timeupdated: '7' } }));

    expect(output.game_versions).toEqual([
      { app_id: '2597810', game: 'Afallon', build_id: 5, change_number: 1, published_at: 7_000 },
      erenshor
    ]);
    expect(output.failure).toBeUndefined();
  });

  it.each([
    ['an unknown app', { data: { '2597810': {} } }, InvalidResponseError],
    ['a missing public branch', branch({ beta: { buildid: '5' } }), InvalidResponseError],
    [
      'an answer that cannot be dated',
      { data: { '2597810': { depots: { branches: { public: { buildid: '5', timeupdated: '7' } } } } } },
      InvalidResponseError
    ],
    ['no data', { status: 'success' }, z.ZodError],
    ['a build that is not a number', branch({ public: { buildid: '', timeupdated: '7' } }), z.ZodError],
    ['no publication time', branch({ public: { buildid: '5' } }), z.ZodError]
  ])('names the game that fails with %s and keeps the other', async (_case, body, errorClass) => {
    const { game_versions, failure } = await collect(body);

    expect(game_versions).toEqual([erenshor]);
    expect(failure?.message).toMatch(/^Could not check the version of Afallon\.\nAfallon: /);
    expect((failure as AggregateError).errors).toEqual([expect.any(errorClass)]);
  });
});
