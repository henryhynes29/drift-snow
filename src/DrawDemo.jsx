// "Here's how" demo for the mapping screen. Plays over the map when a customer
// hasn't tapped a corner for a while: a finger slowly taps each corner of a sample
// driveway, then "Close shape". One 20-second loop, drawn in SVG, no video file.
// It's a sample yard (not their house) so nobody mistakes it for a real outline.
import React, { useMemo } from "react";
import { C, FB } from "./theme.js";

const LOOP = 20; // seconds
// Where the fingertip goes, and when (seconds): arrive = glide ends, tap = touches down.
const STOPS = [
  { x: 176, y: 104, arrive: 2.0, tap: 2.5, say: "Tap one corner of your driveway" },
  { x: 226, y: 104, arrive: 4.9, tap: 5.4, say: "Then tap the next corner" },
  { x: 236, y: 226, arrive: 7.8, tap: 8.3, say: "Keep going around the edge" },
  { x: 168, y: 226, arrive: 10.7, tap: 11.2, say: "Tap the last corner" },
  { x: 180, y: 276, arrive: 13.6, tap: 14.1, say: "Now tap “Close shape”" },
];
const DONE = 14.7, FADE = 19.2;
const CORNERS = STOPS.slice(0, 4);
const pct = (s) => `${((s / LOOP) * 100).toFixed(2)}%`;
const len = (a, b) => Math.hypot(b.x - a.x, b.y - a.y);

function keyframes() {
  const hand = [`0%{transform:translate(300px,330px);opacity:0}`, `${pct(0.6)}{transform:translate(290px,300px);opacity:1}`];
  const press = [`0%{transform:scale(1)}`];
  STOPS.forEach((s) => {
    const at = `transform:translate(${s.x}px,${s.y}px);opacity:1`;
    hand.push(`${pct(s.arrive)}{${at}}`, `${pct(s.tap + 0.9)}{${at}}`);
    press.push(`${pct(s.tap - 0.25)}{transform:scale(1)}`, `${pct(s.tap)}{transform:scale(.9)}`, `${pct(s.tap + 0.2)}{transform:scale(.9)}`, `${pct(s.tap + 0.5)}{transform:scale(1)}`);
  });
  hand.push(`${pct(16.4)}{transform:translate(300px,320px);opacity:0}`, `100%{transform:translate(300px,330px);opacity:0}`);
  press.push(`100%{transform:scale(1)}`);
  let css = `@keyframes dd-hand{${hand.join("")}}@keyframes dd-press{${press.join("")}}`;
  // corner dots pop in, with a ripple where the finger lands
  STOPS.forEach((s, i) => {
    css += `@keyframes dd-rip${i}{0%,${pct(s.tap)}{transform:scale(.2);opacity:0}${pct(s.tap + 0.05)}{transform:scale(.3);opacity:.9}${pct(s.tap + 0.9)}{transform:scale(1);opacity:0}100%{transform:scale(1);opacity:0}}`;
    if (i < 4) css += `@keyframes dd-dot${i}{0%,${pct(s.tap)}{transform:scale(0)}${pct(s.tap + 0.2)}{transform:scale(1.35)}${pct(s.tap + 0.4)},${pct(FADE)}{transform:scale(1)}${pct(FADE + 0.4)},100%{transform:scale(0)}}`;
  });
  // the edge follows the finger from one corner to the next
  for (let i = 0; i < 4; i++) {
    const a = CORNERS[i], b = CORNERS[(i + 1) % 4], L = len(a, b).toFixed(1);
    const from = i < 3 ? a.tap + 0.9 : 14.1, to = i < 3 ? b.arrive : DONE;
    css += `@keyframes dd-edge${i}{0%,${pct(from)}{stroke-dashoffset:${L};opacity:0}${pct(from + 0.02)}{stroke-dashoffset:${L};opacity:1}${pct(to)},${pct(FADE)}{stroke-dashoffset:0;opacity:1}${pct(FADE + 0.4)},100%{stroke-dashoffset:0;opacity:0}}`;
  }
  css += `@keyframes dd-fill{0%,${pct(14.3)}{opacity:0}${pct(DONE + 0.3)},${pct(FADE)}{opacity:1}${pct(FADE + 0.4)},100%{opacity:0}}`;
  css += `@keyframes dd-btn{0%,${pct(11.3)}{opacity:.35}${pct(11.8)},${pct(DONE + 0.2)}{opacity:1}${pct(DONE + 0.7)},100%{opacity:0}}`;
  const says = [...STOPS.map((s, i) => [i ? STOPS[i - 1].tap + 1 : 0.2, s.tap + 0.8]), [DONE + 0.3, FADE + 0.2]];
  says.forEach(([a, b], i) => { css += `@keyframes dd-say${i}{0%,${pct(a)}{opacity:0}${pct(a + 0.3)},${pct(b - 0.1)}{opacity:1}${pct(b + 0.15)},100%{opacity:0}}`; });
  css += `.dd *{transform-box:view-box}.dd-a{animation-duration:${LOOP}s;animation-iteration-count:infinite;animation-timing-function:linear}`;
  css += `.dd-hand{animation-name:dd-hand;animation-timing-function:cubic-bezier(.45,.05,.35,1)}.dd-press{animation-name:dd-press;transform-origin:0 0}`;
  css += `.dd-still{display:none}`;
  // Less motion: show the finished picture with numbered corners instead.
  css += `@media(prefers-reduced-motion:reduce){.dd-a{animation:none!important}.dd-move{display:none}.dd-still{display:block}}`;
  return css;
}

