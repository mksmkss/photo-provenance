"use client";
import { useMemo, useRef, useState } from "react";
import type { EmbedResult, RGBA } from "@/lib/core";
import { canvasToPng, diffImage, download, fileToRGBA, rgbaToCanvas } from "@/lib/imageio";
import { makeSample } from "@/lib/sample";
import type { StoredKey } from "@/lib/keys";
import { embedInWorker } from "@/lib/worker/client";
import ZoomViewer, { type Layer } from "./ZoomViewer";

interface Props {
  keys: StoredKey[];
  onSendToVerify(img: RGBA, name: string): void;
}

export default function EmbedPanel({ keys, onSendToVerify }: Props) {
  const [src, setSrc] = useState<{ img: RGBA; name: string } | null>(null);
  const [keyId, setKeyId] = useState("");
  const [alpha, setAlpha] = useState(1);
  const [tolerant, setTolerant] = useState(true);
  const [busy, setBusy] = useState<{ stage: string; f: number } | null>(null);
  const [err, setErr] = useState("");
  const [res, setRes] = useState<{ enc: RGBA; info: EmbedResult } | null>(null);
  const [gain, setGain] = useState(30);
  const fileRef = useRef<HTMLInputElement>(null);

  const key = keys.find((k) => k.id === keyId) ?? keys[0];

  const load = async (f: File) => {
    setErr(""); setRes(null);
    try { setSrc({ img: await fileToRGBA(f), name: f.name.replace(/\.[^.]+$/, "") }); }
    catch (e) { setErr(e instanceof Error ? e.message : "画像を読み込めませんでした"); }
  };

  const run = async () => {
    if (!src || !key) return;
    setErr(""); setBusy({ stage: "embed", f: 0 });
    try {
      const info = await embedInWorker(src.img, {
        alpha, tolerant, privateKey: key.privateKey, rawPub: key.rawPub,
        onProgress: (stage, f) => setBusy({ stage, f }),
      });
      setRes({ enc: { data: info.data, width: src.img.width, height: src.img.height }, info });
    } catch (e) {
      setErr(e instanceof Error ? e.message : "埋め込みに失敗しました");
    } finally { setBusy(null); }
  };

  const layers = useMemo<Layer[]>(() => {
    if (!src) return [];
    const l: Layer[] = [{ id: "orig", label: "元の画像", source: rgbaToCanvas(src.img) }];
    if (res) {
      l.push({ id: "enc", label: "署名を埋め込んだ画像", source: rgbaToCanvas(res.enc) });
      l.push({ id: "diff", label: `差分(×${gain})`, source: rgbaToCanvas(diffImage(src.img, res.enc, gain)) });
    }
    return l;
  }, [src, res, gain]);

  const saveName = `${src?.name ?? "photo"}_signed.png`;
  const unprotPct = res ? Math.round((res.info.unprotected / res.info.blocks) * 100) : 0;

  return (
    <div>
      <div className="card">
        <div className="row wrap">
          <input ref={fileRef} type="file" accept="image/*" onChange={(e) => e.target.files?.[0] && load(e.target.files[0])} aria-label="署名する画像を選ぶ" />
          <button type="button" onClick={() => { setRes(null); setSrc({ img: makeSample(), name: "sample" }); }}>サンプル画像を使う</button>
        </div>
        {src && <p className="muted">{src.img.width}×{src.img.height}px({(src.img.width * src.img.height / 1e6).toFixed(1)} メガピクセル)</p>}

        <div className="controls">
          <label>署名に使う鍵
            <select value={key?.id ?? ""} onChange={(e) => setKeyId(e.target.value)} disabled={keys.length === 0}>
              {keys.length === 0 && <option value="">(鍵がありません。下の「鍵の設定」で作ってください)</option>}
              {keys.map((k) => <option key={k.id} value={k.id}>{k.name} ({k.id})</option>)}
            </select>
          </label>
          <label>ノイズの強さ <b>{alpha.toFixed(1)}</b>
            <input type="range" min={0.6} max={2} step={0.1} value={alpha} onChange={(e) => setAlpha(+e.target.value)} />
            <span className="muted">強いほどJPEG圧縮に強いが、ざらつきが増える</span>
          </label>
          <label className="check">
            <input type="checkbox" checked={tolerant} onChange={(e) => setTolerant(e.target.checked)} />
            明るさ・コントラストの調整に強くする(推奨)
            <span className="muted">白飛び・黒つぶしになりそうな部分は保護しない代わりに、編集しても署名が壊れにくくなります</span>
          </label>
        </div>

        <div className="row">
          <button type="button" className="primary" onClick={run} disabled={!src || !key || !!busy}>署名して埋め込む</button>
          {busy && <progress value={busy.f} max={1} aria-label="処理の進み具合" />}
          {busy && <span className="muted">{busy.stage === "embed" ? "ノイズを埋め込み中…" : "署名を確認中…"}</span>}
        </div>
        {err && <p className="err" role="alert">{err}</p>}
      </div>

      {src && (
        <div className="card">
          <ZoomViewer width={src.img.width} height={src.img.height} layers={layers} />
          {res && (
            <>
              <div className="row wrap" style={{ marginTop: 8 }}>
                <label className="check">差分の強調 ×{gain}
                  <input type="range" min={5} max={80} step={5} value={gain} onChange={(e) => setGain(+e.target.value)} />
                </label>
              </div>
              <dl className="facts">
                <div><dt>画質(PSNR)</dt><dd>{res.info.psnr.toFixed(1)} dB<span className="muted">(35dB以上でほぼ気づかない目安)</span></dd></div>
                <div><dt>ブロック</dt><dd>{res.info.B}px 角 × {res.info.blocks} 個</dd></div>
                <div><dt>保護対象外</dt><dd>{res.info.unprotected} 個({unprotPct}%)<span className="muted">白飛び・黒つぶし等。ここは改変を検出できません</span></dd></div>
                <div><dt>ノイズを強めた所</dt><dd>{res.info.boosted} 個<span className="muted">テクスチャが強く読みにくい所だけ自動で強化</span></dd></div>
                <div><dt>署名者</dt><dd><code>{res.info.keyId}</code></dd></div>
                <div><dt>その場の自己検証</dt><dd>{res.info.selfCheck === "authentic" ? "✅ 通りました" : `⚠️ ${res.info.selfCheck}(ノイズを強めて再実行してください)`}</dd></div>
              </dl>
              <div className="row wrap">
                <button type="button" className="primary" onClick={async () => download(await canvasToPng(rgbaToCanvas(res.enc)), saveName)}>PNGで保存</button>
                <button type="button" onClick={() => onSendToVerify(res.enc, saveName)}>この画像を②の検証に送る</button>
              </div>
              <p className="muted">
                保存しなくても、上のビューアで拡大して確認できます。配布するときは<b>PNG</b>で。JPEGへの再保存・SNS投稿・リサイズ・トリミングをすると、署名が読めなくなることがあります。
              </p>
            </>
          )}
        </div>
      )}
    </div>
  );
}
