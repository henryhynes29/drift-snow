// /api/pay?action=...  — every money move in DRIFT goes through here.
//
// One function (instead of one per action) keeps us under Vercel's function
// limit. Every action checks WHO is calling (Supabase session) and reads
// amounts from the job row in the database — never from the phone.
//
// Money flow (Stripe Connect marketplace, "separate charges and transfers"):
//   1. hold      customer posts an offer -> card is AUTHORIZED (not charged) for
//                the job's total. Drivers only see the offer once this succeeds.
//   2. cancel    customer cancels / offer expires -> hold is released.
//   3. complete  driver finishes -> card is CAPTURED, then the driver's share is
//                transferred to their Stripe account (or marked owed until their
//                payout setup is finished). DRIFT keeps the difference.
//   4. tip       customer tips -> saved card is charged, 100% goes to the driver.
//   5. connect-* driver payout setup (embedded Stripe onboarding) and status.
//   6. sweep     nightly cleanup of abandoned holds (Vercel cron).
import { addOnWords } from "./_extras.js";
import { jobWords, jobArea } from "./_lib.js";
import { isHandCrew, canDo, handCrewReady, handLabel } from "./_crew.js";
import {
  stripe, admin, HttpError, cents, requireUser, getJob, updateJob, getProfile,
  updateProfile, readJson, send, driverPayoutsReady, payDriverForJob, markAuthorized, announceJob,
  thing, doneAsk, onlineFavorites, onlineElites, FIRST_DIBS_MINUTES, ELITE_DIBS_MINUTES, NUDGE_1_MIN, NUDGE_2_MIN, openUntil, isDaytime, ownerIds, pushTo, logServerError, driversFor, approvedHandCrew, announceScheduled, announceOpenScheduled, fmtWindow, fmtTime, JOB_KIND, openJobsBlast, testMode, PREVIEW,
  crewsReady, crewOf, crewStop, payeeOf, paidTo, NOTE_PREFIX, readNote,
} from "./_lib.js";
import { randomUUID } from "node:crypto";
import { readExtras, splitMoney, extraLabel, EXTRA_JOB, partsOpenAt, OFFER_MAX } from "./_extras.js";
import { crewActions, crewInvite, CREW_ACTIONS } from "./_company.js";
import { snowCheck, autoPlowCheck, askDrivers, askedFor } from "./_weather.js";

const OPEN = ["requested", "scheduled"];
const NO_STRIPE_OK = ["announce", "tick", "sched-claim", "sched-backout", "sched-checkin", "sched-start", "market", "preview-jobs", "report-issue", "release-job",
  "arrive", "confirm-done", "dispute", "stay-online", "unassign", "release-payout", "resolve-dispute", "raise", "report-job", "message-drift", "delete-account", "reviews", "driver-card", "take-plow-only", "take-part", "add-extras", "accepted", "message-sent", "cant-finish", "storm-checkin", "my-payouts", "my-notes", "note-seen", ...CREW_ACTIONS];
const H = 3600e3, MIN = 60e3;
const FREE_BACKOUT_HOURS = 3;     // drivers can drop a scheduled job for free until 3 hrs before
const CHECKIN_DEADLINE_MIN = 45;  // ...and must check in by 45 min before the window
const OPEN_TO_ALL_MIN = 30;       // unclaimed scheduled jobs go to everyone 30 min before
const MAX_ROUTE = 12;             // scheduled jobs one driver can hold
const ACTIVE = ["accepted", "enroute", "plowing"];
const CHECK_FIRST_H = 2, CHECK_EVERY_H = 12; // "Still need this plowed?" on requests nobody has taken
const ON_SITE_M = 500;            // "at the property" = within 500 m of the driveway pin
                                  // (wide enough for rural driveways + weak storm GPS, still a real on-site check)
const CONFIRM_AFTER_MIN = 15;     // driver arrived but never finished: ask the customer after this...
const CONFIRM_FORCE_MIN = 90;     // ...or after this long even if the driver still seems to be there
const AUTO_CHARGE_H = 2;          // no answer from the customer: charge after 2 hours
const OFFLINE_NO_SIGNAL_MIN = 30; // driver's phone stopped checking in (and job alerts aren't on)
const IDLE_WARN_MIN = 55, IDLE_OFF_MIN = 60; // online this long without accepting a job

// Distance in meters between two lat/lng points.
function metersBetween(aLat, aLng, bLat, bLng) {
  const r = (x) => (x * Math.PI) / 180;
  const h = Math.sin(r(bLat - aLat) / 2) ** 2 + Math.cos(r(aLat)) * Math.cos(r(bLat)) * Math.sin(r(bLng - aLng) / 2) ** 2;
  return 12742000 * Math.asin(Math.sqrt(h));
}
const hasPin = (job) => job.lat != null && job.lng != null;
const num = (v) => (v == null || v === "" || Number.isNaN(Number(v)) ? null : Number(v));
// Is this point at the job's property? (Jobs without a pin can't be checked, so they pass.)
function atProperty(job, lat, lng) {
  if (!hasPin(job)) return { ok: true, m: null };
  if (lat == null || lng == null) return { ok: false, m: null };
  const m = Math.round(metersBetween(job.lat, job.lng, lat, lng));
  return { ok: m <= ON_SITE_M, m };
}
async function driverFix(driverId) {
  const { data } = await admin.from("driver_locations").select("lat, lng, updated_at").eq("driver_id", driverId).maybeSingle();
  return data || null;
}
const LATE_TIP = "late tip";   // same words in api/admin.js
const hasPhotos = (job, phase) => ((job.photos || {})[phase] || []).length > 0;
// The photos really exist in storage (uploaded by the app to job-photos/<job id>/before-… / after-…).
async function photosOnFile(job) {
  try {
    const { data } = await admin.storage.from("job-photos").list(job.id, { limit: 100 });
    const names = (data || []).map((f) => f.name || "");
    return { before: names.some((n) => n.startsWith("before-")), after: names.some((n) => n.startsWith("after-")) };
  } catch { return { before: false, after: false }; }
}
// Keep only photo entries that point at this job's own folder.
const ownPhotos = (job, photos) => {
  const keep = (l) => (Array.isArray(l) ? l.filter((x) => x && typeof x.path === "string" && x.path.startsWith(`${job.id}/`)).slice(0, 10) : []);
  return { before: keep(photos?.before), after: keep(photos?.after) };
};
// Proof the AFTER photo was actually taken for THIS job, not an old shot: the
// storage object's server-set created_at must fall after the job was accepted
// (minus a small clock-skew allowance). created_at is set by storage on upload,
// so a client can't backdate it. Fails open only if storage metadata is missing.
async function afterPhotoFresh(job) {
  try {
    const { data } = await admin.storage.from("job-photos").list(job.id, { limit: 100 });
    const afters = (data || []).filter((f) => (f.name || "").startsWith("after-"));
    if (!afters.length) return true; // existence is checked elsewhere; don't double-reject here
    const since = new Date(job.accepted_at || job.created_at).getTime() - 10 * MIN; // 10-min skew allowance
    return afters.some((f) => {
      const t = f.created_at || f.updated_at || f.last_accessed_at;
      return t && new Date(t).getTime() >= since;
    });
  } catch { return true; } // storage hiccup shouldn't block a legit completion
}

export default async function handler(req, res) {
  const action = (req.query?.action || new URL(req.url, "http://x").searchParams.get("action") || "").toString();
  try {
    if (!stripe && !NO_STRIPE_OK.includes(action)) throw new HttpError(503, "Payments aren't set up on the server yet");
    if (!admin) throw new HttpError(503, "Server isn't connected to the database yet");
    // Vercel's nightly cron calls GET /api/pay (no action) with the CRON_SECRET.
    if (action === "sweep" || (req.method === "GET" && !action)) return send(res, 200, await sweep(req));
    // Every few minutes (Supabase cron, or any signed-in app as a backup): scheduled-plow reminders & hand-offs.
    // No secret needed: it only does what's already due, and it's throttled to once per 90 seconds.
    if (action === "tick" && req.method === "GET") return send(res, 200, await throttledTick());
    // Public: how busy DRIFT is (the Drive page and the driver sign-up screen show this). Counts only.
    if (action === "market" && req.method === "GET") {
      res.setHeader("Cache-Control", "public, s-maxage=300, stale-while-revalidate=600");
      return send(res, 200, await marketStats());
    }
    // Public: real customer reviews for the homepage (hidden until there are 5 ratings).
    if (action === "reviews" && req.method === "GET") {
      res.setHeader("Cache-Control", "public, s-maxage=900, stale-while-revalidate=3600");
      return send(res, 200, await publicReviews());
    }
    // Public: the company name on a crew invite link. With no code it only says whether crews are on.
    if (action === "crew-invite" && req.method === "GET") return send(res, 200, await crewInvite(req.query?.code || new URL(req.url, "http://x").searchParams.get("code")));
    if (req.method !== "POST") throw new HttpError(405, "Method not allowed");
    const body = await readJson(req);
    const user = await requireUser(req);
    const fn = ACTIONS[action];
    if (!fn) throw new HttpError(404, "Unknown action");
    return send(res, 200, await fn(user, body, req));
  } catch (e) {
    const status = e.status || (e.type?.startsWith?.("Stripe") ? 402 : 500);
    if (status >= 500) { console.error(`[pay:${action}]`, e); await logServerError(`pay:${action}`, e); }
    return send(res, status, { error: e.message || "Something went wrong" });
  }
}

