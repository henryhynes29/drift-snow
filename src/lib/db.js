// Data helpers for DRIFT — thin wrappers over Supabase.
// Each returns a friendly shape and is a safe no-op when Supabase isn't set up,
// so callers can be wired in gradually without breaking the demo.
import { supabase, supabaseEnabled } from "./supabase.js";
import { fetchDriverCards } from "./payments.js";
import { shovelMapUrl } from "../mapConfig.js";
import { visibleJobs } from "./preview.js";

const isUuid = (v) => typeof v === "string" &&
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);
const off = () => ({ data: null, error: { message: "Supabase not configured" } });

// ---------- Properties ----------
export async function getMyProperties(ownerId) {
  if (!supabaseEnabled) return off();
  return supabase.from("properties").select("*").eq("owner_id", ownerId).order("created_at");
}
export async function saveProperty(p) {
  if (!supabaseEnabled) return off();
  return supabase.from("properties").upsert(p).select().single();
}
export async function setAutoPlow(propertyId, on, thresholdInches) {
  if (!supabaseEnabled) return off();
  return supabase.from("properties")
    .update({ auto_plow: on, auto_plow_threshold: thresholdInches })
    .eq("id", propertyId);
}

// A permanent id for a new property, so saving it again updates it instead of copying it.
export function newPropertyId() {
  if (typeof crypto !== "undefined" && crypto.randomUUID) return crypto.randomUUID();
  return "xxxxxxxx-xxxx-4xxx-8xxx-xxxxxxxxxxxx".replace(/x/g, () => Math.floor(Math.random() * 16).toString(16));
}
// Driveways mapped before this version (guest drafts) have ids like "p1735..." — give them real ones.
export const withPropertyIds = (props) => (props || []).map((p) => (isUuid(p.id) ? p : { ...p, id: newPropertyId() }));

// ---- map between the app's property shape and DB columns ----
function toPropRow(p, ownerId) {
  return {
    id: p.id,
    owner_id: ownerId,
    label: p.label || "Home",
    address: p.addr || null,
    lat: p.lat ?? null,
    lng: p.lng ?? null,
    center: p.center || null,
    features: p.features || [],
    sqft: p.sqft || 0,
    grade: p.grade || "flat",
    hazards: p.hazards || [],
    shared: !!p.shared,
    map_img: p.mapImg || null,
    instructions: p.instructions || null,
    zones: p.zones || [],
    size: p.size || null,
    // auto-plow is saved on its own (setAutoPlow), so saving the map never changes it
  };
}
export function fromPropRow(r) {
  return {
    id: r.id,
    label: r.label,
    addr: r.address,
    lat: r.lat, lng: r.lng,
    center: r.center,
    features: r.features || [],
    sqft: r.sqft || 0,
    grade: r.grade || "flat",
    hazards: r.hazards || [],
    shared: !!r.shared,
    mapImg: r.map_img,
    instructions: r.instructions,
    zones: r.zones || [],
    size: r.size || null,
    autoPlow: !!r.auto_plow,
    autoPlowThreshold: r.auto_plow_threshold ?? 2,
  };
}

// Load a user's properties, mapped to the app's shape.
export async function loadProperties(userId) {
  if (!supabaseEnabled || !userId) return { data: [] };
  const { data, error } = await supabase.from("properties")
    .select("*").eq("owner_id", userId).order("created_at");
  return { data: (data || []).map(fromPropRow), error };
}

// Save each property in place (update it, or add it if it's new). Never deletes: the old
// delete-then-insert lost the driveway for good if the signal dropped in between.
// Retries a few times for weak storm signal.
export async function saveProperties(userId, appProps) {
  if (!supabaseEnabled || !userId) return { error: null };
  let error = null;
  for (const p of appProps || []) {
    if (!isUuid(p.id)) continue;
    let res = null;
    for (let i = 0; i < 4; i++) {
      if (i) await new Promise((f) => setTimeout(f, 1500 * i));
      res = await supabase.from("properties").upsert(toPropRow(p, userId));
      if (!res.error) break;
    }
    if (res?.error) error = res.error;
  }
  return { error };
}

// Every booking carries a full copy of the driveway. If an account has bookings but no
// saved property (it was lost), rebuild the property from the newest booking per address.
export async function propertiesFromJobs(userId) {
  if (!supabaseEnabled || !isUuid(userId)) return [];
  const { data } = await supabase.from("jobs").select("address, lat, lng, site, instructions, created_at")
    .eq("customer_id", userId).order("created_at", { ascending: false }).limit(20);
  const seen = new Set(), out = [];
  for (const r of data || []) {
    const s = r.site || {}, key = (r.address || "").trim().toLowerCase();
    if (!key || seen.has(key) || !(s.center || r.lat != null) || !(s.features?.length || s.zones?.length || s.sqft)) continue;
    seen.add(key);
    out.push({ id: newPropertyId(), label: s.label || "Home", addr: r.address, lat: r.lat, lng: r.lng,
      center: s.center || { lat: r.lat, lng: r.lng }, features: s.features || [], zones: s.zones || [],
      hazards: s.hazards || [], grade: s.grade || "flat", mapImg: s.mapImg || null, sqft: s.sqft || 0,
      size: s.size || null, shared: false, instructions: r.instructions || null });
  }
  return out;
}

