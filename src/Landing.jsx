// DRIFT — marketing homepage (driftplowing.com front door).
//
// Art direction: "storm night on the Twin Ports", kept calm. Always dark on purpose
// (it's the brand moment; the app itself follows the phone's light/dark setting).
//   Display: Big Shoulders Display — ONLY for the hero headline and big numbers.
//   Headings + body: Instrument Sans, sentence case, tight tracking.
//   Mono: IBM Plex Mono, used sparingly for small readouts.
// Sections fade up as they scroll in (html.rv-on, set by the page; nothing is
// hidden if JavaScript doesn't run). Reviews show only once REVIEWS has real quotes.
// Signature moment: the headline loads buried in snow and a plow blade clears it.
// Everything here is honest — no invented reviews, counts or ETAs. The forecast
// strip is real (National Weather Service via /api/weather).
import React, { useState, useEffect, useRef, useMemo } from "react";
import EmojiIcon from "./Icon.jsx";
import { MAP_ENABLED, MAPBOX_TOKEN } from "./mapConfig.js"; // map LIBRARY loads on scroll
import "mapbox-gl/dist/mapbox-gl.css"; // ...but the CSS must be static, or the map canvas collapses (blank box)
import { fetchSnowForecast } from "./lib/weather.js";
import { SIZES, estimateRange, estimateTotal } from "./lib/estimate.js";
import { REVIEWS } from "./lib/reviews.js";

// Search pages (static HTML in /public, built by scripts/seo-pages.mjs).
const CITY_PAGES = [["Duluth", "snow-plowing-duluth-mn"], ["Superior", "snow-removal-superior-wi"], ["Hermantown", "snow-plowing-hermantown-mn"],
  ["Proctor", "snow-plowing-proctor-mn"], ["Esko", "snow-plowing-esko-mn"], ["Cloquet", "snow-plowing-cloquet-mn"]];
const GUIDE_PAGES = [
  ["What plowing costs in Duluth", "snow-plowing-cost-duluth", "Per-storm prices by driveway size, and why hills and deep snow cost more."],
  ["Duluth's 24-hour sidewalk rule", "guides/duluth-sidewalk-snow-rules", "How much you have to clear, by when, and what happens if you don't."],
  ["Winter parking & snow emergencies", "guides/duluth-winter-parking", "This week's side of the street, the 2026–27 odd/even calendar, and what to do in a snow emergency."]];
const EX = estimateTotal(650); // the 2-car example used on this page
const DRV = Math.round(EX.offer * 0.8) + 10; // driver: 80% of the offer + the $10 call-out

// ---------- tokens (light "birch / paper", Uber-style; pine accents) ----------
// The page is mostly a warm paper base with a couple of dark pine "rooms"
// (hero, drivers, service map, final CTA) handled per-section below. Token names
// are kept so the whole file re-themes from here; `amber` now reads as pine for
// headline accents, while buttons use `btn`/`gold` for the gold CTA color.
const L = {
  bg: "#F7F4ED",        // paper
  bg2: "#F1ECE1",       // birch (slightly deeper band)
  panel: "#FFFFFF",     // cards
  panel2: "#FBF9F4",    // card alt
  line: "rgba(22,32,27,.10)",
  lineHard: "rgba(22,32,27,.18)",
  ice: "#16201B",       // ink (primary text)
  mist: "#5A6560",      // secondary text
  dim: "#8A938C",       // tertiary text
  amber: "#2F6E57",     // ACCENT — now pine (headline words, kickers, marks)
  amberHot: "#2F6E57",
  onAmber: "#F4F1EA",   // text on pine
  gold: "#FFB020",      // the gold CTA color
  goldHot: "#FFD166",
  onGold: "#1A1204",
  steel: "#2F6E57",
  good: "#2F8E5E",
  snow: "#FFFFFF",      // receipt stays white
  // dark-room tokens (hero, drivers, map, CTA)
  night: "#15241C",
  night2: "#0F1C15",
  cream: "#F4F1EA",
};
const DISPLAY = '"Big Shoulders Display", Impact, "Arial Narrow", sans-serif';
const BODY = '"Instrument Sans", -apple-system, system-ui, "Segoe UI", sans-serif';
const MONO = '"IBM Plex Mono", ui-monospace, "SF Mono", Menlo, monospace';
const H2 = { font: `600 clamp(34px,4.6vw,56px)/1.04 ${BODY}`, letterSpacing: "-.035em", color: L.ice, margin: 0 };
const H3 = { font: `600 20px/1.25 ${BODY}`, letterSpacing: "-.015em", color: L.ice, margin: 0 };
const Kicker = ({ children }) => <div style={{ font: `600 14px ${BODY}`, color: L.amber, marginBottom: 14, letterSpacing: "-.005em" }}>{children}</div>;

// ---------- building blocks ----------
function Btn({ children, onClick, ghost, big, style }) {
  return (
    <button onClick={onClick} className={ghost ? "lp-btn lp-btn-ghost" : "lp-btn"} style={{
      display: "inline-flex", alignItems: "center", justifyContent: "center", gap: 10, cursor: "pointer",
      font: `600 ${big ? 17 : 15}px ${BODY}`, letterSpacing: "-.005em", borderRadius: 999,
      padding: big ? "17px 28px" : "11px 20px", whiteSpace: "nowrap",
      background: ghost ? "transparent" : L.gold, color: ghost ? L.ice : L.onGold,
      border: ghost ? `1.5px solid ${L.lineHard}` : "1.5px solid transparent",
      WebkitTapHighlightColor: "transparent", ...style,
    }}>{children}</button>
  );
}

const Mono = ({ children, style }) => (
  <span style={{ font: `500 12px/1 ${MONO}`, letterSpacing: ".08em", textTransform: "uppercase", ...style }}>{children}</span>
);

// ---------- falling snow (two depths for parallax) ----------
function Snow({ count = 40, near = false }) {
  const flakes = useMemo(() => Array.from({ length: count }, () => ({
    size: near ? 3 + Math.random() * 4 : 1.5 + Math.random() * 2.5,
    left: Math.random() * 100,
    dur: near ? 7 + Math.random() * 6 : 12 + Math.random() * 12,
    delay: -Math.random() * 20,
    drift: (Math.random() - .5) * (near ? 80 : 40),
    op: near ? .35 + Math.random() * .4 : .15 + Math.random() * .3,
    blur: near ? (Math.random() < .3 ? 1.5 : 0) : 0,
  })), [count, near]);
  return (
    <div aria-hidden className="lp-snow" style={{ position: "absolute", inset: 0, overflow: "hidden", pointerEvents: "none" }}>
      {flakes.map((f, i) => (
        <span key={i} style={{
          position: "absolute", top: -12, left: `${f.left}%`, width: f.size, height: f.size, borderRadius: "50%",
          background: L.snow, opacity: f.op, filter: f.blur ? `blur(${f.blur}px)` : undefined,
          "--drift": `${f.drift}px`, animation: `lp-fall ${f.dur}s linear ${f.delay}s infinite`,
        }} />
      ))}
    </div>
  );
}

// ---------- the headline that gets plowed ----------
// "PLOWED." starts dusted in snow. A little plow truck drives across the word;
// everything behind its blade turns clean amber, with snow spraying off the blade.
function PlowTruck() {
  return (
    <svg viewBox="0 0 170 74" width="100%" height="100%" style={{ display: "block", overflow: "visible" }}>
      <defs>
        <linearGradient id="lpBody" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#4A6284" /><stop offset="1" stopColor="#24324A" />
        </linearGradient>
        <linearGradient id="lpBladeG" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="#B8760A" /><stop offset=".55" stopColor="#FFB020" /><stop offset="1" stopColor="#FFD166" />
        </linearGradient>
        <radialGradient id="lpBeam" cx="0" cy=".5" r="1">
          <stop offset="0" stopColor="#FFF4D6" stopOpacity=".55" /><stop offset="1" stopColor="#FFF4D6" stopOpacity="0" />
        </radialGradient>
      </defs>
      {/* headlight beam */}
      <path d="M140 34 L200 18 L200 52 Z" fill="url(#lpBeam)" />
      {/* bed + cab + hood */}
      <rect x="8" y="30" width="72" height="22" rx="3" fill="url(#lpBody)" />
      <path d="M80 52 V20 Q80 12 88 12 H110 Q116 12 119 18 L126 30 H138 Q142 30 142 34 V52 Z" fill="url(#lpBody)" />
      <path d="M88 16 H108 Q112 16 114 20 L119 30 H88 Z" fill="#9CC3EA" opacity=".55" />
      <rect x="8" y="30" width="72" height="3" fill="#6F88AA" opacity=".6" />
      {/* beacon */}
      <rect x="95" y="7" width="12" height="5" rx="2" fill="#FFB020" />
      <circle cx="101" cy="7" r="9" fill="#FFB020" opacity=".35" className="lp-strobe" />
      {/* headlight */}
      <rect x="137" y="33" width="5" height="4" rx="1" fill="#FFF4D6" />
      {/* plow frame + blade */}
      <path d="M142 44 H152 M142 50 H150" stroke="#1B2433" strokeWidth="3" strokeLinecap="round" />
      <path d="M150 24 Q168 40 158 66 L150 66 Q155 44 146 28 Z" fill="url(#lpBladeG)" />
      <path d="M150 24 Q168 40 158 66" fill="none" stroke="#FFE3A3" strokeWidth="1.2" opacity=".8" />
      {/* wheels */}
      {[36, 112].map((cx) => (
        <g key={cx}>
          <circle cx={cx} cy="56" r="11" fill="#0A0D13" stroke="#3A4658" strokeWidth="2" />
          <circle cx={cx} cy="56" r="4" fill="#5D6E86" />
        </g>
      ))}
    </svg>
  );
}

function PlowedHeadline() {
  return (
    <span style={{ display: "block", margin: "0 0 18px", position: "relative", lineHeight: .86, textAlign: "center", letterSpacing: "-.32px", textTransform: "uppercase" }}>
      <span style={{ display: "block", font: `800 clamp(46px,7vw,84px)/.9 ${DISPLAY}`, color: L.ice }}>Your driveway,</span>
      <span className="lp-word" style={{ position: "relative", display: "inline-block", textAlign: "left", font: `900 min(26vw,clamp(92px,14vw,168px))/.84 ${DISPLAY}`,
        paddingRight: ".04em", paddingBottom: ".06em" }}>
        {/* snow-covered word (underneath) */}
        <span className="lp-snowword" aria-hidden>Plowed.</span>
        {/* clean amber word, revealed behind the blade */}
        <span className="lp-clean" style={{ position: "absolute", left: 0, top: 0, right: 0, bottom: 0, color: L.amber }}>Plowed.</span>
        {/* the truck */}
        <span aria-hidden className="lp-truck" style={{ position: "absolute", bottom: "-.03em", width: ".95em", height: ".42em", zIndex: 2,
          filter: "drop-shadow(0 .03em .05em rgba(0,0,0,.55))" }}>
          <PlowTruck />
          {/* snow thrown off the blade */}
          <span className="lp-spray" style={{ position: "absolute", right: "-.04em", bottom: ".04em", width: ".2em", height: ".3em" }}>
            {[0, 1, 2, 3, 4, 5, 6].map((k) => (
              <i key={k} style={{ position: "absolute", left: 0, bottom: 0, width: k % 2 ? ".035em" : ".05em", height: k % 2 ? ".035em" : ".05em",
                borderRadius: "50%", background: "#F2F7FC", animation: `lp-spray .55s ${k * .08}s ease-out infinite`,
                "--sx": `${.08 + (k % 3) * .06}em`, "--sy": `${-.12 - (k % 4) * .05}em` }} />
            ))}
          </span>
          {/* little berm of snow being pushed */}
          <span style={{ position: "absolute", right: "-.1em", bottom: "-.01em", width: ".16em", height: ".07em", borderRadius: "50% 50% 0 0",
            background: "linear-gradient(#FFFFFF,#CFDCE8)", opacity: .85, filter: "blur(.6px)" }} />
        </span>
      </span>
    </span>
  );
}

