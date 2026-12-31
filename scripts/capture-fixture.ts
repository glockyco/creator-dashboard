import { writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { followedGames } from '../src/lib/sources/registry-data.ts';

export const connectorKinds = [
  'steam-guide',
  'steam-reviews',
  'steam-versions',
  'thunderstore-team',
  'erenshor-vault-mods',
  'mediawiki-recent-changes'
] as const;

export type ConnectorKind = (typeof connectorKinds)[number];

export type CaptureArgs = {
  connector: ConnectorKind;
  sourceId?: string;
};

type Writer = (path: string, content: string) => Promise<void>;

type CaptureSource = {
  id: string;
  connector?: ConnectorKind;
  fixturePath?: string;
  config?: Record<string, unknown>;
  fetcher?: (input: { source: CaptureSource; env: Env; now: number }) => Promise<unknown>;
  capture?: (input: { source: CaptureSource; env: Env; now: number }) => Promise<void>;
};

type CaptureFixtureOptions = {
  args: string[];
  sources?: CaptureSource[];
  env?: Env;
  now?: number;
  fetchImpl?: typeof fetch;
  writer?: Writer;
};

const connectorSet = new Set<string>(connectorKinds);

export const redactionPatterns = [
  /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi,
  /\b7656119\d{10}\b/g,
  /Bearer\s+[A-Za-z0-9._-]+/g
];

export function parseCaptureArgs(args: string[]): CaptureArgs {
  const [connector, ...rest] = args;
  if (!connector || !connectorSet.has(connector)) throw new Error(`unsupported connector: ${connector ?? '<missing>'}`);

  let sourceId: string | undefined;
  for (let index = 0; index < rest.length; index += 1) {
    const arg = rest[index];
    if (arg !== '--source-id') throw new Error(`unsupported option: ${arg}`);
    const value = rest[index + 1];
    if (!value) throw new Error('--source-id requires a value');
    sourceId = value;
    index += 1;
  }

  return { connector: connector as ConnectorKind, sourceId };
}

export function redactFixtureText(input: string): string {
  return redactionPatterns.reduce((text, pattern) => text.replace(pattern, '[redacted]'), input);
}

export async function captureFixture(options: CaptureFixtureOptions): Promise<{ path: string; sourceId: string }> {
  const parsed = parseCaptureArgs(options.args);
  const sources = options.sources ?? defaultSources;
  const source = selectSource(sources, parsed);
  const fetchImpl = options.fetchImpl ?? globalThis.fetch.bind(globalThis);
  const writer = options.writer ?? ((path, content) => writeFile(path, content));
  const originalFetch = globalThis.fetch;
  let capturedText: string | undefined;

  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const response = await fetchImpl(input, init);
    capturedText = await response.clone().text();
    return response;
  }) as typeof fetch;

  try {
    if (source.capture)
      await source.capture({ source, env: options.env ?? (process.env as Env), now: options.now ?? Date.now() });
    else if (source.fetcher)
      await source.fetcher({ source, env: options.env ?? (process.env as Env), now: options.now ?? Date.now() });
    else throw new Error(`source has no capture function: ${source.id}`);
  } finally {
    globalThis.fetch = originalFetch;
  }

  if (capturedText === undefined) throw new Error(`no upstream response captured for ${source.id}`);
  const path = source.fixturePath ?? `src/lib/connectors/fetchers/${parsed.connector}.fixture.json`;
  await writer(path, formatFixture(redactFixtureText(capturedText)));
  return { path, sourceId: source.id };
}

function selectSource(sources: CaptureSource[], parsed: CaptureArgs): CaptureSource {
  const matches = sources.filter((source) => sourceConnector(source) === parsed.connector);
  if (parsed.sourceId) {
    const source = matches.find((candidate) => candidate.id === parsed.sourceId);
    if (!source) throw new Error(`source ${parsed.sourceId} is not registered for ${parsed.connector}`);
    return source;
  }
  if (matches.length === 0) throw new Error(`no source registered for ${parsed.connector}`);
  if (matches.length > 1) throw new Error(`${parsed.connector} has multiple sources; pass --source-id`);
  return matches[0];
}

