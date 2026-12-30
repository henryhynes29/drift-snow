// Address lookup for the "no plow needed" sheet (car dig-outs and jump-starts), so nobody
// has to open the map and outline a driveway first.
import { MAPBOX_TOKEN } from "../mapConfig.js";
const BASE = "https://api.mapbox.com/geocoding/v5/mapbox.places/";
const clean = (s) => (s || "").replace(/, United States$/, "");

export async function searchAddresses(q) {
  const r = await fetch(`${BASE}${encodeURIComponent(q)}.json?access_token=${MAPBOX_TOKEN}&autocomplete=true&types=address&country=us&proximity=-92.1,46.78&bbox=-92.9,46.45,-91.7,47.1&limit=4`);
  const j = await r.json();
  return (j.features || []).map((f) => ({ addr: clean(f.place_name), lng: f.center[0], lat: f.center[1] }));
}

// -> { addr, lat, lng }. Throws an Error with words the customer can read.
export function whereAmI() {
  return new Promise((ok, no) => {
    if (!navigator.geolocation) { no(new Error("Your phone won't share its location. Type the address instead.")); return; }
    navigator.geolocation.getCurrentPosition(async (p) => {
      const lat = p.coords.latitude, lng = p.coords.longitude;
      let addr = "";
      try {
        const j = await (await fetch(`${BASE}${lng},${lat}.json?types=address&limit=1&access_token=${MAPBOX_TOKEN}`)).json();
        addr = clean(j.features?.[0]?.place_name);
      } catch { /* the pin is still right */ }
      ok({ addr: addr || "Pinned location", lat, lng });
    }, (e) => no(new Error(e.code === 1 ? "Location is blocked. Type the address instead." : "Couldn't find you. Type the address instead.")),
    { enableHighAccuracy: true, timeout: 12000, maximumAge: 30000 });
  });
}
