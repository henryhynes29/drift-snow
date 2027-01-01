// Road-following lines from Mapbox, kept in memory so the same leg is only asked for once.
import { MAPBOX_TOKEN } from "../mapConfig.js";
const roads = new Map();
export async function follow(pts) {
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
