// 高水準API: 署名して埋め込む / 検証する
import {
  FP_EXCLUDED, NK, NPL, combinePayload, effectiveFp, nearSatFlags, decodeGrid, embedNoise, extract, fingerprints, gridOf, lumaOf, psnr, satFlags,
  type Grid, type Progress,
} from "./codec";
import { NCODE, NF, parityOf } from "./ecc";
import {
  PAYLOAD_BITS, bitsToBytes, bytesToBits, packPayload, unpackPayload,
} from "./payload";
import {
  buildMessage, hex, keyIdOf, verifySignature, type Signer, type TrustedKey,
} from "./sign";

export interface RGBA {
  data: Uint8ClampedArray;
  width: number;
  height: number;
}

export const DEFAULT_ALPHA = 1.0;
export const DEFAULT_THR = 0.25; // 指紋の不一致率がこれ以上のブロックを改変の疑いとする
export const DEFAULT_TAU = 1.5; // サブブロック平均が全体平均に近い(不安定な)ビットを除外する幅
const MIN_REDUNDANCY = 2; // ペイロードを最低でもこの回数は繰り返せる画像サイズが必要

export function chooseBlockSize(w: number, h: number): number {
  for (const B of [32, 16]) {
    const { n } = gridOf(w, h, B);
    if (n * NPL >= PAYLOAD_BITS * MIN_REDUNDANCY) return B;
  }
  throw new Error("画像が小さすぎます(目安: 320×240px 以上)");
}

export interface EmbedResult {
  data: Uint8ClampedArray;
  B: number;
  psnr: number;
  ts: number;
  keyId: string;
  rounds: number;
  boosted: number; // ノイズを強めたブロック数
  blocks: number;
  unprotected: number;
  selfCheck: VerifyVerdict;
}

const QUALITY_MIN = 0.5; // 最も苦しいビットでも、狙った振幅の半分は読めること
const GAIN_STEP = 1.4;
const GAIN_MAX = 3;

/** ブロックごとの読み出しの余裕(0〜1。1 に近いほど余裕がある)。 */
function readMargin(
  corr: Float32Array, fp: Uint16Array, g: Grid, alpha: number, gain: Float32Array, N: number,
): Float32Array {
  const q = new Float32Array(g.n);
  for (let bi = 0; bi < g.n; bi++) {
    const par = parityOf(fp[bi]);
    let worst = Infinity;
    for (let k = 0; k < NCODE; k++) {
      const bit = k < NF ? (fp[bi] >> k) & 1 : (par >> (k - NF)) & 1;
      const c = (bit ? 1 : -1) * corr[bi * NK + k];
      if (c < worst) worst = c;
    }
    q[bi] = worst / (alpha * gain[bi] * N);
  }
  return q;
}

export async function signAndEmbed(
  img: RGBA,
  o: { signer: Signer; rawPub: Uint8Array; alpha?: number; B?: number; tolerant?: boolean; ts?: number; onProgress?: (stage: string, f: number) => void },
): Promise<EmbedResult> {
  const { width: w, height: h, data } = img;
  const alpha = o.alpha ?? DEFAULT_ALPHA;
  const B = o.B ?? chooseBlockSize(w, h);
  const ts = o.ts ?? Math.floor(Date.now() / 1000);
  const g = gridOf(w, h, B), N = B * B;
  const { fp: fpSrc } = fingerprints(lumaOf(data, w, h), w, B, g);
  const out = new Uint8ClampedArray(data);

  // 白飛び・黒つぶしのブロックは、ノイズを運べないので指紋の代わりに予約値を入れる。
  // tolerant(既定)なら、明るさ・コントラスト編集で潰れそうなブロックも先に対象外にする。
  const hardSat = satFlags(data, w, B, g); // ノイズがそもそも載らないブロック(強度を上げても無駄)
  const flags0 = o.tolerant === false ? hardSat : nearSatFlags(data, w, B, g);
  const fp = Uint16Array.from(fpSrc, (v, i) => (flags0[i] ? FP_EXCLUDED : v));

  // A. 読み出しの余裕が足りないブロック(テクスチャが強い所など)だけ、ノイズを強める。
  //    パターンは直交なので、ペイロードの中身は読み出しに影響しない。ダミーで調整してよい。
  const gain = new Float32Array(g.n).fill(1);
  const dummy = new Uint8Array(PAYLOAD_BITS);
  let only: Uint8Array | null = null, boosted = 0;
  for (let r = 0; r < 4; r++) {
    embedNoise(data, out, w, B, alpha, gain, fp, dummy, g, only, (f) => o.onProgress?.("embed", (r + f) / 6));
    const e = extract(out, w, h, B, undefined, only);
    const q = readMargin(e.corr, fp, g, alpha, gain, N);
    const next = new Uint8Array(g.n);
    let any = false;
    for (let bi = 0; bi < g.n; bi++) {
      if (hardSat[bi] || q[bi] >= QUALITY_MIN || gain[bi] >= GAIN_MAX) continue;
      if (only && !only[bi]) continue;
      if (gain[bi] === 1) boosted++;
      gain[bi] = Math.min(GAIN_MAX, gain[bi] * GAIN_STEP);
      next[bi] = 1; any = true;
    }
    if (!any) break;
    only = next;
  }

  // B. 署名 → 本番の埋め込み → 読み出して確認。
  //    署名するのは「実際にノイズから読み出せた指紋」。通常は埋め込んだ値と同じだが、
  //    ノイズが消えるブロックでは読み出し値が違いうるので、それも含めて署名する。
  //    署名のランダム性でペイロードが変わると端のブロックの読み出し値が揺れうるので、一致するまで繰り返す。
  let signed: Uint16Array = fp, rounds = 0;
  for (; rounds < 5; ) {
    rounds++;
    const msg = await buildMessage({ keyId: o.signer.keyId, ts, B, width: w, height: h }, signed);
    const sig = await o.signer.sign(msg);
    const payload = bytesToBits(packPayload({ keyId: o.signer.keyId, ts, B, sig }));
    embedNoise(data, out, w, B, alpha, gain, fp, payload, g, null, (f) => o.onProgress?.("embed", 4 / 6 + f / 6));
    const e = extract(out, w, h, B);
    const read = effectiveFp(decodeGrid(e.corr, g.n).fp, e.sat);
    if (read.every((v, i) => v === signed[i])) break;
    signed = read;
  }

  o.onProgress?.("check", 0);
  const chk = await verifyImage({ data: out, width: w, height: h }, {
    trusted: [{ name: "self", raw: o.rawPub }],
    onProgress: (_s, f) => o.onProgress?.("check", f),
  });
  let unprot = 0;
  for (const v of fp) if (v === FP_EXCLUDED) unprot++;
  return {
    data: out, B, psnr: psnr(data, out), ts, keyId: hex(o.signer.keyId), rounds, boosted,
    blocks: g.n, unprotected: unprot, selfCheck: chk.verdict,
  };
}

