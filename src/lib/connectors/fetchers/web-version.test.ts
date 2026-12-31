import { z } from 'zod';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { InvalidResponseError } from '../http';
import fixture from './web-version.fixture.json';
import { fetchWebVersion } from './web-version';

const source = {
  id: 'web-version-idle-raiders',
  name: 'Web Version: Idle Raiders',
  identity: 'WoW_Much',
  category: 'event_feed',
  cadenceHours: 1,
  fetcher: fetchWebVersion,
  config: { appid: 'idle-raiders-web', game: 'Idle Raiders (web)', versionUrl: 'https://game.example/version.json' }
} as const;

function collect(body: string) {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(body)));
  return fetchWebVersion({ source, env: {} as Env, now: 1_798_700_000_000 });
}

afterEach(() => vi.unstubAllGlobals());

describe('fetchWebVersion', () => {
  it('reads the published version and its build time', async () => {
    expect((await collect(JSON.stringify(fixture))).game_versions).toEqual([
      {
        app_id: 'idle-raiders-web',
        game: 'Idle Raiders (web)',
        build_id: Date.UTC(2026, 11, 18, 7, 56, 31, 573),
        build_name: '2.1.2-web (2efa22f09-2026-12-18)',
        change_number: 1_798_700_000_000,
        published_at: Date.UTC(2026, 11, 18, 7, 56, 31, 573)
      }
    ]);
  });

  it('rejects an answer without a build time', async () => {
    await expect(collect(JSON.stringify({ ...fixture, builtAt: undefined }))).rejects.toBeInstanceOf(z.ZodError);
  });

  it('rejects the web page that the site returns for a missing file', async () => {
    await expect(collect('<!doctype html>')).rejects.toBeInstanceOf(InvalidResponseError);
  });
});
