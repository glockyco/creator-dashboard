import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { followedGames } from '#lib/sources/registry-data.js';
import { fetchSteamVersions } from '../fetchers/steam-versions';
import fixture from './product-info.fixture.json';
import { fetchProductInfo } from './product-info';
import { concat, fixed64Field, numberField, readFields } from './protobuf';
import { parseVdf } from './vdf';

const HELLO = 9805;
const LOGON = 5514;
const LOGON_ANSWER = 751;
const PRODUCT_REQUEST = 8903;
const LOGOFF = 706;
const STEAM_ID = 0x01a0000012345678n;

type Handler = (this: FakeSocket, type: number, message: Uint8Array) => void;

/** Stands in for a Steam connection server that answers with recorded frames. */
class FakeSocket extends EventTarget {
  static opened: FakeSocket[] = [];
  static handlers: Handler[] = [];
  binaryType = 'blob';
  sent: number[] = [];
  closed = false;
  readonly handler: Handler;

  constructor(readonly url: string) {
    super();
    this.handler = FakeSocket.handlers[FakeSocket.opened.length]!;
    FakeSocket.opened.push(this);
    queueMicrotask(() => this.dispatchEvent(new Event('open')));
  }
  send(message: Uint8Array) {
    const type = new DataView(message.buffer).getUint32(0, true) - 0x80000000;
    this.sent.push(type);
    this.handler(type, message);
  }
  answer(frame: Uint8Array) {
    this.dispatchEvent(new MessageEvent('message', { data: new Uint8Array(frame).buffer }));
  }
  drop() {
    this.dispatchEvent(new Event('close'));
  }
  close() {
    this.closed = true;
  }
}

const recorded = (frame: string) => Uint8Array.from(Buffer.from(frame, 'base64'));

function acceptedLogon(): Uint8Array {
  const header = concat(fixed64Field(1, STEAM_ID), numberField(2, 4242));
  const prefix = new Uint8Array(8);
  new DataView(prefix.buffer).setUint32(0, LOGON_ANSWER + 0x80000000, true);
  new DataView(prefix.buffer).setUint32(4, header.length, true);
  return concat(prefix, header, numberField(1, 1));
}

const answering = (frame: string): Handler =>
  function (type) {
    if (type === LOGON) this.answer(acceptedLogon());
    if (type === PRODUCT_REQUEST) this.answer(recorded(frame));
  };
const refusing: Handler = function (type) {
  if (type === LOGON) this.answer(recorded(fixture.refusedLogon));
};
const dropping: Handler = function (type) {
  if (type === PRODUCT_REQUEST) this.drop();
  if (type === LOGON) this.answer(acceptedLogon());
};
const silent: Handler = () => {};

beforeEach(() => {
  FakeSocket.opened = [];
  vi.stubGlobal('WebSocket', FakeSocket);
  const serverlist = ['a.example:27018', 'b.example:443', 'c.example:443', 'd.example:27018'].map((endpoint) => ({
    endpoint,
    realm: 'steamglobal'
  }));
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => new Response(JSON.stringify({ response: { serverlist } })))
  );
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('fetchProductInfo', () => {
  it('reads the versions of all followed games from one recorded answer', async () => {
    FakeSocket.handlers = [answering(fixture.followedGames)];

    const { game_versions, failure } = await fetchSteamVersions({
      source: { config: { games: followedGames } } as never,
      env: {} as Env,
      now: 0
    });

    expect(failure).toBeUndefined();
    expect(game_versions?.map((version) => [version.game, version.build_id])).toEqual([
      ['Erenshor', 27574246],
      ['Ancient Kingdoms', 27811449],
      ['Afallon', 27015156],
      ['The Bloodline', 27245304],
      ['Idle Raiders', 27427371],
      ['Horses of Hoofprint Bay', 26649191],
      ['Fractured Realms', 25938704],
      ['Ardenfall', 0],
      ['Ardenfall Demo', 22145060],
      ['Sword Hero', 0],
      ['Sword Hero Demo', 27552943]
    ]);
    expect(game_versions?.[0]).toMatchObject({ change_number: 42515324, published_at: 1_797_868_525_000 });
    expect(FakeSocket.opened.map((socket) => socket.url)).toEqual(['wss://b.example:443/cmsocket/']);
    expect(FakeSocket.opened[0].sent).toEqual([HELLO, LOGON, PRODUCT_REQUEST, LOGOFF]);
    expect(FakeSocket.opened[0].closed).toBe(true);
  });

  it('asks with the identity that Steam assigned at logon', async () => {
    let request: Uint8Array | undefined;
    const answer = answering(fixture.followedGames);
    FakeSocket.handlers = [
      function (type, message) {
        if (type === PRODUCT_REQUEST) request = message;
        answer.call(this, type, message);
      }
    ];

    await fetchProductInfo(['2382520']);

    const headerLength = new DataView(request!.buffer).getUint32(4, true);
    const header = readFields(request!.slice(8, 8 + headerLength));
    expect(new DataView(header.bytes.get(1)![0].slice().buffer).getBigUint64(0, true)).toBe(STEAM_ID);
    expect(header.numbers.get(2)).toBe(4242);
  });

  it('returns an unreleased app without a public branch and leaves out an unknown app', async () => {
    FakeSocket.handlers = [answering(fixture.withoutPublicBranchAndUnknownApp)];

    const products = await fetchProductInfo(['1154960', '999999999', '2382520']);

    expect([...products.keys()].sort()).toEqual(['1154960', '2382520']);
    expect(parseVdf(products.get('1154960')!.text)).not.toHaveProperty('appinfo.depots.branches');
  });

  it('asks another server after a refused logon and a closed connection', async () => {
    FakeSocket.handlers = [refusing, dropping, answering(fixture.followedGames)];

    expect((await fetchProductInfo(['2382520'])).size).toBe(11);

    expect(FakeSocket.opened).toHaveLength(3);
    expect(FakeSocket.opened.every((socket) => socket.closed)).toBe(true);
  });

  it.each([
    ['refuse the logon', refusing, 'Steam refused the anonymous logon with result 7'],
    ['close the connection', dropping, 'Steam closed the connection before it answered']
  ])('fails when three servers %s', async (_case, handler, message) => {
    FakeSocket.handlers = [handler, handler, handler];

    await expect(fetchProductInfo(['2382520'])).rejects.toThrow(message);
    expect(FakeSocket.opened).toHaveLength(3);
  });

  it('gives up on a server that stays silent', async () => {
    vi.useFakeTimers();
    FakeSocket.handlers = [silent, silent, silent];

    const result = expect(fetchProductInfo(['2382520'])).rejects.toThrow('Steam did not answer within 15 seconds');
    await vi.advanceTimersByTimeAsync(45_000);
    await result;
  });
});
