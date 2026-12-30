// DRIFT service-area towns. Drivers pick which cities they want job alerts for.
// A job's city is the nearest town to its pin (cityForPoint). Keep this list and
// the copy in api/_cities.js in sync.
export const CITIES = [
  { id: "duluth",     name: "Duluth",      st: "MN", lat: 46.787, lng: -92.100 },
  { id: "superior",   name: "Superior",    st: "WI", lat: 46.721, lng: -92.104 },
  { id: "hermantown", name: "Hermantown",  st: "MN", lat: 46.807, lng: -92.238 },
  { id: "proctor",    name: "Proctor",     st: "MN", lat: 46.747, lng: -92.225 },
  { id: "esko",       name: "Esko",        st: "MN", lat: 46.707, lng: -92.363 },
  { id: "cloquet",    name: "Cloquet",     st: "MN", lat: 46.722, lng: -92.459 },
];

export const cityById = (id) => CITIES.find((c) => c.id === id) || null;

function miles(aLat, aLng, bLat, bLng) {
  const R = 3958.8, rad = (d) => (d * Math.PI) / 180;
  const dLat = rad(bLat - aLat), dLng = rad(bLng - aLng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(aLat)) * Math.cos(rad(bLat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

// The nearest service town to a point. Returns a city id, or null if lat/lng missing.
export function cityForPoint(lat, lng) {
  if (lat == null || lng == null) return null;
  let best = null, bestD = Infinity;
  for (const c of CITIES) {
    const d = miles(lat, lng, c.lat, c.lng);
    if (d < bestD) { bestD = d; best = c.id; }
  }
  return best;
}

// Close enough to one of our towns to book (same 12 miles as the homepage address box).
export const inServiceArea = (lat, lng) => CITIES.some((c) => miles(c.lat, c.lng, lat, lng) < 12);
