// Extras on a plow booking: shoveling (sidewalks, patio, porch; optional salt) and a car
// dig-out. Used by both the app and the server, so they always agree on the money.
//
// A booking with extras is ONE job. Plow drivers always see all of it, and can take all of
// it or just the plow. After SPLIT_AFTER_MIN with no driver, shovelers can also take the
// extras (and only the extras). It only becomes two jobs when someone takes just one part.
// The customer's total never changes, and the call-out + DRIFT fee are only charged once
// (they stay with the plow).
export const SPLIT_AFTER_MIN = 30;
// Salt adds 10% of the recommended shoveling price, but never less than $10.
export const SALT_PCT = 0.10, SALT_MIN = 10;
export const saltAdd = (shovelOffer) => Math.max(SALT_MIN, Math.round(shovelOffer * SALT_PCT));
const MIN_OFFER = 10, SHARE = 0.8;
// The most one booking can offer (plow + shoveling + dig-out, before fees). The database checks
// the same number: change it there too (supabase/raise-offer-limit.sql).
export const OFFER_MAX = 3000;
export const EXTRA_JOB = {
  shovel: { jobType: "sidewalk", tool: "Snowblower", label: "Shoveling" },
  digout: { jobType: "digout", tool: "Snowblower / shovel", label: "Car dig-out" },
};
export const extraLabel = (x) => `${EXTRA_JOB[x.type]?.label || "Extra"}${x.salt ? " + salt" : ""}`;

// The extras saved on a booking, cleaned up. Anything that doesn't add up = no extras.
export function readExtras(quote, offer) {
  const out = [];
  for (const x of Array.isArray(quote?.extras) ? quote.extras : []) {
    const o = Math.round(Number(x?.offer));
    if (!EXTRA_JOB[x?.type] || !(o >= MIN_OFFER) || out.some((y) => y.type === x.type)) continue;
    out.push({ type: x.type, offer: o, sqft: Math.max(0, Math.round(Number(x.sqft) || 0)), salt: x.type === "shovel" && !!x.salt });
  }
  return out.length && Number(offer) - out.reduce((s, x) => s + x.offer, 0) >= MIN_OFFER ? out : [];
}

// Is the customer paying for salt on this job? (On a plow with shoveling, or on shoveling alone.)
export const wantsSalt = (jobType, quote, offer) => (jobType === "sidewalk" && !!quote?.salt) || readExtras(quote, offer).some((x) => x.salt);
// Everything on top of the main job, in words: " + shoveling + salt + car dig-out", or "".
export const addOnWords = (jobType, quote, offer) => (jobType === "sidewalk" && quote?.salt ? " + salt" : "")
  + readExtras(quote, offer).map((x) => ` + ${extraLabel(x).toLowerCase()}`).join("");

// When shovelers may take the extras: 30 minutes after booking, or after extras were added.
export const partsOpenAt = (createdAt, quote) => Math.max(new Date(createdAt || 0).getTime(), new Date(quote?.extrasAt || 0).getTime()) + SPLIT_AFTER_MIN * 60e3;

// Splits a booking's money in two: the plow, and everything else as one job for a shoveler
// (main = what it's filed under, more = anything on top). The two always add up to exactly
// what the customer agreed to.
export function splitMoney({ offer, discount = 0, callout = 10, fee = 5 }, extras) {
  const off = Math.round(Number(offer)), disc = Math.round(Number(discount || 0));
  const part = (o, d, c, f) => { const price = o + c + f - d, driverPay = Math.round(o * SHARE) + c;
    return { offer: o, discount: d, callout: c, fee: f, price, driverPay, platformFee: price - driverPay }; };
  const sum = extras.reduce((t, x) => t + x.offer, 0), d = Math.round((disc * sum) / off);
  const main = extras.find((x) => x.type === "shovel") || extras[0];
  return { plow: part(off - sum, disc - d, Number(callout), Number(fee)), rest: { ...part(sum, d, 0, 0), main, more: extras.filter((x) => x !== main) } };
}

// Square feet of a [[lng, lat], ...] ring (flat-earth math: fine at yard size).
export function ringSqft(ring) {
  if (!Array.isArray(ring) || ring.length < 3) return 0;
  const k = Math.cos((ring[0][1] * Math.PI) / 180) * 365221, m = 365221; // feet per degree
  let a = 0;
  for (let i = 0; i < ring.length; i++) {
    const p = ring[i], q = ring[(i + 1) % ring.length];
    a += (p[0] - ring[0][0]) * k * (q[1] - ring[0][1]) * m - (q[0] - ring[0][0]) * k * (p[1] - ring[0][1]) * m;
  }
  return Math.abs(a) / 2;
}
export const isShovel = (f) => f?.geometry?.type === "Polygon" && f.properties?.mode === "shovel";
// Total mapped shoveling area on a property.
export const shovelSqft = (p) => Math.round((p?.features || []).filter(isShovel).reduce((s, f) => s + ringSqft(f.geometry.coordinates[0]), 0));
