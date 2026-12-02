import { it, expect } from "vitest";
import { generateKeyPair, signerFromPrivateKey, signAndEmbed, verifyImage } from "@/lib/core";
import { makeImg } from "./helpers";
it("stability over many signatures", async () => {
  const src = makeImg(); let bad = 0, ps = 0;
  for (let t = 0; t < 15; t++) {
    const kp = await generateKeyPair(); const signer = await signerFromPrivateKey(kp.privateKey, kp.rawPub);
    const emb = await signAndEmbed(src, { signer, rawPub: kp.rawPub }); ps += emb.psnr;
    const v = await verifyImage({ data: emb.data, width: 800, height: 600 }, { trusted: [{ name: "x", raw: kp.rawPub }] });
    if (v.verdict !== "authentic") { bad++; console.log("BAD", t, v.verdict, v.counts); }
  }
  console.log("RESULT bad", bad, "avg psnr", (ps / 15).toFixed(1));
  expect(bad).toBe(0);
});
