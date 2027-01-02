// Frontend payment helpers for DRIFT — thin wrappers over /api/pay.
// The server reads every amount from the job in the database; the app only says
// WHICH job. Everything here is a safe no-op until VITE_STRIPE_PUBLISHABLE_KEY is
// set in Vercel, so the demo keeps working without Stripe.
import { loadStripe } from "@stripe/stripe-js/pure"; // /pure: Stripe's script loads only when a card form opens
import { supabase, supabaseEnabled } from "./supabase.js";

export const STRIPE_PK = import.meta.env.VITE_STRIPE_PUBLISHABLE_KEY || "";
export const STRIPE_ENABLED = !!STRIPE_PK;

// Stripe Connect (automatic bank payouts) is DORMANT for now: drivers are paid
// manually (Venmo/Cash App/PayPal/Apple Pay) and tracked in the owner Payouts
// tab. The Connect code stays in place; flip this to "1" in Vercel
// (VITE_CONNECT_PAYOUTS) when you're ready to turn automatic payouts back on.
export const CONNECT_ENABLED = import.meta.env.VITE_CONNECT_PAYOUTS === "1";

let _stripe = null;
export function getStripe() {
  if (!STRIPE_ENABLED) return null;
  if (!_stripe) _stripe = loadStripe(STRIPE_PK);
  return _stripe;
}

async function authHeader() {
  if (!supabaseEnabled) return {};
  const { data } = await supabase.auth.getSession();
  const token = data?.session?.access_token;
  return token ? { Authorization: `Bearer ${token}` } : {};
}

// fetch with the signed-in user's session attached
export async function authedFetch(url, opts = {}) {
  return fetch(url, { ...opts, headers: { ...(opts.headers || {}), ...(await authHeader()) } });
}

