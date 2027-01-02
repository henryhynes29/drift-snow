// Shared server helpers for DRIFT's /api functions. Files starting with "_" are
// not turned into endpoints by Vercel.
//
// Server-only environment variables (Vercel → Settings → Environment Variables):
//   STRIPE_SECRET_KEY          sk_test_... / sk_live_...   (never VITE_ prefixed)
//   STRIPE_WEBHOOK_SECRET      whsec_...                    (from the webhook endpoint)
//   SUPABASE_SERVICE_ROLE_KEY  Supabase → Settings → API    (never VITE_ prefixed)
//   CRON_SECRET                any long random string       (protects the nightly cleanup)
//   VITE_SUPABASE_URL          already set for sign-in
import Stripe from "stripe";
import webpush from "web-push";
import { createClient } from "@supabase/supabase-js";
import { cityForPoint, areaName } from "./_cities.js";
import { addOnWords } from "./_extras.js";
import { isHandCrew, canDo, handCrewReady, HAND_JOBS } from "./_crew.js";

// STRIPE_API_BASE is only for local testing against a fake Stripe server.
const testBase = process.env.STRIPE_API_BASE ? new URL(process.env.STRIPE_API_BASE) : null;
export const stripe = process.env.STRIPE_SECRET_KEY
  ? new Stripe(process.env.STRIPE_SECRET_KEY, {
      maxNetworkRetries: 2,
      ...(testBase ? { host: testBase.hostname, port: testBase.port, protocol: testBase.protocol.replace(":", "") } : {}),
    })
  : null;

const SB_URL = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL;
const SB_SERVICE = process.env.SUPABASE_SERVICE_ROLE_KEY;
export const admin = SB_URL && SB_SERVICE
  ? createClient(SB_URL, SB_SERVICE, { auth: { persistSession: false, autoRefreshToken: false } })
  : null;

export class HttpError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}

// A test version of a branch on Vercel. It shares the live database, so it must never alert
// real people, run the scheduler, or take a real booking.
export const PREVIEW = process.env.VERCEL_ENV === "preview";

export const cents = (dollars) => Math.round(Number(dollars || 0) * 100);

// Save a server-side failure (failed charge, payout, crash) to the owner dashboard's error list.
// Never throws: logging must not break the request.
export async function logServerError(where, e, { jobId = null, userId = null } = {}) {
  try {
    if (!admin) return;
    await admin.from("app_errors").insert({
      kind: "server", message: String(e?.message || e || "Unknown error").slice(0, 500), user_id: userId,
      detail: [`where: ${where}`, jobId && `job: ${jobId}`, e?.stack].filter(Boolean).join("\n").slice(0, 4000),
    });
  } catch { /* ignore */ }
}

// Notes from the owner to one person ("that bug is fixed"). Shown once in the app until they tap Got it.
// Kept in app_errors as server rows, which only the server can write, so nobody can fake one.
export const NOTE_PREFIX = "Owner note: ";
export const readNote = (r) => { try { return JSON.parse(r.detail) || {}; } catch { return {}; } };

// Who is calling? Verifies the Supabase session token the app sends.
export async function requireUser(req) {
  if (!admin) throw new HttpError(503, "Server isn't connected to the database yet");
  const h = req.headers.authorization || "";
  const token = h.startsWith("Bearer ") ? h.slice(7) : "";
  if (!token) throw new HttpError(401, "Please sign in again");
  const { data, error } = await admin.auth.getUser(token);
  if (error || !data?.user) throw new HttpError(401, "Please sign in again");
  return data.user;
}

export async function getJob(jobId) {
  if (!jobId) throw new HttpError(400, "Missing job");
  const { data, error } = await admin.from("jobs").select("*").eq("id", jobId).maybeSingle();
  if (error) throw new HttpError(500, error.message);
  if (!data) throw new HttpError(404, "Job not found");
  return data;
}

