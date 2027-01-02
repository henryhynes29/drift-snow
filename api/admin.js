// /api/admin?action=...  — the owner dashboard's data. Owners only.
//
// Who counts as an owner: the emails in the OWNER_EMAILS Vercel variable
// (comma-separated). Everyone else gets 403, even if signed in.
// Uses the service-role key, so it can read across all accounts — which is
// exactly why every action checks the owner list first.
import { admin, stripe, HttpError, requireUser, readJson, send, driverPayoutsReady, getProfile, driverLevel, pushTo, testMode, announceMissed, PREVIEW, NOTE_PREFIX, readNote, crewsReady, crewOf, payeeOf, paidTo } from "./_lib.js";
import { isHandCrew } from "./_crew.js";
import { clearCrew } from "./_company.js";
import { forecastSnow, sendSnowAlert, askedFor } from "./_weather.js";
import { analytics } from "./_analytics.js";
import { taxYear, addExpense, removeExpense } from "./_tax.js";
import { readExtras, extraLabel, addOnWords } from "./_extras.js";

const OWNERS = (process.env.OWNER_EMAILS || "").split(",").map((s) => s.trim().toLowerCase()).filter(Boolean);
const num = (v) => Number(v || 0);
const round2 = (v) => Math.round(v * 100) / 100;
// Stripe's standard US card pricing, used to ESTIMATE fees (exact numbers are in Stripe).
// Can we reach this customer? A saved push subscription = notifications are on. On iPhone those only
// work from the Home Screen app, so one from an iPhone also proves it's on their Home Screen.
const reachOf = (subs) => {
  const by = new Map();
  for (const s of subs) by.set(s.user_id, [...(by.get(s.user_id) || []), s.user_agent || ""]);
  return (c) => { const mine = by.get(c.id) || []; return { notificationsOn: mine.length > 0, appInstalled: !!c.app_installed || mine.some((ua) => /iPhone|iPad/i.test(ua)) }; };
};
const stripeFee = (dollars) => (dollars > 0 ? dollars * 0.029 + 0.3 : 0);

export default async function handler(req, res) {
  const action = (req.query?.action || new URL(req.url, "http://x").searchParams.get("action") || "").toString();
  try {
    if (!admin) throw new HttpError(503, "Server isn't connected to the database yet");
    const user = await requireUser(req);
    if (!OWNERS.includes((user.email || "").toLowerCase())) throw new HttpError(403, "Owners only");
    const body = req.method === "POST" ? await readJson(req) : {};
    const fn = ACTIONS[action];
    if (!fn) throw new HttpError(404, "Unknown action");
    return send(res, 200, await fn(body, user));
  } catch (e) {
    if ((e.status || 500) >= 500) console.error(`[admin:${action}]`, e);
    return send(res, e.status || 500, { error: e.message || "Something went wrong" });
  }
}

async function all(table, select, build) {
  let q = admin.from(table).select(select);
  if (build) q = build(q);
  const { data, error } = await q;
  if (error) throw new HttpError(500, error.message);
  return data || [];
}

// Same as all(), but pages past the API's 1,000-row limit.
async function allPages(table, select, build) {
  const out = [];
  for (let from = 0; from < 50000; from += 1000) {
    let q = admin.from(table).select(select);
    if (build) q = build(q);
    const { data, error } = await q.range(from, from + 999);
    if (error) throw new HttpError(500, error.message);
    out.push(...(data || []));
    if (!data || data.length < 1000) break;
  }
  return out;
}

async function signed(bucket, path) {
  if (!path) return null;
  const { data } = await admin.storage.from(bucket).createSignedUrl(path, 60 * 10);
  return data?.signedUrl || null;
}

const LATE_TIP = "late tip";   // set by the tip action in api/pay.js
// What the customer pays for each part of a plow with add-ons. null when there are none,
// or if the lines wouldn't add up to the total exactly.
function priceParts(job) {
  const extras = readExtras(job.quote, job.offer);
  if (!extras.length) return null;
  const off = num(job.offer), fees = num(job.callout_fee ?? 10) + num(job.drift_fee ?? 5), discount = num(job.discount);
  const main = { driveway: "Plow", sidewalk: job.quote?.salt ? "Shoveling + salt" : "Shoveling" }[job.job_type] || "Main job";
  const parts = [{ label: main, amount: round2(off - extras.reduce((s, x) => s + x.offer, 0)) },
    ...extras.map((x) => ({ label: extraLabel(x), sqft: x.sqft || null, amount: x.offer })),
    ...(fees ? [{ label: "Call-out and DRIFT fee", amount: fees }] : []), ...(discount ? [{ label: "Discount", amount: -discount }] : [])];
  return Math.abs(parts.reduce((s, p) => s + p.amount, 0) - num(job.price)) < 0.01 ? parts : null;
}