const ACTIONS = {
  // Customer: who is my driver? Name, truck, stars and photo, only for drivers who have been
  // on one of this customer's jobs. (Profiles are private in the database, so phones can't
  // read them directly. Never add phone, email, address or payout fields here.)
  // Driver: everything the owner has marked as paid to me, plus what's finished but not paid yet.
  // Same math as "manual-payouts" in api/admin.js. Only ever returns the signed-in driver's own rows.
  // Notes from the owner this person hasn't dismissed yet (see reply-report in api/admin.js).
  async "my-notes"(user) {
    const { data, error } = await admin.from("app_errors").select("id, created_at, detail").eq("kind", "server").eq("user_id", user.id).like("message", `${NOTE_PREFIX}%`)
      .gte("created_at", new Date(Date.now() - 30 * 24 * H).toISOString()).order("created_at", { ascending: false }).limit(10);
    if (error) throw new HttpError(500, error.message);
    return { notes: (data || []).map((r) => ({ id: r.id, ...readNote(r) })).filter((n) => n.title && !n.seenAt)
      .map((n) => ({ id: n.id, title: n.title, body: n.body, report: String(n.report || "").replace(/^User report:\s*/, "").slice(0, 160) })) };
  },
  async "note-seen"(user, { id }) {
    const { data: r } = await admin.from("app_errors").select("id, detail").eq("id", Number(id) || 0).eq("kind", "server").eq("user_id", user.id).like("message", `${NOTE_PREFIX}%`).maybeSingle();
    if (!r) throw new HttpError(404, "Message not found");
    const { error } = await admin.from("app_errors").update({ detail: JSON.stringify({ ...readNote(r), seenAt: new Date().toISOString() }) }).eq("id", r.id);
    if (error) throw new HttpError(500, error.message);
    return { ok: true };
  },

  async "my-payouts"(user) {
    const [log, jobs] = await Promise.all([
      admin.from("manual_payouts").select("id, amount, method, handle, marked_paid_at").eq("driver_id", user.id).order("marked_paid_at", { ascending: false }).limit(1000),
      (await paidTo(admin.from("jobs").select("payout_status, payout_hold_reason, driver_pay, tip").eq("status", "completed"), user.id)).q
        .or(`payout_status.in.(owed,held),payout_hold_reason.not.is.null`).limit(1000),
    ]);
    if (log.error || jobs.error) throw new HttpError(500, (log.error || jobs.error).message);
    const n = (v) => Number(v || 0), cents = (v) => Math.round(v * 100) / 100;
    const payouts = (log.data || []).map((p) => ({ id: p.id, amount: n(p.amount), method: p.method, handle: p.handle, at: p.marked_paid_at })).filter((p) => p.amount > 0);
    const unpaid = (jobs.data || []).reduce((s, j) => s + (["owed", "held"].includes(j.payout_status) ? n(j.driver_pay) + n(j.tip)
      : j.payout_status === "paid" && j.payout_hold_reason === LATE_TIP ? n(j.tip) : 0), 0);
    return { paid: cents(payouts.reduce((s, p) => s + p.amount, 0)), unpaid: cents(unpaid), payouts };
  },

  async "driver-card"(user, { driverIds }) {
    const ids = [...new Set((Array.isArray(driverIds) ? driverIds : []).map(String))].filter((id) => /^[0-9a-f-]{36}$/i.test(id)).slice(0, 30);
    if (!ids.length) return { drivers: [] };
    const { data: shared, error } = await admin.from("jobs").select("driver_id").eq("customer_id", user.id).in("driver_id", ids);
    if (error) throw new HttpError(500, error.message);
    const allowed = [...new Set((shared || []).map((j) => j.driver_id))];
    const drivers = await Promise.all(allowed.map(async (id) => {
      const p = await getProfile(id);
      if (!p) return null;
      let photoUrl = null;
      if (p.rig_photo) {
        try { photoUrl = (await admin.storage.from("driver-rigs").createSignedUrl(p.rig_photo, 6 * 3600)).data?.signedUrl || null; } catch { /* card still works without it */ }
      }
      return { id: p.id, name: p.name, truck: p.truck || (isHandCrew(p.tools) ? handLabel(p.tools) : null), tools: p.tools || [],
        rating: p.rating, ratings_count: p.ratings_count, jobs_count: p.jobs_count, tier: p.tier, photo_url: photoUrl };
    }));
    return { drivers: drivers.filter(Boolean) };
  },

  // ---------- 1. hold the customer's card for a new offer ----------
  // One-tap booking also sends `pm` (the saved card named on the button) and `expect` (the total
  // on the button). We hold that card right away. If the bank says no, wants an extra check, or the
  // total isn't what the button said, nothing is held and the app opens the card form instead.
  async hold(user, { jobId, pm, expect }) {
    const job = await getJob(jobId);
    if (job.customer_id !== user.id) throw new HttpError(403, "Not your job");
    if (!OPEN.includes(job.status)) throw new HttpError(409, "This offer is no longer open");
    // Test versions: only test bookings can go out, so a real driver never sees a practice job.
    if (PREVIEW && !job.is_test) throw new HttpError(409, "This is a test version. On the owner dashboard, turn Notifications off and add this account under Test accounts, then book again.");
    if (job.payment_status === "not_required") return { required: false };
    if (job.payment_status === "authorized") return { alreadyAuthorized: true, job };
    if (pm) return await holdSavedCard(user, job, String(pm), expect);

    // Reuse the intent if we already made one for this job (e.g. the sheet was reopened).
    if (job.payment_intent_id) {
      const pi = await stripe.paymentIntents.retrieve(job.payment_intent_id);
      if (pi.status === "requires_capture") return await markAuthorized(job, pi);
      if (["requires_payment_method", "requires_confirmation", "requires_action"].includes(pi.status)) {
        return { clientSecret: pi.client_secret, amount: Number(job.price),
          customerSessionClientSecret: await savedCardsSession(pi.customer) };
      }
    }

    const customerId = await ensureCustomer(user);
    const pi = await stripe.paymentIntents.create({
      amount: cents(job.price),
      currency: "usd",
      customer: customerId,
      capture_method: "manual",              // authorize now, charge when the job is done
      setup_future_usage: "off_session",     // saved for tips / re-charge if a hold lapses
      payment_method_types: ["card"],        // cards (incl. Apple Pay / Google Pay)
      description: `DRIFT snow removal — ${job.address || "job"}`,
      transfer_group: `job_${job.id}`,
      metadata: { job_id: job.id, customer_id: user.id, kind: "job" },
    }, { idempotencyKey: `hold-${job.id}` });
    await updateJob(job.id, { payment_intent_id: pi.id });
    return { clientSecret: pi.client_secret, amount: Number(job.price),
      customerSessionClientSecret: await savedCardsSession(customerId) };
  },

  // Called right after the card form succeeds (the webhook does the same thing,
  // this just makes it instant). Puts the offer in front of drivers.
  async "confirm-hold"(user, { jobId }) {
    const job = await getJob(jobId);
    if (job.customer_id !== user.id) throw new HttpError(403, "Not your job");
    if (!job.payment_intent_id) throw new HttpError(409, "No card on this offer yet");
    const pi = await stripe.paymentIntents.retrieve(job.payment_intent_id);
    if (pi.status !== "requires_capture") throw new HttpError(402, "Your card wasn't authorized. Try another card.");
    return await markAuthorized(job, pi);
  },

  // Payments off: the app calls this right after posting an offer so online
  // drivers get a "New plow request" alert. (With payments on, the card hold
  // triggers the alert instead.)
  // Also called by the customer's app when the favorite-driver first-dibs window
  // ends, so every other online driver gets alerted.
  async announce(user, { jobId }) {
    let job = await getJob(jobId);
    if (job.customer_id !== user.id) throw new HttpError(403, "Not your job");
    if (job.status === "scheduled") return { sent: job.payment_status === "not_required" ? await announceScheduled(job) : 0 };
    if (job.status !== "requested" || !["not_required", "authorized"].includes(job.payment_status)) return { sent: 0 };
    if (job.payment_status === "not_required" && !job.announced_at && !job.exclusive_until) {
      const favs = await onlineFavorites(job.customer_id, job);
      const dibs = favs.length ? favs : await onlineElites(job);
      if (dibs.length) job = await updateJob(job.id, { preferred_driver_ids: dibs,
        exclusive_until: new Date(Date.now() + (favs.length ? FIRST_DIBS_MINUTES : ELITE_DIBS_MINUTES) * 60 * 1000).toISOString() });
    }
    return { sent: await announceJob(job), exclusiveUntil: job.exclusive_until || null };
  },

  // Customer raises their offer while still waiting for a driver. With a card hold,
  // a new hold for the higher total replaces the old one (the old one is released).
  async raise(user, { jobId, add }) {
    const job = await getJob(jobId);
    if (job.customer_id !== user.id) throw new HttpError(403, "Not your job");
    if (job.status !== "requested" || job.driver_id) throw new HttpError(409, "A driver already took this job");
    const inc = Math.round(Number(add));
    if (![5, 10, 15, 20].includes(inc)) throw new HttpError(400, "Pick +$5, +$10, +$15 or +$20");
    if (job.payment_status === "pending") throw new HttpError(409, "Hold your card first, then you can raise your offer");
    const offer = Math.round(Number(job.offer)) + inc;
    if (offer > OFFER_MAX) throw new HttpError(400, `Offers top out at $${OFFER_MAX}`);
    // Same fees and discount the booking already has (a split-off extra has no fees).
    const price = offer + Number(job.callout_fee ?? 10) + Number(job.drift_fee ?? 5) - Number(job.discount || 0);
    const driverPay = Math.round(offer * 0.8) + Number(job.callout_fee ?? 10);
    const patch = {
      offer, price, driver_pay: driverPay, platform_fee: price - driverPay, offer_raised_at: new Date().toISOString(),
      quote: { ...(job.quote || {}), offer, baseAmount: offer, riderTotal: price, driverPay },
      expires_at: new Date(Math.max(new Date(job.expires_at).getTime() || 0, Date.now() + 10 * MIN)).toISOString(),
    };
    const { newPi, oldPi, fields } = await rehold(job, price, `raise-${job.id}-${cents(price)}`, "Your card didn't approve the higher amount. Your current offer is still live.");
    Object.assign(patch, fields);
    // Only if it's still waiting — a driver may have accepted a second ago.
    const { data: updated } = await admin.from("jobs").update(patch).eq("id", job.id).eq("status", "requested").is("driver_id", null).select().maybeSingle();
    if (!updated) {
      if (newPi) { try { await stripe.paymentIntents.cancel(newPi.id); } catch { /* ignore */ } }
      throw new HttpError(409, "A driver just took your job at your original offer");
    }
    if (oldPi) { try { await stripe.paymentIntents.cancel(oldPi.id); } catch (e) { await logServerError("raise: release old hold", e, { jobId: job.id }); } }
    // Tell online drivers nearby about the better offer.
    try {
      const ids = (await driversFor(updated)).map((d) => d.id);
      if (ids.length) await pushTo(ids, { title: `Offer raised · $${driverPay}`, body: `${jobWords(updated)}${jobArea(updated)} — open DRIFT to accept`,
        tag: `job-${updated.id}`, url: `/?offer=${updated.id}` });
    } catch { /* alerts are best effort */ }
    return { job: updated };
  },

  // Customer adds shoveling or a dig-out while the plow is still waiting for a driver. It goes
  // onto the SAME job, so plow drivers keep seeing one job for the address.
  async "add-extras"(user, { jobId, extras, site }) {
    const job = await getJob(jobId), now = Date.now();
    if (job.customer_id !== user.id) throw new HttpError(403, "Not your job");
    if (job.job_type !== "driveway" || !OPEN.includes(job.status) || new Date(job.window_end || job.expires_at).getTime() <= now) throw new HttpError(409, "This plow isn't waiting for a driver anymore");
    if (job.driver_id) throw new HttpError(409, "A driver already took your plow. Book this as its own request.");
    if (!["authorized", "not_required"].includes(job.payment_status)) throw new HttpError(409, "Hold your card first, then you can add to your plow");
    const have = readExtras(job.quote, job.offer), taken = (job.quote?.linked || []).flatMap((l) => l.types || [l.type]);
    const add = readExtras({ extras }, 1e6).filter((x) => !have.some((h) => h.type === x.type) && !taken.includes(x.type));
    if (!add.length) throw new HttpError(409, "That's already on this plow");
    const offer = Math.round(Number(job.offer)) + add.reduce((t, x) => t + x.offer, 0);
    if (offer > OFFER_MAX) throw new HttpError(400, "That's over the limit for one booking. Book this as its own request.");
    const callout = Number(job.callout_fee ?? 10);
    const price = offer + callout + Number(job.drift_fee ?? 5) - Number(job.discount || 0), driverPay = Math.round(offer * 0.8) + callout;
    // Areas they mapped just now (for the driver's pictures). Nothing else on the job can change here.
    const feats = Array.isArray(site?.features) ? site.features.slice(0, 200) : null, img = String(site?.shovelImg || "");
    const { newPi, oldPi, fields } = await rehold(job, price, `extras-${job.id}-${cents(price)}`, "Your card didn't approve the higher amount. Your plow is still booked without it.");
    const { data: updated } = await admin.from("jobs").update({ ...fields, offer, price, driver_pay: driverPay, platform_fee: price - driverPay,
      quote: { ...(job.quote || {}), extras: [...have, ...add], offer, baseAmount: offer, riderTotal: price, driverPay, extrasAt: new Date(now).toISOString(), partsAt: null },
      site: { ...(job.site || {}), ...(feats ? { features: feats } : {}), ...(img.startsWith("https://api.mapbox.com/") ? { shovelImg: img } : {}) } })
      .eq("id", job.id).eq("status", job.status).eq("offer", job.offer).is("driver_id", null).select().maybeSingle();
    if (!updated) {
      if (newPi) { try { await stripe.paymentIntents.cancel(newPi.id); } catch { /* ignore */ } }
      throw new HttpError(409, "A driver just took your plow. Book this as its own request.");
    }
    if (oldPi) { try { await stripe.paymentIntents.cancel(oldPi.id); } catch (e) { await logServerError("add extras: release old hold", e, { jobId: job.id }); } }
    try {
      const ids = (await driversFor(updated, { online: job.status === "requested" })).map((d) => d.id);
      if (!(await testMode()).on || updated.is_test) await pushTo(ids, { title: `Job got bigger · $${driverPay}`, body: `Now a plow${addOnWords(updated.job_type, updated.quote, updated.offer)}. Open DRIFT to take it.`,
        tag: `job-${job.id}`, url: job.status === "scheduled" ? "/?route=1" : `/?offer=${job.id}` });
    } catch { /* alerts are best effort */ }
    return { job: updated };
  },

  // Shoveler takes the extras off a plow nobody has claimed in 30 minutes. The plow stays open.
  async "take-part"(user, { jobId }) {
    const me = await getProfile(user.id);
    if (!me?.is_driver || me.suspended) throw new HttpError(403, "Only active drivers can take jobs");
    const no = crewStop(await crewOf(user.id));
    if (no) throw new HttpError(403, no);
    if (isHandCrew(me.tools) && !(await approvedHandCrew([user.id])).has(user.id)) throw new HttpError(403, "You can take jobs once DRIFT approves your license");
    const job = await getJob(jobId), now = Date.now(), sched = job.status === "scheduled";
    if (job.customer_id === user.id) throw new HttpError(409, "That's your own job");
    if (job.is_test && !(await testMode()).users.includes(user.id)) throw new HttpError(404, "Job not found");
    if (job.job_type !== "driveway" || !OPEN.includes(job.status) || job.driver_id || new Date(job.window_end || job.expires_at).getTime() <= now
      || !["authorized", "not_required"].includes(job.payment_status)) throw new HttpError(409, "Another driver already took this one");
    const extras = readExtras(job.quote, job.offer);
    if (!extras.length) throw new HttpError(409, "Someone already took this part");
    if (now < partsOpenAt(job.created_at, job.quote)) throw new HttpError(409, "Plow drivers have this one for a few more minutes");
    const { count } = await admin.from("jobs").select("id", { count: "exact", head: true }).eq("driver_id", user.id).in("status", sched ? ["scheduled"] : ACTIVE);
    if ((count || 0) >= (sched ? MAX_ROUTE : 3)) throw new HttpError(409, sched ? `Your route is full (${MAX_ROUTE} jobs)` : "You already have 3 jobs lined up. Finish one first.");
    const m = splitMoney({ offer: job.offer, discount: job.discount, callout: job.callout_fee ?? 10, fee: job.drift_fee ?? 5 }, extras), id = randomUUID();
    // Hold the card for this part first. If it's declined, nothing about the booking changes.
    let pi = null;
    if (job.payment_status === "authorized") {
      try { pi = await holdExtra(job, m.rest, id); }
      catch { throw new HttpError(402, "The customer's card didn't go through for this part, so it can't be split off."); }
    }
    const linked = [...(job.quote?.linked || []), { jobId: id, type: m.rest.main.type, types: extras.map((x) => x.type) }];
    const before = { offer: job.offer, discount: job.discount, price: job.price, driver_pay: job.driver_pay, platform_fee: job.platform_fee, quote: job.quote };
    const { data: plow } = await admin.from("jobs").update(plowPatch(job, m.plow, { linked }))
      .eq("id", job.id).eq("status", job.status).eq("offer", job.offer).eq("payment_status", job.payment_status).is("driver_id", null).select().maybeSingle();
    if (!plow) { if (pi) { try { await stripe.paymentIntents.cancel(pi.id); } catch { /* ignore */ } } throw new HttpError(409, "Another driver just took this one"); }
    const at = new Date(now).toISOString();
    try {
      const kid = await insertExtra(plow, m.rest, id, { driver_id: user.id, payment_status: job.payment_status, ...(pi ? { payment_intent_id: pi.id, payment_method_id: job.payment_method_id || pi.payment_method } : {}),
        ...(sched ? { claimed_at: at, checked_in_at: now >= new Date(job.scheduled_for).getTime() - 2 * H ? at : null }
          : { status: "accepted", accepted_at: at, expires_at: new Date(now + 2 * H).toISOString() }) });
      await touchDriver(user.id);
      await tellAccepted(kid, me);
      return { job: kid };
    } catch (e) {        // put the booking back the way it was
      await admin.from("jobs").delete().eq("id", id);
      await admin.from("jobs").update(before).eq("id", job.id).is("driver_id", null).eq("offer", m.plow.offer);
      if (pi) { try { await stripe.paymentIntents.cancel(pi.id); } catch { /* ignore */ } }
      throw e;
    }
  },

  // Driver takes the plow but not the extras (shoveling / dig-out). The extras become their
  // own jobs for shovelers. First tap wins, same as a normal accept.
  async "take-plow-only"(user, { jobId }) {
    const me = await getProfile(user.id);
    if (!me?.is_driver || me.suspended) throw new HttpError(403, "Only active drivers can take jobs");
    const no = crewStop(await crewOf(user.id));
    if (no) throw new HttpError(403, no);
    if (isHandCrew(me.tools)) throw new HttpError(403, "This one needs a plow truck");
    const job = await getJob(jobId), now = Date.now();
    if (job.customer_id === user.id) throw new HttpError(409, "That's your own job");
    if (job.status !== "requested" || job.driver_id) throw new HttpError(409, "Another driver already took this one");
    if (!["authorized", "not_required"].includes(job.payment_status) || new Date(job.expires_at).getTime() < now - 3 * H) throw new HttpError(409, "This job isn't open anymore");
    if (job.exclusive_until && new Date(job.exclusive_until).getTime() > now && !(job.preferred_driver_ids || []).includes(user.id)) throw new HttpError(409, "This job isn't open yet");
    const { count } = await admin.from("jobs").select("id", { count: "exact", head: true }).eq("driver_id", user.id).in("status", ACTIVE);
    if ((count || 0) >= 3) throw new HttpError(409, "You already have 3 jobs lined up. Finish one first.");
    const got = await splitExtras(job, { driver_id: user.id, status: "accepted", accepted_at: new Date(now).toISOString(),
      expires_at: new Date(Math.max(new Date(job.expires_at).getTime(), now + 2 * H)).toISOString() });
    if (!got) throw new HttpError(409, "This job just changed. Open it again to see what's left.");
    await touchDriver(user.id);
    await tellAccepted(got, me);
    return { job: got };
  },

  // Driver's app right after a normal accept: let the customer know who's coming.
  async accepted(user, { jobId }) {
    const job = await getJob(jobId);
    if (job.driver_id !== user.id || !["accepted", "enroute"].includes(job.status)) throw new HttpError(403, "Not your job");
    if (Date.now() - new Date(job.accepted_at || 0).getTime() > 5 * MIN) return { sent: 0 };
    return { sent: await tellAccepted(job, await getProfile(user.id)) };
  },

  // Someone sent a chat message: notify the other person on the job (if their notifications are on).
  // The text is read from the database, where phone numbers and emails are already hidden.
  // Never put a phone number, email or last name in here.
  async "message-sent"(user, { messageId }) {
    const { data: m } = await admin.from("messages").select("id, job_id, sender_id, body, created_at").eq("id", String(messageId || "")).maybeSingle();
    if (!m || m.sender_id !== user.id) throw new HttpError(403, "Not your message");
    if (Date.now() - new Date(m.created_at).getTime() > 2 * MIN) return { sent: 0 };
    const job = await getJob(m.job_id), fromDriver = user.id === job.driver_id;
    const to = fromDriver ? job.customer_id : job.driver_id;
    if (!to || to === user.id || (!fromDriver && user.id !== job.customer_id) || job.status === "cancelled") return { sent: 0 };
    const first = fromDriver ? String((await getProfile(user.id))?.name || "").trim().split(/\s+/)[0] : "";
    const text = String(m.body || "").trim();
    return { sent: await pushTo([to], { title: fromDriver ? `${first || "Your driver"} sent you a message` : "Message from your customer",
      body: text.length > 140 ? `${text.slice(0, 139)}…` : text, tag: `chat-${job.id}`, url: `/?chat=${job.id}`, sticky: false }, { ttl: 3 * 3600 }) };
  },

  // Owner: refund part or all of a charged job. Optionally take it back from the driver's payout
  // (reverses the transfer if they've been paid, or lowers the payout if they haven't).
  async refund(user, { jobId, amount, fromDriver, note }) {
    if (!(await ownerIds()).includes(user.id)) throw new HttpError(403, "Owners only");
    const job = await getJob(jobId);
    if (!job.payment_intent_id || !["captured", "refunded"].includes(job.payment_status)) throw new HttpError(409, "Only charged jobs can be refunded");
    const r2 = (v) => Math.round(Number(v || 0) * 100) / 100;
    const left = r2(Number(job.price) - Number(job.refunded_amount || 0));
    const amt = r2(amount);
    if (!(amt >= 1) || amt > left) throw new HttpError(400, left >= 1 ? `Refund between $1 and $${left}` : "This job is already fully refunded");
    await stripe.refunds.create({ payment_intent: job.payment_intent_id, amount: cents(amt), reason: "requested_by_customer",
      metadata: { job_id: job.id, kind: "owner_refund" } }, { idempotencyKey: `refund-${job.id}-${cents(job.refunded_amount)}-${cents(amt)}` });
    const refunded = r2(Number(job.refunded_amount || 0) + amt);
    const patch = { refunded_amount: refunded, refunded_at: new Date().toISOString(),
      ...(refunded >= Number(job.price) ? { payment_status: "refunded" } : {}) };
    const lines = [`$${amt} refunded${note ? ": " + String(note).slice(0, 200) : ""}`];
    let warning = null;
    if (fromDriver) {
      if (job.transfer_id) {
        const back = r2(Math.min(amt, Number(job.driver_pay) - Number(job.driver_clawback || 0)));
        if (back > 0) {
          try {
            await stripe.transfers.createReversal(job.transfer_id, { amount: cents(back), metadata: { job_id: job.id, kind: "refund_clawback" } },
              { idempotencyKey: `clawback-${job.id}-${cents(job.driver_clawback)}-${cents(back)}` });
            patch.driver_clawback = r2(Number(job.driver_clawback || 0) + back);
            lines.push(`$${back} taken back from the driver`);
          } catch (e) {
            warning = `Refunded, but couldn't take it back from the driver: ${e.message}`;
            lines.push("driver clawback failed");
          }
        }
      } else if (["none", "owed", "held"].includes(job.payout_status)) {
        const back = r2(Math.min(amt, Number(job.driver_pay)));
        patch.driver_pay = r2(Number(job.driver_pay) - back);
        lines.push(`driver payout lowered by $${back}`);
      }
    }
    patch.refund_note = [job.refund_note, `${new Date().toLocaleDateString("en-US", { timeZone: "America/Chicago" })}: ${lines.join(", ")}`].filter(Boolean).join("\n").slice(0, 2000);
    const updated = await updateJob(job.id, patch);
    try { await pushTo([job.customer_id], { title: `DRIFT refunded $${amt}`, body: "It'll show on your card in 5–10 business days.", tag: `refund-${job.id}`, url: "/" }); } catch { /* ignore */ }
    return { job: updated, warning };
  },

  // Customer: something was wrong with a finished job (within 48 hours, with a photo).
  async "report-job"(user, { jobId, kind, note, photos, redo, urgent }) {
    const KINDS = { missed: "Spots were missed", piles: "Snow piled in the wrong spot", damage: "Something got damaged", not_done: "It wasn't plowed", other: "Something else", unsafe: "Safety issue" };
    if (!KINDS[kind]) throw new HttpError(400, "Pick what went wrong");
    const isSafety = kind === "unsafe" || !!urgent;
    const job = await getJob(jobId);
    if (job.customer_id !== user.id) throw new HttpError(403, "Not your job");
    const charged = ["captured", "refunded"].includes(job.payment_status);
    const doneAt = job.completed_at ? new Date(job.completed_at).getTime() : (job.status === "cancelled" && charged ? new Date(job.arrived_at || job.created_at).getTime() : null);
    if (!doneAt || !["completed", "cancelled"].includes(job.status)) throw new HttpError(409, "You can report a problem once the job is finished");
    if (Date.now() - doneAt > 48 * H) throw new HttpError(409, "Problems have to be reported within 48 hours of the job. Email driftplowing@gmail.com and we'll take a look.");
    const paths = (Array.isArray(photos) ? photos : []).map(String).filter((p) => p.startsWith(`${user.id}/${job.id}/`)).slice(0, 5);
    // The photos have to really be there.
    const { data: files } = await admin.storage.from("issue-photos").list(`${user.id}/${job.id}`, { limit: 50 });
    const names = new Set((files || []).map((f) => `${user.id}/${job.id}/${f.name}`));
    const real = paths.filter((p) => names.has(p));
    // Safety reports can be filed without a photo; everything else needs one.
    if (!isSafety && !real.length) throw new HttpError(400, "Add a photo of the problem");
    const { data: open } = await admin.from("job_issues").select("id").eq("job_id", job.id).eq("reporter_id", user.id).eq("status", "open")
      .gte("created_at", new Date(doneAt).toISOString());   // a message sent before the job was done doesn't count
    if ((open || []).length) throw new HttpError(409, "You already reported this job. DRIFT is looking at it.");
    const text = String(note || "").trim().slice(0, 500);
    const { data: issue, error } = await admin.from("job_issues")
      .insert({ job_id: job.id, reporter_id: user.id, kind, note: text || null, photos: real,
        status: "open", redo: !!redo, urgent: isSafety }).select().single();
    if (error) throw new HttpError(500, error.message);
    // A filed report dings the driver's reliability automatically (NOT their star
    // rating — that only moves on a real rating). The owner decides pay separately.
    if (job.driver_id) {
      try {
        const d = await getProfile(job.driver_id);
        await updateProfile(job.driver_id, { reports_count: (Number(d?.reports_count) || 0) + 1 });
      } catch (e) { await logServerError("report-job: ding reliability", e, { jobId: job.id }); }
    }
    try {
      await pushTo(await ownerIds(), {
        title: isSafety ? `⚠️ SAFETY report · ${job.address || "a job"}` : `Customer reported a problem · ${KINDS[kind]}${redo ? " · wants a redo" : ""}`,
        body: `${job.address || "A job"}${text ? ": " + text.slice(0, 120) : ""}`, tag: `issue-${issue.id}`, url: "/?admin=1" });
    } catch { /* alerts are best effort */ }
    return { issue };
  },

  // Anyone signed in: tell DRIFT about any problem, in words. With a booking it lands in the
  // owner's "Needs a look" (names + phones); without one, in the Errors tab as a user report.
  async "message-drift"(user, { text, jobId, context, url, ua }) {
    const msg = String(text || "").trim().slice(0, 480);
    if (msg.length < 3) throw new HttpError(400, "Tell us what happened");
    const since = new Date(Date.now() - H).toISOString();
    if (jobId) {
      const job = await getJob(jobId);
      if (![job.customer_id, job.driver_id].includes(user.id)) throw new HttpError(403, "Not your job");
      const { count } = await admin.from("job_issues").select("id", { count: "exact", head: true }).eq("reporter_id", user.id).gte("created_at", since);
      if ((count || 0) >= 10) throw new HttpError(429, "We got your messages and we're on it. Email driftplowing@gmail.com if it's urgent.");
      const { error } = await admin.from("job_issues").insert({ job_id: job.id, reporter_id: user.id, kind: "other", note: msg, status: "open" });
      if (error) throw new HttpError(500, error.message);
    } else {
      const { count } = await admin.from("app_errors").select("id", { count: "exact", head: true }).eq("user_id", user.id).like("message", "User report:%").gte("created_at", since);
      if ((count || 0) >= 10) throw new HttpError(429, "We got your messages and we're on it. Email driftplowing@gmail.com if it's urgent.");
      const me = await getProfile(user.id).catch(() => null);
      const { error } = await admin.from("app_errors").insert({ kind: "app", message: `User report: ${msg}`, user_id: user.id,
        detail: [me && `from: ${[me.name, me.email, me.phone].filter(Boolean).join(" · ")}`, context && `context: ${String(context).slice(0, 200)}`].filter(Boolean).join("\n"),
        url: String(url || "").slice(0, 500), ua: String(ua || "").slice(0, 300) });
      if (error) throw new HttpError(500, error.message);
    }
    try { await pushTo(await ownerIds(), { title: jobId ? "Message about a booking" : "Message from a user", body: msg.slice(0, 140), tag: `msg-${user.id}`, url: "/?admin=1" }); }
    catch { /* alerts are best effort */ }
    return { ok: true };
  },

  // Delete my account: wipe personal details and the login. Job and payment records stay
  // (with the name removed) because DRIFT needs them for taxes, Stripe and disputes.
  async "delete-account"(user) {
    const uid = user.id;
    const { data: open } = await admin.from("jobs").select("id, status, customer_id, driver_id")
      .or(`customer_id.eq.${uid},driver_id.eq.${uid}`).in("status", ["requested", "scheduled", "accepted", "enroute", "plowing"]);
    if ((open || []).length) throw new HttpError(409, "You have a booking open or in progress. Finish or cancel it first, then delete your account.");
    if (await crewsReady()) {   // leaves their crew, or closes the company they own
      const { data: crewOpen } = await admin.from("jobs").select("id").eq("payee_id", uid).in("status", ["scheduled", ...ACTIVE]).limit(1);
      if (crewOpen?.length) throw new HttpError(409, "Your crew still has jobs going. Finish them first, then delete your account.");
      await admin.from("companies").delete().eq("owner_id", uid);
      await admin.from("company_members").delete().eq("user_id", uid);
    }
    const profile = await getProfile(uid);
    if (profile?.stripe_customer_id && stripe) {
      try { await stripe.customers.del(profile.stripe_customer_id); }   // removes saved cards
      catch (e) { await logServerError("delete account: stripe customer", e, { userId: uid }); }
    }
    // Driver documents (license, insurance) — files and records.
    try {
      const { data: docs } = await admin.from("driver_documents").select("path").eq("user_id", uid);
      const paths = (docs || []).map((d) => d.path).filter(Boolean);
      if (paths.length) await admin.storage.from("driver-docs").remove(paths);
      await admin.from("driver_documents").delete().eq("user_id", uid);
    } catch (e) { await logServerError("delete account: driver docs", e, { userId: uid }); }
    const wipe = [
      admin.from("properties").delete().eq("owner_id", uid),
      admin.from("favorite_drivers").delete().or(`customer_id.eq.${uid},driver_id.eq.${uid}`),
      admin.from("push_subscriptions").delete().eq("user_id", uid),
      admin.from("driver_locations").delete().eq("driver_id", uid),
      admin.from("app_events").update({ user_id: null }).eq("user_id", uid),
    ];
    for (const w of wipe) { try { const { error } = await w; if (error) throw error; } catch (e) { await logServerError("delete account: wipe", e, { userId: uid }); } }
    const { error: pe } = await admin.from("profiles").update({
      name: "Deleted user", phone: null, email: null, is_online: false, truck: null, docs: {},
      home_lat: null, home_lng: null, stripe_customer_id: null, snow_alerts: false, deleted_at: new Date().toISOString(),
    }).eq("id", uid);
    if (pe) throw new HttpError(500, pe.message);
    // The login: email swapped out (so they can sign up fresh later) and blocked from signing in.
    const { error: ae } = await admin.auth.admin.updateUserById(uid, {
      email: `deleted-${uid}@deleted.driftplowing.com`, email_confirm: true, phone: "", user_metadata: { deleted: true }, ban_duration: "876000h",
    });
    if (ae) { await logServerError("delete account: login", ae, { userId: uid }); throw new HttpError(500, "Your details were removed, but we couldn't close the login. Email driftplowing@gmail.com and we'll finish it."); }
    return { deleted: true };
  },

  // ---------- 2. cancel / expire: release the hold ----------
  async cancel(user, { jobId, reason, acceptCharge }) {
    const job = await getJob(jobId);
    if (job.customer_id !== user.id) throw new HttpError(403, "Not your job");
    const expired = reason === "expired";
    // Phones still running the old countdown may ask to expire a request early: it stays open.
    const held = ["authorized", "not_required"].includes(job.payment_status);
    const endsAt = job.status === "requested" && !job.scheduled_for && held ? openUntil(job) : new Date(job.expires_at).getTime();
    if (expired && !(OPEN.includes(job.status) && endsAt <= Date.now())) {
      throw new HttpError(409, "This offer hasn't expired");
    }
    // Once the driver has checked in at the property, cancelling charges the full
    // amount (the driver made the trip) and pays the driver.
    if (!expired && job.disputed_at && ACTIVE.includes(job.status)) {
      return { job: await voidJob(job, "Customer cancelled after reporting a problem") };
    }
    if (!expired && job.arrived_at && ACTIVE.includes(job.status)) {
      if (!acceptCharge) throw new HttpError(409, `Your driver is already at your property. Cancelling now charges the full $${Number(job.price)}.`);
      const done = await finishJob(job, "cancel");
      if (!done) throw new HttpError(409, "This job was just finished");
      if (job.driver_id) await pushTo([job.driver_id], { title: "Customer cancelled at the property", body: `You still get paid for ${job.address || "this job"}. Head to your next one.`, tag: `job-${job.id}` });
      return { job: done, charged: true };
    }
    if (!(OPEN.includes(job.status) || (!expired && ["accepted", "enroute"].includes(job.status)))) {
      throw new HttpError(409, job.status === "plowing" ? "Your driver has already started" : "This job can't be cancelled");
    }
    await releaseHold(job);
    if (job.status === "scheduled" && job.driver_id) {
      await pushTo([job.driver_id], { title: "A scheduled job was cancelled",
        body: `${job.address || "A customer"} cancelled their ${fmtWindow(job.scheduled_for, job.window_end)} ${thing(job)}. It's off your route.`,
        tag: `job-${job.id}`, url: "/?route=1" });
    }
    return { job: await updateJob(job.id, {
      status: expired ? "expired" : "cancelled",
      payment_status: job.payment_status === "not_required" ? "not_required" : "canceled",
    }) };
  },

  // ---------- 3. driver completes: charge the card, pay the driver ----------
  // The job can only be finished at the property, after the driver checked in
  // there, with a before AND an after photo.
  async complete(user, { jobId, photos, lat, lng }) {
    let job = await getJob(jobId);
    if (job.driver_id !== user.id) throw new HttpError(403, "Not your job");
    if (job.status === "completed") return { job, alreadyDone: true };
    if (!ACTIVE.includes(job.status)) throw new HttpError(409, "This job isn't active");
    if (job.disputed_at) throw new HttpError(409, "The customer reported a problem with this job. DRIFT will follow up with you.");
    if (photos && typeof photos === "object") job = await updateJob(job.id, { photos: ownPhotos(job, photos) });
    if (!hasPhotos(job, "before")) throw new HttpError(409, "Add a before photo first.");
    if (!hasPhotos(job, "after")) throw new HttpError(409, "Add an after photo first.");
    if (!(await afterPhotoFresh(job))) throw new HttpError(409, "Take the after photo now, at the property — an older photo can't be used as proof.");
    let here = atProperty(job, num(lat), num(lng));
    if (!here.ok) {
      const fix = await driverFix(user.id);   // the phone's last location ping, if it's fresh
      if (fix && Date.now() - new Date(fix.updated_at).getTime() < 3 * MIN) here = atProperty(job, fix.lat, fix.lng);
    }
    if (!here.ok) throw new HttpError(409, here.m != null
      ? `You're about ${here.m} m from the property. Finish the job while you're there.`
      : "We can't confirm you're at the property. Turn on location for DRIFT and try again.");
    // Jobs started before check-in existed: record the arrival now (the driver is on site).
    if (!job.arrived_at) job = await updateJob(job.id, { arrived_at: new Date().toISOString(), arrived_lat: num(lat), arrived_lng: num(lng) });
    const done = await finishJob(job, "driver", { completed_lat: num(lat), completed_lng: num(lng) });
    if (!done) return { job: await getJob(job.id), alreadyDone: true };
    await touchDriver(user.id);
    // The payoff alert: opens the before/after photos, rating and tip. Kept for 12 hours
    // so a phone that was off overnight still gets it. (pushTo never throws.)
    const doneTitle = { driveway: "Your driveway is plowed", sidewalk: "Your shoveling is done", digout: "Your car is dug out",
      jumpstart: "Your jump-start is done" }[done.job_type] || "Your job is done";
    await pushTo([done.customer_id], { title: doneTitle,
      body: `See the before and after photos${done.address ? ` for ${done.address}` : ""}.`,
      tag: `job-${done.id}`, url: `/?job=${done.id}`, sticky: false }, { ttl: 12 * 3600 });
    return { job: done };
  },

  // Driver reached the property. Recorded by the server, so it can't be faked by the app.
  async arrive(user, { jobId, lat, lng }) {
    const job = await getJob(jobId);
    if (job.driver_id !== user.id) throw new HttpError(403, "Not your job");
    if (!ACTIVE.includes(job.status)) throw new HttpError(409, "This job isn't active");
    if (job.arrived_at) return { job, already: true };
    const here = atProperty(job, num(lat), num(lng));
    if (!here.ok) throw new HttpError(409, here.m != null
      ? `You're about ${here.m} m away. Check in when you're at the property.`
      : "Turn on location for DRIFT so we can check you in at the property.");
    const done = await updateJob(job.id, { arrived_at: new Date().toISOString(), arrived_lat: num(lat), arrived_lng: num(lng) });
    await touchDriver(user.id);
    await pushTo([job.customer_id], { title: "Your driver is here", body: `${job.address || "Your property"} — work starts after a quick before photo.`,
      tag: `job-${job.id}`, url: `/?job=${job.id}` });
    return { job: done };
  },

  // Customer: "Yes, it's plowed." Charges now and pays the driver.
  async "confirm-done"(user, { jobId }) {
    const job = await getJob(jobId);
    if (job.customer_id !== user.id) throw new HttpError(403, "Not your job");
    if (job.status === "completed") return { job, alreadyDone: true };
    if (!ACTIVE.includes(job.status) || !job.arrived_at) throw new HttpError(409, "There's nothing to confirm on this job yet");
    const done = await finishJob(job, "customer", { customer_confirmed_at: new Date().toISOString() });
    if (!done) return { job: await getJob(job.id), alreadyDone: true };
    if (job.driver_id) await pushTo([job.driver_id], { title: "Customer confirmed your job", body: `${job.address || "Job"} is marked done and paid.`, tag: `job-${job.id}` });
    return { job: done };
  },

  // Customer: "No, it wasn't done." Stops the automatic charge and flags it for DRIFT.
  async dispute(user, { jobId, note }) {
    const job = await getJob(jobId);
    if (job.customer_id !== user.id) throw new HttpError(403, "Not your job");
    if (job.status === "completed") throw new HttpError(409, "This job is already finished. Report a problem from your receipt.");
    if (job.disputed_at) return { job };
    if (!ACTIVE.includes(job.status) || !job.arrived_at) throw new HttpError(409, "There's nothing to dispute on this job yet");
    const text = String(note || "").trim().slice(0, 500);
    const done = await updateJob(job.id, { disputed_at: new Date().toISOString() });
    await admin.from("job_issues").insert({ job_id: job.id, reporter_id: user.id, kind: "other",
      note: `Customer says the job wasn't done${text ? `: ${text}` : ""}`, released: false });
    if (job.driver_id) await pushTo([job.driver_id], { title: "Customer says the job isn't done", body: text || "Open DRIFT to see the message. DRIFT will follow up.", tag: `job-${job.id}`, url: `/?job=${job.id}` });
    await pushTo(await ownerIds(), { title: "Disputed job", body: `${job.address || "A job"}: customer says it wasn't done${text ? " — " + text : ""}`, tag: `dispute-${job.id}`, url: "/?admin=1" }, { urgency: "normal" });
    return { job: done };
  },

  // Driver: the app won't let me finish, or I couldn't do the job. The owner settles it, so the
  // driver can move on. A job that wasn't done is never charged automatically.
  async "cant-finish"(user, { jobId, done, note, photos }) {
    const job = await getJob(jobId);
    if (job.driver_id !== user.id) throw new HttpError(403, "Not your job");
    if (job.status === "completed") return { job, alreadyDone: true };
    if (!ACTIVE.includes(job.status)) throw new HttpError(409, "This job isn't active");
    if (job.quote?.handoff) return { job, already: true };
    if (job.disputed_at) throw new HttpError(409, "The customer already reported this job. DRIFT will follow up with you.");
    const text = String(note || "").trim().slice(0, 400), at = new Date().toISOString(), isDone = done === true;
    const mine = ownPhotos(job, photos), had = ownPhotos(job, job.photos);
    const both = (k) => [...new Map([...had[k], ...mine[k]].map((x) => [x.path, x])).values()];
    const ask = isDone && job.arrived_at && !job.confirm_asked_at;
    const { data: got, error } = await admin.from("jobs").update({ quote: { ...(job.quote || {}), handoff: { at, done: isDone } },
      photos: { before: both("before"), after: both("after") }, ...(ask ? { confirm_asked_at: at } : {}) })
      .eq("id", job.id).eq("driver_id", user.id).in("status", ACTIVE).is("completed_by", null).select().maybeSingle();
    if (error) throw new HttpError(500, error.message);
    if (!got) throw new HttpError(409, "This job was just settled");
    const what = isDone ? "The job is done, but the app wouldn't let me finish it" : "I couldn't do this job";
    const { error: ie } = await admin.from("job_issues").insert({ job_id: job.id, reporter_id: user.id, kind: "other", note: `${what}${text ? `: ${text}` : "."}`, released: false });
    if (ie) await logServerError("cant-finish: save note", ie, { jobId: job.id, userId: user.id });   // it still shows under "Needs you"
    await touchDriver(user.id);
    if (ask) await pushTo([job.customer_id], { title: doneAsk(job), sticky: true,
      body: `Your driver says ${job.address || "your property"} is done. Tap to confirm or report a problem. No answer in ${AUTO_CHARGE_H} hours and it's charged.`,
      tag: `confirm-${job.id}`, url: `/?confirm=${job.id}` }, { ttl: 7200, urgency: "high" });
    if (!isDone) await pushTo([job.customer_id], { title: "Your driver ran into a problem", body: "DRIFT is looking at it now. You haven't been charged.", tag: `job-${job.id}`, url: `/?job=${job.id}` }, { ttl: 6 * 3600 });
    await pushTo(await ownerIds(), { title: isDone ? "Driver couldn't finish in the app" : "Driver couldn't do a job", body: `${job.address || "A job"}${text ? `: ${text}` : ""}. Tap to settle it.`, tag: `handoff-${job.id}`, url: "/?admin=1" });
    return { job: got };
  },

  // Driver: "Plowing tomorrow?" the evening before snow. With no answer it just says whether to ask.
  async "storm-checkin"(user, { answer, alertsOn }) {
    const me = await getProfile(user.id);
    if (!me?.is_driver || me.suspended) return { ask: false };
    if (PREVIEW) return { ask: true, inches: 5, answer: answer || null, sample: true };   // a sample to look at, never saved
    const s = await askedFor();
    if (!s) return { ask: false };
    if (answer == null) {
      const { data } = await admin.from("storm_checkins").select("answer").eq("day", s.day).eq("driver_id", user.id).maybeSingle();
      return { ask: true, inches: s.inches, answer: data?.answer || null };
    }
    if (!["yes", "maybe", "out"].includes(answer)) throw new HttpError(400, "Pick Yes, Maybe or Out");
    const { error } = await admin.from("storm_checkins").upsert({ day: s.day, driver_id: user.id, answer, alerts_on: !!alertsOn, answered_at: new Date().toISOString() });
    if (error) throw new HttpError(500, error.message);
    return { ask: true, inches: s.inches, answer };
  },

  // Driver: "I'm still here" (resets the idle timer).
  async "stay-online"(user) {
    await touchDriver(user.id, { idle_warned_at: null });
    return { ok: true };
  },

  // Owner: settle a disputed job — "charge" (it was done: charge + pay the driver)
  // or "release" (it wasn't: release the card hold, nobody is charged).
  async "resolve-dispute"(user, { jobId, outcome }) {
    if (!(await ownerIds()).includes(user.id)) throw new HttpError(403, "Owners only");
    const job = await getJob(jobId);
    if (!(job.disputed_at || job.quote?.handoff) || !ACTIVE.includes(job.status)) throw new HttpError(409, "This job isn't waiting on a decision");
    if (outcome === "charge") {
      const done = await finishJob({ ...job, disputed_at: null }, "owner", {}, { allowDisputed: true });
      if (!done) throw new HttpError(409, "This job was already settled");
      await pushTo([job.customer_id], { title: "Your booking was reviewed", body: `DRIFT confirmed ${job.address || "the job"} was done, so it was charged.`, tag: `job-${job.id}`, url: `/?job=${job.id}` });
      if (job.driver_id) await pushTo([job.driver_id], { title: "Job reviewed: you're paid", body: `${job.address || "Your job"} was confirmed done.`, tag: `job-${job.id}` });
      return { job: done };
    }
    if (outcome === "release") {
      const done = await voidJob(job, job.quote?.handoff && !job.disputed_at ? "Driver couldn't finish it" : "Customer reported it wasn't done");
      if (job.driver_id) await pushTo([job.driver_id], { title: "Job reviewed: not charged", body: `${job.address || "The job"} was closed without a charge after review.`, tag: `job-${job.id}` });
      return { job: done };
    }
    throw new HttpError(400, "Pick charge or release");
  },

  // Owner: take the driver off a job (hurt, broke down, can't be reached) and put it back up for
  // everyone, even if they already started. The card hold stays, nobody is charged, and it
  // doesn't count against the driver. driverId = who the owner saw on it, so an out-of-date
  // dashboard can't take off someone else.
  async unassign(user, { jobId, driverId, note }) {
    if (!(await ownerIds()).includes(user.id)) throw new HttpError(403, "Owners only");
    const job = await getJob(jobId), now = Date.now(), at = new Date(now).toISOString(), was = job.driver_id;
    const live = ACTIVE.includes(job.status);
    if (!live && job.status !== "scheduled") throw new HttpError(409, job.status === "requested" ? "This job is already open to drivers" : "This job is already closed");
    if (!was) throw new HttpError(409, "No driver is on this job");
    if (driverId && driverId !== was) throw new HttpError(409, "A different driver has this job now. Refresh and look again.");
    if (job.completed_by) throw new HttpError(409, "This job is being finished right now");
    if (job.disputed_at) throw new HttpError(409, "The customer reported this job. Settle it under Needs you first.");
    if (job.quote?.handoff?.done) throw new HttpError(409, "The driver says this one is done. Settle it under Needs you first.");
    if (!["authorized", "not_required"].includes(job.payment_status)) throw new HttpError(409, "The card isn't held on this job, so drivers couldn't take it. Cancel it and have the customer book again.");
    const sched = backOnSchedule(job, now);
    if (!sched && openUntil(job) <= now + H) throw new HttpError(409, "This was booked almost a week ago, so the card hold is running out. Cancel it and have the customer book again.");
    const { handoff, ...quote } = job.quote || {};
    const patch = { driver_id: null, accepted_at: null, claimed_at: null, checked_in_at: null, reminders_sent: 0, released_at: at,
      arrived_at: null, arrived_lat: null, arrived_lng: null, confirm_asked_at: null, preferred_driver_ids: null, exclusive_until: null, announced_at: null,
      photos: { before: [], after: [] }, quote,   // the next driver takes their own photos
      ...reopenFields(job, now) };
    const { data: got, error } = await admin.from("jobs").update(patch).eq("id", job.id).eq("driver_id", was).eq("status", job.status)
      .is("completed_by", null).is("disputed_at", null).select().maybeSingle();
    if (error) throw new HttpError(500, error.message);
    if (!got) throw new HttpError(409, "This job just changed. Refresh and look again.");

    // The job is open again. Everything below is best effort and can't undo that.
    const quietly = async (what, fn) => { try { return await fn(); } catch (e) { await logServerError(`unassign: ${what}`, e, { jobId: job.id, userId: was }); return null; } };
    // Keep the first driver's photos, but renamed so they never count as the next driver's proof.
    await quietly("set photos aside", () => photosAside(job.id));
    // Off the job = offline too (unless they have another one going), so it doesn't ring them again.
    const offline = live && await quietly("go offline", async () => {
      const { count, error: ce } = await admin.from("jobs").select("id", { count: "exact", head: true }).eq("driver_id", was).in("status", ACTIVE);
      if (ce || count) return false;
      const { data } = await admin.from("profiles").update({ is_online: false }).eq("id", was).eq("is_online", true).select("id");
      return !!data?.length;
    });
    const text = String(note || "").trim().slice(0, 200);
    await quietly("keep a record", async () => {
      const { error: ie } = await admin.from("job_issues").insert({ job_id: job.id, reporter_id: user.id, kind: "other", released: true, status: "resolved", resolved_at: at,
        note: `Owner took ${(await getProfile(was))?.name || "the driver"} off this job${job.status === "plowing" ? " after they started" : ""}${text ? `: ${text}` : "."}` });
      if (ie) throw new Error(ie.message);
    });
    await pushTo([was], { title: "You're off this job", body: `DRIFT took ${job.address || "a job"} off your list. You don't need to finish it, and it doesn't count against you.${offline ? " You're offline until you turn it back on." : ""}`,
      tag: `job-${job.id}`, url: "/?go=drive" });
    await pushTo([job.customer_id], { title: "Finding you a new driver", body: `Your driver can't ${job.status === "plowing" ? "finish" : "make it"}, so your ${sched ? `${fmtWindow(job.scheduled_for, job.window_end)} ` : ""}${thing(job)} is back open to every driver nearby. You haven't been charged.`,
      tag: `job-${job.id}`, url: `/?job=${job.id}` });
    const told = await announceReopened(got, was);
    return { job: got, scheduled: sched, offline: !!offline, told: told || 0 };
  },

  // Owner: release a payout that was held (e.g. finished without photos).
  async "release-payout"(user, { jobId }) {
    if (!(await ownerIds()).includes(user.id)) throw new HttpError(403, "Owners only");
    const job = await getJob(jobId);
    if (job.payout_status !== "held") throw new HttpError(409, "This payout isn't on hold");
    if (job.transfer_id) throw new HttpError(409, "This driver was already paid for this job");
    const done = await settleDriver(await updateJob(job.id, { payout_hold_reason: null }), job.driver_id);
    return { job: done };
  },

  // ---------- 4. tip: charge the saved card, 100% to the driver ----------
  async tip(user, { jobId, amount }) {
    const job = await getJob(jobId);
    if (job.customer_id !== user.id) throw new HttpError(403, "Not your job");
    if (job.status !== "completed") throw new HttpError(409, "You can tip once the job is done");
    if (job.tip_payment_intent_id) throw new HttpError(409, "You already tipped on this job");
    const dollars = Math.round(Number(amount));
    if (!(dollars >= 1 && dollars <= 200)) throw new HttpError(400, "Tips can be $1 to $200");
    if (!job.payment_method_id) throw new HttpError(409, "No saved card on this job");

    const profile = await getProfile(user.id);
    const pi = await stripe.paymentIntents.create({
      amount: dollars * 100,
      currency: "usd",
      customer: profile.stripe_customer_id,
      payment_method: job.payment_method_id,
      off_session: true,
      confirm: true,
      description: "DRIFT tip — 100% to your driver",
      transfer_group: `job_${job.id}`,
      metadata: { job_id: job.id, kind: "tip" },
    }, { idempotencyKey: `tip-${job.id}` });

    let patch = { tip: dollars, tip_payment_intent_id: pi.id };
    const driver = payeeOf(job) ? await getProfile(payeeOf(job)) : null;   // a crew driver's tip goes to their company
    if (pi.status === "succeeded" && driver?.stripe_account_id && driver.payouts_ready) {
      const t = await stripe.transfers.create({
        amount: dollars * 100, currency: "usd", destination: driver.stripe_account_id,
        source_transaction: pi.latest_charge, transfer_group: `job_${job.id}`,
        metadata: { job_id: job.id, kind: "tip" },
      }, { idempotencyKey: `tip-transfer-${job.id}` });
      patch.tip_transfer_id = t.id;
    }
    let done = await updateJob(job.id, patch);
    // The driver was already paid out by hand (Venmo etc.) for this job: flag the tip so it
    // shows as owed in the owner's Payouts instead of getting lost.
    if (done.payout_status === "paid" && !done.tip_transfer_id) done = await updateJob(job.id, { payout_hold_reason: LATE_TIP });
    return { job: done, status: pi.status };
  },

  // ---------- 4b. customer's saved cards (Account → Payment methods) ----------
  async cards(user) {
    const profile = await getProfile(user.id);
    if (!profile?.stripe_customer_id) return { cards: [], defaultId: null };
    const [list, cust] = await Promise.all([
      stripe.customers.listPaymentMethods(profile.stripe_customer_id, { type: "card", limit: 20 }),
      stripe.customers.retrieve(profile.stripe_customer_id),
    ]);
    const defaultId = cust?.invoice_settings?.default_payment_method || null;
    return {
      defaultId,
      cards: list.data.map((pm) => ({ id: pm.id, brand: pm.card?.brand, last4: pm.card?.last4,
        expMonth: pm.card?.exp_month, expYear: pm.card?.exp_year, isDefault: pm.id === defaultId })),
    };
  },
  // Start adding a card (SetupIntent) — the card form saves it without charging.
  async "card-setup"(user) {
    const customerId = await ensureCustomer(user);
    const si = await stripe.setupIntents.create({
      customer: customerId, usage: "off_session", payment_method_types: ["card"],
      metadata: { user_id: user.id },
    });
    return { clientSecret: si.client_secret };
  },
  async "card-default"(user, { pm }) {
    const customerId = await ownCard(user, pm);
    await stripe.customers.update(customerId, { invoice_settings: { default_payment_method: pm } });
    return { ok: true };
  },
  async "card-remove"(user, { pm }) {
    await ownCard(user, pm);
    const { data: busy } = await admin.from("jobs").select("id")
      .eq("customer_id", user.id).eq("payment_method_id", pm)
      .in("status", ["requested", "accepted", "enroute", "plowing"]).limit(1);
    if (busy?.length) throw new HttpError(409, "This card is holding an active job. Remove it after the job is done.");
    await stripe.paymentMethods.detach(pm);
    return { ok: true };
  },

  // ---------- scheduled plows: driver routes ----------
  // Put a scheduled job on your route. Also takes over a job whose driver missed check-in.
  async "sched-claim"(user, { jobId, plowOnly }) {
    const me = await getProfile(user.id);
    if (!me?.is_driver || me.suspended) throw new HttpError(403, "Only active drivers can take jobs");
    const no = crewStop(await crewOf(user.id));
    if (no) throw new HttpError(403, no);
    const job = await getJob(jobId);
    const now = Date.now(), start = new Date(job.scheduled_for).getTime();
    if (job.status !== "scheduled" || new Date(job.window_end).getTime() <= now) throw new HttpError(409, "This job isn't open anymore");
    if (!["authorized", "not_required"].includes(job.payment_status)) throw new HttpError(409, "This job isn't ready yet");
    if (job.customer_id === user.id) throw new HttpError(409, "That's your own job");
    if (job.driver_id === user.id) return { job, already: true };
    if (isHandCrew(me.tools)) {
      if (!canDo(me.tools, job.job_type, job.tool)) throw new HttpError(403, "This one needs a plow truck");
      if (!(await approvedHandCrew([user.id])).has(user.id)) throw new HttpError(403, "You can take jobs once DRIFT approves your license");
    }
    const noShow = job.driver_id && !job.checked_in_at && now >= start - CHECKIN_DEADLINE_MIN * MIN;
    if (job.driver_id && !noShow) throw new HttpError(409, "Another driver already has this one");
    const { count } = await admin.from("jobs").select("id", { count: "exact", head: true })
      .eq("driver_id", user.id).eq("status", "scheduled").gt("window_end", new Date().toISOString());
    if ((count || 0) >= MAX_ROUTE) throw new HttpError(409, `Your route is full (${MAX_ROUTE} jobs)`);
    // Claiming within 2 hours of the window counts as checking in.
    const patch = { driver_id: user.id, claimed_at: new Date().toISOString(), reminders_sent: 0,
      checked_in_at: now >= start - 2 * H ? new Date().toISOString() : null };
    if (plowOnly) {
      const taken = await splitExtras(job, patch);
      if (!taken) throw new HttpError(409, "This job just changed. Open it again to see what's left.");
      if (noShow) await recordBackout(job, job.driver_id, true, "no_checkin");
      await pushTo([job.customer_id], { title: `${(me.name || "A driver").split(" ")[0]} will plow ${fmtWindow(job.scheduled_for, job.window_end)}`,
        body: "Your scheduled plow has a driver. Tap to see who's coming.", tag: `job-${job.id}`, url: `/?job=${job.id}` });
      return { job: taken };
    }
    let q = admin.from("jobs").update(patch).eq("id", job.id).eq("status", "scheduled").eq("offer", job.offer);
    q = job.driver_id ? q.eq("driver_id", job.driver_id).is("checked_in_at", null) : q.is("driver_id", null);
    const { data: got } = await q.select().maybeSingle();
    if (!got) throw new HttpError(409, "Another driver just took this one");
    if (noShow) await recordBackout(job, job.driver_id, true, "no_checkin");
    const first = (me.name || "A driver").split(" ")[0];
    await pushTo([job.customer_id], { title: `${first} will ${job.job_type === "driveway" ? "plow" : "come"} ${fmtWindow(job.scheduled_for, job.window_end)}`,
      body: `Your scheduled ${thing(job)} has a driver. We'll let you know when they're on the way.`, tag: `job-${job.id}`, url: `/?job=${job.id}` });
    return { job: got };
  },

  // Drop a scheduled job. Free until 3 hours before the window; later counts as a late cancel.
  async "sched-backout"(user, { jobId }) {
    const job = await getJob(jobId);
    if (job.driver_id !== user.id || job.status !== "scheduled") throw new HttpError(409, "This job isn't on your route");
    const start = new Date(job.scheduled_for).getTime();
    const late = Date.now() > start - FREE_BACKOUT_HOURS * H;
    const { data: got } = await admin.from("jobs").update({ driver_id: null, claimed_at: null, checked_in_at: null,
      reminders_sent: 0, released_at: new Date().toISOString(), announced_all_at: null })
      .eq("id", job.id).eq("driver_id", user.id).eq("status", "scheduled").select().maybeSingle();
    if (!got) throw new HttpError(409, "This job isn't on your route");
    await recordBackout(job, user.id, late, "backed_out");
    await pushTo([job.customer_id], { title: "Finding you a new driver",
      body: `Your ${fmtWindow(job.scheduled_for, job.window_end)} driver had to cancel. Your ${thing(job)} is back open to every driver.`,
      tag: `job-${job.id}`, url: `/?job=${job.id}` });
    // Dropped late: every driver hears about it, online or not, and so do you.
    if (Date.now() >= start - 2 * H) {
      await announceOpenScheduled(got, "the driver had to cancel", { online: false, not: user.id });
      try {
        await pushTo(await ownerIds(), { title: "Driver dropped a job last minute", body: `${job.address || "A job"} · ${fmtWindow(job.scheduled_for, job.window_end)} needs a new driver.`, tag: `drop-${job.id}`, url: "/?admin=1" });
      } catch { /* best effort */ }
    } else await announceScheduled(got);
    return { job: got, late };
  },

  // "I'm on it" — confirms every scheduled job on today's route (within the next 12 hours).
  async "sched-checkin"(user) {
    const until = new Date(Date.now() + 12 * H).toISOString();
    const { data: rows } = await admin.from("jobs").update({ checked_in_at: new Date().toISOString() })
      .eq("driver_id", user.id).eq("status", "scheduled").is("checked_in_at", null)
      .lte("scheduled_for", until).gt("window_end", new Date().toISOString()).select();
    const me = await getProfile(user.id);
    const first = (me?.name || "Your driver").split(" ")[0];
    for (const j of rows || []) {
      await pushTo([j.customer_id], { title: `${first} is confirmed for ${fmtWindow(j.scheduled_for, j.window_end)}`,
        body: "Your driver checked in for today's route.", tag: `job-${j.id}`, url: `/?job=${j.id}` });
    }
    return { checkedIn: (rows || []).length };
  },

  // Start a scheduled job (up to 90 min before its window) — it becomes a normal live job.
  async "sched-start"(user, { jobId }) {
    const job = await getJob(jobId);
    if (job.driver_id !== user.id || job.status !== "scheduled") throw new HttpError(409, "This job isn't on your route");
    if (Date.now() < new Date(job.scheduled_for).getTime() - 90 * MIN) throw new HttpError(409, `You can start this one after ${fmtTime(new Date(new Date(job.scheduled_for).getTime() - 90 * MIN).toISOString())}`);
    const { count } = await admin.from("jobs").select("id", { count: "exact", head: true })
      .eq("driver_id", user.id).in("status", ["accepted", "enroute", "plowing"]);
    if ((count || 0) >= 3) throw new HttpError(409, "Finish a job first — you have 3 going");
    const got = await updateJob(job.id, { status: "accepted", accepted_at: new Date().toISOString(),
      checked_in_at: job.checked_in_at || new Date().toISOString() });
    return { job: got };
  },

  // Backup for the cron: any signed-in app can nudge the scheduler (at most every 90 seconds).
  async tick() { return await throttledTick(); },

  // A snowblower / shovel driver just sent in their license: tell the owner it's ready to check.
  async "crew-signup"(user) {
    const me = await getProfile(user.id);
    if (!me?.is_driver || me.suspended || !isHandCrew(me.tools)) return { sent: 0 };
    const { data } = await admin.from("driver_documents").select("kind, status, uploaded_at").eq("user_id", user.id)
      .order("uploaded_at", { ascending: false });
    const lic = (data || []).find((d) => d.kind === "license");
    if (handCrewReady(data || []) || lic?.status !== "pending" || Date.now() - new Date(lic.uploaded_at).getTime() > H) return { sent: 0 };
    return { sent: await pushTo(await ownerIds(), { title: "License to approve", body: `${me.name || "Someone new"} signed up to earn with a ${handLabel(me.tools).toLowerCase()}.`,
      tag: `crew-${user.id}`, url: "/?admin=1" }, { ttl: 24 * 3600 }) };
  },

  // ---------- drivers: look at open jobs before finishing setup ----------
  // Any signed-in user. Approximate spots only (rounded ~half a mile), no address
  // or customer — enough to see what the work pays, not who it's for.
  async "preview-jobs"() {
    const now = new Date().toISOString();
    const { data } = await admin.from("jobs")
      .select("id, status, job_type, lat, lng, driver_pay, quote, scheduled_for, window_end, expires_at, payment_status, driver_id" + ((await testMode()).ready ? ", is_test" : ""))
      .in("status", ["requested", "scheduled"]).in("payment_status", ["authorized", "not_required"])
      .order("created_at", { ascending: false }).limit(60);
    const rows = (data || []).filter((j) => !j.is_test).filter((j) => j.status === "requested" ? !j.driver_id && j.expires_at > now : !j.driver_id && j.window_end > now);
    const r2 = (v) => (v == null ? null : Math.round(v * 100) / 100);
    return {
      jobs: rows.map((j) => ({ id: j.id, kind: j.job_type || "driveway", lat: r2(j.lat), lng: r2(j.lng),
        pay: Math.round(Number(j.driver_pay || 0)), sqft: j.quote?.sqft || null, depth: j.quote?.depthLabel || null,
        scheduledFor: j.status === "scheduled" ? j.scheduled_for : null })),
      market: await marketStats(),
    };
  },

  // ---------- a problem on a job (driver or customer) ----------
  // kinds: blocked (car/object in the way), no_access (can't reach it), damage, unsafe, other
  // release: the driver gives the job back so another driver can take it (only before plowing starts).
  async "report-issue"(user, { jobId, kind, note, release }) {
    const KINDS = { blocked: "Something's in the way", no_access: "Can't get to the property", damage: "Damage happened", unsafe: "Unsafe conditions", other: "A problem" };
    if (!KINDS[kind]) throw new HttpError(400, "Pick what's wrong");
    const job = await getJob(jobId);
    const isDriver = job.driver_id === user.id, isCustomer = job.customer_id === user.id;
    if (!isDriver && !isCustomer) throw new HttpError(403, "Not your job");
    const text = String(note || "").trim().slice(0, 500);
    let released = false;
    if (release) {
      if (!isDriver) throw new HttpError(403, "Only the driver can give a job back");
      await releaseLiveJob(job, user.id);
      released = true;
    }
    const { data: issue, error } = await admin.from("job_issues")
      .insert({ job_id: job.id, reporter_id: user.id, kind, note: text || null, released }).select().single();
    if (error) throw new HttpError(500, error.message);
    // Put it in the job's chat so the other person sees it right away.
    const who = isDriver ? "Driver" : "Customer";
    await admin.from("messages").insert({ job_id: job.id, sender_id: user.id,
      body: `⚠ ${KINDS[kind]}${text ? ` — ${text}` : ""}${released ? " (I can't finish this one — DRIFT is finding you another driver.)" : ""}` });
    const other = isDriver ? job.customer_id : job.driver_id;
    if (other && !released) await pushTo([other], { title: `${who} reported: ${KINDS[kind]}`, body: text || "Open DRIFT to see the message.",
      tag: `job-${job.id}`, url: `/?job=${job.id}` });
    await pushTo(await ownerIds(), { title: `Problem on a job · ${KINDS[kind]}`, body: `${who}${job.address ? " at " + job.address : ""}${text ? ": " + text : ""}${released ? " · job given back" : ""}`,
      tag: `issue-${issue.id}`, url: "/?admin=1" }, { urgency: "normal" });
    return { issue, released };
  },


  // ---------- 5. driver payouts (Stripe Connect, Accounts v2) ----------
  // Creates the driver's Stripe account once, then returns a short-lived
  // session for the embedded onboarding form inside the app.
  // entityType: "individual" (paid as yourself, SSN) or "company" (a business —
  // paid to the business bank account under its EIN; Stripe sends the 1099 to
  // the business). Only used the first time, when the Stripe account is created.
  async "connect-session"(user, body = {}) {
    const profile = await getProfile(user.id);
    if (!profile?.is_driver) throw new HttpError(403, "Finish driver setup first");
    let accountId = profile.stripe_account_id;
    if (!accountId) {
      const entity = body.entityType === "company" ? "company" : "individual";
      const businessName = entity === "company" ? String(body.businessName || "").trim().slice(0, 80) : "";
      const acct = await stripe.v2.core.accounts.create({
        contact_email: user.email,
        display_name: businessName || profile.name || user.email,
        dashboard: "express",
        identity: { country: "us", entity_type: entity }, // Stripe's form collects the legal name + EIN for businesses
        configuration: {
          recipient: { capabilities: { stripe_balance: { stripe_transfers: { requested: true } } } },
        },
        defaults: {
          currency: "usd",
          responsibilities: { fees_collector: "application", losses_collector: "application" },
        },
        metadata: { driver_id: user.id, paid_as: entity },
        include: ["configuration.recipient"],
      }, { idempotencyKey: `acct-${user.id}-${entity}` });
      accountId = acct.id;
      await updateProfile(user.id, { stripe_account_id: accountId });
    }
    const session = await stripe.accountSessions.create({
      account: accountId,
      components: {
        account_onboarding: { enabled: true, features: { external_account_collection: true } },
        notification_banner: { enabled: true, features: { external_account_collection: true } },
        payouts: { enabled: true, features: { instant_payouts: false, standard_payouts: true, edit_payout_schedule: false, external_account_collection: true } },
      },
    });
    return { clientSecret: session.client_secret };
  },

  // Is the driver ready to be paid? Also pays out anything owed once they are.
  async "connect-status"(user) {
    const profile = await getProfile(user.id);
    const owedTotal = async () => {
      const { data } = await (await paidTo(admin.from("jobs").select("driver_pay"), user.id)).q.eq("payout_status", "owed");
      const { data: tips } = await (await paidTo(admin.from("jobs").select("tip"), user.id)).q.not("tip_payment_intent_id", "is", null).is("tip_transfer_id", null);
      return (data || []).reduce((s, j) => s + Number(j.driver_pay || 0), 0)
        + (tips || []).reduce((s, j) => s + Number(j.tip || 0), 0);
    };
    if (!profile?.stripe_account_id) return { hasAccount: false, ready: false, due: [], owed: await owedTotal(), paidNow: 0 };
    const { ready, due } = await driverPayoutsReady(profile.stripe_account_id);
    if (ready !== profile.payouts_ready) await updateProfile(user.id, { payouts_ready: ready });
    let paidNow = 0;
    if (ready) paidNow = await payOwedJobs(user.id, profile.stripe_account_id);
    return { hasAccount: true, ready, due, owed: await owedTotal(), paidNow };
  },

  // Link into the driver's Stripe Express dashboard (payout history, tax forms).
  async "connect-dashboard"(user) {
    const profile = await getProfile(user.id);
    if (!profile?.stripe_account_id) throw new HttpError(409, "Set up payouts first");
    const link = await stripe.accounts.createLoginLink(profile.stripe_account_id);
    return { url: link.url };
  },
};

