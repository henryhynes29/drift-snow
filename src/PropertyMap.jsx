// ============================================================
// Mapbox map components for DRIFT
//   - MapPropertyDesigner: outline the driveway on satellite. One thing to do at a
//     time: address, tap the corners, see the price, hazards. If nobody taps for
//     12 seconds a finger demo plays (DrawDemo).
//   - LiveMap: read-only satellite map with markers + route line.
// Needs VITE_MAPBOX_TOKEN.
// ============================================================
import React, { useRef, useEffect, useState } from "react";
import mapboxgl from "mapbox-gl";
import MapboxGeocoder from "@mapbox/mapbox-gl-geocoder";
import area from "@turf/area";
import "mapbox-gl/dist/mapbox-gl.css";
import "@mapbox/mapbox-gl-geocoder/dist/mapbox-gl-geocoder.css";
import { C, FD, FB } from "./theme.js";
import Icon from "./Icon.jsx";

import { MAPBOX_TOKEN as TOKEN, MAP_ENABLED, plowMapUrl, shovelMapUrl, SHOVEL_COLOR, hazardsChecked, walkChecked } from "./mapConfig.js";
import DrawDemo from "./DrawDemo.jsx";
if (TOKEN) mapboxgl.accessToken = TOKEN;
// Some browsers can't draw maps at all (graphics turned off, very old phones). Starting a map
// there throws and takes the whole app down, so check once and show a message instead.
const CAN_DRAW = (() => {
  try {
    const cv = document.createElement("canvas"), gl = cv.getContext("webgl2") || cv.getContext("webgl");
    gl?.getExtension("WEBGL_lose_context")?.loseContext();
    return !!gl;
  } catch { return false; }
})();
const MAP_OK = !!TOKEN && CAN_DRAW;
export { MAP_ENABLED } from "./mapConfig.js";

const SQM_TO_SQFT = 10.7639;
const STYLE = "mapbox://styles/mapbox/satellite-streets-v12";
const DULUTH = { lng: -92.0905, lat: 46.79 };

// Marker colors are fixed (they sit on satellite imagery, not on the app theme).
const TRUCK_FILL = "#FFB020";
const TRUCK_INK = "#1A1204";
const HAZARD_FILL = "#FF453A";
const MARKER_SHADOW = "0 2px 6px rgba(0,0,0,.35)";

const DEMO_AFTER_MS = 12000;               // no corner tapped for this long: play the finger demo
const feetApart = (a, b) => Math.hypot((a.lat - b.lat) * 364000, (a.lng - b.lng) * 364000 * Math.cos((a.lat * Math.PI) / 180));

const closeRing = (coords) => {
  if (coords.length < 3) return coords;
  const a = coords[0], b = coords[coords.length - 1];
  return (a[0] === b[0] && a[1] === b[1]) ? coords : [...coords, a];
};
const polyFeature = (coords, props) => ({
  type: "Feature", properties: props || {},
  geometry: { type: "Polygon", coordinates: [closeRing(coords)] },
});
const ringToCoords = (ring) => {
  const c = ring.slice();
  if (c.length > 1) { const a = c[0], b = c[c.length - 1]; if (a[0] === b[0] && a[1] === b[1]) c.pop(); }
  return c;
};

// Rectangle of widthFt x lengthFt centered on [lng, lat], long side north-south.
function rectAround(lng, lat, widthFt, lengthFt) {
  const dLat = (lengthFt / 2) / 364000;
  const dLng = (widthFt / 2) / (364000 * Math.cos((lat * Math.PI) / 180));
  return [
    [lng - dLng, lat + dLat],
    [lng + dLng, lat + dLat],
    [lng + dLng, lat - dLat],
    [lng - dLng, lat - dLat],
  ];
}

// Small "x" for close / cancel buttons.
function XMark({ s = 14 }) {
  return (
    <svg width={s} height={s} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2"
      strokeLinecap="round" style={{ display: "inline-block", verticalAlign: "middle", flexShrink: 0 }}>
      <path d="M6 6l12 12M18 6L6 18" />
    </svg>
  );
}

// ---- DOM marker helpers (SVG only, never text glyphs) ----
function circleEl(d, fill, glyphSvg) {
  const circle = document.createElement("div");
  circle.style.cssText =
    `width:${d}px;height:${d}px;border-radius:50%;background:${fill};border:2px solid #fff;` +
    `box-sizing:border-box;display:grid;place-items:center;box-shadow:${MARKER_SHADOW};`;
  circle.innerHTML = glyphSvg;
  return circle;
}

// LiveMap marker. mk: { lng, lat, kind?: "truck", size?, pulse?, ring? }
function makeMarkerEl(mk) {
  if (mk.label) { // open job: a price tag pin
    const tag = document.createElement("div");
    tag.textContent = mk.label;
    const tappable = typeof mk.onClick === "function";
    tag.style.cssText = `font:800 13px/1 system-ui,sans-serif;color:#1A1204;background:${mk.color || TRUCK_FILL};border:2px solid #fff;` +
      `border-radius:999px;padding:5px 8px;box-shadow:${MARKER_SHADOW};white-space:nowrap;` +
      (tappable ? "pointer-events:auto;cursor:pointer;" : "pointer-events:none;");
    if (tappable) {
      // Pins get reused when the job list changes, so always call the newest handler.
      tag._onPick = mk.onClick;
      const fire = (e) => { e.stopPropagation(); e.preventDefault(); tag._onPick(); };
      tag.addEventListener("click", fire);
      tag.setAttribute("role", "button");
      tag.setAttribute("aria-label", `Open job · ${mk.label}`);
    }
    return tag;
  }
  const isTruck = mk.kind === "truck";
  const base = isTruck ? 30 : 28;
  const d = mk.size ? Math.max(16, Math.round((mk.size * base) / 28)) : base;
  const fill = isTruck ? TRUCK_FILL : C.plow;

  const wrap = document.createElement("div");
  wrap.style.cssText = `width:${d}px;height:${d}px;display:grid;place-items:center;pointer-events:none;`;

  if (mk.pulse) {
    const r = d + 14;
    const ring = document.createElement("div");
    ring.style.cssText =
      `position:absolute;left:50%;top:50%;width:${r}px;height:${r}px;margin:-${r / 2}px 0 0 -${r / 2}px;` +
      `border-radius:50%;border:2px solid ${mk.ring || fill};opacity:.7;box-sizing:border-box;`;
    wrap.appendChild(ring);
  }

  const g = Math.round(d * (isTruck ? 0.62 : 0.5));
  const glyph = isTruck
    ? `<svg width="${g}" height="${g}" viewBox="-1 1 24 24" fill="none" stroke="${TRUCK_INK}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">` +
      `<path d="M3 7h9v8H3zM12 10h4l3 3v2h-7z"/><circle cx="7" cy="17.5" r="1.8"/><circle cx="16.5" cy="17.5" r="1.8"/></svg>`
    : `<svg width="${g}" height="${g}" viewBox="0 0 24 24"><circle cx="12" cy="12" r="5.5" fill="#fff"/></svg>`;
  wrap.appendChild(circleEl(d, fill, glyph));
  if (mk.name) { // owner map: driver's first name next to the truck
    const pill = labelPill(mk.name);
    pill.style.borderColor = "rgba(255,255,255,.35)"; pill.style.left = `${d + 4}px`; pill.style.top = `${Math.round(d / 2) - 9}px`;
    wrap.style.position = "relative"; wrap.appendChild(pill);
  }
  return wrap;
}