async function pay(action, body) {
  const res = await authedFetch(`/api/pay?action=${action}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body || {}),
  });
  let data = {};
  try { data = await res.json(); } catch { /* empty */ }
  if (!res.ok) throw Object.assign(new Error(data.error || `Request failed (${res.status})`), { status: res.status });
  return data;
}

// Customer: name, truck, stars and photo of the drivers on my jobs.
export const fetchDriverCards = (driverIds) => pay("driver-card", { driverIds });
// Driver: what DRIFT has paid me, all time. -> { paid, unpaid, payouts: [{ id, amount, method, handle, at }] }
export const fetchMyPayouts = () => pay("my-payouts");
// Notes from DRIFT to this person ("the bug you reported is fixed").
export const fetchMyNotes = () => pay("my-notes");
export const markNoteSeen = (id) => pay("note-seen", { id });
// Customer: hold the card for a posted offer. -> { clientSecret, amount } | { required:false } | { alreadyAuthorized }
export const startHold = (jobId) => pay("hold", { jobId });
// Customer: one-tap booking. Holds the saved card named on the button, for the total on the button.
// -> { authorized, job } | { needsCard, reason } (nothing held: open the card form)
export const holdSavedCard = (jobId, pm, expect) => pay("hold", { jobId, pm, expect });
// The card a one-tap booking uses: their default, or else the newest one that hasn't expired.
export function pickCard({ cards, defaultId } = {}) {
  const now = new Date(), ym = now.getFullYear() * 12 + now.getMonth() + 1;
  const ok = (cards || []).filter((c) => c.last4 && c.expYear * 12 + c.expMonth >= ym);
  return ok.find((c) => c.id === defaultId) || ok[0] || null;
}
// Customer: after the card form succeeds, put the offer in front of drivers.
export const confirmHold = (jobId) => pay("confirm-hold", { jobId });
// Customer: cancel (or expire) an offer and release the card hold.
export const cancelJobPaid = (jobId, reason = "cancelled", acceptCharge = false) => pay("cancel", { jobId, reason, acceptCharge });
// Driver: finish the job (at the property) -> customer is charged, driver is paid.
export const completeJobPaid = (jobId, photos, at) => pay("complete", { jobId, photos, lat: at?.lat, lng: at?.lng });
// Driver: checked in at the property (the server checks the location).
export const arriveAtJob = (jobId, at) => pay("arrive", { jobId, lat: at?.lat, lng: at?.lng });
// Customer: the driver forgot to finish — "yes, it's plowed" / "no, it wasn't done".
export const confirmJobDone = (jobId) => pay("confirm-done", { jobId });
export const disputeJob = (jobId, note) => pay("dispute", { jobId, note });
// Driver: the app won't let me finish, or I couldn't do the job. Sends it to DRIFT to settle.
export const cantFinish = (jobId, done, note, photos) => pay("cant-finish", { jobId, done, note, photos });
// Driver: "Plowing tomorrow?" the evening before snow. No answer = just look.
export const stormCheckin = (answer, alertsOn) => pay("storm-checkin", { answer, alertsOn });
// Driver: "I'm still here" (resets the 60-minute idle timer).
export const stayOnline = () => pay("stay-online").catch(() => null);
// Owner: release a payout that was held for review.
export const releasePayout = (jobId) => pay("release-payout", { jobId });
// Owner: settle a disputed job — "charge" (it was done) or "release" (no charge).
export const resolveDispute = (jobId, outcome) => pay("resolve-dispute", { jobId, outcome });
// Customer: tip after the job. 100% goes to the driver.
export const tipJob = (jobId, amount) => pay("tip", { jobId, amount });
// Driver: payouts setup (embedded Stripe onboarding) + status + Stripe dashboard link.
export const connectSession = (opts) => pay("connect-session", opts || {}).then((r) => r.clientSecret);
export const connectStatus = () => pay("connect-status");
export const connectDashboard = () => pay("connect-dashboard");
// Customer: saved cards (Account → Payment methods)
export const listCards = () => pay("cards");
export const startCardSetup = () => pay("card-setup");
export const setDefaultCard = (pm) => pay("card-default", { pm });
export const removeCard = (pm) => pay("card-remove", { pm });
// Customer (payments off): tell online drivers about a new offer.
export const announceJob = (jobId) => pay("announce", { jobId }).catch(() => null);
// Driver routes (scheduled plows) — the server checks every rule (deadlines, limits).
// Plow companies with a crew (api/_company.js). crew("mine"), crew("give", { jobId, memberId }) ...
export const crew = (what, body) => pay(`crew-${what}`, body || {});
export const crewInvite = (code) => fetch(`/api/pay?action=crew-invite${code ? `&code=${encodeURIComponent(code)}` : ""}`).then((r) => (r.ok ? r.json() : Promise.reject(new Error("Couldn't check the link"))));
export const crewSignup = () => pay("crew-signup");
export const schedClaim = (jobId, plowOnly) => pay("sched-claim", { jobId, plowOnly: !!plowOnly });
// Driver: take the plow and leave the shoveling / dig-out for someone else.
export const takePlowOnly = (jobId) => pay("take-plow-only", { jobId });
// Shoveler: take just the shoveling / dig-out off a plow nobody has claimed.
export const takePart = (jobId) => pay("take-part", { jobId });
// Customer: add shoveling / a dig-out to a plow that's still waiting for a driver.
export const addExtras = (jobId, extras, site) => pay("add-extras", { jobId, extras, site });
// Driver just accepted: notify the customer (best effort).
// After a chat message saves: notify the other person. Never blocks the chat.
export const messageSent = (messageId) => pay("message-sent", { messageId }).catch(() => {});
export const tellAccepted = (jobId) => pay("accepted", { jobId }).catch(() => {});
export const schedBackout = (jobId) => pay("sched-backout", { jobId });
export const schedCheckin = () => pay("sched-checkin");
export const schedStart = (jobId) => pay("sched-start", { jobId });
// Any open app nudges the scheduler (reminders / hand-offs) — throttled on the server.
export const schedTick = () => pay("tick").catch(() => null);
// Driver tools
export const previewJobs = () => pay("preview-jobs");
export const reportIssue = (jobId, kind, note, release = false) => pay("report-issue", { jobId, kind, note, release });
// Public counts (customers, drivers, open jobs) — no sign-in needed.
export async function marketStats() {
  try { const r = await fetch("/api/pay?action=market"); return r.ok ? await r.json() : null; } catch { return null; }
}

// Customer: raise the offer while waiting for a driver (+5 / +10 / +15 / +20).
export async function raiseOffer(jobId, add) {
  return pay("raise", { jobId, add });
}

// Owner: refund part or all of a charged job; optionally take it back from the driver.
export async function refundJob(jobId, amount, fromDriver, note) {
  return pay("refund", { jobId, amount, fromDriver: !!fromDriver, note });
}

// Owner: take the driver off a job and put it back up for everyone.
export const unassignDriver = (jobId, driverId, note) => pay("unassign", { jobId, driverId, note });

// Customer: report a problem with a finished job (within 48 hours, with photos already uploaded).
// opts: { redo: bool (ask for a free redo), urgent: bool (safety report) }
export async function reportJobProblem(jobId, kind, note, photos, opts = {}) {
  return pay("report-job", { jobId, kind, note, photos, redo: !!opts.redo, urgent: !!opts.urgent });
}

// Tell DRIFT about any problem in words (optionally about one booking).
export const messageDrift = (text, { jobId = null, context = "" } = {}) => pay("message-drift", { text, jobId, context,
  url: window.location.origin + window.location.pathname, ua: navigator.userAgent });

// Delete my account (personal details + login; job and payment records are kept without the name).
export async function deleteMyAccount() {
  return pay("delete-account", {});
}

// Public: real reviews for the homepage ({ show:false } until there are 5 ratings).
export async function fetchReviews() {
  const res = await fetch("/api/pay?action=reviews");
  if (!res.ok) return { show: false };
  return res.json();
}