// ---------- Jobs ----------

export async function createJob(job) {
  if (!supabaseEnabled) return off();
  return supabase.from("jobs").insert(job).select().single();
}
export async function updateJob(id, patch) {
  if (!supabaseEnabled) return off();
  return supabase.from("jobs").update(patch).eq("id", id).select().single();
}

// Map an in-app order to a jobs row and insert it.
// We only send the customer's OFFER — the database computes the total, the
// driver's pay and DRIFT's fee itself (see supabase/dispatch.sql), so a
// tampered phone can't change what anyone pays or earns.
// Also sends a snapshot of the property so drivers can see what they'd accept.
export async function createJobFromOrder(order, customerId) {
  if (!supabaseEnabled || !customerId) return { data: null };
  const q = order?.quote || {};
  const p = order?.property || {};
  const center = p.center || (typeof p.lat === "number" ? { lat: p.lat, lng: p.lng } : null);
  const shovelOnly = order?.jobType === "sidewalk";
  const row = {
    property_id: null,            // the job carries its own snapshot of the property (site) instead
    customer_id: customerId,
    job_type: order?.jobType || "driveway",
    tool: order?.tool || q.tool || null,
    salt: !!q.salt,
    instructions: p.instructions || null,
    quote: q,
    offer: q.offer ?? q.baseAmount ?? null,
    // Promo + attribution. The server honors the discount off the offer once the
    // add-promo migration adds these columns + trigger; the quote snapshot above
    // also records promoCode/discount regardless.
    promo_code: q.promoCode || null,
    discount: q.discount || 0,
    source: (() => { try { return localStorage.getItem("drift.source") || null; } catch { return null; } })(),
    address: p.addr || null,
    lat: center?.lat ?? null,
    lng: center?.lng ?? null,
    // A shoveling-only job carries just the shoveling areas + hazards, never the plow map.
    site: {
      label: p.label || null, center, features: shovelOnly ? (p.features || []).filter((f) => ["shovel", "hazard"].includes(f.properties?.mode)) : p.features || [], zones: shovelOnly ? [] : p.zones || [],
      hazards: p.hazards || [], grade: p.grade || "flat", mapImg: (shovelOnly ? shovelMapUrl(p.features, center) : p.mapImg) || null,
      shovelImg: shovelMapUrl(p.features, center),
      sqft: (shovelOnly ? q.sqft : p.sqft) || 0, size: order?.size || null, emergency: !!order?.emergency,
    },
    eta_minutes: order?.eta ?? null,
    scheduled_for: order?.scheduledFor ? new Date(order.scheduledFor).toISOString() : null,
  };
  // A scheduled booking is NOT a live job — it must be born 'scheduled' (with a
  // window), so it goes to the scheduled route board, never the live open-jobs
  // feed, and drivers see "tomorrow 1–3", not "plow now".
  if (order?.scheduledFor) {
    row.status = "scheduled";
    row.window_end = order?.windowEnd
      ? new Date(order.windowEnd).toISOString()
      : new Date(new Date(order.scheduledFor).getTime() + 2 * 3600 * 1000).toISOString();
  }
  try { return await supabase.from("jobs").insert(row).select().single(); }
  catch (e) { return { error: e }; }
}

// ---------- Live dispatch ----------
// Turn a jobs row back into the app's order shape (used by both sides).
export function rowToOrder(r, driver) {
  const site = r.site || {};
  const statusToState = { requested: "requested", accepted: "accepted", enroute: "enroute",
    plowing: "plowing", completed: "arrived_done", cancelled: "cancelled", expired: "expired" };
  const quote = { ...(r.quote || {}), offer: Number(r.offer), baseAmount: Number(r.offer),
    calloutFee: Number(r.callout_fee), driftFee: Number(r.drift_fee),
    riderTotal: Number(r.price), driverPay: Number(r.driver_pay) };
  return {
    id: r.id, jobId: r.id, state: statusToState[r.status] || r.status,
    jobType: r.job_type, tool: r.tool, quote,
    size: site.size || r.quote?.size || null,
    property: { id: r.property_id, label: site.label, addr: r.address, center: site.center,
      lat: r.lat, lng: r.lng, features: site.features || [], zones: site.zones || [],
      hazards: site.hazards || [], grade: site.grade || "flat", mapImg: site.mapImg || null, shovelImg: site.shovelImg || null,
      sqft: site.sqft || 0, instructions: r.instructions },
    emergency: !!site.emergency,
    customerId: r.customer_id, driverId: r.driver_id || null,
    driver: driver || null,
    createdAt: new Date(r.created_at).getTime(),
    expiresAt: r.expires_at ? new Date(r.expires_at).getTime() : null,
    stale: !!r.stale,
    eta: r.eta_minutes, photos: r.photos || { before: [], after: [] },
    paymentStatus: r.payment_status || "not_required", payoutStatus: r.payout_status || "none",
    exclusiveUntil: r.exclusive_until ? new Date(r.exclusive_until).getTime() : null,
    scheduledFor: r.scheduled_for ? new Date(r.scheduled_for).getTime() : null,
    windowEnd: r.window_end ? new Date(r.window_end).getTime() : null,
    checkedInAt: r.checked_in_at ? new Date(r.checked_in_at).getTime() : null,
    arrivedAt: r.arrived_at ? new Date(r.arrived_at).getTime() : null,
    confirmAskedAt: r.confirm_asked_at ? new Date(r.confirm_asked_at).getTime() : null,
    disputedAt: r.disputed_at ? new Date(r.disputed_at).getTime() : null,
    completedBy: r.completed_by || null, handoff: r.quote?.handoff || null, tip: Number(r.tip || 0),
    lat: r.lat, lng: r.lng, address: r.address, driverPay: Number(r.driver_pay || 0),
    preferredDriverIds: r.preferred_driver_ids || [],
    timeline: [{ k: "requested", t: "now", label: "Request sent" }],
    live: true,
  };
}

