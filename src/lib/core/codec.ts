// 埋め込み・読み出しの下回り(DOM に依存しない)
import { NCODE, NF, NPAR, decodeBlock, parityOf } from "./ecc";
import { blockMask, fwht, rowIndices } from "./hadamard";

export const NPL = 8; // ブロックあたりのペイロードビット数
export const NK = NCODE + NPL; // ブロックあたりのパターン数 (32)
export const SAT_FRAC = 0.3; // 白飛び・黒つぶしがこの割合を超えるブロックは保護対象外
// 署名時の「白飛び・黒つぶし予備軍」の判定。検証側の判定(SAT_FRAC超が254以上/1以下)を必ず含むよう、帯と割合を広めに取る。
export const NEAR_HI = 220, NEAR_LO = 35, NEAR_FRAC = 0.2;
export const FP_EXCLUDED = 0xffff; // 保護対象外のブロックが指紋の代わりに運ぶ予約値(実際の指紋は取りえない)

export type Progress = (frac: number) => void;

export interface Grid {
  nbx: number;
  nby: number;
  n: number;
}
export function gridOf(w: number, h: number, B: number): Grid {
  const nbx = Math.floor(w / B), nby = Math.floor(h / B);
  return { nbx, nby, n: nbx * nby };
}

export function lumaOf(d: Uint8ClampedArray, w: number, h: number): Float32Array {
  const L = new Float32Array(w * h);
  for (let i = 0, j = 0; i < L.length; i++, j += 4) L[i] = 0.299 * d[j] + 0.587 * d[j + 1] + 0.114 * d[j + 2];
  return L;
}

/** ブロックの指紋: 4×4 のサブブロック輝度平均が全体平均より大きいか。margin は平均との差。 */
export function fingerprints(L: Float32Array, w: number, B: number, g: Grid) {
  const fp = new Uint16Array(g.n), margin = new Float32Array(g.n * NF);
  const sb = B / 4, means = new Float32Array(NF);
  for (let by = 0; by < g.nby; by++) for (let bx = 0; bx < g.nbx; bx++) {
    let sum = 0;
    for (let sy = 0; sy < 4; sy++) for (let sx = 0; sx < 4; sx++) {
      let s = 0;
      for (let y = 0; y < sb; y++) {
        const o = (by * B + sy * sb + y) * w + bx * B + sx * sb;
        for (let x = 0; x < sb; x++) s += L[o + x];
      }
      const m = s / (sb * sb);
      means[sy * 4 + sx] = m;
      sum += m;
    }
    const bm = sum / NF, bi = by * g.nbx + bx;
    let v = 0;
    for (let i = 0; i < NF; i++) {
      if (means[i] > bm) v |= 1 << i;
      margin[bi * NF + i] = Math.abs(means[i] - bm);
    }
    fp[bi] = v;
  }
  return { fp, margin };
}

export function satFlags(d: Uint8ClampedArray, w: number, B: number, g: Grid): Uint8Array {
  const out = new Uint8Array(g.n);
  for (let by = 0; by < g.nby; by++) for (let bx = 0; bx < g.nbx; bx++) {
    let sat = 0;
    for (let y = 0; y < B; y++) {
      let j = ((by * B + y) * w + bx * B) * 4;
      for (let x = 0; x < B; x++, j += 4) {
        const r = d[j], gg = d[j + 1], b = d[j + 2];
        if (Math.min(r, gg, b) >= 254 || Math.max(r, gg, b) <= 1) sat++; // 全チャンネルが張りついた画素はノイズが消える
      }
    }
    out[by * g.nbx + bx] = sat / (B * B) > SAT_FRAC ? 1 : 0;
  }
  return out;
}

/**
 * 署名時に「保護対象外」にするブロック。今の白飛び・黒つぶしに加えて、
 * 明るさ・コントラストを少し(+30 / ×1.2 程度)動かすと白飛び・黒つぶしになりそうな
 * ブロックも含める。編集で新しく潰れたブロックが署名を壊さないようにするため。
 */
