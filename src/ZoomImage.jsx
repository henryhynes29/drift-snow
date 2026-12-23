// A picture you can tap to open full screen, then pinch, drag or double-tap to zoom.
// Used for the customer's driveway outline on the driver's screens.
import React, { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { C, FB } from "./theme.js";
import Icon from "./Icon.jsx";

const MAX = 5;
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

export default function ZoomImage({ src, alt, onError, fill, caption, status }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} aria-label={`${alt}. Tap to enlarge`}
        style={{ display: "block", position: "relative", width: "100%", height: fill ? "100%" : "auto", padding: 0, margin: 0,
          border: "none", background: "none", cursor: "zoom-in", touchAction: "manipulation", WebkitTapHighlightColor: "transparent" }}>
        <img src={src} alt="" onError={onError} style={{ display: "block", width: "100%", height: fill ? "100%" : "auto", objectFit: "cover" }} />
        <span style={{ position: "absolute", right: 10, bottom: 10, padding: "7px 11px", borderRadius: 10,
          background: "rgba(0,0,0,.68)", color: "#fff", font: `600 13px ${FB}` }}>Tap to enlarge</span>
      </button>
      {open && <Viewer src={src} alt={alt} caption={caption} status={status} onClose={() => setOpen(false)} />}
    </>
  );
}