export async function fetchJob(jobId) {
  if (!supabaseEnabled || !isUuid(jobId)) return { data: null };
  return supabase.from("jobs").select("*").eq("id", jobId).maybeSingle();
}

// The open-job pool a driver sees while online (the database only returns
// jobs nobody has taken yet that haven't expired, and only to drivers).
// Open on-demand board. We show jobs that are still in their offer window AND
// jobs whose window lapsed recently (grace period) but are still unclaimed and
// unexpired in the DB — so a late-arriving driver can still rescue a job the
// auto-expiry (cron) hasn't swept yet. A job older than the grace window is
// treated as abandoned and hidden. Recently-lapsed jobs carry stale:true.
const OPEN_GRACE_MS = 3 * 60 * 60 * 1000;  // 3h past expiry still rescuable
export async function listOpenJobs() {
  if (!supabaseEnabled) return { data: [] };
  const graceFloor = new Date(Date.now() - OPEN_GRACE_MS).toISOString();
  const { data, error } = await supabase.from("jobs").select("*")
    .eq("status", "requested").is("driver_id", null)
    .gt("expires_at", graceFloor)
    .order("created_at", { ascending: true }).limit(40);
  const now = Date.now();
  const rows = visibleJobs(data).map(r => ({
    ...r,
    stale: r.expires_at ? new Date(r.expires_at).getTime() < now : false,
  }));
  return { data: rows, error };
}

// What a driver sees on the LIVE map: every open on-demand job, plus scheduled jobs
// nobody has claimed whose window starts within 30 minutes (or is already running).
// The scheduled part is an extra: if it can't load, the live jobs still show.
export const SCHED_LIVE_MIN = 30;
export async function listLiveBoard() {
  const now = Date.now();
  const due = supabaseEnabled
    ? Promise.resolve(supabase.from("jobs").select("*")
        .eq("status", "scheduled").is("driver_id", null)
        .in("payment_status", ["authorized", "not_required"])
        .lte("scheduled_for", new Date(now + SCHED_LIVE_MIN * 60e3).toISOString())
        .gt("window_end", new Date(now).toISOString())
        .order("scheduled_for", { ascending: true }).limit(40)).catch(() => ({ data: [] }))
    : { data: [] };
  const [live, sched] = await Promise.all([listOpenJobs(), due]);
  return { data: [...(live.data || []), ...visibleJobs(sched.data)], error: live.error };
}

// Calls back whenever the jobs table changes in a way this driver can see.
// Also re-checks every 15s, because taken/expired jobs vanish silently.
export function subscribeOpenJobs(onChange) {
  if (!supabaseEnabled) return () => {};
  const ch = supabase.channel("open-jobs-" + Math.random().toString(36).slice(2))
    .on("postgres_changes", { event: "*", schema: "public", table: "jobs" }, () => onChange())
    .subscribe();
  const iv = setInterval(onChange, 15000);
  return () => { clearInterval(iv); supabase.removeChannel(ch); };
}

// Scheduled plows a driver can see: open ones (for building a route) and their own.
// All scheduled jobs in their window — the driver screen splits this into
// "my route" (jobs I claimed) and the open board. Returns claimed + unclaimed;
// the component filters each section (see ScheduledBoard). We keep status +
// window here; payment/ownership filtering for the OPEN list happens there so it
// doesn't also hide jobs already on my route.
export async function listScheduledJobs() {
  if (!supabaseEnabled) return { data: [] };
  const { data, error } = await supabase.from("jobs").select("*")
    .eq("status", "scheduled").gt("window_end", new Date().toISOString())
    .order("scheduled_for", { ascending: true }).limit(100);
  return { data: visibleJobs(data), error };
}
// A driver's live jobs in the order they'll do them (the one in progress first).
export async function listMyQueue(userId) {
  if (!supabaseEnabled || !isUuid(userId)) return { data: [] };
  const { data } = await supabase.from("jobs").select("*").eq("driver_id", userId)
    .in("status", ["accepted", "enroute", "plowing"]).order("accepted_at", { ascending: true });
  const rank = { plowing: 0, enroute: 1, accepted: 2 };
  // A job handed to DRIFT to settle is off the driver's plate.
  return { data: (data || []).filter((r) => !r.quote?.handoff).sort((a, b) => rank[a.status] - rank[b.status] || new Date(a.accepted_at) - new Date(b.accepted_at)) };
}
// Customer: how many of your driver's jobs come before yours.
export async function queuePosition(jobId) {
  if (!supabaseEnabled || !isUuid(jobId)) return 0;
  const { data } = await supabase.rpc("queue_position", { p_job: jobId });
  return Number(data || 0);
}
// Customer: your most recent finished job (for one-tap "Book again").
export async function lastCompletedJob(userId) {
  if (!supabaseEnabled || !isUuid(userId)) return null;
  const { data } = await supabase.from("jobs").select("id, job_type, quote, property_id, address, site, completed_at")
    .eq("customer_id", userId).eq("status", "completed").order("completed_at", { ascending: false }).limit(1);
  return (data || [])[0] || null;
}