// Small, precise hazard markers: a shape that fits the hazard type, centered
// exactly on the spot, with its name next to it. Kept small so the pin sits
// right on the thing (a 16px mark on a 19-zoom satellite view ≈ a foot or two).
const HAZ_SHAPES = {
  well:   `<circle cx="9" cy="9" r="6" fill="none" stroke="${HAZARD_FILL}" stroke-width="3"/><circle cx="9" cy="9" r="1.6" fill="${HAZARD_FILL}"/>`,
  uneven: `<path d="M9 2.5L16 15H2z" fill="${HAZARD_FILL}" stroke="#fff" stroke-width="1.6" stroke-linejoin="round"/>`,
  drain:  `<rect x="3" y="3" width="12" height="12" rx="1.5" fill="${HAZARD_FILL}" stroke="#fff" stroke-width="1.6"/><path d="M6.5 6.5v5M9 6.5v5M11.5 6.5v5" stroke="#fff" stroke-width="1.3"/>`,
  post:   `<circle cx="9" cy="9" r="5.5" fill="${HAZARD_FILL}" stroke="#fff" stroke-width="2"/>`,
  other:  `<path d="M9 2l7 7-7 7-7-7z" fill="${HAZARD_FILL}" stroke="#fff" stroke-width="1.6" stroke-linejoin="round"/>`,
};
function labelPill(text) {
  const pill = document.createElement("div");
  pill.textContent = text;
  pill.style.cssText = "position:absolute;white-space:nowrap;pointer-events:none;font:700 11px/1 system-ui,sans-serif;color:#fff;" +
    "background:rgba(10,12,16,.82);border:1px solid rgba(255,69,58,.7);border-radius:6px;padding:3px 6px;";
  return pill;
}
function makeHazardEl(kind, label) {
  const wrap = document.createElement("div");
  wrap.style.cssText = "position:relative;width:18px;height:18px;pointer-events:none;";
  wrap.innerHTML = `<svg width="18" height="18" viewBox="0 0 18 18" style="filter:drop-shadow(0 1px 2px rgba(0,0,0,.6))">${HAZ_SHAPES[kind] || HAZ_SHAPES.other}</svg>`;
  if (label) { const pill = labelPill(label); pill.style.left = "22px"; pill.style.top = "1px"; wrap.appendChild(pill); }
  return wrap;
}
// Name tag for a curb line or a septic / garden area, placed in its middle.
function makeHazardTag(label) {
  const wrap = document.createElement("div");
  wrap.style.cssText = "position:relative;width:0;height:0;pointer-events:none;";
  const pill = labelPill(label); pill.style.transform = "translate(-50%,-50%)";
  wrap.appendChild(pill);
  return wrap;
}
const midpointOf = (coords, shape) => {
  if (shape === "line") { const a = coords[Math.floor((coords.length - 1) / 2)], b = coords[Math.ceil((coords.length - 1) / 2)]; return [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]; }
  const n = coords.length; return [coords.reduce((s, c) => s + c[0], 0) / n, coords.reduce((s, c) => s + c[1], 0) / n];
};