// ---------------- helpers ----------------
async function ensureCustomer(user) {
  const profile = await getProfile(user.id);
  if (profile?.stripe_customer_id) return profile.stripe_customer_id;
  const c = await stripe.customers.create({
    email: user.email || undefined,
    name: profile?.name || undefined,
    metadata: { user_id: user.id },
  }, { idempotencyKey: `cust-${user.id}` });
  await updateProfile(user.id, { stripe_customer_id: c.id });
  return c.id;
}

// Hold a saved card for a new booking, with no card form. Returns { authorized, job }, or
// { needsCard, reason } with nothing held (reason: "price" | "card" | "check").
async function holdSavedCard(user, job, pm, expect) {
  if (job.payment_intent_id) return { needsCard: true, reason: "card" };        // the card form is already in use
  if (cents(job.price) !== cents(Number(expect))) return { needsCard: true, reason: "price" };
  const customerId = await ownCard(user, pm);
  const drop = async (id) => { if (id) { try { await stripe.paymentIntents.cancel(id); } catch { /* nothing held */ } } };
  let pi;
  try {
    pi = await stripe.paymentIntents.create({
      amount: cents(job.price), currency: "usd", customer: customerId, payment_method: pm,
      capture_method: "manual", confirm: true, setup_future_usage: "off_session", payment_method_types: ["card"],
      description: `DRIFT snow removal — ${job.address || "job"}`, transfer_group: `job_${job.id}`,
      metadata: { job_id: job.id, customer_id: user.id, kind: "job" },
    }, { idempotencyKey: `hold-saved-${job.id}-${pm}` });
  } catch (e) {
    if (e.type !== "StripeCardError") throw e;
    await drop((e.payment_intent || e.raw?.payment_intent)?.id);
    return { needsCard: true, reason: "card" };
  }
  if (pi.status !== "requires_capture") { await drop(pi.id); return { needsCard: true, reason: "check" }; }
  // Only if it's still waiting for a card: they may have cancelled a second ago.
  const { data: saved, error } = await admin.from("jobs").update({ payment_intent_id: pi.id })
    .eq("id", job.id).in("status", OPEN).eq("payment_status", "pending").is("payment_intent_id", null).select().maybeSingle();
  if (!saved) {
    const cur = await getJob(job.id);
    if (cur.payment_intent_id === pi.id) {   // the same tap arrived twice
      return cur.payment_status === "authorized" ? { alreadyAuthorized: true, job: cur } : await markAuthorized(cur, pi);
    }
    await drop(pi.id);
    throw new HttpError(error ? 500 : 409, error ? error.message : "This offer is no longer open");
  }
  return await markAuthorized(saved, pi);
}