// First tap wins. Returns { data: jobId } if you got it, { data: null } if
// another driver got there first or it expired.
export async function claimJob(jobId) {
  if (!supabaseEnabled || !isUuid(jobId)) return { data: null };
  return supabase.rpc("claim_job", { p_job: jobId });
}
// Rescue-claim: for a job whose offer window lapsed recently (grace window) but
// is still unclaimed. Server (claim_rescue) enforces the same atomic "first tap
// wins" and the grace limit. Falls back to claim_job if the fn isn't installed.
export async function claimRescue(jobId) {
  if (!supabaseEnabled || !isUuid(jobId)) return { data: null };
  const res = await supabase.rpc("claim_rescue", { p_job: jobId });
  // If the function doesn't exist yet (patch not run), try the normal path.
  if (res.error && /function.*claim_rescue|does not exist|not find/i.test(res.error.message || "")) {
    return supabase.rpc("claim_job", { p_job: jobId });
  }
  return res;
}

export async function getProfile(userId) {
  if (!supabaseEnabled || !isUuid(userId)) return { data: null };
  return supabase.from("public_profiles").select("id, name, truck, tools, rating, ratings_count, jobs_count, tier, rig_photo").eq("id", userId).maybeSingle();
}
// Profile row -> the driver card the customer sees.
export function profileToDriver(p) {
  if (!p) return null;
  return { id: p.id, name: p.name || "Your driver", truck: p.truck || "Plow truck",
    tools: p.tools || [], rating: p.rating == null ? null : Number(p.rating).toFixed(1), reviews: p.ratings_count || 0, jobs: p.jobs_count || 0, tier: p.tier || "",
    lateCancels: p.late_cancels || 0, home: p.home_lat != null ? { lat: p.home_lat, lng: p.home_lng } : null, homeRadius: p.home_radius_mi ?? null, areaAlerts: p.area_alerts !== false,
    rigPhoto: p.rig_photo || null, photoUrl: p.photo_url || null,
    serviceCities: Array.isArray(p.service_cities) ? p.service_cities : [],
    payoutMethod: p.payout_method || "bank", payoutHandle: p.payout_handle || "" };
}

// Customer: the drivers on my jobs -> { [driver id]: driver card }. Goes through the server because
// profiles are private. Anyone it can't load is simply missing from the result.
export async function driverCards(ids) {
  const want = [...new Set((ids || []).filter(isUuid))];
  if (!supabaseEnabled || !want.length) return {};
  try {
    const { drivers } = await fetchDriverCards(want);
    return Object.fromEntries((drivers || []).map((p) => [p.id, profileToDriver(p)]));
  } catch { return {}; }
}

// Switch a driver online/offline (and mark them as a driver after they sign the
// contractor agreement). The database refuses is_driver without a signed agreement.
export async function setDriverStatus(userId, patch) {
  if (!supabaseEnabled || !isUuid(userId)) return { data: null };
  return supabase.from("profiles").update(patch).eq("id", userId);
}
export async function becomeDriver(userId, { name, phone, truck, tools }, legalRec) {
  if (!supabaseEnabled || !isUuid(userId)) return { data: null };
  const patch = { is_driver: true, role: "driver", truck: truck || null, tools: tools || [] };
  if (name) patch.name = name;
  if (phone) patch.phone = phone;
  let res = await setDriverStatus(userId, patch);
  if (res?.error && legalRec) {           // agreement row not saved yet — save it, then retry
    await recordLegalAcceptance(userId, legalRec);
    res = await setDriverStatus(userId, patch);
  }
  return res;
}

// The job you're in the middle of (customer or driver) — so a refresh or a
// dead phone battery doesn't lose it.
export async function loadActiveJob(userId) {
  if (!supabaseEnabled || !isUuid(userId)) return { data: null };
  const { data } = await supabase.from("jobs").select("*")
    .or(`customer_id.eq.${userId},driver_id.eq.${userId}`)
    .in("status", ["requested", "scheduled", "accepted", "enroute", "plowing"])
    .order("created_at", { ascending: false }).limit(10);
  const now = Date.now();
  const rows = (data || []).filter(r =>
    (r.status === "requested" ? r.customer_id === userId && new Date(r.expires_at).getTime() > now
      : r.status === "scheduled" ? r.customer_id === userId   // a driver's scheduled jobs live on their route, not here
      : true));
  // a driver with several jobs: the one in progress first, then the oldest accepted
  const rank = { plowing: 0, enroute: 1, accepted: 2, requested: 3, scheduled: 4 };
  const mineAsDriver = rows.filter(r => r.driver_id === userId && !r.quote?.handoff)
    .sort((a, b) => rank[a.status] - rank[b.status] || new Date(a.accepted_at || 0) - new Date(b.accepted_at || 0));
  return { data: mineAsDriver[0]
    || rows.find(r => r.customer_id === userId && ["accepted", "enroute", "plowing"].includes(r.status))   // a driver's coming: that one first
    || rows.find(r => r.customer_id === userId) || null };
}