export async function updateJob(jobId, patch) {
  const { data, error } = await admin.from("jobs").update(patch).eq("id", jobId).select().single();
  if (error) throw new HttpError(500, error.message);
  return data;
}

export async function getProfile(userId) {
  const { data, error } = await admin.from("profiles").select("*").eq("id", userId).maybeSingle();
  if (error) throw new HttpError(500, error.message);
  return data;
}

export async function updateProfile(userId, patch) {
  const { error } = await admin.from("profiles").update(patch).eq("id", userId);
  if (error) throw new HttpError(500, error.message);
}

export async function readJson(req) {
  if (req.body && typeof req.body === "object") return req.body;
  if (typeof req.body === "string") { try { return JSON.parse(req.body); } catch { return {}; } }
  const chunks = [];
  for await (const c of req) chunks.push(typeof c === "string" ? Buffer.from(c) : c);
  try { return JSON.parse(Buffer.concat(chunks).toString("utf8") || "{}"); } catch { return {}; }
}

export function send(res, status, body) {
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json");
  res.setHeader("Cache-Control", "no-store");
  res.end(JSON.stringify(body));
}

// Is this driver's Stripe account able to receive money yet? (Accounts v2)
export async function driverPayoutsReady(accountId) {
  if (!accountId) return { ready: false, due: [] };
  const acct = await stripe.v2.core.accounts.retrieve(accountId, {
    include: ["configuration.recipient", "requirements"],
  });
  const status = acct?.configuration?.recipient?.capabilities?.stripe_balance?.stripe_transfers?.status;
  const due = (acct?.requirements?.entries || [])
    .filter((e) => e.minimum_deadline?.status === "currently_due" || e.minimum_deadline?.status === "past_due")
    .map((e) => e.description || e.awaiting_action_from || "info");
  return { ready: status === "active", due };
}

// Pay the driver their share of a captured job. Tied to the job's charge
// (source_transaction) so it never fails for "insufficient platform balance".
export async function payDriverForJob(job, accountId) {
  if (!job.charge_id) throw new HttpError(409, "Job has no captured charge yet");
  const transfer = await stripe.transfers.create({
    amount: cents(job.driver_pay),
    currency: "usd",
    destination: accountId,
    source_transaction: job.charge_id,
    transfer_group: `job_${job.id}`,
    description: `DRIFT job payout`,
    metadata: { job_id: job.id, kind: "job_payout" },
  }, { idempotencyKey: `payout-${job.id}` });
  return transfer;
}

// On-demand requests stay open until a driver takes them or the customer cancels.
// The only backstop is the card hold: banks drop holds after about a week, so a
// request nobody takes closes after OPEN_DAYS and the hold is released.
export const OPEN_DAYS = 6;
export const openUntil = (job) => new Date(job.created_at).getTime() + OPEN_DAYS * 24 * 3600e3;
// Hour of the day in Duluth (0-23), for keeping routine alerts to daytime.
export const hourCT = (t = Date.now()) => Number(new Intl.DateTimeFormat("en-US", { timeZone: "America/Chicago", hour: "2-digit", hourCycle: "h23" }).format(new Date(t)));
export const isDaytime = (t) => { const h = hourCT(t); return h >= 8 && h < 20; };
export const NUDGE_1_MIN = 20;        // first "raise your offer" nudge
export const NUDGE_2_MIN = 35;        // second nudge
export const FIRST_DIBS_MINUTES = 2;  // favorite drivers see it alone for this long
export const ELITE_DIBS_MINUTES = 1;  // no favorites online? Elite drivers nearby get a 1-minute head start

// ---------- driver levels (same rules as src/lib/levels.js) ----------
//   Rookie -> Pro: 5 jobs, 4.5★+     Pro -> Elite: 20 jobs, 4.8★+, at most 1 late cancel
export function driverLevel(p) {
  const jobs = Number(p?.jobs_count || 0), rating = Number(p?.rating || 0), rated = Number(p?.ratings_count || 0);
  const late = Number(p?.late_cancels || 0);
  const ratingOk = (min) => rated === 0 || rating >= min;
  if (jobs >= 20 && rated >= 5 && rating >= 4.8 && late <= 1) return "elite";
  if (jobs >= 5 && ratingOk(4.5)) return "pro";
  return "rookie";
}