export type VerifyVerdict =
  | "authentic" // 署名が有効で、全ブロックが署名時の指紋と一致
  | "signed-edited" // 署名は有効だが、一部のブロックが署名時の指紋と一致しない
  | "sig-invalid" // 署名が合わない(改変・劣化)
  | "unknown-key" // 署名者の公開鍵が手元にない
  | "unsigned"; // 署名ペイロードが見つからない

export interface VerifyResult {
  verdict: VerifyVerdict;
  width: number;
  height: number;
  B: number;
  nbx: number;
  nby: number;
  /** 0=一致 1=改変の疑い 2=保護対象外(白飛び・黒つぶし) */
  state: Uint8Array;
  score: Float32Array;
  keyId?: string;
  keyName?: string;
  ts?: number;
  counts: { total: number; flagged: number; unprotected: number; corrected: number; uncorrectable: number };
}

export async function verifyImage(
  img: RGBA,
  o: { trusted: TrustedKey[]; thr?: number; tau?: number; onProgress?: (stage: string, f: number) => void },
): Promise<VerifyResult> {
  const { width: w, height: h, data } = img;
  const thr = o.thr ?? DEFAULT_THR, tau = o.tau ?? DEFAULT_TAU;
  const empty = (B: number): VerifyResult => ({
    verdict: "unsigned", width: w, height: h, B, nbx: 0, nby: 0,
    state: new Uint8Array(0), score: new Float32Array(0),
    counts: { total: 0, flagged: 0, unprotected: 0, corrected: 0, uncorrectable: 0 },
  });

  let found: ReturnType<typeof unpackPayload> = null;
  let B = 0, ex!: ReturnType<typeof extract>, dec!: ReturnType<typeof decodeGrid>;
  for (const cand of [32, 16, 64]) {
    const g = gridOf(w, h, cand);
    if (g.n * NPL < PAYLOAD_BITS) continue;
    o.onProgress?.("extract", 0);
    const e = extract(data, w, h, cand, (f) => o.onProgress?.("extract", f));
    const d = decodeGrid(e.corr, g.n);
    const bytes = bitsToBytes(combinePayload(e.corr, d, e.sat, g.n, PAYLOAD_BITS));
    const p = unpackPayload(bytes);
    if (p && p.B === cand) { found = p; B = cand; ex = e; dec = d; break; }
  }
  if (!found) return empty(0);

  const { g, fp: fpNow, margin, sat } = ex;
  const state = new Uint8Array(g.n), score = new Float32Array(g.n);
  let flagged = 0, unprotected = 0, corrected = 0, uncorrectable = 0;
  for (let bi = 0; bi < g.n; bi++) {
    if (sat[bi] || dec.fp[bi] === FP_EXCLUDED) { state[bi] = 2; unprotected++; continue; }
    if (dec.status[bi] === 1) corrected++;
    if (dec.status[bi] === 2) {
      uncorrectable++; score[bi] = 1; state[bi] = 1; flagged++; continue;
    }
    let n = 0, m = 0;
    const diff = dec.fp[bi] ^ fpNow[bi];
    const tauB = tau;
    for (let i = 0; i < NF; i++) {
      if (margin[bi * NF + i] < tauB) continue;
      n++;
      if ((diff >> i) & 1) m++;
    }
    score[bi] = n ? m / n : 0;
    if (m >= 2 && score[bi] >= thr) { state[bi] = 1; flagged++; }
  }

  const msg = await buildMessage({ keyId: found.keyId, ts: found.ts, B, width: w, height: h }, effectiveFp(dec.fp, sat));
  let key: TrustedKey | undefined;
  for (const t of o.trusted) {
    const id = await keyIdOf(t.raw);
    if (id.every((v, i) => v === found!.keyId[i])) { key = t; break; }
  }
  let verdict: VerifyVerdict;
  if (!key) verdict = "unknown-key";
  else if (!(await verifySignature(key.raw, msg, found.sig))) verdict = "sig-invalid";
  else verdict = flagged > 0 ? "signed-edited" : "authentic";

  return {
    verdict, width: w, height: h, B, nbx: g.nbx, nby: g.nby, state, score,
    keyId: hex(found.keyId), keyName: key?.name, ts: found.ts,
    counts: { total: g.n, flagged, unprotected, corrected, uncorrectable },
  };
}

export { psnr, NK };
export * from "./sign";