// Lets the card form show (and remove) the customer's saved cards.
async function savedCardsSession(customerId) {
  if (!customerId) return null;
  try {
    const cs = await stripe.customerSessions.create({
      customer: customerId,
      components: { payment_element: { enabled: true, features: {
        payment_method_redisplay: "enabled",
        payment_method_remove: "enabled",
        payment_method_allow_redisplay_filters: ["always", "limited", "unspecified"],
      } } },
    });
    return cs.client_secret;
  } catch (e) {
    console.error("[pay:hold] customer session", e.message);
    return null; // the form still works, just without saved cards
  }
}

// The card must belong to the signed-in customer.
async function ownCard(user, pmId) {
  const profile = await getProfile(user.id);
  if (!pmId || !profile?.stripe_customer_id) throw new HttpError(404, "Card not found");
  const pm = await stripe.paymentMethods.retrieve(pmId);
  if (pm.customer !== profile.stripe_customer_id) throw new HttpError(403, "Not your card");
  return profile.stripe_customer_id;
}

async function tellAccepted(job, driver) {
  const first = (driver?.name || "").trim().split(/\s+/)[0] || "A driver";
  return await pushTo([job.customer_id], { title: `${first} took your ${job.job_type === "driveway" ? "plow" : (JOB_KIND[job.job_type] || "job").toLowerCase()}`,
    body: "Tap to see who's coming and send them a message.", tag: `job-${job.id}`, url: `/?job=${job.id}` });
}