// Pointing hand. The fingertip is at 0,0 so it lands exactly on each corner.
function Hand() {
  return (
    <g>
      <ellipse cx="22" cy="66" rx="26" ry="44" fill="#000" opacity=".2" transform="translate(7,7) rotate(-14 22 66)" />
      <g transform="rotate(-14)">
        {/* sleeve cuff */}
        <path d="M-7 92 L41 92 L47 134 L-11 134 Z" fill="#2F6E57" /><path d="M-8 92 H42 L43.5 102 H-9 Z" fill="#3F8469" />
        <path d="M2 104 V134 M16 104 V134 M30 104 V134" stroke="#255846" strokeWidth="1.4" />
        {/* palm, index finger and curled fingers */}
        <path d="M-8 9 C-8 -2 8 -2 8 9 L9 42 C13 37 21 38 23 44 C28 40 35 42 36 48 C41 46 46 50 46 56 L45 76 C44 86 41 90 40 95 H-5 C-6 86 -13 79 -20 67 C-25 58 -17 51 -10 57 L-7 61 Z"
          fill="#F0C29E" stroke="#8A5A3C" strokeWidth="1.8" strokeLinejoin="round" />
        {/* shaded edge gives it some depth */}
        <path d="M46 56 L45 76 C44 86 41 90 40 95 H31 C36 84 38 70 37 50 C41 46 46 50 46 56 Z" fill="#DDA37C" opacity=".75" />
        {/* knuckle folds between the fingers */}
        <path d="M9 42 V58 M23 45 V60 M36 49 V61" stroke="#8A5A3C" strokeWidth="1.5" strokeLinecap="round" fill="none" />
        <path d="M-4 28 Q1 30.5 5 28 M-4 31.5 Q1 34 5 31.5" stroke="#C48D68" strokeWidth="1.1" strokeLinecap="round" fill="none" />
        <path d="M-10 57 Q-4 64 -3 72" stroke="#C48D68" strokeWidth="1.3" strokeLinecap="round" fill="none" />
        {/* fingernail */}
        <path d="M-4.6 8 C-4.6 1.6 4.6 1.6 4.6 8 V12.5 Q0 15 -4.6 12.5 Z" fill="#FBE3D3" stroke="#D7A583" strokeWidth=".9" />
      </g>
    </g>
  );
}

function Yard() {
  const tree = (x, y, r) => (
    <g key={`${x}-${y}`}>
      <circle cx={x + 4} cy={y + 5} r={r} fill="#000" opacity=".18" />
      <circle cx={x} cy={y} r={r} fill="#3E5F45" /><circle cx={x - r * 0.25} cy={y - r * 0.28} r={r * 0.62} fill="#53795A" />
      <circle cx={x - r * 0.35} cy={y - r * 0.4} r={r * 0.3} fill="#EDF3F4" opacity=".75" />
    </g>
  );
  return (
    <g>
      <rect width="360" height="320" fill="#DCE4E3" />
      <path d="M0 40 Q80 22 170 44 T360 30 V0 H0 Z" fill="#E8EEEE" /><path d="M0 190 Q60 176 130 196 V244 H0 Z" fill="#E8EEEE" />
      <path d="M262 150 Q310 138 360 152 V244 H262 Z" fill="#E8EEEE" />
      {/* street with tire tracks and a curb */}
      <rect y="240" width="360" height="80" fill="#6C7377" /><rect y="236" width="360" height="5" fill="#B9C0C1" />
      <path d="M0 262 H360 M0 270 H360" stroke="#5B6266" strokeWidth="3" opacity=".6" />
      {/* driveway, flaring out at the street */}
      <path d="M176 104 H226 L236 240 H166 Z" fill="#A7AEB0" /><path d="M201 106 L201 238" stroke="#949C9E" strokeWidth="1.2" />
      <path d="M172 160 H230" stroke="#949C9E" strokeWidth="1.2" />
      {/* house and garage roofs */}
      <rect x="55" y="33" width="120" height="86" fill="#000" opacity=".16" /><rect x="48" y="26" width="120" height="86" fill="#7B6A5E" />
      <path d="M48 26 H168 L148 69 H68 Z" fill="#8D7A6C" /><path d="M48 112 H168 L148 69 H68 Z" fill="#6C5C51" /><path d="M68 69 H148" stroke="#A8968A" strokeWidth="2" />
      <rect x="84" y="82" width="12" height="12" fill="#4F433B" /><rect x="170" y="48" width="66" height="58" fill="#000" opacity=".14" />
      <rect x="166" y="42" width="66" height="60" fill="#857367" /><path d="M166 42 H232 V72 H166 Z" fill="#968375" /><path d="M166 72 H232" stroke="#A8968A" strokeWidth="2" />
      {/* front walk */}
      <path d="M108 112 V150 Q108 164 122 164 H170" fill="none" stroke="#B7BDBE" strokeWidth="9" />
      {tree(30, 160, 20)}{tree(316, 70, 26)}{tree(282, 112, 15)}{tree(330, 192, 18)}{tree(76, 212, 14)}
    </g>
  );
}

