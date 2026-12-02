// 署名まわり。ECDSA P-256 + SHA-256(カメラのセキュアエレメントが一般にサポートする方式)。
// 署名は WebCrypto の IEEE P1363 形式(r||s, 64byte)。公開鍵は非圧縮点 65byte。
export interface Signer {
  keyId: Uint8Array; // 4byte
  sign(message: Uint8Array): Promise<Uint8Array>;
}

export interface TrustedKey {
  name: string;
  raw: Uint8Array; // 65byte
}

const subtle = () => globalThis.crypto.subtle;
const te = new TextEncoder();
const bs = (u: Uint8Array) => u as unknown as BufferSource;

export async function sha256(data: Uint8Array): Promise<Uint8Array> {
  return new Uint8Array(await subtle().digest("SHA-256", bs(data)));
}

export async function keyIdOf(rawPub: Uint8Array): Promise<Uint8Array> {
  return (await sha256(rawPub)).slice(0, 4);
}

export const hex = (u: Uint8Array) => Array.from(u, (x) => x.toString(16).padStart(2, "0")).join("");

export function b64url(u: Uint8Array): string {
  let s = "";
  for (const x of u) s += String.fromCharCode(x);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export function fromB64url(s: string): Uint8Array {
  const t = s.trim().replace(/-/g, "+").replace(/_/g, "/");
  const bin = atob(t + "=".repeat((4 - (t.length % 4)) % 4));
  return Uint8Array.from(bin, (c) => c.charCodeAt(0));
}

export async function importPublic(raw: Uint8Array): Promise<CryptoKey> {
  return subtle().importKey("raw", bs(raw), { name: "ECDSA", namedCurve: "P-256" }, true, ["verify"]);
}

export async function verifySignature(raw: Uint8Array, message: Uint8Array, sig: Uint8Array): Promise<boolean> {
  try {
    const k = await importPublic(raw);
    return await subtle().verify({ name: "ECDSA", hash: "SHA-256" }, k, bs(sig), bs(message));
  } catch {
    return false;
  }
}

export async function signerFromPrivateKey(priv: CryptoKey, rawPub: Uint8Array): Promise<Signer> {
  return {
    keyId: await keyIdOf(rawPub),
    async sign(message) {
      return new Uint8Array(await subtle().sign({ name: "ECDSA", hash: "SHA-256" }, priv, bs(message)));
    },
  };
}

/** テスト・デモ用。秘密鍵は書き出せない(extractable=false)。 */
export async function generateKeyPair(extractable = false) {
  const pair = (await subtle().generateKey({ name: "ECDSA", namedCurve: "P-256" }, extractable, [
    "sign",
    "verify",
  ])) as CryptoKeyPair;
  const rawPub = new Uint8Array(await subtle().exportKey("raw", pair.publicKey));
  return { privateKey: pair.privateKey, publicKey: pair.publicKey, rawPub };
}

export interface SignedMeta {
  keyId: Uint8Array;
  ts: number;
  B: number;
  width: number;
  height: number;
}

/**
 * 署名対象のメッセージ。
 *   "PPV1" | keyId | 時刻 | B | 幅 | 高さ | SHA-256(ブロックごとの指紋 2byte の並び)
 * 指紋は「ノイズから読み出せる値」(誤り訂正後)。保護できないブロック(白飛び等)は
 * 予約値 0xFFFF を指紋の代わりに埋め込み、それも含めて署名する。
 */
export async function buildMessage(m: SignedMeta, fp: Uint16Array): Promise<Uint8Array> {
  const grid = new Uint8Array(fp.length * 2);
  for (let i = 0; i < fp.length; i++) {
    grid[i * 2] = fp[i] >> 8;
    grid[i * 2 + 1] = fp[i] & 255;
  }
  const digest = await sha256(grid);
  const head = te.encode("PPV1");
  const out = new Uint8Array(head.length + 4 + 4 + 1 + 4 + 4 + digest.length);
  let o = 0;
  out.set(head, o); o += head.length;
  out.set(m.keyId, o); o += 4;
  new DataView(out.buffer).setUint32(o, m.ts >>> 0); o += 4;
  out[o++] = m.B;
  new DataView(out.buffer).setUint32(o, m.width); o += 4;
  new DataView(out.buffer).setUint32(o, m.height); o += 4;
  out.set(digest, o);
  return out;
}