// Swap a job's card hold for one of a different size (raised offer, added extras). The caller
// saves `fields`, then cancels oldPi (or cancels newPi if the job changed in the meantime).
async function rehold(job, price, key, declinedMsg) {
  if (job.payment_status !== "authorized" || !job.payment_intent_id) return { newPi: null, oldPi: null, fields: {} };
  if (!stripe) throw new HttpError(503, "Payments aren't set up on the server yet");
  const oldPi = await stripe.paymentIntents.retrieve(job.payment_intent_id), declined = new HttpError(402, declinedMsg);
  const pm = job.payment_method_id || (typeof oldPi.payment_method === "string" ? oldPi.payment_method : oldPi.payment_method?.id);
  if (!pm || !oldPi.customer) throw declined;
  let newPi;
  try {
    newPi = await stripe.paymentIntents.create({
      amount: cents(price), currency: "usd", customer: oldPi.customer, payment_method: pm,
      capture_method: "manual", confirm: true, off_session: true, payment_method_types: ["card"],
      description: oldPi.description || `DRIFT snow removal — ${job.address || "job"}`, transfer_group: `job_${job.id}`,
      metadata: { job_id: job.id, customer_id: job.customer_id, kind: "job" },
    }, { idempotencyKey: `${key}-${Math.floor(Date.now() / 60e3)}` });
  } catch { throw declined; }
  if (newPi.status !== "requires_capture") { try { await stripe.paymentIntents.cancel(newPi.id); } catch { /* ignore */ } throw declined; }
  return { newPi, oldPi, fields: { payment_intent_id: newPi.id, payment_method_id: pm } };
}

