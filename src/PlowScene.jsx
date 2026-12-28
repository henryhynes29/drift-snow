// What customers watch while DRIFT finds a driver: a plow working its way through a snowy
// hillside neighborhood at dusk. The truck stays put and the town rolls past in layers.
// Drawn in SVG and moved with CSS transforms only, so it's light on the battery. People who
// ask their phone for less motion get the same picture, standing still.
import React from "react";

const W = 390, H = 230, TILE = 520, ROAD = 182;   // road line, where the wheels sit

// Each moving layer is drawn twice, side by side, and slides exactly one tile before repeating.
const Roll = ({ s, children }) => <g className="ps-roll" style={{ animationDuration: `${s}s` }}>{children}<g transform={`translate(${TILE} 0)`}>{children}</g></g>;

// Rolling ground that meets itself exactly at the tile's edges, so the loop has no seam.
const ground = (y, a, n, m, shift = 0) => { let d = `M-1 ${H + 4}`; for (let x = -1; x <= TILE + 1; x += 7) { const t = (x / TILE) * Math.PI * 2; d += `L${x} ${(y - a * Math.sin(n * t + shift) - a * 0.5 * Math.sin(m * t + shift * 2)).toFixed(1)}`; }
  const t = Math.PI * 2 + (Math.PI * 2) / TILE; return `${d}L${TILE + 1} ${(y - a * Math.sin(n * t + shift) - a * 0.5 * Math.sin(m * t + shift * 2)).toFixed(1)}V${H + 4}Z`; };

const Pine = ({ x, y, h, snow = true }) => { const w = h * 0.5; return <g transform={`translate(${x} ${y})`}>
  <rect x={-h * 0.035} y={-h * 0.1} width={h * 0.07} height={h * 0.12} fill="#2A2420" />
  {[[0.08, 1, 0.46], [0.32, 0.78, 0.42], [0.56, 0.54, 0.44]].map(([b, k, t], i) => <g key={i}>
    <path d={`M${-w * k / 2} ${-h * b}L0 ${-h * (b + t)}L${w * k / 2} ${-h * b}Q0 ${-h * (b - 0.05)} ${-w * k / 2} ${-h * b}Z`} fill={["#17352B", "#1C4034", "#22493B"][i]} />
    {snow && <path d={`M0 ${-h * (b + t)}L${-w * k * 0.36} ${-h * (b + t * 0.28)}Q${-w * k * 0.2} ${-h * (b + t * 0.34)} ${-w * k * 0.1} ${-h * (b + t * 0.24)}Q0 ${-h * (b + t * 0.42)} ${w * k * 0.1} ${-h * (b + t * 0.52)}Z`} fill="#E6EEF1" opacity=".92" />}
  </g>)}</g>; };

const Win = ({ x, y, w = 11, h = 13 }) => <g><rect x={x - 1.5} y={y - 1.5} width={w + 3} height={h + 3} rx="1" fill="#E9E3D6" /><rect x={x} y={y} width={w} height={h} fill="url(#ps-win)" />
  <path d={`M${x + w / 2} ${y}v${h}M${x} ${y + h / 2}h${w}`} stroke="#8A5A24" strokeWidth=".9" /><rect x={x - 2.5} y={y + h + 1.2} width={w + 5} height="2.4" rx="1.2" fill="#F4F8F9" /></g>;