function sourceConnector(source: CaptureSource): ConnectorKind | undefined {
  if (source.connector) return source.connector;
  if (source.id.startsWith('steam-guide-')) return 'steam-guide';
  if (source.id.startsWith('steam-reviews-')) return 'steam-reviews';
  if (source.id === 'steam-versions') return 'steam-versions';
  if (source.id.startsWith('thunderstore-')) return 'thunderstore-team';
  if (source.id.startsWith('erenshor-vault-')) return 'erenshor-vault-mods';
  if (source.id.includes('wiki-recent')) return 'mediawiki-recent-changes';
}

function formatFixture(text: string): string {
  try {
    return `${JSON.stringify(JSON.parse(text), null, 2)}\n`;
  } catch {
    return text.endsWith('\n') ? text : `${text}\n`;
  }
}

function required(env: Env, key: keyof Env): string {
  const value = env[key];
  if (typeof value !== 'string' || value.length === 0) throw new Error(`missing required env var ${String(key)}`);
  return value;
}

function source(
  id: string,
  connector: ConnectorKind,
  config: Record<string, unknown>,
  capture: CaptureSource['capture']
): CaptureSource {
  return { id, connector, config, capture };
}

const defaultSources: CaptureSource[] = [
  source('steam-guide-erenshor', 'steam-guide', { publishedfileid: '3500398991' }, captureSteamGuide),
  source('steam-guide-ak', 'steam-guide', { publishedfileid: '3616580411' }, captureSteamGuide),
  source('steam-guide-fractured-realms', 'steam-guide', { publishedfileid: '3770721423' }, captureSteamGuide),
  source('steam-guide-afallon', 'steam-guide', { publishedfileid: '3800843227' }, captureSteamGuide),
  source('steam-guide-idle-raiders', 'steam-guide', { publishedfileid: '3861174128' }, captureSteamGuide),
  source('steam-guide-ardenfall', 'steam-guide', { publishedfileid: '3865831848' }, captureSteamGuide),
  source('steam-reviews-erenshor', 'steam-reviews', { appid: '2382520' }, captureSteamReviews),
  source('steam-reviews-ak', 'steam-reviews', { appid: '2241380' }, captureSteamReviews),
  source('steam-reviews-afallon', 'steam-reviews', { appid: '2597810' }, captureSteamReviews),
  source('steam-reviews-ardenfall', 'steam-reviews', { appid: '1154960' }, captureSteamReviews),
  source('steam-versions', 'steam-versions', { games: followedGames }, async () => {
    await fetch(`https://api.steamcmd.net/v1/info/${followedGames[0].appid}`);
  }),
  source('thunderstore-wowmuch', 'thunderstore-team', { namespace: 'WoW_Much', community: 'erenshor' }, async () => {
    await fetch('https://thunderstore.io/c/erenshor/api/v1/package/');
  }),
  source(
    'erenshor-vault-wowmuch',
    'erenshor-vault-mods',
    { mods: ['adventure-guide', 'sprint', 'justice-for-f7', 'interactive-map-companion'] },
    async () => {
      await fetch('https://erenshorvault.app/api/mods');
    }
  ),
  source('erenshor-wiki-recent', 'mediawiki-recent-changes', { wiki: 'erenshor.wiki.gg' }, async ({ source }) => {
    await fetch(
      `https://${String(source.config?.wiki)}/api.php?action=query&list=recentchanges&rcprop=ids|title|timestamp|user|comment|sizes|flags&format=json`
    );
  })
];

async function captureSteamGuide({ source, env }: { source: CaptureSource; env: Env }): Promise<void> {
  const url = new URL('https://api.steampowered.com/IPublishedFileService/GetDetails/v1/');
  url.searchParams.set('key', required(env, 'STEAM_WEB_API_KEY'));
  url.searchParams.set('publishedfileids[0]', String(source.config?.publishedfileid));
  url.searchParams.set('includevotes', 'true');
  await fetch(url);
}

async function captureSteamReviews({ source }: { source: CaptureSource }): Promise<void> {
  const url = new URL('https://api.steampowered.com/IUserReviewsService/GetAppReviews/v1/');
  url.searchParams.set(
    'input_json',
    JSON.stringify({ appid: Number(source.config?.appid), filter: 1, languages: ['all'], purchase_type: 1 })
  );
  await fetch(url);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  captureFixture({ args: process.argv.slice(2) })
    .then(({ path, sourceId }) => console.log(`captured ${sourceId} fixture to ${path}`))
    .catch((error: unknown) => {
      console.error(error instanceof Error ? error.message : String(error));
      process.exitCode = 1;
    });
}
