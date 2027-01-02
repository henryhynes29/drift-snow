// DRIFT — marketing homepage (driftplowing.com front door).
//
// Art direction: warm paper, pine and gold, always light. (The app itself follows the phone's setting.)
//   Display: Big Shoulders Display — ONLY for the hero headline and big numbers.
//   Headings + body: Instrument Sans, sentence case, tight tracking.
//   Mono: IBM Plex Mono, used sparingly for small readouts.
// Kept short on purpose. Reviews show by themselves once there are 5 real ratings.
// Signature moment: the headline loads buried in snow and a plow blade clears it.
// Everything here is honest — no invented reviews, counts or ETAs.
import React, { useState, useEffect, useRef } from "react";
import EmojiIcon from "./Icon.jsx";
import { MAP_ENABLED, MAPBOX_TOKEN } from "./mapConfig.js"; // map LIBRARY loads on scroll
import "mapbox-gl/dist/mapbox-gl.css"; // the map library loads later, but its CSS must be static or the map canvas collapses
import { SIZES, estimateRange, estimateTotal } from "./lib/estimate.js";
import { REVIEWS } from "./lib/reviews.js";

// Search pages (static HTML in /public, built by scripts/seo-pages.mjs).
const CITY_PAGES = [["Duluth", "snow-plowing-duluth-mn"], ["Superior", "snow-removal-superior-wi"], ["Hermantown", "snow-plowing-hermantown-mn"],
  ["Proctor", "snow-plowing-proctor-mn"], ["Esko", "snow-plowing-esko-mn"], ["Cloquet", "snow-plowing-cloquet-mn"]];
const MORE_LINKS = [["Sidewalk snow removal", "sidewalk-snow-removal-duluth"], ["Car dig-outs", "car-dig-out-duluth"], ["Jump-starts", "jump-start-duluth"],
  ["What plowing costs in Duluth", "snow-plowing-cost-duluth"], ["Duluth's 24-hour sidewalk rule", "guides/duluth-sidewalk-snow-rules"], ["Winter parking in Duluth", "guides/duluth-winter-parking"],
  ["Duluth snow emergency", "guides/duluth-snow-emergency"], ["Superior calendar parking", "guides/superior-wi-calendar-parking"],
  ["Snow plow jobs", "plow-jobs-duluth-mn"], ["Snowblower jobs", "snowblower-jobs-duluth-mn"], ["Snow shoveling jobs", "snow-shoveling-jobs-duluth-mn"]];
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
          aria-label="Your address" aria-describedby="start-note" autoComplete="street-address" style={{ width: "100%", boxSizing: "border-box", height: 58, padding: "0 58px 0 46px",
            borderRadius: 16, background: L.panel, border: `1.5px solid ${L.lineHard}`, color: L.ice, font: `400 17px ${BODY}`, outline: "none" }} />
        <button type="button" onClick={locate} disabled={finding} aria-label={finding ? "Finding you" : "Use my location"} title="Use my location" style={{ position: "absolute", right: 5, top: 5, width: 48, height: 48,
          border: "none", background: "none", color: L.amber, display: "grid", placeItems: "center", cursor: "pointer", opacity: finding ? .5 : 1 }}><EmojiIcon e="target" s={22} /></button>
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

