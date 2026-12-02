// 画像に埋め込む署名ペイロード(608bit = 76byte)
//   ver(1) | keyId(4) | 時刻(4, 秒) | ブロック一辺(1) | 署名(64) | CRC16(2)
export const PAYLOAD_VERSION = 1;
export const SIG_BYTES = 64;
export const PAYLOAD_BYTES = 1 + 4 + 4 + 1 + SIG_BYTES + 2;
export const PAYLOAD_BITS = PAYLOAD_BYTES * 8;

export interface PayloadFields {
  keyId: Uint8Array; // 4byte
  ts: number; // unix 秒
  B: number;
  sig: Uint8Array; // 64byte (r||s)
}

export function crc16(bytes: Uint8Array): number {
  let crc = 0xffff;
  for (const b of bytes) {
    crc ^= b << 8;
    for (let i = 0; i < 8; i++) crc = crc & 0x8000 ? ((crc << 1) ^ 0x1021) & 0xffff : (crc << 1) & 0xffff;
  }
  return crc;
}

export function packPayload(f: PayloadFields): Uint8Array {
  const b = new Uint8Array(PAYLOAD_BYTES);
  b[0] = PAYLOAD_VERSION;
  b.set(f.keyId, 1);
  new DataView(b.buffer).setUint32(5, f.ts >>> 0);
  b[9] = f.B;
  b.set(f.sig, 10);
  const c = crc16(b.subarray(0, PAYLOAD_BYTES - 2));
  b[PAYLOAD_BYTES - 2] = c >> 8;
  b[PAYLOAD_BYTES - 1] = c & 255;
  return b;
}

/** CRC が通ったときだけ値を返す。 */
export function unpackPayload(b: Uint8Array): PayloadFields | null {
  const c = crc16(b.subarray(0, PAYLOAD_BYTES - 2));
  if (b[PAYLOAD_BYTES - 2] !== c >> 8 || b[PAYLOAD_BYTES - 1] !== (c & 255)) return null;
  if (b[0] !== PAYLOAD_VERSION) return null;
  return {
    keyId: b.slice(1, 5),
    ts: new DataView(b.buffer, b.byteOffset).getUint32(5),
    B: b[9],
    sig: b.slice(10, 10 + SIG_BYTES),
  };
}

export function bytesToBits(b: Uint8Array): Uint8Array {
  const o = new Uint8Array(b.length * 8);
  for (let i = 0; i < o.length; i++) o[i] = (b[i >> 3] >> (7 - (i & 7))) & 1;
  return o;
}

export function bitsToBytes(bits: ArrayLike<number>): Uint8Array {
  const o = new Uint8Array(bits.length >> 3);
  for (let i = 0; i < o.length * 8; i++) if (bits[i]) o[i >> 3] |= 0x80 >> (i & 7);
  return o;
}
