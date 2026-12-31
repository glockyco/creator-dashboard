import { z } from 'zod';
import { fetchJson } from '../http';
import { bytesField, concat, fixed64Field, numberField, readFields, type Fields } from './protobuf';

// Asks Steam itself for app info, as the Steam client does: an anonymous logon to a connection server over
// WebSocket, then one product info request. Message and field numbers come from
// https://github.com/SteamDatabase/Protobufs (enums_clientserver, steammessages_base, *_login and *_appinfo).

const EMsg = {
  Multi: 1,
  ClientLogOff: 706,
  ClientLogOnResponse: 751,
  ClientLoggedOff: 757,
  ClientServerUnavailable: 5500,
  ClientLogon: 5514,
  ClientPICSProductInfoRequest: 8903,
  ClientPICSProductInfoResponse: 8904,
  ClientHello: 9805
} as const;
const PROTOBUF_FLAG = 0x80000000;
const PROTOCOL_VERSION = 65580;
/** Public universe and the anonymous user account type. Steam assigns the rest at logon. */
const ANONYMOUS_STEAM_ID = 0x01a0000000000000n;
const RESULT_OK = 1;

const SERVER_LIST = 'https://api.steampowered.com/ISteamDirectory/GetCMListForConnect/v1/?cellid=0&cmtype=websockets';
const ServerList = z.object({
  response: z.object({ serverlist: z.array(z.object({ endpoint: z.string(), realm: z.string() })) })
});
// A single connection server is often busy or restarting, and Steam expects clients to try another one.
const MAX_SERVERS = 3;
const SESSION_TIMEOUT_MS = 15_000;

export type ProductInfo = {
  /** Steam raises this with every change to an app. */
  changeNumber: number;
  /** The app's settings in Steam's VDF text format. */
  text: string;
};

/** Returns the app info of every requested app that Steam knows, by app ID. */
export async function fetchProductInfo(appIds: readonly string[]): Promise<Map<string, ProductInfo>> {
  const { response } = await fetchJson(SERVER_LIST, { schema: ServerList });
  const endpoints = response.serverlist
    .filter((server) => server.realm === 'steamglobal')
    .map((server) => server.endpoint);
  // Steam sorts by load. Sorting is stable, so this only moves the servers on the standard port forward.
  endpoints.sort((a, b) => Number(b.endsWith(':443')) - Number(a.endsWith(':443')));

  let failure = new Error('Steam listed no connection server');
  for (const endpoint of endpoints.slice(0, MAX_SERVERS)) {
    try {
      return await requestProductInfo(endpoint, appIds);
    } catch (error) {
      failure = error instanceof Error ? error : new Error(String(error));
    }
  }
  throw failure;
}

async function requestProductInfo(endpoint: string, appIds: readonly string[]): Promise<Map<string, ProductInfo>> {
  const connection = connect(`wss://${endpoint}/cmsocket/`);
  const products = new Map<string, ProductInfo>();
  try {
    await connection.opened;
    connection.send(packMessage(EMsg.ClientHello, [], [numberField(1, PROTOCOL_VERSION)]));
    connection.send(
      packMessage(
        EMsg.ClientLogon,
        [fixed64Field(1, ANONYMOUS_STEAM_ID), numberField(2, 0)],
        [numberField(1, PROTOCOL_VERSION)]
      )
    );

    for (;;) {
      for (const message of await unpackFrame(await connection.next())) {
        const body = readFields(message.body);
        if (message.type === EMsg.ClientLogOnResponse) {
          const result = body.numbers.get(1);
          if (result !== RESULT_OK) throw new Error(`Steam refused the anonymous logon with result ${result}`);
          // Steam accepts requests only with the identity it assigned in this answer.
          const identity = [bytesToFixed64Field(1, message.header), numberField(2, message.header.numbers.get(2) ?? 0)];
          const apps = appIds.map((appId) => bytesField(2, numberField(1, Number(appId))));
          connection.send(packMessage(EMsg.ClientPICSProductInfoRequest, identity, apps));
        } else if (message.type === EMsg.ClientPICSProductInfoResponse) {
          for (const app of body.bytes.get(1) ?? []) addProduct(products, readFields(app));
          const pending = body.numbers.get(6) === 1;
          if (!pending) {
            connection.send(packMessage(EMsg.ClientLogOff, [], []));
            return products;
          }
        } else if (message.type === EMsg.ClientLoggedOff || message.type === EMsg.ClientServerUnavailable) {
          throw new Error('Steam ended the session before it answered');
        }
      }
    }
  } finally {
    connection.close();
  }
}

