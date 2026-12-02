// 実写画像での評価。PHOTOS=a.png,b.png のように指定したときだけ動く(画像はリポジトリに含めない)。
import { describe, it, expect } from "vitest";
import fs from "node:fs";
import { PNG } from "pngjs";
import jpeg from "jpeg-js";
import { signAndEmbed, verifyImage, generateKeyPair, signerFromPrivateKey, type RGBA } from "@/lib/core";
import { colorAdj, fillRect } from "./helpers";

const files = (process.env.PHOTOS ?? "").split(",").filter(Boolean);
const readPng = (f: string): RGBA => {
  const p = PNG.sync.read(fs.readFileSync(f));
  return { data: new Uint8ClampedArray(p.data), width: p.width, height: p.height };
};
function viaJpeg(i: RGBA, q: number): RGBA {
  const enc = jpeg.encode({ data: Buffer.from(i.data), width: i.width, height: i.height }, q);
  const d = jpeg.decode(enc.data, { useTArray: true });
  return { data: new Uint8ClampedArray(d.data), width: d.width, height: d.height };
}

describe.skipIf(files.length === 0)("実写画像", () => {
  for (const f of files) {
    it(f.split("/").pop()!, async () => {
      const kp = await generateKeyPair();
      const signer = await signerFromPrivateKey(kp.privateKey, kp.rawPub);
      const trusted = [{ name: "cam", raw: kp.rawPub }];
      const src = readPng(f);
      const alpha = Number(process.env.ALPHA ?? 1);
      const t0 = Date.now();
      const emb = await signAndEmbed(src, { signer, rawPub: kp.rawPub, alpha });
      const t1 = Date.now();
      const enc: RGBA = { data: emb.data, width: src.width, height: src.height };
      const rows: string[] = [];
      const run = async (name: string, img: RGBA) => {
        const v = await verifyImage(img, { trusted });
        rows.push(`${name.padEnd(18)} ${v.verdict.padEnd(14)} flagged ${v.counts.flagged}/${v.counts.total} unprot ${v.counts.unprotected} corr ${v.counts.corrected} unc ${v.counts.uncorrectable}`);
        return v;
      };
      const v0 = await run("無改変", enc);
      await run("明るさ+20", colorAdj(enc, 20, 1, 1));
      await run("コントラスト1.2", colorAdj(enc, 0, 1.2, 1));
      await run("彩度1.4", colorAdj(enc, 0, 1, 1.4));
      const w = src.width, h = src.height;
      await run("塗りつぶし(1/6幅)", fillRect(enc, w / 3 | 0, h / 3 | 0, (w / 3 | 0) + (w / 6 | 0), (h / 3 | 0) + (h / 6 | 0), [120, 130, 140]));
      for (const q of [95, 90, 85, 80]) await run(`JPEG q${q}`, viaJpeg(enc, q));
      console.log(`\n== ${f.split("/").pop()} ${w}x${h} B=${emb.B} α=${alpha} PSNR ${emb.psnr.toFixed(1)}dB boosted ${emb.boosted}/${emb.blocks} unprot ${emb.unprotected} rounds ${emb.rounds} self=${emb.selfCheck} 埋め込み ${(t1 - t0) / 1000}s\n` + rows.join("\n"));
      expect(emb.selfCheck).toBe("authentic");
      expect(v0.verdict).toBe("authentic");
    });
  }
});
