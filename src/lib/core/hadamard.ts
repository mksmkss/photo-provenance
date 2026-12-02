// 直交パターン: ブロックごとに「ランダムな ±1 マスク」×「アダマール行」。
// マスクが共通なので、ブロック内のパターン同士は完全に直交(クロストークなし)。
// 作る側も読む側も高速アダマール変換(FWHT)1回で済む。
//
// 乱数はすべて公開の固定シード。パターンを知っていることは安全性に影響しない
// (安全性は署名が担う)。

export function mulberry32(a: number): () => number {
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function strHash(s: string): number {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h >>> 0;
}

const DOMAIN = strHash("photo-provenance/pattern/v2");

/** 長さ 2^n の配列に in-place で(正規化なしの)ウォルシュ・アダマール変換をかける。 */
export function fwht(a: Float32Array): void {
  const n = a.length;
  for (let len = 1; len < n; len <<= 1) {
    for (let i = 0; i < n; i += len << 1) {
      for (let j = i; j < i + len; j++) {
        const u = a[j], v = a[j + len];
        a[j] = u + v;
        a[j + len] = u - v;
      }
    }
  }
}

const rowCache = new Map<number, Int32Array>();
/** パターン k が使うアダマール行番号(直流成分 0 は避ける)。 */
export function rowIndices(B: number, count: number): Int32Array {
  const key = B * 1000 + count;
  let r = rowCache.get(key);
  if (!r) {
    const N = B * B, idx = Array.from({ length: N - 1 }, (_, i) => i + 1);
    const rng = mulberry32(DOMAIN ^ B);
    for (let i = idx.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      [idx[i], idx[j]] = [idx[j], idx[i]];
    }
    r = Int32Array.from(idx.slice(0, count));
    rowCache.set(key, r);
  }
  return r;
}

/** ブロック (bx,by) 固有の ±1 マスク。 */
export function blockMask(bx: number, by: number, B: number, out: Int8Array): void {
  let h = (DOMAIN ^ Math.imul(bx + 1, 0x9e3779b1) ^ Math.imul(by + 1, 0x85ebca77)) >>> 0;
  h ^= h >>> 15;
  h = Math.imul(h, 0x2c1b3c6d) >>> 0;
  h ^= h >>> 12;
  const rng = mulberry32(h);
  for (let i = 0; i < out.length; i++) out[i] = rng() < 0.5 ? -1 : 1;
}
