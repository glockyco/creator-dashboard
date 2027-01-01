import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import recorded from '#lib/connectors/fetchers/steam-versions.fixture.json' with { type: 'json' };
import type { ProductInfo } from '#lib/connectors/steam/product-info.js';
import type { JobMsg } from '#lib/types/orchestration.js';
import { getActivity } from './activity';
import { d1Fixture } from './db/test-d1';
import { consumeMessage } from './orchestration/consumer';
import { consumeDlqMessage } from './orchestration/dlq';
import { runWatchdog } from './orchestration/watchdog';

const steam = vi.hoisted(() => ({ fetchProductInfo: vi.fn() }));
vi.mock('#lib/connectors/steam/product-info.js', () => steam);

const NOW = 1_800_000_000_000;
const HOUR = 3_600_000;
const WEBHOOK = 'https://discord.invalid/hook';
const SOURCE = 'steam-versions';
const ERENSHOR = '2382520';

let sqlite: ReturnType<typeof d1Fixture>['sqlite'];
let env: Env;
/** Answers by app ID. An app without one gets the unchanged default version. */
let steamAnswers: Record<string, ProductInfo>;
let steamIsDown: boolean;
let discordStatus: number;
let messages: string[];

beforeEach(() => {
  const fixture = d1Fixture();
  sqlite = fixture.sqlite;
  env = { DB: fixture.d1, DISCORD_ALERTS_WEBHOOK: WEBHOOK } as unknown as Env;
  steamAnswers = {};
  steamIsDown = false;
  discordStatus = 204;
  messages = [];
  steam.fetchProductInfo.mockImplementation(async (appIds: string[]) => {
    if (steamIsDown) throw new Error('The connection to Steam failed');
    return new Map(appIds.map((appId) => [appId, steamAnswers[appId] ?? answer(50, 1)]));
  });
  vi.stubGlobal(
    'fetch',
    vi.fn(async (_url: string, init?: RequestInit) => {
      if (discordStatus === 204) messages.push((JSON.parse(String(init?.body)) as { content: string }).content);
      return new Response(null, { status: discordStatus });
    })
  );
});

afterEach(() => vi.unstubAllGlobals());

function answer(buildId: number, changeNumber: number): ProductInfo {
  const branch = `"public" { "buildid" "${buildId}" "timeupdated" "1797868525" }`;
  return { changeNumber, text: `"appinfo" { "depots" { "branches" { ${branch} } } }` };
}

async function deliver(now: number, attempts = 1) {
  const message = {
    body: { source_id: SOURCE, dispatch_ts: now, force: false },
    attempts,
    ack: vi.fn(),
    retry: vi.fn()
  };
  await consumeMessage(message as unknown as Message<JobMsg>, env, now);
  return message;
}

async function collect(erenshor: ProductInfo, now: number, attempts = 1) {
  steamAnswers[ERENSHOR] = erenshor;
  return deliver(now, attempts);
}

const storedBuilds = (appId = ERENSHOR) =>
  sqlite
    .prepare('SELECT build_id FROM game_versions WHERE app_id = ? ORDER BY id')
    .all(appId)
    .map((row) => row.build_id);

