// Server copy of the DRIFT service-area towns — keep in sync with src/lib/cities.js.
// Used to tag a job with its nearest city and match drivers' chosen cities.
export const CITIES = [
  { id: "duluth",     name: "Duluth",      lat: 46.787, lng: -92.100 },
  { id: "superior",   name: "Superior",    lat: 46.721, lng: -92.104 },
  { id: "hermantown", name: "Hermantown",  lat: 46.807, lng: -92.238 },
  { id: "proctor",    name: "Proctor",     lat: 46.747, lng: -92.225 },
  { id: "esko",       name: "Esko",        lat: 46.707, lng: -92.363 },
  { id: "cloquet",    name: "Cloquet",     lat: 46.722, lng: -92.459 },
];

function miles(aLat, aLng, bLat, bLng) {
  const R = 3958.8, rad = (d) => (d * Math.PI) / 180;
  const dLat = rad(bLat - aLat), dLng = rad(bLng - aLng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(aLat)) * Math.cos(rad(bLat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

export function cityForPoint(lat, lng) {
  if (lat == null || lng == null) return null;
  let best = null, bestD = Infinity;
  for (const c of CITIES) {
    const d = miles(lat, lng, c.lat, c.lng);
    if (d < bestD) { bestD = d; best = c.id; }
  }
  return best;
}

// Human area name for a point (nearest town), e.g. "Hermantown". Null if no pin.
export function areaName(lat, lng) {
  const id = cityForPoint(lat, lng);
  return id ? (CITIES.find((c) => c.id === id)?.name || null) : null;
}