// A finished plow the customer hasn't rated, tipped or closed yet (last 3 days), so the
// "all done" screen still shows if the app was closed when the driver finished.
export async function loadUnseenReceipt(userId, isClosed = () => false) {
  if (!supabaseEnabled || !isUuid(userId)) return null;
  const since = new Date(Date.now() - 3 * 864e5).toISOString();
  const { data } = await supabase.from("jobs").select("*").eq("customer_id", userId).eq("status", "completed")
    .gte("completed_at", since).order("completed_at", { ascending: false }).limit(5);
  const rows = (data || []).filter((r) => !Number(r.tip || 0) && !isClosed(r.id));
  if (!rows.length) return null;
  const { data: rated, error } = await supabase.from("ratings").select("job_id").eq("rater_id", userId).in("job_id", rows.map((r) => r.id));
  if (error) return null;
  const done = new Set((rated || []).map((x) => x.job_id));
  return rows.find((r) => !done.has(r.id)) || null;
}
// The stars this customer already gave a job (null if none).
export async function myRating(jobId, userId) {
  if (!supabaseEnabled || !isUuid(jobId) || !isUuid(userId)) return null;
  const { data } = await supabase.from("ratings").select("stars").eq("job_id", jobId).eq("rater_id", userId).limit(1);
  return data?.[0]?.stars || null;
}

// Real history for a signed-in account: finished jobs (as customer and as driver),
// plus the driver's earnings for today / this week / the last 7 days.
export async function loadAccountStats(userId) {
  if (!supabaseEnabled || !isUuid(userId)) return null;
  const { data } = await supabase.from("jobs")
    .select("id, job_type, price, driver_pay, tip, completed_at, created_at, photos, site, quote, address, customer_id, driver_id")
    .or(`customer_id.eq.${userId},driver_id.eq.${userId}`)
    .eq("status", "completed")
    .order("completed_at", { ascending: false }).limit(60);
  const rows = data || [];
  // names of the other person on each job (allowed: you share a job with them)
  const others = [...new Set(rows.map(r => (r.customer_id === userId ? r.driver_id : r.customer_id)).filter(Boolean))];
  let names = {};
  if (others.length) {
    const cards = await driverCards(others);
    Object.values(cards).forEach(p => { names[p.id] = p.name; });
  }
  const when = (r) => new Date(r.completed_at || r.created_at);
  const fmt = (d) => {
    const today = new Date(); today.setHours(0, 0, 0, 0);
    const day = new Date(d); day.setHours(0, 0, 0, 0);
    const diff = Math.round((today - day) / 864e5);
    return diff === 0 ? "Today" : diff === 1 ? "Yesterday" : d.toLocaleDateString(undefined, { month: "short", day: "numeric" });
  };
  const history = rows.filter(r => r.customer_id === userId).map(r => ({
    id: r.id, date: fmt(when(r)), size: r.site?.size?.label || "", jobType: r.job_type,
    total: Number(r.price || 0) + Number(r.tip || 0), driver: (names[r.driver_id] || "Your driver").split(" ")[0],
    rating: 0, photos: r.photos || null, address: r.address, completedAt: r.completed_at,
  }));
  const mine = rows.filter(r => r.driver_id === userId);
  const pay = (r) => Number(r.driver_pay || 0) + Number(r.tip || 0);
  const start = new Date(); start.setHours(0, 0, 0, 0);
  const weekStart = new Date(start); weekStart.setDate(start.getDate() - ((start.getDay() + 6) % 7)); // Monday
  const round = (v) => Math.round(v * 100) / 100;
  const payouts = [];
  for (let i = 6; i >= 0; i--) {
    const d0 = new Date(start); d0.setDate(start.getDate() - i);
    const d1 = new Date(d0); d1.setDate(d0.getDate() + 1);
    payouts.push({ d: d0.toLocaleDateString(undefined, { weekday: "short" }),
      amt: round(mine.filter(r => when(r) >= d0 && when(r) < d1).reduce((s, r) => s + pay(r), 0)) });
  }
  // All-time driver earnings: a true sum of driver_pay + tip across every
  // completed job (not just the last 60), so the lifetime tile is real.
  let lifetimeEarned = 0, lifetimeJobs = 0;
  try {
    const { data: all } = await supabase.from("jobs")
      .select("driver_pay, tip").eq("driver_id", userId).eq("status", "completed");
    (all || []).forEach(r => { lifetimeEarned += Number(r.driver_pay || 0) + Number(r.tip || 0); });
    lifetimeJobs = (all || []).length;
  } catch { /* fall back to profile jobs_count in the UI */ }
  // Last payout DRIFT sent them (for the "You were paid" receipt on the Earn tab).
  let lastPaid = null;
  try {
    const { data: lp } = await supabase.from("manual_payouts")
      .select("amount, method, handle, marked_paid_at").eq("driver_id", userId)
      .order("marked_paid_at", { ascending: false }).limit(1).maybeSingle();
    if (lp) lastPaid = { amount: Number(lp.amount || 0), method: lp.method, handle: lp.handle, at: lp.marked_paid_at };
  } catch { /* no payout history yet */ }
  const earnings = {
    today: round(mine.filter(r => when(r) >= start).reduce((s, r) => s + pay(r), 0)),
    week: round(mine.filter(r => when(r) >= weekStart).reduce((s, r) => s + pay(r), 0)),
    jobsToday: mine.filter(r => when(r) >= start).length,
    jobsWeek: mine.filter(r => when(r) >= weekStart).length,
    lifetimeEarned: round(lifetimeEarned),
    lifetimeJobs,
    lastPaid,
    payouts,
  };
  // Discounts are one per customer, whatever phone they're on (the server enforces the same rule).
  const promoUsed = rows.some((r) => r.customer_id === userId && Number(r.quote?.discount || 0) > 0);
  return { history, earnings, promoUsed };
}