// ---------- home zone: only alert drivers whose zone covers the job ----------
export function milesBetween(a, b) {
  if (!a || !b || a.lat == null || b.lat == null || a.lng == null || b.lng == null) return null;
  const R = 3958.8, rad = (d) => (d * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat), dLng = rad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}
export function inZone(driver, job) {
  // City match is the primary rule: a driver who picked cities only hears about
  // jobs in those cities. No cities picked = every city (the safe default).
  const picked = Array.isArray(driver?.service_cities) ? driver.service_cities : [];
  if (picked.length) {
    const jobCity = cityForPoint(job?.lat, job?.lng);
    if (jobCity && !picked.includes(jobCity)) return false;
  }
  // Legacy radius (optional): if a driver still has one set, respect it too.
  if (driver?.home_radius_mi && driver.home_lat != null && job?.lat != null) {
    const d = milesBetween({ lat: driver.home_lat, lng: driver.home_lng }, { lat: job.lat, lng: job.lng });
    if (d != null && d > driver.home_radius_mi) return false;
  }
  return true;
}
// Which snowblower / shovel drivers have been approved (license checked by the owner).
export async function approvedHandCrew(ids) {
  if (!ids.length) return new Set();
  const { data } = await admin.from("driver_documents").select("user_id, kind, status, uploaded_at")
    .in("user_id", ids).order("uploaded_at", { ascending: false });
  return new Set(ids.filter((id) => handCrewReady((data || []).filter((d) => d.user_id === id))));
}
// Plow drivers always stay in the list. Snowblower / shovel drivers only stay for jobs
// they can do, and only once approved.
export async function ableTo(drivers, job) {
  const no = await crewBlocked(drivers.map((d) => d.id));
  if (no.size) drivers = drivers.filter((d) => !no.has(d.id));
  const hand = drivers.filter((d) => isHandCrew(d.tools));
  if (!hand.length) return drivers;
  const fits = hand.filter((d) => canDo(d.tools, job?.job_type, job?.tool));
  const ok = await approvedHandCrew(fits.map((d) => d.id));
  return drivers.filter((d) => !isHandCrew(d.tools) || ok.has(d.id));
}