const ACTIONS = {
  // ---------- test mode: quiet notifications + hide test bookings ----------
  async "test-mode"() {
    const t = await testMode({ fresh: true });
    if (!t.ready) return { ready: false, on: false, users: [] };
    const people = await allPages("profiles", "id, name, email, is_driver");
    // First time: suggest the owner's own accounts.
    const ids = t.users.length ? t.users : people.filter((p) => OWNERS.includes((p.email || "").toLowerCase())).map((p) => p.id);
    const show = (p) => ({ id: p.id, name: p.name || p.email || "No name", email: p.email, driver: !!p.is_driver });
    return { ready: true, on: t.saved, users: people.filter((p) => ids.includes(p.id)).map(show) };
  },
  async "set-test-mode"({ on, users }) {
    if (PREVIEW) throw new HttpError(409, "Change this on the live dashboard. It covers test versions too.");
    const t = await testMode({ fresh: true });
    if (!t.ready) throw new HttpError(409, "Run supabase/test-mode.sql in Supabase first");
    const want = [...new Set((Array.isArray(users) ? users : t.users).map(String))].filter((id) => /^[0-9a-f-]{36}$/i.test(id)).slice(0, 10);
    const found = want.length ? await all("profiles", "id", (q) => q.in("id", want)) : [];
    if (on && !found.length) throw new HttpError(400, "Pick at least one account to test with");
    const { error } = await admin.from("app_settings").update({ test_mode: !!on, test_users: found.map((p) => p.id) }).eq("id", 1);
    if (error) throw new HttpError(500, error.message);
    await testMode({ fresh: true });
    // Real bookings that came in while it was quiet go out to drivers now.
    const missed = t.on && !on ? await announceMissed() : null;
    return { on: !!on, missed };
  },

  // ---------- headline numbers ----------
  async summary() {
    const [profiles, jobs, openIssues, subs] = await Promise.all([
      // app_installed / notifs_on are newer columns — fall back if they aren't live yet so the page never blanks.
      all("profiles", "id, role, is_driver, is_online, suspended, payouts_ready, payout_method, payout_handle, app_installed, notifs_on, created_at")
        .catch(() => all("profiles", "id, role, is_driver, is_online, suspended, payouts_ready, payout_method, payout_handle, created_at")),
      all("jobs", "id, status, payment_status, payout_status, price, driver_pay, platform_fee, tip, refunded_amount, driver_clawback, created_at, completed_at"),
      all("job_issues", "id", (q) => q.eq("status", "open")).catch(() => []),
      all("push_subscriptions", "user_id, user_agent").catch(() => []),
    ]);
    const reach = reachOf(subs);
    const now = Date.now(), day = 864e5;
    const since = (j, days) => new Date(j.created_at).getTime() > now - days * day;
    const drivers = profiles.filter((p) => p.is_driver);
    const customers = profiles.filter((p) => !p.is_driver);
    const paid = jobs.filter((j) => ["captured", "refunded"].includes(j.payment_status));
    const done = jobs.filter((j) => j.status === "completed");

    const money = (list) => {
      // Refunds come off what customers paid; anything taken back from a driver comes off driver pay.
      const gross = list.reduce((s, j) => s + num(j.price) - num(j.refunded_amount), 0);
      const tips = list.reduce((s, j) => s + num(j.tip), 0);
      const driverPay = list.reduce((s, j) => s + num(j.driver_pay) - num(j.driver_clawback), 0);
      const drift = gross - driverPay;
      const refunds = list.reduce((s, j) => s + num(j.refunded_amount), 0);
      const fees = list.reduce((s, j) => s + stripeFee(num(j.price)) + stripeFee(num(j.tip)), 0);
      return { gross: round2(gross), tips: round2(tips), driverPay: round2(driverPay), driftRevenue: round2(drift),
        stripeFeesEst: round2(fees), profitEst: round2(drift - fees), refunds: round2(refunds), jobs: list.length };
    };

    let stripeBalance = null;
    if (stripe) {
      try {
        const b = await stripe.balance.retrieve();
        const usd = (arr) => round2((arr || []).filter((x) => x.currency === "usd").reduce((s, x) => s + x.amount, 0) / 100);
        stripeBalance = { available: usd(b.available), pending: usd(b.pending), livemode: b.livemode };
      } catch { /* stripe not reachable — skip */ }
    }

    return {
      people: {
        drivers: drivers.length,
        driversOnline: drivers.filter((d) => d.is_online).length,
        // A driver can get paid if they set a manual method (Venmo/Cash App/etc. —
        // anything but the unset default "bank") OR cleared the old Stripe flow.
        driversPayoutsReady: drivers.filter((d) => d.payouts_ready || (d.payout_method && d.payout_method !== "bank" && d.payout_handle)).length,
        driversSuspended: drivers.filter((d) => d.suspended).length,
        customers: customers.length,
        customersInstalled: customers.filter((c) => reach(c).appInstalled).length,
        customersNotifsOn: customers.filter((c) => reach(c).notificationsOn).length,
        customersReach: customers.filter((c) => reach(c).appInstalled && reach(c).notificationsOn).length,
        newLast7: profiles.filter((p) => since(p, 7)).length,
      },
      jobs: {
        total: jobs.length,
        last7: jobs.filter((j) => since(j, 7)).length,
        open: jobs.filter((j) => ["requested", "accepted", "enroute", "plowing"].includes(j.status)).length,
        completed: done.length,
        cancelled: jobs.filter((j) => ["cancelled", "expired"].includes(j.status)).length,
        failedPayments: jobs.filter((j) => j.payment_status === "failed").length,
        disputes: jobs.filter((j) => j.payment_status === "disputed").length,
        openIssues: openIssues.length,
        owedToDrivers: round2(jobs.filter((j) => j.payout_status === "owed").reduce((s, j) => s + num(j.driver_pay), 0)),
      },
      money: {
        allTime: money(paid),
        last30: money(paid.filter((j) => since(j, 30))),
        last7: money(paid.filter((j) => since(j, 7))),
      },
      stripeBalance,
    };
  },

  // ---------- trends: one row per day (Duluth time) for the charts ----------
  async trends({ days } = {}) {
    const n = Math.min(Math.max(Number(days) || 30, 7), 90);
    const start = Date.now() - n * 864e5;
    const iso = new Date(start).toISOString();
    const [profiles, jobs] = await Promise.all([
      all("profiles", "is_driver, created_at", (q) => q.gte("created_at", iso)),
      all("jobs", "status, payment_status, price, tip, platform_fee, driver_pay, refunded_amount, driver_clawback, created_at, completed_at", (q) => q.gte("created_at", iso)),
    ]);
    const key = (t) => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Chicago", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(t));
    const rows = {};
    for (let i = n - 1; i >= 0; i--) { const k = key(Date.now() - i * 864e5); rows[k] = { day: k, customers: 0, drivers: 0, jobs: 0, completed: 0, gross: 0, drift: 0 }; }
    for (const p of profiles) { const r = rows[key(p.created_at)]; if (r) r[p.is_driver ? "drivers" : "customers"] += 1; }
    for (const j of jobs) {
      const r = rows[key(j.created_at)]; if (r) r.jobs += 1;
      if (j.status === "completed" && j.completed_at) {
        const c = rows[key(j.completed_at)];
        if (c) { c.completed += 1; if (["captured", "refunded"].includes(j.payment_status)) {
          const paid = num(j.price) - num(j.refunded_amount);
          c.gross = round2(c.gross + paid + num(j.tip)); c.drift = round2(c.drift + paid - (num(j.driver_pay) - num(j.driver_clawback))); } }
      }
    }
    return { days: Object.values(rows) };
  },

  // ---------- live storm-day map: online drivers + open / active jobs ----------
  async live() {
    const soon = new Date(Date.now() + 12 * 3600e3).toISOString();
    // "Active now" = seen in the app in the last 10 minutes.
    const activeSince = new Date(Date.now() - 10 * 60e3).toISOString();
    // "Today" = midnight Duluth time.
    const ctParts = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Chicago", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
    const dayStart = new Date(`${ctParts}T00:00:00-06:00`).toISOString();   // CST (-06); DST drift of 1h is harmless for a day bucket
    const [drivers, jobs, activeCustomers, todayJobs, todaySignups] = await Promise.all([
      all("profiles", "id, name, email, truck, is_online, online_since, active_at, last_seen_at", (q) => q.eq("is_driver", true).eq("is_online", true)),
      all("jobs", "id, status, address, lat, lng, price, driver_id, scheduled_for, created_at, expires_at, payment_status",
        (q) => q.in("status", ["requested", "scheduled", "accepted", "enroute", "plowing"]).order("created_at", { ascending: false }).limit(300)),
      all("profiles", "id, name, email, last_seen_at", (q) => q.eq("is_driver", false).gte("last_seen_at", activeSince).order("last_seen_at", { ascending: false }).limit(100)).catch(() => []),
      all("jobs", "status, price, tip, driver_pay, refunded_amount, driver_clawback, payment_status, created_at, completed_at", (q) => q.gte("created_at", dayStart)).catch(() => []),
      all("profiles", "id, is_driver, created_at", (q) => q.gte("created_at", dayStart)).catch(() => []),
    ]);
    const now = new Date().toISOString();
    const held = (j) => ["authorized", "not_required"].includes(j.payment_status); // card held (or payments off) — drivers can see it
    const active = jobs.filter((j) => {
      if (j.status === "requested") return held(j) && j.expires_at > now;           // skip expired + abandoned checkouts
      if (j.status === "scheduled") return held(j) && j.scheduled_for && j.scheduled_for < soon;
      return true;
    });
    const driverIds = [...new Set([...drivers.map((d) => d.id), ...active.map((j) => j.driver_id).filter(Boolean)])];
    const locs = driverIds.length ? await all("driver_locations", "driver_id, lat, lng, updated_at", (q) => q.in("driver_id", driverIds)) : [];
    const names = driverIds.length ? await all("profiles", "id, name, email", (q) => q.in("id", driverIds)) : [];
    const nm = (id) => { const p = names.find((x) => x.id === id); return p ? (p.name || p.email) : null; };
    return {
      drivers: driverIds.map((id) => {
        const loc = locs.find((l) => l.driver_id === id);
        const d = drivers.find((x) => x.id === id);
        const busy = active.filter((j) => j.driver_id === id && ["accepted", "enroute", "plowing"].includes(j.status)).length;
        return { id, name: nm(id), truck: d?.truck || null, online: !!d, busy, lat: loc?.lat ?? null, lng: loc?.lng ?? null, seenAt: loc?.updated_at || null,
          onlineSince: d?.online_since || null, activeAt: d?.active_at || null, phoneAt: d?.last_seen_at || null };
      }),
      jobs: active.map((j) => ({ id: j.id, status: j.status, address: j.address, price: num(j.price), driver: nm(j.driver_id),
        scheduledFor: j.scheduled_for, createdAt: j.created_at,
        lat: j.lat ?? null, lng: j.lng ?? null })),
      // customers in the app right now (seen in the last 10 min)
      customersActive: (activeCustomers || []).map((c) => ({ id: c.id, name: c.name || c.email, seenAt: c.last_seen_at })),
      // today's totals (since midnight Duluth time)
      today: (() => {
        const paidToday = (todayJobs || []).filter((j) => ["captured", "refunded"].includes(j.payment_status));
        const completedToday = (todayJobs || []).filter((j) => j.status === "completed");
        const gross = paidToday.reduce((s, j) => s + num(j.price) - num(j.refunded_amount) + num(j.tip), 0);
        const driverPay = paidToday.reduce((s, j) => s + num(j.driver_pay) - num(j.driver_clawback), 0);
        return {
          jobsBooked: (todayJobs || []).length,
          jobsCompleted: completedToday.length,
          gross: round2(gross),
          driftRevenue: round2(gross - driverPay),
          newCustomers: (todaySignups || []).filter((p) => !p.is_driver).length,
          newDrivers: (todaySignups || []).filter((p) => p.is_driver).length,
        };
      })(),
      at: new Date().toISOString(),
    };
  },

  // ---------- watch list: held payouts, disputes, and patterns worth a look ----------
  async watch() {
    const day = 864e5, since = new Date(Date.now() - 45 * day).toISOString();
    const jobs = await all("jobs", "id, status, address, price, driver_pay, customer_id, driver_id, accepted_at, completed_at, cancelled_at, created_at, payout_status, payout_hold_reason, completed_by, disputed_at, arrived_at, photos, handoff:quote->handoff",
      (q) => q.gte("created_at", since).order("created_at", { ascending: false }).limit(2000));
    const ids = [...new Set(jobs.flatMap((j) => [j.customer_id, j.driver_id]).filter(Boolean))];
    const people = ids.length ? await all("profiles", "id, name, email, phone", (q) => q.in("id", ids)) : [];
    const who = (id) => { const p = people.find((x) => x.id === id); return p ? (p.name || p.email) : null; };
    const brief = (j) => ({ id: j.id, address: j.address, price: num(j.price), driverPay: num(j.driver_pay), customer: who(j.customer_id), driver: who(j.driver_id),
      at: j.completed_at || j.cancelled_at || j.created_at, by: j.completed_by, reason: j.payout_hold_reason, handoff: j.handoff || null });
    const held = jobs.filter((j) => j.payout_status === "held").map(brief);
    const disputed = jobs.filter((j) => j.disputed_at && ["accepted", "enroute", "plowing"].includes(j.status)).map(brief);
    // The driver couldn't finish it in the app and handed it over: waiting on the owner.
    const handoffs = jobs.filter((j) => j.handoff && !j.disputed_at && ["accepted", "enroute", "plowing"].includes(j.status)).map(brief);
    const notByDriver = jobs.filter((j) => j.status === "completed" && ["auto", "customer"].includes(j.completed_by)).slice(0, 20).map(brief);
    // Customers who cancel after a driver already accepted (2+ times) — can mean they're paying someone off the app.
    const cancels = {};
    for (const j of jobs) if (j.status === "cancelled" && j.accepted_at && j.driver_id) (cancels[j.customer_id] ||= []).push(j);
    const cancelAfterAccept = Object.entries(cancels).filter(([, l]) => l.length >= 2)
      .map(([cid, l]) => ({ customer: who(cid), count: l.length, drivers: [...new Set(l.map((j) => who(j.driver_id)))].filter(Boolean), last: l[0].cancelled_at || l[0].created_at }));
    // A customer and driver who did 2+ jobs together, then the customer stopped booking for 3+ weeks.
    const pairs = {};
    for (const j of jobs) if (j.status === "completed" && j.driver_id) (pairs[`${j.customer_id}|${j.driver_id}`] ||= []).push(j);
    const lastBooking = {};
    for (const j of jobs) if (!lastBooking[j.customer_id] || j.created_at > lastBooking[j.customer_id]) lastBooking[j.customer_id] = j.created_at;
    const quietPairs = Object.entries(pairs).filter(([k, l]) => {
      const cid = k.split("|")[0];
      return l.length >= 2 && Date.now() - new Date(lastBooking[cid]).getTime() > 21 * day;
    }).map(([k, l]) => ({ customer: who(k.split("|")[0]), driver: who(k.split("|")[1]), jobs: l.length, lastJob: l[0].completed_at }));
    return { held, disputed, handoffs, notByDriver, cancelAfterAccept, quietPairs };
  },

  // ---------- upcoming scheduled jobs + who claimed each (owner view) ----------
  // Unlike live(), this is NOT capped to the next 12h — the owner sees every
  // upcoming scheduled plow and whether a driver has it, however far out.
  async scheduled() {
    const now = new Date().toISOString();
    const jobs = await all("jobs",
      "id, job_type, address, lat, lng, offer, price, driver_pay, instructions, site, quote, customer_id, driver_id, scheduled_for, window_end, checked_in_at, payment_status, created_at",
      (q) => q.eq("status", "scheduled").gt("window_end", now).order("scheduled_for", { ascending: true }).limit(500));
    const ids = [...new Set(jobs.flatMap((j) => [j.customer_id, j.driver_id]).filter(Boolean))];
    const people = ids.length ? await all("profiles", "id, name, email", (q) => q.in("id", ids)) : [];
    const who = (id) => { const p = people.find((x) => x.id === id); return p ? (p.name || p.email) : null; };
    return {
      jobs: jobs.map((j) => {
        const site = j.site || {};
        return {
          id: j.id, jobType: j.job_type, addOns: addOnWords(j.job_type, j.quote, j.offer), address: j.address, lat: j.lat, lng: j.lng,
          price: num(j.price), driverPay: num(j.driver_pay), instructions: j.instructions || site.instructions || null,
          customer: who(j.customer_id), driver: who(j.driver_id),
          claimed: !!j.driver_id, checkedIn: !!j.checked_in_at,
          scheduledFor: j.scheduled_for, windowEnd: j.window_end,
          paymentOk: ["authorized", "not_required"].includes(j.payment_status),
          // Everything the driver-style card shows:
          mapImg: site.mapImg || null, zones: site.zones || [], hazards: site.hazards || [],
          center: site.center || null, sqft: site.sqft || 0, grade: site.grade || "flat",
          label: site.label || null, quote: j.quote || null,
        };
      }),
      at: now,
    };
  },

  // ---------- who's plowing tomorrow (the evening-before check-in) ----------
  async "storm-checkins"() {
    const s = await askedFor();
    if (!s) return { asked: false };
    const [drivers, answers] = await Promise.all([all("profiles", "id, name, email", (q) => q.eq("is_driver", true).eq("suspended", false)),
      all("storm_checkins", "driver_id, answer, alerts_on", (q) => q.eq("day", s.day))]);
    const by = new Map(answers.map((x) => [x.driver_id, x]));
    return { asked: true, inches: s.inches, drivers: drivers.map((d) => ({ id: d.id, name: d.name || d.email || "Driver", answer: by.get(d.id)?.answer || null, alertsOn: by.get(d.id)?.alerts_on ?? null })) };
  },

  // ---------- problems reported on jobs ----------
  // People who want DRIFT in a town it isn't in yet (api/driver-signup.js).
  async "town-signups"() {
    const rows = await all("driver_applications", "id, name, phone, email, area, equipment, experience, created_at", (q) => q.like("experience", "town-waitlist%").order("created_at", { ascending: false }));
    return { people: rows.map((r) => ({ id: r.id, name: r.name, phone: r.phone || null, email: r.email, town: r.area, plow: r.equipment === "Has a plow", at: r.created_at })) };
  },
  async issues({ all: everything } = {}) {
    let rows = await all("job_issues", "id, job_id, reporter_id, kind, note, released, status, created_at, resolved_at, photos, redo, urgent",
      (q) => (everything ? q : q.eq("status", "open")).order("urgent", { ascending: false }).order("created_at", { ascending: false }).limit(100));
    if (!rows.length) return { issues: [] };
    const jobs = await all("jobs", "id, address, status, customer_id, driver_id, price, refunded_amount, payment_status, completed_at", (q) => q.in("id", [...new Set(rows.map((r) => r.job_id))]));
    const ids = [...new Set([...rows.map((r) => r.reporter_id), ...jobs.flatMap((j) => [j.customer_id, j.driver_id])].filter(Boolean))];
    const people = await all("profiles", "id, name, email, phone", (q) => q.in("id", ids));
    const who = (id) => { const p = people.find((x) => x.id === id); return p ? { name: p.name || p.email, phone: p.phone || null } : null; };
    const out = [];
    for (const r of rows) {
      const j = jobs.find((x) => x.id === r.job_id) || {};
      const photoUrls = await Promise.all((Array.isArray(r.photos) ? r.photos : []).slice(0, 5).map((p) => signed("issue-photos", p)));
      out.push({ ...r, address: j.address || null, jobStatus: j.status || null, reporter: who(r.reporter_id),
        byDriver: r.reporter_id && r.reporter_id === j.driver_id || r.released, customer: who(j.customer_id), driver: who(j.driver_id),
        photoUrls: photoUrls.filter(Boolean),
        job: { id: j.id, price: j.price, refunded_amount: j.refunded_amount, payment_status: j.payment_status, address: j.address, customer: who(j.customer_id)?.name || null } });
    }
    return { issues: out };
  },
  async "resolve-issue"({ id }) {
    const { error } = await admin.from("job_issues").update({ status: "resolved", resolved_at: new Date().toISOString() }).eq("id", id);
    if (error) throw new HttpError(500, error.message);
    return { ok: true };
  },

  // ---------- drivers ----------
  async drivers() {
    const [drivers, jobs, docs, subs] = await Promise.all([
      all("profiles", "id, name, email, phone, truck, tools, rating, ratings_count, jobs_count, late_cancels, is_online, suspended, payouts_ready, payout_method, payout_handle, stripe_account_id, ref_source, home_radius_mi, created_at", (q) => q.eq("is_driver", true).order("created_at", { ascending: false })),
      all("jobs", "driver_id, status, driver_pay, tip, payment_status", (q) => q.not("driver_id", "is", null)),
      all("driver_documents", "user_id, kind, status, uploaded_at", (q) => q.order("uploaded_at", { ascending: false })),
      // A push_subscriptions row = this user turned on job alerts on a device.
      // On iPhone push only works from the installed Home-Screen app, so a
      // subscription is also a strong signal the app is installed.
      all("push_subscriptions", "user_id, user_agent").catch(() => []),
    ]);
    const crews = (await crewsReady()) ? await all("company_members", "user_id, role, cleared, company:companies(id, name)") : [];
    const subsFor = (id) => subs.filter((s) => s.user_id === id);
    const looksInstalled = (ua = "") => /iPhone|iPad|Android/i.test(ua); // mobile device subscribed
    return {
      drivers: drivers.map((d) => {
        const mine = jobs.filter((j) => j.driver_id === d.id);
        const latest = (kind) => docs.find((x) => x.user_id === d.id && x.kind === kind);
        const mySubs = subsFor(d.id);
        return {
          ...d,
          crew: isHandCrew(d.tools) ? "hand" : "plow",
          company: (({ company, role, cleared } = {}) => (company ? { ...company, role, cleared } : null))(crews.find((m) => m.user_id === d.id)),
          level: driverLevel(d),
          jobsDone: mine.filter((j) => j.status === "completed").length,
          earned: round2(mine.filter((j) => j.payment_status === "captured").reduce((s, j) => s + num(j.driver_pay) + num(j.tip), 0)),
          license: latest("license")?.status || "missing",
          registration: latest("registration")?.status || "missing",
          notificationsOn: mySubs.length > 0,
          deviceCount: mySubs.length,
          appInstalled: mySubs.some((s) => looksInstalled(s.user_agent)),
        };
      }),
    };
  },

  // One driver's full record: documents (with private viewing links), signed
  // agreements, job history and Stripe payout status.
  async driver({ id }) {
    const p = await getProfile(id);
    if (!p) throw new HttpError(404, "Driver not found");
    const [docs, legal, jobs, ratings] = await Promise.all([
      all("driver_documents", "*", (q) => q.eq("user_id", id).order("uploaded_at", { ascending: false })),
      all("legal_acceptances", "role, documents, version, accepted_at, recorded_at, user_agent", (q) => q.eq("user_id", id).order("recorded_at", { ascending: false })),
      all("jobs", "id, status, address, price, driver_pay, tip, payment_status, payout_status, created_at, completed_at, photos", (q) => q.eq("driver_id", id).order("created_at", { ascending: false }).limit(50)),
      all("ratings", "id, stars, comment, created_at, rater_id", (q) => q.eq("ratee_id", id).order("created_at", { ascending: false }).limit(50)),
    ]);
    const raters = ratings.length ? await all("profiles", "id, name, email", (q) => q.in("id", [...new Set(ratings.map((r) => r.rater_id))])) : [];
    const reviews = ratings.map((r) => { const who = raters.find((x) => x.id === r.rater_id); return { ...r, rater: who ? (who.name || who.email) : null }; });
    const docsWithLinks = await Promise.all(docs.map(async (d) => ({ ...d, url: await signed("driver-docs", d.path) })));
    let stripeStatus = null;
    if (stripe && p.stripe_account_id) {
      try { stripeStatus = await driverPayoutsReady(p.stripe_account_id); } catch (e) { stripeStatus = { error: e.message }; }
    }
    const backouts = await all("driver_backouts", "job_id, late, reason, created_at", (q) => q.eq("driver_id", id).order("created_at", { ascending: false }).limit(30));
    return { profile: p, documents: docsWithLinks, agreements: legal, jobs, reviews, stripeStatus, backouts };
  },

  async "review-document"({ id, status, note }) {
    if (!["approved", "rejected", "pending"].includes(status)) throw new HttpError(400, "Bad status");
    const { data: doc, error } = await admin.from("driver_documents")
      .update({ status, note: note || null, reviewed_at: new Date().toISOString() }).eq("id", id).select("user_id, kind").maybeSingle();
    if (error) throw new HttpError(500, error.message);
    // Snowblower / shovel drivers are waiting on this to start, so tell them.
    if (doc?.kind === "license" && status !== "pending") {
      const p = await getProfile(doc.user_id).catch(() => null), crew = await crewOf(doc.user_id).catch(() => null);
      const letIn = crew && !crew.cleared && status === "approved" ? await clearCrew(crew.company_id, doc.user_id) : [];
      if (crew && !crew.cleared && status === "approved") { /* told when they were let in, or once their company is approved */ if (!letIn.length) return { ok: true, waitingOn: crew.company.name }; }
      else if (p?.is_driver && (isHandCrew(p.tools) || (crew && !crew.cleared))) await pushTo([doc.user_id], status === "approved"
        ? { title: "You're approved", body: "Open DRIFT and go online to start taking jobs.", tag: "crew-ok", url: "/" }
        : { title: "We need a new license photo", body: note || "Open DRIFT and add a clearer one.", tag: "crew-ok", url: "/" }, { ttl: 24 * 3600 });
    }
    return { ok: true };
  },

  // ---------- plow companies with a crew ----------
  async companies() {
    if (!(await crewsReady())) return { ready: false, companies: [] };
    const [list, members, jobs] = await Promise.all([all("companies", "*", (q) => q.order("created_at", { ascending: false })), all("company_members", "company_id, user_id, role, cleared"),
      all("jobs", "company_id, driver_pay, tip", (q) => q.not("company_id", "is", null).eq("status", "completed"))]);
    const people = members.length ? await all("profiles", "id, name, email, phone, is_online, payout_method, payout_handle", (q) => q.in("id", members.map((m) => m.user_id))) : [];
    const who = (id) => people.find((p) => p.id === id) || {};
    return { ready: true, companies: list.map((c) => { const o = who(c.owner_id), mine = jobs.filter((j) => j.company_id === c.id);
      return { id: c.id, name: c.name, status: c.status, trucks: c.trucks, selfTake: c.self_take, createdAt: c.created_at, owner: { id: c.owner_id, name: o.name || o.email || "Owner", phone: o.phone || null },
        payout: o.payout_method && o.payout_method !== "bank" ? { method: o.payout_method, handle: o.payout_handle || null } : null,
        crew: members.filter((m) => m.company_id === c.id).map((m) => ({ id: m.user_id, name: who(m.user_id).name || who(m.user_id).email || "Driver", role: m.role, cleared: m.cleared, online: !!who(m.user_id).is_online })),
        jobs: mine.length, earned: round2(mine.reduce((s, j) => s + num(j.driver_pay) + num(j.tip), 0)) }; }) };
  },
  async "review-company"({ id, status }) {
    if (!["approved", "paused"].includes(status)) throw new HttpError(400, "Bad status");
    const { data: c, error } = await admin.from("companies").update({ status, reviewed_at: new Date().toISOString() }).eq("id", id).select("id, name, owner_id").maybeSingle();
    if (error) throw new HttpError(500, error.message);
    if (!c) throw new HttpError(404, "Company not found");
    if (status === "approved") {
      await clearCrew(c.id);
      await pushTo([c.owner_id], { title: `${c.name} is approved`, body: "Text your crew the invite link and start handing out jobs.", tag: `company-${c.id}`, url: "/?go=crew" }, { ttl: 24 * 3600 });
    }
    return { ok: true };
  },

  async suspend({ id, suspended }) {
    const { error } = await admin.from("profiles").update({ suspended: !!suspended, ...(suspended ? { is_online: false } : {}) }).eq("id", id);
    if (error) throw new HttpError(500, error.message);
    return { ok: true };
  },

  // Remove a driver's access entirely: delete their login (auth user), which
  // cascades their profile and driver-specific rows. Their jobs are kept for the
  // books — jobs.driver_id is ON DELETE SET NULL, so history just unlinks.
  async deleteDriver({ id }) {
    if (!id) throw new HttpError(400, "Missing driver id");
    // never let an owner delete themselves by accident
    if (OWNERS.length) {
      const { data: prof } = await admin.from("profiles").select("email").eq("id", id).maybeSingle();
      if (prof && OWNERS.includes((prof.email || "").toLowerCase())) throw new HttpError(400, "Can't delete an owner account");
    }
    // take them offline first so no job gets routed mid-delete
    await admin.from("profiles").update({ is_online: false, suspended: true }).eq("id", id);
    // delete the auth user → cascades the profile row (profiles.id references auth.users on delete cascade)
    const { error: authErr } = await admin.auth.admin.deleteUser(id);
    if (authErr) {
      // fall back to deleting just the profile row if the auth user is already gone
      const { error: profErr } = await admin.from("profiles").delete().eq("id", id);
      if (profErr) throw new HttpError(500, authErr.message);
    }
    return { ok: true };
  },

  // ---------- manual payouts (Venmo / Cash App / Apple Pay) ----------
  // Drivers who chose an app instead of bank. Stripe collected their earnings;
  // the owner sends them out by hand each week and marks them paid here.
  async "manual-payouts"() {
    const asOf = new Date().toISOString(), crews = await crewsReady();   // "Mark paid" only covers what was on screen
    const companies = crews ? await all("companies", "owner_id, name") : [];
    const [drivers, jobs, logs] = await Promise.all([
      all("profiles", "id, name, email, phone, payout_method, payout_handle",
        (q) => q.eq("is_driver", true).neq("payout_method", "bank")),
      all("jobs", `id, driver_id, status, payout_status, payout_hold_reason, driver_pay, tip, completed_at${crews ? ", payee_id" : ""}`,
        (q) => (crews ? q.or("driver_id.not.is.null,payee_id.not.is.null") : q.not("driver_id", "is", null)).eq("status", "completed")),
      all("manual_payouts", "driver_id, amount, method, marked_paid_at",
        (q) => q.order("marked_paid_at", { ascending: false })).catch(() => []),
    ]);
    const rows = drivers.map((d) => {
      const mine = jobs.filter((j) => payeeOf(j) === d.id);   // a crew's jobs are all under the company owner
      const owed = mine.filter((j) => ["owed", "held"].includes(j.payout_status));
      // Tips that came in after the job itself was already paid out.
      const late = mine.filter((j) => j.payout_status === "paid" && j.payout_hold_reason === LATE_TIP && num(j.tip) > 0);
      const lastLog = logs.find((l) => l.driver_id === d.id);
      return {
        id: d.id, name: d.name || d.email || "Driver", phone: d.phone || null, company: companies.find((c) => c.owner_id === d.id)?.name || null,
        method: d.payout_method, handle: d.payout_handle || null,
        owed: round2(owed.reduce((s, j) => s + num(j.driver_pay) + num(j.tip), 0) + late.reduce((s, j) => s + num(j.tip), 0)),
        owedJobs: owed.length,
        tips: round2([...owed, ...late].reduce((s, j) => s + num(j.tip), 0)), lateTips: late.length,
        covers: { tipped: [...owed, ...late].filter((j) => num(j.tip) > 0).map((j) => j.id), late: late.map((j) => j.id) },
        paidToDate: round2(logs.filter((l) => l.driver_id === d.id).reduce((s, l) => s + num(l.amount), 0)),
        lastPaidAt: lastLog?.marked_paid_at || null,
      };
    }).sort((a, b) => b.owed - a.owed);
    return { asOf, drivers: rows, totalOwed: round2(rows.reduce((s, r) => s + r.owed, 0)) };
  },

  // Mark one driver's held earnings as paid out by hand, and log it.
  async "mark-paid"({ id, amount, method, handle, reference, asOf, covers }, user) {
    if (!id) throw new HttpError(400, "Missing driver");
    const now = new Date().toISOString();
    // Jobs finished after the owner loaded the total weren't in it, so they stay owed.
    const seenAt = new Date(asOf || now), through = Number.isNaN(seenAt.getTime()) || seenAt > new Date(now) ? now : seenAt.toISOString();
    const ids = (v) => (Array.isArray(v) ? v.filter((x) => typeof x === "string") : null);
    const tipped = ids(covers?.tipped), lateSeen = ids(covers?.late);
    // Tips that landed after the total was loaded: keep them owed too.
    let missed = [];
    if (tipped) {
      const { data, error: te } = await (await paidTo(admin.from("jobs").select("id"), id)).q.eq("status", "completed")
        .in("payout_status", ["owed", "held"]).lte("completed_at", through).gt("tip", 0);
      if (te) throw new HttpError(500, te.message);
      missed = (data || []).map((j) => j.id).filter((x) => !tipped.includes(x));
    }
    // Flip their completed+owed jobs to paid via the DB function, then log it.
    const { error: fe } = await admin.rpc("mark_manual_paid", { p_driver: id, p_through: through });
    if (fe) throw new HttpError(500, fe.message);
    if (missed.length) {
      const { error: me } = await admin.from("jobs").update({ payout_hold_reason: LATE_TIP }).in("id", missed);
      if (me) throw new HttpError(500, me.message);
    }
    if (!lateSeen || lateSeen.length) {
      let { q } = await paidTo(admin.from("jobs").update({ payout_hold_reason: null }), id);
      q = q.eq("payout_status", "paid").eq("payout_hold_reason", LATE_TIP);
      if (lateSeen) q = q.in("id", lateSeen);
      const { error: le } = await q;
      if (le) throw new HttpError(500, le.message);
    }
    const { error } = await admin.from("manual_payouts").insert({
      driver_id: id, amount: num(amount), method: method || null, handle: handle || null,
      reference: reference || null, marked_paid_at: now, paid_by: user?.id || null,
    });
    if (error) throw new HttpError(500, error.message);
    // Tell the driver they got paid — closes the loop on the weekly promise.
    try {
      const amt = num(amount);
      const where = handle ? ` to ${handle}` : (method ? ` to your ${method}` : "");
      await pushTo([id], {
        title: amt > 0 ? `You've been paid — $${amt.toFixed(2)} 💸` : "You've been paid",
        body: amt > 0 ? `DRIFT just sent your weekly payout${where}. Thanks for plowing.` : `DRIFT just sent your weekly payout${where}.`,
        tag: `paid-${now}`, url: "/?driver=1&tab=earn",
      });
    } catch { /* payout still succeeded even if the alert didn't */ }
    return { ok: true };
  },

  // ---------- broadcast a push to all drivers or all customers ----------
  async broadcast({ audience, title, body, url, driverId }, user) {
    const t = String(title || "").trim().slice(0, 80);
    const b = String(body || "").trim().slice(0, 180);
    if (!t || !b) throw new HttpError(400, "Add a title and a message");
    // Just one driver, picked by name.
    if (audience === "one_driver") {
      if (!driverId) throw new HttpError(400, "Pick a driver");
      const [d] = await all("profiles", "id, name, email, suspended", (q) => q.eq("id", driverId).eq("is_driver", true));
      if (!d) throw new HttpError(404, "Driver not found");
      const name = d.name || d.email || "This driver";
      if (d.suspended) throw new HttpError(400, `${name} is suspended`);
      const devices = await all("push_subscriptions", "endpoint", (q) => q.eq("user_id", d.id));
      if (!devices.length) return { sent: 0, recipients: 1, reachable: 0, name, note: `${name} has alerts off, so nothing was sent. Text or call instead.` };
      // Held up to 3 hours if their phone is off or has no signal.
      const sent = await pushTo([d.id], { title: t, body: b, url: url || "/?driver=1", tag: `direct-${Date.now()}` }, { ttl: 3 * 3600 });
      return { sent, recipients: 1, reachable: 1, name, note: sent ? null : `Couldn't reach ${name}'s phone. Text or call instead.` };
    }
    if (!["drivers", "customers", "online_drivers"].includes(audience)) throw new HttpError(400, "Pick who to send to");
    // Who gets it
    let q = admin.from("profiles").select("id").eq("is_driver", audience !== "customers").eq("suspended", false);
    if (audience === "online_drivers") q = q.eq("is_online", true);
    const { data: people, error } = await q;
    if (error) throw new HttpError(500, error.message);
    const ids = (people || []).map((p) => p.id);
    if (!ids.length) return { sent: 0, recipients: 0, note: "No one matched that audience." };
    // Only those with notifications on will actually receive it.
    const { data: subs } = await admin.from("push_subscriptions").select("user_id").in("user_id", ids);
    const reachable = [...new Set((subs || []).map((s) => s.user_id))];
    let sent = 0;
    // chunk so one bad endpoint doesn't sink the batch
    for (let i = 0; i < reachable.length; i += 100) {
      const chunk = reachable.slice(i, i + 100);
      try { await pushTo(chunk, { title: t, body: b, url: url || (audience === "customers" ? "/" : "/?driver=1"), tag: `broadcast-${Date.now()}` }); sent += chunk.length; }
      catch (e) { console.error("[broadcast]", audience, e.message); }
    }
    return { sent, recipients: ids.length, reachable: reachable.length };
  },

  // ---------- owner cancels a job (pending/scheduled/accepted/enroute) ----------
  // Sets it cancelled, releases any card hold (so the customer isn't charged), and
  // notifies both sides. The escape hatch so you never have to touch SQL to kill a
  // stuck job. Does NOT charge anyone.
  async "cancel-job"({ jobId, note }, user) {
    if (!jobId) throw new HttpError(400, "Missing jobId");
    const { data: job, error } = await admin.from("jobs")
      .select("id, status, customer_id, driver_id, payment_status, payment_intent_id, address, scheduled_for")
      .eq("id", jobId).maybeSingle();
    if (error) throw new HttpError(500, error.message);
    if (!job) throw new HttpError(404, "Job not found");
    if (["completed", "cancelled", "expired"].includes(job.status)) {
      return { ok: true, already: job.status, note: `Job was already ${job.status}.` };
    }
    // Release the card hold if one is live (never charge on an owner cancel).
    let holdReleased = false;
    if (stripe && job.payment_status === "authorized" && job.payment_intent_id) {
      try {
        const pi = await stripe.paymentIntents.retrieve(job.payment_intent_id);
        if (["requires_payment_method", "requires_capture", "requires_confirmation", "requires_action"].includes(pi.status)) {
          await stripe.paymentIntents.cancel(pi.id, { cancellation_reason: "abandoned" }, { idempotencyKey: `admincancel-${job.id}` });
          holdReleased = true;
        }
      } catch (e) { console.error("[cancel-job] release hold", e.message); }
    }
    const { error: upErr } = await admin.from("jobs").update({
      status: "cancelled", cancelled_at: new Date().toISOString(),
      payment_status: holdReleased ? "canceled" : job.payment_status,
      payout_hold_reason: note ? `owner cancel: ${String(note).slice(0, 120)}` : "owner cancel",
    }).eq("id", job.id);
    if (upErr) throw new HttpError(500, upErr.message);
    // Tell the people involved.
    try {
      if (job.customer_id) await pushTo([job.customer_id], { title: "Your booking was cancelled",
        body: "We cancelled this request — you weren't charged. Reach out if you still need it done.", tag: `job-${job.id}`, url: "/" });
      if (job.driver_id) await pushTo([job.driver_id], { title: "A job was cancelled",
        body: `${job.address || "A job"} was cancelled by DRIFT. It's off your route.`, tag: `job-${job.id}`, url: "/?driver=1" });
    } catch (e) { console.error("[cancel-job] notify", e.message); }
    return { ok: true, holdReleased };
  },

  // ---------- customers ----------
  async customers() {
    const list = (cols) => all("profiles", cols, (q) => q.eq("is_driver", false).order("created_at", { ascending: false }));
    const base = "id, name, email, phone, ref_source, created_at";
    const [people, jobs, subs] = await Promise.all([
      list(`${base}, app_installed`).catch(() => list(base)),   // newer column
      all("jobs", "customer_id, status, price, tip, payment_status"),
      all("push_subscriptions", "user_id, user_agent"),
    ]);
    const reach = reachOf(subs);
    return {
      customers: people.map((c) => {
        const mine = jobs.filter((j) => j.customer_id === c.id);
        return { ...c, ...reach(c), jobs: mine.length, completed: mine.filter((j) => j.status === "completed").length,
          spent: round2(mine.filter((j) => j.payment_status === "captured").reduce((s, j) => s + num(j.price) + num(j.tip), 0)) };
      }),
    };
  },

  // ---------- jobs ----------
  async jobs() {
    const [jobs, people] = await Promise.all([
      all("jobs", "id, status, job_type, address, offer, price, driver_pay, platform_fee, tip, payment_status, payout_status, customer_id, driver_id, created_at, completed_at, payment_intent_id, transfer_id, photos, refunded_amount, driver_clawback, refund_note, quote", (q) => q.order("created_at", { ascending: false }).limit(150)),
      all("profiles", "id, name, email"),
    ]);
    const name = (id) => { const p = people.find((x) => x.id === id); return p ? (p.name || p.email) : null; };
    return { jobs: jobs.map(({ quote, ...j }) => ({ ...j, addOns: addOnWords(j.job_type, quote, j.offer), customer: name(j.customer_id), driver: name(j.driver_id),
      photoCount: (j.photos?.before?.length || 0) + (j.photos?.after?.length || 0) })) };
  },

  // ---------- errors: app crashes and failed charges/payouts, grouped ----------
  async errors({ days } = {}) {
    const n = Math.min(Math.max(Number(days) || 7, 1), 30);
    const since = new Date(Date.now() - n * 864e5).toISOString();
    const rows = await all("app_errors", "id, created_at, kind, user_id, role, message, detail, url, ua",
      (q) => q.gte("created_at", since).not("message", "like", `${NOTE_PREFIX}%`).order("created_at", { ascending: false }).limit(1000));
    // What the owner already told each person about their report (newest first).
    const notes = await all("app_errors", "created_at, user_id, detail",
      (q) => q.eq("kind", "server").like("message", `${NOTE_PREFIX}%`).gte("created_at", since).order("created_at", { ascending: false }).limit(500)).catch(() => []);
    const told = {};
    for (const r of notes) { const d = readNote(r); told[`${r.user_id}|${d.report}`] ||= { at: r.created_at, seenAt: d.seenAt || null }; }
    const groups = {};
    for (const r of rows) {
      const k = `${r.kind}|${r.message}`;
      const g = (groups[k] ||= { kind: r.kind, message: r.message, count: 0, users: new Set(), lastAt: r.created_at, firstAt: r.created_at, sample: r });
      g.count += 1; if (r.user_id && !g.users.has(r.user_id)) { g.users.add(r.user_id); (g.phones ||= {})[r.user_id] = r.ua; } g.firstAt = r.created_at;
    }
    // Names, so the owner can see who sent a report or hit an error. First 5 per group.
    const ids = [...new Set(Object.values(groups).flatMap((g) => [...g.users].slice(0, 5)))], byId = {};
    for (let i = 0; i < ids.length; i += 100) {
      for (const p of await all("profiles", "id, name, email, phone, is_driver", (q) => q.in("id", ids.slice(i, i + 100))).catch(() => [])) byId[p.id] = p;
    }
    const person = (g, id) => { const p = byId[id]; return { id, name: p?.name || p?.email || null, phone: p?.phone || null, driver: p ? !!p.is_driver : null, ua: g.phones?.[id] || null, told: told[`${id}|${g.message}`] || null }; };
    return { days: n, total: rows.length,
      groups: Object.values(groups).map((g) => ({ ...g, phones: undefined, users: g.users.size, people: [...g.users].slice(0, 5).map((id) => person(g, id)),
        sample: { detail: g.sample.detail, url: g.sample.url, ua: g.sample.ua, role: g.sample.role } }))
        .sort((a, b) => new Date(b.lastAt) - new Date(a.lastAt)) };
  },

  // Answer someone's bug report: a notification on their phone, plus a card in the app until they tap Got it.
  async "reply-report"({ userId, report, title, body }) {
    const t = String(title || "").trim().slice(0, 80), b = String(body || "").trim().slice(0, 180), rep = String(report || "").slice(0, 500);
    if (!t || !b) throw new HttpError(400, "Add a title and a message");
    if (!userId || !rep.startsWith("User report:")) throw new HttpError(400, "Pick a report to answer");
    const [row] = await all("app_errors", "id", (q) => q.eq("user_id", userId).eq("message", rep).limit(1));
    const [p] = await all("profiles", "id, name, email, is_driver", (q) => q.eq("id", userId));
    if (!row || !p) throw new HttpError(404, "Couldn't find who sent that report");
    const { error } = await admin.from("app_errors").insert({ kind: "server", message: `${NOTE_PREFIX}${t}`, user_id: p.id, detail: JSON.stringify({ title: t, body: b, report: rep }) });
    if (error) throw new HttpError(500, error.message);
    // Held up to 3 days if their phone is off. The card in the app reaches them either way.
    const sent = await pushTo([p.id], { title: t, body: b, url: p.is_driver ? "/?driver=1" : "/", tag: `note-${p.id}`, sticky: false, dismiss: true }, { ttl: 3 * 86400 });
    return { ok: true, sent, name: p.name || p.email || "They" };
  },

  // ---------- who was active each day + the booking funnel ----------
  async activity({ days } = {}) {
    const n = Math.min(Math.max(Number(days) || 14, 7), 60);
    const key = (t) => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Chicago", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(t));
    const startDay = key(Date.now() - (n - 1) * 864e5);
    const startIso = new Date(Date.now() - n * 864e5).toISOString();  // a little extra; rows are bucketed by Duluth day below
    const [events, jobs, profiles] = await Promise.all([
      allPages("app_events", "day, name, anon_id, user_id, role, source", (q) => q.gte("day", startDay)),
      allPages("jobs", "customer_id, status, created_at, completed_at", (q) => q.gte("created_at", startIso)),
      allPages("profiles", "id, is_driver, ref_source, created_at"),
    ]);
    const rows = {};
    for (let i = n - 1; i >= 0; i--) { const k = key(Date.now() - i * 864e5); rows[k] = { day: k, visitors: new Set(), customers: new Set(), drivers: new Set(), online: new Set(), bookings: 0, signups: 0 }; }
    const who = (e) => e.user_id || e.anon_id;
    for (const e of events) {
      const r = rows[e.day]; if (!r) continue;
      if (e.name === "visit") r.visitors.add(e.anon_id);
      if (e.name === "active") r[e.role === "driver" ? "drivers" : "customers"].add(who(e));
      if (e.name === "online") r.online.add(who(e));
    }
    for (const j of jobs) { const r = rows[key(j.created_at)]; if (r) r.bookings += 1; }
    for (const p of profiles) { const r = rows[key(p.created_at)]; if (r) r.signups += 1; }
    const dayRows = Object.values(rows).map((r) => ({ day: r.day, visitors: r.visitors.size, customers: r.customers.size,
      drivers: r.drivers.size, online: r.online.size, active: r.customers.size + r.drivers.size, bookings: r.bookings, signups: r.signups }));

    // Funnel over the period: how many people reached each step, overall and by link source.
    const refOf = Object.fromEntries(profiles.map((p) => [p.id, p.ref_source || null]));
    const steps = () => ({ visited: new Set(), started: new Set(), mapped: new Set(), signedUp: new Set(), booked: new Set(), completed: new Set() });
    const total = steps(), bySource = {};
    const src = (s) => (bySource[s || "(no link)"] ||= steps());
    const add = (step, id, source) => { total[step].add(id); src(source)[step].add(id); };
    for (const e of events) {
      if (e.name === "visit") add("visited", e.anon_id, e.source);
      if (e.name === "map_start") add("started", e.anon_id, e.source);
      if (e.name === "map_done") add("mapped", e.anon_id, e.source);
    }
    for (const p of profiles) if (!p.is_driver && key(p.created_at) >= startDay) add("signedUp", p.id, p.ref_source);
    for (const j of jobs) {
      if (key(j.created_at) < startDay) continue;
      add("booked", j.customer_id, refOf[j.customer_id]);
      if (j.status === "completed") add("completed", j.customer_id, refOf[j.customer_id]);
    }
    const size = (s) => Object.fromEntries(Object.entries(s).map(([k, v]) => [k, v.size]));
    return { days: dayRows, funnel: size(total),
      sources: Object.entries(bySource).map(([source, s]) => ({ source, ...size(s) })).sort((a, b) => b.visited - a.visited || b.booked - a.booked) };
  },

  // ---------- any period, compared with any other (read only) ----------
  async analytics(body) { return await analytics(body); },

  // ---------- tax board ----------
  async taxes(body) { return await taxYear(body); },
  async "add-expense"(body, user) { return await addExpense(body, user); },
  async "remove-expense"(body) { return await removeExpense(body); },

  // ---------- where sign-ups come from (?ref= links) ----------
  async sources() {
    const [people, jobs] = await Promise.all([
      all("profiles", "id, is_driver, ref_source, created_at"),
      all("jobs", "customer_id, status, price, tip, payment_status"),
    ]);
    const rows = {};
    for (const p of people) {
      const k = p.ref_source || "(no link)";
      const r = (rows[k] ||= { source: k, signups: 0, customers: 0, drivers: 0, bookedCustomers: 0, revenue: 0, last7: 0 });
      r.signups += 1;
      if (p.is_driver) r.drivers += 1; else r.customers += 1;
      if (Date.now() - new Date(p.created_at).getTime() < 7 * 864e5) r.last7 += 1;
      const done = jobs.filter((j) => j.customer_id === p.id && j.status === "completed");
      if (done.length) r.bookedCustomers += 1;
      r.revenue = round2(r.revenue + done.filter((j) => j.payment_status === "captured").reduce((s, j) => s + num(j.price) + num(j.tip), 0));
    }
    return { sources: Object.values(rows).sort((a, b) => b.signups - a.signups) };
  },

  // ---------- snow alerts ----------
  async "snow-forecast"() { return await forecastSnow({ fresh: true }); },
  async "snow-alert"({ title, body, audience }) {
    const msg = { title: String(title || "").slice(0, 80), body: String(body || "").slice(0, 160) };
    if (!msg.title) throw new HttpError(400, "Add a title");
    return await sendSnowAlert({
      customers: audience === "customers" || audience === "all" ? msg : null,
      drivers: audience === "drivers" || audience === "all" ? msg : null,
    });
  },

  // One job's property map, the same pictures its driver sees. Loaded when a job is opened,
  // so the job lists stay small.
  async "job-map"({ id }) {
    const [job] = await all("jobs", "lat, lng, site, quote, job_type, offer, price, discount, callout_fee, drift_fee", (q) => q.eq("id", id));
    if (!job) throw new HttpError(404, "Job not found");
    const site = job.site || {}, extras = Array.isArray(job.quote?.extras) ? job.quote.extras : [];
    return {
      mapImg: site.mapImg || null, shovelImg: site.shovelImg || null, features: site.features || [],
      center: site.center || (job.lat != null && job.lng != null ? { lat: job.lat, lng: job.lng } : null),
      zones: site.zones || [], hazards: site.hazards || [], sqft: site.sqft || 0,
      shovel: extras.some((x) => x?.type === "shovel"),
      addOns: addOnWords(job.job_type, job.quote, job.offer), parts: priceParts(job),
    };
  },

  // Private viewing links for one job's before/after photos.
  async "job-photos"({ id }) {
    const [job] = await all("jobs", "photos", (q) => q.eq("id", id));
    if (!job) throw new HttpError(404, "Job not found");
    const out = {};
    for (const phase of ["before", "after"]) {
      out[phase] = await Promise.all((job.photos?.[phase] || []).filter((p) => p.path).map((p) => signed("job-photos", p.path)));
    }
    return out;
  },
};