// A gable house: walls, snow-loaded roof, lit windows, a door with a porch light.
function House({ x, w = 82, wall, trim, tall = 40, chimney }) {
  const y = ROAD - 16, top = y - tall, peak = top - w * 0.36;
  return <g transform={`translate(${x} 0)`}>
    {chimney && <><rect x={w * 0.7} y={peak + 4} width="9" height="22" fill="#6B4A3F" /><rect x={w * 0.7 - 1.5} y={peak + 1} width="12" height="4.5" rx="2" fill="#F4F8F9" />
      <g className="ps-smoke"><circle cx={w * 0.7 + 5} cy={peak - 6} r="4" fill="#DCE5E8" /><circle cx={w * 0.7 + 9} cy={peak - 14} r="5.5" fill="#DCE5E8" /></g></>}
    <path d={`M0 ${y}V${top}L${w / 2} ${peak + 6}L${w} ${top}V${y}Z`} fill={wall} />
    <path d={`M${w / 2} ${peak + 6}L${w} ${top}V${y}H${w * 0.72}V${top - 4}Z`} fill="#0B1A20" opacity=".13" />
    <path d={`M${-7} ${top + 5}L${w / 2} ${peak}L${w + 7} ${top + 5}`} fill="none" stroke={trim} strokeWidth="5" strokeLinejoin="round" />
    <path d={`M${-9} ${top + 2}Q${-10} ${top - 4} ${-4} ${top - 5}L${w / 2 - 3} ${peak - 8}Q${w / 2} ${peak - 10} ${w / 2 + 3} ${peak - 8}L${w + 4} ${top - 5}Q${w + 10} ${top - 4} ${w + 9} ${top + 2}Q${w * 0.8} ${top - 9} ${w / 2} ${peak + 2}Q${w * 0.2} ${top - 9} ${-9} ${top + 2}Z`} fill="#F4F8F9" />
    <Win x={w / 2 - 5} y={top - 5} w={10} h={11} />
    <Win x={w * 0.12} y={top + 13} /><Win x={w * 0.12 + 17} y={top + 13} />
    <circle cx={w * 0.72} cy={top + 11} r="13" fill="#FFCF7A" opacity=".22" /><rect x={w * 0.64} y={y - 24} width="13" height="24" rx="1" fill={trim} /><circle cx={w * 0.72} cy={top + 11} r="1.9" fill="#FFE3A8" />
  </g>;
}
const Lamp = ({ x }) => <g transform={`translate(${x} 0)`}><path d={`M0 ${ROAD - 8}V${ROAD - 78}q0-7 7-7h7`} fill="none" stroke="#1D2B33" strokeWidth="2.4" strokeLinecap="round" />
  <path d={`M9 ${ROAD - 84}L-8 ${ROAD - 6}H40L20 ${ROAD - 84}Z`} fill="url(#ps-lamp)" /><rect x="8" y={ROAD - 87} width="13" height="4.4" rx="2.2" fill="#FFE7B5" /><rect x="7" y={ROAD - 90} width="15" height="3.4" rx="1.7" fill="#F4F8F9" /></g>;

const Wheel = ({ x }) => <g transform={`translate(${x} 0)`}><circle r="11.5" fill="#10161A" /><circle r="11.5" fill="none" stroke="#27323A" strokeWidth="2.6" strokeDasharray="3 2.1" className="ps-spin" /><circle r="6.6" fill="#AEBBC2" /><g className="ps-spin">{[0, 72, 144, 216, 288].map((a) => <rect key={a} x="-1" y="-5.6" width="2" height="4.6" rx="1" fill="#46545D" transform={`rotate(${a})`} />)}</g><circle r="1.8" fill="#46545D" /></g>;