export default function DrawDemo({ onClose }) {
  const css = useMemo(keyframes, []);
  const says = [...STOPS.map((s) => s.say), "That's it! We measure it for you"];
  const a = (name) => ({ animationName: name });
  const ring = CORNERS.map((c) => `${c.x},${c.y}`).join(" ");
  return (
    <button type="button" onClick={onClose} data-demo="draw" aria-label="How to outline your driveway: tap each corner, then tap Close shape. Tap to close and try it."
      style={{ position: "absolute", inset: 0, zIndex: 6, width: "100%", padding: 0, border: "none", borderRadius: 14, overflow: "hidden", cursor: "pointer",
        background: "#DCE4E3", display: "flex", flexDirection: "column", WebkitTapHighlightColor: "transparent" }}>
      <style>{css}</style>
      <svg className="dd" viewBox="0 0 360 320" preserveAspectRatio="xMidYMid slice" aria-hidden="true" style={{ flex: 1, minHeight: 0, width: "100%", display: "block" }}>
        <Yard />
        <polygon className="dd-a dd-move" style={a("dd-fill")} points={ring} fill={C.amber} fillOpacity=".5" />
        {CORNERS.map((c, i) => {
          const b = CORNERS[(i + 1) % 4], L = len(c, b).toFixed(1);
          return <line key={i} className="dd-a dd-move" style={a(`dd-edge${i}`)} x1={c.x} y1={c.y} x2={b.x} y2={b.y} stroke={C.amber} strokeWidth="5" strokeLinecap="round" strokeDasharray={L} />;
        })}
        {CORNERS.map((c, i) => (
          <g key={i} transform={`translate(${c.x},${c.y})`} className="dd-move">
            <circle className="dd-a" style={{ ...a(`dd-dot${i}`), transformOrigin: "0 0" }} r="7.5" fill={C.amber} stroke="#fff" strokeWidth="2.5" />
          </g>
        ))}
        <g className="dd-a dd-move" style={a("dd-btn")}>
          <rect x="112" y="258" width="136" height="36" rx="11" fill={C.amber} /><text x="180" y="281" textAnchor="middle" fill={C.onAmber} style={{ font: `700 14px ${FB}` }}>Close shape</text>
        </g>
        {STOPS.map((s, i) => (
          <g key={i} transform={`translate(${s.x},${s.y})`} className="dd-move">
            <circle className="dd-a" style={{ ...a(`dd-rip${i}`), transformOrigin: "0 0" }} r="26" fill="none" stroke="#fff" strokeWidth="4" />
          </g>
        ))}
        <g className="dd-a dd-hand dd-move"><g className="dd-a dd-press"><Hand /></g></g>
        <g className="dd-still">
          <polygon points={ring} fill={C.amber} fillOpacity=".5" stroke={C.amber} strokeWidth="4" strokeLinejoin="round" />
          {CORNERS.map((c, i) => <g key={i}><circle cx={c.x} cy={c.y} r="11" fill={C.amber} stroke="#fff" strokeWidth="2.5" />
            <text x={c.x} y={c.y + 4.5} textAnchor="middle" fill={C.onAmber} style={{ font: `700 13px ${FB}` }}>{i + 1}</text></g>)}
        </g>
      </svg>
      <span style={{ position: "absolute", top: 10, left: 10, right: 10, height: 36, display: "grid", placeItems: "center" }}>
        {says.map((t, i) => (
          <span key={i} className="dd-a dd-move" style={{ ...a(`dd-say${i}`), gridArea: "1 / 1", padding: "9px 15px", borderRadius: 999, background: "rgba(16,24,20,.88)", color: "#fff",
            font: `600 14px/1.2 ${FB}`, whiteSpace: "nowrap" }}>{t}</span>
        ))}
        <span className="dd-still" style={{ gridArea: "1 / 1", padding: "9px 15px", borderRadius: 999, background: "rgba(16,24,20,.88)", color: "#fff", font: `600 14px/1.2 ${FB}` }}>Tap each corner, then “Close shape”</span>
      </span>
      <span style={{ flexShrink: 0, width: "100%", boxSizing: "border-box", padding: "13px 12px", background: C.slate, color: C.ice, borderTop: `1px solid ${C.line}`, font: `600 15px ${FB}` }}>Got it, my turn</span>
    </button>
  );
}