// ---------- plow companies with a crew (supabase/companies.sql) ----------
// Until that file is run there are no companies, and everything below says so.
let crewsOn = false, crewsLooked = 0;
export async function crewsReady() {
  if (crewsOn || !admin || Date.now() - crewsLooked < 30000) return crewsOn;
  const { error } = await admin.from("companies").select("id").limit(1);
  crewsLooked = Date.now(); crewsOn = !error;
  return crewsOn;
}
// This person's crew: { company_id, role, cleared, company: {...} }, or null.
export async function crewOf(userId) {
  if (!(await crewsReady())) return null;
  const { data, error } = await admin.from("company_members").select("*, company:companies(*)").eq("user_id", userId).maybeSingle();
  if (error) throw new HttpError(500, error.message);
  return data || null;
}
// Why someone in a crew can't take a job on their own, or null. (The database checks the same things.)
export function crewStop(m) {
  if (!m) return null;
  if (!m.cleared) return "DRIFT is still checking your sign-up. You can take jobs once it's approved.";
  if (m.company.status === "paused") return "Your company is paused. Contact DRIFT.";
  if (m.company.status === "approved" && m.role === "driver" && !m.company.self_take) return "Your company hands out the jobs. They'll show up here when you get one.";
  return null;
}
// Crew drivers who shouldn't hear about open jobs.
async function crewBlocked(ids) {
  if (!ids.length || !(await crewsReady())) return new Set();
  const { data } = await admin.from("company_members").select("user_id, role, cleared, company:companies(status, self_take)");
  const mine = new Set(ids);
  return new Set((data || []).filter((m) => mine.has(m.user_id) && m.company && crewStop(m)).map((m) => m.user_id));
}
// Whose money is this job's pay? The company owner for crew jobs, otherwise the driver.
export const payeeOf = (job) => job?.payee_id || job?.driver_id || null;
// Narrow a jobs query to the ones this person gets paid for.
export async function paidTo(q, userId) {
  return { q: (await crewsReady()) ? q.or(`payee_id.eq.${userId},and(payee_id.is.null,driver_id.eq.${userId})`) : q.eq("driver_id", userId) };
}
const ZONE_COLS = "id, tools, home_lat, home_lng, home_radius_mi, service_cities, is_online, area_alerts";
// Drivers to alert about a job, filtered to those whose home zone covers it.
//   online: true  -> only drivers currently toggled online (the loud, live pool)
//   online: false -> any active driver regardless of online state
// Each returned driver carries is_online / area_alerts so callers can split the
// audience (e.g. online drivers get one message, opted-in offline drivers another).
export async function driversFor(job, { online = true } = {}) {
  let q = admin.from("profiles").select(ZONE_COLS + ", jobs_count, rating, ratings_count, late_cancels")
    .eq("is_driver", true).eq("suspended", false);
  if (online) q = q.eq("is_online", true);
  if (job.customer_id) q = q.neq("id", job.customer_id);
  const { data } = await q;
  // A test booking only ever goes to the test accounts, even after test mode is off.
  const only = job.is_test ? (await testMode()).users : null;
  return await ableTo((data || []).filter((d) => (only ? only.includes(d.id) : inZone(d, job))), job);
}

// Online Elite drivers whose zone covers this job.
export async function onlineElites(job) {
  try {
    if (!admin) return [];
    return (await driversFor(job)).filter((d) => driverLevel(d) === "elite").map((d) => d.id);
  } catch { return []; }
}

// Owner accounts (OWNER_EMAILS) — for "a driver reported a problem" alerts.
export async function ownerIds() {
  const emails = (process.env.OWNER_EMAILS || "").split(",").map((x) => x.trim().toLowerCase()).filter(Boolean);
  if (!admin || !emails.length) return [];
  const { data } = await admin.from("profiles").select("id, email");
  return (data || []).filter((p) => emails.includes((p.email || "").toLowerCase())).map((p) => p.id);
}

// Card is held -> record it, give drivers a fresh 20 minutes to accept, and if
// the customer has favorite drivers online, give them first dibs.
export async function markAuthorized(job, pi) {
  if (job.payment_status === "authorized") return { alreadyAuthorized: true, job };
  const pm = typeof pi.payment_method === "string" ? pi.payment_method : pi.payment_method?.id;
  // Scheduled plow: the card is held now; drivers add it to their routes ahead of time.
  if (job.status === "scheduled") {
    const updated = await updateJob(job.id, { payment_status: "authorized", payment_method_id: pm });
    await announceScheduled(updated);
    return { authorized: true, job: updated };
  }
  // First dibs: the customer's favorite drivers (2 min). If none are online, Elite drivers nearby (1 min).
  const favs = job.is_test ? [] : await onlineFavorites(job.customer_id, job);
  const elites = favs.length || job.is_test ? [] : await onlineElites(job);
  const dibs = favs.length ? favs : elites;
  const dibsMin = favs.length ? FIRST_DIBS_MINUTES : ELITE_DIBS_MINUTES;
  const updated = await updateJob(job.id, {
    payment_status: "authorized",
    payment_method_id: pm,
    expires_at: new Date(openUntil(job)).toISOString(),
    ...(dibs.length ? { preferred_driver_ids: dibs,
      exclusive_until: new Date(Date.now() + dibsMin * 60 * 1000).toISOString() } : {}),
  });
  await announceJob(updated); // the offer is now visible — ring the drivers
  return { authorized: true, job: updated };
}

