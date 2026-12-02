import type { EmbedResult, RGBA, TrustedKey, VerifyResult } from "../core";
import type { WorkerRequest, WorkerResponse } from "./provenance.worker";

let worker: Worker | null = null;
let seq = 0;
const pending = new Map<number, { resolve: (v: any) => void; reject: (e: Error) => void; onProgress?: (stage: string, f: number) => void }>();

function getWorker(): Worker {
  if (worker) return worker;
  worker = new Worker(new URL("./provenance.worker.ts", import.meta.url), { type: "module" });
  worker.onmessage = (ev: MessageEvent<WorkerResponse>) => {
    const m = ev.data, p = pending.get(m.id);
    if (!p) return;
    if (m.kind === "progress") return p.onProgress?.(m.stage, m.f);
    pending.delete(m.id);
    if (m.kind === "error") p.reject(new Error(m.message));
    else p.resolve(m.result);
  };
  worker.onerror = (e) => {
    for (const p of pending.values()) p.reject(new Error(e.message || "ワーカーでエラーが発生しました"));
    pending.clear();
    worker = null;
  };
  return worker;
}

type Req = WorkerRequest extends infer R ? (R extends { id: number } ? Omit<R, "id"> : never) : never;
function call<T>(req: Req, transfer: Transferable[], onProgress?: (s: string, f: number) => void): Promise<T> {
  const id = ++seq;
  return new Promise<T>((resolve, reject) => {
    pending.set(id, { resolve, reject, onProgress });
    getWorker().postMessage({ ...req, id }, transfer);
  });
}

// 画像データはコピーして渡す(呼び出し側の画像は壊さない)。
export function embedInWorker(
  img: RGBA,
  o: { alpha: number; tolerant: boolean; privateKey: CryptoKey; rawPub: Uint8Array; onProgress?: (s: string, f: number) => void },
): Promise<EmbedResult> {
  const copy = img.data.slice().buffer;
  return call<EmbedResult>(
    { kind: "embed", width: img.width, height: img.height, data: copy, alpha: o.alpha, tolerant: o.tolerant, privateKey: o.privateKey, rawPub: o.rawPub },
    [copy], o.onProgress,
  );
}

export function verifyInWorker(img: RGBA, trusted: TrustedKey[], onProgress?: (s: string, f: number) => void): Promise<VerifyResult> {
  const copy = img.data.slice().buffer;
  return call<VerifyResult>({ kind: "verify", width: img.width, height: img.height, data: copy, trusted }, [copy], onProgress);
}
