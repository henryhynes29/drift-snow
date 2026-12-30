// Maps for the CRM. With a Mapbox token it's a satellite map with roads. Without one (a private demo page),
// it draws the streets itself, and you can still drag, zoom and tap stops.
import React, { Suspense, lazy, useEffect, useImperativeHandle, useLayoutEffect, useRef, useState } from "react";
import { C, FB } from "../theme.js";
import Icon from "../Icon.jsx";
import { MAP_ENABLED } from "../mapConfig.js";
import { AREAS, MAIN, SHORE, SMALL, legs } from "./geo.js";

const GlMap = lazy(() => import("./glmap.jsx").then((m) => (m.glWorks() ? m : { default: Drawn })));
export const PIN = { todo: "#F0B357", here: "#FFFFFF", done: "#9CD3B4", skipped: "#E8A898", drift: "#9CC4E4" };
export const TRUCK_LINES = ["#2F6E57", "#A8641A", "#4A6F94"];

const K = 0.684, clamp = (v, a, b) => Math.min(b, Math.max(a, v));
function Drawn({ markers, lines, height, focus, pad = 46, api }) {
  const box = useRef(null), [size, setSize] = useState([390, 300]), [v, setV] = useState(null), drag = useRef(new Map()), moved = useRef(false);
  useLayoutEffect(() => { const el = box.current, f = () => setSize([el.clientWidth || 390, el.clientHeight || 300]); f(); const o = new ResizeObserver(f); o.observe(el); return () => o.disconnect(); }, []);
  const [w, h] = size;
  const fit = () => {
    const pts = markers.length ? markers : [{ lat: 46.815, lng: -92.09 }], xs = pts.map((p) => p.lng * K), ys = pts.map((p) => p.lat), top = pad.top ?? pad, low = pad.bottom ?? pad, side = pad.left ?? pad;
    const k = Math.min((w - side * 2) / Math.max(Math.max(...xs) - Math.min(...xs), 0.008), (h - top - low) / Math.max(Math.max(...ys) - Math.min(...ys), 0.008));
    return { k, x: (Math.max(...xs) + Math.min(...xs)) / 2, y: (Math.max(...ys) + Math.min(...ys)) / 2 + (top - low) / 2 / k };
  };
  const spots = markers.filter((m) => m.kind !== "truck").map((m) => m.lat + m.lng).sort().join();
  useEffect(() => { if (!focus) setV(null); }, [spots]);
  useEffect(() => { if (focus) setV((o) => { const k = Math.max((o || fit()).k, 26000); return { k, x: focus.lng * K, y: focus.lat - (focus.lift || 0) / 2 / k }; }); }, [focus?.lat, focus?.lng, focus?.n]);
  const at = v || fit(), X = (lng) => w / 2 + (lng * K - at.x) * at.k, Y = (lat) => h / 2 - (lat - at.y) * at.k;
  const zoom = (f, cx = w / 2, cy = h / 2) => setV((o) => { const p = o || fit(), k = clamp(p.k * f, 2500, 160000), r = 1 / p.k - 1 / k; return { k, x: p.x + (cx - w / 2) * r, y: p.y - (cy - h / 2) * r }; });
  useImperativeHandle(api, () => ({ all: () => setV(null), zoom: (d) => zoom(2 ** d), me: () => Promise.resolve(false) }));
  useEffect(() => { const el = box.current, f = (e) => { e.preventDefault(); const r = el.getBoundingClientRect(); zoom(Math.exp(-e.deltaY * 0.0022), e.clientX - r.left, e.clientY - r.top); }; el.addEventListener("wheel", f, { passive: false }); return () => el.removeEventListener("wheel", f); });
  const down = (e) => { if (e.target.closest("button")) return; drag.current.set(e.pointerId, [e.clientX, e.clientY]); moved.current = false; e.currentTarget.setPointerCapture?.(e.pointerId); };
  const move = (e) => {
    const was = drag.current.get(e.pointerId); if (!was) return;
    const now = [e.clientX, e.clientY], other = [...drag.current].find(([id]) => id !== e.pointerId)?.[1]; drag.current.set(e.pointerId, now); moved.current = true;
    if (other) { const d = (a) => Math.hypot(a[0] - other[0], a[1] - other[1]) || 1, r = box.current.getBoundingClientRect(); zoom(d(now) / d(was), (now[0] + other[0]) / 2 - r.left, (now[1] + other[1]) / 2 - r.top); }
    else setV((o) => { const p = o || fit(); return { ...p, x: p.x - (now[0] - was[0]) / p.k, y: p.y + (now[1] - was[1]) / p.k }; });
  };
  const up = (e) => drag.current.delete(e.pointerId);
  const path = (l) => l.map(([a, b], i) => `${i ? "L" : "M"}${X(b).toFixed(1)} ${Y(a).toFixed(1)}`).join(""), line = (l) => path(legs(l).map((p) => [p.lat, p.lng]));
  const dark = C.night === "#111820", land = dark ? "#1E2A33" : "#ECE8DD", water = dark ? "#16303F" : "#C5D9E3", road = dark ? "#33444F" : "#FFFFFF", big = dark ? "#4A5E69" : "#FBE3AE", word = dark ? "#9AA8AD" : "#6C756F";
  const near = at.k > 9000, z = clamp(at.k / 14000, 0.5, 3);
  return <div ref={box} className="c-drawn" style={{ height, background: land }} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}>
    <svg width={w} height={h} role="img" aria-label="Map of the route">
      <path d={`${path(SHORE)}L${X(-91.4)} ${Y(46.89)}L${X(-91.4)} ${Y(46.6)}L${X(-92.13)} ${Y(46.6)}Z`} fill={water} />
      <g fill="none" stroke={road} strokeLinecap="round" strokeLinejoin="round">{near && <path d={SMALL.map(path).join("")} strokeWidth={2.4 * z} />}</g>
      <g fill="none" strokeLinecap="round" strokeLinejoin="round">{MAIN.map(([n, l]) => <path key={n} d={path(l)} stroke={/35|Hwy/.test(n) ? big : road} strokeWidth={5 * Math.max(z, 0.8)} />)}</g>
      {at.k > 6000 && MAIN.map(([n, l]) => { const i = Math.floor((l.length - 1) / 2), a = l[i], b = l[i + 1], x1 = X(a[1]), y1 = Y(a[0]), x2 = X(b[1]), y2 = Y(b[0]); if (Math.hypot(x2 - x1, y2 - y1) < n.length * 8 + 20) return null; let r = Math.atan2(y2 - y1, x2 - x1) * 57.3; if (r > 90) r -= 180; if (r < -90) r += 180;
        return <text key={n} transform={`translate(${(x1 + x2) / 2} ${(y1 + y2) / 2}) rotate(${r})`} textAnchor="middle" dy="4" stroke={land} strokeWidth="4" paintOrder="stroke" style={{ font: `500 11.5px ${FB}`, fill: word }}>{n}</text>; })}
      {AREAS.map(([t, a, b]) => <text key={t} x={X(b)} y={Y(a)} textAnchor="middle" stroke={land} strokeWidth="4" paintOrder="stroke" style={{ font: `600 13px ${FB}`, fill: word }}>{t}</text>)}
      <text x={X(-92.022)} y={Y(46.800)} textAnchor="middle" style={{ font: `italic 500 14px ${FB}`, fill: dark ? "#6D94AA" : "#5F8799" }}>Lake Superior</text>
      <g fill="none" strokeLinecap="round" strokeLinejoin="round">{lines.map((l, i) => l.pts.length > 1 && <g key={i}><path d={line(l.pts)} stroke={dark ? "#0E151B" : "#fff"} strokeWidth="8" /><path d={line(l.pts)} stroke={l.color} strokeWidth="4.5" /></g>)}</g>
    </svg>
    {markers.map((m, i) => { const pos = { left: X(m.lng), top: Y(m.lat), zIndex: m.kind === "truck" ? 4 : m.on ? 3 : m.dim ? 1 : 2 };
      if (m.kind === "truck") return <span key={i} className="c-truck" style={pos}><i style={{ background: m.color }} />{m.name}</span>;
      if (m.kind === "shop") return <span key={i} className="c-shop" style={pos}>Shop</span>;
      return <button key={i} type="button" className={`c-pin${m.on ? " on" : ""}${m.live ? " live" : ""}`} style={{ ...pos, background: m.color }} onClick={m.onClick} aria-label={m.about}>{m.label}</button>; })}
  </div>;
}