function addProduct(products: Map<string, ProductInfo>, app: Fields): void {
  const appId = app.numbers.get(1);
  const changeNumber = app.numbers.get(2);
  const buffer = app.bytes.get(5)?.[0];
  if (appId === undefined || changeNumber === undefined || !buffer) return;
  products.set(String(appId), { changeNumber, text: new TextDecoder().decode(buffer) });
}

type Message = { type: number; header: Fields; body: Uint8Array };

function bytesToFixed64Field(field: number, header: Fields): Uint8Array {
  const steamId = header.bytes.get(1)?.[0];
  if (steamId?.length !== 8) throw new Error('Steam accepted the logon without an identity');
  return fixed64Field(field, new DataView(steamId.buffer, steamId.byteOffset, 8).getBigUint64(0, true));
}

function packMessage(type: number, header: Uint8Array[], body: Uint8Array[]): Uint8Array<ArrayBuffer> {
  const packedHeader = concat(...header);
  const prefix = new Uint8Array(8);
  const view = new DataView(prefix.buffer);
  view.setUint32(0, type + PROTOBUF_FLAG, true);
  view.setUint32(4, packedHeader.length, true);
  return concat(prefix, packedHeader, ...body);
}

/** A frame holds one message, which can itself be a compressed list of messages. */
async function unpackFrame(frame: Uint8Array): Promise<Message[]> {
  const view = new DataView(frame.buffer, frame.byteOffset, frame.length);
  const flaggedType = view.getUint32(0, true);
  // Steam still sends a few messages in an older format. None of them matters here.
  if (flaggedType < PROTOBUF_FLAG) return [];
  const type = flaggedType - PROTOBUF_FLAG;
  const bodyStart = 8 + view.getUint32(4, true);
  const body = frame.subarray(bodyStart);
  if (type !== EMsg.Multi) return [{ type, header: readFields(frame.subarray(8, bodyStart)), body }];

  const multi = readFields(body);
  let list = multi.bytes.get(2)?.[0] ?? new Uint8Array();
  if (multi.numbers.get(1)) list = await gunzip(list);
  const listView = new DataView(list.buffer, list.byteOffset, list.length);
  const messages: Message[] = [];
  for (let offset = 0; offset < list.length;) {
    const end = offset + 4 + listView.getUint32(offset, true);
    messages.push(...(await unpackFrame(list.subarray(offset + 4, end))));
    offset = end;
  }
  return messages;
}

async function gunzip(data: Uint8Array): Promise<Uint8Array> {
  const stream = new Response(new Uint8Array(data)).body!.pipeThrough(new DecompressionStream('gzip'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

type Connection = {
  opened: Promise<void>;
  send(message: Uint8Array<ArrayBuffer>): void;
  /** Waits for the next frame. Rejects when the connection closes or the session takes too long. */
  next(): Promise<Uint8Array>;
  close(): void;
};

function connect(url: string): Connection {
  const socket = new WebSocket(url);
  // Workers would otherwise deliver frames as Blobs.
  socket.binaryType = 'arraybuffer';
  const frames: Uint8Array[] = [];
  let failure: Error | null = null;
  let wake = () => {};

  const fail = (reason: string) => {
    failure ??= new Error(reason);
    wake();
  };
  const timer = setTimeout(
    () => fail(`Steam did not answer within ${SESSION_TIMEOUT_MS / 1000} seconds`),
    SESSION_TIMEOUT_MS
  );
  let open = false;
  socket.addEventListener('open', () => {
    open = true;
    wake();
  });
  socket.addEventListener('message', (event: MessageEvent) => {
    if (event.data instanceof ArrayBuffer) frames.push(new Uint8Array(event.data));
    wake();
  });
  socket.addEventListener('error', () => fail('The connection to Steam failed'));
  socket.addEventListener('close', () => fail('Steam closed the connection before it answered'));

  const until = async (ready: () => boolean) => {
    while (!ready()) {
      if (failure) throw failure;
      await new Promise<void>((resolve) => (wake = resolve));
    }
  };

  return {
    opened: until(() => open),
    send: (message) => socket.send(message),
    async next() {
      await until(() => frames.length > 0);
      return frames.shift()!;
    },
    close() {
      clearTimeout(timer);
      socket.close();
    }
  };
}
