"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { RGBA, TrustedKey, VerifyResult } from "@/lib/core";
import { applyOps, NO_COLOR, type ColorAdj, type EditOp, type Rect } from "@/lib/edits";
import { fileToRGBA, rgbaToCanvas } from "@/lib/imageio";
import { verifyInWorker } from "@/lib/worker/client";
import VerdictCard from "./VerdictCard";
import ZoomViewer, { type Layer } from "./ZoomViewer";

interface Props {
  trusted: TrustedKey[];
  incoming: { img: RGBA; name: string; seq: number } | null;
}

type Tool = "fill" | "blur" | "copy";

export default function VerifyPanel({ trusted, incoming }: Props) {
  const [base, setBase] = useState<{ img: RGBA; name: string } | null>(null);
  const [ops, setOps] = useState<EditOp[]>([]);
  const [color, setColor] = useState<ColorAdj>(NO_COLOR);
  const [tool, setTool] = useState<Tool>("fill");
  const [pick, setPick] = useState(false);
  const [res, setRes] = useState<VerifyResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [showMap, setShowMap] = useState(true);
  const [showGrid, setShowGrid] = useState(false);
  const [hover, setHover] = useState<{ x: number; y: number } | null>(null);
  const runId = useRef(0);

  useEffect(() => {
    if (incoming) { setBase({ img: incoming.img, name: incoming.name }); setOps([]); setColor(NO_COLOR); setRes(null); }
  }, [incoming]);

  const target = useMemo(() => (base ? applyOps(base.img, ops, color) : null), [base, ops, color]);
  const edited = ops.length > 0 || color.br !== 0 || color.ct !== 1 || color.sat !== 1;

  const verify = useCallback(async (img: RGBA) => {
    const id = ++runId.current;
    setBusy(true); setErr("");
    try {
      const r = await verifyInWorker(img, trusted);
      if (id === runId.current) setRes(r);
    } catch (e) {
      if (id === runId.current) setErr(e instanceof Error ? e.message : "検証に失敗しました");
    } finally { if (id === runId.current) setBusy(false); }
  }, [trusted]);

  // 画像・編集・登録鍵が変わったら自動で検証(スライダー操作中の連打を避けて少し待つ)
  useEffect(() => {
    if (!target) return;
    const h = setTimeout(() => verify(target), 350);
    return () => clearTimeout(h);
  }, [target, verify]);

  const load = async (f: File) => {
    setErr("");
    try { setBase({ img: await fileToRGBA(f), name: f.name }); setOps([]); setColor(NO_COLOR); setRes(null); }
    catch (e) { setErr(e instanceof Error ? e.message : "画像を読み込めませんでした"); }
  };

  const addOp = (rect: Rect) => {
    if (!base) return;
    const rw = rect.x1 - rect.x0, rh = rect.y1 - rect.y0, W = base.img.width, H = base.img.height;
    const sx = rect.x0 + rw * 1.6 + rw > W ? Math.max(0, rect.x0 - rw * 1.6) : rect.x0 + rw * 1.6;
    const sy = Math.max(0, Math.min(H - rh, rect.y0));
    setOps((o) => [...o, tool === "copy" ? { type: "copy", rect, sx, sy } : { type: tool, rect }]);
  };
  const randomOp = () => {
    if (!base) return;
    const W = base.img.width, H = base.img.height, rw = Math.round(W / 5), rh = Math.round(H / 6);
    const x0 = Math.round(W * 0.15 + Math.random() * (W * 0.6)), y0 = Math.round(H * 0.15 + Math.random() * (H * 0.6));
    addOp({ x0, y0, x1: Math.min(W, x0 + rw), y1: Math.min(H, y0 + rh) });
  };

  const layers = useMemo<Layer[]>(() => {
    if (!base || !target) return [];
    const l: Layer[] = [{ id: "target", label: edited ? "検証する画像(編集後)" : "検証する画像", source: rgbaToCanvas(target) }];
    if (edited) l.push({ id: "base", label: "読み込んだ画像", source: rgbaToCanvas(base.img) });
    return l;
  }, [base, target, edited]);

  const overlay = useCallback((ctx: CanvasRenderingContext2D, scale: number) => {
    if (!res || res.state.length === 0) return;
    const B = res.B;
    if (showMap) {
      for (let by = 0; by < res.nby; by++) for (let bx = 0; bx < res.nbx; bx++) {
        const s = res.state[by * res.nbx + bx];
        if (s === 0) continue;
        ctx.fillStyle = s === 1 ? "rgba(255,40,40,.42)" : "rgba(130,130,140,.38)";
        ctx.fillRect(bx * B, by * B, B, B);
        if (s === 1) { ctx.strokeStyle = "rgba(255,255,255,.9)"; ctx.lineWidth = 1.5 / scale; ctx.strokeRect(bx * B + 0.5 / scale, by * B + 0.5 / scale, B - 1 / scale, B - 1 / scale); }
      }
    }
    if (showGrid) {
      ctx.strokeStyle = "rgba(255,255,255,.35)"; ctx.lineWidth = 1 / scale; ctx.beginPath();
      for (let x = 0; x <= res.nbx; x++) { ctx.moveTo(x * B, 0); ctx.lineTo(x * B, res.nby * B); }
      for (let y = 0; y <= res.nby; y++) { ctx.moveTo(0, y * B); ctx.lineTo(res.nbx * B, y * B); }
      ctx.stroke();
    }
  }, [res, showMap, showGrid]);

  const hoverInfo = (() => {
    if (!hover || !res || !res.nbx) return "";
    const bx = Math.floor(hover.x / res.B), by = Math.floor(hover.y / res.B);
    if (bx >= res.nbx || by >= res.nby) return `(${hover.x}, ${hover.y}) 格子の外(右端・下端の端数)`;
    const i = by * res.nbx + bx;
    const st = ["一致", "改変の疑い", "保護対象外"][res.state[i]];
    return `(${hover.x}, ${hover.y}) ブロック ${bx},${by}: ${st}${res.state[i] === 1 ? `(不一致 ${(res.score[i] * 100).toFixed(0)}%)` : ""}`;
  })();

  return (
    <div>
      <div className="card">
        <div className="row wrap">
          <input type="file" accept="image/*" onChange={(e) => e.target.files?.[0] && load(e.target.files[0])} aria-label="検証する画像を選ぶ" />
          <span className="muted">②で作った画像は「③の検証に送る」で渡せます。他の人から受け取った PNG もここで確認できます。</span>
        </div>
        {err && <p className="err" role="alert">{err}</p>}
      </div>

      {base && target && (
        <>
          <div className="card">
            {busy && !res && <p className="muted">検証中…</p>}
            {res && <VerdictCard r={res} />}
            {busy && res && <p className="muted">再検証中…</p>}
          </div>

          <div className="card">
            <ZoomViewer
              width={target.width} height={target.height} layers={layers}
              overlay={overlay} overlayKey={res ? `${showMap}${showGrid}${res.counts.flagged}${res.state.length}${edited}` : undefined}
              selectable={pick} onSelect={addOp} onHover={setHover} height_px={520}
            />
            <div className="row wrap" style={{ marginTop: 6 }}>
              <label className="check"><input type="checkbox" checked={showMap} onChange={(e) => setShowMap(e.target.checked)} />検証マップを重ねる</label>
              <label className="check"><input type="checkbox" checked={showGrid} onChange={(e) => setShowGrid(e.target.checked)} />ブロックの格子</label>
              <span className="legend"><i className="sw red" />改変の疑い <i className="sw grey" />保護対象外</span>
              <span className="muted mono">{hoverInfo}</span>
            </div>
          </div>

          <details className="card" open>
            <summary><b>疑似編集で試す</b>(検証の挙動を確かめるための編集。元のファイルは変わりません)</summary>
            <div className="controls">
              <div className="seg" role="radiogroup" aria-label="編集の種類">
                {([["fill", "塗りつぶし"], ["blur", "ぼかし"], ["copy", "コピー貼付"]] as const).map(([k, l]) => (
                  <button key={k} type="button" role="radio" aria-checked={tool === k} className={tool === k ? "on" : ""} onClick={() => setTool(k)}>{l}</button>
                ))}
              </div>
              <div className="row wrap">
                <button type="button" onClick={randomOp}>ランダムな位置に適用</button>
                <label className="check"><input type="checkbox" checked={pick} onChange={(e) => setPick(e.target.checked)} />画像上のドラッグで範囲を指定して適用</label>
              </div>
              <label>明るさ <b>{color.br}</b><input type="range" min={-60} max={60} step={1} value={color.br} onChange={(e) => setColor({ ...color, br: +e.target.value })} /></label>
              <label>コントラスト <b>{color.ct.toFixed(2)}</b><input type="range" min={0.6} max={1.6} step={0.02} value={color.ct} onChange={(e) => setColor({ ...color, ct: +e.target.value })} /></label>
              <label>彩度 <b>{color.sat.toFixed(2)}</b><input type="range" min={0} max={2} step={0.02} value={color.sat} onChange={(e) => setColor({ ...color, sat: +e.target.value })} /></label>
              <div className="row">
                <button type="button" onClick={() => { setOps([]); setColor(NO_COLOR); }} disabled={!edited}>編集をすべて戻す</button>
                <span className="muted">{ops.length} 件の部分編集</span>
              </div>
            </div>
          </details>
        </>
      )}
    </div>
  );
}