// The plow's side of a split: its own money, no extras left on it.
const plowPatch = (job, plow, quote = {}) => ({ offer: plow.offer, discount: plow.discount, price: plow.price, driver_pay: plow.driverPay, platform_fee: plow.platformFee,
  quote: { ...(job.quote || {}), extras: [], plowOffer: plow.offer, offer: plow.offer, baseAmount: plow.offer, discount: plow.discount, riderTotal: plow.price, driverPay: plow.driverPay, ...quote } });

// Card hold for just the extras, on the card the customer booked with.
async function holdExtra(plowJob, rest, id) {
  const held = await stripe.paymentIntents.retrieve(plowJob.payment_intent_id);
  const pi = await stripe.paymentIntents.create({
    amount: cents(rest.price), currency: "usd", customer: held.customer,
    payment_method: plowJob.payment_method_id || (typeof held.payment_method === "string" ? held.payment_method : held.payment_method?.id),
    capture_method: "manual", confirm: true, off_session: true, payment_method_types: ["card"],
    description: `DRIFT ${EXTRA_JOB[rest.main.type].label.toLowerCase()} — ${plowJob.address || "job"}`, transfer_group: `job_${id}`,
    metadata: { job_id: id, customer_id: plowJob.customer_id, kind: "job" },
  }, { idempotencyKey: `extra-${id}` });
  if (pi.status !== "requires_capture") { try { await stripe.paymentIntents.cancel(pi.id); } catch { /* nothing held */ } throw new HttpError(402, `Hold is ${pi.status}`); }
  return pi;
}

// The extras as their own job. It only carries what a shoveler needs: the areas to shovel, the
// hazards and the shoveling picture, never the plow map. No added fees.
async function insertExtra(plowJob, rest, id, fields = {}) {
  const { main, more } = rest, kind = EXTRA_JOB[main.type], q = plowJob.quote || {}, site = plowJob.site || {}, shovel = main.type === "shovel";
  const quote = { jobType: kind.jobType, sqft: main.sqft, salt: main.salt, depth: q.depth, depthLabel: q.depthLabel, depthMult: q.depthMult, extras: more,
    offer: rest.offer, baseAmount: rest.offer, calloutFee: 0, driftFee: 0, discount: rest.discount, promoCode: q.promoCode || null, promoPct: q.promoPct || 0,
    riderTotal: rest.price, driverPay: rest.driverPay, linked: [{ jobId: plowJob.id, type: "plow" }] };
  const { error } = await admin.from("jobs").insert({ id, customer_id: plowJob.customer_id, job_type: kind.jobType, tool: kind.tool, salt: main.salt,
    instructions: plowJob.instructions, quote, offer: rest.offer, ...(plowJob.is_test ? { is_test: true } : {}), address: plowJob.address, lat: plowJob.lat, lng: plowJob.lng, source: plowJob.source ?? null,
    site: { ...site, sqft: main.sqft, ...(shovel ? { zones: [], mapImg: site.shovelImg || null, features: (site.features || []).filter((f) => ["shovel", "hazard"].includes(f?.properties?.mode)) } : {}) },
    scheduled_for: plowJob.scheduled_for, window_end: plowJob.window_end, status: plowJob.scheduled_for ? "scheduled" : "requested" });
  if (error) throw new HttpError(500, error.message);
  // The database stamps the standard fees on every new job; this one has none.
  return await updateJob(id, { callout_fee: 0, drift_fee: 0, discount: rest.discount, price: rest.price, driver_pay: rest.driverPay, platform_fee: rest.platformFee, ...fields });
}

// A plow driver takes just the plow: the extras go out as one job for shovelers. claim = the
// driver fields. Returns the plow job, or null if the booking changed first.
async function splitExtras(job, claim) {
  const extras = readExtras(job.quote, job.offer);
  if (!extras.length || job.job_type !== "driveway") return null;
  const m = splitMoney({ offer: job.offer, discount: job.discount, callout: job.callout_fee ?? 10, fee: job.drift_fee ?? 5 }, extras);
  let q = admin.from("jobs").update({ ...claim, ...plowPatch(job, m.plow) })
    .eq("id", job.id).eq("status", job.status).eq("offer", job.offer).eq("payment_status", job.payment_status);
  q = job.driver_id ? q.eq("driver_id", job.driver_id).is("checked_in_at", null) : q.is("driver_id", null);
  const { data: updated } = await q.select().maybeSingle();
  if (!updated) return null;
  const names = extras.map((k) => extraLabel(k)).join(" and ").toLowerCase(), types = extras.map((x) => x.type), id = randomUUID();
  let ok = false, pi = null;
  try {
    if (job.payment_status === "authorized") pi = await holdExtra(updated, m.rest, id);
    let kid = await insertExtra(updated, m.rest, id, pi ? { payment_intent_id: pi.id } : { payment_status: "not_required" });
    if (pi) kid = (await markAuthorized(kid, pi)).job;
    else await (kid.status === "scheduled" ? announceScheduled(kid) : announceJob(kid));
    ok = true;
  } catch (e) {
    if (pi) { try { await stripe.paymentIntents.cancel(pi.id); } catch { /* nothing held */ } }
    await admin.from("jobs").update({ status: "cancelled", payment_status: "canceled" }).eq("id", id);
    await logServerError("split: post extras", e, { jobId: job.id });
  }
  await pushTo([job.customer_id], ok
    ? { title: `Finding someone for your ${names}`, body: "Your plow driver is only doing the plow, so the rest went out as its own request. Your total didn't change.", tag: `split-${job.id}`, url: "/" }
    : { title: `Your ${names} wasn't booked`, body: "Your plow is still on. Your card didn't approve the separate request, so you won't be charged for that part. Open DRIFT to book it again.", tag: `split-${job.id}`, url: "/" });
  const cur = await getJob(job.id);
  return await updateJob(job.id, { quote: { ...(cur.quote || {}), linked: ok ? [...(cur.quote?.linked || []), { jobId: id, type: m.rest.main.type, types }] : cur.quote?.linked || [], dropped: ok ? [] : types } });
}

// Plows nobody took in 30 minutes: tell shovelers they can take the shoveling / dig-out.
async function partsTick(now) {
  const { data } = await admin.from("jobs").select("*").eq("job_type", "driveway").in("status", ["requested", "scheduled"]).is("driver_id", null)
    .in("payment_status", ["authorized", "not_required"]).not("quote->extras", "is", null).order("created_at", { ascending: true }).limit(200);
  let told = 0;
  const test = await testMode();
  for (const j of data || []) {
    const extras = readExtras(j.quote, j.offer);
    if (!extras.length || j.quote.partsAt || now < partsOpenAt(j.created_at, j.quote) || new Date(j.window_end || j.expires_at).getTime() <= now || (test.on && !j.is_test)) continue;
    const { data: got } = await admin.from("jobs").update({ quote: { ...j.quote, partsAt: new Date(now).toISOString() } }).eq("id", j.id).eq("offer", j.offer).is("driver_id", null).is("quote->>partsAt", null).select("id").maybeSingle();
    if (!got) continue;
    const { rest } = splitMoney({ offer: j.offer }, extras), kind = EXTRA_JOB[rest.main.type];
    const crew = (await driversFor({ ...j, job_type: kind.jobType, tool: kind.tool }, { online: false })).filter((d) => isHandCrew(d.tools) && (d.is_online || d.area_alerts !== false));
    await pushTo(crew.map((d) => d.id), { title: `${extras.map((x, i) => (i ? extraLabel(x).toLowerCase() : extraLabel(x))).join(" + ")} near you · $${rest.driverPay}`, body: `${j.scheduled_for ? fmtWindow(j.scheduled_for, j.window_end) : "Open now"}. Open DRIFT to take it.`,
      tag: `part-${j.id}`, url: j.status === "scheduled" ? "/?route=1" : `/?offer=${j.id}` }, { ttl: 1800 });
    told += 1;
  }
  return { partsOpened: told };
}

async function releaseHold(job) {
  if (!job.payment_intent_id) return;
  const pi = await stripe.paymentIntents.retrieve(job.payment_intent_id);
  if (["requires_payment_method", "requires_capture", "requires_confirmation", "requires_action"].includes(pi.status)) {
    await stripe.paymentIntents.cancel(pi.id, { cancellation_reason: "abandoned" },
      { idempotencyKey: `release-${job.id}` });
  }
}

// Capture the hold. If the hold lapsed (card holds last about 7 days), charge the
// saved card instead. Returns the payment fields to save on the job.
async function chargeForJob(job) {
  const amount = cents(job.price);
  try {
    let pi = await stripe.paymentIntents.retrieve(job.payment_intent_id);
    if (pi.status === "requires_capture") {
      // Extras that split off are charged on their own, so only take this job's share of the hold.
      pi = await stripe.paymentIntents.capture(pi.id, amount < pi.amount ? { amount_to_capture: amount } : {}, { idempotencyKey: `capture-${job.id}` });
    }
    if (pi.status === "succeeded") return { payment_status: "captured", charge_id: pi.latest_charge };
    throw new Error(`Payment is ${pi.status}`);
  } catch (first) {
    if (!job.payment_method_id) return { payment_status: "failed" };
    try {
      const profile = await getProfile(job.customer_id);
      const pi = await stripe.paymentIntents.create({
        amount, currency: "usd", customer: profile.stripe_customer_id,
        payment_method: job.payment_method_id, off_session: true, confirm: true,
        description: `DRIFT snow removal — ${job.address || "job"}`,
        transfer_group: `job_${job.id}`,
        metadata: { job_id: job.id, kind: "job_recharge" },
      }, { idempotencyKey: `recharge-${job.id}` });
      if (pi.status === "succeeded") {
        return { payment_status: "captured", payment_intent_id: pi.id, charge_id: pi.latest_charge };
      }
    } catch (second) {
      console.error("[pay:complete] re-charge failed", second.message);
      await logServerError("charge (re-try)", second, { jobId: job.id });
    }
    await logServerError("charge", first, { jobId: job.id });
    return { payment_status: "failed" };
  }
}

async function settleDriver(job, driverId) {
  driverId = payeeOf(job) || driverId;   // crew jobs pay the company
  if (job.transfer_id || job.payout_status === "paid") return job;   // already paid
  const driver = await getProfile(driverId);
  if (!driver?.stripe_account_id) return await updateJob(job.id, { payout_status: "owed" });
  let ready = driver.payouts_ready;
  if (!ready) {
    ({ ready } = await driverPayoutsReady(driver.stripe_account_id));
    if (ready) await updateProfile(driverId, { payouts_ready: true });
  }
  if (!ready) return await updateJob(job.id, { payout_status: "owed" });
  try {
    const t = await payDriverForJob(job, driver.stripe_account_id);
    return await updateJob(job.id, { payout_status: "paid", transfer_id: t.id });
  } catch (e) {
    console.error("[pay:complete] transfer failed", e.message);
    await logServerError("driver payout", e, { jobId: job.id, userId: driverId });
    return await updateJob(job.id, { payout_status: "owed" });
  }
}

// Finish a job (driver tapped Complete, customer confirmed, automatic charge, or
// a cancel after the driver arrived): charge the card, then pay the driver.
// No before/after photos and no customer confirmation = payout held for DRIFT to review.
// Only one path can finish a job: it's claimed first (completed_by set while still
// active and unclaimed), so a driver tap, customer confirm, cancel and the automatic
// charge can never both charge or pay. Returns null if someone else got there first.
async function finishJob(job, by, extra = {}, { allowDisputed = false } = {}) {
  let claim = admin.from("jobs").update({ completed_by: by }).eq("id", job.id).in("status", ACTIVE).is("completed_by", null);
  if (!allowDisputed) claim = claim.is("disputed_at", null);
  const { data: claimed } = await claim.select().maybeSingle();
  if (!claimed) return null;
  let patch = { status: by === "cancel" ? "cancelled" : "completed", ...extra };
  if (claimed.payment_status !== "not_required") patch = { ...patch, ...(await chargeForJob(claimed)) };
  let done = await updateJob(claimed.id, patch);
  if (done.payment_status === "captured" && done.driver_id && (done.payout_status || "none") === "none") {
    // Proof = the driver checked in at a pinned property and both photos are really on file.
    const files = await photosOnFile(done);
    const proof = hasPin(done) && done.arrived_at && files.before && files.after;
    if (proof || by === "customer" || by === "cancel" || by === "owner") done = await settleDriver(done, done.driver_id);
    else done = await updateJob(done.id, { payout_status: "held",
      payout_hold_reason: !hasPin(done) ? "Job had no map pin to check the location" : "Finished without before/after photos on file" });
  }
  return done;
}

