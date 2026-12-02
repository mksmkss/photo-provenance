"use client";
import { useCallback, useEffect, useImperativeHandle, useRef, useState, type Ref } from "react";

export interface Layer {
  id: string;
  label: string;
  source: CanvasImageSource;
}
export interface Rect { x0: number; y0: number; x1: number; y1: number }
export interface ViewHandle { fit(): void; zoomTo(scale: number): void }

interface Props {
  width: number; // 画像のピクセル寸法
  height: number;
  layers: Layer[];
  /** 画像座標系で描く重ね表示。scale は画面1pxあたりの画像px の逆数(拡大率) */
  overlay?: (ctx: CanvasRenderingContext2D, scale: number) => void;
  overlayKey?: unknown; // 変わると再描画
  selectable?: boolean; // ドラッグで範囲選択(パンは右ドラッグ/ホイール)
  onSelect?: (r: Rect) => void;
  onHover?: (p: { x: number; y: number } | null) => void;
  height_px?: number;
  handleRef?: Ref<ViewHandle>;
}

interface T { s: number; tx: number; ty: number }
const MAX_SCALE = 64;

export default function ZoomViewer(p: Props) {
  const wrap = useRef<HTMLDivElement>(null);
  const cv = useRef<HTMLCanvasElement>(null);
  const t = useRef<T>({ s: 1, tx: 0, ty: 0 });
  const size = useRef({ w: 0, h: 0, dpr: 1 });
  const [active, setActive] = useState(p.layers[0]?.id ?? "");
  const [mode, setMode] = useState<"single" | "side">("single");
  const [cmpB, setCmpB] = useState("");
  const [hud, setHud] = useState({ s: 1 });
  const sel = useRef<Rect | null>(null);
  const raf = useRef(0);
  const props = useRef(p);
  props.current = p;
  // 右側は、左側と違う画像でなければならない(同じ・存在しない場合は、別の最初の画像にする)
  const rightId = (p.layers.find((l) => l.id === cmpB && l.id !== active) ?? p.layers.find((l) => l.id !== active))?.id ?? "";
  const state = useRef({ active, mode, cmpB: rightId });
  state.current = { active, mode, cmpB: rightId };
  // 1枚ぶんの表示幅(横並びのときは半分)
  const paneW = () => (state.current.mode === "side" ? size.current.w / 2 : size.current.w);

  // レイヤー構成が変わったら、存在しない選択を直す
  useEffect(() => {
    if (!p.layers.some((l) => l.id === active)) setActive(p.layers[0]?.id ?? "");
    if (!p.layers.some((l) => l.id === cmpB)) setCmpB(p.layers[1]?.id ?? p.layers[0]?.id ?? "");
  }, [p.layers, active, cmpB]);

  const draw = useCallback(() => {
    raf.current = 0;
    const c = cv.current;
    if (!c) return;
    const { w, h, dpr } = size.current;
    if (!w || !h) return;
    const ctx = c.getContext("2d")!;
    const pr = props.current, { s, tx, ty } = t.current, st = state.current;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, c.width, c.height);
    ctx.fillStyle = "#1b1d21";
    ctx.fillRect(0, 0, c.width, c.height);
    ctx.imageSmoothingEnabled = s < 1.5;
    ctx.imageSmoothingQuality = "high";
    const la = pr.layers.find((l) => l.id === st.active) ?? pr.layers[0];
    const lb = pr.layers.find((l) => l.id === st.cmpB);
    const side = st.mode === "side" && !!lb && lb !== la;
    const panes = side ? [la, lb!] : [la];
    const pw = side ? w / 2 : w;
    panes.forEach((layer, i) => {
      const ox = i * pw;
      ctx.save();
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.beginPath(); ctx.rect(ox, 0, pw, h); ctx.clip();
      ctx.setTransform(dpr * s, 0, 0, dpr * s, dpr * (tx + ox), dpr * ty);
      if (layer) ctx.drawImage(layer.source, 0, 0, pr.width, pr.height);
      pr.overlay?.(ctx, s);
      if (sel.current) {
        const r = sel.current;
        ctx.lineWidth = 2 / s;
        ctx.strokeStyle = "#ffd400"; ctx.fillStyle = "rgba(255,212,0,.18)";
        ctx.fillRect(r.x0, r.y0, r.x1 - r.x0, r.y1 - r.y0);
        ctx.strokeRect(r.x0, r.y0, r.x1 - r.x0, r.y1 - r.y0);
      }
      ctx.restore();
      if (side) {
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        ctx.font = "bold 13px system-ui"; ctx.textAlign = "left"; ctx.textBaseline = "top";
        const label = layer?.label ?? "";
        const tw = ctx.measureText(label).width;
        ctx.fillStyle = "rgba(0,0,0,.6)"; ctx.fillRect(ox + 8, 8, tw + 12, 22);
        ctx.fillStyle = "#fff"; ctx.fillText(label, ox + 14, 12);
      }
    });
    if (side) {
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.fillStyle = "#fff"; ctx.fillRect(pw - 1, 0, 2, h);
    }
  }, []);

  const redraw = useCallback(() => {
    if (!raf.current) raf.current = requestAnimationFrame(draw);
  }, [draw]);

  const fit = useCallback(() => {
    const { h } = size.current, w = paneW();
    if (!w || !h) return;
    const s = Math.min(w / props.current.width, h / props.current.height);
    t.current = { s, tx: (w - props.current.width * s) / 2, ty: (h - props.current.height * s) / 2 };
    setHud({ s });
    redraw();
  }, [redraw]);

  const zoomAt = useCallback((px: number, py: number, ns: number) => {
    const { s, tx, ty } = t.current;
    const minS = Math.min(paneW() / props.current.width, size.current.h / props.current.height) * 0.5;
    ns = Math.max(minS, Math.min(MAX_SCALE, ns));
    t.current = { s: ns, tx: px - ((px - tx) / s) * ns, ty: py - ((py - ty) / s) * ns };
    setHud({ s: ns });
    redraw();
  }, [redraw]);

  useImperativeHandle(p.handleRef, () => ({
    fit,
    zoomTo: (sc) => zoomAt(paneW() / 2, size.current.h / 2, sc),
  }), [fit, zoomAt]);

  // サイズ監視
  useEffect(() => {
    const el = wrap.current!, c = cv.current!;
    const ro = new ResizeObserver(() => {
      const dpr = window.devicePixelRatio || 1, w = el.clientWidth, h = el.clientHeight;
      const first = size.current.w === 0;
      size.current = { w, h, dpr };
      c.width = Math.round(w * dpr); c.height = Math.round(h * dpr);
      if (first) fit(); else redraw();
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [fit, redraw]);

  // 画像寸法が変わったらフィット
  useEffect(() => { fit(); }, [p.width, p.height, fit]);
  useEffect(() => { fit(); }, [mode, fit]);
  useEffect(() => { redraw(); }, [p.layers, p.overlayKey, active, mode, rightId, redraw]);

  // ポインタ操作
  useEffect(() => {
    const c = cv.current!;
    const ptrs = new Map<number, { x: number; y: number }>();
    let drag: null | { kind: "pan" | "select"; lx: number; ly: number; x0?: number; y0?: number } = null;
    let pinch = 0;
    const local = (e: PointerEvent | WheelEvent) => {
      const r = c.getBoundingClientRect();
      const x = e.clientX - r.left, pw = paneW();
      return { x: x >= pw && state.current.mode === "side" ? x - pw : x, y: e.clientY - r.top };
    };
    const toImg = (x: number, y: number) => ({ x: (x - t.current.tx) / t.current.s, y: (y - t.current.ty) / t.current.s });

    const down = (e: PointerEvent) => {
      c.setPointerCapture(e.pointerId);
      const pt = local(e);
      ptrs.set(e.pointerId, pt);
      if (ptrs.size === 2) {
        const [a, b] = [...ptrs.values()];
        pinch = Math.hypot(a.x - b.x, a.y - b.y); drag = null; return;
      }
      if (props.current.selectable && e.button === 0 && !e.shiftKey) {
        const i = toImg(pt.x, pt.y);
        drag = { kind: "select", lx: pt.x, ly: pt.y, x0: i.x, y0: i.y };
        sel.current = { x0: i.x, y0: i.y, x1: i.x, y1: i.y };
      } else drag = { kind: "pan", lx: pt.x, ly: pt.y };
    };
    const move = (e: PointerEvent) => {
      const pt = local(e);
      if (!ptrs.has(e.pointerId)) {
        const i = toImg(pt.x, pt.y);
        const inside = i.x >= 0 && i.y >= 0 && i.x < props.current.width && i.y < props.current.height;
        props.current.onHover?.(inside ? { x: Math.floor(i.x), y: Math.floor(i.y) } : null);
        return;
      }
      ptrs.set(e.pointerId, pt);
      if (ptrs.size === 2) {
        const [a, b] = [...ptrs.values()];
        const d = Math.hypot(a.x - b.x, a.y - b.y);
        if (pinch > 0) zoomAt((a.x + b.x) / 2, (a.y + b.y) / 2, t.current.s * (d / pinch));
        pinch = d; return;
      }
      if (!drag) return;
      if (drag.kind === "pan") {
        t.current.tx += pt.x - drag.lx; t.current.ty += pt.y - drag.ly; redraw();
      } else {
        const i = toImg(pt.x, pt.y);
        sel.current = { x0: Math.min(drag.x0!, i.x), y0: Math.min(drag.y0!, i.y), x1: Math.max(drag.x0!, i.x), y1: Math.max(drag.y0!, i.y) };
        redraw();
      }
      drag.lx = pt.x; drag.ly = pt.y;
    };
    const up = (e: PointerEvent) => {
      ptrs.delete(e.pointerId);
      if (ptrs.size < 2) pinch = 0;
      if (drag?.kind === "select" && sel.current) {
        const r = sel.current; sel.current = null;
        if (r.x1 - r.x0 > 2 && r.y1 - r.y0 > 2) props.current.onSelect?.(r);
        redraw();
      }
      if (ptrs.size === 0) drag = null;
    };
    const wheel = (e: WheelEvent) => {
      e.preventDefault();
      const pt = local(e);
      zoomAt(pt.x, pt.y, t.current.s * Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0015)));
    };
    const dbl = (e: MouseEvent) => {
      const r = c.getBoundingClientRect();
      const raw = e.clientX - r.left, pw = paneW();
      const x = state.current.mode === "side" && raw >= pw ? raw - pw : raw, y = e.clientY - r.top;
      zoomAt(x, y, t.current.s < 3 ? 4 : 1);
    };
    const leave = () => props.current.onHover?.(null);
    c.addEventListener("pointerdown", down); c.addEventListener("pointermove", move);
    c.addEventListener("pointerup", up); c.addEventListener("pointercancel", up);
    c.addEventListener("wheel", wheel, { passive: false }); c.addEventListener("dblclick", dbl);
    c.addEventListener("pointerleave", leave);
    return () => {
      c.removeEventListener("pointerdown", down); c.removeEventListener("pointermove", move);
      c.removeEventListener("pointerup", up); c.removeEventListener("pointercancel", up);
      c.removeEventListener("wheel", wheel); c.removeEventListener("dblclick", dbl);
      c.removeEventListener("pointerleave", leave);
    };
  }, [zoomAt, redraw]);

  const zoomBtn = (f: number) => zoomAt(paneW() / 2, size.current.h / 2, t.current.s * f);

  return (
    <div className="viewer">
      <div className="viewer-bar">
        <div className="seg" role="tablist" aria-label="表示する画像">
          {p.layers.map((l) => (
            <button key={l.id} type="button" role="tab" aria-selected={active === l.id} className={active === l.id ? "on" : ""} onClick={() => setActive(l.id)}>{l.label}</button>
          ))}
        </div>
        {p.layers.length > 1 && (
          <label className="check">
            <input type="checkbox" checked={mode === "side"} onChange={(e) => setMode(e.target.checked ? "side" : "single")} />
            横並び比較
          </label>
        )}
        {mode === "side" && (
          <label className="check">
            右側:
            <select value={rightId} onChange={(e) => setCmpB(e.target.value)}>
              {p.layers.filter((l) => l.id !== active).map((l) => <option key={l.id} value={l.id}>{l.label}</option>)}
            </select>
          </label>
        )}
        <span className="grow" />
        <div className="zoombtns">
          <button type="button" onClick={() => zoomBtn(1 / 1.5)} aria-label="縮小">−</button>
          <span className="zoomval" aria-live="polite">{Math.round(hud.s * 100)}%</span>
          <button type="button" onClick={() => zoomBtn(1.5)} aria-label="拡大">＋</button>
          <button type="button" onClick={() => zoomAt(paneW() / 2, size.current.h / 2, 1)}>100%</button>
          <button type="button" onClick={() => zoomAt(paneW() / 2, size.current.h / 2, 4)}>400%</button>
          <button type="button" onClick={fit}>全体</button>
        </div>
      </div>
      <div className="viewer-stage" ref={wrap} style={{ height: p.height_px ?? 460 }}>
        <canvas ref={cv} style={{ width: "100%", height: "100%", touchAction: "none", cursor: p.selectable ? "crosshair" : "grab" }} />
      </div>
      <p className="hint">ホイール/ピンチで拡大縮小、ドラッグで移動(横並びのときは左右が連動)、ダブルクリックで 400% ⇄ 100%。{p.selectable ? "範囲選択モード中: ドラッグで範囲を選び、Shift+ドラッグで移動。" : ""}</p>
    </div>
  );
}
