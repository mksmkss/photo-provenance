import type { RGBA } from "@/lib/core";

function rng(seed: number) {
  let a = seed;
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const gauss = (r: () => number) => Math.sqrt(-2 * Math.log(r() + 1e-9)) * Math.cos(2 * Math.PI * r());

export function makeImg(w = 800, h = 600, noise = 2): RGBA {
  const r = rng(7), d = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const j = (y * w + x) * 4;
    let R = 90 + 80 * y / h + 30 * Math.sin(x / 45) * Math.cos(y / 60);
    let G = 120 + 60 * y / h + 25 * Math.sin(x / 30 + y / 70);
    let B = 170 - 60 * y / h + 20 * Math.cos(x / 55);
    if (Math.hypot(x - 250, y - 380) < 90) { R = 60; G = 110; B = 50; }
    if (Math.hypot(x - 600, y - 150) < 60) { R = 240; G = 230; B = 170; }
    if (y > 430) { const t = (Math.sin(x / 3) + Math.sin(y / 2.3 + x / 9)) * 8; R += t; G += t; B += t; }
    const n = gauss(r) * noise;
    d[j] = R + n; d[j + 1] = G + n * 0.9; d[j + 2] = B + n * 1.1; d[j + 3] = 255;
  }
  return { data: d, width: w, height: h };
}

export const clone = (i: RGBA): RGBA => ({ ...i, data: new Uint8ClampedArray(i.data) });

export function colorAdj(i: RGBA, br: number, ct: number, sat: number): RGBA {
  const o = clone(i), d = o.data;
  for (let k = 0; k < d.length; k += 4) {
    const l = 0.299 * d[k] + 0.587 * d[k + 1] + 0.114 * d[k + 2];
    for (let c = 0; c < 3; c++) d[k + c] = (l + (d[k + c] - l) * sat - 128) * ct + 128 + br;
  }
  return o;
}
export function fillRect(i: RGBA, x0: number, y0: number, x1: number, y1: number, col: number[]): RGBA {
  const o = clone(i);
  for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
    const j = (y * i.width + x) * 4; o.data[j] = col[0]; o.data[j + 1] = col[1]; o.data[j + 2] = col[2];
  }
  return o;
}
export function copyRect(i: RGBA, x0: number, y0: number, x1: number, y1: number, sx: number, sy: number): RGBA {
  const o = clone(i);
  for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
    const j = (y * i.width + x) * 4, k = ((y - y0 + sy) * i.width + (x - x0 + sx)) * 4;
    o.data[j] = i.data[k]; o.data[j + 1] = i.data[k + 1]; o.data[j + 2] = i.data[k + 2];
  }
  return o;
}