function Viewer({ src, alt, caption, status, onClose }) {
  const box = useRef(null), img = useRef(null), closeBtn = useRef(null);
  const view = useRef({ s: 1, x: 0, y: 0 });
  const pts = useRef(new Map());
  const tap = useRef({ t: 0, x: 0, y: 0, moved: false });

  const apply = (s, x, y) => {
    s = clamp(s, 1, MAX);
    const b = box.current, i = img.current;
    if (!b || !i) return;
    // Never let the picture be dragged off the screen.
    const k = Math.min(b.clientWidth / (i.naturalWidth || 4), b.clientHeight / (i.naturalHeight || 3));
    const mx = Math.max(0, ((i.naturalWidth || 4) * k * s - b.clientWidth) / 2);
    const my = Math.max(0, ((i.naturalHeight || 3) * k * s - b.clientHeight) / 2);
    view.current = { s, x: clamp(x, -mx, mx), y: clamp(y, -my, my) };
    i.style.transform = `translate(${view.current.x}px, ${view.current.y}px) scale(${s})`;
  };
  // Zoom while keeping the point under the finger where it is.
  const zoomAt = (s2, cx, cy) => {
    const r = box.current.getBoundingClientRect();
    const px = cx - r.left - r.width / 2, py = cy - r.top - r.height / 2;
    const { s, x, y } = view.current, k = clamp(s2, 1, MAX) / s;
    apply(s2, px - (px - x) * k, py - (py - y) * k);
  };

  useEffect(() => {
    const before = document.activeElement;
    closeBtn.current?.focus({ preventScroll: true });
    const key = (e) => { if (e.key === "Escape") onClose(); };
    const wheel = (e) => { e.preventDefault(); zoomAt(view.current.s * Math.exp(-e.deltaY * 0.002), e.clientX, e.clientY); };
    const stop = (e) => e.preventDefault(); // iOS: keep the page itself from zooming
    const fit = () => apply(1, 0, 0);
    const el = box.current;
    window.addEventListener("keydown", key);
    window.addEventListener("resize", fit);
    el.addEventListener("wheel", wheel, { passive: false });
    el.addEventListener("gesturestart", stop, { passive: false });
    return () => {
      window.removeEventListener("keydown", key);
      window.removeEventListener("resize", fit);
      el.removeEventListener("wheel", wheel);
      el.removeEventListener("gesturestart", stop);
      before?.focus?.({ preventScroll: true });
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const down = (e) => {
    e.currentTarget.setPointerCapture?.(e.pointerId);
    pts.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pts.current.size === 1) tap.current = { ...tap.current, sx: e.clientX, sy: e.clientY, moved: false };
    else tap.current.moved = true;
  };
  const move = (e) => {
    const old = pts.current.get(e.pointerId);
    if (!old) return;
    const now = { x: e.clientX, y: e.clientY };
    if (Math.hypot(now.x - tap.current.sx, now.y - tap.current.sy) > 10) tap.current.moved = true;
    if (pts.current.size === 1) {
      const v = view.current;
      apply(v.s, v.x + now.x - old.x, v.y + now.y - old.y);
    } else if (pts.current.size === 2) {
      const other = [...pts.current].find(([id]) => id !== e.pointerId)[1];
      const d0 = Math.hypot(old.x - other.x, old.y - other.y) || 1;
      const d1 = Math.hypot(now.x - other.x, now.y - other.y);
      zoomAt(view.current.s * (d1 / d0), (now.x + other.x) / 2, (now.y + other.y) / 2);
      apply(view.current.s, view.current.x + (now.x - old.x) / 2, view.current.y + (now.y - old.y) / 2);
    }
    pts.current.set(e.pointerId, now);
  };
  const up = (e) => {
    const had = pts.current.delete(e.pointerId);
    if (!had || pts.current.size || tap.current.moved || e.type === "pointercancel") return;
    const t = tap.current, at = Date.now();
    if (at - t.t < 320 && Math.hypot(e.clientX - t.x, e.clientY - t.y) < 40) {
      if (view.current.s > 1.05) apply(1, 0, 0); else zoomAt(2.5, e.clientX, e.clientY);
      t.t = 0;
    } else { t.t = at; t.x = e.clientX; t.y = e.clientY; }
  };

  return createPortal(
    <div role="dialog" aria-modal="true" aria-label={alt} style={{ position: "fixed", inset: 0, zIndex: 90, background: "#0b0f0e", color: "#fff",
      display: "flex", flexDirection: "column", overscrollBehavior: "contain",
      padding: "env(safe-area-inset-top) 0 env(safe-area-inset-bottom)" }}>
      <div style={{ flex: "none", display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, padding: "12px 16px" }}>
        <span style={{ font: `600 15px ${FB}` }}>{status || "Property map"}</span>
        <button ref={closeBtn} type="button" onClick={onClose} aria-label="Close" style={{ width: 48, height: 48, borderRadius: 14, display: "grid", placeItems: "center",
          border: "1px solid rgba(255,255,255,.25)", background: "rgba(255,255,255,.12)", color: "#fff", cursor: "pointer" }}><Icon e="close" s={20} /></button>
      </div>
      <div ref={box} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}
        style={{ flex: 1, minHeight: 0, overflow: "hidden", display: "grid", placeItems: "center", touchAction: "none", userSelect: "none", WebkitUserSelect: "none" }}>
        <img ref={img} src={src} alt={alt} draggable={false}
          style={{ display: "block", width: "100%", height: "100%", objectFit: "contain", minHeight: 0, willChange: "transform", pointerEvents: "none", WebkitTouchCallout: "none" }} />
      </div>
      <div style={{ flex: "none", padding: "12px 20px 18px", textAlign: "center", font: `500 14px/1.5 ${FB}`, color: "rgba(255,255,255,.85)" }}>
        <div style={{ display: "flex", justifyContent: "center", gap: 18 }}>
          <Key color={C.plow}>Plow here</Key><Key color={C.push}>Pile snow here</Key>
        </div>
        <div style={{ marginTop: 6, color: "rgba(255,255,255,.65)" }}>{caption || "Pinch or double-tap to zoom"}</div>
      </div>
    </div>, document.body);
}

const Key = ({ color, children }) => (
  <span style={{ display: "inline-flex", alignItems: "center", gap: 7 }}>
    <span style={{ width: 13, height: 13, borderRadius: 4, background: color, border: "1px solid rgba(255,255,255,.5)" }} />{children}</span>
);
