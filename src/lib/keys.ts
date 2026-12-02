// 鍵の保管。秘密鍵は非エクスポート(extractable=false)の CryptoKey のまま IndexedDB に置く。
// 公開鍵は共有用の文字列(base64url, 65byte の非圧縮点)で出し入れする。
import { b64url, fromB64url, generateKeyPair, hex, importPublic, keyIdOf, type TrustedKey } from "./core";

export interface StoredKey {
  id: string; // keyId (hex 8桁)
  name: string;
  createdAt: number;
  rawPub: Uint8Array;
  privateKey: CryptoKey;
}

const DB = "photo-provenance", STORE = "keys";

function open(): Promise<IDBDatabase> {
  return new Promise((res, rej) => {
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(STORE, { keyPath: "id" });
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
}
async function tx<T>(mode: IDBTransactionMode, f: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await open();
  return new Promise<T>((res, rej) => {
    const r = f(db.transaction(STORE, mode).objectStore(STORE));
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
}

export const listKeys = () => tx<StoredKey[]>("readonly", (s) => s.getAll());
export const deleteKey = (id: string) => tx("readwrite", (s) => s.delete(id));

export async function createKey(name: string): Promise<StoredKey> {
  const kp = await generateKeyPair(false);
  const k: StoredKey = {
    id: hex(await keyIdOf(kp.rawPub)), name: name.trim() || "無名の鍵", createdAt: Date.now(),
    rawPub: kp.rawPub, privateKey: kp.privateKey,
  };
  await tx("readwrite", (s) => s.put(k));
  return k;
}

export const publicKeyString = (k: { rawPub: Uint8Array }) => b64url(k.rawPub);

export async function parsePublicKey(text: string): Promise<Uint8Array> {
  const raw = fromB64url(text.replace(/\s+/g, ""));
  if (raw.length !== 65 || raw[0] !== 4) throw new Error("公開鍵の形式が違います(P-256 の非圧縮点 65byte を base64url にした文字列)");
  await importPublic(raw); // 曲線上の点か検証
  return raw;
}

const TRUST = "pp.trusted";
export interface TrustedEntry { name: string; pub: string }
export function loadTrusted(): TrustedEntry[] {
  try { return JSON.parse(localStorage.getItem(TRUST) ?? "[]"); } catch { return []; }
}
export function saveTrusted(list: TrustedEntry[]) { localStorage.setItem(TRUST, JSON.stringify(list)); }
export const toTrustedKeys = (list: TrustedEntry[]): TrustedKey[] => list.map((t) => ({ name: t.name, raw: fromB64url(t.pub) }));
