// Snow forecast from the National Weather Service (free, no API key) and the
// daily snow alert. Files starting with "_" are helpers, not web addresses.
//
//   forecastSnow()  -> { next12, next24, next36 } inches of new snow expected
//   snowCheck()     -> sends ONE alert per day to customers (and drivers) when
//                      a storm is coming. Runs from the daily Vercel cron.
import { admin, pushTo, testMode, hourCT } from "./_lib.js";
import { isHandCrew } from "./_crew.js";

export const MARKET = { name: "Duluth", lat: 46.7867, lng: -92.1005 };
const UA = { "User-Agent": "DRIFT snow app (driftplowing@gmail.com)", Accept: "application/geo+json" };
const ALERT_MIN_INCHES = Number(process.env.SNOW_ALERT_MIN_INCHES || 2);

// ISO-8601 duration like PT6H, P1D, P1DT12H -> milliseconds
export function durationMs(d) {
  const m = /^P(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?)?$/.exec(d || "");
  if (!m) return 0;
  return ((+m[1] || 0) * 24 * 60 + (+m[2] || 0) * 60 + (+m[3] || 0)) * 60 * 1000;
}

// Add up NWS snowfallAmount values (mm) that fall inside [from, to], counting
// partial overlaps proportionally. Returns inches.
export function sumSnow(values, from, to, unit = "wmoUnit:mm") {
  let mm = 0;
  for (const v of values || []) {
    if (v.value == null) continue;
    const [startStr, dur] = String(v.validTime).split("/");
    const start = Date.parse(startStr), end = start + durationMs(dur);
    if (!(end > start)) continue;
    const overlap = Math.max(0, Math.min(end, to) - Math.max(start, from));
    if (overlap > 0) mm += v.value * (overlap / (end - start));
  }
  const inches = /mm$/.test(unit) ? mm / 25.4 : /cm$/.test(unit) ? mm / 2.54 : mm; // m unit is rare; treat as-is otherwise
  return Math.round(inches * 10) / 10;
}

let cache = null; // { at, data }
export async function forecastSnow({ fresh = false } = {}) {
  if (!fresh && cache && Date.now() - cache.at < 20 * 60 * 1000) return cache.data;
  const pt = await fetch(`https://api.weather.gov/points/${MARKET.lat},${MARKET.lng}`, { headers: UA });
  if (!pt.ok) throw new Error(`NWS points ${pt.status}`);
  const grid = (await pt.json()).properties?.forecastGridData;
  if (!grid) throw new Error("NWS: no grid");
  const g = await fetch(grid, { headers: UA });
  if (!g.ok) throw new Error(`NWS grid ${g.status}`);
  const snow = (await g.json()).properties?.snowfallAmount || {};
  const now = Date.now(), h = 3600 * 1000;
  const data = {
    market: MARKET.name,
    next12: sumSnow(snow.values, now, now + 12 * h, snow.uom),
    next24: sumSnow(snow.values, now, now + 24 * h, snow.uom),
    next36: sumSnow(snow.values, now, now + 36 * h, snow.uom),
    last24: sumSnow(snow.values, now - 24 * h, now, snow.uom), // what the forecast grid still holds for the past day (may be partial)
    updatedAt: new Date().toISOString(),
  };
  cache = { at: now, data };
  return data;
}

// "3–5 in" style range around a point forecast
export function rangeText(inches) {
  const lo = Math.max(1, Math.floor(inches * 0.8)), hi = Math.max(lo + 1, Math.ceil(inches * 1.2));
  return `${lo}–${hi}"`;
}

// Daily: if a real storm is coming in the next 24 hours, tell customers (who
// haven't turned alerts off) and drivers — at most once per day.
export async function snowCheck({ force = false } = {}) {
  if (!admin) return { skipped: "no database" };
  const f = await forecastSnow({ fresh: true });
  if (!force && f.next24 < ALERT_MIN_INCHES) return { forecast: f, sent: 0, reason: "not enough snow" };
  const day = new Date().toLocaleDateString("en-CA", { timeZone: "America/Chicago" }); // YYYY-MM-DD in Duluth
  const { data: claimed, error } = await admin.from("snow_alerts").insert({ day, inches: f.next24 }).select("day");
  if (error?.code === "23505") return { forecast: f, sent: 0, reason: "already alerted today" };
  if (error || !claimed?.length) throw new Error(`snow_alerts: ${error?.message || "insert failed"}`);
  const r = await sendSnowAlert({
    customers: { title: `Snow's coming · ${rangeText(f.next24)} expected`,
      body: "Book your plow now to get in line before the rush. You only pay once it's done." },
    drivers: await stormDriverAlert(f),
  });
  await admin.from("snow_alerts").update({ sent: r.customers + r.drivers }).eq("day", day);
  return { forecast: f, ...r };
}