// A new driver on a started job: the first one's photos stay on file but never count as the next one's proof.
async function photosAside(jobId) {
  const box = admin.storage.from("job-photos"), { data: files } = await box.list(jobId, { limit: 100 });
  for (const f of files || []) if (/^(before|after)-/.test(f.name || "")) await box.move(`${jobId}/${f.name}`, `${jobId}/earlier-${f.name}`);
}

// Close an active job with no charge: release the card hold.
async function voidJob(job, why) {
  if (stripe && job.payment_status === "authorized") await releaseHold(job);
  const done = await updateJob(job.id, { status: "cancelled", completed_by: "void", payout_hold_reason: why || null,
    payment_status: job.payment_status === "not_required" ? "not_required" : "canceled" });
  await pushTo([job.customer_id], { title: "You weren't charged", body: `${job.address || "Your booking"} was closed without a charge.`, tag: `job-${job.id}`, url: "/" });
  return done;
}

// The driver did something (accepted, checked in, finished): reset the idle timer.
async function touchDriver(driverId, extra = {}) {
  const now = new Date().toISOString();
  try { await admin.from("profiles").update({ active_at: now, last_seen_at: now, ...extra }).eq("id", driverId); } catch { /* best effort */ }
}

async function payOwedJobs(driverId, accountId) {
  const { data: jobs } = await (await paidTo(admin.from("jobs").select("*"), driverId)).q
    .eq("payout_status", "owed").eq("payment_status", "captured");
  let total = 0;
  for (const job of jobs || []) {
    try {
      const t = await payDriverForJob(job, accountId);
      await updateJob(job.id, { payout_status: "paid", transfer_id: t.id });
      total += Number(job.driver_pay || 0);
    } catch (e) {
      console.error("[pay:connect-status] owed payout failed", job.id, e.message);
    }
  }
  // Tips left before the driver finished payout setup.
  const { data: tipJobs } = await (await paidTo(admin.from("jobs").select("*"), driverId)).q.not("tip_payment_intent_id", "is", null).is("tip_transfer_id", null);
  for (const job of tipJobs || []) {
    try {
      const pi = await stripe.paymentIntents.retrieve(job.tip_payment_intent_id);
      if (pi.status !== "succeeded") continue;
      const t = await stripe.transfers.create({
        amount: cents(job.tip), currency: "usd", destination: accountId,
        source_transaction: pi.latest_charge, transfer_group: `job_${job.id}`,
        metadata: { job_id: job.id, kind: "tip" },
      }, { idempotencyKey: `tip-transfer-${job.id}` });
      await updateJob(job.id, { tip_transfer_id: t.id });
      total += Number(job.tip || 0);
    } catch (e) {
      console.error("[pay:connect-status] owed tip failed", job.id, e.message);
    }
  }
  return total;
}

// Runs the scheduler at most once every 90 seconds, no matter who asks.
// A driver gives back a live job (before plowing starts): it goes back to every
// driver and stays open; the customer's card hold stays in place.
// Used here and when the owner takes a driver off a job (unassign).
// A scheduled job with over an hour left goes back on the schedule. Anything else opens up right
// now as a normal job: left as "scheduled for" a time that's over, no timer would look after it.
const backOnSchedule = (job, now) => !!job.scheduled_for && new Date(job.window_end || 0).getTime() > now + H;
function reopenFields(job, now) {
  const at = new Date(now).toISOString();
  return backOnSchedule(job, now)
    ? { status: "scheduled", claimed_at: null, checked_in_at: null, reminders_sent: 0, released_at: at,
        announced_all_at: now >= new Date(job.scheduled_for).getTime() - OPEN_TO_ALL_MIN * MIN ? at : null }
    // no "raise your offer" nudges: they had a driver
    : { status: "requested", announced_all_at: null, scheduled_for: null, window_end: null, nudged_1_at: at, nudged_2_at: at,
        expires_at: new Date(Math.max(now + 20 * MIN, openUntil(job))).toISOString() };
}
// Tell every driver but the one who just left it.
async function announceReopened(job, not) {
  if (job.status !== "scheduled") return await announceJob(job, { not });
  return Date.now() >= new Date(job.scheduled_for).getTime() - 2 * H
    ? await announceOpenScheduled(job, "it needs a new driver", { online: false, not }) : await announceScheduled(job, { not });
}
async function releaseLiveJob(job, driverId) {
  if (!["accepted", "enroute"].includes(job.status)) throw new HttpError(409, job.status === "plowing" ? "You've already started — finish it or report the problem without giving it back" : "This job can't be given back");
  const { data: got } = await admin.from("jobs").update({ driver_id: null, accepted_at: null, announced_at: null, ...reopenFields(job, Date.now()),
    preferred_driver_ids: null, exclusive_until: null, arrived_at: null, arrived_lat: null, arrived_lng: null, confirm_asked_at: null })
    .eq("id", job.id).eq("driver_id", driverId).in("status", ["accepted", "enroute"]).select().maybeSingle();
  if (!got) throw new HttpError(409, "This job isn't yours anymore");
  await admin.from("driver_backouts").insert({ job_id: job.id, driver_id: driverId, late: false, reason: "released" });
  // Accept-then-bail watch: a one-off giveback is fine, but a driver who keeps
  // accepting (seeing the address) then dropping the job may be harvesting work
  // off-platform. After 3 live givebacks in 30 days, flag it so the owner's
  // dashboard surfaces them (late_cancels drives the "consider suspending" chip).
  try {
    const since = new Date(Date.now() - 30 * 24 * 60 * MIN).toISOString();
    const { count } = await admin.from("driver_backouts")
      .select("job_id", { count: "exact", head: true })
      .eq("driver_id", driverId).eq("reason", "released").gte("created_at", since);
    if ((count || 0) >= 3) {
      const { data: p } = await admin.from("profiles").select("late_cancels").eq("id", driverId).maybeSingle();
      await updateProfile(driverId, { late_cancels: (p?.late_cancels || 0) + 1 });
    }
  } catch (e) { console.error("[backout watch]", e.message); }
  await pushTo([job.customer_id], { title: "Finding you a new driver",
    body: "Your driver couldn't finish this one. Your request is back open to every driver nearby.", tag: `job-${job.id}`, url: `/?job=${job.id}` });
  await announceReopened(got, driverId);
  return got;
}

// How much work is open right now — safe to show publicly (no customer/driver counts).
let marketCache = null;
// Homepage reviews: the real average and count of ALL customer ratings of drivers, plus
// recent 4–5 star written reviews the customer said OK to show (first name + town).
let reviewsCache = null;
async function publicReviews(fresh = false) {
  if (!fresh && reviewsCache && Date.now() - reviewsCache.at < 10 * MIN) return reviewsCache.data;
  const { data: rows } = await admin.from("ratings").select("job_id, rater_id, stars, comment, public_ok, created_at").order("created_at", { ascending: false }).limit(2000);
  const jobIds = [...new Set((rows || []).map((r) => r.job_id))];
  const { data: jobs } = jobIds.length ? await admin.from("jobs").select("id, customer_id, address, job_type").in("id", jobIds) : { data: [] };
  const jobOf = Object.fromEntries((jobs || []).map((j) => [j.id, j]));
  const byCustomers = (rows || []).filter((r) => jobOf[r.job_id] && jobOf[r.job_id].customer_id === r.rater_id);
  const count = byCustomers.length;
  const average = count ? Math.round((byCustomers.reduce((s, r) => s + r.stars, 0) / count) * 10) / 10 : null;
  let reviews = [];
  if (count >= 5) {
    const picks = byCustomers.filter((r) => r.public_ok && r.stars >= 4 && (r.comment || "").trim().length >= 10).slice(0, 12);
    const { data: people } = picks.length ? await admin.from("profiles").select("id, name, deleted_at").in("id", [...new Set(picks.map((r) => r.rater_id))]) : { data: [] };
    const nameOf = Object.fromEntries((people || []).filter((p) => !p.deleted_at).map((p) => [p.id, (p.name || "").trim().split(/\s+/)[0]]));
    const town = (addr) => { const m = /,\s*([A-Za-z .'-]+?),?\s+(MN|WI)\b/i.exec(addr || "") || /,\s*([A-Za-z .'-]+)\s*$/.exec(addr || ""); return m ? m[1].trim() : null; };
    const SERVICE = { driveway: "Driveway", sidewalk: "Sidewalk", digout: "Car dig-out", jumpstart: "Jump-start" };
    reviews = picks.filter((r) => nameOf[r.rater_id]).slice(0, 6).map((r) => ({
      name: nameOf[r.rater_id], area: town(jobOf[r.job_id].address), service: SERVICE[jobOf[r.job_id].job_type] || null,
      stars: r.stars, quote: r.comment.trim().slice(0, 280), at: r.created_at,
    }));
  }
  const data = count >= 5 ? { show: true, average, count, reviews } : { show: false };
  reviewsCache = { at: Date.now(), data };
  return data;
}

async function marketStats() {
  if (marketCache && Date.now() - marketCache.at < 60e3) return marketCache.data;
  const now = new Date().toISOString(), hide = (await testMode()).ready ? ", is_test" : "";
  // Open work only. Customer and driver counts are never public (owner dashboard only).
  const [{ data: open }] = await Promise.all([
    admin.from("jobs").select("status, driver_pay, driver_id, expires_at, window_end" + hide)
      .in("status", ["requested", "scheduled"]).in("payment_status", ["authorized", "not_required"]).limit(500),
  ]);
  const live = (open || []).filter((j) => !j.is_test && j.status === "requested" && !j.driver_id && j.expires_at > now);
  const sched = (open || []).filter((j) => !j.is_test && j.status === "scheduled" && !j.driver_id && j.window_end > now);
  const data = { openNow: live.length, openScheduled: sched.length,
    openPay: Math.round([...live, ...sched].reduce((t, j) => t + Number(j.driver_pay || 0), 0)), at: now };
  marketCache = { at: Date.now(), data };
  return data;
}

async function throttledTick() {
  if (PREVIEW) return { skipped: "test version" };   // before the claim below, so it can't use up the live site's turn
  const { data: row } = await admin.from("app_settings").select("last_tick").eq("id", 1).maybeSingle();
  const prev = row?.last_tick || null;
  if (prev && Date.now() - new Date(prev).getTime() < 90e3) return { skipped: true };
  let q = admin.from("app_settings").update({ last_tick: new Date().toISOString() }).eq("id", 1);
  q = prev ? q.eq("last_tick", prev) : q.is("last_tick", null);   // only one caller wins
  const { data: claimed } = await q.select("id");
  if (!claimed?.length) return { skipped: true };
  return await tick();
}

function cronAuth(req) {
  const secret = process.env.CRON_SECRET;
  const got = req.headers.authorization || "";
  const key = new URL(req.url, "http://x").searchParams.get("key");
  if (!secret || (got !== `Bearer ${secret}` && key !== secret)) throw new HttpError(401, "Unauthorized");
}

async function recordBackout(job, driverId, late, reason) {
  try {
    await admin.from("driver_backouts").insert({ job_id: job.id, driver_id: driverId, late, reason });
    if (late) {
      const p = await getProfile(driverId);
      await updateProfile(driverId, { late_cancels: (p?.late_cancels || 0) + 1 });
    }
  } catch (e) { console.error("[sched] backout record", e.message); }
}

// ---------- scheduled plows: reminders, no-shows, hand-offs (every few minutes) ----------
async function tick() {
  if (PREVIEW) return { skipped: "test version" };   // only the live site runs the scheduler
  const now = Date.now(), iso = (t) => new Date(t).toISOString();
  const out = { reminded: 0, released: 0, opened: 0, expired: 0 };
  try { Object.assign(out, await presenceTick(now)); } catch (e) { console.error("[tick] presence", e.message); }
  try { out.askedDrivers = await askDrivers(now); } catch (e) { console.error("[tick] storm check-in", e.message); }
  try { Object.assign(out, await proofTick(now)); } catch (e) { console.error("[tick] proof", e.message); }
  const { data: sched } = await admin.from("jobs").select("*").eq("status", "scheduled")
    .in("payment_status", ["authorized", "not_required"]).lte("scheduled_for", iso(now + 3 * H));

  // 1. Check-in reminders: 2 hrs, 75 min and 50 min before each driver's first job.
  const byDriver = {};
  for (const j of sched || []) if (j.driver_id && !j.checked_in_at) (byDriver[j.driver_id] ||= []).push(j);
  for (const [driverId, jobs] of Object.entries(byDriver)) {
    jobs.sort((a, b) => new Date(a.scheduled_for) - new Date(b.scheduled_for));
    const first = jobs[0], start = new Date(first.scheduled_for).getTime();
    const deadline = start - CHECKIN_DEADLINE_MIN * MIN;
    if (now >= deadline) continue; // handled below
    const due = now >= start - 50 * MIN ? 3 : now >= start - 75 * MIN ? 2 : now >= start - 2 * H ? 1 : 0;
    const sent = Math.min(...jobs.map((j) => j.reminders_sent || 0));
    if (due <= sent) continue;
    const by = fmtTime(iso(deadline));
    await pushTo([driverId], due === 3
      ? { title: `CHECK IN NOW — jobs drop at ${by}`, body: `You haven't checked in. At ${by} your ${jobs.length} scheduled job${jobs.length > 1 ? "s go" : " goes"} to other drivers and it counts as a late cancel.`, tag: "checkin", url: "/?route=1", sticky: true }
      : { title: `Check in for your route by ${by}`, body: `${jobs.length} scheduled job${jobs.length > 1 ? "s" : ""} starting ${fmtWindow(first.scheduled_for, first.window_end)}. Open DRIFT and tap "I'm on it" — if you don't, they go to other drivers.`, tag: "checkin", url: "/?route=1", sticky: true },
      { ttl: 3600, urgency: "high" });
    await admin.from("jobs").update({ reminders_sent: due }).in("id", jobs.map((j) => j.id));
    out.reminded += 1;
  }

  // 2. Missed check-in: 45 min before the window, the job goes back to everyone.
  for (const j of sched || []) {
    if (!j.driver_id || j.checked_in_at || now < new Date(j.scheduled_for).getTime() - CHECKIN_DEADLINE_MIN * MIN) continue;
    const { data: got } = await admin.from("jobs").update({ driver_id: null, claimed_at: null, released_at: iso(now), announced_all_at: iso(now) })
      .eq("id", j.id).eq("driver_id", j.driver_id).is("checked_in_at", null).select().maybeSingle();
    if (!got) continue;
    await recordBackout(j, j.driver_id, true, "no_checkin");
    await pushTo([j.driver_id], { title: "You missed check-in", body: `Your ${fmtWindow(j.scheduled_for, j.window_end)} job at ${j.address || "a customer's"} went to other drivers. This counts as a late cancel.`, tag: "checkin", url: "/?route=1" });
    await pushTo([j.customer_id], { title: "Finding you a new driver", body: `Your driver didn't confirm, so your ${fmtWindow(j.scheduled_for, j.window_end)} ${thing(j)} is open to every driver nearby.`, tag: `job-${j.id}`, url: `/?job=${j.id}` });
    await announceOpenScheduled(got, "the scheduled driver didn't check in");
    out.released += 1;
  }

  // 3. Nobody claimed it: 30 min before the window, alert every online driver.
  for (const j of sched || []) {
    if (j.driver_id || j.announced_all_at || now < new Date(j.scheduled_for).getTime() - OPEN_TO_ALL_MIN * MIN) continue;
    const { data: got } = await admin.from("jobs").update({ announced_all_at: iso(now) })
      .eq("id", j.id).is("announced_all_at", null).is("driver_id", null).select().maybeSingle();
    if (got) { await announceOpenScheduled(got); out.opened += 1; }
  }

  // 4. Window over and nobody started it: release the hold, tell the customer.
  const { data: late } = await admin.from("jobs").select("*").eq("status", "scheduled").lt("window_end", iso(now));
  for (const j of late || []) {
    try {
      if (stripe && j.payment_status === "authorized") await releaseHold(j);
      await updateJob(j.id, { status: "expired", payment_status: j.payment_status === "not_required" ? "not_required" : "canceled" });
      await pushTo([j.customer_id], { title: "Sorry — no driver made it", body: `Your ${fmtWindow(j.scheduled_for, j.window_end)} ${thing(j)} wasn't done, so you weren't charged. Book again anytime.`, tag: `job-${j.id}`, url: "/" });
      out.expired += 1;
    } catch (e) { console.error("[tick] expire", j.id, e.message); }
  }

  // Shoveling / dig-out on bookings nobody took in 30 minutes opens up to shovelers.
  try { Object.assign(out, await partsTick(now)); } catch (e) { console.error("[tick] parts", e.message); }

  // 5. ON-DEMAND jobs still waiting for a driver: nudge to raise at 20 & 35 min, then
  //    check in. They stay open until a driver takes them or the customer cancels.
  try { Object.assign(out, await onDemandNudgeTick(now)); } catch (e) { console.error("[tick] nudge", e.message); }

  // 6. If 2+ jobs are sitting unclaimed, blast all available drivers (zone-wide).
  //    Self-throttled via app_settings.last_open_blast_at.
  try { out.blasted = await openJobsBlast(); } catch (e) { console.error("[tick] blast", e.message); }
  return out;
}