// ---------- live forecast strip (real NWS data, or nothing) ----------
function ForecastStrip() {
  const [f, setF] = useState(null);
  useEffect(() => { fetchSnowForecast().then(setF); }, []);
  if (!f) return null;
  const snowy = f.next24 >= 1;
  return (
    <div className="lp-rise" style={{ animationDelay: "1.5s", display: "inline-flex", alignItems: "center", gap: 12, flexWrap: "wrap",
      marginTop: 30, padding: "11px 16px", borderRadius: 12, background: L.panel, border: `1px solid ${L.line}` }}>
      <span style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>
        <span className="lp-live" style={{ width: 8, height: 8, borderRadius: "50%", background: snowy ? L.amber : L.good }} />
        <Mono style={{ color: L.dim }}>NWS · Duluth</Mono>
      </span>
      <Mono style={{ color: snowy ? L.amberHot : L.ice }}>
        {snowy ? `Next 24 hrs: ${f.range24 || `${f.next24}"`} of snow` : "Next 24 hrs: no snow expected"}
      </Mono>
      <span style={{ font: `400 13px ${BODY}`, color: L.mist }}>{snowy ? "Book early — drivers fill up fast." : "Set up now, before the next one."}</span>
    </div>
  );
}

// ---------- start here (hero) ----------
// Pick an address (or use GPS) and the app's map opens right on their house. No
// price calculator here on purpose: the price comes from outlining the driveway.
const milesApart = (a, b, c, d) => {
  const r = (x) => (x * Math.PI) / 180, h = Math.sin(r(c - a) / 2) ** 2 + Math.cos(r(a)) * Math.cos(r(c)) * Math.sin(r(d - b) / 2) ** 2;
  return 7917.6 * Math.asin(Math.sqrt(h));
};
function MapStart({ onStart }) {
  const [q, setQ] = useState("");
  const [sugs, setSugs] = useState([]);
  const [place, setPlace] = useState(null);
  const [msg, setMsg] = useState("");
  const [finding, setFinding] = useState(false);
  useEffect(() => {
    if (!MAP_ENABLED || q.trim().length < 4 || place?.address === q) { setSugs([]); return; }
    const t = setTimeout(async () => {
      try {
        const u = `https://api.mapbox.com/geocoding/v5/mapbox.places/${encodeURIComponent(q)}.json?access_token=${MAPBOX_TOKEN}` +
          "&autocomplete=true&types=address&country=us&proximity=-92.1,46.78&bbox=-92.9,46.45,-91.7,47.1&limit=5";
        const j = await (await fetch(u)).json();
        setSugs((j.features || []).map((f) => {
          const ctx = (k) => (f.context || []).find((c) => c.id.startsWith(k))?.text;
          return { address: f.place_name.replace(/, United States$/, ""), lng: f.center[0], lat: f.center[1], town: ctx("place"), hood: ctx("neighborhood") };
        }));
      } catch { setSugs([]); }
    }, 220);
    return () => clearTimeout(t);
  }, [q]);
  const go = (p) => {
    try {
      if (p) localStorage.setItem("drift.prefill", JSON.stringify({ address: p.address, center: { lat: p.lat, lng: p.lng } }));
      else localStorage.removeItem("drift.prefill");   // don't reopen an address from an earlier visit
    } catch { /* private mode: they can search again on the map */ }
    onStart();
  };
  const covered = (lat, lng) => TOWNS.some(([, a, b]) => milesApart(a, b, lat, lng) < 12);
  // Picking an address is the whole step: go straight to the map.
  const pick = (s) => {
    const inArea = covered(s.lat, s.lng);
    setPlace({ ...s, inArea }); setQ(s.address); setSugs([]); setMsg("");
    if (inArea) go(s);
  };
  const start = () => {
    if (place && !place.inArea) return;
    if (!place && q.trim() && sugs.length) { setMsg("Tap your address in the list."); return; }
    go(place);
  };
  const locate = () => {
    if (!navigator.geolocation) { setMsg("Your device won't share its location. Type your address instead."); return; }
    setFinding(true); setMsg("");
    navigator.geolocation.getCurrentPosition(async (p) => {
      const lat = p.coords.latitude, lng = p.coords.longitude;
      if (!covered(lat, lng)) { setFinding(false); setMsg("You're outside our area right now. Type the address you want plowed."); return; }
      let address = "";
      try {
        const j = await (await fetch(`https://api.mapbox.com/geocoding/v5/mapbox.places/${lng},${lat}.json?types=address&limit=1&access_token=${MAPBOX_TOKEN}`)).json();
        address = (j.features?.[0]?.place_name || "").replace(/, United States$/, "");
      } catch { /* the map still opens in the right place */ }
      go({ address, lat, lng });
    }, (e) => { setFinding(false); setMsg(e.code === 1 ? "Location is blocked. Type your address instead." : "Couldn't find you. Type your address instead."); },
    { enableHighAccuracy: true, timeout: 12000, maximumAge: 30000 });
  };
  const note = place && !place.inArea ? "That's outside our area for now. We're in the Twin Ports, Hermantown, Proctor, Esko and Cloquet." : msg;
  return (
    // position + z-index: the address list has to sit on top of whatever comes next on the page
    <div id="start" className="lp-pc" style={{ position: "relative", zIndex: 10, width: "100%", maxWidth: 480, margin: "0 auto" }}>
      <div style={{ position: "relative" }}>
        <span aria-hidden style={{ position: "absolute", left: 16, top: 19, color: L.mist, display: "flex" }}><EmojiIcon e="pin" s={20} /></span>
        <input id="start-address" value={q} onChange={(e) => { setQ(e.target.value); setMsg(""); if (place) setPlace(null); }} placeholder="Your address"
          onKeyDown={(e) => { if (e.key === "Enter") { if (sugs.length) pick(sugs[0]); else start(); } }}
          aria-label="Your address" aria-describedby="start-note" autoComplete="street-address" style={{ width: "100%", boxSizing: "border-box", height: 58, padding: "0 16px 0 46px",
            borderRadius: 16, background: L.panel, border: `1.5px solid ${L.lineHard}`, color: L.ice, font: `400 17px ${BODY}`, outline: "none" }} />
        {sugs.length > 0 && (
          <div role="listbox" aria-label="Addresses" style={{ position: "absolute", zIndex: 5, left: 0, right: 0, top: 64, borderRadius: 16, overflow: "hidden",
            background: L.panel, border: `1px solid ${L.lineHard}`, boxShadow: "0 16px 36px rgba(22,32,27,.2)" }}>
            {sugs.map((s) => (
              <button key={s.address} role="option" aria-selected="false" onClick={() => pick(s)} style={{ display: "block", width: "100%", textAlign: "left", padding: "14px 16px", minHeight: 48,
                background: "none", border: "none", borderBottom: `1px solid ${L.line}`, color: L.ice, font: `400 15px/1.35 ${BODY}`, cursor: "pointer" }}>{s.address}</button>
            ))}
          </div>
        )}
      </div>
      <div id="start-note" aria-live="polite" style={{ font: `500 14px/1.45 ${BODY}`, color: "#9A4A12", textAlign: "center", margin: note ? "10px 0 0" : 0 }}>{note}</div>
      <Btn big onClick={start} style={{ width: "100%", height: 58, marginTop: 10 }}>See my price</Btn>
      <div style={{ font: `600 15px/1.45 ${BODY}`, color: L.ice, textAlign: "center", marginTop: 12 }}>You're only charged after the job is done.</div>
      <div style={{ textAlign: "center", marginTop: 4 }}>
        <button className="lp-link" onClick={locate} disabled={finding} style={{ display: "inline-flex", alignItems: "center", gap: 7, minHeight: 44, padding: "0 12px", color: L.amber, font: `600 15px ${BODY}` }}>
          <EmojiIcon e="target" s={17} /> {finding ? "Finding you…" : "Use my location"}</button>
      </div>
      <div style={{ font: `400 14px/1.5 ${BODY}`, color: L.mist, textAlign: "center", marginTop: 2 }}>Example: 2-car driveway, ${EX.total} total</div>
    </div>
  );
}
// Any other "See my price" button on the page brings them back to the address box.
const toAddress = () => {
  const el = document.getElementById("start-address"); if (!el) return;
  el.focus({ preventScroll: true });
  window.scrollTo({ top: 0, behavior: "smooth" });
};
// Phones: once the address box has scrolled away, keep a button in reach.
function StickyStart() {
  const [show, setShow] = useState(false);
  useEffect(() => {
    const el = document.getElementById("start");
    if (!el || !("IntersectionObserver" in window)) return;
    const io = new IntersectionObserver(([e]) => setShow(!e.isIntersecting && e.boundingClientRect.top < 0));
    io.observe(el);
    return () => io.disconnect();
  }, []);
  return (
    <div className="lp-sticky" inert={show ? undefined : ""} style={{ transform: show ? "none" : "translateY(110%)" }}>
      <Btn big onClick={toAddress} style={{ width: "100%", height: 54 }}>See my price</Btn>
    </div>
  );
}

// Promise strip: plain facts (never customer or driver counts).
// Local-news press band — editorial trust section with real pull-quotes from
// the launch-day coverage. Social proof that answers "is this legit?" instantly.
const PRESS = [
  { outlet: "FOX 21", quote: "A new on-demand snow removal service that connects customers with nearby snowplow drivers.",
    href: "https://www.fox21online.com/news/local/new-on-demand-snow-removal-service-available-in-twin-ports/article_92824b57-b220-483b-905f-5f2e606a4cd8.html" },
  { outlet: "Northern News Now", quote: "A Duluth man launches an on-demand service connecting Northland property owners with independent plowers.",
    href: "https://www.northernnewsnow.com/2026/12/02/duluth-man-launches-on-demand-snow-removal-service/" },
];
// One line under the main button; the full quotes are in PressBand further down.
function PressLine() {
  return (
    <div className="lp-pc" style={{ display: "flex", flexWrap: "wrap", justifyContent: "center", alignItems: "center", columnGap: 14, marginTop: 10, font: `400 14px ${BODY}`, color: L.mist }}>
      <span>As seen on</span>
      {PRESS.map(({ outlet, href }) => (
          <a key={outlet} href={href} target="_blank" rel="noopener" aria-label={`Read the ${outlet} story about DRIFT`}
            style={{ display: "inline-flex", alignItems: "center", minHeight: 44, font: `700 15px ${BODY}`, color: L.ice, textDecoration: "underline", textDecorationColor: L.lineHard, textUnderlineOffset: 4 }}>{outlet}</a>
      ))}
    </div>
  );
}
function PressBand() {
  return (
    <div style={{ borderTop: `1px solid ${L.line}`, borderBottom: `1px solid ${L.line}`, background: L.bg2, position: "relative", overflow: "hidden" }}>
      {/* faint amber glow for a touch of warmth */}
      <div aria-hidden style={{ position: "absolute", inset: 0, background: `radial-gradient(60% 120% at 15% 0%, ${L.amber}0E, transparent 60%)`, pointerEvents: "none" }} />
      <div className="lp-press" style={{ position: "relative", maxWidth: 1120, margin: "0 auto", padding: "40px 22px",
        display: "grid", gridTemplateColumns: "auto 1fr", gap: 40, alignItems: "center" }}>
        {/* left rail: the label */}
        <div className="lp-press-rail" style={{ display: "flex", flexDirection: "column", gap: 6, borderRight: `1px solid ${L.line}`, paddingRight: 36 }}>
          <span style={{ font: `700 11px ${MONO}`, letterSpacing: ".18em", textTransform: "uppercase", color: L.amber }}>In the news</span>
          <span style={{ font: `900 34px/0.95 ${DISPLAY}`, letterSpacing: ".01em", color: L.ice, textTransform: "uppercase" }}>As seen<br className="lp-press-br" /><span className="lp-press-on"> on</span></span>
          <span style={{ font: `400 12px ${BODY}`, color: L.mist, marginTop: 4 }}>Launched Dec&nbsp;2026 · Twin&nbsp;Ports</span>
        </div>
        {/* right: outlet quote cards */}
        <div className="lp-press-cards" style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 16 }}>
          {PRESS.map(({ outlet, quote, href }) => (
            <a key={outlet} href={href} target="_blank" rel="noopener" className="lp-press-card"
              aria-label={`Read the ${outlet} story about DRIFT`}
              style={{ display: "flex", flexDirection: "column", justifyContent: "space-between", gap: 14, textDecoration: "none",
                padding: "20px 20px 18px", borderRadius: 16, border: `1px solid ${L.line}`, background: L.panel, transition: "border-color .2s, transform .15s" }}>
              <p style={{ margin: 0, font: `400 15px/1.5 ${BODY}`, color: L.ice }}>
                <span style={{ color: L.amber, font: `900 20px ${DISPLAY}`, marginRight: 2 }}>“</span>{quote}”
              </p>
              <span style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>
                <span style={{ font: `900 16px ${DISPLAY}`, letterSpacing: ".03em", color: L.ice }}>{outlet}</span>
                <span style={{ font: `600 12px ${BODY}`, color: L.mist }}>Read story →</span>
              </span>
            </a>
          ))}
        </div>
      </div>
    </div>
  );
}

function ProofBar() {
  const items = [["receipt", "No contracts", "Pay per storm, only when it's done"], ["pin", "6 towns", "Duluth to Superior to Cloquet"],
    ["camera", "Photo proof", "Before and after on every receipt"], ["pickup", "Local operators", "Neighbors with plows, not a call center"]];
  return (
    <div style={{ borderTop: `1px solid ${L.line}`, borderBottom: `1px solid ${L.line}`, background: L.bg2 }}>
      <div className="lp-proof" style={{ maxWidth: 1120, margin: "0 auto", padding: "0 22px", display: "grid", gridTemplateColumns: `repeat(${items.length},1fr)` }}>
        {items.map(([ic, t, d], i) => (
          <div key={t} style={{ display: "flex", gap: 12, alignItems: "flex-start", padding: "24px 18px 24px", paddingLeft: i ? 18 : 0, borderLeft: i ? `1px solid ${L.line}` : "none" }}>
            <span style={{ color: L.amber, marginTop: 1, flexShrink: 0 }}><EmojiIcon e={ic} s={19} /></span>
            <div><div style={{ font: `600 15px/1.3 ${BODY}`, color: L.ice }}>{t}</div>
              <div style={{ font: `400 13.5px/1.45 ${BODY}`, color: L.mist, marginTop: 3 }}>{d}</div></div>
          </div>
        ))}
      </div>
    </div>
  );
}