// Auto-plow (notify-to-confirm): when snow that has ALREADY fallen crosses a
// property's threshold, nudge that customer with a one-tap "send my plow" — we
// never charge without their tap. One nudge per property per storm (24h cooldown).
// OFF for now (Henry, Dec 27 2026): not offered in the app, so nobody gets these alerts.
// To bring it back, turn this on AND AUTO_PLOW_ON in src/App.jsx.
const AUTO_PLOW_ON = false;
export async function autoPlowCheck({ force = false } = {}) {
  if (!AUTO_PLOW_ON) return { skipped: "off" };
  if (!admin) return { skipped: "no database" };
  const f = await forecastSnow({ fresh: true });
  const fell = Number(f.last24 || 0);
  if (!force && fell < 1) return { fell, sent: 0, reason: "no snow on the ground" };
  // properties opted into auto-plow, whose threshold the fallen snow meets,
  // and that we haven't nudged in the last 24h
  const dayAgo = new Date(Date.now() - 24 * 3600e3).toISOString();
  const { data: props, error } = await admin.from("properties")
    .select("id, user_id, label, address, auto_plow_threshold, last_auto_plow_at")
    .eq("auto_plow", true);
  if (error) return { fell, sent: 0, reason: error.message };
  let sent = 0;
  for (const p of props || []) {
    const thr = Number(p.auto_plow_threshold || 2);
    if (fell < thr) continue;
    if (!force && p.last_auto_plow_at && p.last_auto_plow_at > dayAgo) continue;  // already nudged this storm
    try {
      await admin.from("properties").update({ last_auto_plow_at: new Date().toISOString() }).eq("id", p.id);
      await pushTo([p.user_id], {
        title: `${Math.round(fell)}" down — send your plow?`,
        body: `${p.label || p.address || "Your driveway"} hit your ${thr}" auto-plow line. Tap to send a plow now — you set the price, you only pay once it's done.`,
        tag: `autoplow-${p.id}`, url: `/?go=book&property=${p.id}&auto=1`,
      });
      sent += 1;
    } catch (e) { console.error("[autoplow]", p.id, e.message); }
  }
  return { fell, sent, properties: (props || []).length };
}

// Storm mode: tell drivers how much work is waiting so they plan their night.
async function stormDriverAlert(f) {
  const now = new Date().toISOString();
  const { data: sched } = await admin.from("jobs").select("id").eq("status", "scheduled").is("driver_id", null).gt("window_end", now)
    .in("payment_status", ["authorized", "not_required"]);
  const n = (sched || []).length;
  return {
    title: `Storm tonight · ${rangeText(f.next24)} of snow`,
    body: n ? `${n} scheduled plow${n > 1 ? "s" : ""} open now. Build your route before it starts.`
      : "Customers will be booking. Set your route and go online when it starts to pile up.",
  };
}

// ---------- "Plowing tomorrow?" the evening before snow ----------
// Runs with the scheduler. Between 6 and 8 PM, if enough snow is coming in the next 24 hours,
// every active driver is asked once. Needs supabase/storm-checkin.sql; without it nothing is sent.
const dayCT = (t) => new Date(t).toLocaleDateString("en-CA", { timeZone: "America/Chicago" });
export async function askDrivers(now = Date.now()) {
  const h = hourCT(now);
  if (h < 18 || h >= 20) return 0;
  const day = dayCT(now);
  const { data: s, error } = await admin.from("app_settings").select("checkin_day").eq("id", 1).maybeSingle();
  if (error || s?.checkin_day === day || (await testMode()).on) return 0;
  const f = await forecastSnow();
  if (f.next24 < ALERT_MIN_INCHES) return 0;
  let claim = admin.from("app_settings").update({ checkin_day: day, checkin_inches: f.next24 }).eq("id", 1);
  claim = s?.checkin_day ? claim.eq("checkin_day", s.checkin_day) : claim.is("checkin_day", null);   // only one caller sends
  const { data: got } = await claim.select("id");
  if (!got?.length) return 0;
  const { data: drivers } = await admin.from("profiles").select("id, tools").eq("is_driver", true).eq("suspended", false);
  const ask = (list, verb) => pushTo(list.map((d) => d.id), { title: `You ${verb} tomorrow?`, body: `About ${rangeText(f.next24)} of snow is coming. Tap to answer: Yes, Maybe or Out.`, tag: "storm-checkin", url: "/?checkin=1" }, { ttl: 5 * 3600 });
  const hand = (drivers || []).filter((d) => isHandCrew(d.tools)), plow = (drivers || []).filter((d) => !isHandCrew(d.tools));
  return (await ask(plow, "plowing")) + (await ask(hand, "working"));
}
// The check-in drivers can still answer: from the evening it's sent until noon the next day.
export async function askedFor(now = Date.now()) {
  const { data, error } = await admin.from("app_settings").select("checkin_day, checkin_inches").eq("id", 1).maybeSingle();
  if (error || !data?.checkin_day) return null;
  const open = data.checkin_day === dayCT(now) || (data.checkin_day === dayCT(now - 12 * 3600e3) && hourCT(now) < 12);
  return open ? { day: data.checkin_day, inches: Number(data.checkin_inches || 0) } : null;
}

// Send an alert to customers and/or drivers. Used by the daily check and by the
// owner dashboard's "Send snow alert" button.
export async function sendSnowAlert({ customers, drivers }) {
  let c = 0, d = 0;
  if (customers) {
    const { data } = await admin.from("profiles").select("id").eq("is_driver", false).eq("snow_alerts", true);
    c = await pushTo((data || []).map((p) => p.id), { ...customers, tag: "snow", url: "/?rebook=1", sticky: false },
      { ttl: 6 * 3600, urgency: "normal" });
  }
  if (drivers) {
    const { data } = await admin.from("profiles").select("id").eq("is_driver", true).eq("suspended", false);
    d = await pushTo((data || []).map((p) => p.id), { ...drivers, tag: "snow-driver", url: "/?route=1", sticky: false },
      { ttl: 6 * 3600, urgency: "normal" });
  }
  return { customers: c, drivers: d };
}