// markers: stops (label, color, on, onClick), trucks and the shop. lines: one per truck. focus: go look at one spot.
export function RouteMap({ markers = [], lines = [], height = 300, focus, pad, fill, onMe }) {
  const api = useRef(null), [look, setLook] = useState("sat"), [, fail] = useState(0), bad = useRef(false), Map = MAP_ENABLED && !bad.current ? GlMap : Drawn;
  return <div className={`o-map c-map${fill ? " fill" : ""}`} style={fill ? undefined : { height }}>
    <Suspense fallback={<div style={{ height: "100%" }} />}><Map api={api} markers={markers} lines={lines} height="100%" look={look} focus={focus} pad={pad} onFail={() => { bad.current = true; fail(1); }} /></Suspense>
    <div className="c-mapbtns">{MAP_ENABLED && <button type="button" aria-label={look === "sat" ? "Show the street map" : "Show satellite"} onClick={() => setLook(look === "sat" ? "street" : "sat")}><Icon name={look === "sat" ? "map" : "mountain"} s={20} /></button>}
      <button type="button" aria-label="Show the whole route" onClick={() => { onMe?.("all"); api.current?.all(); }}><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" /></svg></button>
      {MAP_ENABLED && onMe && <button type="button" aria-label="Show where I am" onClick={async () => { if (!(await api.current?.me())) onMe("blocked"); }}><Icon name="target" s={20} /></button>}
      <button type="button" className="c-wide" aria-label="Zoom in" onClick={() => api.current?.zoom(1)}><Icon name="plus" s={20} /></button><button type="button" className="c-wide" aria-label="Zoom out" onClick={() => api.current?.zoom(-1)}><Icon name="minus" s={20} /></button></div>
  </div>;
}

