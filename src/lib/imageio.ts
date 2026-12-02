import type { RGBA } from "./core";

export const MAX_PIXELS = 40_000_000; // 約 40MP まで

export async function fileToRGBA(file: Blob): Promise<RGBA> {
  const bmp = await createImageBitmap(file, { imageOrientation: "from-image", colorSpaceConversion: "default" });
  try {
    if (bmp.width * bmp.height > MAX_PIXELS) throw new Error(`画像が大きすぎます(${bmp.width}×${bmp.height})。4000万画素以下にしてください。`);
    const c = document.createElement("canvas");
    c.width = bmp.width;
    c.height = bmp.height;
    const ctx = c.getContext("2d", { willReadFrequently: true })!;
    ctx.drawImage(bmp, 0, 0);
    const id = ctx.getImageData(0, 0, c.width, c.height);
    // 透過は白で埋める(署名はRGBのみを対象にするため)
    const d = id.data;
    for (let i = 0; i < d.length; i += 4) {
      const a = d[i + 3];
      if (a === 255) continue;
      const k = a / 255;
      d[i] = d[i] * k + 255 * (1 - k);
      d[i + 1] = d[i + 1] * k + 255 * (1 - k);
      d[i + 2] = d[i + 2] * k + 255 * (1 - k);
      d[i + 3] = 255;
    }
    return { data: d, width: c.width, height: c.height };
  } finally {
    bmp.close();
  }
}

export function rgbaToCanvas(img: RGBA): HTMLCanvasElement {
  const c = document.createElement("canvas");
  c.width = img.width;
  c.height = img.height;
  c.getContext("2d")!.putImageData(new ImageData(img.data as unknown as Uint8ClampedArray<ArrayBuffer>, img.width, img.height), 0, 0);
  return c;
}

export function canvasToPng(c: HTMLCanvasElement): Promise<Blob> {
  return new Promise((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error("PNG の生成に失敗しました"))), "image/png"));
}

/** 差分(元画像と埋め込み後)を gain 倍して、グレーで表示する画像にする。 */
export function diffImage(a: RGBA, b: RGBA, gain: number): RGBA {
  const o = new Uint8ClampedArray(a.data.length);
  for (let i = 0; i < o.length; i += 4) {
    const d = Math.abs(a.data[i] - b.data[i]) + Math.abs(a.data[i + 1] - b.data[i + 1]) + Math.abs(a.data[i + 2] - b.data[i + 2]);
    const v = (d / 3) * gain;
    o[i] = o[i + 1] = o[i + 2] = v; // 0 を黒、差が大きいほど白
    o[i + 3] = 255;
  }
  return { data: o, width: a.width, height: a.height };
}

export function download(blob: Blob, name: string) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
}