export async function cancelJob(jobId) { return patchJob(jobId, { status: "cancelled" }); }
export async function expireJob(jobId) {
  if (!supabaseEnabled || !isUuid(jobId)) return { data: null };
  return supabase.from("jobs").update({ status: "expired" }).eq("id", jobId).eq("status", "requested");
}

// Patch a persisted job by id (no-op unless it's a real Supabase uuid).
export async function patchJob(jobId, patch) {
  if (!supabaseEnabled || !isUuid(jobId)) return { data: null };
  try { return await updateJob(jobId, patch); }
  catch (e) { return { error: e }; }
}
export async function openJobs() {
  // the dispatch pool a driver sees when online
  if (!supabaseEnabled) return off();
  return supabase.from("jobs").select("*, properties(*)")
    .is("driver_id", null).eq("status", "requested").order("created_at");
}
export async function myJobs(userId) {
  if (!supabaseEnabled) return off();
  return supabase.from("jobs").select("*, properties(*)")
    .or(`customer_id.eq.${userId},driver_id.eq.${userId}`).order("created_at", { ascending: false });
}
// A customer's own upcoming scheduled plows, with the assigned driver's first name
// and whether they've checked in — so the customer can see "claimed" vs "waiting".
export async function myScheduledJobs(userId) {
  if (!supabaseEnabled || !isUuid(userId)) return { data: [] };
  const { data, error } = await supabase.from("jobs")
    .select("*")
    .eq("customer_id", userId).eq("status", "scheduled")
    .gt("window_end", new Date().toISOString())
    .order("scheduled_for", { ascending: true });
  const cards = await driverCards((data || []).map((r) => r.driver_id));
  return { data: (data || []).map((r) => ({
    ...rowToOrder(r),
    claimed: !!r.driver_id,
    checkedIn: !!r.checked_in_at,
    driverName: cards[r.driver_id]?.name || null,
    driver: cards[r.driver_id] || null,
  })), error };
}
// Customer: bookings from the last 3 days that didn't finish (waiting, on the way, cancelled,
// ran out), so they can tell DRIFT about one. Finished jobs use the photo report instead.
export async function myUnfinishedBookings(userId) {
  if (!supabaseEnabled || !isUuid(userId)) return [];
  const now = Date.now();
  const { data } = await supabase.from("jobs").select("*").eq("customer_id", userId).neq("status", "completed")
    .order("created_at", { ascending: false }).limit(15);
  return (data || []).filter((r) => now - Math.max(...[r.created_at, r.scheduled_for].map((t) => (t ? new Date(t).getTime() : 0))) < 72 * 3600e3)
    .slice(0, 6).map((r) => ({ ...rowToOrder(r), status: r.status }));
}

// Customer: every plow that's still going (waiting, scheduled, on the way, plowing), newest
// first, plus the last request that ran out with no driver in the past 12 hours.
export async function myActivePlows(userId) {
  if (!supabaseEnabled || !isUuid(userId)) return { data: [], expired: null };
  const now = Date.now(), ms = (t) => (t ? new Date(t).getTime() : 0);
  const { data, error } = await supabase.from("jobs").select("*").eq("customer_id", userId)
    .in("status", ["requested", "scheduled", "accepted", "enroute", "plowing", "expired"])
    .order("created_at", { ascending: false }).limit(20);
  if (error) return { data: [], expired: null, error };
  const live = (r) => (r.status === "requested" ? ms(r.expires_at) > now : r.status === "scheduled" ? ms(r.window_end) > now : r.status !== "expired");
  const rows = (data || []).filter(live);
  const ids = [...new Set(rows.map((r) => r.driver_id).filter(Boolean))];
  const people = await driverCards(ids);
  const gone = (data || []).find((r) => !live(r) && now - Math.max(ms(r.expires_at), ms(r.window_end)) < 12 * 3600e3);
  return { data: rows.map((r) => rowToOrder(r, people[r.driver_id] || null)), expired: gone ? rowToOrder(gone) : null, error: null };
}

// live updates for a single job (status changes, driver position, etc.)
export function subscribeToJob(jobId, onChange) {
  if (!supabaseEnabled) return () => {};
  const ch = supabase.channel(`job:${jobId}`)
    .on("postgres_changes", { event: "*", schema: "public", table: "jobs", filter: `id=eq.${jobId}` },
        (payload) => onChange(payload.new))
    .subscribe();
  return () => supabase.removeChannel(ch);
}

