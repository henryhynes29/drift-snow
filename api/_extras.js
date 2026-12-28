// Extras on a plow booking: shoveling (sidewalks, patio, porch; optional salt) and a car
// dig-out. Used by both the app and the server, so they always agree on the money.
//
// A booking with extras goes out as ONE job to plow drivers. They can take all of it, or
// just the plow. If they take just the plow, or nobody takes it within SPLIT_AFTER_MIN,
// each extra becomes its own job that shovelers can take. The customer's total never
// changes, and the call-out + DRIFT fee are only charged once (they stay with the plow).
export const SPLIT_AFTER_MIN = 30;
export const SALT_PCT = 0.10;           // salt adds 10% to the shoveling price
const MIN_OFFER = 10, SHARE = 0.8;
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

// Splits a booking's money. The parts always add up to exactly what the customer agreed to.
export function splitMoney({ offer, discount = 0, callout = 10, fee = 5 }, extras) {
  const off = Math.round(Number(offer)), disc = Math.round(Number(discount || 0));
  const part = (o, d, c, f) => { const price = o + c + f - d, driverPay = Math.round(o * SHARE) + c;
    return { offer: o, discount: d, callout: c, fee: f, price, driverPay, platformFee: price - driverPay }; };
  let left = disc;
  const kids = extras.map((x) => { const d = Math.min(left, Math.round((disc * x.offer) / off)); left -= d; return { ...x, ...part(x.offer, d, 0, 0) }; });
  return { plow: part(off - extras.reduce((s, x) => s + x.offer, 0), left, Number(callout), Number(fee)), kids };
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