// The customer's favorite drivers who are online and allowed to drive right now.
export async function onlineFavorites(customerId, job) {
  try {
    if (!admin || !customerId) return [];
    const { data: favs } = await admin.from("favorite_drivers").select("driver_id").eq("customer_id", customerId);
    const ids = (favs || []).map((f) => f.driver_id);
    if (!ids.length) return [];
    const { data: ok } = await admin.from("profiles").select("id, tools")
      .in("id", ids).eq("is_driver", true).eq("is_online", true).eq("suspended", false);
    return (await ableTo(ok || [], job)).map((p) => p.id);
  } catch { return []; }
}

// ---------- test mode (owner dashboard switch) ----------
// On = only the test accounts get notifications, and jobs a test account books are hidden
// from everyone else. ready:false = supabase/test-mode.sql hasn't been run yet.
let testCache = null;
export async function testMode({ fresh = false } = {}) {
  if (!fresh && testCache && Date.now() - testCache.at < 5000) return testCache.v;
  const { data, error } = await admin.from("app_settings").select("test_mode, test_users").eq("id", 1).maybeSingle();
  if (error && testCache) return testCache.v;               // a hiccup: keep the last answer
  const v = { ready: !error, on: PREVIEW || !!data?.test_mode, saved: !!data?.test_mode, users: data?.test_users || [] };
  testCache = { at: Date.now(), v };
  return v;
}
// Real bookings stay quiet while test mode is on. They're announced when it's turned off.
const quiet = async (job) => (await testMode()).on && !job?.is_test;
export async function announceMissed() {
  const now = new Date().toISOString();
  const { data } = await admin.from("jobs").select("*").in("status", ["requested", "scheduled"]).is("driver_id", null)
    .in("payment_status", ["authorized", "not_required"]).is("announced_all_at", null).eq("is_test", false).order("created_at", { ascending: false }).limit(200);
  const live = (data || []).filter((j) => j.status === "requested" && j.expires_at > now), sched = (data || []).filter((j) => j.status === "scheduled" && j.window_end > now);
  for (const j of live) await announceJob(j);
  if (sched.length) await announceScheduled(sched[0]);       // one alert covers the whole board
  return { live: live.length, scheduled: sched.length };
}

// ---------- job alerts (push notifications to online drivers) ----------
// VITE_VAPID_PUBLIC_KEY + VAPID_PRIVATE_KEY in Vercel (see DRIFT-ALERT-KEYS.txt).
const VAPID_PUBLIC = process.env.VITE_VAPID_PUBLIC_KEY || process.env.VAPID_PUBLIC_KEY;
const VAPID_PRIVATE = process.env.VAPID_PRIVATE_KEY;
const VAPID_SUBJECT = `mailto:${(process.env.OWNER_EMAILS || "driftplowing@gmail.com").split(",")[0].trim()}`;
if (VAPID_PUBLIC && VAPID_PRIVATE) webpush.setVapidDetails(VAPID_SUBJECT, VAPID_PUBLIC, VAPID_PRIVATE);

// Send a push notification to a list of users' phones. Returns how many went out.
// Never throws. Phones that unsubscribed are cleaned up.
export async function pushTo(userIds, message, { ttl = 300, urgency = "high" } = {}) {
  try {
    if (!admin || !VAPID_PUBLIC || !VAPID_PRIVATE || !userIds?.length) return 0;
    const test = await testMode();
    if (test.on) userIds = userIds.filter((id) => test.users.includes(id));
    if (!userIds.length) return 0;
    const { data: subs } = await admin.from("push_subscriptions").select("*").in("user_id", userIds);
    const payload = JSON.stringify(message);
    let sent = 0;
    await Promise.all((subs || []).map(async (s) => {
      try {
        await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } },
          payload, { TTL: ttl, urgency });
        sent += 1;
      } catch (e) {
        if (e.statusCode === 404 || e.statusCode === 410) {
          await admin.from("push_subscriptions").delete().eq("endpoint", s.endpoint); // phone unsubscribed
        } else console.error("[alerts] push failed", e.statusCode, e.body || e.message);
      }
    }));
    return sent;
  } catch (e) {
    console.error("[alerts]", e.message);
    return 0;
  }
}