// Our plow. Faces right; 0,0 is the ground under the rear wheel.
function Truck() {
  return <g transform={`translate(96 ${ROAD + 2})`}>
    <ellipse cx="50" cy="1" rx="78" ry="4.5" fill="#05090B" opacity=".4" />
    <path d="M128 -34L330 -62V12L128 -20Z" fill="url(#ps-beam)" className="ps-beam" />
    <g className="ps-bounce">
      <path d="M112 -18h16l10 6" fill="none" stroke="#2B363D" strokeWidth="5" strokeLinecap="round" strokeLinejoin="round" /><path d="M116 -29l16 9" stroke="#8B99A1" strokeWidth="2.6" strokeLinecap="round" />
      {/* bed, cab, hood */}
      <path d="M-24 -40H36V-14H-22Q-26 -14 -26 -18V-38Q-26 -40 -24 -40Z" fill="#2F6E57" />
      <path d="M34 -14V-59Q34 -65 40 -65H66Q71 -65 74 -61L88 -43L113 -39.5Q119 -38.5 119 -32V-18Q119 -14 115 -14Z" fill="#37806A" />
      <path d="M34 -28H119V-18Q119 -14 115 -14H-22Q-26 -14 -26 -18V-28Z" fill="#1F4F3E" opacity=".62" />
      <path d="M-26 -40.5H36" stroke="#63A88F" strokeWidth="2" strokeLinecap="round" /><path d="M89 -42.5L113 -39" stroke="#7DBBA4" strokeWidth="1.8" strokeLinecap="round" />
      {/* snow in the bed */}
      <path d="M-22 -41Q-14 -50 2 -48Q18 -53 32 -41Z" fill="#EDF3F5" />
      {/* glass */}
      <path d="M53 -60H65.5Q68 -60 69.7 -57.8L80 -43.5H53Z" fill="#BFDDE6" /><path d="M39.5 -58Q39.5 -60 41.5 -60H49.5V-43.5H39.5Z" fill="#9CC3CF" /><path d="M57 -60h5l9.5 16.5h-5Z" fill="#fff" opacity=".35" />
      <path d="M51.3 -62V-15M85 -41V-16" stroke="#173D30" strokeWidth="1.1" opacity=".7" /><rect x="55" y="-37" width="8" height="2.2" rx="1.1" fill="#173D30" />
      {/* bumper, lights, trim */}
      <rect x="112" y="-20" width="10" height="6" rx="2" fill="#8B99A1" /><rect x="113" y="-34.5" width="7" height="7.5" rx="2.4" fill="#FFF3CF" /><circle cx="117" cy="-31" r="10" fill="#FFE9B0" opacity=".4" /><rect x="-28" y="-33" width="4" height="8" rx="1.5" fill="#D6533C" />
      <path d="M-13.5 -8a13.5 13.5 0 0 1 27 0ZM82.5 -8a13.5 13.5 0 0 1 27 0Z" transform="translate(0 -3)" fill="#122C23" />
      {/* beacon */}
      <rect x="46" y="-71" width="13" height="6.5" rx="3" fill="#FFB020" /><circle cx="52.5" cy="-68" r="24" fill="url(#ps-beacon)" className="ps-beacon" />
      <text x="5" y="-27" textAnchor="middle" fill="#F4F8F9" style={{ font: '900 11px "Big Shoulders Display", Impact, sans-serif', letterSpacing: 1.2 }}>DRIFT</text>
    </g>
    <g transform="translate(0 -11)"><Wheel x={0} /><Wheel x={96} /></g>
    {/* blade */}
    <path d="M141 -35Q129 -18 138 1H147Q139 -17 149 -34Q145 -38 141 -35Z" fill="#FFB020" /><path d="M141 -35Q129 -18 138 1" fill="none" stroke="#B8760A" strokeWidth="2.2" /><path d="M137 1.5h12" stroke="#1B2429" strokeWidth="3.2" strokeLinecap="round" />
  </g>;
}
const FLING = [[0, 18, -46, 2.8], [.12, 40, -34, 2.1], [.26, 28, -58, 1.8], [.38, 56, -40, 2.6], [.5, 14, -36, 2.3], [.62, 46, -52, 1.6], [.74, 34, -28, 3], [.86, 62, -30, 1.9]];
// [x, size, seconds, delay]
const FLAKES = Array.from({ length: 48 }, (_, i) => [(i * 73 + 17) % 470, 0.9 + ((i * 37) % 10) / 6.5, 5 + ((i * 29) % 10) / 2, -((i * 53) % 100) / 10]);

