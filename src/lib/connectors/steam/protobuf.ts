// The small part of the protobuf wire format that Steam's messages need: numbers up to 2^53, fixed64 and bytes.

const VARINT = 0;
const FIXED64 = 1;
const BYTES = 2;
const FIXED32 = 5;

export type Fields = { numbers: Map<number, number>; bytes: Map<number, Uint8Array[]> };

export function concat(...parts: Uint8Array[]): Uint8Array<ArrayBuffer> {
  const joined = new Uint8Array(parts.reduce((length, part) => length + part.length, 0));
  let offset = 0;
  for (const part of parts) {
    joined.set(part, offset);
    offset += part.length;
  }
  return joined;
}

function varint(value: number): Uint8Array {
  const encoded: number[] = [];
  let rest = value;
  while (rest >= 0x80) {
    encoded.push((rest % 0x80) | 0x80);
    rest = Math.floor(rest / 0x80);
  }
  encoded.push(rest);
  return Uint8Array.from(encoded);
}

const tag = (field: number, wireType: number) => varint(field * 8 + wireType);

export const numberField = (field: number, value: number) => concat(tag(field, VARINT), varint(value));
export const bytesField = (field: number, value: Uint8Array) => concat(tag(field, BYTES), varint(value.length), value);

export function fixed64Field(field: number, value: bigint): Uint8Array {
  const encoded = new Uint8Array(8);
  new DataView(encoded.buffer).setBigUint64(0, value, true);
  return concat(tag(field, FIXED64), encoded);
}

/** Reads one message without a schema. A fixed64 value is returned as its eight bytes. */
export function readFields(message: Uint8Array): Fields {
  const fields: Fields = { numbers: new Map(), bytes: new Map() };
  let offset = 0;

  const readVarint = () => {
    let value = 0;
    for (let factor = 1; ; factor *= 0x80) {
      if (offset >= message.length) throw new Error('Steam sent a truncated message');
      const byte = message[offset++];
      value += (byte & 0x7f) * factor;
      if (byte < 0x80) return value;
    }
  };
  const take = (length: number) => {
    if (offset + length > message.length) throw new Error('Steam sent a truncated message');
    offset += length;
    return message.subarray(offset - length, offset);
  };

  while (offset < message.length) {
    const key = readVarint();
    const field = Math.floor(key / 8);
    const wireType = key % 8;
    if (wireType === VARINT) {
      fields.numbers.set(field, readVarint());
    } else if (wireType === BYTES || wireType === FIXED64) {
      const value = take(wireType === BYTES ? readVarint() : 8);
      const values = fields.bytes.get(field);
      if (values) values.push(value);
      else fields.bytes.set(field, [value]);
    } else if (wireType === FIXED32) {
      take(4);
    } else {
      throw new Error(`Steam sent a message with unknown wire type ${wireType}`);
    }
  }
  return fields;
}
