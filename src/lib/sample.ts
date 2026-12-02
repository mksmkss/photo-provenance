import type { RGBA } from "./core";

/** 動作確認用の合成画像(空・丘・太陽・草のテクスチャ)。 */
export function makeSample(w = 960, h = 640): RGBA {
  let a = 7;
  const rng = () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const gauss = () => Math.sqrt(-2 * Math.log(rng() + 1e-9)) * Math.cos(2 * Math.PI * rng());
  const d = new Uint8ClampedArray(w * h * 4);
  const sx = w / 800, sy = h / 600;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const j = (y * w + x) * 4, u = x / sx, v = y / sy;
    let R = 90 + 80 * v / 600 + 30 * Math.sin(u / 45) * Math.cos(v / 60);
    let G = 120 + 60 * v / 600 + 25 * Math.sin(u / 30 + v / 70);
    let B = 170 - 60 * v / 600 + 20 * Math.cos(u / 55);
    if (Math.hypot(u - 250, v - 380) < 90) { R = 60; G = 110; B = 50; }
    if (Math.hypot(u - 600, v - 150) < 60) { R = 240; G = 230; B = 170; }
    if (v > 430) { const t = (Math.sin(u / 3) + Math.sin(v / 2.3 + u / 9)) * 8; R += t; G += t; B += t; }
    const n = gauss() * 2;
    d[j] = R + n; d[j + 1] = G + n * 0.9; d[j + 2] = B + n * 1.1; d[j + 3] = 255;
  }
  return { data: d, width: w, height: h };
}