// The database still stamps new requests with a 45-minute expiry. Push it out so the
// request stays open. Covers requests that were already waiting, too.
async function keepOpen() {
  const { data } = await admin.from("jobs").select("id, created_at, expires_at").eq("status", "requested")
    .is("driver_id", null).is("scheduled_for", null).in("payment_status", ["authorized", "not_required"]);
  for (const j of data || []) {
    const until = openUntil(j);
    if (new Date(j.expires_at || 0).getTime() >= until - MIN) continue;
    await admin.from("jobs").update({ expires_at: new Date(until).toISOString() }).eq("id", j.id).eq("status", "requested").is("driver_id", null);
  }
}

// On-demand offers: two "raise your offer" nudges, then check-ins while it stays open.
async function onDemandNudgeTick(now) {
  const iso = (t) => new Date(t).toISOString();
  const out = { nudged: 0, checkedIn: 0, odExpired: 0 };
  await keepOpen();
  // waiting on-demand jobs (not scheduled), no driver, card held or no-card
  const { data: waiting } = await admin.from("jobs").select("*")
    .eq("status", "requested").is("driver_id", null).is("scheduled_for", null)
    .in("payment_status", ["authorized", "not_required"]);
  for (const j of waiting || []) {
    const age = now - new Date(j.created_at).getTime();
    const canRaise = Number(j.offer || 0) < OFFER_MAX;
    try {
      // 20-minute nudge
      if (age >= NUDGE_1_MIN * MIN && !j.nudged_1_at) {
        const { data: got } = await admin.from("jobs").update({ nudged_1_at: iso(now) })
          .eq("id", j.id).is("nudged_1_at", null).eq("status", "requested").is("driver_id", null).select("id").maybeSingle();
        if (got) {
          await pushTo([j.customer_id], canRaise
            ? { title: "Still looking for a driver", body: "No one's grabbed it yet. Tap to raise your offer — nearby drivers get alerted right away.", tag: `job-${j.id}`, url: `/?job=${j.id}` }
            : { title: "Still looking for a driver", body: "Drivers nearby may be busy mid-storm — hang tight, your offer's still live.", tag: `job-${j.id}`, url: `/?job=${j.id}` });
          out.nudged += 1;
        }
      }
      // 35-minute nudge
      else if (age >= NUDGE_2_MIN * MIN && !j.nudged_2_at) {
        const { data: got } = await admin.from("jobs").update({ nudged_2_at: iso(now) })
          .eq("id", j.id).is("nudged_2_at", null).eq("status", "requested").is("driver_id", null).select("id").maybeSingle();
        if (got) {
          await pushTo([j.customer_id], canRaise
            ? { title: "Still no driver yet", body: "Your request stays open until a driver takes it or you cancel. Raising your offer is the best way to get picked up sooner.", tag: `job-${j.id}`, url: `/?job=${j.id}` }
            : { title: "Still looking for a driver", body: "Your offer's at the max. It stays open until a driver takes it or you cancel.", tag: `job-${j.id}`, url: `/?job=${j.id}` });
          out.nudged += 1;
        }
      }
      // Still open hours later: ask if they still need it (2 hrs in, then every 12 hrs,
      // daytime only), so a driver doesn't show up to a driveway that's already clear.
      else if (j.nudged_2_at && age >= CHECK_FIRST_H * H && isDaytime(now)) {
        const first = new Date(j.created_at).getTime() + CHECK_FIRST_H * H;
        const mark = first + Math.floor((now - first) / (CHECK_EVERY_H * H)) * CHECK_EVERY_H * H;
        if (new Date(j.nudged_2_at).getTime() < mark) {
          const { data: got } = await admin.from("jobs").update({ nudged_2_at: iso(now) })
            .eq("id", j.id).eq("nudged_2_at", j.nudged_2_at).eq("status", "requested").is("driver_id", null).select("id").maybeSingle();
          if (got) {
            await pushTo([j.customer_id], { title: j.job_type === "driveway" ? "Still need this plowed?" : `Still need your ${thing(j)}?`, body: "Your request is still open. It stays open until a driver takes it. If you don't need it anymore, tap to cancel. You won't be charged.", tag: `job-${j.id}`, url: `/?job=${j.id}` });
            out.checkedIn += 1;
          }
        }
      }
      // Backstop: the card hold is about to run out (OPEN_DAYS). Release it and tell them.
      if (openUntil(j) <= now) {
        const { data: got } = await admin.from("jobs").update({ status: "expired", payment_status: j.payment_status === "not_required" ? "not_required" : "canceled" })
          .eq("id", j.id).eq("status", "requested").is("driver_id", null).select("id").maybeSingle();
        if (got) {
          if (stripe && j.payment_status === "authorized") { try { await releaseHold(j); } catch (e) { await logServerError("nudge expire: release hold", e, { jobId: j.id }); } }
          await pushTo([j.customer_id], { title: "No driver found — you weren't charged",
            body: "Your card hold ran out, so we closed your request. Tap to send it again if you still need it.", tag: `job-${j.id}`, url: "/?rebook=1" });
          out.odExpired += 1;
        }
      }
    } catch (e) { console.error("[tick] onDemand", j.id, e.message); }
  }
  return out;
}

// ---------- drivers online: closed apps and idle drivers go offline ----------
async function presenceTick(now) {
  const out = { offline: 0, warned: 0 };
  const { data: on } = await admin.from("profiles").select("id, last_seen_at, online_since, active_at, idle_warned_at, area_alerts").eq("is_online", true);
  if (!on?.length) return out;
  const ids = on.map((p) => p.id);
  const { data: busy } = await admin.from("jobs").select("driver_id").in("status", ACTIVE).in("driver_id", ids);
  const working = new Set((busy || []).map((j) => j.driver_id));
  // Drivers with job alerts on can be reached with the app closed, so a locked phone isn't "gone".
  const { data: subs } = await admin.from("push_subscriptions").select("user_id").in("user_id", ids);
  const reachable = new Set((subs || []).map((x) => x.user_id));
  const t = (v) => (v ? new Date(v).getTime() : 0);
  for (const p of on) {
    if (working.has(p.id)) continue;   // on a job: never booted
    if (!p.online_since) {             // online from before this check existed: start the clock now
      const n = new Date(now).toISOString();
      await admin.from("profiles").update({ online_since: n, active_at: p.active_at || n, last_seen_at: p.last_seen_at || n }).eq("id", p.id);
      continue;
    }
    const seen = Math.max(t(p.last_seen_at), t(p.online_since));
    const idleFrom = Math.max(t(p.online_since), t(p.active_at));
    let reason = null;
    if (!reachable.has(p.id) && now - seen > OFFLINE_NO_SIGNAL_MIN * MIN) reason = "app_closed";
    else if (idleFrom && now - idleFrom >= IDLE_OFF_MIN * MIN && t(p.idle_warned_at) >= idleFrom && now - t(p.idle_warned_at) >= 4.5 * MIN) reason = "idle";
    if (reason) {
      // Re-check right before switching them off: no job accepted, no "I'm here" in the meantime.
      const { data: nowBusy } = await admin.from("jobs").select("id").in("status", ACTIVE).eq("driver_id", p.id).limit(1);
      if (nowBusy?.length) continue;
      let off = admin.from("profiles").update({ is_online: false, offline_reason: reason }).eq("id", p.id).eq("is_online", true);
      if (p.active_at) off = off.eq("active_at", p.active_at);
      const { data: gone } = await off.select("id");
      if (!gone?.length) continue;
      await pushTo([p.id], reason === "idle" && p.area_alerts !== false
        // Standby: offline drivers with area alerts on already get "job near you" (announceJob in _lib.js).
        ? { title: "You're on standby", body: "It's been an hour without a job. We'll still alert you when one comes up near you. Tap to go back online.", tag: "presence", url: "/?go=drive" }
        : reason === "idle" ? { title: "You're offline now", body: "You were online for an hour without taking a job. Go back online any time.", tag: "presence", url: "/?go=drive" }
        : { title: "You're offline now", body: "DRIFT lost touch with your phone, so we switched you offline. Open DRIFT and go back online when you're ready.", tag: "presence", url: "/?go=drive" },
        { ttl: 3600, urgency: "normal" });
      out.offline += 1;
      continue;
    }
    if (idleFrom && now - idleFrom >= IDLE_WARN_MIN * MIN && t(p.idle_warned_at) < idleFrom) {
      await admin.from("profiles").update({ idle_warned_at: new Date(now).toISOString() }).eq("id", p.id);
      await pushTo([p.id], { title: "Still there?", body: "Tap to stay online. Otherwise you'll go on standby in 5 minutes.", tag: "presence", url: "/?go=drive&stay=1" },
        { ttl: 300, urgency: "high" });
      out.warned += 1;
    }
  }
  return out;
}

// ---------- driver arrived but never finished: ask the customer, then charge ----------
async function proofTick(now) {
  const out = { asked: 0, autoCharged: 0 };
  const { data: open } = await admin.from("jobs").select("*").in("status", ACTIVE).not("arrived_at", "is", null).is("disputed_at", null).limit(200);
  for (const j of open || []) {
    if (j.quote?.handoff?.done === false) continue;   // the driver said it wasn't done: the owner decides, never an automatic charge
    try {
      const since = now - new Date(j.arrived_at).getTime();
      if (!j.confirm_asked_at) {
        if (since < CONFIRM_AFTER_MIN * MIN) continue;
        let gone = since >= CONFIRM_FORCE_MIN * MIN;
        if (!gone && j.driver_id) {
          const fix = await driverFix(j.driver_id);
          const stale = !fix || now - new Date(fix.updated_at).getTime() > 15 * MIN;
          gone = stale || !atProperty(j, fix.lat, fix.lng).ok;
        }
        if (!gone) continue;
        const { data: got } = await admin.from("jobs").update({ confirm_asked_at: new Date(now).toISOString() })
          .eq("id", j.id).is("confirm_asked_at", null).select().maybeSingle();
        if (!got) continue;
        await pushTo([j.customer_id], { title: doneAsk(j), sticky: true,
          body: `Your driver checked in at ${j.address || "your property"} but didn't mark it done. Tap to confirm or report a problem. No answer in ${AUTO_CHARGE_H} hours and it's charged.`,
          tag: `confirm-${j.id}`, url: `/?confirm=${j.id}` }, { ttl: 7200, urgency: "high" });
        if (j.driver_id) await pushTo([j.driver_id], { title: "Finish your job in DRIFT", body: `${j.address || "Your last job"} isn't marked complete. Your payout waits on the after photo.`, tag: `job-${j.id}`, url: "/?go=drive" });
        out.asked += 1;
      } else if (now - new Date(j.confirm_asked_at).getTime() >= AUTO_CHARGE_H * H) {
        // Only charge if the driver documented being there (a before photo on file).
        // No proof at all: close it without a charge instead of leaving it hanging.
        if (!(await photosOnFile(j)).before) {
          const { data: still } = await admin.from("jobs").select("*").eq("id", j.id).in("status", ACTIVE).is("disputed_at", null).is("completed_by", null).maybeSingle();
          if (still) { await voidJob(still, "Driver checked in but never documented the job"); out.voided = (out.voided || 0) + 1; }
          continue;
        }
        const done = await finishJob(j, "auto");
        if (!done) continue;   // the driver finished it, the customer answered, or it was disputed meanwhile
        await pushTo([j.customer_id], { title: `Charged $${Number(j.price)} for your ${thing(j)}`, body: "We didn't hear back, so the job was marked done. Something wrong? Report it from your receipt.", tag: `job-${j.id}`, url: `/?job=${j.id}` });
        if (j.driver_id) await pushTo([j.driver_id], { title: "Job closed", body: done.payout_status === "held" ? "The customer was charged. Your payout is held until DRIFT reviews it (no after photo)." : "The customer was charged and your payout is on the way.", tag: `job-${j.id}` });
        out.autoCharged += 1;
      }
    } catch (e) { console.error("[tick] proof", j.id, e.message); }
  }
  return out;
}

// ---------- 6. nightly cleanup (Vercel cron) ----------
// Releases card holds on offers that expired, were cancelled, or were abandoned
// on the card screen, in case the customer's phone never told us.
async function sweep(req) {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.authorization !== `Bearer ${secret}`) throw new HttpError(401, "Unauthorized");
  if (PREVIEW) return { skipped: "test version" };
  await keepOpen(); // before looking for expired holds below
  const cutoff = new Date(Date.now() - 30 * 60 * 1000).toISOString();
  const { data: stale } = await admin.from("jobs").select("*")
    .in("payment_status", ["pending", "authorized"])
    .or(`status.in.(cancelled,expired),and(status.in.(requested,scheduled),expires_at.lt.${new Date().toISOString()}),and(status.in.(requested,scheduled),payment_status.eq.pending,created_at.lt.${cutoff})`);
  let released = 0;
  for (const job of stale || []) {
    try {
      await releaseHold(job);
      await updateJob(job.id, {
        status: ["requested", "scheduled"].includes(job.status) ? "expired" : job.status,
        payment_status: "canceled",
      });
      released += 1;
    } catch (e) { console.error("[pay:sweep]", job.id, e.message); }
  }
  // Same daily run: check the forecast and send a snow alert if a storm is coming.
  let snow = null;
  try { snow = await snowCheck(); } catch (e) { console.error("[pay:snow]", e.message); }
  let autoPlow = null;
  try { autoPlow = await autoPlowCheck(); } catch (e) { console.error("[pay:autoplow]", e.message); }
  let sched = null;
  try { sched = await tick(); } catch (e) { console.error("[pay:tick]", e.message); }
  // On Sundays, send each active driver a weekly earnings recap ("paid tomorrow").
  let recap = null;
  try { recap = await weeklyRecap(); } catch (e) { console.error("[pay:recap]", e.message); }
  return { released, snow, autoPlow, sched, recap };
}

// Sunday recap: "You earned $X this week across N jobs — paid tomorrow."
// Runs inside the daily sweep but only does anything on Sundays (US Central).
async function weeklyRecap() {
  const nowCt = new Date(new Date().toLocaleString("en-US", { timeZone: "America/Chicago" }));
  if (nowCt.getDay() !== 0) return { skipped: "not sunday" };
  // start of this week (Mon 00:00 CT) — the payout period ending tomorrow
  const monday = new Date(nowCt); monday.setDate(nowCt.getDate() - 6); monday.setHours(0, 0, 0, 0);
  const since = monday.toISOString();
  const { data: jobs } = await admin.from("jobs")
    .select("driver_id, driver_pay, tip, completed_at" + ((await crewsReady()) ? ", payee_id" : ""))
    .eq("status", "completed").gte("completed_at", since).not("driver_id", "is", null);
  const byDriver = new Map();
  for (const j of jobs || []) {
    const cur = byDriver.get(payeeOf(j)) || { amt: 0, n: 0 };
    cur.amt += Number(j.driver_pay || 0) + Number(j.tip || 0); cur.n += 1;
    byDriver.set(payeeOf(j), cur);
  }
  let sent = 0;
  for (const [driverId, { amt, n }] of byDriver) {
    if (amt <= 0) continue;
    try {
      await pushTo([driverId], {
        title: `Your week: $${amt.toFixed(2)} 🏔️`,
        body: `${n} job${n === 1 ? "" : "s"} this week. Your payout lands tomorrow (Monday).`,
        tag: `recap-${since.slice(0, 10)}`, url: "/?driver=1&tab=earn",
      });
      sent += 1;
    } catch (e) { console.error("[recap]", driverId, e.message); }
  }
  return { sent, drivers: byDriver.size };
}

Object.assign(ACTIONS, crewActions({ tellAccepted, touchDriver, photosAside, fmtWindow, thing, ACTIVE, MAX_ROUTE }));