// "New plow request" alerts. During the first-dibs window only the customer's
// favorite drivers are alerted; once it ends (or if there are no favorites),
// every other online driver is. Each group is alerted once. Never throws.
// What a driver alert calls the job, add-ons and salt included: "Driveway plow + shoveling + salt".
export const jobWords = (job) => (JOB_KIND[job.job_type] || "Snow job") + addOnWords(job.job_type, job.quote, job.offer);
// Area only (e.g. " · Hermantown"). Alerts to drivers who haven't taken the job never show the street address.
export const jobArea = (job) => { const area = areaName(job.lat, job.lng); return area ? ` · ${area}` : ""; };
// not = a driver to leave out (the one who was just taken off this job).
export async function announceJob(job, { not = null } = {}) {
  try {
    if (!admin || !VAPID_PUBLIC || !VAPID_PRIVATE || !job || job.status !== "requested") return 0;
    if (await quiet(job)) return 0;
    const pay = Math.round(Number(job.driver_pay || 0));
    const kind = jobWords(job), where = jobArea(job);
    const favs = job.preferred_driver_ids || [];
    const firstDibs = favs.length && job.exclusive_until && new Date(job.exclusive_until) > new Date();

    if (firstDibs) {
      if (job.announced_at) return 0;
      const { data: claimed } = await admin.from("jobs").update({ announced_at: new Date().toISOString() })
        .eq("id", job.id).is("announced_at", null).select("id");
      if (!claimed?.length) return 0;
      const { data: favRows } = await admin.from("favorite_drivers").select("driver_id").eq("customer_id", job.customer_id);
      const isFav = new Set((favRows || []).map((f) => f.driver_id));
      const regulars = favs.filter((id) => isFav.has(id)), elites = favs.filter((id) => !isFav.has(id));
      let n = 0;
      if (regulars.length) n += await pushTo(regulars, { title: `Your regular customer needs you · $${pay}`,
        body: `${kind}${where} — you get first dibs for ${FIRST_DIBS_MINUTES} minutes`, tag: `job-${job.id}`, url: `/?offer=${job.id}` });
      if (elites.length) n += await pushTo(elites, { title: `Elite first look · $${pay}`,
        body: `${kind}${where} — yours for the next minute before other drivers see it`, tag: `job-${job.id}`, url: `/?offer=${job.id}` });
      return n;
    }

    if (job.announced_all_at) return 0;
    const { data: claimed } = await admin.from("jobs").update({ announced_all_at: new Date().toISOString(),
      ...(job.announced_at ? {} : { announced_at: new Date().toISOString() }) })
      .eq("id", job.id).is("announced_all_at", null).select("id");
    if (!claimed?.length) return 0; // someone else already announced it

    // Everyone whose home zone covers this job — online OR offline. Online
    // drivers get the live "new request"; opted-in offline drivers get a softer
    // "job near you" so they know to open the app. First-dibs drivers already heard.
    const inZoneAll = (await driversFor(job, { online: false })).filter((d) => !favs.includes(d.id) && d.id !== not);
    const onlineIds = inZoneAll.filter((d) => d.is_online).map((d) => d.id);
    const offlineIds = inZoneAll.filter((d) => !d.is_online && d.area_alerts !== false).map((d) => d.id);
    let n = 0;
    if (onlineIds.length) n += await pushTo(onlineIds, { title: `New ${HAND_JOBS.includes(job.job_type) ? "snow job" : "plow request"} · $${pay}`,
      body: `${kind}${where} — open DRIFT to accept`, tag: `job-${job.id}`, url: `/?offer=${job.id}` });
    if (offlineIds.length) n += await pushTo(offlineIds, { title: `${HAND_JOBS.includes(job.job_type) ? "Snow" : "Plow"} job near you · $${pay}`,
      body: `${kind}${where} — a job just came up in your area. Open DRIFT to grab it.`, tag: `job-${job.id}`, url: `/?offer=${job.id}` },
      { ttl: 1800, urgency: "high" });
    return n;
  } catch (e) {
    console.error("[alerts]", e.message);
    return 0;
  }
}

