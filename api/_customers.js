// Customer numbers for the owner's Analytics page: suggested price against what people paid,
// and what customers are worth. READ ONLY, plain math on rows _analytics.js already loaded.
import { readExtras } from "./_extras.js";

const num = (v) => Number(v || 0), r2 = (v) => Math.round(v * 100) / 100;
const avg = (l) => (l.length ? r2(l.reduce((t, x) => t + x, 0) / l.length) : null);
const mid = (l) => { if (!l.length) return null; const s = [...l].sort((a, b) => a - b), m = Math.floor(s.length / 2); return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };

// The app saves its suggested offer inside every booking (quote.suggested, plow part only).
export const PRICE_COLS = "offer, discount, callout_fee, drift_fee, offer_raised_at, suggested:quote->suggested, plow_offer:quote->plowOffer, extras:quote->extras, sqft:quote->sqft";

// One plow booking as { suggested, paid }, both with the flat fees, before any promo discount.
// Shoveling or a dig-out booked with it is taken out, because the suggestion is for the plow alone.
export function priceOf(j) {
  if ((j.job_type || "driveway") !== "driveway" || !(num(j.suggested) > 0) || !(num(j.offer) > 0)) return null;
  const extra = readExtras({ extras: j.extras }, j.offer).reduce((t, x) => t + x.offer, 0);
  const fees = num(j.callout_fee ?? 10) + num(j.drift_fee ?? 5), plow = num(j.offer) - extra, first = num(j.plow_offer);
  return { suggested: num(j.suggested) + fees, paid: plow + fees, raised: j.offer_raised_at && first > 0 && plow > first ? plow - first : 0, discount: num(j.discount), sqft: num(j.sqft) };
}

const SIZES = [["Under 1,000 sq ft", 0, 1000], ["1,000 to 2,650 sq ft", 1000, 2650], ["Over 2,650 sq ft", 2650, Infinity]];

// done = jobs finished in the period, booked = bookings made in it.
export function priceStats(done, booked) {
  const plows = done.filter((j) => ["captured", "refunded"].includes(j.payment_status) && (j.job_type || "driveway") === "driveway");
  const l = plows.map(priceOf).filter(Boolean), n = (f) => l.filter(f).length, raised = l.filter((x) => x.raised), off = l.filter((x) => x.discount > 0);
  const part = (x) => ({ jobs: x.length, suggested: avg(x.map((p) => p.suggested)), paid: avg(x.map((p) => p.paid)) });
  // Every booking that's over, for the slider: how its price compared, if it got plowed, how long a driver took.
  const points = booked.filter((j) => ["completed", "cancelled", "expired"].includes(j.status)).map((j) => {
    const p = priceOf(j); if (!p) return null;
    const wait = j.accepted_at && !j.scheduled_for ? (new Date(j.accepted_at) - new Date(j.created_at)) / 6e4 : null;
    return { p: Math.round((p.paid / p.suggested) * 1000) / 10, done: j.status === "completed", wait: wait != null && wait >= 0 ? Math.round(wait) : null };
  }).filter(Boolean);
  return { ...part(l), missing: plows.length - l.length, below: n((x) => x.paid < x.suggested), same: n((x) => x.paid === x.suggested), above: n((x) => x.paid > x.suggested),
    raised: raised.length, raisedBy: avg(raised.map((x) => x.raised)), discounted: off.length, discount: avg(off.map((x) => x.discount)),
    sizes: SIZES.map(([label, lo, hi]) => ({ label, ...part(l.filter((x) => x.sqft >= Math.max(1, lo) && x.sqft < hi)) })).filter((x) => x.jobs), points };
}

// What customers have done so far, up to the end of the period. people and jobs are already cut to that.
export function customerStats(people, jobs) {
  const by = new Map(), get = (id) => { if (!by.has(id)) by.set(id, { booked: 0, done: 0, spent: 0, first: null }); return by.get(id); };
  for (const j of jobs) {
    if (j.payment_status === "pending" || !j.customer_id) continue;
    const c = get(j.customer_id), t = new Date(j.created_at).getTime();
    c.booked += 1; if (c.first == null || t < c.first) c.first = t;
    if (j.settled && j.status === "completed") c.done += 1;
    if (j.settled && ["captured", "refunded"].includes(j.payment_status)) c.spent += num(j.price) - num(j.refunded_amount);
  }
  const customers = people.filter((p) => !p.is_driver || by.has(p.id)), rows = customers.map((p) => ({ p, ...(by.get(p.id) || { booked: 0, done: 0, spent: 0 }) }));
  const served = rows.filter((x) => x.done), n = (f) => rows.filter(f).length;
  const gap = rows.filter((x) => x.first != null).map((x) => Math.max(0, (x.first - new Date(x.p.created_at)) / 864e5));
  return { total: rows.length, never: n((x) => !x.booked), tried: n((x) => x.booked && !x.done), one: n((x) => x.done === 1), two: n((x) => x.done === 2), more: n((x) => x.done > 2), served: served.length,
    spent: avg(served.map((x) => x.spent)), jobsEach: avg(served.map((x) => x.done)), daysToBook: gap.length ? Math.round(mid(gap) * 10) / 10 : null,
    top: rows.filter((x) => x.spent > 0).sort((a, b) => b.spent - a.spent || b.done - a.done).slice(0, 10).map((x) => ({ id: x.p.id, name: x.p.name || x.p.email || "Customer", jobs: x.done, spent: r2(x.spent) })) };
}
