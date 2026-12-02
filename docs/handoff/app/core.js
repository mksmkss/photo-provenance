// ===== core: ブロック単位ハッシュ+同期ビットの埋め込み・検証 =====
const NH = 16, NP = 8, NK = NH + NP;

function mulberry32(a) {
  return function () {
    a |= 0; a = a + 0x6D2B79F5 | 0;
    let t = Math.imul(a ^ a >>> 15, 1 | a);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}
function strHash(s) {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0; }
  return h >>> 0;
}
function mixSeed(kh, bx, by, k) {
  let h = (kh ^ Math.imul(bx + 1, 0x9E3779B1) ^ Math.imul(by + 1, 0x85EBCA77) ^ Math.imul(k + 1, 0xC2B2AE3D)) >>> 0;
  h ^= h >>> 15; h = Math.imul(h, 0x2C1B3C6D) >>> 0; h ^= h >>> 12;
  return h >>> 0;
}
function makePattern(kh, bx, by, k, B, cell) {
  const n = B / cell, rng = mulberry32(mixSeed(kh, bx, by, k));
  const g = new Int8Array(n * n);
  for (let i = 0; i < g.length; i++) g[i] = rng() < 0.5 ? -1 : 1;
  const p = new Int8Array(B * B);
  for (let y = 0; y < B; y++) {
    const row = ((y / cell) | 0) * n;
    for (let x = 0; x < B; x++) p[y * B + x] = g[row + ((x / cell) | 0)];
  }
  return p;
}
function lumaOf(d, w, h) {
  const L = new Float32Array(w * h);
  for (let i = 0, j = 0; i < L.length; i++, j += 4) L[i] = 0.299 * d[j] + 0.587 * d[j + 1] + 0.114 * d[j + 2];
  return L;
}
function blockHash(L, w, bx, by, B) {
  const sb = B / 4, bits = new Uint8Array(NH), margin = new Float32Array(NH), means = new Float32Array(NH);
  let sum = 0;
  for (let sy = 0; sy < 4; sy++) for (let sx = 0; sx < 4; sx++) {
    let s = 0;
    for (let y = 0; y < sb; y++) {
      const o = (by * B + sy * sb + y) * w + bx * B + sx * sb;
      for (let x = 0; x < sb; x++) s += L[o + x];
    }
    const m = s / (sb * sb); means[sy * 4 + sx] = m; sum += m;
  }
  const bm = sum / NH;
  for (let i = 0; i < NH; i++) { bits[i] = means[i] > bm ? 1 : 0; margin[i] = Math.abs(means[i] - bm); }
  return { bits, margin };
}
function embedImage(src, w, h, key, B, alpha, cell) {
  const nbx = Math.floor(w / B), nby = Math.floor(h / B), kh = strHash(key);
  const L = lumaOf(src, w, h), out = new Uint8ClampedArray(src);
  const delta = new Float32Array(B * B);
  for (let by = 0; by < nby; by++) for (let bx = 0; bx < nbx; bx++) {
    const hb = blockHash(L, w, bx, by, B).bits;
    delta.fill(0);
    for (let k = 0; k < NK; k++) {
      const s = k < NH ? (hb[k] ? 1 : -1) : 1, p = makePattern(kh, bx, by, k, B, cell);
      for (let i = 0; i < p.length; i++) delta[i] += s * p[i];
    }
    for (let y = 0; y < B; y++) for (let x = 0; x < B; x++) {
      const d = alpha * delta[y * B + x], idx = ((by * B + y) * w + bx * B + x) * 4;
      out[idx] = src[idx] + d; out[idx + 1] = src[idx + 1] + d; out[idx + 2] = src[idx + 2] + d;
    }
  }
  return out;
}
function boxBlurLuma(L, w, h, R) {
  const W1 = w + 1, I = new Float64Array(W1 * (h + 1));
  for (let y = 0; y < h; y++) {
    let row = 0;
    for (let x = 0; x < w; x++) { row += L[y * w + x]; I[(y + 1) * W1 + x + 1] = I[y * W1 + x + 1] + row; }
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
// 戻り値: score(0〜1。大きいほど改ざんの疑い), na(判定不能=1)
function verifyImage(d, w, h, key, B, cell, tau) {
  const nbx = Math.floor(w / B), nby = Math.floor(h / B), kh = strHash(key);
  const L = lumaOf(d, w, h), bl = boxBlurLuma(L, w, h, 2 * cell);
  const res = new Float32Array(L.length);
  for (let i = 0; i < res.length; i++) res[i] = L[i] - bl[i];
  const score = new Float32Array(nbx * nby), na = new Uint8Array(nbx * nby), cnt = new Uint8Array(nbx * nby);
  for (let by = 0; by < nby; by++) for (let bx = 0; bx < nbx; bx++) {
    const bi = by * nbx + bx;
    let sat = 0;
    for (let y = 0; y < B; y++) for (let x = 0; x < B; x++) {
      const j = ((by * B + y) * w + bx * B + x) * 4;
      const mx = Math.max(d[j], d[j + 1], d[j + 2]), mn = Math.min(d[j], d[j + 1], d[j + 2]);
      if (mx >= 254 || mn <= 1) sat++;
    }
    if (sat / (B * B) > 0.4) { na[bi] = 1; continue; }
    const hb = blockHash(L, w, bx, by, B);
    let n = 0, m = 0;
    for (let k = 0; k < NK; k++) {
      if (k < NH && hb.margin[k] < tau) continue;
      const p = makePattern(kh, bx, by, k, B, cell);
      let c = 0;
      for (let y = 0; y < B; y++) {
        const o = (by * B + y) * w + bx * B, po = y * B;
        for (let x = 0; x < B; x++) c += res[o + x] * p[po + x];
      }
      const bit = c > 0 ? 1 : 0, exp = k < NH ? hb.bits[k] : 1;
      n++; if (bit !== exp) m++;
    }
    cnt[bi] = n; score[bi] = n ? m / n : 0;
  }
  return { nbx, nby, score, na, cnt };
}
function psnr(a, b) {
  let s = 0, n = 0;
  for (let i = 0; i < a.length; i += 4) for (let c = 0; c < 3; c++) { const e = a[i + c] - b[i + c]; s += e * e; n++; }
  return s === 0 ? Infinity : 10 * Math.log10(255 * 255 / (s / n));
}
if (typeof module !== 'undefined') module.exports = { embedImage, verifyImage, psnr, NH, NP, NK };