// ============================================================
// LiveMap — read-only satellite map w/ markers + optional route
// ============================================================
export function LiveMap({ center, markers = [], route, height = 220, interactive = true, fit = false, onPick }) {
  const el = useRef(null), mapRef = useRef(null), markerObjs = useRef([]);
  const [loaded, setLoaded] = useState(false);
  const onPickRef = useRef(onPick);
  useEffect(() => { onPickRef.current = onPick; }, [onPick]);
  useEffect(() => {
    if (!MAP_OK || !el.current || mapRef.current) return;
    const c = center || DULUTH;
    const m = new mapboxgl.Map({ container: el.current, style: STYLE, center: [c.lng, c.lat],
      zoom: center ? 16.2 : 12, interactive, attributionControl: false, dragRotate: false, pitchWithRotate: false });
    mapRef.current = m;
    m.on("load", () => {
      m.addSource("route", { type: "geojson", data: { type: "Feature", geometry: { type: "LineString", coordinates: [] } } });
      m.addLayer({ id: "route", type: "line", source: "route", layout: { "line-cap": "round" },
        paint: { "line-color": C.amber, "line-width": 3, "line-dasharray": [1.5, 1.2] } });
      setLoaded(true);
    });
    // Tap-to-set: a click drops the caller's pin (used by the driver home-zone map,
    // so a driver can set their spot without GPS — works even in in-app browsers).
    m.on("click", (e) => { if (onPickRef.current) onPickRef.current(+e.lngLat.lng.toFixed(5), +e.lngLat.lat.toFixed(5)); });
    return () => { m.remove(); mapRef.current = null; markerObjs.current = []; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => { const m = mapRef.current; if (m && center && !fit) m.easeTo({ center: [center.lng, center.lat], duration: 600 }); }, [center?.lng, center?.lat]);
  // fit: zoom out to show every marker (e.g. all open jobs + the driver)
  const fitKey = fit ? markers.map((mk) => `${mk.lng.toFixed(4)},${mk.lat.toFixed(4)}`).join("|") : "";
  useEffect(() => {
    const m = mapRef.current; if (!m || !fit || !markers.length) return;
    if (markers.length === 1) { m.easeTo({ center: [markers[0].lng, markers[0].lat], zoom: 14, duration: 500 }); return; }
    const b = new mapboxgl.LngLatBounds();
    markers.forEach((mk) => b.extend([mk.lng, mk.lat]));
    m.fitBounds(b, { padding: 40, maxZoom: 15, duration: 500 });
  }, [fitKey]);
  useEffect(() => {
    const m = mapRef.current; if (!m) return;
    const key = markers.map((mk) => `${mk.kind || ""}${mk.label || ""}${mk.name || ""}`).join("|");
    if (markerObjs.current.length !== markers.length || markerObjs.current.key !== key) {
      markerObjs.current.forEach((o) => o.remove());
      markerObjs.current = markers.map((mk) => new mapboxgl.Marker({ element: makeMarkerEl(mk) }).setLngLat([mk.lng, mk.lat]).addTo(m));
      markerObjs.current.key = key;
    } else { markers.forEach((mk, i) => { const o = markerObjs.current[i]; o.setLngLat([mk.lng, mk.lat]); if (mk.onClick) o.getElement()._onPick = mk.onClick; }); }
  }, [markers]);
  useEffect(() => {
    const m = mapRef.current; if (!m || !loaded) return;
    const src = m.getSource("route"); if (src) src.setData({ type: "Feature", geometry: { type: "LineString", coordinates: route || [] } });
  }, [route, loaded]);
  if (!MAP_OK) {
    const grid = encodeURIComponent(
      `<svg xmlns="http://www.w3.org/2000/svg" width="28" height="28"><path d="M28 0H0V28" fill="none" stroke="${C.mapGrid}" stroke-width="1"/></svg>`);
    return <div style={{ width: "100%", height, borderRadius: 16, border: `1px solid ${C.line}`,
      backgroundColor: C.mapBg, backgroundImage: `url("data:image/svg+xml,${grid}")`, backgroundSize: "28px 28px",
      display: "grid", placeItems: "center", font: `500 13px ${FB}`, color: C.mistDim }}>{TOKEN ? "This browser can't show the map" : "Map preview"}</div>;
  }
  return <div ref={el} style={{ width: "100%", height, borderRadius: 16, overflow: "hidden", border: `1px solid ${C.line}` }} />;
}

function TokenMissing() {
  if (TOKEN) return (
    <div style={{ padding: "18px 20px", borderRadius: 14, background: C.slate, border: `1px solid ${C.line}`, color: C.mist, font: `400 15px/1.5 ${FB}` }}>
      <div style={{ font: `600 17px ${FB}`, color: C.ice, marginBottom: 6 }}>This browser can't show the map</div>
      Open driftplowing.com in Safari or Chrome on your phone to outline your driveway.
    </div>
  );
  return (
    <div style={{ padding: "18px 20px", borderRadius: 14, background: C.slate, border: `1px solid ${C.line}`, color: C.mist, font: `400 13px/1.55 ${FB}` }}>
      <div style={{ display: "flex", alignItems: "center", gap: 8, font: `600 15px ${FB}`, color: C.ice, marginBottom: 6 }}>
        <Icon e="map" s={18} color={C.mist} /> Map needs a Mapbox token
      </div>
      Add <code style={{ background: C.night2, border: `1px solid ${C.lineSoft}`, padding: "1px 6px", borderRadius: 6, color: C.ice, fontSize: 12 }}>VITE_MAPBOX_TOKEN</code> in
      Vercel &gt; Settings &gt; Environment Variables, then redeploy.
    </div>
  );
}

// Things a plow can hit. Each is a pin (tap once), a line (tap along it) or an
// area (tap around it). Drivers see every one before they accept a job.
export const HAZARD_TYPES = [
  { id: "curb", label: "Curb / edge", shape: "line" },
  { id: "uneven", label: "Raised concrete / ledge", shape: "point" },
  { id: "well", label: "Well cap", shape: "point" },
  { id: "septic", label: "Septic area", shape: "area" },
  { id: "garden", label: "Garden / landscaping", shape: "area" },
  { id: "drain", label: "Drain / grate", shape: "point" },
  { id: "post", label: "Post / mailbox", shape: "point" },
  { id: "other", label: "Something else", shape: "point" },
];
const SHAPE_WORD = { point: "pin", line: "line", area: "area" };
const hazardType = (id) => HAZARD_TYPES.find((t) => t.id === id) || HAZARD_TYPES[HAZARD_TYPES.length - 1];


// ============================================================
// MapPropertyDesigner — starting outline + tap-to-outline
// ============================================================
// crew: a plow company is outlining a customer's driveway (src/crm), not a homeowner their own. The customer is asked about hazards later.
// focus "shovel": they only want shoveling, so nothing here asks for a driveway.
export default function MapPropertyDesigner({ existing, onDone, onQuote, onShovelQuote, onPlace, onMapped, saveLabel = "Save property", autoStart = false, focus = null, crew = false }) {
  const el = useRef(null), mapRef = useRef(null), modeRef = useRef("idle"), hazMarkers = useRef([]), centerRef = useRef(existing?.center || null);
  const zonesRef = useRef([]);
  const [ready, setReady] = useState(false);
  const [mode, setMode] = useState(focus === "shovel" && existing?.center ? "shovel" : "idle"); // idle | plow | push | shovel | hazpick | hazard
  const [hazKind, setHazKind] = useState(null); // which hazard type is being placed
  const hazKindRef = useRef(null);
  const [checked, setChecked] = useState(() => walkChecked(existing));
  const walkOnlyCheck = useRef(walkChecked(existing) && !hazardsChecked(existing)); // checked for shoveling, not for a plow yet
  const [draft, setDraft] = useState([]);    // [[lng,lat],...] current shape
  const [demo, setDemo] = useState(false);       // the finger demo is playing
  const [demoSeen, setDemoSeen] = useState(false); // it only starts by itself once
  const [searching, setSearching] = useState(false); // changing the address
  const [touches, setTouches] = useState(0);     // bumps when they pan or zoom, so the demo doesn't interrupt
  const [zones, setZones] = useState([]);    // [{ mode, coords }]
  const [hazards, setHazards] = useState([]); // [{ kind, label, shape: point|line|area, coords }]
  const [labelIdx, setLabelIdx] = useState(null); // hazard index awaiting a label
  const [address, setAddress] = useState(existing?.address || "");
  const [located, setLocated] = useState(!!existing?.center);
  const [locating, setLocating] = useState(false);   // GPS lookup in progress
  const [locErr, setLocErr] = useState("");
  const rootRef = useRef(null), controlsRef = useRef(null);
  const [barH, setBarH] = useState(66);          // height of the app's top bar, so the question pins right under it
  const demoTimers = useRef([]);
  const onPlaceRef = useRef(onPlace); onPlaceRef.current = onPlace;
  const applyLocRef = useRef(null);   // shared "center the map here + start drawing" fn

  // Use my location: get GPS, reverse-geocode to an address, then drop the user
  // into the same flow a search result does.
  const useMyLocation = () => {
    if (!navigator.geolocation) { setLocErr("Your device won't share location — type your address instead."); return; }
    setLocating(true); setLocErr("");
    navigator.geolocation.getCurrentPosition(async (p) => {
      const lng = p.coords.longitude, lat = p.coords.latitude;
      let placeName = "";
      try {
        const r = await fetch(`https://api.mapbox.com/geocoding/v5/mapbox.places/${lng},${lat}.json?types=address&limit=1&access_token=${TOKEN}`);
        const j = await r.json();
        placeName = j?.features?.[0]?.place_name || "";
      } catch { /* no address text — the map still centers correctly */ }
      applyLocRef.current?.(lng, lat, placeName);
      setLocating(false);
    }, (err) => {
      setLocating(false);
      setLocErr(err.code === 1 ? "Location is blocked. Allow it in your browser, or type your address."
        : "Couldn't get your location — type your address instead.");
    }, { enableHighAccuracy: true, timeout: 12000, maximumAge: 30000 });
  };

  // Teach the gesture: trace an example driveway outline near the house, hold,
  // then clear it — so the user outlines their own (the auto-rectangle was
  // usually wrong). Uses the "demo"/"demo-pts" overlay sources.
  const playDrawDemo = (lng, lat) => {
    const m = mapRef.current; if (!m || !m.getSource("demo")) return;
    demoTimers.current.forEach((t) => clearTimeout(t)); demoTimers.current = [];
    // an example driveway rectangle offset a touch from the pin
    const ring = rectAround(lng, lat, 14, 42); // [[lng,lat]x4]
    const demoSrc = m.getSource("demo"), ptsSrc = m.getSource("demo-pts");
    const clearDemo = () => {
      try { demoSrc.setData({ type: "FeatureCollection", features: [] });
        ptsSrc.setData({ type: "FeatureCollection", features: [] }); } catch { /* ignore */ }
    };
    const setPts = (pts, o = 1) => ptsSrc.setData({ type: "FeatureCollection",
      features: pts.map((c) => ({ type: "Feature", properties: { o }, geometry: { type: "Point", coordinates: c } })) });
    const setPoly = (pts, o, lo) => demoSrc.setData({ type: "FeatureCollection",
      features: pts.length >= 3 ? [{ type: "Feature", properties: { o, lo }, geometry: { type: "Polygon", coordinates: [[...pts, pts[0]]] } }]
        : pts.length >= 2 ? [{ type: "Feature", properties: { o: 0, lo }, geometry: { type: "LineString", coordinates: pts } }] : [] });
    clearDemo();
    // drop the four corners one at a time (like tapping), then show the fill
    const shown = [];
    ring.forEach((c, i) => {
      demoTimers.current.push(setTimeout(() => {
        shown.push(c); setPts(shown); setPoly(shown, 0.16, 0.95);
      }, 400 + i * 420));
    });
    // hold the finished shape, then fade and clear so they start fresh
    const holdAt = 400 + ring.length * 420 + 500;
    demoTimers.current.push(setTimeout(() => setPts([], 0.3), holdAt));           // fade dots
    demoTimers.current.push(setTimeout(() => setPoly(ring, 0.05, 0.3), holdAt + 180));
    demoTimers.current.push(setTimeout(clearDemo, holdAt + 700));
  };

  // Nobody tapped a corner for 12 seconds: play the finger demo.
  useEffect(() => {
    if (!ready || !located || mode !== "plow" || draft.length || demo || demoSeen) return;
    const t = setTimeout(() => { setDemo(true); setDemoSeen(true); }, DEMO_AFTER_MS);
    return () => clearTimeout(t);
  }, [ready, located, mode, draft.length, demo, demoSeen, touches]);

  // Keep a finished shape in view. (The page scrolls itself when the step changes, below.)
  const showShape = (coords) => {
    setTimeout(() => {
      try {
        const b = new mapboxgl.LngLatBounds(); coords.forEach((c) => b.extend(c));
        mapRef.current?.resize(); // the map just got shorter to make room for the next question
        mapRef.current?.fitBounds(b, { padding: 32, maxZoom: 20, duration: 500 });
      } catch { /* map already gone */ }
    }, 80);
  };

  useEffect(() => { modeRef.current = mode; }, [mode]);
  useEffect(() => { hazKindRef.current = hazKind; }, [hazKind]);
  useEffect(() => { zonesRef.current = zones; }, [zones]);

  // seed from an existing (editing) property
  useEffect(() => {
    if (!existing?.features?.length || zones.length || hazards.length) return;
    const zs = [], hz = [];
    existing.features.forEach((f) => {
      const t = f.geometry?.type, pr = f.properties || {};
      const kind = pr.kind || "other", label = pr.label || hazardType(kind).label;
      if (t === "Polygon" && pr.mode === "hazard") hz.push({ kind, label, shape: "area", coords: ringToCoords(f.geometry.coordinates[0]) });
      else if (t === "Polygon") zs.push({ mode: ["push", "shovel"].includes(pr.mode) ? pr.mode : "plow", coords: ringToCoords(f.geometry.coordinates[0]) });
      else if (t === "LineString") hz.push({ kind, label, shape: "line", coords: f.geometry.coordinates });
      else if (t === "Point") hz.push({ kind: pr.kind || "other", label: pr.label || "Hazard", shape: "point", coords: [f.geometry.coordinates] });
    });
    zonesRef.current = zs;
    setZones(zs); setHazards(hz);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // init map + layers once
  useEffect(() => {
    if (!MAP_OK || mapRef.current || !el.current) return;
    const c = existing?.center || DULUTH;
    const map = new mapboxgl.Map({ container: el.current, style: STYLE, center: [c.lng, c.lat],
      zoom: existing?.center ? 19 : 13, attributionControl: false, dragRotate: false, pitchWithRotate: false });
    mapRef.current = map;
    map.addControl(new mapboxgl.NavigationControl({ showCompass: false }), "top-right");

    // Center the map on a found location and drop the user into drawing. Shared
    // by the address search and the "Use my location" button.
    const applyLocation = (lng, lat, placeName) => {
      // A different house: whatever they drew belongs to the old one.
      const moved = centerRef.current && feetApart(centerRef.current, { lng, lat }) > 300;
      if (moved) { zonesRef.current = []; setZones([]); setHazards([]); setChecked(false); }
      centerRef.current = { lng, lat };
      setAddress((old) => placeName || (moved ? "" : old));
      setLocated(true); setSearching(false);
      onPlaceRef.current?.({ address: placeName || "", center: { lng, lat } });
      try { if (placeName) geocoder._inputEl.value = placeName.replace(/, United States$/, ""); } catch { /* geocoder internals changed */ }
      map.flyTo({ center: [lng, lat], zoom: 19.4, speed: 1.5 });
      const hasPlowZone = zonesRef.current.some((z) => z.mode === "plow");
      if (focus === "shovel") { if (!zonesRef.current.some((z) => z.mode === "shovel")) { setDraft([]); setMode("shovel"); } }
      else if (!hasPlowZone) {
        setDraft([]);
        setMode("plow");
        playDrawDemo(lng, lat);
      }
    };
    applyLocRef.current = applyLocation;

    const geocoder = new MapboxGeocoder({ accessToken: TOKEN, mapboxgl, marker: false, countries: "us", types: "address", placeholder: crew ? "Type their address…" : "Type your home address…" });
    map.addControl(geocoder, "top-left");
    geocoder.on("result", (e) => {
      const g = e.result.center;
      // Don't auto-draw a (usually-wrong) rectangle. Instead, drop the user
      // straight into draw mode and play a quick "trace your driveway" demo so
      // they learn the gesture and outline their own, accurately.
      applyLocation(g[0], g[1], e.result.place_name);
    });

    // Arrived from the homepage price check with an address: show the demo + draw mode.
    if (autoStart && existing?.center && !(existing.features || []).length) {
      if (focus !== "shovel") {
        setMode("plow");
        // wait until the map (and demo sources) are ready before playing
        map.once("idle", () => playDrawDemo(existing.center.lng, existing.center.lat));
      }
      // show their address in the search box (without running a new search)
      try { if (existing.address) geocoder._inputEl.value = existing.address.replace(/, United States$/, ""); } catch { /* geocoder internals changed */ }
    }

    map.on("movestart", (e) => { if (e.originalEvent) setTouches((n) => n + 1); }); // panning or zooming by hand
    map.on("click", (e) => {
      const m = modeRef.current;
      const pt = [e.lngLat.lng, e.lngLat.lat];
      if (m === "plow" || m === "push" || m === "shovel") {
        // user started drawing — stop the demo so dots don't clash
        if (demoTimers.current.length) {
          demoTimers.current.forEach((t) => clearTimeout(t)); demoTimers.current = [];
          try { map.getSource("demo")?.setData({ type: "FeatureCollection", features: [] });
            map.getSource("demo-pts")?.setData({ type: "FeatureCollection", features: [] }); } catch { /* ignore */ }
        }
        setDraft((d) => [...d, pt]);
      }
      else if (m === "hazard") {
        const t = hazardType(hazKindRef.current);
        if (t.shape === "point") {
          setHazards((h) => { if (t.id === "other") setLabelIdx(h.length); return [...h, { kind: t.id, label: t.label, shape: "point", coords: [pt] }]; });
          setMode("idle"); setHazKind(null);
        } else setDraft((d) => [...d, pt]);
      }
    });

    map.on("load", () => {
      map.addSource("work", { type: "geojson", data: { type: "FeatureCollection", features: [] } });
      // demo overlay: a ghost outline that traces an example driveway, then clears
      map.addSource("demo", { type: "geojson", data: { type: "FeatureCollection", features: [] } });
      map.addSource("demo-pts", { type: "geojson", data: { type: "FeatureCollection", features: [] } });
      map.addLayer({ id: "demo-fill", type: "fill", source: "demo",
        paint: { "fill-color": C.amber, "fill-opacity": ["coalesce", ["get", "o"], 0.18] } });
      map.addLayer({ id: "demo-line", type: "line", source: "demo",
        layout: { "line-cap": "round", "line-join": "round" },
        paint: { "line-color": C.amber, "line-width": 3, "line-opacity": ["coalesce", ["get", "lo"], 0.9], "line-dasharray": [1.5, 1] } });
      map.addLayer({ id: "demo-vert", type: "circle", source: "demo-pts",
        paint: { "circle-radius": 5, "circle-color": C.amber, "circle-stroke-color": "#fff", "circle-stroke-width": 2, "circle-opacity": ["coalesce", ["get", "o"], 1], "circle-stroke-opacity": ["coalesce", ["get", "o"], 1] } });
      map.addLayer({ id: "zone-fill", type: "fill", source: "work", filter: ["==", ["get", "kind"], "zone"],
        paint: { "fill-color": ["match", ["get", "mode"], "push", C.push, "shovel", SHOVEL_COLOR, C.plow], "fill-opacity": ["match", ["get", "mode"], "shovel", 0.5, 0.32] } });
      map.addLayer({ id: "zone-line", type: "line", source: "work", filter: ["==", ["get", "kind"], "zone"],
        layout: { "line-cap": "round", "line-join": "round" },
        paint: { "line-color": ["match", ["get", "mode"], "push", C.push, "shovel", SHOVEL_COLOR, C.plow], "line-width": 3 } });
      map.addLayer({ id: "haz-fill", type: "fill", source: "work", filter: ["==", ["get", "kind"], "hazarea"],
        paint: { "fill-color": HAZARD_FILL, "fill-opacity": 0.28 } });
      map.addLayer({ id: "haz-line", type: "line", source: "work", filter: ["in", ["get", "kind"], ["literal", ["hazarea", "hazline"]]],
        layout: { "line-cap": "round", "line-join": "round" }, paint: { "line-color": HAZARD_FILL, "line-width": 3 } });
      map.addLayer({ id: "draft-line", type: "line", source: "work", filter: ["==", ["get", "kind"], "draftline"],
        layout: { "line-cap": "round", "line-join": "round" }, paint: { "line-color": ["case", ["==", ["get", "haz"], true], HAZARD_FILL, ["==", ["get", "shovel"], true], SHOVEL_COLOR, C.amber], "line-width": 3, "line-dasharray": [1.5, 1] } });
      map.addLayer({ id: "verts", type: "circle", source: "work", filter: ["==", ["get", "kind"], "vert"],
        paint: { "circle-radius": ["case", ["==", ["get", "haz"], true], 4, 6], "circle-color": ["case", ["==", ["get", "haz"], true], HAZARD_FILL, ["==", ["get", "shovel"], true], SHOVEL_COLOR, C.amber], "circle-stroke-color": "#fff", "circle-stroke-width": 2 } });
      setReady(true);
    });

    return () => { demoTimers.current.forEach((t) => clearTimeout(t)); map.remove(); mapRef.current = null; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // sync the geojson (zones, pending, draft) to the map
  useEffect(() => {
    const m = mapRef.current; if (!m || !ready) return;
    const src = m.getSource("work"); if (!src) return;
    const feats = [];
    zones.forEach((z) => feats.push(polyFeature(z.coords, { kind: "zone", mode: z.mode })));
    hazards.forEach((h) => {
      if (h.shape === "area" && h.coords.length >= 3) feats.push(polyFeature(h.coords, { kind: "hazarea" }));
      if (h.shape === "line" && h.coords.length >= 2) feats.push({ type: "Feature", properties: { kind: "hazline" }, geometry: { type: "LineString", coordinates: h.coords } });
    });
    const haz = mode === "hazard", shovel = mode === "shovel"; // colors the outline while they draw it
    if (draft.length >= 2) feats.push({ type: "Feature", properties: { kind: "draftline", haz, shovel }, geometry: { type: "LineString", coordinates: draft } });
    draft.forEach((p) => feats.push({ type: "Feature", properties: { kind: "vert", haz, shovel }, geometry: { type: "Point", coordinates: p } }));
    src.setData({ type: "FeatureCollection", features: feats });
  }, [zones, draft, hazards, mode, ready]);

  // hazard markers (DOM + inline SVG)
  useEffect(() => {
    const m = mapRef.current; if (!m) return;
    hazMarkers.current.forEach((o) => o.remove());
    hazMarkers.current = hazards.map((h) => h.shape === "point"
      ? new mapboxgl.Marker({ element: makeHazardEl(h.kind, h.label), anchor: "center" }).setLngLat(h.coords[0]).addTo(m)
      : new mapboxgl.Marker({ element: makeHazardTag(h.label), anchor: "center" }).setLngLat(midpointOf(h.coords, h.shape)).addTo(m));
  }, [hazards]);

  // area / price
  const plowCoords = zones.filter((z) => z.mode === "plow").map((z) => z.coords);
  const sqft = Math.round(plowCoords.reduce((s, c) => s + (c.length >= 3 ? area(polyFeature(c)) : 0), 0) * SQM_TO_SQFT);
  const price = onQuote ? onQuote(sqft) : null;
  const hasPlow = sqft > 0;
  const shovelZones = zones.filter((z) => z.mode === "shovel");
  const shovelFt = Math.round(shovelZones.reduce((s, z) => s + (z.coords.length >= 3 ? area(polyFeature(z.coords)) : 0), 0) * SQM_TO_SQFT);
  const shovelOnly = focus === "shovel";          // opened just to map shoveling
  const mapped = hasPlow || shovelFt > 0;         // something is drawn, so it can be saved
  const walksOnly = !hasPlow && (shovelOnly || shovelFt > 0);
  const tool = walksOnly ? "snowblower" : "plow"; // what could hit a hazard here

  useEffect(() => { onMapped?.(mapped); }, [mapped]);

  // actions
  const start = (m) => { if (!located) return; setDraft([]); setMode(m); };
  const closeShape = () => {
    if (draft.length < 3) return;
    const shape = { mode, coords: draft };
    if (mode === "plow" && walkOnlyCheck.current) { walkOnlyCheck.current = false; setChecked(false); }
    setZones((z) => [...z, shape]); setDraft([]); setMode("idle"); showShape(shape.coords);
  };
  const redraw = () => { setZones((z) => z.filter((x) => x.mode !== "plow")); setDraft([]); setMode("plow"); };
  const cancelDraw = () => { setDraft([]); setMode("idle"); setHazKind(null); };
  const pickHazard = (id) => {
    setHazKind(id); setDraft([]); setMode("hazard");
    const m = mapRef.current; if (m && m.getZoom() < 19.5) m.easeTo({ zoom: 20, duration: 400 }); // closer in = more accurate taps
  };
  const finishHazardShape = () => {
    const t = hazardType(hazKind);
    if (draft.length < (t.shape === "area" ? 3 : 2)) return;
    setHazards((h) => [...h, { kind: t.id, label: t.label, shape: t.shape, coords: draft }]);
    setDraft([]); setMode("idle"); setHazKind(null);
  };
  const undoPoint = () => setDraft((d) => d.slice(0, -1));
  const removeLastZone = () => setZones((z) => z.slice(0, -1));
  const [otherText, setOtherText] = useState("");
  const labelHazard = (lbl) => { setHazards((h) => h.map((x, i) => (i === labelIdx ? { ...x, label: lbl.trim() || "Hazard" } : x))); setLabelIdx(null); setOtherText(""); };
  const removeHazard = (i) => setHazards((h) => h.filter((_, k) => k !== i));

  const done = () => {
    const zs = zones;
    const features = [
      ...zs.map((z) => polyFeature(z.coords, z.mode === "plow" ? { mode: "plow", hazardsChecked: true } : z.mode === "shovel" && !hasPlow ? { mode: "shovel", walkChecked: true } : { mode: z.mode })),
      ...hazards.map((h) => {
        const props = { mode: "hazard", kind: h.kind, label: h.label || "Hazard" };
        if (h.shape === "area") return polyFeature(h.coords, props);
        if (h.shape === "line") return { type: "Feature", properties: props, geometry: { type: "LineString", coordinates: h.coords } };
        return { type: "Feature", properties: props, geometry: { type: "Point", coordinates: h.coords[0] } };
      }),
    ];
    // Pass the structured zones + hazards too — the driver card reads job.site.zones
    // to show WHERE to plow and pile snow. (Previously only `features` was passed, so
    // the drawn plow areas were baked into the map image but lost as data → zones:[].)
    onDone({ address, center: centerRef.current, features, zones: zs, hazards, sqft,
      mapImg: hasPlow ? plowMapUrl(features, centerRef.current) : shovelMapUrl(features, centerRef.current) });
  };

  // Which step is on screen. It decides how tall the map is and where the page sits.
  const stage = !located ? "find" : mode === "hazpick" ? "pick" : mode === "shovel" ? "shovel" : mode !== "idle" || !mapped ? "draw"
    : !checked && !hazards.length ? "ask" : "done";
  const firstStage = useRef(true);
  useEffect(() => {
    const bar = document.querySelector("header"); // the app's sticky top bar
    if (bar?.offsetHeight) setBarH(bar.offsetHeight);
  }, []);
  // New step: question at the top, its buttons below. The last step is longer, so make sure its button shows.
  useEffect(() => {
    if (firstStage.current) { firstStage.current = false; return; }
    const t = setTimeout(() => {
      mapRef.current?.resize();
      if (stage === "done") controlsRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
      else rootRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
    }, 60);
    return () => clearTimeout(t);
  }, [stage]);

  if (!MAP_OK) return <TokenMissing />;

  // Map height = the screen minus everything else that step needs. [everything else, smallest, tallest]
  const [mapOff, mapMin, mapMax] = { find: [260, 220, 400], draw: [346, 200, 400], shovel: [400, 180, 400], ask: [416, 140, 300], pick: [428, 110, 260], done: [500, 140, 260] }[stage];
  const tabBar = autoStart ? 0 : 65; // editing from the app: the bottom tabs take room too

  // ---- button styles (flat fills, hairlines; read C at render time) ----
  const btn = (extra) => ({ flex: 1, minHeight: 52, borderRadius: 12, cursor: "pointer", border: "1px solid transparent",
    font: `600 15px ${FB}`, letterSpacing: "normal", display: "flex", alignItems: "center", justifyContent: "center", gap: 8,
    padding: "0 14px", WebkitTapHighlightColor: "transparent", ...extra });
  const primary = (extra) => btn({ background: C.amber, color: C.onAmber, ...extra });
  const confirm = (extra) => btn({ background: C.push, color: C.onPush, ...extra });
  const secondary = (extra) => btn({ background: C.slate, color: C.ice, border: `1px solid ${C.line}`, ...extra });
  const dangerOutline = (extra) => btn({ background: "transparent", color: C.danger, border: `1px solid ${C.danger}73`, ...extra });
  const disabledBtn = (extra) => btn({ background: C.slate, color: C.mistDim, border: `1px solid ${C.line}`, cursor: "default", ...extra });
  const shovelFill = { background: SHOVEL_COLOR, color: "#fff" };   // shoveling is always purple, on the map and off
  const small = { minHeight: 44, font: `600 14px ${FB}` };

  const active = mode !== "idle";
  const asking = located && mapped && !active && !checked && !hazards.length && !crew;   // the hazard question

  // One headline that always says the next thing to do.
  const kind = hazardType(hazKind);
  const title =
    !located ? (shovelOnly ? "Where should we shovel?" : "Where should we plow?")
    : mode === "plow" ? `Tap the corners of ${crew ? "the" : "your"} driveway`
    : mode === "push" ? "Tap around where the snow should go"
    : mode === "shovel" ? "Tap the corners of the area to shovel or snowblow"
    : mode === "hazpick" ? `What could a ${tool} hit?`
    : mode === "hazard" ? (kind.shape === "point" ? `Tap right on the ${kind.label.toLowerCase()}`
      : `Tap ${kind.shape === "line" ? "along" : "around"} the ${kind.label.toLowerCase()}`)
    : asking ? `Could a ${tool} hit anything here?`
    : shovelOnly ? (shovelZones.length ? (autoStart ? "You're all set" : "Add another, or save") : "What needs shoveling or snowblowing?")
    : !mapped ? `Outline ${crew ? "the" : "your"} driveway`
    : crew ? "Mark anything you know about" : "You're all set";
  const stepNow = !located ? 0 : !mapped || mode === "plow" ? 1 : checked ? 3 : 2;
  const showSearch = !located || searching;
  const text = (extra) => ({ background: "none", border: "none", cursor: "pointer", padding: "10px 6px", minHeight: 44, font: `600 14px ${FB}`, color: C.amber, WebkitTapHighlightColor: "transparent", ...extra });

  return (
    <div ref={rootRef} className={showSearch ? "dm dm-search" : "dm"} style={{ scrollMarginTop: barH }}>
      {/* the address box hides once we have the house; zoom buttons hide while it's open */}
      <style>{`.dm:not(.dm-search) .mapboxgl-ctrl-geocoder{display:none}.dm-search .mapboxgl-ctrl-top-right{display:none}
        .dm .mapboxgl-ctrl-top-left{width:100%}.dm .mapboxgl-ctrl-geocoder{width:calc(100% - 20px);max-width:none;margin:10px}
        .dm .mapboxgl-ctrl-geocoder--input{font-size:16px}
        .dm-map{height:clamp(var(--lo),calc(100vh - var(--off)),var(--hi));height:clamp(var(--lo),calc(100svh - var(--off)),var(--hi))}`}</style>

      {/* the question stays pinned under the top bar, so it's always readable while they tap */}
      <div style={{ position: "sticky", top: barH, zIndex: 6, background: C.night, margin: "0 -20px 4px", padding: "8px 20px 4px" }}>
      {(!shovelOnly || autoStart) && (
        <div role="progressbar" aria-label="Setup" aria-valuemin={0} aria-valuemax={3} aria-valuenow={stepNow} style={{ display: "flex", gap: 6, marginBottom: 10 }}>
          {[0, 1, 2].map((i) => <span key={i} style={{ flex: 1, height: 4, borderRadius: 3, background: i < stepNow ? C.push : i === stepNow ? C.amber : C.line }} />)}
        </div>
      )}
      <h2 aria-live="polite" style={{ margin: 0, font: `700 21px/1.2 ${FB}`, letterSpacing: "-.02em", color: C.ice }}>{title}</h2>
      </div>
      {located && !searching && stage !== "ask" && stage !== "pick" && (
        <div style={{ display: "flex", alignItems: "center", gap: 6, minHeight: 44, marginBottom: 4, font: `400 14px ${FB}`, color: C.mist }}>
          <Icon e="pin" s={15} />
          <span style={{ flex: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{(address || "Your spot on the map").replace(/, United States$/, "")}</span>
          {(!shovelOnly || autoStart) && !active && <button onClick={() => setSearching(true)} style={text({ padding: "6px 0" })}>Change</button>}
          {mode === "plow" && !draft.length && <button onClick={() => setDemo(true)} style={text({ padding: "6px 0" })}>Show me how</button>}
        </div>
      )}

      {/* the map: tall enough to tap accurately, short enough that the buttons stay on screen */}
      <div style={{ position: "relative" }}>
        <div ref={el} className="dm-map" style={{ width: "100%", "--off": `${mapOff + tabBar}px`, "--lo": `${mapMin}px`, "--hi": `${mapMax}px`, borderRadius: 14, overflow: "hidden",
          border: `1.5px solid ${mode === "shovel" ? SHOVEL_COLOR : active ? C.amber : C.line}` }} />
        {demo && mode === "plow" && <DrawDemo onClose={() => setDemo(false)} />}
        {/* Use my location: until they've picked a spot, offer GPS instead of typing */}
        {!located && (
          <button onClick={useMyLocation} disabled={locating}
            style={{ position: "absolute", left: "50%", bottom: 12, transform: "translateX(-50%)", zIndex: 5, cursor: locating ? "default" : "pointer",
              display: "flex", alignItems: "center", gap: 8, padding: "12px 16px", borderRadius: 999, border: "none", whiteSpace: "nowrap",
              background: C.amber, color: C.onAmber, font: `600 14px ${FB}`, boxShadow: "0 4px 16px rgba(0,0,0,.3)", WebkitTapHighlightColor: "transparent" }}>
            <Icon e="target" s={16} /> {locating ? "Finding you…" : "Use my location"}
          </button>
        )}
      </div>
      {/* color key, once there's something to shovel */}
      {(shovelZones.length > 0 || mode === "shovel") && (
        <div style={{ display: "flex", flexWrap: "wrap", gap: "4px 16px", marginTop: 10, font: `600 13px ${FB}`, color: C.ice }}>
          {[!walksOnly && [C.plow, "Plow"], [SHOVEL_COLOR, "Shovel or snowblow"]].filter(Boolean).map(([c, t]) => (
            <span key={t} style={{ display: "inline-flex", alignItems: "center", gap: 7 }}>
              <span style={{ width: 14, height: 14, borderRadius: 4, background: c + "66", border: `2px solid ${c}`, boxSizing: "border-box" }} />{t}</span>
          ))}
        </div>
      )}
      {locErr && <div role="alert" style={{ marginTop: 8, font: `500 13.5px/1.45 ${FB}`, color: C.danger }}>{locErr}</div>}

      <div ref={controlsRef} style={{ scrollMarginBottom: 16 }}>
      {/* the price, the moment there's a driveway to measure */}
      {hasPlow && !shovelOnly && !active && (
        <div style={{ marginTop: 12, display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12 }}>
          <div>
            <div style={{ font: `600 16px ${FB}`, color: C.ice }}>{crew ? "Price a visit" : "Your price"}</div>
            <div style={{ font: `400 13px/1.4 ${FB}`, color: C.mist, marginTop: 2 }}>
              {sqft.toLocaleString()} sq ft · {shovelFt > 0 ? "shoveling price is on the next screen" : crew ? "you can change it next" : "you can change it when you book"}</div>
          </div>
          {price != null && <div style={{ font: `700 36px ${FD}`, color: C.amber, lineHeight: 1, fontVariantNumeric: "tabular-nums" }}>${price}</div>}
        </div>
      )}
      {hasPlow && !shovelOnly && !active && !crew && price > 100 && (
        <p style={{ margin: "8px 0 0", font: `400 13px/1.5 ${FB}`, color: C.mist }}>Bigger or steeper driveways take more time and fuel, so the suggestion runs higher. Offer what feels fair and a driver decides whether to take it.</p>
      )}
      {walksOnly && shovelFt > 0 && !active && onShovelQuote && (
        <div style={{ marginTop: 12, display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12 }}>
          <div>
            <div style={{ font: `600 16px ${FB}`, color: C.ice }}>Your price</div>
            <div style={{ font: `400 13px/1.4 ${FB}`, color: C.mist, marginTop: 2 }}>{shovelFt.toLocaleString()} sq ft to shovel · you can change it when you book</div>
          </div>
          <div style={{ font: `700 36px ${FD}`, color: SHOVEL_COLOR, lineHeight: 1, fontVariantNumeric: "tabular-nums" }}>${onShovelQuote(shovelFt)}</div>
        </div>
      )}
      {shovelOnly && !(walksOnly && onShovelQuote) && <div style={{ marginTop: 12, font: `600 15px ${FB}`, color: C.ice, textAlign: "center" }}>{shovelFt > 0 ? `${shovelFt.toLocaleString()} sq ft to shovel` : "No areas marked yet"}</div>}

      {/* ---- controls: state machine ---- */}
      {labelIdx !== null ? (
        // labeling a just-dropped hazard
        <div style={{ marginTop: 10 }}>
          <div style={{ font: `600 13px ${FB}`, color: C.ice, marginBottom: 8 }}>What is it? (so the driver knows)</div>
          <div style={{ display: "flex", gap: 8 }}>
            <input autoFocus value={otherText} onChange={(e) => setOtherText(e.target.value)} placeholder="e.g. sprinkler head, big rock"
              onKeyDown={(e) => { if (e.key === "Enter") labelHazard(otherText); }}
              style={{ flex: 1, minWidth: 0, background: C.slate, color: C.ice, border: `1px solid ${C.line}`, borderRadius: 12,
                padding: "0 14px", minHeight: 48, font: `500 15px ${FB}`, outline: "none" }} />
            <button onClick={() => labelHazard(otherText)} style={primary({ flex: "0 0 auto", minHeight: 48 })}>Save</button>
          </div>
        </div>
      ) : mode === "plow" || mode === "push" || mode === "shovel" ? (
        // actively drawing
        <div style={{ marginTop: 10, display: "grid", gap: 8 }}>
          {draft.length >= 3 ? (
            <button onClick={closeShape} style={primary(mode === "shovel" ? shovelFill : undefined)}><Icon e="check" s={18} strokeWidth={2.2} /> Close shape</button>
          ) : (
            <button disabled style={disabledBtn()}>{`Tap ${3 - draft.length} more corner${3 - draft.length > 1 ? "s" : ""}`}</button>
          )}
          <div style={{ display: "flex", gap: 8 }}>
            {draft.length > 0 && <button onClick={undoPoint} style={secondary(small)}><Icon e="undo" s={16} /> Undo last tap</button>}
            {(hasPlow || mode !== "plow") && <button onClick={cancelDraw} style={dangerOutline(small)}><XMark s={14} /> Cancel</button>}
          </div>
        </div>
      ) : mode === "hazpick" ? (
        <div style={{ marginTop: 10 }}>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
            {HAZARD_TYPES.map((t) => (
              <button key={t.id} onClick={() => pickHazard(t.id)}
                style={secondary({ flex: "none", minHeight: 48, justifyContent: "space-between", textAlign: "left", font: `600 14px/1.2 ${FB}`, padding: "0 12px" })}>
                <span>{t.label}</span>
                <span style={{ font: `500 11px ${FB}`, color: C.mistDim, flexShrink: 0, marginLeft: 6 }}>{SHAPE_WORD[t.shape]}</span>
              </button>
            ))}
          </div>
          <button onClick={cancelDraw} style={secondary({ width: "100%", marginTop: 8, ...small, color: C.mist })}><XMark s={14} /> Cancel</button>
        </div>
      ) : mode === "hazard" ? (
        <div style={{ marginTop: 10, display: "grid", gap: 8 }}>
          {hazardType(hazKind).shape !== "point" && (() => {
            const need = (hazardType(hazKind).shape === "area" ? 3 : 2) - draft.length;
            return need <= 0
              ? <button onClick={finishHazardShape} style={primary()}><Icon e="check" s={18} strokeWidth={2.2} /> Done</button>
              : <button disabled style={disabledBtn()}>{`Tap ${need} more point${need > 1 ? "s" : ""}`}</button>;
          })()}
          <div style={{ display: "flex", gap: 8 }}>
            {hazardType(hazKind).shape !== "point" && (
              <button onClick={undoPoint} disabled={!draft.length}
                style={draft.length ? secondary(small) : disabledBtn(small)}><Icon e="undo" s={16} /> Undo last tap</button>
            )}
            <button onClick={cancelDraw} style={dangerOutline(small)}><XMark s={14} /> Cancel</button>
          </div>
        </div>
      ) : (
        // idle: the one next step, then smaller extras
        <div style={{ marginTop: 12, display: "grid", gap: 8 }}>
          {located && !hasPlow && !shovelOnly && <button onClick={() => start("plow")} style={mapped ? secondary() : primary()}><Icon e="plowtruck" s={18} /> {crew ? "Outline the driveway" : "Outline my driveway"}</button>}
          {shovelOnly && located && !asking && <button onClick={() => start("shovel")} style={shovelZones.length ? secondary() : primary(shovelFill)}>
            <Icon e="broom" s={16} color={shovelZones.length ? SHOVEL_COLOR : undefined} /> {shovelZones.length ? "Add another area" : "Map an area to shovel or snowblow"}</button>}
          {asking && <>
            <div style={{ display: "flex", gap: 8 }}>
              <button onClick={() => setMode("hazpick")} style={secondary()}><Icon e="cone" s={16} color={C.danger} /> Yes, mark it</button>
              <button onClick={() => setChecked(true)} style={secondary()}><Icon e="check" s={16} /> No, all clear</button>
            </div>
            <p style={{ margin: 0, font: `400 13px/1.5 ${FB}`, color: C.mist }}>
              Think curbs, raised concrete, well caps, septic, gardens. Drivers can't see what's under the snow, so anything not marked is my responsibility.</p>
          </>}
        </div>
      )}

      {/* marked hazards */}
      {hazards.length > 0 && !active && (
        <div style={{ marginTop: 12, borderTop: `1px solid ${C.line}` }}>
          {hazards.map((h, i) => (
            <div key={i} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", minHeight: 44,
              borderBottom: `1px solid ${C.line}`, font: `500 14px ${FB}`, color: C.ice }}>
              <span style={{ display: "flex", alignItems: "center", gap: 8 }}>
                <span style={{ width: 8, height: 8, borderRadius: "50%", background: HAZARD_FILL, flexShrink: 0 }} />{h.label || "Hazard"}</span>
              <button onClick={() => removeHazard(i)} style={text({ color: C.danger, padding: "8px 0 8px 12px" })}>Remove</button>
            </div>
          ))}
        </div>
      )}

      {/* one-time hazard confirmation, required to save */}
      {mapped && !active && !asking && !crew && !(shovelOnly && hasPlow && checked) && <label style={{ marginTop: 12, display: "flex", gap: 11, alignItems: "flex-start", cursor: "pointer", padding: "12px 14px",
        borderRadius: 12, background: checked ? C.push + "12" : C.slate, border: `1.5px solid ${checked ? C.push + "80" : C.line}` }}>
        <input type="checkbox" checked={checked} onChange={(e) => setChecked(e.target.checked)}
          style={{ width: 20, height: 20, marginTop: 1, accentColor: C.push, flexShrink: 0 }} />
        <span style={{ font: `400 13px/1.5 ${FB}`, color: C.mist }}>
          <span style={{ color: C.ice, fontWeight: 600 }}>{hazards.length ? `I've marked everything a ${tool} could hit.` : `There's nothing here a ${tool} could hit.`}</span>{" "}
          Drivers can't see what's under the snow, so anything not marked is my responsibility.
        </span>
      </label>}

      {/* optional: areas to shovel or snowblow. Purple, so it never looks like part of the plow job */}
      {mapped && !active && !asking && !shovelOnly && !crew && (
        <button onClick={() => start("shovel")} style={{ display: "flex", alignItems: "center", gap: 12, width: "100%", textAlign: "left", cursor: "pointer",
          padding: "12px 14px", marginTop: 12, borderRadius: 12, background: SHOVEL_COLOR + "12", border: `1.5px dashed ${SHOVEL_COLOR}`, WebkitTapHighlightColor: "transparent" }}>
          <span style={{ width: 36, height: 36, borderRadius: 10, flexShrink: 0, display: "grid", placeItems: "center", ...shovelFill }}><Icon e="broom" s={18} /></span>
          <span style={{ flex: 1, minWidth: 0 }}>
            <span style={{ display: "block", font: `600 15px/1.25 ${FB}`, color: C.ice }}>{shovelZones.length ? "Add another shoveling area" : "Want shoveling or snowblowing too?"}</span>
            <span style={{ display: "block", font: `400 13px/1.4 ${FB}`, color: C.mist, marginTop: 2 }}>Optional. Map your sidewalk, patio or porch.</span>
          </span>
          <Icon e="plus" s={18} color={C.mist} />
        </button>
      )}

      {mapped && !active && !asking && (
        <button onClick={done} disabled={!checked && !crew} style={(checked || crew ? primary : disabledBtn)({ width: "100%", marginTop: 12, minHeight: 54, font: `600 16px ${FB}` })}>
          {checked || crew ? saveLabel : "Check the box above"}</button>
      )}

      {/* less common tools, out of the way */}
      {walksOnly && mapped && !active && !asking && (
        <div style={{ textAlign: "center", marginTop: 4 }}><button onClick={() => setMode("hazpick")} style={text()}>Mark a hazard</button></div>
      )}
      {hasPlow && !active && !shovelOnly && (
        <div style={{ display: "flex", flexWrap: "wrap", gap: "0 14px", justifyContent: "center", marginTop: 4 }}>
          <button onClick={redraw} style={text()}>Redraw</button>
          <button onClick={() => start("plow")} style={text()}>Add another area</button>
          {!asking && <button onClick={() => setMode("hazpick")} style={text()}>Mark a hazard</button>}
        </div>
      )}
      {zones.some((z) => z.mode !== "plow") && !active && zones[zones.length - 1].mode !== "plow" && (
        <div style={{ textAlign: "center" }}><button onClick={removeLastZone} style={text({ color: C.mist })}>Remove last {zones[zones.length - 1].mode === "shovel" ? "shoveling area" : "snow spot"}</button></div>
      )}
      </div>
    </div>
  );
}