// ---------- reviews: real customer ratings from the app (shown once there are 5),
// or quotes added by hand in src/lib/reviews.js ----------
function Reviews() {
  const [live, setLive] = useState(null);
  useEffect(() => {
    fetch("/api/pay?action=reviews").then((r) => (r.ok ? r.json() : null)).then((d) => { if (d?.show) setLive(d); }).catch(() => {});
  }, []);
  const list = live?.reviews?.length ? live.reviews : REVIEWS;
  if (!live && !REVIEWS.length) return null;
  return (
    <Section kicker="From the neighborhood" title="What neighbors say." style={{ paddingTop: 40 }}>
      {live && (
        <div style={{ display: "flex", alignItems: "center", gap: 10, margin: "-6px 0 20px", font: `500 15px ${BODY}`, color: L.dim }}>
          <span style={{ display: "flex", gap: 2, color: L.amber }} aria-hidden>
            {Array.from({ length: 5 }, (_, i) => <svg key={i} width="16" height="16" viewBox="0 0 24 24" fill="currentColor" opacity={i < Math.round(live.average) ? 1 : .3}><path d="M12 2.5l2.9 6.1 6.6.8-4.9 4.6 1.3 6.6L12 17.3 6.1 20.6l1.3-6.6L2.5 9.4l6.6-.8z" /></svg>)}
          </span>
          <span><b style={{ color: L.ice }}>{live.average.toFixed(1)}</b> average from {live.count} customer ratings</span>
        </div>
      )}
      {list.length > 0 && <div className="lp-reviews" style={{ display: "grid", gridTemplateColumns: "repeat(3,1fr)", gap: 14 }}>
        {list.slice(0, 6).map((r, k) => (
          <figure key={k} className={live ? "rv in" : "rv"} style={{ margin: 0, background: L.panel, border: `1px solid ${L.line}`, borderRadius: 20, padding: "24px 22px",
            display: "flex", flexDirection: "column", gap: 18, transitionDelay: `${(k % 3) * 80}ms` }}>
            <div aria-label={`${r.stars || 5} out of 5 stars`} style={{ display: "flex", gap: 3, color: L.amber }}>
              {Array.from({ length: r.stars || 5 }, (_, i) => <svg key={i} width="15" height="15" viewBox="0 0 24 24" fill="currentColor" aria-hidden><path d="M12 2.5l2.9 6.1 6.6.8-4.9 4.6 1.3 6.6L12 17.3 6.1 20.6l1.3-6.6L2.5 9.4l6.6-.8z" /></svg>)}
            </div>
            <blockquote style={{ margin: 0, font: `400 17px/1.55 ${BODY}`, color: L.ice, letterSpacing: "-.005em", flex: 1 }}>“{r.quote}”</blockquote>
            <figcaption style={{ display: "flex", alignItems: "center", gap: 11 }}>
              <span aria-hidden style={{ width: 36, height: 36, borderRadius: "50%", display: "grid", placeItems: "center", background: L.panel2,
                border: `1px solid ${L.line}`, font: `600 14px ${BODY}`, color: L.amber }}>{r.name.trim()[0]}</span>
              <span><span style={{ display: "block", font: `600 14.5px ${BODY}`, color: L.ice }}>{r.name}</span>
                <span style={{ display: "block", font: `400 13px ${BODY}`, color: L.dim }}>{[r.area, r.service].filter(Boolean).join(" · ")}</span></span>
            </figcaption>
          </figure>
        ))}
      </div>}
    </Section>
  );
}

