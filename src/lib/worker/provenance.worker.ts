/// <reference lib="webworker" />
import { signAndEmbed, signerFromPrivateKey, verifyImage, type EmbedResult, type TrustedKey, type VerifyResult } from "../core";

export type WorkerRequest =
  | { id: number; kind: "embed"; width: number; height: number; data: ArrayBuffer; alpha: number; tolerant: boolean; privateKey: CryptoKey; rawPub: Uint8Array }
  | { id: number; kind: "verify"; width: number; height: number; data: ArrayBuffer; trusted: TrustedKey[] };

export type WorkerResponse =
  | { id: number; kind: "progress"; stage: string; f: number }
  | { id: number; kind: "embed-done"; result: EmbedResult }
  | { id: number; kind: "verify-done"; result: VerifyResult }
  | { id: number; kind: "error"; message: string };

const ctx = self as unknown as DedicatedWorkerGlobalScope;
const post = (m: WorkerResponse, transfer: Transferable[] = []) => ctx.postMessage(m, transfer);

ctx.onmessage = async (ev: MessageEvent<WorkerRequest>) => {
  const req = ev.data;
  let last = 0;
  const onProgress = (stage: string, f: number) => {
    const now = performance.now();
    if (now - last < 50 && f < 1) return;
    last = now;
    post({ id: req.id, kind: "progress", stage, f });
  };
  try {
    const img = { data: new Uint8ClampedArray(req.data), width: req.width, height: req.height };
    if (req.kind === "embed") {
      const signer = await signerFromPrivateKey(req.privateKey, req.rawPub);
      const result = await signAndEmbed(img, { signer, rawPub: req.rawPub, alpha: req.alpha, tolerant: req.tolerant, onProgress });
      post({ id: req.id, kind: "embed-done", result }, [result.data.buffer]);
    } else {
      const result = await verifyImage(img, { trusted: req.trusted, onProgress });
      post({ id: req.id, kind: "verify-done", result });
    }
  } catch (e) {
    post({ id: req.id, kind: "error", message: e instanceof Error ? e.message : String(e) });
  }
};
