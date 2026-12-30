// Maps for the CRM. With a Mapbox token it's the same satellite map the rest of DRIFT uses.
// Without one (a private demo page), it draws a simple chart of the area instead of an empty box.
import React, { Suspense, lazy, useId, useLayoutEffect, useRef, useState } from "react";
import { C, FB } from "../theme.js";
import { MAP_ENABLED } from "../mapConfig.js";

const LiveMap = lazy(() => import("../PropertyMap.jsx").then((m) => ({ default: m.LiveMap })));
export const PIN = { todo: "#F0B357", here: "#FFFFFF", done: "#9CD3B4", skipped: "#E8A898", drift: "#9CC4E4" };
export const TRUCK_LINES = ["#2F6E57", "#A8641A", "#4A6F94"];

const SHORE = [[46.70, -92.13], [46.755, -92.105], [46.781, -92.09], [46.796, -92.077], [46.812, -92.051], [46.8265, -92.024], [46.84, -91.996], [46.87, -91.94]];
const ROADS = [[[46.74, -92.19], [46.768, -92.13], [46.79, -92.095], [46.808, -92.062], [46.833, -92.02], [46.86, -91.965]], [[46.79, -92.1], [46.815, -92.128], [46.812, -92.17], [46.822, -92.23]],
  [[46.808, -92.062], [46.83, -92.083], [46.87, -92.07]], [[46.80, -92.115], [46.86, -92.112]], [[46.83, -92.083], [46.846, -92.035], [46.842, -91.99]]];
const AREAS = [["Woodland", 46.852, -92.083], ["Lakeside", 46.8475, -92.024], ["Kenwood", 46.8315, -92.126], ["Hermantown", 46.816, -92.21], ["Piedmont", 46.7715, -92.165]];

function Chart({ markers, lines, height }) {
  const box = useRef(null), id = useId(), [w, setW] = useState(600);
  useLayoutEffect(() => { const el = box.current; if (!el) return; const f = () => setW(el.clientWidth || 600); f(); const o = new ResizeObserver(f); o.observe(el); return () => o.disconnect(); }, []);
  const pts = [...markers, ...lines.flatMap((l) => l.pts)], K = 0.684;
  const xs = pts.map((p) => p.lng * K), ys = pts.map((p) => p.lat);
  const cx = pts.length ? (Math.min(...xs) + Math.max(...xs)) / 2 : -92.1 * K, cy = pts.length ? (Math.min(...ys) + Math.max(...ys)) / 2 : 46.815;
  const span = (a) => (a.length ? Math.max(...a) - Math.min(...a) : 0);
  const k = Math.min((w - 76) / Math.max(span(xs), 0.012), (height - 76) / Math.max(span(ys), 0.012));
  const X = (lng) => w / 2 + (lng * K - cx) * k, Y = (lat) => height / 2 - (lat - cy) * k;
  const path = (l) => l.map(([a, b], i) => `${i ? "L" : "M"}${X(b).toFixed(1)} ${Y(a).toFixed(1)}`).join("");
  const dark = C.night === "#111820", land = dark ? "#1E2A33" : "#ECE8DD", water = dark ? "#16303F" : "#C9DBE4", road = dark ? "#34454F" : "#FFFFFF", word = dark ? "#8B9AA0" : "#7C857E";
  return <div ref={box} style={{ position: "relative", height, overflow: "hidden", background: land }}>
    <svg width={w} height={height} role="img" aria-label="Map of the route" style={{ display: "block" }}>
      <defs><clipPath id={id}><rect width={w} height={height} /></clipPath></defs>
      <g clipPath={`url(#${id})`}>
        <path d={`${path(SHORE)}L${X(-91.5)} ${Y(46.87)}L${X(-91.5)} ${Y(46.6)}L${X(-92.13)} ${Y(46.6)}Z`} fill={water} />
        {ROADS.map((r, i) => <path key={i} d={path(r)} fill="none" stroke={road} strokeWidth={i ? 4 : 6} strokeLinejoin="round" strokeLinecap="round" />)}
        {AREAS.filter(([, , b]) => X(b) > 44 && X(b) < w - 44).map(([t, a, b]) => <text key={t} x={X(b)} y={Y(a)} textAnchor="middle" style={{ font: `600 12.5px ${FB}`, fill: word }}>{t}</text>)}
        <text x={X(-92.022)} y={Y(46.803)} textAnchor="middle" style={{ font: `italic 500 13px ${FB}`, fill: dark ? "#6D94AA" : "#6E93A6" }}>Lake Superior</text>
        {lines.map((l, i) => <path key={i} d={path(l.pts.map((p) => [p.lat, p.lng]))} fill="none" stroke={l.color} strokeWidth="2.5" strokeLinejoin="round" strokeLinecap="round" opacity=".85" />)}
      </g>
    </svg>
    {markers.map((m, i) => { const at = { position: "absolute", left: X(m.lng), top: Y(m.lat), transform: "translate(-50%,-50%)" };
      if (m.kind === "truck") return <span key={i} className="c-truck" style={{ ...at, zIndex: 3 }}><i style={{ background: m.color }} />{m.name}</span>;
      if (m.kind === "shop") return <span key={i} className="c-shop" style={at}>Shop</span>;
      return <button key={i} type="button" className="c-pin" style={{ ...at, background: m.color }} onClick={m.onClick} aria-label={m.about}>{m.label}</button>; })}
  </div>;
}

export function RouteMap({ markers = [], lines = [], height = 300 }) {
  if (!MAP_ENABLED) return <div className="o-map"><Chart markers={markers} lines={lines} height={height} /></div>;
  const list = markers.filter((m) => m.kind !== "shop");
  return <div className="o-map"><Suspense fallback={<div style={{ height }} />}>
    <LiveMap height={height} markers={list} fit={list.length > 0} route={lines.length === 1 ? lines[0].pts.map((p) => [p.lng, p.lat]) : []} /></Suspense></div>;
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