describe('game version collection', () => {
  it('stores the first version silently', async () => {
    await collect(answer(100, 1), NOW);
    await collect(answer(100, 2), NOW + HOUR);
    await runWatchdog(env, NOW + HOUR);

    expect(
      sqlite.prepare('SELECT COUNT(DISTINCT app_id) AS games, COUNT(*) AS versions FROM game_versions').get()
    ).toEqual({ games: 8, versions: 8 });
    expect(sqlite.prepare('SELECT DISTINCT seen_at FROM game_versions').all()).toEqual([{ seen_at: NOW }]);
    expect(messages).toEqual([]);
    expect((await getActivity(env.DB)).items).toEqual([]);
  });

  it('sends one message for each change and shows it in Activity', async () => {
    await collect(answer(100, 1), NOW);
    await collect(answer(200, 2), NOW + HOUR);
    await collect(answer(200, 3), NOW + 2 * HOUR);
    await runWatchdog(env, NOW + 2 * HOUR);

    expect(messages).toEqual([
      [
        '**Erenshor has a new version**',
        'Published <t:1797868525:f> (<t:1797868525:R>)',
        'Run the skill refreshing-game-data.',
        '[Patch notes](<https://steamdb.info/app/2382520/patchnotes/>) · [Steam news](<https://store.steampowered.com/news/app/2382520>)',
        '-# Build 200'
      ].join('\n')
    ]);
    expect((await getActivity(env.DB)).items).toMatchObject([
      {
        kind: 'game_version',
        sourceName: 'Erenshor',
        title: 'Erenshor has a new version',
        ts: 1_797_868_525_000,
        href: 'https://steamdb.info/app/2382520/patchnotes/'
      }
    ]);

    expect(
      (await getActivity(env.DB, { subject: { id: 'steam-reviews-erenshor', name: 'Erenshor' } })).items
    ).toHaveLength(1);
    expect(
      (await getActivity(env.DB, { subject: { id: 'steam-reviews-ak', name: 'Ancient Kingdoms' } })).items
    ).toEqual([]);

    await collect(answer(300, 4), NOW + 3 * HOUR);
    expect(messages).toHaveLength(2);
  });

  it('sends one message when the same job is delivered twice, in turn or at once', async () => {
    await collect(answer(100, 1), NOW);
    await collect(answer(200, 2), NOW + HOUR);
    await collect(answer(200, 2), NOW + HOUR, 2);
    expect(messages).toHaveLength(1);

    steamAnswers[ERENSHOR] = answer(300, 3);
    await Promise.all([deliver(NOW + 2 * HOUR, 2), deliver(NOW + 2 * HOUR, 2)]);
    expect(messages).toHaveLength(2);
    expect(storedBuilds()).toEqual([100, 200, 300]);
  });

  it('announces a return to an older version and ignores an outdated answer', async () => {
    await collect(answer(100, 1), NOW);
    await collect(answer(200, 2), NOW + HOUR);
    await collect(answer(100, 1), NOW + 2 * HOUR);
    expect(storedBuilds()).toEqual([100, 200]);

    await collect(answer(100, 3), NOW + 3 * HOUR);
    expect(storedBuilds()).toEqual([100, 200, 100]);
    expect(messages).toHaveLength(2);
    expect(messages[1]).toContain('Erenshor went back to an older version');
  });

  it('retries a rejected or interrupted message without repeating a delivered one', async () => {
    await collect(answer(100, 1), NOW);
    discordStatus = 500;
    const message = await collect(answer(200, 2), NOW + HOUR);
    expect(message.ack).toHaveBeenCalledOnce();
    expect(sqlite.prepare('SELECT COUNT(*) AS count FROM collection_incidents').get()).toEqual({ count: 0 });

    discordStatus = 204;
    await runWatchdog(env, NOW + 2 * HOUR);
    await runWatchdog(env, NOW + 3 * HOUR);
    expect(messages.filter((content) => content.includes('Build 200'))).toHaveLength(1);

    // The worker stopped after claiming the message.
    sqlite.exec(`UPDATE game_versions SET notification_state = 'sending', notification_attempted_at = ${NOW + 3 * HOUR}
                 WHERE build_id = 200`);
    await runWatchdog(env, NOW + 4 * HOUR);
    expect(messages.filter((content) => content.includes('Build 200'))).toHaveLength(2);
  });

  it('announces the release of a game once and then stops following its demo', async () => {
    steamAnswers['1154960'] = recorded.ardenfallBeforeRelease;
    steamAnswers['1837770'] = recorded.ardenfallDemo;
    await deliver(NOW);
    await deliver(NOW + HOUR);
    expect(messages).toEqual([]);
    expect((await getActivity(env.DB)).items).toEqual([]);

    // Erenshor's real answer stands in for the one that Steam will give for the released game.
    steamAnswers['1154960'] = { ...recorded.erenshor, changeNumber: recorded.ardenfallBeforeRelease.changeNumber + 1 };
    steamAnswers['1837770'] = answer(99_999_999, 99_999_999);
    await deliver(NOW + 2 * HOUR);
    await deliver(NOW + 3 * HOUR);
    await runWatchdog(env, NOW + 3 * HOUR);

    expect(messages).toEqual([
      [
        '**Ardenfall is out**',
        'Published <t:1797868525:f> (<t:1797868525:R>)',
        'Run game:keep, then the skill snapshot-update.',
        '[Patch notes](<https://steamdb.info/app/1154960/patchnotes/>) · [Steam news](<https://store.steampowered.com/news/app/1154960>)',
        '-# Build 27574246'
      ].join('\n')
    ]);
    expect(storedBuilds('1154960')).toEqual([0, 27574246]);
    expect(storedBuilds('1837770')).toEqual([22145060]);

    steamAnswers['1154960'] = { ...recorded.ardenfallBeforeRelease, changeNumber: 99_999_999 };
    await deliver(NOW + 4 * HOUR);
    expect(storedBuilds('1154960')).toEqual([0, 27574246]);

    steamAnswers['1154960'] = answer(30_000_000, 100_000_000);
    await deliver(NOW + 5 * HOUR);
    expect(messages.at(-1)).toContain('Ardenfall has a new version');
  });

  it('starts silently when the collector follows another app', async () => {
    await collect(answer(100, 1), NOW);
    sqlite.exec("UPDATE game_versions SET app_id = '1', game = 'Erenshor Demo' WHERE app_id = '2382520'");

    await collect(answer(200, 2), NOW + HOUR);

    expect(storedBuilds()).toEqual([200]);
    expect(messages).toEqual([]);
  });

  it.each([
    ['a missing public branch', { changeNumber: 2, text: '"appinfo" { "depots" { "branches" { } } }' }],
    ['a malformed answer', { changeNumber: 2, text: '"appinfo" {' }]
  ])('stores and announces the other games when one has %s', async (_case, broken) => {
    await collect(answer(100, 1), NOW);
    steamAnswers['2597810'] = answer(60, 2);
    await collect(broken, NOW + HOUR);
    await collect(broken, NOW + 2 * HOUR);

    expect(storedBuilds()).toEqual([100]);
    expect(storedBuilds('2597810')).toEqual([50, 60]);
    expect(messages).toHaveLength(2);
    expect(messages[0]).toContain('Afallon has a new version');
    expect(messages[1]).toContain(`permanent failure: ${SOURCE}`);
    expect(messages[1]).toContain('Could not check the version of Erenshor.');

    await collect(answer(200, 3), NOW + 3 * HOUR);
    expect(messages).toHaveLength(4);
    expect(messages[2]).toContain(`recovery: ${SOURCE}`);
    expect(messages[3]).toContain('Erenshor has a new version');
  });

  it('sends one failure and one recovery message when the whole source is down', async () => {
    await collect(answer(100, 1), NOW);
    steamIsDown = true;
    for (let attempt = 1; attempt <= 6; attempt += 1) {
      const message = await deliver(NOW + HOUR + attempt * 300_000, attempt);
      expect(message.retry).toHaveBeenCalledOnce();
    }
    expect(messages).toEqual([]);
    const deadLetter = { body: { source_id: SOURCE, dispatch_ts: NOW, force: false }, ack: vi.fn() };
    await consumeDlqMessage(deadLetter as unknown as Message<JobMsg>, env, NOW + 2 * HOUR);
    await deliver(NOW + 3 * HOUR);
    await runWatchdog(env, NOW + 6 * HOUR);

    expect(messages).toHaveLength(1);
    expect(messages[0]).toMatch(/Erenshor, Ancient Kingdoms, Afallon, .*Ardenfall Demo\./);

    steamIsDown = false;
    await deliver(NOW + 7 * HOUR);
    await runWatchdog(env, NOW + 7 * HOUR);
    expect(messages).toHaveLength(2);
    expect(messages[1]).toContain(`recovery: ${SOURCE}`);
  });

  it('announces a new web version once, after storing the first silently', async () => {
    const collectWeb = async (displayVersion: string, builtAt: string, now: number) => {
      const discord = globalThis.fetch;
      vi.stubGlobal('fetch', (url: string | URL, init?: RequestInit) =>
        String(url) === WEBHOOK
          ? discord(url, init)
          : Promise.resolve(new Response(JSON.stringify({ version: 'abc', displayVersion, builtAt })))
      );
      const message = {
        body: { source_id: 'web-version-idle-raiders', dispatch_ts: now, force: false },
        attempts: 1,
        ack: vi.fn()
      };
      await consumeMessage(message as unknown as Message<JobMsg>, env, now);
    };

    await collectWeb('2.1.2-web', '2026-12-18T07:56:31.573Z', NOW);
    await collectWeb('2.1.2-web', '2026-12-18T07:56:31.573Z', NOW + HOUR);
    expect(messages).toEqual([]);

    await collectWeb('2.2.0-web', '2027-01-05T10:00:00.000Z', NOW + 2 * HOUR);
    await collectWeb('2.2.0-web', '2027-01-05T10:00:00.000Z', NOW + 3 * HOUR);
    const published = Date.UTC(2027, 0, 5, 10) / 1000;
    expect(messages).toEqual([
      [
        '**Idle Raiders (web) has a new version**',
        `Published <t:${published}:f> (<t:${published}:R>)`,
        'Follow "Reviewing a Steam patch" in docs/maintenance.md.',
        '[Patch notes](<https://snobentertainment.com/idle-raiders-second-run#changelog>) · [Steam news](<https://store.steampowered.com/news/app/5267090>)',
        '-# Build 2.2.0-web (abc)'
      ].join('\n')
    ]);

    await collectWeb('2.1.2-web', '2026-12-18T07:56:31.573Z', NOW + 4 * HOUR);
    expect(messages[1]).toContain('Idle Raiders (web) went back to an older version');
  });
});
