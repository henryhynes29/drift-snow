// Quick price estimate for the homepage + city pages (no map outline yet).
// The plow price by size (plowPrice) is shared with src/App.jsx. The rest MIRRORS it (minimum,
// OFFER_TIERS + fees). If you change pricing there, change it here too, then
// re-run `node scripts/seo-pages.mjs` so the city pages show the new prices.
// Raises suggested PLOW offers only (not shoveling, dig-outs, jump-starts or the flat fees). 1.10 = +10%, Dec 27 2026: more
// demand than drivers in the first storm. The app (src/App.jsx) uses this same number.
export const PRICE_BUMP = 1.10;

export const EST = {
  base: 25, rate: 0.035, kneePrice: 50, rateAfterKnee: 0.0175, minTotal: 30,
  calloutFee: 10, driftFee: 5, offerMin: 10, recommended: 1.15,
};

// Big lots: up to `from` sq ft (about a $115 total) the rate above is untouched. Past that the
// price keeps rising but slower. Two steps: from `from` to `mid` doubling the lot adds about 50%
// (2 ^ 0.587), which puts 10,000 sq ft at $240. Past `mid` doubling adds about 32% (2 ^ 0.4),
// because an open lot plows far faster per sq ft than a driveway. Raise a power to charge more.
export const BIG_LOT = { from: 2650, power: 0.587, mid: 10000, powerPastMid: 0.4, minsPer1000: 1.4 };   // about an acre an hour, on top of the first 2,650

const driveRate = (sqft) => {
  const knee = (EST.kneePrice - EST.base) / EST.rate;
  return EST.base + Math.min(sqft, knee) * EST.rate + Math.max(0, sqft - knee) * EST.rateAfterKnee;
};
// Plow price for a size, before slope, snow depth, tiers and fees.
export const plowPrice = (sqft) => {
  if (sqft <= BIG_LOT.from) return driveRate(sqft);
  const toMid = driveRate(BIG_LOT.from) * (Math.min(sqft, BIG_LOT.mid) / BIG_LOT.from) ** BIG_LOT.power;
  return sqft <= BIG_LOT.mid ? toMid : toMid * (sqft / BIG_LOT.mid) ** BIG_LOT.powerPastMid;
};
// Minutes of plowing for a size.
export const plowMins = (sqft, per1000) => (Math.min(sqft, BIG_LOT.from) * per1000 + Math.max(0, sqft - BIG_LOT.from) * BIG_LOT.minsPer1000) / 1000;

// Shoveling curves too (Jan 1 2027): 5¢/sq ft up to 500 sq ft (100 ft of sidewalk), 3.5¢ to 1,000 sq ft,
// then it tapers: doubling the area adds about 41% (2 ^ 0.5). It's hand work, so it eases off less than plowing.
export const SHOVEL = { base: 15, rate: 0.05, knee: 500, rateAfterKnee: 0.035, from: 1000, power: 0.5, minsPer1000: 20 };
const shovelRate = (sqft) => SHOVEL.base + Math.min(sqft, SHOVEL.knee) * SHOVEL.rate + Math.max(0, sqft - SHOVEL.knee) * SHOVEL.rateAfterKnee;
export const shovelPrice = (sqft) => (sqft <= SHOVEL.from ? shovelRate(sqft) : shovelRate(SHOVEL.from) * (sqft / SHOVEL.from) ** SHOVEL.power);
export const shovelMins = (sqft, per1000) => (Math.min(sqft, SHOVEL.from) * per1000 + Math.max(0, sqft - SHOVEL.from) * SHOVEL.minsPer1000) / 1000;

// Typical driveway sizes (plowed area, sq ft) people can pick without a map.
export const SIZES = [
  { id: "one", label: "1-car", hint: "Short, one car wide", sqft: 400 },
  { id: "two", label: "2-car", hint: "The usual Duluth driveway", sqft: 650 },
  { id: "long", label: "Long", hint: "Long or extra wide", sqft: 1000 },
  { id: "big", label: "Huge", hint: "Big, shared or rural", sqft: 1600 },
];

// Recommended total the customer pays for a flat driveway of this size.
export function estimateTotal(sqft, mult = 1) {
  return fromJobPrice(plowPrice(sqft) * mult, PRICE_BUMP);
}

// Other job types (same fee math): shoveling $15 + 25¢/ft of 5 ft wide sidewalk (5¢/sq ft, 3.5¢ past 100 ft), car dig-out $45 flat, jump-start $40 flat.
export const sidewalkPrice = (ft) => fromJobPrice(shovelPrice(ft * 5));
export const digoutPrice = () => fromJobPrice(45);
export const jumpstartPrice = () => fromJobPrice(40);

function fromJobPrice(jobPrice, bump = 1) {
  const core = Math.max(EST.minTotal, jobPrice);
  const raw = (Math.round(core) - (EST.calloutFee + EST.driftFee - 10)) * bump; // round once, at the end
  const standard = Math.max(EST.offerMin, Math.round(raw));
  const offer = Math.max(EST.offerMin, Math.round(raw * EST.recommended));
  const fees = EST.calloutFee + EST.driftFee;
  return { offer, total: offer + fees, standardOffer: standard, standardTotal: standard + fees };
}

// "$52–$58": the app's Standard → Recommended suggestion for a flat driveway,
// total including the $10 call-out and $5 booking fee. Hills cost a little more.
export function estimateRange(sqft) {
  const e = estimateTotal(sqft, 1);
  return { lo: e.standardTotal, hi: e.total, text: `$${e.standardTotal}–$${e.total}` };
}