export function nearSatFlags(d: Uint8ClampedArray, w: number, B: number, g: Grid): Uint8Array {
  const out = new Uint8Array(g.n);
  for (let by = 0; by < g.nby; by++) for (let bx = 0; bx < g.nbx; bx++) {
    let sat = 0;
    for (let y = 0; y < B; y++) {
      let j = ((by * B + y) * w + bx * B) * 4;
      for (let x = 0; x < B; x++, j += 4) {
        const r = d[j], gg = d[j + 1], b = d[j + 2];
        if (Math.min(r, gg, b) >= NEAR_HI || Math.max(r, gg, b) <= NEAR_LO) sat++;
      }
    }
    out[by * g.nbx + bx] = sat / (B * B) > NEAR_FRAC ? 1 : 0;
  }
  return out;
}

/** 署名・検証に使う指紋の並び。白飛び・黒つぶしのブロックは、読み出し値によらず「対象外」とみなす。 */
export function effectiveFp(fp: Uint16Array, sat: Uint8Array): Uint16Array {
  return Uint16Array.from(fp, (v, i) => (sat[i] ? FP_EXCLUDED : v));
}

/**
 * ノイズを足す。ブロックごとに NK=32 本の直交パターンの符号つき和:
 *   0..15 指紋 / 16..23 パリティ / 24..31 ペイロード(全ブロックで巡回させて冗長化)
 * gain はブロックごとの強度倍率(読み出しが苦しいブロックだけ上げる)。
 * only を渡すと、そのブロックだけ out を書き換える。
 */
export function embedNoise(
  src: Uint8ClampedArray, out: Uint8ClampedArray, w: number, B: number, alpha: number,
  gain: Float32Array, fp: Uint16Array, payloadBits: Uint8Array, g: Grid,
  only?: Uint8Array | null, onProgress?: Progress,
): void {
  const N = B * B, v = new Float32Array(N), m = new Int8Array(N), rows = rowIndices(B, NK);
  const L = payloadBits.length;
  for (let by = 0; by < g.nby; by++) {
    for (let bx = 0; bx < g.nbx; bx++) {
      const bi = by * g.nbx + bx;
      if (only && !only[bi]) continue;
      const f = fp[bi], par = parityOf(f);
      v.fill(0);
      for (let k = 0; k < NK; k++) {
        let bit: number;
        if (k < NF) bit = (f >> k) & 1;
        else if (k < NCODE) bit = (par >> (k - NF)) & 1;
        else bit = payloadBits[(bi * NPL + (k - NCODE)) % L];
        v[rows[k]] = bit ? 1 : -1;
      }
      fwht(v);
      blockMask(bx, by, B, m);
      for (let i = 0; i < N; i++) v[i] *= m[i];
      // 指紋はサブブロック(4×4分割)の輝度平均で決まるので、ノイズ自身が平均を動かさないよう、
      // サブブロックごとの平均成分を引いておく(相関への影響は 1/64 程度)。
      const sb = B / 4;
      for (let sy = 0; sy < 4; sy++) for (let sx = 0; sx < 4; sx++) {
        let s = 0;
        for (let y = 0; y < sb; y++) for (let x = 0; x < sb; x++) s += v[(sy * sb + y) * B + sx * sb + x];
        s /= sb * sb;
        for (let y = 0; y < sb; y++) for (let x = 0; x < sb; x++) v[(sy * sb + y) * B + sx * sb + x] -= s;
      }
      const a = alpha * gain[bi];
      for (let y = 0; y < B; y++) {
        let idx = ((by * B + y) * w + bx * B) * 4;
        for (let x = 0; x < B; x++, idx += 4) {
          const d = a * v[y * B + x];
          out[idx] = src[idx] + d;
          out[idx + 1] = src[idx + 1] + d;
          out[idx + 2] = src[idx + 2] + d;
        }
      }
    }
    onProgress?.((by + 1) / g.nby);
  }
}

function boxBlurLuma(L: Float32Array, w: number, h: number, R: number): Float32Array {
  const W1 = w + 1, I = new Float64Array(W1 * (h + 1));
  for (let y = 0; y < h; y++) {
    let row = 0;
    for (let x = 0; x < w; x++) {
      row += L[y * w + x];
      I[(y + 1) * W1 + x + 1] = I[y * W1 + x + 1] + row;
    }
  }
  const out = new Float32Array(w * h);
  for (let y = 0; y < h; y++) {
    const y0 = Math.max(0, y - R), y1 = Math.min(h, y + R + 1);
    for (let x = 0; x < w; x++) {
      const x0 = Math.max(0, x - R), x1 = Math.min(w, x + R + 1);
      const s = I[y1 * W1 + x1] - I[y0 * W1 + x1] - I[y1 * W1 + x0] + I[y0 * W1 + x0];
      out[y * w + x] = s / ((y1 - y0) * (x1 - x0));
    }
  }
  return out;
}