// ---------- Messages ----------
export async function sendMessage(jobId, senderId, body) {
  if (!supabaseEnabled) return off();
  return supabase.from("messages").insert({ job_id: jobId, sender_id: senderId, body }).select().single();
}
export async function loadMessages(jobId) {
  if (!supabaseEnabled || !isUuid(jobId)) return { data: [] };
  const { data } = await supabase.from("messages").select("*").eq("job_id", jobId).order("created_at");
  return { data: data || [] };
}
export function subscribeToMessages(jobId, onMessage) {
  if (!supabaseEnabled) return () => {};
  // A name of its own each time: the same chat can be open twice, and reusing a live channel throws.
  const ch = supabase.channel(`msgs:${jobId}:${Math.random().toString(36).slice(2)}`)
    .on("postgres_changes", { event: "INSERT", schema: "public", table: "messages", filter: `job_id=eq.${jobId}` },
        (payload) => onMessage(payload.new))
    .subscribe();
  return () => supabase.removeChannel(ch);
}

// ---------- Driver presence (while online) ----------
// The phone checks in about once a minute. Returns the server's view, so the app
// notices when it was switched offline (idle or lost signal).
export async function driverHeartbeat(userId, loc) {
  if (!supabaseEnabled || !isUuid(userId)) return { data: null };
  if (loc) supabase.from("driver_locations").upsert({ driver_id: userId, lng: loc.lng, lat: loc.lat, heading: loc.heading || 0,
    updated_at: new Date().toISOString() }).then(() => {}, () => {});
  return supabase.from("profiles").update({ last_seen_at: new Date().toISOString() }).eq("id", userId)
    .select("is_online, offline_reason, idle_warned_at, active_at, online_since").maybeSingle();
}

// ---------- Referrals ----------
// The signed-in user's referral code + how their invites are doing.
export async function loadReferral(userId) {
  if (!supabaseEnabled || !isUuid(userId)) return null;
  try {
    const [{ data: me }, { data: refs }] = await Promise.all([
      supabase.from("profiles").select("referral_code").eq("id", userId).maybeSingle(),
      supabase.from("referrals").select("status, kind, created_at, earned_at, redeemed_at").eq("referrer_id", userId),
    ]);
    const rows = refs || [];
    return {
      code: me?.referral_code || null,
      invited: rows.length,
      joined: rows.filter(r => r.status === "joined").length,
      earned: rows.filter(r => r.status === "earned").length,      // unredeemed rewards available now
      redeemed: rows.filter(r => r.status === "redeemed").length,
    };
  } catch { return null; }
}
// Record that this (new) user arrived with someone's code. Safe to call once after signup.
export async function recordReferral(code, userId) {
  if (!supabaseEnabled || !isUuid(userId) || !code) return { data: false };
  try { const { data } = await supabase.rpc("record_referral", { p_code: code, p_invitee: userId }); return { data: !!data }; }
  catch (e) { return { error: e }; }
}

// ---------- Customer presence ----------
// A light "I'm in the app" ping so the owner's Live board can show who's active
// now. Just bumps last_seen_at; no location, no status.
export async function customerHeartbeat(userId, { installed, notifs } = {}) {
  if (!supabaseEnabled || !isUuid(userId)) return { data: null };
  const patch = { last_seen_at: new Date().toISOString() };
  // Track adoption: is DRIFT on their home screen, and are notifications on?
  if (typeof installed === "boolean") patch.app_installed = installed;
  if (typeof notifs === "boolean") patch.notifs_on = notifs;
  return supabase.from("profiles").update(patch).eq("id", userId)
    .then(() => ({ data: true }), () => ({ data: null }));
}

// ---------- Driver location (live tracking) ----------
export async function pushDriverLocation(driverId, lng, lat, heading) {
  if (!supabaseEnabled) return off();
  return supabase.from("driver_locations")
    .upsert({ driver_id: driverId, lng, lat, heading, updated_at: new Date().toISOString() });
}
export function subscribeToDriverLocation(driverId, onMove) {
  if (!supabaseEnabled) return () => {};
  const ch = supabase.channel(`loc:${driverId}`)
    .on("postgres_changes", { event: "*", schema: "public", table: "driver_locations", filter: `driver_id=eq.${driverId}` },
        (payload) => onMove(payload.new))
    .subscribe();
  return () => supabase.removeChannel(ch);
}

// ---------- Ratings ----------
export async function rateJob({ jobId, raterId, rateeId, stars, comment, publicOk }) {
  if (!supabaseEnabled || !isUuid(jobId) || !isUuid(rateeId)) return off();
  const text = (comment || "").trim().slice(0, 500) || null;
  const row = { job_id: jobId, rater_id: raterId, ratee_id: rateeId, stars, comment: text };
  if (publicOk) row.public_ok = true;   // only sent when they ticked the box
  return supabase.from("ratings").insert(row);
}