// ---------- one property, drawn from above. 1 unit = 0.4 ft ----------
const DRIVES = [[[190, 214], [190, 112], [236, 112], [236, 214]], [[178, 214], [178, 150], [186, 112], [244, 112], [244, 150], [218, 158], [218, 214]], [[196, 214], [190, 150], [150, 142], [150, 104], [236, 104], [236, 150], [232, 214]]];
export const areaSqft = (p) => Math.round(Math.abs(p.reduce((s, [x, y], i) => { const [a, b] = p[(i + 1) % p.length]; return s + x * b - a * y; }, 0)) / 2 * 0.16);
const HAZ_AT = [[246, 176], [172, 128], [140, 180], [262, 118]];
export function Lot({ shape = 0, outline, draft, hazards = [], onTap, label = "Driveway outline" }) {
  const drive = DRIVES[shape % 3], dark = C.night === "#111820", snow = dark ? "#26343F" : "#FFFFFF", edge = dark ? "#3B4C58" : "#D9D3C5", pave = dark ? "#1A242C" : "#DCD7CA", roof = dark ? "#4A5963" : "#B9B2A3", tree = dark ? "#2E4A3E" : "#A9BDAE";
  const pts = (l) => l.map((p) => p.join(",")).join(" ");
  const tap = onTap && ((e) => { const r = e.currentTarget.getBoundingClientRect(); onTap([Math.round((e.clientX - r.left) / r.width * 320), Math.round((e.clientY - r.top) / r.height * 240)]); });
  return <svg viewBox="0 0 320 240" role="img" aria-label={label} onClick={tap} style={{ display: "block", width: "100%", borderRadius: 14, border: `1px solid ${C.line}`, background: snow, cursor: tap ? "crosshair" : "default", touchAction: "manipulation" }}>
    <rect y="214" width="320" height="26" fill={pave} /><path d="M0 227H320" stroke={snow} strokeWidth="1.5" strokeDasharray="12 10" />
    <polygon points={pts(drive)} fill={pave} />
    <g stroke={edge}><rect x="66" y="34" width="112" height="78" fill={roof} /><path d="M66 73H178M66 34L86 73L66 112M178 34L158 73L178 112" fill="none" /><rect x="178" y="56" width="66" height="56" fill={roof} /><path d="M211 56V112" /></g>
    <g fill={tree}><circle cx="34" cy="66" r="17" /><circle cx="46" cy="172" r="21" /><circle cx="285" cy="50" r="19" /><circle cx="292" cy="166" r="14" /><circle cx="106" cy="172" r="9" /></g>
    {outline && <polygon points={pts(outline === true ? drive : outline)} fill={C.plow} fillOpacity=".34" stroke={C.plow} strokeWidth="2.5" strokeLinejoin="round" />}
    {draft?.length > 0 && <g>{draft.length > 1 && <polyline points={pts(draft)} fill={draft.length > 2 ? C.plow : "none"} fillOpacity=".2" stroke={C.plow} strokeWidth="2.5" strokeLinejoin="round" />}{draft.map(([x, y], i) => <circle key={i} cx={x} cy={y} r="6" fill="#fff" stroke={C.plow} strokeWidth="3" />)}</g>}
    {hazards.map((h, i) => <g key={h}><circle cx={HAZ_AT[i % 4][0]} cy={HAZ_AT[i % 4][1]} r="9.5" fill={C.danger} stroke="#fff" strokeWidth="2" /><text x={HAZ_AT[i % 4][0]} y={HAZ_AT[i % 4][1] + 4} textAnchor="middle" fill="#fff" style={{ font: `700 11px ${FB}` }}>{i + 1}</text></g>)}
  </svg>;
}