const PRESS = [
  { outlet: "FOX 21", quote: "A new on-demand snow removal service that connects customers with nearby snowplow drivers.",
    href: "https://www.fox21online.com/news/local/new-on-demand-snow-removal-service-available-in-twin-ports/article_92824b57-b220-483b-905f-5f2e606a4cd8.html" },
  { outlet: "Northern News Now", quote: "A Duluth man launches an on-demand service connecting Northland property owners with independent plowers.",
    href: "https://www.northernnewsnow.com/2026/12/02/duluth-man-launches-on-demand-snow-removal-service/" },
];
// One line under the main button; the full quotes are in PressBand further down.
function PressLine() {
  return (
    <div className="lp-pc" style={{ display: "flex", flexWrap: "wrap", justifyContent: "center", alignItems: "center", columnGap: 14, font: `400 14px ${BODY}`, color: L.mist }}>
      <span>As seen on</span>
      {PRESS.map(({ outlet, href }) => (
          <a key={outlet} href={href} target="_blank" rel="noopener" aria-label={`Read the ${outlet} story about DRIFT`}
            style={{ display: "inline-flex", alignItems: "center", minHeight: 44, font: `700 15px ${BODY}`, color: L.ice, textDecoration: "underline", textDecorationColor: L.lineHard, textUnderlineOffset: 4 }}>{outlet}</a>
      ))}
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
    <section className="f-sec"><h2 className="f-h" style={{ marginBottom: 20 }}>What neighbors say.</h2>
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
    </section>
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
    if (paused || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    t.current = setTimeout(() => setI((v) => (v + 1) % DEMO.length), 4200);
    return () => clearTimeout(t.current);
  }, [i, paused]);
  const key = DEMO[i].key;
  return (
    <div style={{ position: "relative", width: 300 }}
      onMouseEnter={() => setPaused(true)} onMouseLeave={() => setPaused(false)}>
      {/* beacon glow behind the phone */}
      <div aria-hidden className="lp-beacon" style={{ position: "absolute", inset: "-18% -30%", borderRadius: "50%",
        background: `radial-gradient(closest-side, ${P.amber}38, transparent 70%)`, zIndex: 0 }} />
      <div style={{ position: "relative", zIndex: 1, borderRadius: 46, padding: 10, background: "linear-gradient(160deg,#2A313D,#12161E 40%,#0B0E14)",
        border: `1px solid ${L.lineHard}`, boxShadow: "0 26px 50px rgba(22,32,27,.3), inset 0 1px 0 rgba(255,255,255,.08)", transform: "rotate(-2.5deg)" }}>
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
function DemoPrice() {
  return (
    <div>
      <div style={{ position: "relative", borderRadius: 12, overflow: "hidden", height: 100, border: `1px solid ${L.line}` }}>
        <AerialLot />
        <div style={{ position: "absolute", inset: 0, background: "linear-gradient(180deg,transparent 45%,rgba(0,0,0,.72))" }} />
        <div style={{ position: "absolute", left: 9, bottom: 8, display: "flex", alignItems: "center", gap: 5, font: `600 11px ${BODY}`, color: "#fff", textShadow: "0 1px 3px rgba(0,0,0,.7)" }}>
          <span style={{ width: 6, height: 6, borderRadius: "50%", background: P.amber, boxShadow: `0 0 0 3px ${P.amber}44` }} />My driveway</div>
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
      <div style={{ marginTop: 8, borderRadius: 12, background: "#14181F", border: "1px solid #20252E", padding: "4px 11px" }}>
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
        {["Sent", "Accepted", "Plowing", "Done"].map((s, k) => (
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
        <div style={{ flex: 1, minWidth: 0 }}><div style={{ font: `600 10.5px ${BODY}`, color: "#EEF3F8" }}>Your driver is plowing</div>
          <div style={{ font: `400 9px ${BODY}`, color: P.mist, marginTop: 1 }}>Watch live on the map</div></div>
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

// Service towns (used to check an address is in our area).
const TOWNS = [
  ["Duluth", 46.787, -92.100, "MN", true], ["Superior", 46.721, -92.104, "WI"], ["Hermantown", 46.807, -92.238, "MN"],
  ["Proctor", 46.747, -92.225, "MN"], ["Esko", 46.707, -92.363, "MN"], ["Cloquet", 46.722, -92.459, "MN"],
];

// ---------- the page ----------
// Short on purpose: book, see the price, know who's behind it, a few questions, drive for us.
const PHONE = { show: "(218) 800-9932", dial: "+12188009932" };   // same number as /contact/
const TRUST = [["cash", "Pick your price", "No surge or contract"], ["pickup", "Local pros", "Mostly plow companies"],
  ["receipt", "Pay when done", "Not done, no charge"], ["camera", "Photo proof", "Before and after"]];
// Must match the FAQPage data in index.html.
const FAQ = [
    ["How much does it cost to plow a driveway in Duluth?", `You outline your driveway once and we recommend a price from its size, slope and the snow depth. You can offer more or less. Most single-car driveways come in around ${estimateRange(SIZES[0].sqft).text} and most two-car driveways around ${estimateRange(SIZES[1].sqft).text} per storm, including the $10 call-out fee that goes to your driver and the $5 DRIFT booking fee. Offer more for a faster pickup mid-storm. You're only charged when it's done.`],
    ["How fast can someone come plow?", "Book whenever you need it. Your offer goes out to local drivers right away, and once one accepts you can watch them head over live. Arrival depends on who's out and how busy the storm is — raising your offer helps during big storms."],
    ["Can I schedule a plow before a storm?", "Yes. Pick a day and a 2-hour window up to 6 days ahead. Your card is held when you book and only charged once the job is done."],
    ["Who does the plowing?", "Independent local plow operators who use DRIFT to find jobs. They're not DRIFT employees — DRIFT is the app that connects you, handles booking and payment, and gives you live tracking and photos."],
];
const Logo = ({ href }) => (
  <a href={href} className="f-logo"><span>
    <svg width="26" height="26" viewBox="0 0 52 52" fill="none" aria-hidden="true">
      <path d="M14 10 L28 10 Q42 10 42 26 Q42 42 28 42 L14 42 Z" fill="#F4F1EA" />
      <path d="M22 18 L27 18 Q33 18 33 26 Q33 34 27 34 L22 34 Z" fill="#2F6E57" />
      <path d="M21 31 L34 23" stroke="#FFB020" strokeWidth="3.4" strokeLinecap="round" />
      <circle cx="34.5" cy="22.6" r="1.9" fill="#FFB020" />
    </svg></span>DRIFT</a>
);

export default function Landing({ onStart }) {
  return (
    <div className="f">
      {/* dangerouslySetInnerHTML so the pre-rendered HTML matches exactly (no escaped quotes) */}
      <style dangerouslySetInnerHTML={{ __html: CSS }} />
      <nav className="f-nav" aria-label="Main">
        <Logo href="#top" />
        <div className="f-links"><a href="#pricing">Pricing</a><a href="/faq/">FAQ</a><a href="/learn/">Winter guides</a></div>
        <div><a className="f-earn" href="/drive.html">Earn with DRIFT</a><a className="f-in" href="/?signin=1">Sign in</a></div>
      </nav>

      <main>
      <header id="top" className="f-hero">
        {/* The towns are part of the h1 so search engines see the service and the places in the main heading. */}
        <h1><PlowedHeadline />{" "}<span className="f-tag">Snow plowing in Duluth, Superior and Hermantown.</span></h1>
        <div className="f-show" id="how">
          <div className="f-phone"><div><PhoneDemo /></div></div>
          <ul>{TRUST.map(([ic, t, d]) => <li key={t}><span><EmojiIcon e={ic} s={18} /></span><div><b>{t}</b>{d}</div></li>)}</ul>
        </div>
        <div className="f-book"><MapStart onStart={onStart} /><PressLine /></div>
      </header>

      <section id="pricing" className="f-band"><div className="f-sec f-two">
        <div><h2 className="f-h">You pick the price.</h2>
          <p className="f-p">We suggest a fair one from your driveway's size. Most of it goes to your driver, and you can cancel free until they arrive.</p></div>
        <div className="f-split">
          <div className="f-row"><span>Typical 2-car driveway</span><b>${EX.total}</b></div>
          <div className="f-bar"><i style={{ flex: DRV }}>${DRV} to your driver</i><i style={{ flex: EX.total - DRV }}>${EX.total - DRV} DRIFT</i></div>
        </div>
      </div></section>

      <Reviews />

      <div className="f-pair">
        <section className="f-sec f-me"><div className="f-word">
          <h2>You deserve a job done right.</h2>
          <p>I stand behind every customer who books with DRIFT. If something isn't right, reach out to me directly and I'll work to fix it.</p>
          <div>
            <span><b>Henry, founder</b>Duluth local<br />Army National Guard</span>
            <a href={`tel:${PHONE.dial}`} aria-label={`Call Henry at ${PHONE.show}`}><i><EmojiIcon e="phone" s={21} /></i>Call</a>
            <a href={`sms:${PHONE.dial}`} aria-label={`Text Henry at ${PHONE.show}`}><i><EmojiIcon e="chat" s={21} /></i>Text</a>
          </div>
          <small>{PHONE.show}</small>
        </div></section>

        <section className="f-sec"><h2 className="f-h">Questions, answered.</h2>
          <div className="f-faq">{FAQ.map(([q, a]) => <details key={q}><summary>{q}<span aria-hidden>+</span></summary><p>{a}</p></details>)}</div>
          <a className="f-more" href="/faq/">See all questions</a>
        </section>
      </div>

      <section className="f-sec f-wide"><div className="f-earnbox">
        <div><h2>Got a plow?<br /><em>Get paid.</em></h2><p>Keep 80% of every offer, the $10 call-out fee and all of your tips.</p></div>
        <div><a className="f-gold" href="/drive.html">See open jobs</a><a className="f-line" href="/drive.html?crew=hand">I have a snowblower or shovel</a></div>
      </div></section>
      </main>

      <StickyStart />

      <footer className="f-foot"><div>
        <div><Logo href="#top" /><p>The app that connects you with independent local plow operators in the Twin Ports. <a href="mailto:driftplowing@gmail.com">driftplowing@gmail.com</a></p></div>
        <nav aria-label="DRIFT"><a href="/about/">About</a><a href="/contact/">Contact</a><a href="/faq/">FAQ</a><a href="/learn/">Winter guides</a><a href="/drive.html">Earn with DRIFT</a><a href="/?signin=driver">Driver sign in</a>
          <a href="/terms/">Terms</a><a href="/privacy/">Privacy</a><a href="/release/">Release &amp; waiver</a><a href="/driver-agreement/">Driver agreement</a></nav>
        <details id="area"><summary>All towns, services and guides</summary><nav aria-label="Towns, services and guides">
          {CITY_PAGES.map(([n, slug]) => <a key={slug} href={`/${slug}/`}>{slug.startsWith("snow-removal") ? "Snow removal" : "Snow plowing"} {n}</a>)}
          {MORE_LINKS.map(([t, slug]) => <a key={slug} href={`/${slug}/`}>{t}</a>)}</nav></details>
      </div></footer>
    </div>
  );
}

const CSS = `
html{scroll-behavior:smooth}
@view-transition{navigation:auto}
.lp-btn{transition:transform .18s cubic-bezier(.2,.8,.2,1),box-shadow .25s ease,background .2s ease}
.lp-btn:not(.lp-btn-ghost):hover{transform:translateY(-2px);box-shadow:0 12px 30px rgba(255,176,32,.45)}
.lp-btn:active{transform:scale(.97)!important}
@keyframes lp-fadeUp{from{opacity:0;transform:translateY(12px)}to{opacity:1;transform:none}}
@keyframes lp-plowdown{0%{transform:translateY(-4px)}70%{transform:translateY(34px)}100%{transform:translateY(34px)}}
@keyframes lp-clear{0%{clip-path:inset(0 0 100% 0)}70%{clip-path:inset(0 0 0 0)}100%{clip-path:inset(0 0 0 0)}}
@keyframes lp-reveal{0%{clip-path:inset(-10% 100% -10% -2%)}78%{clip-path:inset(-10% -2% -10% -2%)}100%{clip-path:inset(-10% -2% -10% -2%)}}
@keyframes lp-drive{0%{left:-.95em;opacity:1}78%{left:calc(100% - .83em);opacity:1}100%{left:calc(100% + .5em);opacity:0}}
@keyframes lp-spray{0%{transform:translate(0,0);opacity:.95}100%{transform:translate(var(--sx),var(--sy));opacity:0}}
@keyframes lp-strobe{0%,100%{opacity:1}50%{opacity:.25}}
@keyframes lp-beacon{0%,100%{opacity:.55;transform:scale(1)}50%{opacity:1;transform:scale(1.06)}}
.lp-snowword{color:transparent;-webkit-background-clip:text;background-clip:text;
background:radial-gradient(circle at 30% 40%,rgba(255,255,255,.9) .9px,transparent 1.4px) 0 0/7px 7px,
radial-gradient(circle at 70% 70%,rgba(255,255,255,.6) .7px,transparent 1.2px) 3px 2px/9px 9px,
linear-gradient(180deg,#C7D2CB 0%,#9DAAA2 100%);-webkit-background-clip:text;background-clip:text;opacity:1}
.lp-clean{clip-path:inset(-10% -2% -10% -2%);animation:lp-reveal 2.3s cubic-bezier(.45,.05,.4,1) .5s both}
.lp-truck{left:calc(100% + .5em);opacity:0;animation:lp-drive 2.3s cubic-bezier(.45,.05,.4,1) .5s both}
.lp-strobe{animation:lp-strobe 1.1s ease-in-out infinite}
.lp-beacon{animation:lp-beacon 2.6s ease-in-out infinite}
.lp-pc input:focus{border-color:${L.amber}!important;box-shadow:0 0 0 3px ${L.amber}33}
.lp-pc input::placeholder{color:${L.dim}}
.f{min-height:100vh;background:${L.bg};color:${L.ice};font:400 16px/1.5 ${BODY};overflow-x:clip;-webkit-font-smoothing:antialiased}.f *{box-sizing:border-box}.f a{color:inherit}.f h1,.f h2{margin:0}
.f a:focus-visible,.f button:focus-visible,.f summary:focus-visible{outline:3px solid ${L.gold};outline-offset:2px}
.f-logo{display:flex;align-items:center;gap:9px;font:900 26px/1 ${DISPLAY};letter-spacing:.06em;text-decoration:none}.f-logo span{width:32px;height:32px;border-radius:8px;background:#2F6E57;display:grid;place-items:center}
.f-nav{position:sticky;top:0;z-index:40;display:flex;justify-content:space-between;align-items:center;padding:7px 16px 7px 20px;background:${L.bg};border-bottom:1px solid ${L.line}}
.f-nav>div{display:flex;align-items:center;gap:12px}.f-nav>.f-links{display:none}
.f-in,.f-links a{display:inline-flex;align-items:center;min-height:44px;text-decoration:none;font-weight:600;font-size:14.5px;white-space:nowrap}
.f-earn{display:inline-flex;align-items:center;min-height:44px;padding:0 14px;border-radius:99px;border:1.5px solid ${L.amber}66;color:${L.amber}!important;text-decoration:none;font-weight:600;font-size:14.5px;white-space:nowrap}
.f-hero{display:grid;grid-template-columns:minmax(0,1fr);max-width:480px;margin:0 auto;padding:14px 22px 20px}
.f-hero h1{font-size:inherit;font-weight:inherit}.f-hero h1>span:first-child{margin-bottom:8px!important}.f-hero h1>span:first-child>span:first-child{font-size:min(8.6vw,46px)!important}.f-hero .lp-word{font-size:min(18.5vw,100px)!important}
.f-tag{display:block;text-align:center;color:${L.mist};font-size:min(15px,3.8vw);letter-spacing:-.01em;line-height:1.4;white-space:nowrap}
/* The phone is drawn at 300 x 562 and scaled by --k: the smaller of what the width and the height of the screen allow. */
.f-show{--w:.495;--t:.5;--k:min(var(--w),var(--t));display:flex;justify-content:center;align-items:center;gap:18px;margin:12px 0 18px;scroll-margin-top:90px}
.f-phone{flex:none;width:calc(300px*var(--k));height:calc(562px*var(--k))}.f-phone>div{width:300px;height:562px;transform:scale(var(--k));transform-origin:0 0}
@media(min-width:410px){.f-show{--w:.56}}@media(min-width:428px){.f-show{--w:.6}}@media(max-width:387px){.f-show{--w:.44}}@media(max-width:371px){.f-show{--w:.4}}@media(max-width:339px){.f-show{--w:.37}}
@media(min-height:690px){.f-show{--t:.545}}@media(min-height:720px){.f-show{--t:.6}}@media(max-height:659px){.f-show{--t:.44}}@media(max-height:629px){.f-show{--t:.385}}@media(max-height:599px){.f-show{--t:.363}}
.f-show ul{list-style:none;margin:0;padding:0;display:grid;gap:16px}.f-show li{display:flex;gap:10px;align-items:center;font-size:13.5px;line-height:1.3;color:${L.mist};white-space:nowrap}.f-show li b{display:block;font:700 16.5px/1.25 ${BODY};letter-spacing:-.015em;color:${L.ice}}
.f-show li>span{flex:none;width:34px;height:34px;border-radius:10px;background:${L.amber};color:${L.cream};display:grid;place-items:center}
@media(max-width:371px){.f-nav{padding-left:16px}.f-earn{padding:0 10px;font-size:13px}.f-nav>div{gap:8px}.f-show{gap:12px}.f-show li{gap:8px;font-size:12.5px}.f-show li b{font-size:15px}.f-show li>span{width:28px;height:28px}}
.f-sec{max-width:520px;margin:0 auto;padding:38px 22px}.f-band{background:${L.bg2};scroll-margin-top:60px}
.f-h{font:600 32px/1.08 ${BODY};letter-spacing:-.035em;text-wrap:balance}.f-p{margin:10px 0 0;color:${L.mist};font-size:16.5px}
.f-split{margin-top:20px;background:#fff;border:1px solid ${L.line};border-radius:20px;padding:18px}.f-row{display:flex;justify-content:space-between;align-items:baseline;gap:12px;font-weight:600}.f-row b{font:900 42px/1 ${DISPLAY}}
.f-bar{display:flex;height:50px;border-radius:12px;overflow:hidden;margin-top:12px;color:${L.cream};font-weight:600;font-size:15px}.f-bar i{font-style:normal;display:flex;align-items:center;padding:0 13px;background:${L.amber};white-space:nowrap}.f-bar i+i{background:${L.ice};justify-content:center;min-width:92px;padding:0 8px}
.f-me{padding-bottom:6px}.f-word{background:#fff;border:1px solid ${L.line};border-radius:24px;padding:26px 22px 18px;box-shadow:0 10px 30px rgba(22,32,27,.07)}.f-word h2{font:600 28px/1.1 ${BODY};letter-spacing:-.035em;text-wrap:balance}.f-word p{margin:10px 0 0;color:${L.mist};font-size:16.5px}
.f-word>div{display:flex;align-items:center;gap:14px;margin-top:18px;padding-top:16px;border-top:1px solid ${L.line}}.f-word span{flex:1;font-size:14.5px;line-height:1.4;color:${L.mist}}.f-word span b{display:block;font-size:17px;color:${L.ice}}.f-word a{display:grid;justify-items:center;gap:4px;text-decoration:none;font-weight:600;font-size:14px}.f-word i{width:50px;height:50px;border-radius:50%;background:${L.amber};color:${L.cream};display:grid;place-items:center}.f-word small{display:none}
.f-faq{margin-top:16px;border-top:1px solid ${L.lineHard}}.f-faq details{border-bottom:1px solid ${L.lineHard}}.f-faq summary{list-style:none;display:flex;justify-content:space-between;gap:14px;align-items:center;min-height:58px;padding:9px 0;font-weight:600;font-size:17px;line-height:1.3;cursor:pointer}.f summary::-webkit-details-marker{display:none}.f-faq summary span{font-size:26px;font-weight:300;color:${L.amber};transition:transform .2s}.f-faq details[open] summary span{transform:rotate(45deg)}.f-faq p{margin:0 0 18px;color:${L.mist}}
.f-more{display:inline-flex;align-items:center;min-height:44px;margin-top:8px;font-weight:600;color:${L.amber}!important}
.f-earnbox{background:radial-gradient(120% 90% at 90% 0%,#2C5A47,${L.night} 65%);color:${L.cream};border-radius:26px;padding:28px 22px 24px}.f-earnbox h2{font:900 48px/.92 ${DISPLAY};text-transform:uppercase}.f-earnbox em{font-style:normal;color:${L.gold}}.f-earnbox p{margin:14px 0 20px;color:rgba(244,241,234,.82);font-size:16.5px}
.f-gold,.f-line{display:grid;place-items:center;min-height:54px;border-radius:99px;text-decoration:none;font-weight:600;font-size:17px}.f-gold{background:${L.gold};color:${L.onGold}!important}.f-line{margin-top:10px;border:1.5px solid rgba(244,241,234,.35)}
.f-foot{background:#0C0F0D;color:rgba(244,241,234,.75);padding:34px 22px 112px}.f-foot>div{max-width:476px;margin:0 auto}.f-foot p{font-size:14.5px;margin:12px 0}.f-foot nav{display:grid;grid-template-columns:1fr 1fr;column-gap:14px}.f-foot nav a{min-height:42px;display:flex;align-items:center;text-decoration:none;font-size:15px;line-height:1.25}.f-foot summary{min-height:46px;display:flex;align-items:center;font-weight:600;cursor:pointer;list-style:none;text-decoration:underline;text-underline-offset:4px}
.lp-sticky{position:fixed;z-index:45;left:0;right:0;bottom:0;padding:10px 16px calc(10px + env(safe-area-inset-bottom));background:${L.bg};border-top:1px solid ${L.line};transition:transform .25s ease}
@media(max-width:900px){.lp-reviews{grid-template-columns:1fr!important}}
@media(min-width:901px){
.lp-sticky{display:none}.f-nav{padding:10px max(28px,calc(50vw - 540px))}.f-nav>.f-links{display:flex;gap:26px}.f-nav>div{gap:20px}
.f-hero{max-width:1136px;padding:52px 28px 60px;grid-template-columns:minmax(0,1fr) auto;grid-template-rows:auto auto;column-gap:60px;align-items:start}.f-hero h1{align-self:end}.f-show{grid-column:2;grid-row:1/3;--k:.94;gap:34px;margin:0;align-self:center}.f-book{grid-column:1}
.f-hero h1>span:first-child>span:first-child{font-size:66px!important}.f-hero .lp-word{font-size:144px!important}.f-tag{font-size:19px;margin-bottom:22px}
.f-show ul{gap:26px}.f-show li{font-size:15.5px;gap:14px}.f-show li b{font-size:20px}.f-show li>span{width:44px;height:44px;border-radius:13px}
.f-sec{max-width:1136px;padding:56px 28px}.f-h{font-size:42px}.f-p{font-size:18px;max-width:480px}.f-two{display:grid;grid-template-columns:1fr 1fr;gap:60px;align-items:center}.f-split{margin:0;padding:26px}.f-row b{font-size:56px}.f-row{font-size:18px}
.f-pair{max-width:1136px;margin:0 auto;display:grid;grid-template-columns:1fr 1.1fr;gap:4px;align-items:start}.f-pair .f-sec{margin:0}.f-word{padding:34px 32px 26px}.f-word h2{font-size:36px}.f-word p{font-size:18px}.f-word small{display:block;margin-top:14px;font-size:17px;font-weight:600}
.f-wide{padding-top:10px}.f-earnbox{display:grid;grid-template-columns:1.2fr 1fr;gap:50px;align-items:center;padding:46px}.f-earnbox h2{font-size:66px}.f-earnbox p{margin-bottom:0;font-size:18px}
.f-foot{padding:44px 28px 50px}.f-foot>div{max-width:1080px;display:grid;grid-template-columns:1fr 1.4fr;gap:10px 60px}.f-foot nav{grid-template-columns:repeat(3,1fr)}.f-foot details{grid-column:1/-1}.f-foot details nav{grid-template-columns:repeat(4,1fr)}
}
@media(min-width:901px) and (max-width:1060px){.f-show{--k:.8;gap:22px}.f-hero{column-gap:30px}.f-hero .lp-word{font-size:112px!important}.f-hero h1>span:first-child>span:first-child{font-size:51px!important}.f-tag{font-size:17px}}
@media(prefers-reduced-motion:reduce){.f *{animation:none!important;transition:none!important}.lp-truck{display:none!important}.lp-clean{clip-path:none!important}}
`;