export default function PlowScene({ style }) {
  return (
    <div className="ps" role="img" aria-label="A plow truck clearing a snowy street" style={{ position: "relative", borderRadius: 20, overflow: "hidden", aspectRatio: `${W} / ${H}`, background: "#2C4653", ...style }}>
      <style>{`
.ps svg{display:block;width:100%;height:100%}
.ps-roll{animation:ps-roll linear infinite;will-change:transform}@keyframes ps-roll{to{transform:translateX(-${TILE}px)}}
.ps-spin{animation:ps-spin .95s linear infinite}@keyframes ps-spin{to{transform:rotate(360deg)}}
.ps-bounce{animation:ps-bounce .62s ease-in-out infinite alternate}@keyframes ps-bounce{from{transform:translateY(.5px)}to{transform:translateY(-.9px)}}
.ps-beacon{animation:ps-beacon 1.3s ease-in-out infinite}@keyframes ps-beacon{0%,55%,100%{opacity:.12}22%{opacity:1}}
.ps-beam{animation:ps-beam 2.4s ease-in-out infinite alternate}@keyframes ps-beam{from{opacity:.75}to{opacity:1}}
.ps-fling{animation:ps-fling 1.05s cubic-bezier(.2,.6,.5,1) infinite;opacity:0}@keyframes ps-fling{0%{transform:none;opacity:0}12%{opacity:1}55%{transform:translate(calc(var(--x)*.6),var(--y));opacity:.95}100%{transform:translate(var(--x),6px);opacity:0}}
.ps-pile{animation:ps-pile .8s ease-in-out infinite alternate;transform-origin:0 100%;transform-box:fill-box}@keyframes ps-pile{from{transform:scale(1,.94)}to{transform:scale(1.05,1.04)}}
.ps-flake{animation:ps-flake linear infinite}@keyframes ps-flake{from{transform:translate(0,-12px)}to{transform:translate(-78px,${H + 12}px)}}
.ps-smoke{animation:ps-smoke 3.6s ease-out infinite;opacity:0}@keyframes ps-smoke{0%{transform:translate(0,6px);opacity:0}30%{opacity:.5}100%{transform:translate(12px,-14px);opacity:0}}
@media(prefers-reduced-motion:reduce){.ps .ps-roll,.ps .ps-spin,.ps .ps-bounce,.ps .ps-beacon,.ps .ps-beam,.ps .ps-pile,.ps .ps-smoke,.ps .ps-fling,.ps .ps-flake{animation:none!important}.ps .ps-fling{opacity:1;transform:translate(calc(var(--x)*.6),var(--y))}.ps .ps-flake{transform:translateY(var(--rest))}}
`}</style>
      <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="xMidYMax slice" aria-hidden="true">
        <defs>
          <clipPath id="ps-ahead"><rect x="296" y={ROAD - 10} width="100" height="40" /></clipPath>
          <linearGradient id="ps-sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#1B303D" /><stop offset=".22" stopColor="#36545F" /><stop offset=".38" stopColor="#8D8984" /><stop offset=".5" stopColor="#E3AE84" /></linearGradient>
          <linearGradient id="ps-win" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#FFE1A0" /><stop offset="1" stopColor="#FFB84D" /></linearGradient>
          <linearGradient id="ps-beam" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stopColor="#FFEFC2" stopOpacity=".6" /><stop offset="1" stopColor="#FFEFC2" stopOpacity="0" /></linearGradient>
          <linearGradient id="ps-lamp" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#FFE2A6" stopOpacity=".5" /><stop offset="1" stopColor="#FFE2A6" stopOpacity="0" /></linearGradient>
          <radialGradient id="ps-beacon"><stop offset="0" stopColor="#FFC24D" stopOpacity=".95" /><stop offset="1" stopColor="#FFB020" stopOpacity="0" /></radialGradient>
          <linearGradient id="ps-yard" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#DCE7EC" /><stop offset="1" stopColor="#B9CBD4" /></linearGradient>
        </defs>
        <rect width={W} height={H} fill="url(#ps-sky)" />
        {/* the hill, with lights coming on */}
        <Roll s={95}><path d={ground(118, 9, 1, 3, .6)} fill="#4B6670" />{[[60, 121], [92, 126], [130, 122], [168, 129], [205, 127], [236, 133], [285, 134], [318, 137], [352, 134], [398, 139], [452, 134], [484, 130]].map(([x, y], i) => <circle key={i} cx={x} cy={y} r="1.25" fill="#FFD68F" opacity={i % 3 ? .95 : .6} />)}</Roll>
        <Roll s={46}><path d={ground(145, 4, 2, 3)} fill="#8CA5AF" />{[[18, 38], [40, 50], [64, 34], [176, 44], [198, 56], [222, 40], [330, 48], [352, 36], [470, 52], [494, 40]].map(([x, h], i) => <Pine key={i} x={x} y={148} h={h} />)}</Roll>
        {/* the street's houses */}
        <Roll s={17}>
          <path d={ground(ROAD - 24, 2, 2, 3)} fill="url(#ps-yard)" />
          <Pine x={14} y={ROAD - 14} h={78} /><House x={42} wall="#A8553F" trim="#5E2D22" chimney /><Lamp x={150} /><House x={196} w={90} wall="#C9BFA8" trim="#55616A" tall={44} /><Pine x={312} y={ROAD - 14} h={66} /><Pine x={336} y={ROAD - 12} h={90} /><House x={376} w={78} wall="#54758A" trim="#27404F" chimney /><Lamp x={482} />
          <path d={ground(ROAD - 14, 2.4, 5, 8, 1)} fill="#EEF4F6" />
        </Roll>
        {/* the road: bare behind the plow, snowed under ahead of it */}
        <rect y={ROAD - 4} width={W} height={H - ROAD + 4} fill="#3A4850" />
        <Roll s={5.2}>{[0, 104, 208, 312, 416].map((x) => <rect key={x} x={x + 10} y={ROAD + 12} width="46" height="3.2" rx="1.6" fill="#E8C77A" opacity=".8" />)}{[30, 88, 150, 247, 300, 377, 440, 500].map((x, i) => <ellipse key={x} cx={x} cy={ROAD + 3 + (i % 3) * 9} rx={9 + (i % 4) * 4} ry="1.3" fill="#DDE8EC" opacity=".38" />)}</Roll>
        <path d={`M236 ${ROAD - 9}Q300 ${ROAD - 13} ${W} ${ROAD - 9}V${H}H214Q250 ${ROAD + 16} 236 ${ROAD - 9}Z`} fill="#F4F8F9" />
        <g clipPath="url(#ps-ahead)"><Roll s={5.2}>{[0, 130, 260, 390].map((x) => <path key={x} d={`M${x + 20} ${ROAD + 5}q26 -5 54 0M${x + 60} ${ROAD + 14}q20 -4 40 0`} stroke="#C5D5DC" strokeWidth="1.6" fill="none" strokeLinecap="round" />)}</Roll></g>
        <Truck />
        {/* snow rolling off the blade */}
        <path className="ps-pile" d={`M238 ${ROAD + 7}Q236 ${ROAD - 24} 254 ${ROAD - 23}Q264 ${ROAD - 30} 273 ${ROAD - 16}Q290 ${ROAD - 14} 294 ${ROAD + 7}Z`} fill="#FFFFFF" /><path d={`M246 ${ROAD - 6}q9 -10 18 -4M262 ${ROAD + 1}q9 -7 18 -2`} stroke="#C5D5DC" strokeWidth="1.8" fill="none" strokeLinecap="round" />
        {FLING.map(([d, x, y, r], i) => <circle key={i} className="ps-fling" cx="250" cy={ROAD - 18} r={r} fill="#fff" style={{ "--x": `${x}px`, "--y": `${y}px`, animationDelay: `${-d * 1.05}s` }} />)}
        {/* the near snowbank */}
        <Roll s={3.6}><path d={ground(H - 15, 3.2, 4, 7, 2)} fill="#FFFFFF" /></Roll>
        {FLAKES.map(([x, r, s, d], i) => <circle key={i} className="ps-flake" cx={x} cy="0" r={r} fill="#fff" opacity={.5 + (i % 5) / 10} style={{ animationDuration: `${s}s`, animationDelay: `${d}s`, "--rest": `${(i * 61) % H}px` }} />)}
      </svg>
    </div>
  );
}