// ---------- favorite drivers ----------
// Favorites get first dibs (2 minutes) on this customer's offers.
export async function listFavorites(userId) {
  if (!supabaseEnabled || !isUuid(userId)) return [];
  const { data } = await supabase.from("favorite_drivers").select("driver_id, created_at").eq("customer_id", userId);
  const ids = (data || []).map((f) => f.driver_id);
  if (!ids.length) return [];
  const cards = await driverCards(ids);
  // Still list a favorite whose details didn't load, so first dibs and "remove" keep working.
  return ids.map((id) => cards[id] || { id, name: "Your driver", truck: "Plow truck", tools: [], rating: null, reviews: 0, jobs: 0 });
}
export async function addFavorite(userId, driverId) {
  if (!supabaseEnabled || !isUuid(userId) || !isUuid(driverId)) return off();
  return supabase.from("favorite_drivers").upsert({ customer_id: userId, driver_id: driverId }, { onConflict: "customer_id,driver_id", ignoreDuplicates: true });
}
export async function removeFavorite(userId, driverId) {
  if (!supabaseEnabled || !isUuid(userId) || !isUuid(driverId)) return off();
  return supabase.from("favorite_drivers").delete().eq("customer_id", userId).eq("driver_id", driverId);
}

// Snow alerts on/off for this account (the phone also has to allow notifications).
export async function setSnowAlerts(userId, on) {
  if (!supabaseEnabled || !isUuid(userId)) return off();
  return supabase.from("profiles").update({ snow_alerts: !!on }).eq("id", userId);
}

// Recent reviews about someone (a driver's reviews). Reviewers stay anonymous.
export async function loadReviews(userId, limit = 20) {
  if (!supabaseEnabled || !isUuid(userId)) return [];
  const { data } = await supabase.from("ratings").select("id, stars, comment, created_at")
    .eq("ratee_id", userId).order("created_at", { ascending: false }).limit(limit);
  return data || [];
}

// ---------- Legal: signed agreements (your proof of consent) ----------
// One row per acceptance: who, which documents, which version, when, and from
// what device. Never updated or deleted by the app. See supabase/legal_acceptances.sql.
export async function recordLegalAcceptance(userId, rec) {
  if (!supabaseEnabled || !userId || !rec) return off();
  return supabase.from("legal_acceptances").insert({
    user_id: userId,
    role: rec.role,
    documents: rec.docs,
    version: rec.version,
    accepted_at: rec.at,
    user_agent: rec.ua || null,
  });
}

// Agreements this account already accepted for the current version, so signing in on
// a new phone doesn't ask again. (Reading only — nothing is re-recorded.)
export async function loadMyAcceptances(userId, version) {
  if (!supabaseEnabled || !isUuid(userId)) return [];
  const { data } = await supabase.from("legal_acceptances").select("role, documents, version, accepted_at")
    .eq("user_id", userId).eq("version", version).order("accepted_at", { ascending: false });
  return data || [];
}

// ---------- Account settings ----------
// Name / phone (and, for drivers, truck + equipment). Money and verification
// fields are protected by the database and can't be changed from here.
export async function updateMyProfile(userId, patch) {
  if (!supabaseEnabled || !isUuid(userId)) return { data: null };
  const allowed = {};
  for (const k of ["name", "phone", "truck", "tools", "ref_source", "home_lat", "home_lng", "home_radius_mi", "area_alerts", "service_cities", "rig_photo", "payout_method", "payout_handle"]) if (k in patch) allowed[k] = patch[k];
  return supabase.from("profiles").update(allowed).eq("id", userId);
}

// ---- driver tools ----
// Customers who made this driver a favorite ("regulars"), with how often you've plowed for them.
export async function listRegulars(driverId) {
  if (!supabaseEnabled || !isUuid(driverId)) return { data: [] };
  const { data: favs } = await supabase.from("favorite_drivers").select("customer_id, created_at").eq("driver_id", driverId);
  const ids = (favs || []).map((f) => f.customer_id);
  if (!ids.length) return { data: [] };
  const [{ data: people }, { data: jobs }] = await Promise.all([
    supabase.from("public_profiles").select("id, name").in("id", ids),
    supabase.from("jobs").select("customer_id, address, completed_at, status").eq("driver_id", driverId).in("customer_id", ids).eq("status", "completed"),
  ]);
  return { data: ids.map((id) => {
    const mine = (jobs || []).filter((j) => j.customer_id === id).sort((a, b) => new Date(b.completed_at) - new Date(a.completed_at));
    const p = (people || []).find((x) => x.id === id);
    return { id, name: (p?.name || "Customer").split(" ")[0], jobs: mine.length, last: mine[0]?.completed_at || null, address: mine[0]?.address || null };
  }).sort((a, b) => b.jobs - a.jobs) };
}

// Every completed job this driver did in a calendar year — for the tax summary + CSV.
export async function driverYear(driverId, year = new Date().getFullYear()) {
  if (!supabaseEnabled || !isUuid(driverId)) return { data: [] };
  const from = new Date(year, 0, 1).toISOString(), to = new Date(year + 1, 0, 1).toISOString();
  return supabase.from("jobs").select("id, job_type, address, driver_pay, tip, driver_miles, completed_at, payment_status")
    .eq("driver_id", driverId).eq("status", "completed").gte("completed_at", from).lt("completed_at", to)
    .order("completed_at", { ascending: true });
}

export async function saveJobMiles(jobId, miles) {
  if (!supabaseEnabled || !isUuid(jobId) || !(miles >= 0)) return { data: null };
  return supabase.from("jobs").update({ driver_miles: Math.min(300, Math.round(miles * 10) / 10) }).eq("id", jobId);
}
