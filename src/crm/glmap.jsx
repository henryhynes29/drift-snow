// The satellite map for routes: numbered stops you can tap, a route that follows the roads, and your own spot.
import React, { useEffect, useImperativeHandle, useRef, useState } from "react";
import mapboxgl from "mapbox-gl";
import "mapbox-gl/dist/mapbox-gl.css";
import { MAPBOX_TOKEN } from "../mapConfig.js";

const STYLES = { sat: "mapbox://styles/mapbox/satellite-streets-v12", street: "mapbox://styles/mapbox/streets-v12" };
export const glWorks = () => { try { return mapboxgl.supported(); } catch { return false; } };

// Road-following lines, kept in memory so the same route is only asked for once.
const roads = new Map();
async function follow(pts) {
  const out = [];
  for (let i = 0; i < pts.length - 1; i += 24) {   // Mapbox takes 25 points at a time
    const part = pts.slice(i, i + 25), key = part.map((p) => `${p.lng.toFixed(5)},${p.lat.toFixed(5)}`).join(";");
    if (!roads.has(key)) roads.set(key, fetch(`https://api.mapbox.com/directions/v5/mapbox/driving/${key}?geometries=geojson&overview=full&access_token=${MAPBOX_TOKEN}`)
      .then((r) => (r.ok ? r.json() : null)).then((j) => j?.routes?.[0]?.geometry?.coordinates || null).catch(() => null).then((v) => { if (!v) roads.delete(key); return v; }));
    const line = await roads.get(key);
    if (!line) return null;
    out.push(...line);
  }
  return out;
}

function pinEl(m) {
  const el = document.createElement(m.onClick ? "button" : "span");
  if (m.kind === "truck") { el.className = "c-truck gl"; const i = document.createElement("i"); i.style.background = m.color; el.append(i, m.name); return el; }
  if (m.kind === "shop") { el.className = "c-shop"; el.textContent = "Shop"; return el; }
  el.type = "button"; el.className = `c-pin${m.on ? " on" : ""}`; el.style.background = m.color; el.textContent = m.label; el.setAttribute("aria-label", m.about || m.label);
  el.addEventListener("click", (e) => { e.stopPropagation(); el._pick?.(); });
  return el;
}

export default function GlMap({ markers, lines, height, look, focus, pad = 46, api, onFail }) {
  const box = useRef(null), map = useRef(null), pins = useRef([]), me = useRef(null), [ready, setReady] = useState(0), latest = useRef(null); latest.current = { markers, pad };
  const all = () => { const { markers: l, pad: p } = latest.current; if (!l.length) return; const b = new mapboxgl.LngLatBounds(); l.forEach((m) => b.extend([m.lng, m.lat])); map.current?.fitBounds(b, { padding: p, maxZoom: 16, duration: 600 }); };
  useEffect(() => {
    let m;
    try {
      mapboxgl.accessToken = MAPBOX_TOKEN;
      m = new mapboxgl.Map({ container: box.current, style: STYLES[look], center: [-92.09, 46.815], zoom: 11.3, attributionControl: false, pitchWithRotate: false, dragRotate: false });
      m.addControl(new mapboxgl.AttributionControl({ compact: true }), "bottom-left"); m.touchZoomRotate.disableRotation();
    } catch { onFail?.(); return; }
    map.current = m; m.on("style.load", () => setReady((n) => n + 1));
    const ro = new ResizeObserver(() => m.resize()); ro.observe(box.current);
    return () => { ro.disconnect(); m.remove(); map.current = null; pins.current = []; };
  }, []);
  const first = useRef(true);
  useEffect(() => { if (first.current) { first.current = false; return; } map.current?.setStyle(STYLES[look], { diff: false }); }, [look]);

  const who = markers.map((m) => `${m.kind || ""}${m.label || m.name || ""}${m.color}${m.on ? 1 : 0}${m.lat.toFixed(5)}${m.lng.toFixed(5)}`).join("|");
  useEffect(() => {
    const m = map.current; if (!m) return;
    pins.current.forEach((p) => p.remove());
    pins.current = markers.map((k) => new mapboxgl.Marker({ element: pinEl(k), offset: k.kind === "truck" ? [0, -30] : [0, 0] }).setLngLat([k.lng, k.lat]).addTo(m));
  }, [who]);
  useEffect(() => { pins.current.forEach((p, i) => { p.getElement()._pick = markers[i]?.onClick; }); });
  const spots = markers.filter((m) => m.kind !== "truck").map((m) => m.lat.toFixed(4) + m.lng.toFixed(4)).sort().join();
  useEffect(() => { if (!focus) all(); }, [spots]);
  useEffect(() => { if (focus) map.current?.easeTo({ center: [focus.lng, focus.lat], zoom: Math.max(map.current.getZoom(), 14.5), padding: { bottom: focus.lift || 0, top: 0, left: 0, right: 0 }, duration: 550 }); }, [focus?.lat, focus?.lng, focus?.n]);

  const way = lines.map((l) => l.color + l.pts.map((p) => p.lat.toFixed(5) + p.lng.toFixed(5)).join()).join("|");
  useEffect(() => {
    const m = map.current; if (!m || !ready) return;
    let off = false;
    const put = (list) => {
      if (off || !map.current) return;
      const data = { type: "FeatureCollection", features: list.map((c, i) => ({ type: "Feature", properties: { color: lines[i].color }, geometry: { type: "LineString", coordinates: c } })) };
      const src = m.getSource("crm-route"); if (src) { src.setData(data); return; }
      m.addSource("crm-route", { type: "geojson", data });
      const layout = { "line-cap": "round", "line-join": "round" };
      m.addLayer({ id: "crm-route-edge", type: "line", source: "crm-route", layout, paint: { "line-color": "#fff", "line-width": 8 } });
      m.addLayer({ id: "crm-route", type: "line", source: "crm-route", layout, paint: { "line-color": ["get", "color"], "line-width": 4.5 } });
    };
    const flat = lines.map((l) => l.pts.map((p) => [p.lng, p.lat]));
    put(flat);
    const t = setTimeout(() => Promise.all(lines.map((l) => (l.pts.length > 1 ? follow(l.pts) : null))).then((r) => put(r.map((x, i) => x || flat[i]))), 500);
    return () => { off = true; clearTimeout(t); };
  }, [way, ready]);

  useImperativeHandle(api, () => ({ all: () => { map.current?.setPadding({ top: 0, bottom: 0, left: 0, right: 0 }); all(); }, zoom: (d) => map.current?.zoomTo(map.current.getZoom() + d),
    me: () => new Promise((done) => { if (!navigator.geolocation) { done(false); return; }
      navigator.geolocation.getCurrentPosition((p) => { const m = map.current; if (!m) return; const at = [p.coords.longitude, p.coords.latitude];
        if (!me.current) { const el = document.createElement("span"); el.className = "c-me"; me.current = new mapboxgl.Marker({ element: el }).setLngLat(at).addTo(m); } else me.current.setLngLat(at);
        m.easeTo({ center: at, zoom: 15 }); done(true); }, () => done(false), { enableHighAccuracy: true, timeout: 12000 }); }) }), []);
  return <div ref={box} style={{ width: "100%", height }} />;
}
