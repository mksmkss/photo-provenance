import type { RGBA } from "./core";

export type Rect = { x0: number; y0: number; x1: number; y1: number };
export type EditOp =
  | { type: "fill"; rect: Rect }
  | { type: "blur"; rect: Rect }
  | { type: "copy"; rect: Rect; sx: number; sy: number };

export interface ColorAdj { br: number; ct: number; sat: number }
export const NO_COLOR: ColorAdj = { br: 0, ct: 1, sat: 1 };

const clone = (i: RGBA): RGBA => ({ ...i, data: new Uint8ClampedArray(i.data) });

function clampRect(r: Rect, w: number, h: number): Rect {
  return {
    x0: Math.max(0, Math.min(w, Math.round(r.x0))), y0: Math.max(0, Math.min(h, Math.round(r.y0))),
    x1: Math.max(0, Math.min(w, Math.round(r.x1))), y1: Math.max(0, Math.min(h, Math.round(r.y1))),
  };
}

export function applyOps(base: RGBA, ops: EditOp[], color: ColorAdj): RGBA {
  let cur = clone(base);
  for (const op of ops) {
    const { width: w, height: h } = cur;
    const r = clampRect(op.rect, w, h), d = cur.data, src = new Uint8ClampedArray(d);
    if (op.type === "fill") {
      for (let y = r.y0; y < r.y1; y++) for (let x = r.x0; x < r.x1; x++) {
        const j = (y * w + x) * 4; d[j] = 120; d[j + 1] = 130; d[j + 2] = 140;
      }
    } else if (op.type === "blur") {
      const R = 4;
      for (let y = r.y0; y < r.y1; y++) for (let x = r.x0; x < r.x1; x++) {
        const j = (y * w + x) * 4;
        for (let c = 0; c < 3; c++) {
          let s = 0, n = 0;
          for (let dy = -R; dy <= R; dy++) for (let dx = -R; dx <= R; dx++) {
            const yy = Math.min(h - 1, Math.max(0, y + dy)), xx = Math.min(w - 1, Math.max(0, x + dx));
            s += src[(yy * w + xx) * 4 + c]; n++;
          }
          d[j + c] = s / n;
        }
      }
    } else {
      const sx = Math.max(0, Math.min(w - (r.x1 - r.x0), Math.round(op.sx))), sy = Math.max(0, Math.min(h - (r.y1 - r.y0), Math.round(op.sy)));
      for (let y = r.y0; y < r.y1; y++) for (let x = r.x0; x < r.x1; x++) {
        const j = (y * w + x) * 4, k = ((y - r.y0 + sy) * w + (x - r.x0 + sx)) * 4;
        d[j] = src[k]; d[j + 1] = src[k + 1]; d[j + 2] = src[k + 2];
      }
    }
  }
  if (color.br !== 0 || color.ct !== 1 || color.sat !== 1) {
    const d = cur.data;
    for (let i = 0; i < d.length; i += 4) {
      const l = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
      for (let c = 0; c < 3; c++) d[i + c] = (l + (d[i + c] - l) * color.sat - 128) * color.ct + 128 + color.br;
    }
  }
  return cur;
}