export interface Extracted {
  g: Grid;
  corr: Float32Array; // n × NK の相関
  fp: Uint16Array; // 受け取った画像から計算し直した指紋
  margin: Float32Array;
  sat: Uint8Array;
}

/** 高域成分を取り出し、各パターンとの相関を FWHT で一度に求める。only を渡すとそのブロックだけ。 */
export function extract(
  d: Uint8ClampedArray, w: number, h: number, B: number, onProgress?: Progress, only?: Uint8Array | null,
): Extracted {
  const g = gridOf(w, h, B);
  const L = lumaOf(d, w, h), bl = boxBlurLuma(L, w, h, 2);
  const N = B * B, u = new Float32Array(N), m = new Int8Array(N), rows = rowIndices(B, NK);
  const corr = new Float32Array(g.n * NK);
  for (let by = 0; by < g.nby; by++) {
    for (let bx = 0; bx < g.nbx; bx++) {
      const bi = by * g.nbx + bx;
      if (only && !only[bi]) continue;
      blockMask(bx, by, B, m);
      for (let y = 0; y < B; y++) {
        const o = (by * B + y) * w + bx * B, po = y * B;
        for (let x = 0; x < B; x++) u[po + x] = (L[o + x] - bl[o + x]) * m[po + x];
      }
      fwht(u);
      for (let k = 0; k < NK; k++) corr[bi * NK + k] = u[rows[k]];
    }
    onProgress?.((by + 1) / g.nby);
  }
  const { fp, margin } = fingerprints(L, w, B, g);
  return { g, corr, fp, margin, sat: satFlags(d, w, B, g) };
}

export interface Decoded {
  fp: Uint16Array; // 誤り訂正後の指紋(ノイズから読んだ値)
  status: Uint8Array; // 0=正常 1=1bit訂正 2=訂正不能
  ref: Float32Array; // ブロックの信号強度(相関の絶対値の平均)
}

export function decodeGrid(corr: Float32Array, n: number): Decoded {
  const fp = new Uint16Array(n), status = new Uint8Array(n), ref = new Float32Array(n);
  for (let bi = 0; bi < n; bi++) {
    let f = 0, par = 0, r = 0;
    for (let k = 0; k < NCODE; k++) {
      const c = corr[bi * NK + k];
      r += Math.abs(c);
      if (c > 0) { if (k < NF) f |= 1 << k; else par |= 1 << (k - NF); }
    }
    const dec = decodeBlock(f, par);
    fp[bi] = dec.fp;
    status[bi] = dec.status;
    ref[bi] = r / NCODE;
  }
  return { fp, status, ref };
}

/** 全ブロックのペイロード用相関を、信号強度で正規化しつつ多数決(加算)する。 */
export function combinePayload(
  corr: Float32Array, dec: Decoded, sat: Uint8Array, n: number, L: number,
): Uint8Array {
  const acc = new Float32Array(L);
  for (let bi = 0; bi < n; bi++) {
    if (sat[bi] || dec.status[bi] === 2 || dec.ref[bi] <= 0) continue;
    for (let t = 0; t < NPL; t++) {
      const v = Math.max(-2, Math.min(2, corr[bi * NK + NCODE + t] / dec.ref[bi]));
      acc[(bi * NPL + t) % L] += v;
    }
  }
  const bits = new Uint8Array(L);
  for (let i = 0; i < L; i++) bits[i] = acc[i] > 0 ? 1 : 0;
  return bits;
}

export function psnr(a: Uint8ClampedArray, b: Uint8ClampedArray): number {
  let s = 0, n = 0;
  for (let i = 0; i < a.length; i += 4) for (let c = 0; c < 3; c++) { const e = a[i + c] - b[i + c]; s += e * e; n++; }
  return s === 0 ? Infinity : 10 * Math.log10((255 * 255) / (s / n));
}