// ---------- open-jobs mass blast ----------
// When 2+ on-demand jobs are sitting unclaimed, ping ALL available drivers —
// even ones outside their home zone — so the backlog gets cleared. Guarded by a
// cooldown in app_settings.last_open_blast_at so it can't fire every tick.
const OPEN_BLAST_COOLDOWN_MS = 30 * 60 * 1000;  // at most once per 30 min
const OLD_BLAST_COOLDOWN_MS = 3 * 3600 * 1000;  // nothing new in 90 min: every 3 hours, daytime only
export async function openJobsBlast() {
  try {
    if (!admin || !VAPID_PUBLIC || !VAPID_PRIVATE) return 0;
    const nowIso = new Date().toISOString();
    // Unclaimed, still-live on-demand jobs.
    const { data: open } = await admin.from("jobs").select("*")
      .eq("status", "requested").is("driver_id", null).gt("expires_at", nowIso);
    const jobs = (open || []).filter((j) => !j.is_test);
    if (jobs.length < 2 || (await testMode()).on) return 0;
    const fresh = jobs.some((j) => Date.now() - new Date(j.created_at).getTime() < 90 * 60 * 1000);
    if (!fresh && !isDaytime()) return 0;

    // Cooldown check.
    const { data: s } = await admin.from("app_settings").select("last_open_blast_at").eq("id", 1).maybeSingle();
    const prev = s?.last_open_blast_at || null;
    const last = prev ? new Date(prev).getTime() : 0;
    if (Date.now() - last < (fresh ? OPEN_BLAST_COOLDOWN_MS : OLD_BLAST_COOLDOWN_MS)) return 0;
    // Claim the cooldown slot first (so two overlapping ticks don't double-blast):
    // the update only lands if last_open_blast_at still matches what we just read.
    let claim = admin.from("app_settings").update({ last_open_blast_at: nowIso }).eq("id", 1);
    claim = prev ? claim.eq("last_open_blast_at", prev) : claim.is("last_open_blast_at", null);
    const { data: claimed } = await claim.select("id");
    if (!claimed?.length) return 0;

    // All active drivers who haven't opted out of area alerts — zone ignored on purpose.
    const { data: drivers } = await admin.from("profiles").select("id, area_alerts, tools")
      .eq("is_driver", true).eq("suspended", false);
    const willing = (drivers || []).filter((d) => d.area_alerts !== false);
    const ids = willing.filter((d) => !isHandCrew(d.tools)).map((d) => d.id);
    // Snowblower / shovel drivers hear about it only if there's work they can do.
    const handJobs = jobs.filter((j) => HAND_JOBS.includes(j.job_type));
    if (handJobs.length) {
      const hand = [...await approvedHandCrew(willing.filter((d) => isHandCrew(d.tools)).map((d) => d.id))];
      const pay = handJobs.reduce((sum, j) => sum + Math.round(Number(j.driver_pay || 0)), 0);
      await pushTo(hand, { title: `${handJobs.length} open snow job${handJobs.length === 1 ? "" : "s"} right now`,
        body: `$${pay} in sidewalks and dig-outs waiting. Open DRIFT to grab one.`, tag: "open-blast", url: "/?route=1" }, { ttl: 1800, urgency: "high" });
    }
    if (!ids.length) return 0;

    const total = jobs.reduce((sum, j) => sum + Math.round(Number(j.driver_pay || 0)), 0);
    const title = `${jobs.length} open plow jobs right now`;
    const body = `$${total} in work waiting and not enough drivers on. Open DRIFT to grab one.`;
    return await pushTo(ids, { title, body, tag: "open-blast", url: "/?route=1" }, { ttl: 1800, urgency: "high" });
  } catch (e) {
    console.error("[alerts] openJobsBlast", e.message);
    return 0;
  }
}