// ---------- phone demo (three real app screens) ----------
const DEMO = [
  { key: "map", tag: "Step 1 · Map it", title: "Outline your driveway" },
  { key: "price", tag: "Step 2 · Book it", title: "One tap per storm" },
  { key: "track", tag: "Step 3 · Track it", title: "Watch your plow arrive" },
];
// The phone demo is a DARK device, so it needs its own light-on-dark colors
// (the page's L tokens are now dark ink for the light theme).
const P = { ice: "#EEF3F8", mist: "#9BA7B7", dim: "#7C899B", amber: "#FFB020", onAmber: "#1A1204", good: "#3DDC84", steel: "#7FA7D6" };
function PhoneDemo() {
  const [i, setI] = useState(0);
  const [paused, setPaused] = useState(false);
  const t = useRef(null);
  useEffect(() => {
    if (paused) return;
    t.current = setTimeout(() => setI((v) => (v + 1) % DEMO.length), 4200);
    return () => clearTimeout(t.current);
  }, [i, paused]);
  const key = DEMO[i].key;
  return (
    <div style={{ position: "relative", width: 300, maxWidth: "82vw", margin: "0 auto" }}
      onMouseEnter={() => setPaused(true)} onMouseLeave={() => setPaused(false)}>
      {/* beacon glow behind the phone */}
      <div aria-hidden className="lp-beacon" style={{ position: "absolute", inset: "-18% -30%", borderRadius: "50%",
        background: `radial-gradient(closest-side, ${P.amber}38, transparent 70%)`, zIndex: 0 }} />
      <div style={{ position: "relative", zIndex: 1, borderRadius: 46, padding: 10, background: "linear-gradient(160deg,#2A313D,#12161E 40%,#0B0E14)",
        border: `1px solid ${L.lineHard}`, boxShadow: "0 40px 80px rgba(0,0,0,.6), inset 0 1px 0 rgba(255,255,255,.08)", transform: "rotate(-2.5deg)" }}>
        <div style={{ borderRadius: 37, overflow: "hidden", background: "#0A0A0B", aspectRatio: "9/17.4", position: "relative" }}>
          <div style={{ position: "absolute", top: 9, left: "50%", transform: "translateX(-50%)", width: 86, height: 22, background: "#000", borderRadius: 12, zIndex: 5 }} />
          <div style={{ display: "flex", justifyContent: "space-between", padding: "12px 22px 0", font: `600 10px ${BODY}`, color: P.ice }}>
            <span>9:41</span><span style={{ color: P.mist }}>DRIFT</span>
          </div>
          <div key={i} style={{ padding: "18px 15px 34px", animation: "lp-fadeUp .5s ease" }}>
            <div style={{ font: `600 11px ${BODY}`, color: P.amber }}>{DEMO[i].tag}</div>
            <div style={{ font: `600 20px/1.15 ${BODY}`, letterSpacing: "-.02em", color: P.ice, margin: "8px 0 14px" }}>{DEMO[i].title}</div>
            {key === "map" ? <DemoMap /> : key === "price" ? <DemoPrice /> : <DemoTrack />}
          </div>
          <div style={{ position: "absolute", bottom: 4, left: 0, right: 0, display: "flex", gap: 0, justifyContent: "center" }}>
            {DEMO.map((d, k) => (
              <button key={d.key} onClick={() => setI(k)} aria-label={d.title} style={{ minWidth: 26, height: 26, border: "none", cursor: "pointer",
                padding: 0, background: "none", display: "grid", placeItems: "center" }}>
                <span style={{ width: k === i ? 22 : 7, height: 7, borderRadius: 6, background: k === i ? P.amber : "#2A2F38", transition: "all .3s" }} /></button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
function AerialLot({ drawn = false }) {
  // A believable top-down satellite-style lot: lawn with mowing stripes, a
  // neighbor's roof, a paved street, and a driveway strip running to the house.
  return (
    <svg viewBox="0 0 130 100" preserveAspectRatio="xMidYMid slice" style={{ position: "absolute", inset: 0, width: "100%", height: "100%" }}>
      <defs>
        <linearGradient id="lpLawn" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#4a6b3f" /><stop offset="1" stopColor="#38562f" /></linearGradient>
      </defs>
      {/* lawn */}
      <rect x="0" y="0" width="130" height="100" fill="url(#lpLawn)" />
      {/* mowing stripes */}
      {[8, 24, 40, 56, 72, 88, 104, 120].map((x) => <rect key={x} x={x} y="0" width="8" height="100" fill="#000" opacity=".05" />)}
      {/* a few trees (dark canopies) */}
      <circle cx="16" cy="18" r="9" fill="#24401f" /><circle cx="112" cy="80" r="11" fill="#24401f" /><circle cx="22" cy="86" r="7" fill="#24401f" />
      {/* street along the bottom */}
      <rect x="0" y="88" width="130" height="12" fill="#3b3f45" />
      <rect x="0" y="93" width="130" height="1.4" fill="#c9b24a" opacity=".55" />
      {/* the house roof (asphalt-shingle grey, with a ridge line) */}
      <g>
        <rect x="46" y="18" width="42" height="30" rx="1.5" fill="#6d6f74" />
        <rect x="46" y="18" width="42" height="30" rx="1.5" fill="none" stroke="#4c4e52" strokeWidth="1" />
        <path d="M67 18 V48" stroke="#565a60" strokeWidth="1.4" />
      </g>
      {/* driveway: paved strip from street up to the house */}
      <path d="M52 48 H74 L72 88 H54 Z" fill="#9a9ea6" />
      <path d="M52 48 H74 L72 88 H54 Z" fill="#000" opacity=".06" />
      {/* the outlined driveway — traces the real paved strip */}
      <polygon points="52,49 74,49 72,87 54,87" fill={`${P.amber}2A`} stroke={P.amber} strokeWidth="2"
        strokeDasharray="220" strokeDashoffset={drawn ? "220" : "0"}
        style={drawn ? { animation: "lp-draw 2.2s ease forwards" } : undefined} />
      {drawn && [[52, 49], [74, 49], [72, 87], [54, 87]].map(([x, y]) => <circle key={`${x}${y}`} cx={x} cy={y} r="3" fill={P.amber} stroke="#fff" strokeWidth="1" />)}
    </svg>
  );
}
function DemoMap() {
  return (
    <div>
      <div style={{ position: "relative", borderRadius: 12, overflow: "hidden", aspectRatio: "1.3", border: `1px solid ${L.line}` }}>
        <AerialLot drawn />
        <div style={{ position: "absolute", bottom: 8, left: 8, background: "rgba(10,12,16,.85)", borderRadius: 8, padding: "5px 9px" }}>
          <Mono style={{ color: P.ice, fontSize: 9 }}>620 sq ft</Mono></div>
      </div>
      <div style={{ font: `400 11px/1.45 ${BODY}`, color: P.mist, marginTop: 10 }}>Tap the corners of your drive. No measuring, no phone calls.</div>
      <div style={{ display: "grid", gap: 6, marginTop: 12 }}>
        {[["Driveway", "620 sq ft", P.amber], ["Hazards", "Curb at the street", P.mist]].map(([k, v, c]) => (
          <div key={k} style={{ display: "flex", alignItems: "center", gap: 8, padding: "8px 10px", borderRadius: 9, background: "#14181F", border: "1px solid #20252E" }}>
            <span style={{ width: 7, height: 7, borderRadius: 2, background: c }} />
            <span style={{ font: `500 10px ${BODY}`, color: P.mist, flex: 1 }}>{k}</span>
            <span style={{ font: `600 10px ${BODY}`, color: P.ice }}>{v}</span>
          </div>
        ))}
      </div>
      <div style={{ marginTop: 12, background: P.amber, color: P.onAmber, borderRadius: 999, padding: "10px 0", textAlign: "center", font: `700 12px ${BODY}` }}>Save my driveway</div>
    </div>
  );
}
function Row({ l, v, strong }) {
  return <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", padding: "3px 0" }}>
    <span style={{ font: `${strong ? 600 : 400} ${strong ? 13 : 12}px ${BODY}`, color: strong ? P.ice : P.mist }}>{l}</span>
    <span style={{ font: `${strong ? 800 : 500} ${strong ? 20 : 12}px ${strong ? DISPLAY : MONO}`, color: P.ice }}>{v}</span>
  </div>;
}
function DemoPrice() {
  return (
    <div>
      <div style={{ position: "relative", borderRadius: 12, overflow: "hidden", height: 100, border: `1px solid ${L.line}` }}>
        <AerialLot />
        <div style={{ position: "absolute", inset: 0, background: "linear-gradient(180deg,transparent 45%,rgba(0,0,0,.72))" }} />
        <div style={{ position: "absolute", left: 9, bottom: 8, display: "flex", alignItems: "center", gap: 5, font: `600 11px ${BODY}`, color: "#fff", textShadow: "0 1px 3px rgba(0,0,0,.7)" }}>
          <span style={{ width: 6, height: 6, borderRadius: "50%", background: P.amber, boxShadow: `0 0 0 3px ${P.amber}44` }} />1420 Woodland Ave</div>
        <div style={{ position: "absolute", right: 8, top: 8, font: `600 9px ${BODY}`, color: "#fff", padding: "4px 9px", borderRadius: 99, background: "rgba(8,10,14,.72)", border: "1px solid rgba(255,255,255,.14)" }}>Edit</div>
      </div>
      <div style={{ display: "flex", gap: 4, padding: 3, borderRadius: 9, background: "#15181E", marginTop: 8 }}>
        {["Driveway", "Sidewalk"].map((t, k) => <div key={t} style={{ flex: 1, textAlign: "center", padding: "5px 0", borderRadius: 7, font: `600 9.5px ${BODY}`,
          color: k ? P.mist : P.ice, background: k ? "transparent" : "#262A33" }}>{t}</div>)}
      </div>
      <div style={{ display: "flex", alignItems: "flex-end", justifyContent: "space-between", marginTop: 10 }}>
        <div><div style={{ font: `400 9.5px ${BODY}`, color: P.mist }}>Recommended price</div>
          <div style={{ font: `800 40px/.9 ${DISPLAY}`, color: P.ice, marginTop: 3 }}>${EX.total}</div></div>
        <div style={{ font: `600 9px ${BODY}`, color: P.ice, padding: "5px 8px", borderRadius: 99, background: "#15181E", border: "1px solid #262A33" }}>Up to 4" snow ▾</div>
      </div>
      <div style={{ font: `400 9px ${BODY}`, color: P.mist, marginTop: 6 }}>~20 min on site · charged when it's done · <span style={{ color: P.good }}>no contract</span></div>
      <div style={{ marginTop: 10, background: P.amber, color: P.onAmber, borderRadius: 999, padding: "11px 0", textAlign: "center", font: `700 12.5px ${BODY}` }}>Plow my driveway · ${EX.total}</div>
      <div style={{ textAlign: "center", font: `500 9.5px ${BODY}`, color: P.mist, marginTop: 8 }}>Change price or schedule for later ▾</div>
      <div style={{ marginTop: 14, borderRadius: 12, background: "#14181F", border: "1px solid #20252E", padding: "4px 11px" }}>
        {[["Your offer", `$${EX.offer}`], ["Driver call-out", "$10"], ["Booking fee", "$5"]].map(([k, v], i) => (
          <div key={k} style={{ display: "flex", justifyContent: "space-between", padding: "7px 0", borderTop: i ? "1px solid #20252E" : "none",
            font: `500 10px ${BODY}`, color: P.mist }}><span>{k}</span><span style={{ color: P.ice }}>{v}</span></div>
        ))}
      </div>
      <div style={{ font: `400 9px ${BODY}`, color: P.dim, marginTop: 8, textAlign: "center" }}>Card held now, charged only when it's done</div>
    </div>
  );
}
// A top-down driveway, snow-covered or freshly plowed — used in the before/after
// proof cards so they read like real aerial photos.
function DrivewayShot({ cleared }) {
  return (
    <svg viewBox="0 0 90 60" preserveAspectRatio="xMidYMid slice" style={{ position: "absolute", inset: 0, width: "100%", height: "100%" }}>
      {/* snowy lawn */}
      <rect width="90" height="60" fill={cleared ? "#dce4ea" : "#eef3f7"} />
      {[10, 26, 42, 58, 74].map((x) => <rect key={x} x={x} y="0" width="8" height="60" fill="#000" opacity=".03" />)}
      {/* roof */}
      <rect x="30" y="8" width="30" height="18" rx="1" fill="#6d6f74" /><path d="M45 8 V26" stroke="#565a60" strokeWidth="1" />
      {/* snow on roof */}
      {!cleared && <rect x="30" y="8" width="30" height="7" fill="#f4f8fb" opacity=".8" />}
      {/* driveway strip */}
      <path d="M34 26 H54 L52 58 H36 Z" fill={cleared ? "#8b9099" : "#e9eef3"} />
      {cleared && <path d="M34 26 H54 L52 58 H36 Z" fill="#000" opacity=".05" />}
      {/* snow piled to the side after plowing */}
      {cleared && <path d="M52 30 Q60 36 56 56 L52 56 Z" fill="#f4f8fb" />}
      <circle cx="12" cy="12" r="7" fill={cleared ? "#9fb098" : "#cdd8d0"} />
    </svg>
  );
}
function DemoTrack() {
  return (
    <div>
      {/* live: a plow truck clears the snowy driveway, cleared pavement revealed behind it */}
      <div style={{ position: "relative", borderRadius: 12, overflow: "hidden", aspectRatio: "1.7", border: "1px solid #262A33" }}>
        <svg viewBox="0 0 130 90" preserveAspectRatio="xMidYMid slice" style={{ position: "absolute", inset: 0, width: "100%", height: "100%" }}>
          {/* snowy property from above */}
          <rect width="130" height="90" fill="#e7eef4" />
          {[12, 30, 48, 66, 84, 102, 120].map((x) => <rect key={x} x={x} y="0" width="9" height="90" fill="#000" opacity=".03" />)}
          <circle cx="18" cy="16" r="10" fill="#cdd8d0" /><circle cx="112" cy="74" r="12" fill="#cdd8d0" />
          <rect x="0" y="80" width="130" height="10" fill="#9aa0a8" />
          {/* roof */}
          <rect x="44" y="14" width="42" height="26" rx="1.5" fill="#6d6f74" /><path d="M65 14 V40" stroke="#565a60" strokeWidth="1.2" />
          <rect x="44" y="14" width="42" height="9" fill="#f4f8fb" opacity=".75" />
          {/* driveway: snow on top, cleared pavement revealed behind the plow */}
          <path d="M50 40 H74 L72 80 H52 Z" fill="#e9eef3" />
          {/* cleared pavement grows downward as the plow passes */}
          <g style={{ animation: "lp-clear 4s ease-in-out infinite" }}>
            <path d="M50 40 H74 L72 80 H52 Z" fill="#8b9099" />
            <path d="M50 40 H74 L72 80 H52 Z" fill="#000" opacity=".05" />
          </g>
          {/* snow spray + plow truck driving down the driveway */}
          <g style={{ animation: "lp-plowdown 4s ease-in-out infinite" }}>
            <ellipse cx="62" cy="48" rx="13" ry="5" fill="#fff" opacity=".85" />
            <rect x="55" y="44" width="16" height="10" rx="2" fill="#2f3a4a" />
            <rect x="53" y="52" width="20" height="3.5" rx="1.5" fill={P.amber} />
            <circle cx="59" cy="54" r="2" fill="#0A0D13" /><circle cx="68" cy="54" r="2" fill="#0A0D13" />
          </g>
        </svg>
        <div style={{ position: "absolute", top: 8, right: 8, display: "flex", alignItems: "center", gap: 5, background: "rgba(10,12,16,.85)", borderRadius: 8, padding: "5px 9px" }}>
          <span style={{ width: 6, height: 6, borderRadius: "50%", background: P.good }} /><Mono style={{ color: "#EEF3F8", fontSize: 9 }}>Plowing now</Mono>
        </div>
      </div>
      <div style={{ display: "flex", justifyContent: "space-between", marginTop: 11, position: "relative" }}>
        <div style={{ position: "absolute", top: 9, left: 10, right: 10, height: 2, background: "#262A33" }} />
        <div style={{ position: "absolute", top: 9, left: 10, width: "55%", height: 2, background: P.amber }} />
        {["Sent", "Accepted", "En route", "Done"].map((s, k) => (
          <div key={s} style={{ position: "relative", zIndex: 1, textAlign: "center", width: 48 }}>
            <div style={{ width: 18, height: 18, borderRadius: "50%", margin: "0 auto", background: k <= 2 ? P.amber : "#15181E",
              border: `2px solid ${k <= 2 ? P.amber : "#262A33"}`, color: P.onAmber, display: "grid", placeItems: "center" }}>
              {k <= 2 ? <EmojiIcon e="check" s={9} strokeWidth={2.4} /> : null}</div>
            <div style={{ font: `500 8px ${BODY}`, color: k <= 2 ? P.ice : P.dim, marginTop: 4 }}>{s}</div>
          </div>
        ))}
      </div>
      <div style={{ display: "flex", alignItems: "center", gap: 9, marginTop: 11, padding: "8px 10px", borderRadius: 12, background: "#14181F", border: "1px solid #20252E" }}>
        <span style={{ width: 26, height: 26, borderRadius: "50%", background: "#1C222B", border: `1px solid ${P.amber}55`, display: "grid", placeItems: "center", color: P.amber }}>
          <EmojiIcon e="pickup" s={14} /></span>
        <div style={{ flex: 1, minWidth: 0 }}><div style={{ font: `600 10.5px ${BODY}`, color: "#EEF3F8" }}>Marcus is on the way</div>
          <div style={{ font: `400 9px ${BODY}`, color: P.mist, marginTop: 1 }}>★ 4.9 · plow truck · 8 min</div></div>
        <span style={{ font: `600 9px ${BODY}`, color: "#EEF3F8", padding: "5px 9px", borderRadius: 99, border: "1px solid #2A303A" }}>Message</span>
      </div>
      {/* proof photos — real-looking aerials, snowy vs cleared */}
      <div style={{ font: `600 9.5px ${BODY}`, color: P.mist, margin: "10px 0 5px" }}>Before &amp; after · on your receipt</div>
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 6 }}>
        {[["Before", false], ["After", true]].map(([t, cleared]) => (
          <div key={t} style={{ position: "relative", aspectRatio: "1.7", borderRadius: 9, overflow: "hidden", border: "1px solid #20252E" }}>
            <DrivewayShot cleared={cleared} />
            <div style={{ position: "absolute", left: 0, right: 0, bottom: 0, height: 22, background: "linear-gradient(transparent, rgba(0,0,0,.55))" }} />
            <span style={{ position: "absolute", left: 6, bottom: 4, font: `700 8.5px ${BODY}`, color: "#fff", zIndex: 1 }}>{t}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

// ---------- section shell ----------
function Section({ id, kicker, title, lead, children, style }) {
  return (
    <section id={id} className="lp-section" style={{ padding: "92px 22px", position: "relative", ...style }}>
      <div style={{ maxWidth: 1120, margin: "0 auto" }}>
        <div className="rv">
          {kicker && <Kicker>{kicker}</Kicker>}
          {title && <h2 style={{ ...H2, maxWidth: 760, margin: "0 0 16px" }}>{title}</h2>}
          {lead && <p style={{ color: L.mist, maxWidth: 560, margin: "0 0 44px", font: `400 18px/1.55 ${BODY}` }}>{lead}</p>}
          {!lead && title && <div style={{ height: 28 }} />}
        </div>
        {children}
      </div>
    </section>
  );
}

// ---------- Service area on a real Mapbox map ----------
// Dark basemap, amber town markers, a soft coverage zone. Loads only when the
// section scrolls into view (saves map loads), isn't draggable (no scroll traps
// on phones), and falls back to the drawn map if Mapbox isn't available.
// ---------- Twin Ports service map (real relative positions) ----------
const TOWNS = [
  ["Duluth", 46.787, -92.100, "MN", true], ["Superior", 46.721, -92.104, "WI"], ["Hermantown", 46.807, -92.238, "MN"],
  ["Proctor", 46.747, -92.225, "MN"], ["Esko", 46.707, -92.363, "MN"], ["Cloquet", 46.722, -92.459, "MN"],
];

// Service-area section: a REAL Mapbox satellite-streets image of the Twin Ports
// (Static Images API — just a PNG, no map library, no blank-canvas init bugs),
// with our town labels projected on top. Web-Mercator math matches the image so
// the labels land on the right spots. If the image can't load, we degrade to the
// drawn ServiceMap so the section is never blank.
const SMAP = { center: [-92.28, 46.762], zoom: 9.2, w: 680, h: 426 }; // frames all 6 towns + lake
// small per-label nudges (px) where towns sit too close to read cleanly
const LBL_DY = { Duluth: 9, Hermantown: -8 };
function mercToPx(lng, lat, { center, zoom, w, h }) {
  const scale = 512 * Math.pow(2, zoom);                 // world px at this zoom (512 tiles)
  const wx = (l) => (l + 180) / 360 * scale;
  const wy = (la) => { const s = Math.sin(la * Math.PI / 180);
    return (0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)) * scale; };
  return { x: wx(lng) - wx(center[0]) + w / 2, y: wy(lat) - wy(center[1]) + h / 2 };
}
function MapboxServiceArea() {
  const [failed, setFailed] = useState(!MAP_ENABLED);
  const { w, h } = SMAP;
  // satellite-v9 = pure aerial imagery with NO place/road labels, so Mapbox's own
  // labels don't double up with our clean custom ones drawn on top.
  const imgUrl = MAP_ENABLED
    ? `https://api.mapbox.com/styles/v1/mapbox/satellite-v9/static/${SMAP.center[0]},${SMAP.center[1]},${SMAP.zoom},0/${w}x${h}@2x?access_token=${MAPBOX_TOKEN}&logo=false&attribution=false`
    : null;
  if (failed) {
    // never blank: fall back to the drawn map
    return (
      <div style={{ position: "relative", borderRadius: 24, overflow: "hidden", border: `1px solid ${L.line}`, background: L.bg2 }}>
        <div style={{ width: "100%", aspectRatio: "16 / 10", maxHeight: 440, overflow: "hidden" }}><ServiceMap bare /></div>
        <div aria-hidden style={{ position: "absolute", inset: 0, pointerEvents: "none", boxShadow: `inset 0 0 80px 20px ${L.bg}`, borderRadius: 24 }} />
        <div style={{ position: "absolute", left: 16, bottom: 16, padding: "8px 12px", borderRadius: 10, background: "rgba(255,255,255,.85)", border: `1px solid ${L.line}` }}>
          <Mono style={{ color: L.amber }}>Service area</Mono>
          <div style={{ font: `400 13px ${BODY}`, color: L.mist, marginTop: 4 }}>6 towns · MN &amp; WI</div>
        </div>
      </div>
    );
  }
  return (
    <div style={{ position: "relative", borderRadius: 24, overflow: "hidden", border: `1px solid ${L.line}`, background: L.bg2 }}>
      <div style={{ position: "relative", width: "100%", aspectRatio: `${w} / ${h}` }}>
        <img src={imgUrl} alt="Satellite map of the Twin Ports service area: Duluth, Superior, Hermantown, Proctor, Esko and Cloquet"
          onError={() => setFailed(true)} loading="lazy" decoding="async"
          style={{ position: "absolute", inset: 0, width: "100%", height: "100%", objectFit: "cover", display: "block" }} />
        {/* subtle wash so our labels stay legible over the imagery */}
        <div aria-hidden style={{ position: "absolute", inset: 0, background: "linear-gradient(90deg, rgba(10,14,12,.42), rgba(10,14,12,.12) 55%, rgba(10,14,12,.30))" }} />
        {/* labels, projected onto the real image */}
        <svg viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none" style={{ position: "absolute", inset: 0, width: "100%", height: "100%" }} aria-hidden>
          {TOWNS.map(([n, lat, lng, st, hq]) => {
            const { x, y } = mercToPx(lng, lat, SMAP);
            const leftSide = x > w * 0.6;   // labels near the right edge read leftward
            return (
              <g key={n} transform={`translate(${x.toFixed(1)},${y.toFixed(1)})`}>
                <circle r={hq ? 13 : 9} fill="#FFFFFF" opacity=".22" className={hq ? "lp-ping" : undefined} />
                <circle r={hq ? 6 : 4.5} fill={L.amber} stroke="#fff" strokeWidth="2" />
                <text x={leftSide ? -13 : 13} y={5 + (LBL_DY[n] || 0)} textAnchor={leftSide ? "end" : "start"}
                  fill="#fff" style={{ font: `800 ${hq ? 25 : 18}px ${DISPLAY}`, textTransform: "uppercase", paintOrder: "stroke", stroke: "rgba(8,10,9,.55)", strokeWidth: 3.5, strokeLinejoin: "round" }}>{n}
                  <tspan dx="7" fill="#E7EDE9" style={{ font: `600 11px ${MONO}`, stroke: "rgba(8,10,9,.5)", strokeWidth: 2.5 }}>{st}</tspan></text>
              </g>
            );
          })}
        </svg>
      </div>
      {/* edge vignette so the image melts into the page */}
      <div aria-hidden style={{ position: "absolute", inset: 0, pointerEvents: "none", boxShadow: `inset 0 0 70px 14px rgba(20,24,20,.35)`, borderRadius: 24 }} />
      <div style={{ position: "absolute", left: 16, bottom: 16, padding: "8px 12px", borderRadius: 10, background: "rgba(255,255,255,.9)",
        border: `1px solid ${L.line}`, backdropFilter: "blur(6px)", WebkitBackdropFilter: "blur(6px)" }}>
        <Mono style={{ color: L.amber }}>Service area</Mono>
        <div style={{ font: `400 13px ${BODY}`, color: L.mist, marginTop: 4 }}>6 towns · MN &amp; WI</div>
      </div>
    </div>
  );
}
function ServiceMap({ bare }) {
  // viewBox is 16:10 to match the card, so "slice" fills edge-to-edge with no
  // letterboxing and no meaningful crop. Content is inset from the edges.
  const W = 640, H = 400;
  const PADX = 70, PADY = 70;                    // keep towns + labels off the edges
  const lngMin = -92.50, lngSpan = 0.44;         // Cloquet(-92.46) .. Duluth(-92.10) with margin
  const latMax = 46.83, latSpan = 0.15;          // Hermantown(46.81) .. Esko(46.71) with margin
  const x = (lng) => PADX + ((lng - lngMin) / lngSpan) * (W - 2 * PADX);
  const y = (lat) => PADY + ((latMax - lat) / latSpan) * (H - 2 * PADY);
  // simplified western tip of Lake Superior (the "head of the lakes"), top-right
  const shore = [[-92.115, 46.875], [-92.07, 46.83], [-92.085, 46.80], [-92.098, 46.772], [-92.08, 46.745],
    [-92.04, 46.72], [-92.0, 46.705], [-91.97, 46.70]];
  const lake = `M${shore.map(([a, b]) => `${x(a).toFixed(1)} ${y(b).toFixed(1)}`).join(" L")} L${W} ${y(46.70).toFixed(1)} L${W} 0 Z`;
  return (
    <div style={{ position: "relative", borderRadius: bare ? 0 : 24, overflow: "hidden", border: bare ? "none" : `1px solid ${L.line}`, height: bare ? "100%" : undefined,
      background: `radial-gradient(120% 90% at 20% 30%, ${L.panel2}, ${L.bg2})` }}>
      <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="xMidYMid slice" style={{ width: "100%", height: bare ? "100%" : "auto", display: "block" }} role="img"
        aria-label="Service area: Duluth, Superior, Hermantown, Proctor, Esko and Cloquet">
        <defs>
          <pattern id="lpGrid" width="32" height="32" patternUnits="userSpaceOnUse">
            <path d="M32 0H0V32" fill="none" stroke="rgba(22,32,27,.05)" strokeWidth="1" />
          </pattern>
          <linearGradient id="lpLake" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0" stopColor="#C9D9D2" /><stop offset="1" stopColor="#B7CCC4" />
          </linearGradient>
        </defs>
        <rect width={W} height={H} fill="url(#lpGrid)" />
        <path d={lake} fill="url(#lpLake)" stroke={L.steel} strokeOpacity=".4" strokeWidth="1.5" />
        {/* lake label sits OVER the water, clear of the shoreline and the DULUTH label */}
        <text className="lp-lake" x={W - 16} y={H - 24} textAnchor="end" fill={L.steel} opacity=".75" style={{ font: `500 12px ${MONO}`, letterSpacing: ".16em" }}>LAKE SUPERIOR</text>
        {/* coverage halo around the towns */}
        <ellipse cx={x(-92.27)} cy={y(46.762)} rx={(W - 2 * PADX) * 0.52} ry={(H - 2 * PADY) * 0.56} fill={L.amber} opacity=".06" />
        <ellipse cx={x(-92.27)} cy={y(46.762)} rx={(W - 2 * PADX) * 0.52} ry={(H - 2 * PADY) * 0.56} fill="none" stroke={L.amber} strokeOpacity=".35" strokeDasharray="3 7" />
        {TOWNS.map(([n, lat, lng, st, hq]) => (
          <g key={n} transform={`translate(${x(lng)},${y(lat)})`}>
            <g className="lp-town">
              <circle r={hq ? 14 : 10} fill={L.amber} opacity=".16" className={hq ? "lp-ping" : undefined} />
              <circle r={hq ? 5.5 : 4} fill={L.amber} />
              <text x={["Superior", "Hermantown", "Duluth"].includes(n) ? -11 : 11} y={n === "Superior" ? 22 : -11}
                textAnchor={["Superior", "Hermantown", "Duluth"].includes(n) ? "end" : "start"}
                fill={L.ice} style={{ font: `800 ${hq ? 23 : 17}px ${DISPLAY}`, textTransform: "uppercase" }}>{n}
                <tspan className="lp-st" fill={L.dim} dx="6" style={{ font: `500 10px ${MONO}` }}>{st}</tspan></text>
            </g>
          </g>
        ))}
      </svg>
    </div>
  );
}

// ---------- Services as tabs (one panel at a time; less scroll) ----------
const SERVICES = [
  ["plowtruck", "Plowing", "Driveway plowing", "Cleared edge to edge, exactly how you mapped it. The core of what DRIFT does.", "Priced from your map", "snow-plowing-duluth-mn"],
  ["broom", "Sidewalks", "Sidewalks & steps", "Walks and steps cleared before the city's 24-hour deadline.", "Priced from your map", "sidewalk-snow-removal-duluth"],
  ["car", "Car dig-outs", "Car dig-outs", "Freed from the berm the city plow left behind your car.", "Flat price", "car-dig-out-duluth"],
  ["battery", "Jump-starts", "Jump-starts", "Dead battery at -20°? A driver nearby can get you going.", "Flat price", "jump-start-duluth"],
];
function ServicesTabs() {
  const [tab, setTab] = useState(0);
  const [ic, label, title, desc, price, slug] = SERVICES[tab];
  return (
    <div className="rv">
      <div className="lp-tabrow" style={{ display: "flex", gap: 8, overflowX: "auto", paddingBottom: 4, marginBottom: 16 }}>
        {SERVICES.map(([, lbl], k) => (
          <button key={lbl} onClick={() => setTab(k)} aria-pressed={tab === k} className="lp-tab" style={{ flex: "none", whiteSpace: "nowrap",
            font: `600 14px ${BODY}`, padding: "9px 17px", borderRadius: 999, cursor: "pointer",
            border: `1px solid ${tab === k ? L.ice : L.lineHard}`, background: tab === k ? L.ice : L.panel, color: tab === k ? L.cream : L.mist }}>{lbl}</button>
        ))}
      </div>
      <a href={`/${slug}/`} key={tab} className="lp-svc" style={{ position: "relative", overflow: "hidden", display: "block", textDecoration: "none", color: "inherit",
        borderRadius: 22, padding: "26px 24px", minHeight: 170, background: L.panel, border: `1px solid ${L.line}`, animation: "lp-fadeUp .3s ease" }}>
        <svg aria-hidden viewBox="0 0 200 200" style={{ position: "absolute", right: -30, bottom: -30, width: 180, opacity: .06 }}>
          <g fill="none" stroke="#2F6E57" strokeWidth="2"><path d="M0 100 Q50 60 100 100 T200 80" /><path d="M0 130 Q50 90 100 130 T200 110" /><path d="M0 70 Q50 30 100 70 T200 50" /></g></svg>
        <span style={{ width: 48, height: 48, borderRadius: 13, display: "grid", placeItems: "center", background: L.amber, color: L.cream, marginBottom: 14 }}>
          <EmojiIcon e={ic} s={25} /></span>
        <h3 style={{ ...H3, fontSize: 23 }}>{title}</h3>
        <p style={{ font: `400 15px/1.5 ${BODY}`, color: L.mist, margin: "6px 0 0", maxWidth: 360 }}>{desc}</p>
        <div style={{ display: "flex", alignItems: "center", gap: 6, marginTop: 14, font: `600 13.5px ${BODY}`, color: L.amber }}>{price} <span aria-hidden>→</span></div>
      </a>
    </div>
  );
}

// ============================================================
export default function Landing({ onStart, onLegal }) {
  const goDrive = () => { if (typeof window !== "undefined") window.location.href = "/drive.html"; };
  const goHand = () => { if (typeof window !== "undefined") window.location.href = "/drive.html?crew=hand"; };
  const [faqOpen, setFaqOpen] = useState(0);
  const [areaOpen, setAreaOpen] = useState(false);

  // Fade sections up as they scroll in. Only turns on once this runs, so nothing is
  // ever hidden without JavaScript; anything already on screen is shown right away.
  useEffect(() => {
    const root = document.documentElement;
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches || !("IntersectionObserver" in window)) return;
    const els = [...document.querySelectorAll(".rv")];
    els.forEach((el) => { if (el.getBoundingClientRect().top < window.innerHeight * 0.92) el.classList.add("in"); });
    root.classList.add("rv-on");
    const io = new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) { e.target.classList.add("in"); io.unobserve(e.target); } }),
      { rootMargin: "0px 0px -8% 0px" });
    els.forEach((el) => !el.classList.contains("in") && io.observe(el));
    return () => { io.disconnect(); root.classList.remove("rv-on"); };
  }, []);

  // FAQ copy matches the JSON-LD in index.html (rich results) — keep them in sync.
  const FAQ = [
    ["Do I need a contract or subscription?", "No. DRIFT is pay-per-storm — you're only charged when a plow actually clears your driveway. No contracts, no monthly fees, no commitment."],
    ["Do I need to download an app?", "No. DRIFT works right in your phone's browser, so there's nothing to download from an app store. You can add it to your Home Screen if you want it to open like an app."],
    ["How much does it cost to plow a driveway in Duluth?", `You outline your driveway once and we recommend a price from its size, slope and the snow depth. You can offer more or less. Most single-car driveways come in around ${estimateRange(SIZES[0].sqft).text} and most two-car driveways around ${estimateRange(SIZES[1].sqft).text} per storm, including the $10 call-out fee that goes to your driver and the $5 DRIFT booking fee. Offer more for a faster pickup mid-storm. You're only charged when it's done.`],
    ["How fast can someone come plow?", "Book whenever you need it. Your offer goes out to local drivers right away, and once one accepts you can watch them head over live. Arrival depends on who's out and how busy the storm is — raising your offer helps during big storms."],
    ["What areas do you serve?", "Duluth, Hermantown, Cloquet, Esko, Proctor, and Superior, Wisconsin — the greater Twin Ports and Northland."],
    ["Can I schedule a plow before a storm?", "Yes. Pick a day and a 2-hour window up to 6 days ahead. Your card is held when you book and only charged once the job is done."],
    ["When do I have to clear my sidewalk in Duluth?", "Within 24 hours after the snowfall ends, across the full width of the walk. You can add sidewalk clearing to the same booking as your driveway."],
    ["Who does the plowing?", "Independent local plow operators who use DRIFT to find jobs. They're not DRIFT employees — DRIFT is the app that connects you, handles booking and payment, and gives you live tracking and photos."],
  ];

  const STEPS = [
    ["pin", "Map your driveway", "Outline it on a satellite map once. No measuring, no quotes, no phone tag."],
    ["cash", "Name your price", "When it snows, tap once and offer what the job's worth. We suggest a fair number from your driveway's size."],
    ["pickup", "A local plow rolls out", "A driver nearby accepts and heads over. Watch the truck on the map and message them in the app."],
    ["camera", "Pay when it's done", "Your card is only charged once it's cleared — with before and after photos on your receipt."],
  ];

  return (
    <div style={{ minHeight: "100vh", background: L.bg, color: L.ice, fontFamily: BODY, overflowX: "hidden", WebkitFontSmoothing: "antialiased" }}>
      {/* dangerouslySetInnerHTML so the pre-rendered HTML matches exactly (no escaped quotes) */}
      <style dangerouslySetInnerHTML={{ __html: `
        html{scroll-behavior:smooth}
        @view-transition{navigation:auto}
        html.rv-on .rv:not(.in){opacity:0;transform:translateY(14px)}
        .rv{transition:opacity .62s cubic-bezier(.16,1,.3,1),transform .62s cubic-bezier(.16,1,.3,1)}
        /* subtle stagger: direct children of a revealed grid/flex cascade in */
        html.rv-on .rv.in>*{animation:lp-stagger .55s cubic-bezier(.16,1,.3,1) both}
        html.rv-on .rv.in>*:nth-child(2){animation-delay:.06s}
        html.rv-on .rv.in>*:nth-child(3){animation-delay:.12s}
        html.rv-on .rv.in>*:nth-child(4){animation-delay:.18s}
        html.rv-on .rv.in>*:nth-child(n+5){animation-delay:.24s}
        @keyframes lp-stagger{from{opacity:0;transform:translateY(10px)}to{opacity:1;transform:none}}
        .lp-btn{transition:transform .18s cubic-bezier(.2,.8,.2,1),box-shadow .25s ease,background .2s ease}
        .lp-btn:not(.lp-btn-ghost):hover{transform:translateY(-2px);box-shadow:0 12px 30px rgba(255,176,32,.45)}
        .lp-btn-ghost:hover{background:rgba(22,32,27,.05)!important;transform:translateY(-2px)}
        .lp-btn:active{transform:scale(.97)!important}
        .lp-btn:focus-visible,.lp-link:focus-visible{outline:2px solid ${L.amberHot};outline-offset:3px}
        .lp-link{background:none;border:none;padding:0;cursor:pointer;color:${L.mist};font:500 14px ${BODY};transition:color .15s}
        .lp-link:hover{color:${L.ice}}
        .lp-foot .lp-link{color:rgba(244,241,234,.72)}
        .lp-foot .lp-link:hover{color:${L.cream}}
        .lp-foot .lp-fcol a{color:rgba(244,241,234,.72)}
        .lp-tab:hover{border-color:${L.ice}!important}
        .lp-gcard:hover{transform:translateY(-3px)}
        @keyframes lp-fall{to{transform:translate3d(var(--drift),108vh,0)}}
        @keyframes lp-fadeUp{from{opacity:0;transform:translateY(12px)}to{opacity:1;transform:none}}
        @keyframes lp-draw{to{stroke-dashoffset:0}}
        @keyframes lp-truck{0%{transform:translate(0,0)}100%{transform:translate(92px,-52px)}}
        /* plow drives down the driveway (y 44 → 80), pauses, resets */
        @keyframes lp-plowdown{0%{transform:translateY(-4px)}70%{transform:translateY(34px)}100%{transform:translateY(34px)}}
        /* cleared pavement reveals top-to-bottom as the plow passes, then holds */
        @keyframes lp-clear{0%{clip-path:inset(0 0 100% 0)}70%{clip-path:inset(0 0 0 0)}100%{clip-path:inset(0 0 0 0)}}
        @keyframes lp-rise{from{opacity:0;transform:translateY(22px)}to{opacity:1;transform:none}}
        @keyframes lp-reveal{0%{clip-path:inset(-10% 100% -10% -2%)}78%{clip-path:inset(-10% -2% -10% -2%)}100%{clip-path:inset(-10% -2% -10% -2%)}}
        @keyframes lp-drive{0%{left:-.95em;opacity:1}78%{left:calc(100% - .83em);opacity:1}100%{left:calc(100% + .5em);opacity:0}}
        @keyframes lp-spray{0%{transform:translate(0,0);opacity:.95}100%{transform:translate(var(--sx),var(--sy));opacity:0}}
        @keyframes lp-strobe{0%,100%{opacity:1}50%{opacity:.25}}
        @keyframes lp-beacon{0%,100%{opacity:.55;transform:scale(1)}50%{opacity:1;transform:scale(1.06)}}
        @keyframes lp-ping{0%{transform:scale(1);opacity:.35}100%{transform:scale(2.8);opacity:0}}
        @keyframes lp-live{0%,100%{box-shadow:0 0 0 0 rgba(255,176,32,.6)}50%{box-shadow:0 0 0 6px rgba(255,176,32,0)}}
        .lp-rise{animation:lp-rise .9s cubic-bezier(.16,1,.3,1) both}
        .lp-snowword{color:transparent;-webkit-background-clip:text;background-clip:text;
          background:radial-gradient(circle at 30% 40%,rgba(255,255,255,.9) .9px,transparent 1.4px) 0 0/7px 7px,
            radial-gradient(circle at 70% 70%,rgba(255,255,255,.6) .7px,transparent 1.2px) 3px 2px/9px 9px,
            linear-gradient(180deg,#C7D2CB 0%,#9DAAA2 100%);-webkit-background-clip:text;background-clip:text;opacity:1}
        .lp-clean{clip-path:inset(-10% -2% -10% -2%);animation:lp-reveal 2.3s cubic-bezier(.45,.05,.4,1) .5s both}
        .lp-truck{left:calc(100% + .5em);opacity:0;animation:lp-drive 2.3s cubic-bezier(.45,.05,.4,1) .5s both}
        .lp-strobe{animation:lp-strobe 1.1s ease-in-out infinite}
        .lp-beacon{animation:lp-beacon 2.6s ease-in-out infinite}
        .lp-ping{transform-box:fill-box;transform-origin:center;animation:lp-ping 2.4s ease-out infinite}
        .lp-live{animation:lp-live 2s ease-in-out infinite}
        .lp-mk{display:flex;align-items:center;gap:8px;pointer-events:none}
        .lp-mk-dot{position:relative;width:12px;height:12px;border-radius:50%;background:${L.amber};box-shadow:0 0 0 4px ${L.amber}33,0 0 18px ${L.amber}88}
        .lp-mk-hq .lp-mk-dot{width:16px;height:16px}
        .lp-mk-hq .lp-mk-dot::after{content:"";position:absolute;inset:-6px;border-radius:50%;border:2px solid ${L.amber};animation:lp-ping 2.4s ease-out infinite}
        .lp-mk-lbl{font:800 19px/1 ${DISPLAY};text-transform:uppercase;color:${L.ice};text-shadow:0 1px 3px rgba(255,255,255,.95),0 0 10px rgba(255,255,255,.9);white-space:nowrap}
        .lp-mk-hq .lp-mk-lbl{font-size:26px}
        .lp-mk-lbl em{font:500 10px ${MONO};font-style:normal;color:${L.mist};margin-left:6px;letter-spacing:.08em}
        .lp-map .mapboxgl-ctrl-attrib{background:rgba(10,14,21,.7)!important}
        .lp-map .mapboxgl-ctrl-attrib a{color:${L.dim}!important}
        @media(max-width:640px){.lp-mk-lbl{font-size:15px}.lp-mk-hq .lp-mk-lbl{font-size:20px}.lp-mk-lbl em{display:none}}
        .lp-step{transition:opacity .8s cubic-bezier(.16,1,.3,1),transform .8s cubic-bezier(.16,1,.3,1),border-color .3s}
        .lp-step:hover{border-color:${L.amber}66!important}
        .lp-svc{transition:transform .3s cubic-bezier(.2,.8,.2,1),background .3s,border-color .3s}
        .lp-svc:focus-visible,.lp-chip:focus-visible{outline:2px solid ${L.amberHot};outline-offset:3px}
        .lp-chip{display:inline-flex;align-items:center;gap:8px;padding:10px 15px;border-radius:999px;border:1px solid ${L.line};background:${L.panel};color:${L.ice};text-decoration:none;font:500 14.5px ${BODY};transition:border-color .2s,background .2s}
        .lp-chip:hover{border-color:${L.amber}88;background:${L.panel2}}
        .lp-fcol{display:flex;flex-direction:column;gap:9px}.lp-fcol a{text-decoration:none}
        .lp-pc input:focus{border-color:${L.amber}!important;box-shadow:0 0 0 3px ${L.amber}33}
        .lp-pc input::placeholder{color:${L.dim}}
        .lp-svc:hover{transform:translateY(-4px);background:${L.panel2}!important}
        .lp-press-card:hover{border-color:${L.amber}88!important;transform:translateY(-3px)}
        @media(prefers-reduced-motion:reduce){
          *{animation:none!important;transition:none!important}
          .lp-truck,.lp-snow{display:none!important}
          .lp-clean{clip-path:none!important}
        }
        .lp-earn{text-decoration:none;color:${L.amber}!important;font-weight:700!important}
        .lp-tabs{display:none}
        .lp-sticky{display:none;position:fixed;z-index:45;left:0;right:0;bottom:0;padding:10px 16px calc(10px + env(safe-area-inset-bottom));background:rgba(247,244,237,.94);border-top:1px solid ${L.line};transition:transform .25s ease}
        @media(max-width:900px){
          .lp-tabs{display:grid;grid-template-columns:1fr 1fr;gap:4px;margin:0 16px 10px;padding:4px;border-radius:14px;background:${L.bg2};border:1px solid ${L.line}}
          .lp-tabs a{display:grid;place-items:center;min-height:44px;border-radius:11px;text-decoration:none;font:600 15px ${BODY};color:${L.ice}}
          .lp-tabs a[aria-current]{background:${L.panel};box-shadow:0 1px 4px rgba(22,32,27,.14)}
          .lp-hero{padding-top:30px!important}
          .lp-nav-cta{display:none}
          .lp-sticky{display:block!important}
          .lp-foot{padding-bottom:120px!important}
          .lp-driver{grid-template-columns:1fr!important}
          .lp-money{grid-template-columns:1fr!important}
          .lp-guides{grid-template-columns:1fr!important}
          .lp-reviews{grid-template-columns:1fr!important}
          .lp-cta{grid-template-columns:1fr!important;padding:44px 26px!important;align-items:start!important}
          .lp-proof{grid-template-columns:1fr 1fr!important}
          .lp-proof>div:nth-child(3){border-left:none!important;padding-left:0!important}
          .lp-proof>div:nth-child(n+3){border-top:1px solid ${L.line}}
          .lp-press{grid-template-columns:1fr!important;gap:24px!important}
          .lp-press-rail{flex-direction:row!important;align-items:baseline!important;gap:10px!important;border-right:none!important;padding-right:0!important;border-bottom:1px solid ${L.line}!important;padding-bottom:16px!important;flex-wrap:wrap}
          .lp-press-br{display:none}
          .lp-press-rail>span:nth-child(2){font-size:22px!important}
          .lp-press-cards{grid-template-columns:1fr!important}
          .lp-nav-links{display:none!important}
        }
        @media(max-width:640px){
          .lp-section{padding:58px 20px!important}
          .lp-steps{grid-template-columns:1fr!important}
          .lp-svcs{grid-template-columns:1fr 1fr!important}
          .lp-svc-hero{grid-column:1 / -1!important}
          .lp-nav-links{display:none!important}
          .lp-ctas>button{width:100%}
          .lp-svcs{grid-template-columns:1fr!important}
          .lp-svc{min-height:170px!important}
          .lp-step-h{margin-top:26px!important}
          .lp-pill{font-size:10px;letter-spacing:.03em}
          .lp-town{transform:scale(1.8)}
          .lp-st{display:none}
          .lp-lake{font-size:20px!important}
          .lp-proof{grid-template-columns:1fr!important}
          .lp-proof>div{border-left:none!important;padding-left:0!important}
          .lp-proof>div:nth-child(n+2){border-top:1px solid ${L.line}}
          .lp-driver{grid-template-columns:1fr!important}
          .lp-dcol{padding:38px 24px!important;border-left:none!important}
          .lp-dcol-r{border-top:1px solid rgba(255,255,255,.08)}
          .lp-cta{grid-template-columns:1fr!important;padding:48px 28px!important;gap:24px!important}
        }
      ` }} />

      {/* ============ NAV ============ */}
      <nav style={{ position: "sticky", top: 0, zIndex: 40, background: "rgba(247,244,237,.82)", backdropFilter: "saturate(160%) blur(18px)",
        WebkitBackdropFilter: "saturate(160%) blur(18px)", borderBottom: `1px solid ${L.line}` }}>
        <div style={{ maxWidth: 1120, margin: "0 auto", padding: "12px 22px", display: "flex", alignItems: "center", justifyContent: "space-between", gap: 16 }}>
          <a href="#top" style={{ display: "flex", alignItems: "center", gap: 10, textDecoration: "none" }}>
            <span style={{ position: "relative", width: 32, height: 32, borderRadius: 8, background: "#2F6E57", display: "grid", placeItems: "center" }}>
              <svg width="26" height="26" viewBox="0 0 52 52" fill="none" aria-hidden="true">
                <path d="M14 10 L28 10 Q42 10 42 26 Q42 42 28 42 L14 42 Z" fill="#F4F1EA" />
                <path d="M22 18 L27 18 Q33 18 33 26 Q33 34 27 34 L22 34 Z" fill="#2F6E57" />
                <path d="M21 31 L34 23" stroke="#FFB020" strokeWidth="3.4" strokeLinecap="round" />
                <circle cx="34.5" cy="22.6" r="1.9" fill="#FFB020" />
              </svg>
            </span>
            <span style={{ font: `900 26px/1 ${DISPLAY}`, letterSpacing: ".06em", color: L.ice }}>DRIFT</span>
          </a>
          <div className="lp-nav-links" style={{ display: "flex", gap: 22 }}>
            <a className="lp-link" href="#how" style={{ textDecoration: "none" }}>How it works</a>
            <a className="lp-link" href="#pricing" style={{ textDecoration: "none" }}>Pricing</a>
            <a className="lp-link" href="#area" style={{ textDecoration: "none" }}>Service area</a>
            <a className="lp-link" href="/faq/" style={{ textDecoration: "none" }}>FAQ</a>
            <a className="lp-link" href="/learn/" style={{ textDecoration: "none" }}>Learn</a>
            <a className="lp-link lp-earn" href="/drive.html">Earn with DRIFT</a>
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
            <a className="lp-link" href="/?signin=1" style={{ textDecoration: "none", fontWeight: 600, whiteSpace: "nowrap" }}>Sign in</a>
            <span className="lp-nav-cta"><Btn onClick={toAddress} style={{ padding: "10px 18px", fontSize: 14, background: L.ice, color: L.cream }}>See my price</Btn></span>
          </div>
        </div>
        {/* phones: the links above are hidden, so these two are always on screen */}
        <div className="lp-tabs">
          <a href="#top" aria-current="page">Get a plow</a>
          <a href="/drive.html">Earn with DRIFT</a>
        </div>
      </nav>

      {/* ============ HERO ============ */}
      <header id="top" style={{ position: "relative", overflow: "hidden",
        background: `radial-gradient(60% 50% at 88% 12%, rgba(47,110,87,.08), transparent 60%), ${L.bg}` }}>
        {/* subtle topographic contour backdrop instead of dark snow */}
        <svg aria-hidden viewBox="0 0 500 400" preserveAspectRatio="xMidYMid slice" style={{ position: "absolute", inset: 0, width: "100%", height: "100%", opacity: .06, pointerEvents: "none" }}>
          <g fill="none" stroke="#1C3A2E" strokeWidth="2">
            <path d="M0 150 Q120 95 240 140 T520 110" /><path d="M0 185 Q120 130 240 175 T520 145" />
            <path d="M0 115 Q120 60 240 105 T520 75" /><path d="M0 220 Q120 165 240 210 T520 180" /><path d="M0 255 Q120 200 240 245 T520 215" /></g>
        </svg>
        <div className="lp-hero" style={{ position: "relative", zIndex: 2, maxWidth: 1120, margin: "0 auto", padding: "64px 22px 80px" }}>
          {/* The tagline is part of the h1 so search engines see the service and the towns in the main heading. */}
          <h1 style={{ margin: 0, fontSize: "inherit", fontWeight: "inherit" }}>
          <PlowedHeadline />{" "}
          <span style={{ display: "block", font: `400 clamp(17px,1.6vw,19px)/1.5 ${BODY}`, color: L.mist, maxWidth: 480, margin: "0 auto 22px", textAlign: "center" }}>
            Snow plowing in Duluth, Superior and Hermantown. Pay per storm, only when it's done. <span style={{ color: L.ice }}>No contracts.</span>
          </span>
          </h1>
          <MapStart onStart={onStart} />
          <PressLine />
          <div style={{ display: "flex", justifyContent: "center" }}><ForecastStrip /></div>
          <div style={{ marginTop: 64 }}><PhoneDemo /></div>
        </div>
      </header>

      {/* ============ PRESS / AS SEEN ON ============ */}
      <PressBand />

      {/* ============ PROMISES ============ */}
      <ProofBar />

      {/* ============ HOW IT WORKS ============ */}
      <Section id="how" kicker="How it works" title={<>Flurry to <span style={{ color: L.amber }}>cleared</span> in four taps.</>}
        lead="Set your place up once. After that, every storm is one tap away.">
        <div className="lp-steps" style={{ display: "grid", gridTemplateColumns: "repeat(4,1fr)", gap: 14, position: "relative" }}>
          {STEPS.map(([ic, t, d], k) => (
            <div key={t} className="lp-step rv" style={{ position: "relative", background: L.panel, border: `1px solid ${L.line}`, borderRadius: 20,
              padding: "22px 22px 26px", transitionDelay: `${k * 70}ms` }}>
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
                <span style={{ width: 42, height: 42, borderRadius: 12, background: `${L.amber}14`, border: `1px solid ${L.amber}38`,
                  display: "grid", placeItems: "center" }}><EmojiIcon e={ic} s={21} color={L.amber} /></span>
                <span style={{ font: `500 13px ${BODY}`, color: L.dim }}>Step {k + 1}</span>
              </div>
              <h3 className="lp-step-h" style={{ ...H3, margin: "40px 0 8px" }}>{t}</h3>
              <p style={{ margin: 0, color: L.mist, font: `400 15px/1.55 ${BODY}` }}>{d}</p>
            </div>
          ))}
        </div>
      </Section>

      {/* ============ PRICING / WHERE THE MONEY GOES ============ */}
      <Section id="pricing" kicker="Pricing" title={<>You set the price.<br /><span style={{ color: L.amber }}>Your driver keeps most of it.</span></>}
        style={{ background: `linear-gradient(180deg, ${L.bg}, ${L.bg2} 30%, ${L.bg2} 70%, ${L.bg})` }}>
        <div className="lp-money rv" style={{ display: "grid", gridTemplateColumns: "1fr 1.1fr", gap: 22, alignItems: "stretch" }}>
          {/* receipt */}
          <div style={{ background: L.snow, color: "#10141B", borderRadius: 22, padding: "30px 28px 26px", position: "relative",
            boxShadow: "0 20px 50px rgba(22,32,27,.12)", border: `1px solid ${L.line}`, transform: "rotate(-1deg)" }}>
            <div style={{ font: `500 13px ${BODY}`, color: "#566170" }}>Example · 2-car driveway, suggested price</div>
            <div style={{ font: `600 30px/1.1 ${BODY}`, letterSpacing: "-.03em", margin: "10px 0 16px" }}>Your receipt</div>
            {[["Your offer", `$${EX.offer}`], ["Driver call-out fee", "$10"], ["DRIFT booking fee", "$5"]].map(([l, v]) => (
              <div key={l} style={{ display: "flex", justifyContent: "space-between", padding: "10px 0", borderBottom: "1px dashed #C9D2DD",
                font: `500 16px ${BODY}` }}><span>{l}</span><span style={{ font: `500 16px ${MONO}` }}>{v}</span></div>
            ))}
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", padding: "16px 0 4px" }}>
              <span style={{ font: `600 17px ${BODY}` }}>Total</span><span style={{ font: `900 46px/1 ${DISPLAY}` }}>${EX.total}</span>
            </div>
            <div style={{ font: `500 13px/1.5 ${BODY}`, color: "#4B5563", marginTop: 8 }}>
              Charged only after the job is done. No surge fees, no subscriptions, nothing hidden.</div>
            {/* torn edge */}
            <svg aria-hidden viewBox="0 0 200 10" preserveAspectRatio="none" style={{ position: "absolute", left: 0, right: 0, bottom: -9, width: "100%", height: 10 }}>
              <path d={`M0 0 ${Array.from({ length: 20 }, (_, i) => `L${i * 10 + 5} 9 L${i * 10 + 10} 0`).join(" ")} Z`} fill={L.snow} />
            </svg>
          </div>
          {/* split */}
          <div style={{ background: L.panel, border: `1px solid ${L.line}`, borderRadius: 22, padding: "30px 28px", display: "flex", flexDirection: "column" }}>
            <div style={{ font: `500 14px ${BODY}`, color: L.mist }}>Where your ${EX.total} goes</div>
            <div style={{ display: "flex", height: 64, borderRadius: 14, overflow: "hidden", margin: "18px 0 22px", border: `1px solid ${L.line}` }}>
              <div style={{ flex: DRV, background: `linear-gradient(90deg, ${L.amber}, ${L.amberHot})`, display: "flex", alignItems: "center", padding: "0 16px" }}>
                <span style={{ font: `900 30px ${DISPLAY}`, color: L.onAmber }}>${DRV}</span></div>
              <div style={{ flex: EX.total - DRV, background: L.night, display: "flex", alignItems: "center", justifyContent: "center" }}>
                <span style={{ font: `800 20px ${DISPLAY}`, color: L.cream }}>${EX.total - DRV}</span></div>
            </div>
            <div style={{ display: "grid", gap: 16, flex: 1 }}>
              <div style={{ display: "flex", gap: 14 }}>
                <span style={{ width: 12, height: 12, borderRadius: 3, background: L.amber, marginTop: 5, flexShrink: 0 }} />
                <div><div style={{ font: `600 16px ${BODY}`, color: L.ice }}>Your driver · ${DRV}</div>
                  <div style={{ font: `400 14px/1.5 ${BODY}`, color: L.mist, marginTop: 2 }}>80% of your offer plus the full $10 call-out fee. And every dollar you tip.</div></div>
              </div>
              <div style={{ display: "flex", gap: 14 }}>
                <span style={{ width: 12, height: 12, borderRadius: 3, background: L.night, marginTop: 5, flexShrink: 0 }} />
                <div><div style={{ font: `600 16px ${BODY}`, color: L.ice }}>DRIFT · ${EX.total - DRV}</div>
                  <div style={{ font: `400 14px/1.5 ${BODY}`, color: L.mist, marginTop: 2 }}>The $5 booking fee plus 20% of the offer. Covers card processing, the app, and support.</div></div>
              </div>
            </div>
            <div style={{ marginTop: 22, paddingTop: 18, borderTop: `1px solid ${L.line}`, font: `400 14px/1.5 ${BODY}`, color: L.mist }}>
              Big storm and in a hurry? <span style={{ color: L.ice }}>Offer more</span> — higher offers get picked up first.</div>
          </div>
        </div>
      </Section>

      {/* ============ SERVICES ============ */}
      <Section kicker="Services" title="Built for the whole storm." lead="Plowing comes first, with backup for everything else a Duluth winter throws at you.">
        <ServicesTabs />
      </Section>

      {/* ============ REVIEWS (hidden until real quotes are added) ============ */}
      <Reviews />

      {/* ============ DRIVERS (pine room with depth + earnings tile) ============ */}
      <section className="lp-section" style={{ padding: "72px 22px 84px" }}>
        <div className="lp-driver rv" style={{ position: "relative", overflow: "hidden", maxWidth: 1120, margin: "0 auto", borderRadius: 28,
          border: `1px solid ${L.night}`, color: L.cream,
          background: `radial-gradient(130% 90% at 12% 0%, #24493A 0%, ${L.night} 58%, ${L.night2} 100%)`,
          display: "grid", gridTemplateColumns: "1.05fr .95fr", gap: 0 }}>
          {/* contour backdrop + amber glow */}
          <svg aria-hidden viewBox="0 0 500 500" preserveAspectRatio="xMidYMid slice" style={{ position: "absolute", inset: 0, width: "100%", height: "100%", opacity: .14, pointerEvents: "none" }}>
            <g fill="none" stroke="#4C9A72" strokeWidth="1.5"><path d="M-20 160 Q140 90 260 150 T540 120" /><path d="M-20 210 Q140 140 260 200 T540 170" />
              <path d="M-20 120 Q140 50 260 110 T540 80" /><path d="M-20 300 Q140 230 260 290 T540 260" /><path d="M-20 360 Q140 290 260 350 T540 320" /></g></svg>
          <div aria-hidden style={{ position: "absolute", top: -90, right: -70, width: 300, height: 300, borderRadius: "50%",
            background: `radial-gradient(circle, ${L.gold}22, transparent 70%)`, pointerEvents: "none" }} />
          {/* left: pitch */}
          <div className="lp-dcol" style={{ position: "relative", padding: "52px 42px" }}>
            <div style={{ font: `600 11px ${MONO}`, letterSpacing: ".16em", textTransform: "uppercase", color: L.gold, marginBottom: 14 }}>Earn with DRIFT</div>
            <h2 style={{ font: `900 clamp(36px,5vw,52px)/.92 ${DISPLAY}`, textTransform: "uppercase", color: L.cream, margin: "0 0 18px" }}>
              Plow, blower<br />or shovel?<br /><span style={{ color: L.gold }}>Get paid for it.</span></h2>
            <p style={{ font: `400 16px/1.55 ${BODY}`, color: "rgba(244,241,234,.74)", maxWidth: 420, margin: "0 0 26px" }}>
              Already clearing your own drive? Take jobs from neighbors when it snows. Go online when you want, pick the offers you like and get paid every week.</p>
            {/* stat grid with chips */}
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
              {[["%", "80%", "of every offer"], ["+", "$10", "call-out per job"], ["★", "100%", "of your tips"], ["○", "$0", "to sign up"]].map(([si, big, small]) => (
                <div key={small} style={{ position: "relative", background: "rgba(244,241,234,.05)", border: "1px solid rgba(255,255,255,.08)", borderRadius: 14, padding: "15px 14px" }}>
                  <span style={{ position: "absolute", top: 12, right: 12, width: 22, height: 22, borderRadius: 7, background: `${L.gold}28`, color: L.gold, display: "grid", placeItems: "center", font: `800 12px ${DISPLAY}` }}>{si}</span>
                  <span style={{ display: "block", font: `900 28px ${DISPLAY}`, color: L.cream, letterSpacing: ".02em" }}>{big}</span>
                  <span style={{ font: `500 12px ${BODY}`, color: "rgba(244,241,234,.62)" }}>{small}</span>
                </div>
              ))}
            </div>
            <Btn big onClick={goDrive} style={{ width: "100%", marginTop: 20 }}>I have a plow <span aria-hidden>→</span></Btn>
            <Btn big ghost onClick={goHand} style={{ width: "100%", marginTop: 10, color: L.cream, borderColor: "rgba(244,241,234,.3)" }}>I have a snowblower or shovel <span aria-hidden>→</span></Btn>
            <div style={{ textAlign: "center", font: `500 12.5px ${BODY}`, color: "rgba(244,241,234,.55)", marginTop: 12 }}>You're your own boss · work when you want · no quotas</div>
          </div>
          {/* right: earnings tile (looks like the driver app) */}
          <div className="lp-dcol lp-dcol-r" style={{ position: "relative", padding: "52px 42px", display: "grid", alignContent: "center", borderLeft: "1px solid rgba(255,255,255,.08)" }}>
            <div style={{ background: "rgba(10,20,15,.55)", border: "1px solid rgba(255,255,255,.1)", borderRadius: 18, padding: 20,
              backdropFilter: "blur(8px)", WebkitBackdropFilter: "blur(8px)", boxShadow: "0 16px 40px rgba(0,0,0,.3)" }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 10 }}>
                <span style={{ display: "inline-flex", alignItems: "center", gap: 7, font: `600 12px ${BODY}`, color: L.cream }}>
                  <span className="lp-live" style={{ width: 8, height: 8, borderRadius: "50%", background: L.good }} />You're online</span>
                <span style={{ font: `500 11px ${MONO}`, letterSpacing: ".04em", color: "rgba(244,241,234,.55)" }}>After a 6-hour storm</span>
              </div>
              <div style={{ display: "flex", alignItems: "baseline", gap: 6, font: `900 52px/1 ${DISPLAY}`, color: L.gold }}>$420<small style={{ font: `600 12px ${MONO}`, color: "rgba(244,241,234,.5)" }}>est.</small></div>
              <div style={{ height: 8, borderRadius: 5, background: "rgba(255,255,255,.1)", margin: "14px 0", overflow: "hidden" }}>
                <div style={{ height: "100%", width: "78%", borderRadius: 5, background: `linear-gradient(90deg, ${L.gold}, ${L.goldHot})` }} /></div>
              <div style={{ display: "flex", flexDirection: "column", gap: 9 }}>
                {[["7 jobs", "$343", false], ["Call-out fees", "$70", false], ["Tips", "+ yours", true]].map(([k, v, amb]) => (
                  <div key={k} style={{ display: "flex", justifyContent: "space-between", font: `500 13.5px ${BODY}`, color: "rgba(244,241,234,.8)" }}>
                    <span>{k}</span><b style={{ font: `700 14px ${BODY}`, color: amb ? L.gold : L.cream }}>{v}</b></div>
                ))}
              </div>
            </div>
            <div style={{ textAlign: "center", font: `400 11.5px ${BODY}`, color: "rgba(244,241,234,.45)", marginTop: 14 }}>Example earnings · your pay depends on offers you accept</div>
          </div>
        </div>
      </section>

      {/* ============ SERVICE AREA ============ */}
      <Section id="area" kicker="Service area" title="Head of the Lakes." lead="On-demand snow removal across the Twin Ports and the towns around them."
        style={{ paddingTop: 40 }}>
        <div className="rv"><MapboxServiceArea /></div>
        <button onClick={() => setAreaOpen((v) => !v)} aria-expanded={areaOpen} style={{ width: "100%", marginTop: 14, cursor: "pointer",
          display: "flex", justifyContent: "space-between", alignItems: "center", padding: "14px 16px", borderRadius: 13,
          background: L.panel, border: `1px solid ${L.line}`, color: L.ice, font: `600 14px ${BODY}` }}>
          {areaOpen ? "Hide service areas" : `See all ${CITY_PAGES.length} service areas`}
          <span aria-hidden style={{ transform: areaOpen ? "rotate(180deg)" : "none", transition: "transform .25s", display: "flex" }}>
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M6 9l6 6 6-6" /></svg></span>
        </button>
        {areaOpen && (
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8, marginTop: 10, animation: "lp-fadeUp .3s ease" }}>
            {CITY_PAGES.map(([n, slug]) => (
              <a key={slug} href={`/${slug}/`} className="lp-chip" style={{ justifyContent: "space-between" }}>Snow plowing in {n} <span aria-hidden>→</span></a>
            ))}
          </div>
        )}
      </Section>

      {/* ============ LOCAL KNOW-HOW (guides) ============ */}
      <Section kicker="Duluth winter, handled" title="Know the rules. Skip the ticket." style={{ paddingTop: 40 }}
        lead="Duluth gives you 24 hours to clear your sidewalk, moves cars for snow emergencies and gets around 90 inches of snow a winter. Here's what to know.">
        <div className="lp-guides rv" style={{ display: "flex", gap: 14, overflowX: "auto", paddingBottom: 8, scrollSnapType: "x mandatory" }}>
          {GUIDE_PAGES.map(([t, slug, d]) => (
            <a key={slug} href={`/${slug}/`} className="lp-svc lp-gcard" style={{ flex: "none", width: 268, scrollSnapAlign: "start", display: "block", textDecoration: "none", color: "inherit", borderRadius: 18, padding: "22px 20px",
              background: L.panel, border: `1px solid ${L.line}` }}>
              <div style={{ font: `600 10px ${MONO}`, letterSpacing: ".1em", textTransform: "uppercase", color: L.amber }}>Local guide</div>
              <h3 style={{ ...H3, fontSize: 18, margin: "10px 0 8px" }}>{t}</h3>
              <p style={{ font: `400 14px/1.5 ${BODY}`, color: L.mist, margin: "0 0 14px" }}>{d}</p>
              <span style={{ font: `600 14px ${BODY}`, color: L.amber }}>Read the guide →</span>
            </a>
          ))}
        </div>
        <div style={{ marginTop: 18 }}><a href="/learn/" className="lp-chip">Visit the learning center <span aria-hidden>→</span></a></div>
      </Section>

      {/* ============ FAQ ============ */}
      <Section kicker="FAQ" title="Questions, answered." style={{ paddingTop: 40 }}>
        <div className="rv" style={{ maxWidth: 820, borderTop: `1px solid ${L.lineHard}` }}>
          {FAQ.map(([q, a], k) => {
            const open = faqOpen === k;
            return (
              <div key={k} style={{ borderBottom: `1px solid ${L.lineHard}` }}>
                <button onClick={() => setFaqOpen(open ? -1 : k)} aria-expanded={open} style={{ width: "100%", display: "flex", alignItems: "center", gap: 18,
                  background: "none", border: "none", cursor: "pointer", padding: "24px 0", textAlign: "left", color: L.ice }}>
                  <span style={{ flex: 1, font: `600 clamp(17px,2vw,20px)/1.3 ${BODY}` }}>{q}</span>
                  <span aria-hidden style={{ width: 34, height: 34, borderRadius: "50%", border: `1px solid ${open ? L.amber : L.lineHard}`, flexShrink: 0,
                    display: "grid", placeItems: "center", color: open ? L.amber : L.mist, fontSize: 20, fontWeight: 300,
                    transform: open ? "rotate(45deg)" : "none", transition: "transform .25s, border-color .25s" }}>+</span>
                </button>
                {/* always in the HTML (search engines read the answers); shown when open */}
                <div hidden={!open} style={{ padding: "0 52px 26px 0", font: `400 16px/1.6 ${BODY}`, color: L.mist, animation: open ? "lp-fadeUp .3s ease" : undefined }}>{a}</div>
              </div>
            );
          })}
        </div>
        <div style={{ marginTop: 22 }}><a href="/faq/" className="lp-chip">See all questions <span aria-hidden>→</span></a></div>
      </Section>

      {/* ============ FINAL CTA ============ */}
      <section style={{ padding: "8px 22px 96px" }}>
        <div className="lp-cta rv" style={{ position: "relative", overflow: "hidden", maxWidth: 1120, margin: "0 auto", borderRadius: 28,
          background: `radial-gradient(80% 120% at 100% 0%, ${L.gold}22, transparent 55%), linear-gradient(165deg, #24493A, ${L.night} 55%, ${L.night2})`,
          border: `1px solid ${L.night}`, padding: "64px 56px", boxSizing: "border-box", display: "grid", gridTemplateColumns: "1.3fr .7fr", gap: 40, alignItems: "end" }}>
          <div>
            <div style={{ font: `600 11px ${MONO}`, letterSpacing: ".16em", textTransform: "uppercase", color: L.gold, marginBottom: 14 }}>Before the next storm</div>
            <h2 style={{ font: `900 clamp(38px,6vw,60px)/.92 ${DISPLAY}`, textTransform: "uppercase", color: L.cream }}>Snow's coming.<br /><span style={{ color: L.gold }}>Beat the rush.</span></h2>
            <p style={{ color: "rgba(244,241,234,.75)", font: `400 18px/1.55 ${BODY}`, margin: "18px 0 0", maxWidth: 480 }}>
              Map your driveway in two minutes. It's free until you book your first plow.</p>
          </div>
          <div className="lp-ctas" style={{ display: "flex", flexDirection: "column", gap: 10 }}>
            <Btn big onClick={toAddress}>See my price</Btn>
            <Btn big ghost onClick={goDrive} style={{ color: L.cream, borderColor: "rgba(244,241,234,.3)" }}>Earn with DRIFT</Btn>
          </div>
        </div>
      </section>

      <StickyStart />

      {/* ============ FOOTER (dark anchor) ============ */}
      <footer className="lp-foot" style={{ background: "#0C0F0D", color: "rgba(244,241,234,.7)", padding: "44px 22px 48px" }}>
        <div style={{ maxWidth: 1120, margin: "0 auto", display: "flex", flexWrap: "wrap", gap: 28, justifyContent: "space-between", alignItems: "flex-start" }}>
          <div style={{ maxWidth: 360 }}>
            <div style={{ font: `900 30px/1 ${DISPLAY}`, letterSpacing: ".06em", color: L.cream }}>DRIFT</div>
            <p style={{ font: `400 13px/1.55 ${BODY}`, color: "rgba(244,241,234,.5)", margin: "10px 0 0" }}>
              The app that connects you with independent local plow operators. Duluth, MN ·{" "}
              <a href="mailto:driftplowing@gmail.com" style={{ color: "rgba(244,241,234,.72)" }}>driftplowing@gmail.com</a></p>
          </div>
          <nav aria-label="Snow plowing by town" className="lp-fcol">
            <Mono style={{ color: L.dim }}>Areas</Mono>
            {CITY_PAGES.map(([n, slug]) => <a key={slug} className="lp-link" href={`/${slug}/`}>{slug.startsWith("snow-removal") ? "Snow removal" : "Snow plowing"} {n}</a>)}
          </nav>
          <nav aria-label="Guides" className="lp-fcol">
            <Mono style={{ color: L.dim }}>Guides</Mono>
            {GUIDE_PAGES.map(([t, slug]) => <a key={slug} className="lp-link" href={`/${slug}/`}>{t}</a>)}
            <a className="lp-link" href="/guides/duluth-snow-emergency/">Duluth snow emergency</a>
            <a className="lp-link" href="/guides/superior-wi-calendar-parking/">Superior calendar parking</a>
            <a className="lp-link" href="/sidewalk-snow-removal-duluth/">Sidewalk snow removal</a>
            <a className="lp-link" href="/faq/">FAQ</a>
            <a className="lp-link" href="/learn/">Learning center</a>
            <a className="lp-link" href="/plow-jobs-duluth-mn/">Snow plow jobs</a>
            <a className="lp-link" href="/snowblower-jobs-duluth-mn/">Snowblower jobs</a>
            <a className="lp-link" href="/snow-shoveling-jobs-duluth-mn/">Snow shoveling jobs</a>
            <a className="lp-link" href="/about/">About</a>
            <a className="lp-link" href="/contact/">Contact</a>
          </nav>
          <div style={{ display: "flex", gap: "12px 26px", flexWrap: "wrap" }}>
            <button className="lp-link" onClick={onStart}>Get a plow</button>
            <button className="lp-link" onClick={goDrive}>Earn with DRIFT</button>
            <a className="lp-link" href="/?signin=driver">Driver sign in</a>
            {[["customerTerms", "Terms"], ["customerRelease", "Release & Waiver"], ["driverAgreement", "Driver Agreement"], ["privacy", "Privacy"]].map(([id, label]) => (
              <button key={id} className="lp-link" onClick={() => onLegal && onLegal(id)}>{label}</button>
            ))}
          </div>
        </div>
      </footer>
    </div>
  );
}
