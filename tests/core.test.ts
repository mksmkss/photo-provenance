import { describe, expect, it } from "vitest";
import { signAndEmbed, verifyImage, generateKeyPair, signerFromPrivateKey, type TrustedKey } from "@/lib/core";
import { clone, colorAdj, copyRect, fillRect, makeImg } from "./helpers";

async function setup() {
  const kp = await generateKeyPair();
  const signer = await signerFromPrivateKey(kp.privateKey, kp.rawPub);
  const trusted: TrustedKey[] = [{ name: "cam", raw: kp.rawPub }];
  const src = makeImg();
  const emb = await signAndEmbed(src, { signer, rawPub: kp.rawPub });
  return { kp, signer, trusted, src, emb, enc: { data: emb.data, width: src.width, height: src.height } };
}

describe("署名つき埋め込み", () => {
  it("無改変は authentic", async () => {
    const { emb, enc, trusted } = await setup();
    console.log("PSNR", emb.psnr.toFixed(1), "rounds", emb.rounds, "B", emb.B, "unprot", emb.unprotected);
    expect(emb.selfCheck).toBe("authentic");
    const v = await verifyImage(enc, { trusted });
    console.log(v.verdict, v.counts);
    expect(v.verdict).toBe("authentic");
  });

  it("色調補正は通る", async () => {
    const { enc, trusted } = await setup();
    for (const [br, ct, sat] of [[20, 1, 1], [0, 1.2, 1], [0, 1, 1.4], [-15, 0.9, 0.8]]) {
      const v = await verifyImage(colorAdj(enc, br, ct, sat), { trusted });
      console.log("color", br, ct, sat, v.verdict, v.counts);
      expect(v.verdict).toBe("authentic");
    }
  });

  it("部分改変は署名が合わず、位置が出る", async () => {
    const { enc, trusted } = await setup();
    const r = [320, 200, 480, 300];
    for (const [name, img] of [
      ["fill", fillRect(enc, r[0], r[1], r[2], r[3], [120, 130, 140])],
      ["copy", copyRect(enc, r[0], r[1], r[2], r[3], 40, 300)],
    ] as const) {
      const v = await verifyImage(img, { trusted });
      let inside = 0, outside = 0;
      for (let by = 0; by < v.nby; by++) for (let bx = 0; bx < v.nbx; bx++) {
        if (v.state[by * v.nbx + bx] !== 1) continue;
        const x0 = bx * v.B, y0 = by * v.B;
        const ov = !(x0 + v.B <= r[0] || x0 >= r[2] || y0 + v.B <= r[1] || y0 >= r[3]);
        if (ov) inside++; else { outside++; console.log('OUT', name, bx, by, v.score[by * v.nbx + bx]); }
      }
      console.log(name, v.verdict, "inside", inside, "outside", outside);
      expect(v.verdict).toBe("sig-invalid");
      expect(inside).toBeGreaterThan(0);
      expect(outside).toBe(0);
    }
  });

  it("鍵を知っていても偽造できない: 別の鍵で署名し直した画像は信頼されない", async () => {
    const { enc, trusted, src } = await setup();
    const atk = await generateKeyPair();
    const atkSigner = await signerFromPrivateKey(atk.privateKey, atk.rawPub);
    // 攻撃者: 改変後の画像に、自分の鍵で署名しなおして埋め込む
    const forged = await signAndEmbed(fillRect(src, 100, 100, 300, 300, [10, 200, 10]), {
      signer: atkSigner, rawPub: atk.rawPub,
    });
    const v = await verifyImage({ data: forged.data, width: enc.width, height: enc.height }, { trusted });
    expect(v.verdict).toBe("unknown-key"); // 正規の鍵(trusted)では検証が成立しない
    // keyId を偽装しても署名は合わない
    const v2 = await verifyImage({ data: forged.data, width: enc.width, height: enc.height }, {
      trusted: [{ name: "cam", raw: atk.rawPub }],
    });
    expect(v2.verdict).toBe("authentic"); // 攻撃者自身の鍵では通る=信頼する鍵を選ぶのは検証者
  });

  it("埋め込みなしは unsigned", async () => {
    const { src, trusted } = await setup();
    const v = await verifyImage(src, { trusted });
    expect(v.verdict).toBe("unsigned");
  });

  it("元の埋め込みノイズを使い回しても通らない(画像をすげ替え)", async () => {
    const { enc, trusted, src } = await setup();
    // 元画像のノイズ成分を取り出して別画像に足す
    const other0 = makeImg(800, 600, 6);
    const other = { ...other0, data: new Uint8ClampedArray(other0.data) };
    for (let y = 0; y < 600; y++) for (let x = 0; x < 800; x++) for (let c = 0; c < 3; c++) other.data[(y * 800 + x) * 4 + c] = other0.data[((599 - y) * 800 + x) * 4 + c];
    const noise = new Int16Array(enc.data.length);
    for (let i = 0; i < noise.length; i++) noise[i] = enc.data[i] - src.data[i];
    const swapped = clone(other);
    for (let i = 0; i < noise.length; i++) if (i % 4 !== 3) swapped.data[i] = other.data[i] + noise[i];
    const v = await verifyImage(swapped, { trusted });
    console.log("swap", v.verdict, v.counts);
    expect(v.verdict === "signed-edited" || v.verdict === "sig-invalid").toBe(true);
  });
});