// ---------- scheduled plows ----------
// What to call a booking in customer alerts. Only driveways are "plowed". Same words as thing() in src/App.jsx.
const THING = { sidewalk: "shoveling", digout: "car dig-out", jumpstart: "jump-start" };
export const thing = (j) => THING[j?.job_type] || "plow";
export const doneAsk = (j) => (THING[j?.job_type] ? `Was your ${thing(j)} done?` : "Was your driveway plowed?");
export const JOB_KIND = { driveway: "Driveway plow", sidewalk: "Shoveling", digout: "Car dig-out", jumpstart: "Jump-start" };
// "Tue 5–7 AM" in Duluth time
export function fmtWindow(startIso, endIso) {
  if (!startIso) return "";
  const tz = "America/Chicago";
  const s = new Date(startIso), e = new Date(endIso || new Date(s.getTime() + 2 * 3600e3));
  const day = s.toLocaleDateString("en-US", { timeZone: tz, weekday: "short" });
  const hr = (d) => d.toLocaleTimeString("en-US", { timeZone: tz, hour: "numeric" }).replace(":00", "");
  const [h1, ap1] = hr(s).split(" "), [h2, ap2] = hr(e).split(" ");
  return `${day} ${h1}${ap1 === ap2 ? "" : " " + ap1}–${h2} ${ap2}`;
}
export function fmtTime(iso) {
  return new Date(iso).toLocaleTimeString("en-US", { timeZone: "America/Chicago", hour: "numeric", minute: "2-digit" });
}

// A scheduled plow was posted (card held): let drivers know so they can add it to
// their route. One collapsing notification per driver (same tag), so a busy night
// doesn't buzz their phone for every single booking.
export async function announceScheduled(job, { not = null } = {}) {
  try {
    if (!admin || !job || job.status !== "scheduled" || await quiet(job)) return 0;
    const { data: open } = await admin.from("jobs").select("id")
      .eq("status", "scheduled").is("driver_id", null).gt("window_end", new Date().toISOString())
      .in("payment_status", ["authorized", "not_required"]);
    const n = (open || []).length;
    const drivers = await driversFor(job, { online: false });
    return await pushTo(drivers.map((d) => d.id).filter((id) => id !== not), {
      title: `New scheduled ${HAND_JOBS.includes(job.job_type) ? "snow job" : "plow"} · $${Math.round(Number(job.driver_pay || 0))} · ${fmtWindow(job.scheduled_for, job.window_end)}`,
      body: `${jobWords(job)}${jobArea(job)} — ${n > 1 ? `${n} scheduled jobs open. Add them to your route before the storm.` : "add it to your route."}`,
      tag: "sched-board", url: "/?route=1", sticky: false }, { ttl: 6 * 3600, urgency: "normal" });
  } catch (e) { console.error("[sched]", e.message); return 0; }
}

// Tell online drivers a scheduled job is open right now (nobody claimed it, or the
// driver missed check-in). Uses announced_all_at so each opening alerts once.
export async function announceOpenScheduled(job, why = "", { online = true, not = null } = {}) {
  try {
    if (!admin || !job) return 0;
    const drivers = await driversFor(job, { online });
    const ids = drivers.map((d) => d.id).filter((id) => id !== job.driver_id && id !== not);
    return await pushTo(ids, {
      title: `Open now · $${Math.round(Number(job.driver_pay || 0))} · ${fmtWindow(job.scheduled_for, job.window_end)}`,
      body: `${jobWords(job)}${jobArea(job)}${why ? " — " + why : ""}`,
      tag: `job-${job.id}`, url: `/?route=1&job=${job.id}` });
  } catch (e) { console.error("[sched]", e.message); return 0; }
}
