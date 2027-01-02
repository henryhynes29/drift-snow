import React, { useState, useEffect, useRef, useMemo, createContext, useContext, useReducer } from "react";
import { MAP_ENABLED, hazardsChecked, walkChecked, hazardLabels, shovelMapUrl, SHOVEL_COLOR } from "./mapConfig.js";
import { readExtras, splitMoney, extraLabel, addOnWords, wantsSalt, isShovel, shovelSqft, saltAdd, partsOpenAt, EXTRA_JOB, SPLIT_AFTER_MIN, OFFER_MAX } from "../api/_extras.js";
// The map library is big (~1.6 MB) — load it only when a map is actually on screen.
const MapDesignerLazy = React.lazy(() => import("./PropertyMap.jsx"));
const LiveMapLazy = React.lazy(() => import("./PropertyMap.jsx").then((m) => ({ default: m.LiveMap })));
const mapPlaceholder = (h) => <div style={{ height: h, background: C.mapBg, borderRadius: 14 }} />;
function MapPropertyDesigner(props) {
  return <React.Suspense fallback={mapPlaceholder(360)}><MapDesignerLazy {...props} /></React.Suspense>;
}
function LiveMap(props) {
  return <React.Suspense fallback={mapPlaceholder(props.height || 220)}><LiveMapLazy {...props} /></React.Suspense>;
}
import { useAuth } from "./lib/auth.jsx";
import { supabaseEnabled } from "./lib/supabase.js";
import { PREVIEW, PREVIEW_NOTE } from "./lib/preview.js";
import { recordLegalAcceptance, loadProperties, saveProperties, propertiesFromJobs, withPropertyIds, newPropertyId, myActivePlows, myUnfinishedBookings, rateJob, pushDriverLocation, driverHeartbeat, customerHeartbeat, loadReferral, recordReferral, setAutoPlow, subscribeToDriverLocation, createJobFromOrder, patchJob, sendMessage, subscribeToMessages, loadMessages,
  updateMyProfile, loadMyAcceptances, rowToOrder, fetchJob, listOpenJobs, listLiveBoard, listScheduledJobs, myScheduledJobs, listMyQueue, queuePosition, lastCompletedJob, subscribeOpenJobs, claimJob, claimRescue, getProfile, driverCards, profileToDriver, setDriverStatus, becomeDriver, cancelJob, expireJob, subscribeToJob, loadActiveJob, loadUnseenReceipt, myRating, loadAccountStats, loadReviews, listFavorites, addFavorite, removeFavorite, setSnowAlerts, listRegulars, driverYear, saveJobMiles } from "./lib/db.js";
import { STRIPE_ENABLED, STRIPE_PK, CONNECT_ENABLED, getStripe, startHold, holdSavedCard, pickCard, listCards, confirmHold, cancelJobPaid, completeJobPaid, arriveAtJob, confirmJobDone, disputeJob, stayOnline, releasePayout, tipJob, connectSession, connectStatus, connectDashboard, authedFetch, announceJob,
  crewSignup, crew, crewInvite, schedClaim, schedBackout, schedCheckin, schedStart, schedTick, previewJobs, reportIssue, marketStats, raiseOffer, takePlowOnly, takePart, addExtras, tellAccepted, messageSent, reportJobProblem, messageDrift, deleteMyAccount, cantFinish, stormCheckin, fetchMyPayouts, fetchMyNotes, markNoteSeen } from "./lib/payments.js";
import { LEVELS, driverLevel, nextLevel, mileageRate, reliabilityTier, RELIABILITY } from "./lib/levels.js";
import { uploadDriverDoc, myDriverDocs, driverDocsOrNull, signedUrl, uploadIssuePhoto, uploadRigPhoto } from "./lib/photos.js";
import { unlockRinger, startRing, stopRing, keepAwake, isStandalone, isIOS, canPromptInstall, promptInstall,
  onInstallChange, pushSupported, enablePush, pushEnabled, localAlert } from "./lib/alerts.js";
import { track, setTrackUser, logError, reportBug, fbTrack } from "./lib/track.js";
import { loadConnectAndInitialize } from "@stripe/connect-js/pure";
import { ConnectComponentsProvider, ConnectAccountOnboarding, ConnectNotificationBanner } from "@stripe/react-connect-js";
import { Elements, PaymentElement, useStripe, useElements } from "@stripe/react-stripe-js";
import { snowDepthNow, nextStorm, refreshConditions, fetchSnowForecast } from "./lib/weather.js";
import { HAND_TOOLS, HAND_JOBS, isHandCrew, canDo, handCrewReady, handLabel } from "../api/_crew.js";
import { CITIES, cityById, cityForPoint, inServiceArea } from "./lib/cities.js";
import { searchAddresses, whereAmI } from "./lib/places.js";
import { deliverExternal } from "./lib/notify.js";
import { addPhoto, queueArrival, sendFinish, dropFinish, startOutbox, setOutboxUser, onOutbox, photoPending, finishPending, pendingPhotos, localPhotoUrl } from "./lib/outbox.js";
import { PRICE_BUMP, plowPrice, plowMins, shovelPrice, shovelMins } from "./lib/estimate.js";
import { surgePct as marketSurgePct, surgeLabel as marketSurgeLabel, SURGE, refreshMarket } from "./lib/market.js";
import Landing from "./Landing.jsx";
import SnowScene from "./SnowScene.jsx";
import PlowScene from "./PlowScene.jsx";
import Icon from "./Icon.jsx";
import ZoomImage from "./ZoomImage.jsx";
import { C, E, FD, FB, FM, applyTheme, getThemeMode, onThemeChange, isLight } from "./theme.js";
import { LegalReader, LegalHub, CustomerConsent, DriverConsent, ConsentGate, hasCurrentAcceptance } from "./LegalDocs.jsx";
import { LEGAL_VERSION } from "./legal.js";

// ============================================================
// DRIFT — two-sided snowplow marketplace
// Customer app + driver app share live state. Colors, type and depth come from
// src/theme.js (dark + light), so every screen switches together.
// ============================================================

// spacing scale — everything snaps to this so rhythm is consistent
const S = { xs: 4, sm: 8, md: 12, lg: 16, xl: 20, xxl: 28 };
// motion — one easing curve everywhere (iOS-like)
const EASE = "cubic-bezier(.22,1,.36,1)";
// minimum touch target (Apple HIG / cold-weather gloves)
const TAP = 48;

// ---- Demand surge (supply/demand, and ALWAYS shown to the rider) ----------
// The price rises only when many customers need a plow and few drivers are out —
// real scarcity, not snow depth. It's disclosed as its own line item, never a
// hidden multiplier, and the driver keeps 75% of it (it's what pulls plows online).
// The surge % + label come from src/lib/market.js (demand/driver counts).
const SNOW_DEPTH_IN = snowDepthNow(); // still used for the weather banner + emergency dispatch, NOT pricing

// Next incoming storm (demo forecast). In production this is the same weather
// feed that will drive auto-dispatch against each customer's snow threshold.
const FORECAST = nextStorm();

// ---- Job types (Duluth-specific) ------------------------------------------
// Each job type has its own tool requirement, pricing basis, and driver match.
// basis: "area" (per sqft), "linear" (per ft of walk/curb), or "flat".
const JOB_TYPES = {
  driveway: { id: "driveway", label: "Driveway plow", icon: "plowtruck", tool: "Plow truck",
    // Priced by plowPrice in src/lib/estimate.js: full rate to $50, half rate to about $115, then it tapers for big lots.
    basis: "area",
    minsPer1000: 22, minMins: 18, blurb: "Clear your drive & apron" },
  // Priced by the area they map (shovelPrice in src/lib/estimate.js): 5¢/sq ft to 500 sq ft, 3.5¢ to 1,000, then it tapers.
  sidewalk: { id: "sidewalk", label: "Shoveling", icon: "broom", tool: "Snowblower",
    basis: "area", minsPer1000: 100, minMins: 15, blurb: "Sidewalks, patios and porches" },
  digout: { id: "digout", label: "Car dig-out", icon: "car", tool: "Snowblower / shovel",
    basis: "flat", base: 45, mins: 25, blurb: "Free your street-parked car after a plow berm" },
  // Roadside jump-start — a minor add-on, not a core service. Flat-rate, no zones.
  jumpstart: { id: "jumpstart", label: "Jump-start", icon: "battery", tool: "Roadside kit",
    basis: "flat", base: 40, mins: 15, blurb: "Dead battery in the cold — back on the road" },
};

// What to call a booking in front of customers. Only driveways are "plowed".
const THING = { sidewalk: "shoveling", digout: "car dig-out", jumpstart: "jump-start" };
const thing = (t) => THING[t] || "plow";
const isPlow = (t) => !THING[t];
const doneTitle = (t) => (isPlow(t) ? "Your property is plowed" : `Your ${thing(t)} is done`);
const doneAsk = (t) => (isPlow(t) ? "Was your driveway plowed?" : `Was your ${thing(t)} done?`);
const doneBody = (o) => (isPlow(o?.jobType) ? `${o?.property?.label || "Your driveway"} is clear.` : `All done at ${o?.property?.addr || "your place"}.`);

// ---- Snow depth (deep snow is a bigger, slower job → higher suggested price) ----
// Pre-filled from the weather service; the customer taps a different one if it's wrong.
const DEPTHS = [
  { id: "light", label: 'Up to 4"', mult: 1.00 },
  { id: "mid",   label: '4–8"',     mult: 1.15 },
  { id: "deep",  label: '8–12"',    mult: 1.30 },
  { id: "heavy", label: '12"+',     mult: 1.50 },
];
const depthById = (id) => DEPTHS.find((d) => d.id === id) || DEPTHS[0];
const depthForInches = (inches) => DEPTHS[inches >= 12 ? 3 : inches >= 8 ? 2 : inches >= 4 ? 1 : 0];
const NO_DEPTH = ["jumpstart"]; // snow depth doesn't change a jump-start

// Roadside jobs live in their own section, not the snow-clearing picker.
const ROADSIDE = ["jumpstart"];

// ---- Property modifiers (surcharge multipliers) ---------------------------
// Duluth hillside reality: grade, ice, retaining walls, shared drives all change
// the job. These stack multiplicatively on the pre-surge base.
const MODIFIERS = {
  grade: { flat: { m: 1.0, label: "Flat" }, moderate: { m: 1.12, label: "Moderate slope" }, steep: { m: 1.28, label: "Steep hillside" } },
  hazards: { // additive per selected hazard
    retaining_wall: { m: 0.06, label: "Retaining wall" },
    tight_turns: { m: 0.05, label: "Tight turns" },
    gravel: { m: 0.05, label: "Gravel surface" },
    low_clearance: { m: 0.05, label: "Low clearance" },
    ice_prone: { m: 0.08, label: "Ice-prone / north-facing" },
  },
  shared: { m: 0.9, label: "Shared driveway (split cost)" }, // discount, not surcharge
};

function modifierMultiplier(property) {
  if (!property) return 1;
  let m = MODIFIERS.grade[property.grade || "flat"].m;
  (property.hazards || []).forEach(h => { if (MODIFIERS.hazards[h]) m += MODIFIERS.hazards[h].m; });
  if (property.shared) m *= MODIFIERS.shared.m;
  return +m.toFixed(3);
}

// ---- Area-based pricing model ---------------------------------------------
// The property designer draws in a 150 x 100 coordinate box (matches the ~1.5:1
// on-screen aspect so shapes never distort). We calibrate that box to a realistic
// residential lot so polygon area maps to believable square feet.
const CANVAS_W = 150, CANVAS_H = 100;
const PRICING = {
  base: 25, perSqFt: 0.035, minTotal: 30,
  lotWidthFt: 90, lotHeightFt: 60, minsPer1000: 14,
};

// ---- Marketplace pricing: the CUSTOMER names the price ---------------------
// Customer pays : their OFFER + a $10 call-out fee (100% to the driver) + a $5 DRIFT fee.
// Driver earns  : 80% of the offer + the full $10 call-out + 100% of tips — shown
//                 before they accept, and they can pass on any offer, no penalty.
// DRIFT earns   : the $5 fee + 20% of the offer.
// DRIFT only RECOMMENDS an offer from square footage. "Standard" is set so the
// total matches the old fixed price (rates stay the same); the customer decides.
const CALLOUT_FEE = 10;     // flat, goes entirely to the driver
const DRIFT_FEE = 5;        // DRIFT's booking fee
const DRIVER_SHARE = 0.80;  // of the customer's offer
const OFFER_MIN = 10, OFFER_STEP = 2;   // OFFER_MAX is in api/_extras.js, shared with the server
const OFFER_TIERS = [
  { id: "standard", label: "Standard", mult: 1.00, note: "Fair rate" },
  { id: "recommended", label: "Recommended", mult: 1.15, note: "Faster pickup" },
  { id: "priority", label: "Priority", mult: 1.35, note: "First in line" },
];
// Price a quote at a specific offer (the customer's number).
function withOffer(q, offer) {
  const o = Math.min(OFFER_MAX, Math.max(OFFER_MIN, Math.round(offer)));
  const driverPay = Math.round(o * DRIVER_SHARE) + CALLOUT_FEE;
  const riderTotal = o + CALLOUT_FEE + DRIFT_FEE;
  return { ...q, offer: o, baseAmount: o, calloutFee: CALLOUT_FEE, driftFee: DRIFT_FEE,
    riderTotal, driverPay, platformFee: riderTotal - driverPay, fee: riderTotal - driverPay, platformNet: riderTotal - driverPay,
    hourly: Math.round((driverPay / ((q.mins || 25) + DRIVE_OVERHEAD_MIN)) * 60),
    low: o < (q.standardOffer || 0) };
}

// ---- Promo codes (first-plow discounts) -----------------------------------
// A promo takes a percentage off the CUSTOMER'S OFFER only. It is absorbed
// entirely by DRIFT's cut: the driver's pay (80% of the FULL offer + $10
// call-out) is unchanged, and the discount comes straight out of the $5 fee +
// 20% platform share. One use per customer, their first completed plow.
//
// IMPORTANT: the database recomputes price/driver_pay from the offer server-side
// (see supabase migration add-promo.sql). Until that migration is run, the app
// SHOWS the discount but the server still captures full price. The job row
// carries promo + source so the server can honor it once the column exists.
const PROMOS = {
  FOX21: { pct: 0.15, label: "FOX21 · 15% off your first plow", source: "fox21", firstOnly: true },
  // Earned by turning notifications on (which requires installing to the Home
  // Screen on iPhone). The server verifies a real push subscription before
  // honoring it, so it can't be faked. One promo per customer.
  // Good on any plow, first or not, but only once per customer.
  NOTIFY: { pct: 0.10, label: "10% off your next plow", source: "notify", needsPush: true },
  // A referral reward the user earned (a neighbor they invited did their first
  // plow). Server verifies has_referral_credit() before honoring it. Not
  // first-only — you can earn and use several over time.
  REFERRAL: { pct: 0.15, label: "15% off — referral reward", source: "referral", referral: true },
};
const normPromo = (c) => (c || "").trim().toUpperCase();
const promoDef = (c) => PROMOS[normPromo(c)] || null;

function rememberPromo(code) {
  const def = promoDef(code);
  if (!def) return;
  try {
    localStorage.setItem("drift.promo", normPromo(code));
    if (!localStorage.getItem("drift.promo.at")) localStorage.setItem("drift.promo.at", new Date().toISOString());
    if (def.source && !localStorage.getItem("drift.source")) localStorage.setItem("drift.source", def.source);
  } catch { /* private mode: the ?code= param still carries it this session */ }
}
function storedPromo() {
  try { return promoDef(localStorage.getItem("drift.promo")) ? normPromo(localStorage.getItem("drift.promo")) : null; }
  catch { return null; }
}
function promoUsed() {
  try { return localStorage.getItem("drift.promo.used") === "1"; } catch { return false; }
}
function markPromoUsed() {
  try { localStorage.setItem("drift.promo.used", "1"); } catch { /* ignore */ }
}
// Is a promo currently usable for THIS customer? first-plow promos are gone once used.
function activePromo(hasPriorJobs, usedBefore = false) {
  const code = storedPromo();
  if (!code) return null;
  const def = promoDef(code);
  if (!def) return null;
  if (promoUsed() || usedBefore) return null;      // one discount per customer
  if (def.firstOnly && hasPriorJobs) return null;
  return { code, ...def };
}
// The 10% for turning on notifications: can this customer still earn it?
const promoSpent = (state) => promoUsed() || !!state.promoUsed || Number(state.order?.quote?.discount || 0) > 0;
const canEarnNotify = (state) => state.role !== "driver" && !promoSpent(state) && !activePromo((state.history || []).length > 0 || state.order?.state === "arrived_done");
// Call right after a customer turns notifications on. True if it unlocked the 10%.
function earnNotify(state) {
  if (!canEarnNotify(state)) return false;
  rememberPromo("NOTIFY");
  return true;
}
const promoRowLabel = (q) => {
  const pct = `−${Math.round((q.promoPct || 0) * 100)}%`;
  return q.promoCode === "NOTIFY" ? `Notifications discount (${pct})` : q.promoCode === "REFERRAL" ? `Referral reward (${pct})` : `${q.promoCode} — first plow (${pct})`;
};
// "All done" screens this phone has already closed.
const receiptKey = (jobId) => `drift.receiptDone.${jobId}`;
const receiptClosed = (jobId) => { try { return localStorage.getItem(receiptKey(jobId)) === "1"; } catch { return false; } };
const closeReceipt = (jobId) => { try { if (jobId) localStorage.setItem(receiptKey(jobId), "1"); } catch { /* private mode */ } };
// Apply a promo to a priced quote: discount the OFFER, hold driver pay steady,
// absorb it from the platform take. Returns a new quote with discount fields.
function applyPromo(q, promo) {
  if (!q || !promo) return q;
  const discount = Math.round((q.offer || 0) * promo.pct);
  if (discount <= 0) return q;
  const riderTotal = Math.max(0, (q.riderTotal || 0) - discount);
  return { ...q, promoCode: promo.code, promoPct: promo.pct, discount,
    riderTotal, platformFee: Math.max(0, riderTotal - (q.driverPay || 0)),
    fee: Math.max(0, riderTotal - (q.driverPay || 0)), platformNet: Math.max(0, riderTotal - (q.driverPay || 0)) };
}

// Flat DRIFT fee on every order — the platform's flat take on top of the driver's
// price. 100% yours, never shared with the driver. One number to tune your fee.

// ---- Salting add-on (optional, stacks on any driveway / walk job) ----
// Salt is priced separately and is NOT storm-surged — a bag of ice-melt costs
// the same whether it's a dusting or a blizzard. Riders toggle it on; drivers
// with salt on their profile see it called out on the job card.
const SALT = {
  rate: 0.15, mins: 6,   // salting adds 15% of the job price
  appliesTo: [],         // salting removed from the marketplace — empty = never offered
  tool: "Salt / ice-melt",
};

function polygonAreaUnits(pts) {
  if (!pts || pts.length < 3) return 0;
  let a = 0;
  for (let i = 0; i < pts.length; i++) {
    const j = (i + 1) % pts.length;
    a += pts[i].x * pts[j].y - pts[j].x * pts[i].y;
  }
  return Math.abs(a) / 2;
}
function zonesToSqFt(zones) {
  const plow = (zones || []).filter(z => z.mode === "plow" && z.pts);
  const lotSqFt = PRICING.lotWidthFt * PRICING.lotHeightFt;
  const total = plow.reduce((sum, z) => {
    const maxX = Math.max(...z.pts.map(p => p.x));
    const canvasArea = maxX > 100 || z._n ? CANVAS_W * CANVAS_H : 100 * 100;
    return sum + (polygonAreaUnits(z.pts) / canvasArea) * lotSqFt;
  }, 0);
  return Math.round(total);
}

// ---- Seed data -------------------------------------------------------------
const SIZES = [
  { id: "s", label: "Small", desc: "1–2 cars · short drive", base: 45, mins: 15 },
  { id: "m", label: "Medium", desc: "2–3 cars · standard", base: 70, mins: 25 },
  { id: "l", label: "Large", desc: "3+ cars · long drive", base: 105, mins: 40 },
];

const SEED_DRIVER = {
  name: "Marcus T.", rating: 4.9, jobs: 412, truck: "F-350 · 9ft V-Plow", power: 5,
  tools: ["Plow truck", "Snowblower", "Snowblower / shovel", "Roadside kit"], // equipped for all job types
  x: 62, y: 38, lng: -92.101, lat: 46.801,
  docs: { license: "received", plate: "received", w9: "pending" }, // the driver's own upload status
};

const SEED_PROPERTIES = [
  { id: "p1", label: "Home", addr: "1420 Woodland Ave", center: { lng: -92.0905, lat: 46.8149 }, hazardsChecked: true, grade: "moderate", hazards: ["ice_prone"], shared: false,
    size: SIZES[1],
    zones: [
      { mode: "plow", pts: [{x:44,y:40},{x:56,y:40},{x:56,y:76},{x:44,y:76}] },
      { mode: "push", pts: [{x:60,y:66},{x:80,y:66},{x:80,y:78},{x:60,y:78}] },
    ] },
];

const DRIVE_OVERHEAD_MIN = 12;

// Your platform cut — taken transparently out of the job total; the driver keeps
// the rest. This ONE number sets your take rate. No hidden surge, no add-on fee:
// the customer pays exactly the price they see, and it equals the line items.
const PLATFORM_RATE = 0.15; // reference cut for the legacy bucket quote

// Flat marketplace split: the driver keeps 80% of the job price, DRIFT keeps 20%
// (plus the flat $10 fee on top). Same rate for every driver — no tiers.
const driverPct = (driver) => 0.80;
// Driver's gross pay for a job: 80% of the offer + the $10 call-out. The DRIFT fee is NOT
// shared — it's 100% the platform's.
const driverGrossPay = (q, driver) =>
  Math.round((q?.baseAmount || 0) * driverPct(driver)) + (q?.calloutFee || 0);

// DRIFT provides no insurance and deducts nothing from driver pay.
// Net take-home = gross pay.
const driverNetPay = (q, driver) => Math.max(0, driverGrossPay(q, driver));
const driverHourlyFor = (dPay, mins) => Math.round((dPay / ((mins || 25) + DRIVE_OVERHEAD_MIN)) * 60);

// ---- Unified quote: honest, transparent pricing ---------------------------
// riderTotal = base + area/linear (× site factors) + optional salt. That's it —
// what the customer sees is what they pay, and the breakdown adds up to it.
function quoteJob({ jobType = "driveway", sqft = 0, linearFt = 0, property = null, salt = false, depth = "light" }) {
  const jt = JOB_TYPES[jobType] || JOB_TYPES.driveway;
  if (jobType === "sidewalk" && property) sqft = shovelSqft(property);
  let base, mins;
  if (jt.basis === "area") {
    const plow = jobType === "driveway";   // the only other area job is shoveling
    base = (plow ? plowPrice : shovelPrice)(sqft);
    mins = Math.max(jt.minMins, Math.round((plow ? plowMins : shovelMins)(sqft, jt.minsPer1000)));
  } else if (jt.basis === "linear") {
    base = jt.base + linearFt * jt.rate;
    mins = Math.max(jt.minMins, Math.round(linearFt * jt.minsPerFt));
  } else { // flat
    base = jt.base;
    mins = jt.mins;
  }
  const mod = modifierMultiplier(property);
  const dep = NO_DEPTH.includes(jobType) ? DEPTHS[0] : depthById(depth);
  mins = Math.round(mins * dep.mult);
  const coreBase = Math.max(PRICING.minTotal, base * mod * dep.mult); // the plow price
  // Demand surcharge removed from the marketplace — the customer's price is the price.
  const surgePct = 0;
  const surgeFee = 0;
  // Optional salting add-on — priced off the pre-storm base (salt isn't storm-priced).
  const saltable = SALT.appliesTo.includes(jobType);
  const saltFee = salt && saltable ? Math.round(coreBase * SALT.rate) : 0; // +15% of the job
  const saltMins = saltFee ? SALT.mins : 0;

  // Recommended offers. Standard = old fixed job price minus $5, so that
  // Standard + $10 call-out + $5 DRIFT fee equals what the old price totaled.
  // PRICE_BUMP then raises plow suggestions only (rounded once, at the end).
  const rawStandard = (Math.round(coreBase + saltFee) - (CALLOUT_FEE + DRIFT_FEE - 10)) * (jobType === "driveway" ? PRICE_BUMP : 1);
  const standard = Math.max(OFFER_MIN, Math.round(rawStandard));
  const tiers = OFFER_TIERS.map(t => ({ ...t, offer: Math.max(OFFER_MIN, Math.round(rawStandard * t.mult)) }));
  const salted = salt && jobType === "sidewalk";   // salt adds 10% to the shoveling price
  const q = {
    jobType, jt, sqft, linearFt, mod,
    depth: dep.id, depthLabel: dep.label, depthMult: dep.mult,
    salt: !!saltFee || salted, saltFee, saltable,
    surge: false, surgeFee, surgePct, surgeLabel: "",
    preSurge: Math.round(coreBase),
    mins: mins + saltMins, tool: jt.tool,
    standardOffer: standard, tiers, suggested: tiers[1].offer + (salted ? saltAdd(tiers[1].offer) : 0),
  };
  return withOffer(q, q.suggested); // default: the Recommended offer
}

// AREA-BASED quote kept as a thin wrapper for existing callers.
function areaQuote(sqft, property = null) {
  return quoteJob({ jobType: "driveway", sqft, property });
}

function quoteProperty(property) {
  const sqft = property?.sqft || zonesToSqFt(property?.zones);
  if (sqft > 0) return quoteJob({ jobType: "driveway", sqft, property });
  return quote(property?.size || SIZES[1]);
}

// legacy bucket quote (fallback when nothing is outlined yet)
function quote(size) {
  const total = Math.round(size.base);
  const platformNet = Math.round(total * PLATFORM_RATE);
  const driverPay = total - platformNet;
  const hourly = Math.round((driverPay / (size.mins + DRIVE_OVERHEAD_MIN)) * 60);
  return { riderTotal: total, fee: platformNet, driverPay, hourly, platformNet };
}

// ---- Global store (shared between rider & driver) --------------------------
const StoreCtx = createContext(null);
export const useStore = () => useContext(StoreCtx);

// Signed agreements (version + timestamp). Kept on the device and, with Supabase on,
// written to the legal_acceptances table — that record is your proof of agreement.
function loadLegal() {
  try { return JSON.parse(localStorage.getItem("drift-legal") || "null") || { customer: null, driver: null }; }
  catch (e) { return { customer: null, driver: null }; }
}
function saveLegal(legal) { try { localStorage.setItem("drift-legal", JSON.stringify(legal)); } catch (e) { /* private mode */ } }

const AdminApp = React.lazy(() => import("./Admin.jsx"));
// The owner dashboard at ?admin=1. The old one above is still there at ?admin=1&old=1, just in case.
const OwnerDashboard = React.lazy(() => import("./owner/OwnerDashboard.jsx"));
const OLD_OWNER = typeof window !== "undefined" && new URLSearchParams(window.location.search).get("old") === "1";

// ---- Deep links: notification taps + home-screen shortcuts ----------------
// ?chat=<job id> (a new message, either side) · ?job=<id> (customer job) · ?offer=<id> (driver: a new request) · ?route=1
// (driver: scheduled route / check-in) · ?checkin=1 (driver: plowing tomorrow?) · ?go=book|shovel|digout|jumpstart|drive · ?rebook=1
const deepLink = { job: null, chat: null, offer: null, route: false, go: null, rebook: false, stay: false, confirm: null, code: null, property: null, auto: false, checkin: false };
const linkListeners = new Set();
function readLink(search) {
  const q = new URLSearchParams(search || "");
  Object.assign(deepLink, { job: q.get("job"), chat: q.get("chat"), offer: q.get("offer"), route: q.has("route"), go: q.get("go"), rebook: q.has("rebook"),
    stay: q.has("stay"), confirm: q.get("confirm"), code: q.get("code"), property: q.get("property"), auto: q.has("auto"), checkin: q.has("checkin") });
  // A promo code in the URL (e.g. /fox21 → /?go=book&code=FOX21) is captured once
  // and remembered, so it survives sign-in and the mapping flow before checkout.
  rememberPromo(q.get("code"));
  // A referral link (?ref=DRIFT-XXXX) — remember it so we can credit the referrer
  // once this new user signs up.
  const rc = (q.get("ref") || "").trim().toUpperCase();
  if (/^DRIFT-[A-Z0-9]{3,8}$/.test(rc)) { try { localStorage.setItem("drift.refcode", rc); } catch { /* private mode */ } }
}
if (typeof window !== "undefined") {
  readLink(window.location.search);
  try {
    navigator.serviceWorker?.addEventListener("message", (e) => {
      if (e.data?.type !== "open" || !e.data.url) return;
      readLink(new URL(e.data.url, window.location.origin).search);
      linkListeners.forEach((f) => f({ ...deepLink }));
    });
  } catch { /* no service worker */ }
}
function useDeepLink() {
  const [l, setL] = useState(() => ({ ...deepLink }));
  useEffect(() => { linkListeners.add(setL); return () => linkListeners.delete(setL); }, []);
  return l;
}
const consumeLink = (k) => { deepLink[k] = (k === "route" || k === "rebook" || k === "stay" || k === "auto" || k === "checkin") ? false : null; };
// Set when the customer arrived from an auto-plow "it snowed — send your plow" nudge,
// so the booking screen can show the right context. Read once, then cleared.
let autoPlowBookContext = false;
// Home turns into tracking when a driver takes the plow. Jobs the customer stepped away from
// ("Back to booking") stay closed until they open them again.
const isGoing = (o) => ["accepted", "enroute", "plowing"].includes(o?.state);
const steppedAway = new Set();
const awayKey = (o) => `${o.jobId}${isGoing(o) ? ":going" : ""}`;   // leaving a plow that's still waiting doesn't hide it once a driver takes it
let midBooking = false;   // a booking step is open on Home: never swap the screen out from under it
// Auto-plow is off for now: hidden from customers, and api/_weather.js doesn't send its alerts.
const AUTO_PLOW_ON = false;
const ADMIN_ROUTE = typeof window !== "undefined" && (/^\/owner\/?$/.test(window.location.pathname) || ["admin", "ops"].some((k) => new URLSearchParams(window.location.search).has(k)));

// Came from the "Earn with DRIFT" page (/?drive=1): open straight into driver sign-up.
// &crew=hand opens the snowblower / shovel tab, &crew=company the "I run a crew" one. Remembered in case they leave to confirm an email.
const JOIN_KEY = "drift.join";   // a crew invite link (/?join=code), kept a week in case they leave to confirm an email
const JOIN_PARAM = typeof window !== "undefined" ? new URLSearchParams(window.location.search).get("join") : null;
if (JOIN_PARAM) { try { localStorage.setItem(JOIN_KEY, JSON.stringify({ code: JOIN_PARAM, at: Date.now() })); } catch { /* private mode */ } }
let joinDropped = false;
export const joinCode = () => {
  if (joinDropped) return null;
  try { const j = JSON.parse(localStorage.getItem(JOIN_KEY) || "null"); return j && Date.now() - j.at < 7 * 864e5 ? j.code : JOIN_PARAM; } catch { return JOIN_PARAM; }
};
export const forgetJoin = () => { joinDropped = true; try { localStorage.removeItem(JOIN_KEY); } catch { /* ignore */ } };
const DRIVE_INTENT = typeof window !== "undefined" && (new URLSearchParams(window.location.search).get("drive") === "1" || !!JOIN_PARAM);
const CREW_KINDS = ["plow", "hand", "company"];
const CREW_START = (() => {
  if (typeof window === "undefined") return "plow";
  const q = new URLSearchParams(window.location.search).get("crew");
  try {
    if (q) localStorage.setItem("drift.crew", CREW_KINDS.includes(q) ? q : "plow");
    const k = q || localStorage.getItem("drift.crew");
    return CREW_KINDS.includes(k) ? k : "plow";
  } catch { return CREW_KINDS.includes(q) ? q : "plow"; }
})();
let driveIntentPending = DRIVE_INTENT; // applied once, on the first account load
// Straight to sign-in: /?signin=1 (anyone) or /?signin=driver (driver wording). Phones that
// have been signed in as a driver before also open to driver sign-in once signed out, so a
// driver who gets logged out never has to hunt for the way back in.
const WAS_DRIVER = () => { try { return localStorage.getItem("drift.wasDriver") === "1"; } catch { return false; } };

// Will this browser KEEP a login between visits? In a Private tab (or some in-app
// browsers) localStorage is wiped on close, so the Supabase session can't persist
// and the customer is forced to sign in every single time. Detect it so we can
// warn them instead of leaving them confused. Checks real write/read + the known
// private-mode signals. Runs once; cached.
let _storageOk = null;
function storagePersists() {
  if (_storageOk !== null) return _storageOk;
  try {
    const k = "drift.persisttest";
    localStorage.setItem(k, "1");
    const ok = localStorage.getItem(k) === "1";
    localStorage.removeItem(k);
    _storageOk = ok;
  } catch { _storageOk = false; }
  return _storageOk;
}
const SIGNIN_PARAM = typeof window !== "undefined" ? new URLSearchParams(window.location.search).get("signin") : null;
const SIGNIN_INTENT = typeof window !== "undefined" && !DRIVE_INTENT && (!!SIGNIN_PARAM || WAS_DRIVER());
// The demo (fake driver "Marcus", fake card, Skip buttons) only exists when there's
// no real backend, or when someone opens the site with ?demo=1 on purpose.
const DEMO_OK = typeof window !== "undefined" && (!supabaseEnabled || (new URLSearchParams(window.location.search).get("demo") === "1"
  && /^(localhost|127\.0\.0\.1)$/.test(window.location.hostname)));

const initial = {
  legal: loadLegal(),
  role: DRIVE_INTENT ? "driver" : "rider", // rider | driver
  onboarded: false,                 // fresh customer -> guided setup first
  profile: { name: "", phone: "", email: "" },
  payment: null,                    // { brand, last4 } once added
  driverOnline: false,
  driverStandby: false,
  driverOnboarded: false,           // drivers finish onboarding before going online
  properties: [],                   // fresh customer starts with none
  activeProperty: null,
  order: null,                      // the live job, shared by both sides
  scheduled: [],                    // upcoming, future-dated jobs
  offline: false,                   // storm knocked out signal
  queued: 0,                        // ops waiting to sync
  driver: SEED_DRIVER,
  userId: null,                     // set when signed in via Supabase
  autoPlow: false,
  autoPlowThreshold: 2,             // inches of snow that triggers auto-dispatch
  // Sample numbers are for the offline demo only; real sites start empty (guests included).
  earnings: supabaseEnabled ? { today: 0, week: 0, jobsToday: 0, payouts: [] } : { today: 0, week: 512, jobsToday: 0, payouts: [
    { d: "Mon", amt: 148 }, { d: "Tue", amt: 96 }, { d: "Wed", amt: 132 }, { d: "Thu", amt: 136 },
  ]},
  history: supabaseEnabled ? [] : [
    { id: "h1", date: "Jan 12", size: "Medium", total: 129, driver: "Kyle B.", rating: 5 },
    { id: "h2", date: "Jan 8", size: "Small", total: 83, driver: "Dana R.", rating: 4 },
  ],
  // two-sided referrals
  riderReferral: {
    code: "DRIFT-JANE", credit: 0, invited: 0,
    reward: 15,           // both sides get $15 when a referred neighbor's 1st plow completes
    activity: [],         // {name, status: 'joined'|'first-plow', amt}
  },
  driverReferral: {
    code: "PLOW-MARCUS", credit: 0, invited: 0,
    reward: 150,          // driver bonus when a referred driver completes 20 jobs
    threshold: 20,
    activity: [],         // {name, jobs, status}
  },
  toast: null,
  notifications: [],   // in-app activity feed (bell). {id, kind, title, body, ts, read, role}
};

// Build a notification record. `role` scopes who should see it: rider | driver | both.
let _notifSeq = 0;
function mkNotif({ kind = "job", title, body = "", role = "both" }) {
  _notifSeq += 1;
  return { id: `n${Date.now()}_${_notifSeq}`, kind, title, body, role, read: false, ts: Date.now() };
}
// Persist a newly-created order to Supabase (best-effort, non-blocking). On
// success, stamps the real job id back onto the live order so status updates and
// live-location can key off it. No-op in demo mode (no Supabase / not signed in).
// Record a signed agreement: app state + device + (when configured) the database.
function acceptLegal(dispatch, rec, userId) {
  dispatch({ type: "ACCEPT_LEGAL", rec });
  if (supabaseEnabled && userId) recordLegalAcceptance(userId, rec);
}

// A snowblower / shovel driver whose license hasn't been approved yet: can look, can't take jobs.
const crewHeld = (state) => isLive(state) && ((isHandCrew(state.driver?.tools) && state.driver.crewReady !== true) || crewWait(state) || crewGiven(state));
// The plow company this driver belongs to or owns (api/_company.js "crew-mine"), or null.
export const myCrew = (state) => (state.crew?.userId && state.crew.userId === state.userId && state.crew.company ? state.crew : null);
const crewWait = (state) => { const c = myCrew(state); return !!c && !c.me.cleared; };                       // DRIFT still has to approve them
const crewGiven = (state) => { const c = myCrew(state); return !!c && c.me.role === "driver" && c.me.cleared && c.company.status === "approved" && !c.company.selfTake; };   // their company hands out the jobs
const paidByCrew = (state) => { const c = myCrew(state); return c && c.me.role === "driver" && (c.company.status === "approved" || !c.me.cleared) ? c.company.name : null; };
// Snowblower / shovel drivers only see jobs they can do. Plow drivers see everything, as always.
const fitsMe = (driver, o) => !isHandCrew(driver?.tools) || canDo(driver.tools, o.jobType, o.tool);

// Jobs from the database -> what THIS driver can take. Plow drivers see each booking whole.
// Snowblower / shovel drivers see just the shoveling / dig-out on a plow nobody has claimed in
// 30 minutes, with only the shoveling areas (never the plow map).
const poolFor = (driver, rows, userId) => (rows || []).filter((r) => r.customer_id !== userId).map((r) => {
  const o = rowToOrder(r);
  return isHandCrew(driver?.tools) && o.driverId !== userId ? shovelPart(o) : o;
}).filter((o) => o && (o.driverId === userId || fitsMe(driver, o)));
function shovelPart(o) {
  if (o.jobType && o.jobType !== "driveway") return o;
  const extras = readExtras(o.quote, o.quote?.offer);
  if (!extras.length || o.driverId || Date.now() < partsOpenAt(o.createdAt, o.quote)) return null;
  const { rest } = splitMoney({ offer: o.quote.offer }, extras), { main, more } = rest, kind = EXTRA_JOB[main.type], p = o.property, shovel = main.type === "shovel";
  const features = shovel ? (p.features || []).filter((f) => ["shovel", "hazard"].includes(f.properties?.mode)) : p.features;
  return { ...o, part: true, jobType: kind.jobType, tool: kind.tool,
    quote: { jobType: kind.jobType, sqft: main.sqft, salt: main.salt, depth: o.quote.depth, depthLabel: o.quote.depthLabel, depthMult: o.quote.depthMult, extras: more,
      offer: rest.offer, baseAmount: rest.offer, calloutFee: 0, driftFee: 0, riderTotal: rest.price, driverPay: rest.driverPay },
    property: { ...p, sqft: main.sqft, features, ...(shovel ? { zones: [], mapImg: p.shovelImg || shovelMapUrl(p.features, p.center) } : {}) } };
}

// LIVE = real accounts + a real database. Otherwise the app runs its built-in demo.
export const isLive = (state) => supabaseEnabled && !!state?.userId;

// Orders the customer cancelled before the database confirmed them — if the
// insert lands afterwards we cancel it right away so no driver can take it.
const cancelledBeforeSaved = new Set();

// Why the card form opened after a one-tap booking.
const HOLD_NOTES = {
  card: "Your saved card didn't go through. Try again or use another card.",
  check: "Your bank wants to confirm it's you. Finish below to send your offer.",
  price: "Your total changed, so please check it before you book.",
};

function persistNewJob(dispatch, order, userId) {
  if (!supabaseEnabled || !userId) return;
  createJobFromOrder(order, userId)
    .then((res) => {
      const row = res?.data;
      if (!row?.id) {
        logError(res?.error?.message || "Booking wasn't saved", "sending a booking");
        dispatch({ type: "CLEAR_ORDER" });
        // The booking did NOT save, so the customer must not be left thinking it did.
        // (A vanishing toast let scheduled bookings fail silently after the "scheduled"
        // notification already went out.) Toast for the moment + a persistent
        // notification in the bell so they can't miss that it didn't go through.
        dispatch({ type: "TOAST", msg: `Your ${thing(order.jobType)} wasn't booked — please try again. You weren't charged.` });
        notify(dispatch, { kind: "job", title: `Your ${thing(order.jobType)} wasn't booked`,
          body: "Something went wrong and your request didn't go through — you haven't been charged. Please try booking again.", role: "rider" });
        return;
      }
      if (cancelledBeforeSaved.has(order.id)) {
        cancelledBeforeSaved.delete(order.id);
        if (row.payment_status === "not_required") cancelJob(row.id); else cancelJobPaid(row.id).catch(() => {});
        return;
      }
      if (row.payment_status === "not_required") announceJob(row.id); // ring online drivers
      dispatch({ type: "ORDER_STATE", patch: { jobId: row.id, live: true, paymentStatus: row.payment_status,
        expiresAt: row.expires_at ? new Date(row.expires_at).getTime() : null,
        quote: { ...order.quote, riderTotal: Number(row.price), driverPay: Number(row.driver_pay) } } });
      // Now that the row is confirmed saved, tell the customer it's really booked.
      const sched = row.status === "scheduled";
      // One-tap booking: hold the saved card now. If that doesn't work, the card form opens.
      if (order.autoHold && row.payment_status === "pending") {
        const toCardForm = (reason) => dispatch({ type: "ORDER_STATE", jobId: row.id, patch: { autoHold: null, holdNote: HOLD_NOTES[reason] || HOLD_NOTES.card } });
        const slow = new Promise((_, no) => setTimeout(() => no(new Error("card hold timed out")), 25000));
        Promise.race([holdSavedCard(row.id, order.autoHold.pm, order.autoHold.amount), slow]).then((r) => {
          if (r.needsCard) { toCardForm(r.reason); return; }
          const j = r.job;
          dispatch({ type: "ORDER_STATE", jobId: row.id, patch: { autoHold: null, paymentStatus: "authorized",
            ...(sched ? {} : { expiresAt: j?.expires_at ? new Date(j.expires_at).getTime() : null,
              exclusiveUntil: j?.exclusive_until ? new Date(j.exclusive_until).getTime() : null, preferredDriverIds: j?.preferred_driver_ids || [] }) } });
          notify(dispatch, { kind: "job", title: sched ? "Plow scheduled" : "Offer sent",
            body: sched ? "Drivers can claim it now. You're only charged after it's done." : "It stays open until a driver takes it or you cancel.", role: "rider" });
        }).catch((e) => { logError(e, "one-tap card hold"); toCardForm("card"); });
        return;
      }
      notify(dispatch, { kind: "job", title: sched ? "Plow scheduled" : "Offer sent",
        body: sched ? "Drivers can claim it now. You'll be asked to hold your card next." : "It stays open until a driver takes it or you cancel.", role: "rider" });
    })
    .catch((e) => {
      logError(e, "sending a booking");
      dispatch({ type: "CLEAR_ORDER" });
      dispatch({ type: "TOAST", msg: `Your ${thing(order.jobType)} wasn't booked — please try again. You weren't charged.` });
      notify(dispatch, { kind: "job", title: `Your ${thing(order.jobType)} wasn't booked`,
        body: "Something went wrong and your request didn't go through — you haven't been charged. Please try booking again.", role: "rider" });
    });
}

// Open real turn-by-turn directions in the device's native maps app.
// Uses the universal Google Maps URL (opens the Google Maps app on iOS/Android,
// the web map on desktop). Prefers exact coordinates, falls back to the address.
function openDirections(dest) {
  const hasLL = dest && typeof dest.lat === "number" && typeof dest.lng === "number";
  const q = hasLL ? `${dest.lat},${dest.lng}` : encodeURIComponent(dest?.addr || "");
  if (!q) return false;
  const url = `https://www.google.com/maps/dir/?api=1&destination=${q}&travelmode=driving`;
  if (typeof window !== "undefined") window.open(url, "_blank", "noopener");
  return true;
}

// Emit an in-app notification AND hand it to the external transport (push/SMS,
// which is a no-op until those channels are wired). One call, both paths.
function notify(dispatch, opts, phone) {
  const n = mkNotif(opts);
  dispatch({ type: "NOTIFY", notif: n });
  deliverExternal(n, { phone });
  return n;
}

// Add money to today's bar in the 7-day earnings chart (the last entry is today).
function bumpToday(payouts = [], amt = 0) {
  const list = payouts.length ? [...payouts] : [{ d: new Date().toLocaleDateString(undefined, { weekday: "short" }), amt: 0 }];
  const last = list.length - 1;
  list[last] = { ...list[last], amt: Math.round(((list[last].amt || 0) + Number(amt || 0)) * 100) / 100 };
  return list;
}
function reducer(s, a) {
  switch (a.type) {
    // One account can book and drive. Their own booking stays on the customer side (Home picks it back
    // up), and a job they're driving waits for them on the driver side.
    case "ROLE": {
      if (!s.userId || a.role === s.role) return { ...s, role: a.role };
      const own = !!s.order && (s.order.customerId || s.userId) === s.userId;
      return a.role === "driver" ? { ...s, role: a.role, order: own ? s.parked : s.order || s.parked, parked: null }
        : { ...s, role: a.role, order: own ? s.order : null, parked: own ? s.parked : s.order };
    }
    // standby = switched off after a quiet hour. Jobs still show and ring while the app is open.
    case "ONLINE": return { ...s, driverOnline: a.v, driverStandby: !a.v && !!a.standby };
    case "OFFLINE": return { ...s, offline: a.v, queued: a.v ? s.queued : 0 };
    case "DRIVER_ONBOARD_DONE": return {
      ...s, driverOnboarded: true, addPlow: false,
      driver: { ...s.driver, name: a.name || s.driver.name, truck: a.truck || s.driver.truck,
        tools: a.tools?.length ? a.tools : s.driver.tools,
        docs: { ...(s.driver.docs || {}), ...(a.docs || {}) } },
      driverReferral: { ...s.driverReferral, code: a.name ? "PLOW-" + a.name.split(" ")[0].toUpperCase() : s.driverReferral.code },
    };
    case "ADD_PLOW": return { ...s, addPlow: a.v }; // a snowblower / shovel driver who got a plow truck
    case "QUEUE": return { ...s, queued: s.queued + 1 };
    case "CREW": return { ...s, crew: a.crew };
    case "DRIVER_PATCH": return { ...s, driver: { ...s.driver, ...a.patch } };
    case "REFER_RIDER": {
      const r = s.riderReferral;
      return { ...s, riderReferral: { ...r, invited: r.invited + 1,
        activity: [{ name: a.name || "Invited neighbor", status: "joined", amt: 0 }, ...r.activity] } };
    }
    case "REFER_RIDER_CREDIT": {
      const r = s.riderReferral;
      return { ...s, riderReferral: { ...r, credit: r.credit + r.reward,
        activity: r.activity.map((x, i) => i === a.idx ? { ...x, status: "first-plow", amt: r.reward } : x) } };
    }
    case "REFER_DRIVER": {
      const r = s.driverReferral;
      return { ...s, driverReferral: { ...r, invited: r.invited + 1,
        activity: [{ name: a.name || "Invited driver", jobs: 0, status: "signed-up" }, ...r.activity] } };
    }
    case "HYDRATE_USER": {
      // Real account: drop the demo's made-up earnings, trips and driver.
      const real = { earnings: { today: 0, week: 0, jobsToday: 0, payouts: [] }, history: s.userId === a.userId ? s.history : [] };
      const props = a.properties || [];
      // Coming back to the tab reloads the account: stay on the property they had picked.
      const picked = s.userId === a.userId && s.activeProperty ? props.find((p) => p.id === s.activeProperty.id) : null;
      // Someone else signed in (even in another tab): nothing from the last account carries over.
      const swap = s.userId && s.userId !== a.userId ? { order: null, parked: null, addingTo: null, driverOnline: false, driverStandby: false } : {};
      const mine = { ...swap, properties: props, activeProperty: picked || props[0] || null, onboarded: props.length > 0 };
      const side = s.userId === a.userId ? s.role : null;   // just refreshing: stay on the side they're using
      if (a.role === "driver") {
        const d = a.driver || {};
        return { ...s, ...real, ...mine, userId: a.userId, role: side || "driver", profile: a.profile || s.profile,
          driverOnboarded: !!a.isDriver,
          driver: { ...s.driver, id: a.userId, name: d.name || a.profile?.name || "",
            truck: d.truck || "", tools: d.tools || [], rating: d.rating ?? null, reviews: d.reviews || 0, jobs: d.jobs ?? 0, lng: null, lat: null,
            lateCancels: d.lateCancels || 0, home: d.home || null, homeRadius: d.homeRadius ?? null,
            serviceCities: Array.isArray(d.serviceCities) ? d.serviceCities : [], areaAlerts: d.areaAlerts !== false, rigPhoto: d.rigPhoto || null,
            payoutMethod: d.payoutMethod || "bank", payoutHandle: d.payoutHandle || "" } };
      }
      return { ...s, ...real, ...mine, userId: a.userId, role: side || "rider", profile: a.profile || s.profile,
        driver: { ...s.driver, id: a.userId, name: a.profile?.name || "", rating: null, jobs: 0, truck: "", tools: [], lng: null, lat: null,
          payoutMethod: a.driver?.payoutMethod || "bank", payoutHandle: a.driver?.payoutHandle || "" } };
    }
    case "SET_ORDER": return { ...s, order: a.order, addingTo: null };
    // From tracking back to the booking screen. The plow keeps going (it's at the top of that screen).
    case "STEP_AWAY": return { ...s, order: null, addingTo: null };
    // Book something else while a plow is still going (it stays saved; see it under active plows).
    case "BOOK_ANOTHER": return { ...s, order: null, addingTo: a.from };
    case "ACCOUNT_STATS": return { ...s, history: a.history, promoUsed: !!a.promoUsed, earnings: { ...s.earnings, ...a.earnings } };
    case "SIGNED_OUT": return { ...initial, legal: loadLegal() };
    case "ACCEPT_LEGAL": {
      const legal = { ...s.legal, [a.rec.role]: a.rec };
      saveLegal(legal);
      return { ...s, legal };
    }
    // DEV ONLY — jump past auth + both onboarding flows with demo data. Remove before production.
    case "DEV_SKIP": {
      const props = s.properties.length ? s.properties : SEED_PROPERTIES;
      return {
        ...s,
        onboarded: true,
        driverOnboarded: true,
        profile: s.profile.name ? s.profile : { name: "Demo User", phone: "218-555-0100", email: "demo@drift.app" },
        payment: s.payment || { brand: "Visa", last4: "4242" },
        properties: props,
        activeProperty: s.activeProperty || props[0] || null,
      };
    }
    case "ONBOARD_DONE": return {
      ...s, onboarded: true,
      profile: a.profile || s.profile,
      payment: a.payment || s.payment,
      properties: a.property ? [a.property] : s.properties,
      activeProperty: a.property || s.activeProperty,
      riderReferral: { ...s.riderReferral, code: a.profile?.name
        ? "DRIFT-" + a.profile.name.split(" ")[0].toUpperCase() : s.riderReferral.code },
    };
    case "SET_PROFILE": return { ...s, profile: { ...s.profile, ...a.patch } };
    case "UPDATE_DRIVER": return { ...s, driver: { ...s.driver, ...a.patch } };
    case "SET_PAYMENT": return { ...s, payment: a.payment };
    case "ADD_PROPERTY": return { ...s, properties: [...s.properties, a.p], activeProperty: a.p };
    case "SET_PROPERTY": return { ...s, activeProperty: a.p };
    case "UPDATE_PROPERTY": {
      const props = s.properties.map(p => p.id === a.p.id ? a.p : p);
      return { ...s, properties: props, activeProperty: a.p };
    }
    case "AUTOPLOW": return { ...s, autoPlow: a.v, autoPlowThreshold: a.threshold ?? s.autoPlowThreshold };
    case "AUTOPLOW_THRESHOLD": return { ...s, autoPlowThreshold: a.inches };
    case "REQUEST": // rider requests -> job enters "requested" (driver sees it if online)
      return { ...s, order: a.order, addingTo: null };
    case "SCHEDULE": // add a future-dated job to the schedule list (not live yet)
      return { ...s, scheduled: [a.job, ...s.scheduled].sort((x, y) => x.when - y.when) };
    case "CANCEL_SCHEDULED":
      return { ...s, scheduled: s.scheduled.filter(j => j.id !== a.id) };
    case "ACTIVATE_SCHEDULED": // scheduled job becomes the live order
      return { ...s, order: a.order, scheduled: s.scheduled.filter(j => j.id !== a.id) };
    // Ignore late updates for a job that no longer exists (e.g. a match timer firing
    // after the customer cancelled) — otherwise a half-built "ghost" order appears.
    case "ORDER_STATE": return s.order && (!a.jobId || a.jobId === s.order.jobId) ? { ...s, order: { ...s.order, ...a.patch } } : s;
    case "ADD_PHOTO": { // driver captures a before/after photo on the live order
      const photos = { ...(s.order?.photos || { before: [], after: [] }) };
      photos[a.phase] = [...(photos[a.phase] || []), a.photo];
      return { ...s, order: { ...s.order, photos } };
    }
    case "COMPLETE": {
      const q = a.q;
      return {
        ...s,
        earnings: {
          ...s.earnings,
          today: s.earnings.today + q.driverPay,
          week: s.earnings.week + q.driverPay,
          jobsToday: s.earnings.jobsToday + 1,
          jobsWeek: (s.earnings.jobsWeek || 0) + 1,
          payouts: bumpToday(s.earnings.payouts, q.driverPay),
        },
        history: [{ id: "h" + Date.now(), date: "Today", size: a.size?.label || "", total: q.riderTotal,
          driver: a.driverName || s.driver.name, rating: 0, photos: s.order?.photos || null }, ...s.history],
      };
    }
    case "CLEAR_ORDER": return a.jobId && a.jobId !== s.order?.jobId ? s : { ...s, order: null };
    case "TIP": return { ...s, earnings: { ...s.earnings,
      today: s.earnings.today + a.amt, week: s.earnings.week + a.amt, payouts: bumpToday(s.earnings.payouts, a.amt) } };
    case "NOTIFY": return { ...s, notifications: [a.notif, ...s.notifications].slice(0, 50) };
    case "NOTIF_READ":
      return { ...s, notifications: s.notifications.map(n => (!a.id || n.id === a.id) ? { ...n, read: true } : n) };
    case "NOTIF_CLEAR": return { ...s, notifications: [] };
    case "RESET": { saveLegal({ customer: null, driver: null }); return { ...initial, legal: { customer: null, driver: null } }; }
    case "TOAST": return { ...s, toast: a.msg };
    case "REFERRAL_STATUS": return { ...s, referralEarned: a.earned };
    default: return s;
  }
}

// ---- UI atoms --------------------------------------------------------------
// Section label — small mono "dispatch readout" label (same voice as the landing page).
export function Eyebrow({ children, color }) {
  return <div style={{ font: `600 13px/1.3 ${FB}`, letterSpacing: "-.005em", color: color || C.mist }}>{children}</div>;
}
// A driver's written reviews. Reviewers are anonymous ("Customer").
function ReviewsSheet({ userId, name, rating, count, onClose }) {
  const [list, setList] = useState(null);
  useEffect(() => { loadReviews(userId).then(setList); }, [userId]);
  // Prefer the freshest numbers (from the reviews themselves) when they're loaded.
  if (list && list.length && (!count || list.length > count)) {
    count = list.length; rating = (list.reduce((a, r) => a + r.stars, 0) / list.length).toFixed(1);
  }
  return (
    <Sheet onClose={onClose}>
      <h3 style={{ ...H(24), color: C.ice, margin: "0 0 4px" }}>{name ? `${name}'s reviews` : "Reviews"}</h3>
      <div style={{ display: "flex", alignItems: "center", gap: 8, font: `600 13px ${FB}`, color: C.mist, marginBottom: 14 }}>
        {rating ? <><Stars v={Number(rating)} size={14} /> {rating} · {count} review{count === 1 ? "" : "s"}</> : "No ratings yet"}
      </div>
      {list === null ? <div style={{ font: `500 13px ${FB}`, color: C.mist, padding: "12px 0" }}>Loading…</div>
        : list.length === 0 ? <div style={{ font: `500 13px ${FB}`, color: C.mist, padding: "12px 0" }}>No reviews yet.</div>
        : <div style={{ display: "grid", gap: 10 }}>
          {list.map(r => (
            <div key={r.id} style={{ background: C.slate, border: `1px solid ${C.line}`, borderRadius: 14, padding: "12px 14px" }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <Stars v={r.stars} size={13} />
                <span style={{ font: `500 13px ${FB}`, color: C.mistDim }}>
                  {new Date(r.created_at).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" })}</span>
              </div>
              {r.comment && <p style={{ font: `400 14px/1.45 ${FB}`, color: C.ice, margin: "8px 0 0" }}>{r.comment}</p>}
            </div>
          ))}
        </div>}
    </Sheet>
  );
}

function Stars({ v, size = 13, onSet }) {
  return (
    <span style={{ fontSize: size, letterSpacing: 1 }}>
      {[1,2,3,4,5].map(i => (
        <span key={i} onClick={onSet ? () => onSet(i) : undefined}
          style={{ color: i <= Math.round(v) ? C.amber : C.mistDim, cursor: onSet ? "pointer" : "default" }}><Icon e="star" s={size} color={i <= Math.round(v) ? C.amber : C.mistDim} /></span>
      ))}
    </span>
  );
}
function Power({ n }) {
  return <span style={{ display: "inline-flex", gap: 2 }}>
    {[1,2,3,4,5].map(i => <span key={i} style={{ width: 5, height: 13, borderRadius: 1, background: i <= n ? C.amber : C.line }} />)}
  </span>;
}
// Plow-truck glyph for the offer tiers. Same truck in three finishes — the tier
// changes pickup speed, not the vehicle (so we never imply "bigger truck for more").
// Friendly, reopenable "How DRIFT works" helper for the home screen.
// Open by default for new customers; once dismissed it collapses to a quiet
// "How does this work?" link anyone can tap to bring it back. Plain language,
// big touch targets — aimed at first-timers and older homeowners.
function HowItWorksHelper() {
  const [open, setOpen] = React.useState(() => {
    try { return localStorage.getItem("drift.howto.dismissed") !== "1"; } catch { return true; }
  });
  const dismiss = () => {
    setOpen(false);
    try { localStorage.setItem("drift.howto.dismissed", "1"); } catch { /* ignore */ }
  };
  const STEPS = [
    ["pin", "Set up your driveway", "Outline your driveway on the map and mark anything a plow could hit. You only do it once."],
    ["snowflake", "Tap one button when it snows", "You'll see one total price. A local plow operator nearby accepts it."],
    ["camera", "They clear it — you pay after", "Watch them come on the map. You're only charged once it's done, with before & after photos."],
  ];
  if (!open) {
    return (
      <button onClick={() => setOpen(true)} style={{ display: "flex", alignItems: "center", gap: 7, margin: "0 0 14px",
        background: "none", border: "none", cursor: "pointer", color: C.amber, font: `600 14px ${FB}`, padding: "2px 0" }}>
        <Icon e="lifebuoy" s={16} /> How does this work?
      </button>
    );
  }
  return (
    <div style={{ marginBottom: 16, background: C.slate, border: `1px solid ${C.line}`, borderRadius: 18, padding: "16px 16px 14px" }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 12 }}>
        <div style={{ font: `800 17px ${FB}`, color: C.ice }}>How DRIFT works</div>
        <button onClick={dismiss} aria-label="Hide" style={{ background: "none", border: "none", cursor: "pointer", color: C.mist, font: `600 13px ${FB}`, padding: 4 }}>Got it ✕</button>
      </div>
      <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
        {STEPS.map(([ic, title, body], i) => (
          <div key={title} style={{ display: "flex", gap: 13, alignItems: "flex-start" }}>
            <span style={{ position: "relative", width: 40, height: 40, borderRadius: 12, flexShrink: 0, background: i === 1 ? C.amber : C.plow,
              color: "#F4F1EA", display: "grid", placeItems: "center" }}>
              <Icon e={ic} s={19} />
              <span style={{ position: "absolute", top: -5, right: -5, width: 18, height: 18, borderRadius: "50%", background: C.ice, color: C.night,
                font: `800 10px ${FD}`, display: "grid", placeItems: "center" }}>{i + 1}</span>
            </span>
            <div style={{ flex: 1 }}>
              <div style={{ font: `700 15.5px ${FB}`, color: C.ice }}>{title}</div>
              <div style={{ font: `400 14px/1.45 ${FB}`, color: C.mist, marginTop: 2 }}>{body}</div>
            </div>
          </div>
        ))}
      </div>
      <a href="tel:+12188009932" style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: 8, marginTop: 14,
        textDecoration: "none", background: C.night2, border: `1px solid ${C.line}`, borderRadius: 12,
        padding: "12px 14px", color: C.ice, font: `600 14px ${FB}` }}>
        <Icon e="phone" s={16} color={C.amber} /> Prefer to talk? Call (218) 800-9932
      </a>
    </div>
  );
}

// DRIFT brand mark: a bold "D" whose cleared counter is a plow path,
// with an amber plow swipe cutting through it. Pine tile + cream D.
function DriftMark({ s = 34, radius }) {
  const r = radius != null ? radius : Math.round(s * 0.26);
  const cream = "#F4F1EA";
  return (
    <span style={{ width: s, height: s, borderRadius: r, background: C.plow,
      display: "grid", placeItems: "center", flexShrink: 0 }}>
      <svg width={Math.round(s * 0.82)} height={Math.round(s * 0.82)} viewBox="0 0 52 52" fill="none" aria-hidden="true">
        <path d="M14 10 L28 10 Q42 10 42 26 Q42 42 28 42 L14 42 Z" fill={cream} />
        <path d="M22 18 L27 18 Q33 18 33 26 Q33 34 27 34 L22 34 Z" fill={C.plow} />
        <path d="M21 31 L34 23" stroke={C.amber} strokeWidth="3.4" strokeLinecap="round" />
        <circle cx="34.5" cy="22.6" r="1.9" fill={C.amber} />
      </svg>
    </span>
  );
}

// Onboarding hero: the living snow scene — plow pushing snow through deep drifts.
function OnboardHero() {
  return <SnowScene height={190} word="DRIFT" tagline="ON DEMAND" style={{ marginBottom: S.lg, border: `1px solid ${C.line}` }} />;
}

export function Btn({ children, onClick, kind = "primary", disabled, full, sm, style, id }) {
  const [press, setPress] = useState(false);
  const base = {
    font: `700 ${sm ? 14 : 16}px/1 ${FB}`, letterSpacing: "-.01em",
    minHeight: sm ? 40 : TAP, padding: sm ? "0 18px" : "0 24px",
    borderRadius: 999, cursor: disabled ? "not-allowed" : "pointer",
    border: "1px solid transparent", width: full ? "100%" : "auto",
    display: "inline-flex", alignItems: "center", justifyContent: "center", gap: 8,
    transform: press ? "scale(.965)" : "scale(1)",
    transition: `transform .18s ${EASE}, opacity .2s, background .2s`,
    opacity: disabled ? .35 : 1, WebkitTapHighlightColor: "transparent",
  };
  const kinds = {
    primary: { background: C.amber, color: C.onAmber },
    ghost: { background: "transparent", color: C.ice, border: `1px solid ${C.line}` },
    dark: { background: C.slate, color: C.ice, border: `1px solid ${C.line}` },
    danger: { background: "transparent", color: C.danger, border: `1px solid ${C.danger}55` },
    good: { background: C.push, color: C.onPush },
  };
  return (
    <button id={id} onClick={disabled ? undefined : onClick} disabled={disabled}
      onPointerDown={() => !disabled && setPress(true)}
      onPointerUp={() => setPress(false)} onPointerLeave={() => setPress(false)}
      style={{ ...base, ...kinds[kind], ...style }}>{children}</button>
  );
}

export function Card({ children, style, active, onClick, flat }) {
  const [press, setPress] = useState(false);
  return (
    <div onClick={onClick}
      onPointerDown={() => onClick && setPress(true)}
      onPointerUp={() => setPress(false)} onPointerLeave={() => setPress(false)}
      style={{
        background: active ? C.slate2 : C.slate,
        border: `1px solid ${active ? C.amber : C.line}`,
        borderRadius: 16, padding: S.lg, cursor: onClick ? "pointer" : "default",
        boxShadow: active ? `0 0 0 1px ${C.amber}` : flat ? "none" : E.low,
        transform: press ? "scale(.99)" : "scale(1)",
        transition: `border-color .18s, box-shadow .18s, transform .18s ${EASE}`,
        WebkitTapHighlightColor: "transparent", ...style,
      }}>{children}</div>
  );
}

export function Chip({ children, color = C.mist, bg, solid }) {
  return <span style={{ font: `600 11.5px ${FB}`,
    color: solid ? C.night : color, background: solid ? color : (bg || color + "1C"),
    padding: "5px 10px", borderRadius: 20, whiteSpace: "nowrap",
    border: solid ? "none" : `1px solid ${color}2E` }}>{children}</span>;
}

function Row({ label, value, muted, amber, big }) {
  return <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", padding: "4px 0", gap: 12 }}>
    <span style={{ font: `${big?700:500} ${big?15:13}px ${FB}`, color: muted ? C.mistDim : amber ? C.amber : C.mist }}>{label}</span>
    <span style={{ font: `700 ${big?22:13}px ${big?FD:FB}`, color: big ? C.amber : amber ? C.amber : C.ice, flexShrink: 0 }}>{value}</span>
  </div>;
}

// avatar with initials
function Avatar({ name, size = 44, color = C.amber }) {
  const init = (name || "?").split(" ").map(w => w[0]).join("").slice(0, 2).toUpperCase();
  return <div style={{ width: size, height: size, borderRadius: size * .32, flexShrink: 0,
    background: color, display: "grid", placeItems: "center",
    font: `800 ${size * .36}px ${FD}`, textTransform: "uppercase", color: C.onAmber, boxShadow: E.low }}>{init}</div>;
}

// Customer's view of their driver: the photo of them or their rig, stars, truck, message.
const jumpToChat = () => {
  document.getElementById("chatbox")?.scrollIntoView({ behavior: "smooth", block: "center" });
  setTimeout(() => document.getElementById("chat-input")?.focus({ preventScroll: true }), 350);
};
function DriverCard({ d, status, tone = C.push, onMessage = jumpToChat, style }) {
  const [broken, setBroken] = useState(false);
  const [big, setBig] = useState(false);
  const [reviews, setReviews] = useState(false);
  useEffect(() => { setBroken(false); }, [d.photoUrl]);
  const first = (d.name || "").trim().split(/\s+/)[0] || "Your driver";
  const known = !!(d.name || "").trim() && d.name !== "Your driver";
  const photo = d.photoUrl && !broken ? d.photoUrl : null;
  const rated = !!d.rating && d.reviews > 0;
  // One recent good review with words in it (all of them are behind "Reviews").
  const [quote, setQuote] = useState(null);
  useEffect(() => {
    setQuote(null);
    if (!d.id || !(d.reviews > 0)) return;
    let on = true;
    loadReviews(d.id).then((list) => { if (on) setQuote((list || []).find((r) => r.stars >= 4 && (r.comment || "").trim().length >= 8)?.comment.trim() || null); }).catch(() => {});
    return () => { on = false; };
  }, [d.id, d.reviews]);
  const size = photo ? 124 : 96;
  const circle = { position: "absolute", left: "50%", bottom: -18, width: size, height: size, marginLeft: -size / 2, boxSizing: "border-box", padding: 0, borderRadius: "50%",
    overflow: "hidden", border: `5px solid ${C.slate}`, background: C.night2, boxShadow: E.low };
  const stat = (big, small) => (
    <div style={{ padding: "10px 4px" }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: 6, font: `700 20px/1.2 ${FB}`, color: C.ice }}>{big}</div>
      <div style={{ font: `400 13.5px/1.35 ${FB}`, color: C.mist }}>{small}</div>
    </div>
  );
  return (
    <div data-driver-card style={{ background: C.slate, border: `1px solid ${C.line}`, borderRadius: 22, overflow: "hidden", boxShadow: E.mid, animation: `slideUp .4s ${EASE}`, ...style }}>
      {/* DRIFT hillside, with their photo (or initial) in a round badge */}
      <div style={{ position: "relative", height: photo ? 128 : 96, background: C.plow + "38" }}>
        <svg viewBox="0 0 350 128" preserveAspectRatio="none" aria-hidden="true" style={{ display: "block", width: "100%", height: "100%" }}>
          <path d="M0 74L52 44l46 26 58-46 62 44 44-28 88 46v38H0z" fill={C.plow} opacity=".42" />
          <path d="M0 92l70-24 76 20 82-26 122 32v34H0z" fill={C.plow} />
          <path d="M0 112c90-16 240-16 350-2v19H0z" fill={C.slate} />
        </svg>
        {photo ? (
          <button onClick={() => setBig(true)} aria-label={`See ${known ? `${first}'s` : "your driver's"} photo full size`} style={{ ...circle, cursor: "pointer" }}>
            <img src={photo} alt={known ? `${first} or their rig` : "Your driver or their rig"} onError={() => setBroken(true)}
              style={{ display: "block", width: "100%", height: "100%", objectFit: "cover" }} />
          </button>
        ) : <div aria-hidden="true" style={{ ...circle, display: "grid", placeItems: "center", color: C.amber, font: `800 40px/1 ${FD}` }}>{known ? first[0].toUpperCase() : <Icon e="truck" s={34} />}</div>}
      </div>
      <div style={{ padding: "26px 16px 16px", textAlign: "center" }}>
        <div style={{ font: `800 38px/1.05 ${FD}`, textTransform: "uppercase", color: C.ice, overflowWrap: "anywhere" }}>{known ? first : "Your driver"}</div>
        {d.truck && <div style={{ font: `400 14px/1.4 ${FB}`, color: C.mist, marginTop: 2, overflowWrap: "anywhere" }}>{d.truck}</div>}
        {status && <div style={{ font: `600 14px/1.4 ${FB}`, color: tone, marginTop: 4 }}>{status}</div>}
        {rated || d.jobs > 0 ? (
          <div style={{ display: "grid", gridTemplateColumns: rated && d.jobs > 0 ? "1fr 1fr" : "1fr", marginTop: 14, borderTop: `1px solid ${C.line}`, borderBottom: `1px solid ${C.line}` }}>
            {rated && stat(<><Icon e="star" s={18} color="#D08A1E" /> {d.rating}</>, `${d.reviews} review${d.reviews === 1 ? "" : "s"}`)}
            {d.jobs > 0 && <div style={{ borderLeft: rated ? `1px solid ${C.line}` : "none" }}>{stat(d.jobs, `plow${d.jobs === 1 ? "" : "s"} on DRIFT`)}</div>}
          </div>
        ) : known ? <div style={{ font: `400 14px/1.4 ${FB}`, color: C.mist, marginTop: 4 }}>New to DRIFT</div> : null}
        {quote && <div style={{ font: `400 14.5px/1.45 ${FB}`, color: C.ice, marginTop: 14, overflowWrap: "anywhere", display: "-webkit-box", WebkitLineClamp: 3, WebkitBoxOrient: "vertical", overflow: "hidden" }}>“{quote}”</div>}
        <div style={{ display: "flex", flexWrap: "wrap", gap: 8, marginTop: 14 }}>
          <Btn onClick={onMessage} style={{ flex: "1 1 170px" }}><Icon e="chat" s={17} /> Message {!known ? "your driver" : first.length > 11 ? "" : first}</Btn>
          {d.id && d.reviews > 0 && <Btn kind="ghost" onClick={() => setReviews(true)} style={{ flex: "0 1 auto" }}>Reviews</Btn>}
        </div>
      </div>
      {reviews && <ReviewsSheet userId={d.id} name={first} rating={d.rating} count={d.reviews} onClose={() => setReviews(false)} />}
      {big && photo && (
        <Sheet onClose={() => setBig(false)}>
          <img src={photo} alt={known ? `${first} or their rig` : "Your driver or their rig"} style={{ display: "block", width: "100%", maxHeight: "68vh", objectFit: "contain", borderRadius: 14 }} />
          <Btn full kind="ghost" onClick={() => setBig(false)} style={{ marginTop: 12 }}>Close</Btn>
        </Sheet>
      )}
    </div>
  );
}

// segmented control (iOS-style)
function Segmented({ options, value, onChange, color = C.amber }) {
  return (
    <div style={{ display: "flex", background: C.night2, border: `1px solid ${C.line}`, borderRadius: 13, padding: 3, position: "relative" }}>
      {options.map(o => {
        const on = value === o.id;
        return (
          <button key={o.id} onClick={() => onChange(o.id)} style={{ flex: 1, minHeight: 38, border: "none", cursor: "pointer",
            borderRadius: 10, background: on ? color : "transparent", color: on ? C.onAmber : C.mist,
            font: `700 13px ${FB}`, transition: `background .22s ${EASE}, color .22s`, WebkitTapHighlightColor: "transparent" }}>
            {o.label}
          </button>
        );
      })}
    </div>
  );
}

// bottom sheet wrapper with backdrop + drag handle
export function Sheet({ children, onClose, maxWidth = 440 }) {
  return (
    <div onClick={onClose} style={{ position: "fixed", inset: 0, background: C.scrim,
      backdropFilter: "blur(3px)", zIndex: 60, display: "flex", alignItems: "flex-end", justifyContent: "center",
      animation: "fadeIn .2s ease" }}>
      <div onClick={e => e.stopPropagation()} style={{ width: "100%", maxWidth, background: C.night2,
        borderTop: `1px solid ${C.line}`, borderRadius: "24px 24px 0 0", padding: `${S.md}px ${S.xl}px calc(${S.xl}px + env(safe-area-inset-bottom))`,
        boxShadow: E.sheet, animation: `rise .3s ${EASE}`, maxHeight: "88vh", overflowY: "auto" }}>
        <div style={{ width: 38, height: 4, borderRadius: 4, background: C.line, margin: "0 auto 14px" }} />
        {children}
      </div>
    </div>
  );
}

// skeleton shimmer for loading states
export function Skeleton({ h = 16, w = "100%", r = 8, style }) {
  return <div style={{ height: h, width: w, borderRadius: r,
    background: `linear-gradient(90deg, ${C.slate} 25%, ${C.slate2} 50%, ${C.slate} 75%)`,
    backgroundSize: "200% 100%", animation: "shimmer 1.4s infinite", ...style }} />;
}

// Headings: calm sentence case. The tall caps display font is saved for big moments (prices, ETA, "Plowed").
export const H = (size) => ({ font: `700 ${size}px/1.15 ${FB}`, letterSpacing: "-.022em" });
export const h2 = { ...H(28), margin: "10px 0 10px" };
export const sub = { font: `400 15px/1.5 ${FB}`, color: C.mist, margin: 0 };
const legalLink = { background: "none", border: "none", padding: 0, cursor: "pointer", font: "inherit",
  color: C.plow, textDecoration: "underline", textUnderlineOffset: 2 };
export const miniBtn = { font: `600 13px ${FB}`, minHeight: 38, padding: "0 14px", borderRadius: 11, cursor: "pointer",
  background: C.slate, color: C.ice, border: `1px solid ${C.line}`, display: "inline-flex",
  alignItems: "center", justifyContent: "center", gap: 6, WebkitTapHighlightColor: "transparent" };

// ---- Formatters & validation ----------------------------------------------
export const fmtPhone = (v) => {
  const d = v.replace(/\D/g, "").slice(0, 10);
  if (d.length <= 3) return d;
  if (d.length <= 6) return `(${d.slice(0,3)}) ${d.slice(3)}`;
  return `(${d.slice(0,3)}) ${d.slice(3,6)}-${d.slice(6)}`;
};
// As they type or autofill: drop a leading +1, then format.
const typePhone = (v) => fmtPhone(v.replace(/^\+?1(?=\D*\d{3})/, ""));
const okPhone = (v) => (v || "").replace(/\D/g, "").replace(/^1(?=\d{10}$)/, "").length === 10;
const fmtCard = (v) => v.replace(/\D/g, "").slice(0, 16).replace(/(.{4})/g, "$1 ").trim();
const fmtExp = (v) => {
  const d = v.replace(/\D/g, "").slice(0, 4);
  return d.length <= 2 ? d : `${d.slice(0,2)}/${d.slice(2)}`;
};
export const validators = {
  name: (v) => v.trim().length >= 2 || "Enter your full name",
  phone: (v) => v.replace(/\D/g, "").length === 10 || "Enter a 10-digit phone",
  email: (v) => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(v) || "Enter a valid email",
  card: (v) => v.replace(/\D/g, "").length === 16 || "Enter a 16-digit card",
  exp: (v) => /^\d{2}\/\d{2}$/.test(v) || "MM/YY",
  cvc: (v) => /^\d{3,4}$/.test(v) || "3–4 digits",
  addr: (v) => v.trim().length >= 6 || "Enter a street address",
};

// ---- Field: label, formatting, live validation, focus glow ----------------
// Shown wherever a driver types their number. api/pay.js "driver-card" must never send it.
const PHONE_PRIVATE = "Only DRIFT sees your number. Customers message you in the app.";

export function Field({ label, value, onChange, placeholder, validate, format, inputMode, icon, autoFocus, onValid }) {
  const [touched, setTouched] = useState(false);
  const [focus, setFocus] = useState(false);
  const res = validate ? validate(value) : true;
  const valid = res === true;
  const showErr = touched && !focus && value.length > 0 && !valid;
  const showOk = valid && value.length > 0;
  useEffect(() => { onValid && onValid(valid); }, [valid]);
  return (
    <div>
      {label && <div style={{ font: `600 12px ${FB}`, color: C.mist, marginBottom: 6 }}>{label}</div>}
      <div style={{ position: "relative", display: "flex", alignItems: "center" }}>
        {icon && <span style={{ position: "absolute", left: 12, fontSize: 15, opacity: .8 }}><Icon e={icon} s={15} /></span>}
        <input
          value={value} inputMode={inputMode} autoFocus={autoFocus}
          onChange={(e) => onChange(format ? format(e.target.value) : e.target.value)}
          onFocus={() => setFocus(true)} onBlur={() => { setFocus(false); setTouched(true); }}
          placeholder={placeholder}
          style={{
            width: "100%", background: C.slate, color: C.ice, font: `500 15px ${FB}`, outline: "none",
            padding: icon ? "13px 38px 13px 36px" : "13px 38px 13px 13px", borderRadius: 11,
            border: `1px solid ${showErr ? C.danger : focus ? C.amber : C.line}`,
            boxShadow: focus ? `0 0 0 3px ${C.amber}22` : showErr ? `0 0 0 3px ${C.danger}22` : "none",
            transition: "border-color .15s, box-shadow .15s",
          }} />
        {showOk && <span style={{ position: "absolute", right: 13, color: C.push, fontSize: 15, animation: "pop .2s ease" }}><Icon e="check" s={15} /></span>}
        {showErr && <span style={{ position: "absolute", right: 13, color: C.danger, fontSize: 15 }}>!</span>}
      </div>
      <div style={{ height: showErr ? 18 : 0, overflow: "hidden", transition: "height .18s" }}>
        <span style={{ font: `500 13px ${FB}`, color: C.danger }}>{showErr ? res : ""}</span>
      </div>
    </div>
  );
}

// ---- Animated view wrapper (fade+slide on mount) --------------------------
export function Fade({ children, k, style, dir = "up" }) {
  const off = dir === "up" ? "translateY(10px)" : dir === "right" ? "translateX(16px)" : "translateX(-16px)";
  const [on, setOn] = useState(false);
  useEffect(() => { const r = requestAnimationFrame(() => setOn(true)); return () => cancelAnimationFrame(r); }, [k]);
  return (
    <div key={k} style={{
      opacity: on ? 1 : 0, transform: on ? "none" : off,
      transition: "opacity .32s ease, transform .32s cubic-bezier(.22,1,.36,1)", ...style,
    }}>{children}</div>
  );
}

// ---- Stepper dots ----------------------------------------------------------
export function Steps({ n, i }) {
  return (
    <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
      {Array.from({ length: n }).map((_, k) => (
        <div key={k} style={{
          height: 4, borderRadius: 4, flex: k === i ? 2.2 : 1,
          background: k < i ? C.push : k === i ? C.amber : C.line,
          transition: "flex .3s ease, background .3s",
        }} />
      ))}
    </div>
  );
}

// ---- Count-up number (for prices) -----------------------------------------
function useCountUp(target, ms = 500) {
  const [v, setV] = useState(target);
  const from = useRef(target);
  useEffect(() => {
    const start = performance.now(), a = from.current, b = target;
    let raf;
    const tick = (t) => {
      const p = Math.min(1, (t - start) / ms);
      const e = 1 - Math.pow(1 - p, 3);
      setV(Math.round(a + (b - a) * e));
      if (p < 1) raf = requestAnimationFrame(tick); else from.current = b;
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [target]);
  return v;
}

// ============================================================
// MAP LAYER
// ------------------------------------------------------------
// The app renders maps through ONE component (<StormMap/>) and one satellite
// canvas (<PropertyDesigner/>). Both consume normalized props, so swapping the
// demo renderer for a real provider is a contained change.
//
// PRODUCTION SWAP — set MAP_PROVIDER and implement the adapter:
//
//   "google"  → Maps JavaScript API + Places + Drawing + Geometry libs
//               • satellite: mapTypeId: 'satellite', tilt: 0
//               • polygons:  google.maps.drawing.DrawingManager
//               • area:      google.maps.geometry.spherical.computeArea(path)
//                            ^ returns m² — multiply by 10.7639 for ft²
//               • grade:     Elevation API over the driveway path; rise/run
//                            gives true slope, replacing our neighborhood guess
//
//   "mapbox"  → Mapbox GL JS + mapbox-gl-draw + @turf/area
//               • satellite: style 'mapbox://styles/mapbox/satellite-streets-v12'
//               • area:      turf.area(polygon) → m²
//               • cheaper at volume, better offline/vector caching
//
// DULUTH GOTCHA: satellite basemaps are summer imagery. That is a FEATURE for
// outlining (you see pavement, not snow) but it means the customer is drawing
// on a scene that looks nothing like what they see out the window in January.
// Keep the address + street-view thumbnail visible so they can orient.
//
// GPS DRIFT: in heavy snow, phone GPS on the hillside can drift 30–50m. For
// driver tracking, smooth positions (Kalman or simple moving average), snap to
// road geometry, and never auto-fire "arrived" on raw GPS alone — require the
// driver's tap plus the before-photo, which is what this app already does.
// ============================================================
const MAP_PROVIDER = "demo"; // "demo" | "google" | "mapbox"

// Normalized lat/lng → screen projection for the demo renderer.
// A real provider handles this internally; we fake it so blips can be driven
// by the same {lat,lng} data shape the production adapter will emit.
const DULUTH_CENTER = { lat: 46.7900, lng: -92.0900 };
const DEMO_SPAN = { lat: 0.115, lng: 0.20 }; // visible window (fits Lincoln Pk → Lakeside)
function projectToDemo(lat, lng) {
  const x = ((lng - (DULUTH_CENTER.lng - DEMO_SPAN.lng / 2)) / DEMO_SPAN.lng) * 100;
  const y = (((DULUTH_CENTER.lat + DEMO_SPAN.lat / 2) - lat) / DEMO_SPAN.lat) * 100;
  return { x: Math.max(4, Math.min(96, x)), y: Math.max(4, Math.min(96, y)) };
}
function StormMap({ blips = [], pin, selected, tracking, driverPos, height = 1.15, showRoute }) {
  const flakes = useRef(Array.from({ length: 38 }, () => ({
    x: Math.random()*100, y: Math.random()*100, s: .5+Math.random()*1.5, d: .3+Math.random()*.7 })) ).current;
  const [, force] = useState(0);
  useEffect(() => {
    const t = setInterval(() => {
      flakes.forEach(f => { f.y += f.d; f.x += Math.sin(f.y/12)*.15; if (f.y > 102) { f.y = -2; f.x = Math.random()*100; } });
      force(n => n+1);
    }, 70);
    return () => clearInterval(t);
  }, []);
  return (
    <div style={{ position: "relative", width: "100%", aspectRatio: String(height),
      background: C.mapBg,
      borderRadius: 16, overflow: "hidden", border: `1px solid ${C.line}` }}>
      <svg style={{ position: "absolute", inset: 0, width: "100%", height: "100%", opacity: .5 }}>
        <defs><pattern id="g" width="34" height="34" patternUnits="userSpaceOnUse">
          <path d="M34 0H0V34" fill="none" stroke={C.mapGrid} strokeWidth="1" /></pattern></defs>
        <rect width="100%" height="100%" fill="url(#g)" />
      </svg>
      <svg style={{ position: "absolute", inset: 0, width: "100%", height: "100%" }} viewBox="0 0 100 100" preserveAspectRatio="none">
        {/* Lake Superior — Duluth's defining edge, runs SW→NE along the shore */}
        <path d="M100 42 L100 100 L38 100 Q58 76 78 58 Q88 49 100 42 Z"
          fill={C.plow + "1F"} stroke={C.plow + "40"} strokeWidth="0.8" />


        {/* the hillside ridge — Skyline Pkwy traces the top of the escarpment */}
        <path d="M0 22 Q26 20 48 30 T100 18" stroke={C.mistDim} strokeWidth="1.2" fill="none"
          strokeDasharray="4 3" opacity=".7" />

        {/* arterials running parallel to the shore */}
        <path d="M0 52 Q30 46 55 58 Q75 68 100 62" stroke={C.line} strokeWidth="2.6" fill="none" opacity=".65" />
        <path d="M0 40 Q32 35 58 47 Q78 57 100 50" stroke={C.line} strokeWidth="1.8" fill="none" opacity=".5" />
        {/* cross streets climbing the hill */}
        <path d="M22 8 L34 78" stroke={C.line} strokeWidth="1.5" fill="none" opacity=".45" />
        <path d="M46 6 L56 70" stroke={C.line} strokeWidth="1.5" fill="none" opacity=".45" />
        <path d="M70 4 L78 58" stroke={C.line} strokeWidth="1.3" fill="none" opacity=".38" />

        {showRoute && driverPos && (
          <line x1={driverPos.x} y1={driverPos.y} x2="50" y2="50" stroke={C.amber} strokeWidth="1.2"
            strokeDasharray="3 2" opacity=".8" />
        )}
      </svg>
      <div style={{ position: "absolute", right: 12, bottom: 9, font: `600 11px ${FB}`, color: C.plow, opacity: .75,
        pointerEvents: "none" }}>Lake Superior</div>
      {flakes.map((f, i) => <div key={i} style={{ position: "absolute", left: `${f.x}%`, top: `${f.y}%`,
        width: f.s*2.4, height: f.s*2.4, borderRadius: "50%", background: isLight ? "rgba(120,128,145,.35)" : "rgba(234,243,251,.5)", pointerEvents: "none" }} />)}
      {pin && (
        <div style={{ position: "absolute", left: "50%", top: "50%", transform: "translate(-50%,-100%)", textAlign: "center" }}>
          <div style={{ width: 16, height: 16, borderRadius: "50%", background: C.amber, border: `3px solid ${C.slate}`,
            margin: "0 auto", boxShadow: E.low }} />
          <div style={{ font: `600 11px ${FB}`, color: C.ice, marginTop: 4 }}>{pin === true ? "You" : pin}</div>
        </div>
      )}
      {blips.map((d, idx) => {
        // accept either screen coords (demo) or real {lat,lng} (production shape)
        const base = d.lat != null && d.lng != null ? projectToDemo(d.lat, d.lng) : { x: d.x, y: d.y };
        const pos = tracking && selected && d.id === selected.id ? driverPos : base;
        const isSel = selected && selected.id === d.id;
        return (
          <div key={d.id || idx} onClick={d.onClick} style={{ position: "absolute", left: `${pos.x}%`, top: `${pos.y}%`,
            transform: "translate(-50%,-50%)", cursor: d.onClick ? "pointer" : "default",
            transition: tracking ? "left 1s linear, top 1s linear" : "none" }}>
            {isSel && <div style={{ position: "absolute", inset: -10, borderRadius: "50%", border: `2px solid ${C.amber}`,
              animation: "ping 1.4s ease-out infinite" }} />}
            <div style={{ width: 30, height: 30, borderRadius: 9, display: "grid", placeItems: "center",
              background: isSel ? C.amber : C.slate, border: `1.5px solid ${isSel ? C.slate : C.line}`,
              color: isSel ? C.onAmber : C.ice, boxShadow: E.mid }}><Icon e="pickup" s={15} /></div>
          </div>
        );
      })}
      <style>{`@keyframes ping{0%{transform:scale(1);opacity:.9}100%{transform:scale(2.4);opacity:0}}`}</style>
    </div>
  );
}

// ---- Property designer (satellite outline) ---------------------------------
const tabStyle = (active, col) => ({ font: `700 12px ${FB}`, padding: "9px 14px", borderRadius: 9, cursor: "pointer",
  background: active ? col + "22" : C.night2, color: active ? col : C.mist, border: `1px solid ${active ? col : C.line}` });

function PropertyDesigner({ onDone, existing, compact }) {
  // LOCKED TWO-PHASE FLOW: phase 0 = plow areas, phase 1 = push-to areas.
  // No mode toggle — you can't accidentally draw the wrong kind of zone.
  const [phase, setPhase] = useState(0);
  const [zones, setZones] = useState(existing || []);
  const [draft, setDraft] = useState([]);
  const [nearFirst, setNearFirst] = useState(false);
  const svgRef = useRef();

  const VB_W = 150, VB_H = 100;
  const mode = phase === 0 ? "plow" : "push";
  const col = phase === 0 ? C.plow : C.push;

  // EXACT screen->SVG mapping. Uses the SVG's own matrix so it is correct
  // regardless of preserveAspectRatio, borders, or container rounding.
  const toVB = (e) => {
    const svg = svgRef.current;
    if (!svg) return { x: 0, y: 0 };
    const cx = e.clientX ?? (e.touches && e.touches[0]?.clientX) ?? 0;
    const cy = e.clientY ?? (e.touches && e.touches[0]?.clientY) ?? 0;
    const m = svg.getScreenCTM && svg.getScreenCTM();
    if (m && svg.createSVGPoint) {
      const pt = svg.createSVGPoint();
      pt.x = cx; pt.y = cy;
      const p = pt.matrixTransform(m.inverse());
      return { x: +p.x.toFixed(1), y: +p.y.toFixed(1) };
    }
    const r = svg.getBoundingClientRect(); // fallback
    return { x: +(((cx - r.left) / r.width) * VB_W).toFixed(1), y: +(((cy - r.top) / r.height) * VB_H).toFixed(1) };
  };
  const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
  const poly = pts => pts.map(p => `${p.x},${p.y}`).join(" ");

  // commit a finished shape. `_n: true` is stamped HERE (not on save) so the
  // renderer never mistakes a fresh zone for legacy 0-100 data and rescales it.
  const commit = (pts) => {
    if (pts.length > 2) setZones(z => [...z, { mode, pts, _n: true }]);
    setDraft([]); setNearFirst(false);
  };
  const tap = (e) => {
    const p = toVB(e);
    if (draft.length >= 3 && dist(p, draft[0]) < 6) { commit(draft); return; }
    setDraft(d => [...d, p]);
  };

  const zonesOf = (m) => zones.filter(z => z.mode === m);
  const plowSqFt = zonesToSqFt(zones);
  const q = areaQuote(plowSqFt);
  const animPrice = useCountUp(q.suggested, 320); // a suggestion — the customer names the price
  const animSqft = useCountUp(plowSqFt, 320);
  const hasPlow = plowSqFt > 0;

  // advancing auto-commits any open shape so nothing is silently lost
  const next = () => { if (draft.length > 2) commit(draft); else { setDraft([]); } setPhase(1); };
  const back = () => { setDraft([]); setNearFirst(false); setPhase(0); };
  const save = () => { const all = draft.length > 2 ? [...zones, { mode, pts: draft, _n: true }] : zones; onDone(all); };

  const canAdvance = phase === 0 ? (zonesOf("plow").length > 0 || draft.length > 2) : true;

  return (
    <div>
      {/* phase header */}
      <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 10 }}>
        <div style={{ width: 30, height: 30, borderRadius: 9, background: col + "22", border: `1.5px solid ${col}`,
          display: "grid", placeItems: "center", font: `800 13px ${FB}`, color: col, flexShrink: 0 }}>{phase + 1}</div>
        <div style={{ flex: 1 }}>
          <div style={{ font: `700 15px ${FB}`, color: C.ice }}>
            {phase === 0 ? "Where should we plow?" : "Where should the snow go?"}</div>
          <div style={{ font: `500 13px ${FB}`, color: C.mist, marginTop: 1 }}>
            {phase === 0 ? "Step 1 of 2 · this sets your price" : "Step 2 of 2 · keeps snow off what matters"}</div>
        </div>
        <Steps n={2} i={phase} />
      </div>

      {/* single live instruction */}
      <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 8, minHeight: 18 }}>
        <span style={{ width: 7, height: 7, borderRadius: "50%", background: col, flexShrink: 0 }} />
        <span style={{ font: `600 12px ${FB}`, color: nearFirst ? col : C.mist }}>
          {draft.length === 0
            ? (zonesOf(mode).length ? "Add another area, or continue." : "Tap each corner of the area.")
            : draft.length < 3 ? `Keep going — ${3 - draft.length} more corner${3 - draft.length > 1 ? "s" : ""}.`
            : nearFirst ? "Release here to close the shape"
            : "Tap the pulsing dot to finish this shape."}
        </span>
      </div>

      <div style={{ position: "relative", borderRadius: 14, overflow: "hidden",
        border: `1.5px solid ${draft.length ? col : C.line}`, transition: "border-color .2s" }}>
        <div style={{ position: "absolute", inset: 0, background: "linear-gradient(115deg,#2c3a2a,#38472f 40%,#2a3526)" }} />
        <svg ref={svgRef} onClick={tap}
          onMouseMove={(e) => { if (draft.length >= 3) setNearFirst(dist(toVB(e), draft[0]) < 6); }}
          onMouseLeave={() => setNearFirst(false)}
          viewBox={`0 0 ${VB_W} ${VB_H}`} preserveAspectRatio="xMidYMid meet"
          style={{ position: "relative", width: "100%", aspectRatio: compact ? "1.9" : "1.5", display: "block", cursor: "crosshair", touchAction: "manipulation" }}>
          <rect x="57" y="20" width="36" height="18" rx="1" fill="#5a4634" stroke="#33281d" strokeWidth=".5" />
          <rect x="70" y="38" width="12" height="42" fill="#4b4b52" opacity=".85" />
          <rect x="18" y="72" width="114" height="9" fill="#3a3a40" opacity=".7" />
          <circle cx="36" cy="30" r="7" fill="#2f4a2c" /><circle cx="112" cy="52" r="6" fill="#2f4a2c" />
          <circle cx="126" cy="26" r="5" fill="#2f4a2c" />

          {/* committed zones. Legacy (seed) data is 0-100 on x and lacks _n. */}
          {zones.map((z, i) => {
            const zc = z.mode === "plow" ? C.plow : C.push;
            const legacy = !z._n && Math.max(...z.pts.map(p => p.x)) <= 100;
            const pts = legacy ? z.pts.map(p => ({ x: p.x * 1.5, y: p.y })) : z.pts;
            const dim = z.mode !== mode; // previous phase's zones fade back
            return (
              <g key={i} opacity={dim ? 0.45 : 1}>
                <polygon points={poly(pts)} fill={zc + (dim ? "22" : "3A")} stroke={zc} strokeWidth={dim ? 0.8 : 1.1} strokeLinejoin="round" />
                {!dim && pts.map((p, j) => <circle key={j} cx={p.x} cy={p.y} r="1.3" fill={zc} />)}
              </g>
            );
          })}

          {/* in-progress: always rendered as a closed shape so it reads clearly */}
          {draft.length > 0 && (
            <g>
              {draft.length >= 2 && <polygon points={poly(draft)} fill={col + "26"} stroke={col} strokeWidth="1.1"
                strokeLinejoin="round" strokeDasharray={draft.length >= 3 ? "none" : "3 2"} />}
              {draft.map((p, i) => (
                <circle key={i} cx={p.x} cy={p.y} r={i === 0 ? (nearFirst ? 3.6 : 2.6) : 1.7}
                  fill={i === 0 ? col : C.night} stroke={col} strokeWidth={i === 0 ? 1.4 : 1.1}
                  style={{ transition: "r .12s" }} />
              ))}
              {draft.length >= 3 && (
                <circle cx={draft[0].x} cy={draft[0].y} r="4.5" fill="none" stroke={col} strokeWidth="0.8">
                  <animate attributeName="r" values="3.2;5.8;3.2" dur="1.3s" repeatCount="indefinite" />
                  <animate attributeName="opacity" values=".8;0;.8" dur="1.3s" repeatCount="indefinite" />
                </circle>
              )}
            </g>
          )}
        </svg>

        {/* live price chip — only meaningful in the plow phase */}
        {phase === 0 && (
          <div style={{ position: "absolute", top: 10, right: 10, background: C.glassStrong, backdropFilter: "blur(6px)",
            border: `1px solid ${hasPlow ? C.amber : C.line}`, borderRadius: 12, padding: "8px 12px", textAlign: "right", transition: "border-color .2s" }}>
            <div style={{ font: `800 26px ${FD}`, textTransform: "uppercase", color: hasPlow ? C.amber : C.mistDim, lineHeight: 1 }}>{hasPlow ? `$${animPrice}` : "—"}</div>
            <div style={{ font: `600 10px ${FB}`, color: C.mist, marginTop: 3 }}>{hasPlow ? `${animSqft.toLocaleString()} sq ft` : "outline to price"}</div>
          </div>
        )}

        {/* on-canvas controls */}
        <div style={{ position: "absolute", bottom: 10, left: 10, right: 10, display: "flex", gap: 8, flexWrap: "wrap" }}>
          {draft.length >= 3 && (
            <button onClick={() => commit(draft)} style={{ ...canvasBtn, background: col, color: C.onAmber, border: "none", fontWeight: 800 }}>
              <Icon e="check" s={13} /> Finish shape</button>
          )}
          {draft.length > 0 && <button onClick={() => setDraft(d => d.slice(0, -1))} style={canvasBtn}><Icon e="undo" s={13} /> Undo point</button>}
          {draft.length === 0 && zonesOf(mode).length > 0 && (
            <button onClick={() => { const last = [...zones].reverse().find(z => z.mode === mode);
              setZones(z => z.filter(x => x !== last)); }} style={canvasBtn}><Icon e="undo" s={13} /> Remove last area</button>
          )}
        </div>
      </div>

      {/* what's locked in so far */}
      <div style={{ display: "flex", gap: 8, marginTop: 10, flexWrap: "wrap" }}>
        <Chip color={phase === 0 ? C.plow : C.mistDim}>
          {zonesOf("plow").length} plow area{zonesOf("plow").length !== 1 ? "s" : ""}{phase > 0 ? " · locked" : ""}</Chip>
        <Chip color={phase === 1 ? C.push : C.mistDim}>{zonesOf("push").length} push area{zonesOf("push").length !== 1 ? "s" : ""}</Chip>
        {phase === 1 && <Chip color={C.mistDim}>Anything unmarked is left untouched</Chip>}
      </div>

      {/* price breakdown (plow phase) */}
      {phase === 0 && hasPlow && (
        <div style={{ marginTop: 12, background: C.night2, border: `1px solid ${C.line}`, borderRadius: 12, padding: "12px 14px" }}>
          <Row label="Measured area" value={`${plowSqFt.toLocaleString()} sq ft`} />
          <div style={{ height: 1, background: C.line, margin: "10px 0" }} />
          <Row label="Suggested offer" value={`$${q.suggested}`} big />
          <div style={{ font: `400 13px ${FB}`, color: C.mistDim, marginTop: 4 }}>A suggestion — you choose your offer when you book.</div>
        </div>
      )}

      {/* footer nav */}
      <div style={{ marginTop: 16, display: "flex", gap: 10 }}>
        {phase === 1 && <Btn kind="dark" onClick={back}>‹ Back</Btn>}
        {phase === 0 ? (
          <Btn full onClick={next} disabled={!canAdvance}>
            {canAdvance ? "Next · where to push snow ›" : "Outline a plow area first"}
          </Btn>
        ) : (
          <Btn full onClick={save}>Save property</Btn>
        )}
      </div>
      {phase === 1 && zonesOf("push").length === 0 && draft.length === 0 && (
        <button onClick={save} style={{ width: "100%", marginTop: 8, background: "transparent", border: "none",
          color: C.mistDim, font: `600 12px ${FB}`, cursor: "pointer", padding: 8 }}>
          Skip — driver picks a safe spot
        </button>
      )}
    </div>
  );
}
const canvasBtn = { font: `600 11px ${FB}`, padding: "8px 12px", borderRadius: 9, cursor: "pointer",
  background: C.glassStrong, backdropFilter: "blur(6px)", color: C.ice, border: `1px solid ${C.line}` };

// small read-only property thumbnail
function PropertyThumb({ zones, img }) {
  if (img) return (
    <div style={{ width: 58, height: 40, borderRadius: 8, overflow: "hidden", border: `1px solid ${C.line}`, flexShrink: 0 }}>
      <img src={img} alt="" style={{ width: "100%", height: "100%", objectFit: "cover", display: "block" }} />
    </div>
  );
  const poly = pts => pts.map(p => `${p.x},${p.y}`).join(" ");
  const norm = (z) => {
    const legacy = Math.max(...z.pts.map(p => p.x)) <= 100 && !z._n;
    return legacy ? z.pts.map(p => ({ x: p.x * 1.5, y: p.y })) : z.pts;
  };
  return (
    <div style={{ width: 58, height: 40, borderRadius: 8, overflow: "hidden", border: `1px solid ${C.line}`, flexShrink: 0 }}>
      <div style={{ position: "relative", width: "100%", height: "100%", background: "linear-gradient(115deg,#2c3a2a,#38472f)" }}>
        <svg viewBox="0 0 150 100" preserveAspectRatio="xMidYMid slice" style={{ position: "absolute", inset: 0, width: "100%", height: "100%" }}>
          <rect x="57" y="20" width="36" height="18" fill="#5a4634" />
          {zones?.filter((z) => z.pts).map((z, i) => <polygon key={i} points={poly(norm(z))} fill={(z.mode === "plow" ? C.plow : C.push) + "55"}
            stroke={z.mode === "plow" ? C.plow : C.push} strokeWidth="2" />)}
        </svg>
      </div>
    </div>
  );
}

// bottom nav
function TabBar({ tabs, active, onChange }) {
  // iOS-style tab bar: glass, tint-only selection, no pills or glows.
  return (
    <nav style={{ position: "sticky", bottom: 0, display: "flex", gap: 4,
      background: C.glass, backdropFilter: "saturate(180%) blur(20px)", WebkitBackdropFilter: "saturate(180%) blur(20px)",
      borderTop: `1px solid ${C.line}`, zIndex: 20,
      padding: `6px ${S.sm}px calc(6px + env(safe-area-inset-bottom))` }}>
      {tabs.map(t => {
        const on = active === t.id;
        return (
          <button key={t.id} onClick={() => onChange(t.id)} aria-current={on ? "page" : undefined}
            style={{ flex: 1, background: "transparent", border: "none",
            cursor: "pointer", minHeight: 52, padding: "6px 2px", display: "flex", flexDirection: "column",
            alignItems: "center", justifyContent: "center", gap: 4, color: on ? C.amber : C.mistDim,
            transition: "color .2s", WebkitTapHighlightColor: "transparent" }}>
            <Icon e={t.icon} s={22} strokeWidth={on ? 2 : 1.7} />
            <span style={{ font: `600 10.5px ${FB}` }}>{t.label}</span>
          </button>
        );
      })}
    </nav>
  );
}

// toast
function Toast({ msg }) {
  if (!msg) return null;
  return <div style={{ position: "fixed", bottom: 96, left: "50%", transform: "translateX(-50%)", zIndex: 80,
    background: C.glassStrong, backdropFilter: "blur(12px)", border: `1px solid ${C.line}`, color: C.ice,
    font: `600 13px/1.4 ${FB}`, padding: "13px 18px", borderRadius: 14, boxShadow: E.high, maxWidth: 340,
    display: "flex", alignItems: "center", gap: 10, animation: `toastIn .34s ${EASE}` }}>
    <span style={{ fontSize: 15, flexShrink: 0 }}><Icon e="snowflake" s={15} /></span>{msg}</div>;
}
// ============================================================
// ONBOARDING — guided, sub-60-second first-time setup
// ============================================================
// ============================================================
// GEOCODING LAYER
// ------------------------------------------------------------
// PRODUCTION SWAP: only `geocode()` and `locateMe()` touch address data.
// Replace their bodies with Google Places Autocomplete or Mapbox Geocoding
// and the rest of the app is unchanged — everything downstream consumes the
// same normalized shape: { id, line1, city, state, zip, lat, lng, hood }.
// ============================================================

// Duluth rises ~800ft from the lake in about a mile, so neighborhood is a
// strong predictor of driveway grade. We use it to PRE-FILL the pricing
// modifier instead of making the customer guess.
const HOODS = {
  hillside:    { label: "Hillside",      grade: "steep",    note: "Steep grade · ice-prone" },
  chester:     { label: "Chester Park",  grade: "steep",    note: "Steep grade" },
  congdon:     { label: "Congdon Park",  grade: "moderate", note: "Rolling terrain" },
  woodland:    { label: "Woodland",      grade: "moderate", note: "Rolling terrain" },
  kenwood:     { label: "Kenwood",       grade: "moderate", note: "Rolling terrain" },
  piedmont:    { label: "Piedmont",      grade: "steep",    note: "Steep grade" },
  heights:     { label: "Duluth Heights", grade: "moderate", note: "Upper plateau" },
  lakeside:    { label: "Lakeside",      grade: "moderate", note: "Lake-effect belt" },
  lincoln:     { label: "Lincoln Park",  grade: "moderate", note: "West hillside" },
  downtown:    { label: "Downtown",      grade: "flat",     note: "Flat · city grid" },
  parkpoint:   { label: "Park Point",    grade: "flat",     note: "Flat · sand spit" },
  endion:      { label: "Endion",        grade: "moderate", note: "Near lake" },
};

// A realistic Duluth street sample. In production this comes from the
// autocomplete provider; the shape is identical.
const ADDRESS_DB = [
  { n: "1420", st: "Woodland Ave",     zip: "55803", hood: "woodland",  lat: 46.8203, lng: -92.0794 },
  { n: "2115", st: "Woodland Ave",     zip: "55803", hood: "woodland",  lat: 46.8256, lng: -92.0781 },
  { n: "1418", st: "E 4th St",         zip: "55805", hood: "hillside",  lat: 46.7902, lng: -92.0902 },
  { n: "824",  st: "E 5th St",         zip: "55805", hood: "hillside",  lat: 46.7891, lng: -92.0967 },
  { n: "1310", st: "E 8th St",         zip: "55805", hood: "chester",   lat: 46.7935, lng: -92.0921 },
  { n: "2201", st: "London Rd",        zip: "55812", hood: "endion",    lat: 46.8021, lng: -92.0724 },
  { n: "3410", st: "London Rd",        zip: "55804", hood: "lakeside",  lat: 46.8168, lng: -92.0448 },
  { n: "4520", st: "London Rd",        zip: "55804", hood: "lakeside",  lat: 46.8290, lng: -92.0221 },
  { n: "31",   st: "W Superior St",    zip: "55802", hood: "downtown",  lat: 46.7825, lng: -92.1013 },
  { n: "402",  st: "W Superior St",    zip: "55802", hood: "downtown",  lat: 46.7808, lng: -92.1052 },
  { n: "1201", st: "E Superior St",    zip: "55805", hood: "endion",    lat: 46.7938, lng: -92.0836 },
  { n: "2630", st: "Piedmont Ave",     zip: "55811", hood: "piedmont",  lat: 46.7745, lng: -92.1436 },
  { n: "1815", st: "Kenwood Ave",      zip: "55811", hood: "kenwood",   lat: 46.8145, lng: -92.1075 },
  { n: "920",  st: "Arrowhead Rd",     zip: "55811", hood: "kenwood",   lat: 46.8221, lng: -92.1128 },
  { n: "1425", st: "Arrowhead Rd",     zip: "55811", hood: "heights",   lat: 46.8235, lng: -92.1210 },
  { n: "310",  st: "Skyline Pkwy",     zip: "55805", hood: "hillside",  lat: 46.7960, lng: -92.1005 },
  { n: "2114", st: "W 3rd St",         zip: "55806", hood: "lincoln",   lat: 46.7671, lng: -92.1291 },
  { n: "1902", st: "Grand Ave",        zip: "55806", hood: "lincoln",   lat: 46.7398, lng: -92.1584 },
  { n: "5230", st: "Glenwood St",      zip: "55804", hood: "lakeside",  lat: 46.8343, lng: -92.0189 },
  { n: "1130", st: "Rice Lake Rd",     zip: "55811", hood: "heights",   lat: 46.8322, lng: -92.1102 },
  { n: "2727", st: "Minnesota Ave",    zip: "55802", hood: "parkpoint", lat: 46.7512, lng: -92.0801 },
  { n: "1615", st: "Vermilion Rd",     zip: "55812", hood: "congdon",   lat: 46.8098, lng: -92.0637 },
  { n: "2340", st: "E Superior St",    zip: "55812", hood: "congdon",   lat: 46.8055, lng: -92.0688 },
  { n: "615",  st: "Chester Park Dr",  zip: "55812", hood: "chester",   lat: 46.7988, lng: -92.0873 },
];

function normalizeAddr(r, i) {
  const hood = HOODS[r.hood];
  return {
    id: `a${i}`, line1: `${r.n} ${r.st}`, city: "Duluth", state: "MN", zip: r.zip,
    full: `${r.n} ${r.st}, Duluth, MN ${r.zip}`,
    lat: r.lat, lng: r.lng, hood: r.hood,
    hoodLabel: hood.label, gradeHint: hood.grade, hoodNote: hood.note,
  };
}

// fuzzy-ish scoring: prefix on house number, substring on street, hood match
function geocode(query, limit = 5) {
  const q = query.trim().toLowerCase();
  if (q.length < 2) return [];
  const toks = q.split(/\s+/);
  return ADDRESS_DB.map(normalizeAddr)
    .map(a => {
      const hay = `${a.line1} ${a.hoodLabel} ${a.zip}`.toLowerCase();
      let score = 0;
      toks.forEach(t => {
        if (hay.startsWith(t)) score += 6;
        else if (hay.includes(t)) score += 3;
        if (a.line1.toLowerCase().split(" ").some(w => w.startsWith(t))) score += 2;
      });
      return { a, score };
    })
    .filter(x => x.score > 0)
    .sort((x, y) => y.score - x.score)
    .slice(0, limit)
    .map(x => x.a);
}

// PRODUCTION: navigator.geolocation.getCurrentPosition + reverse geocode
function locateMe() {
  return new Promise(res => setTimeout(() => res(normalizeAddr(ADDRESS_DB[0], 0)), 700));
}

// ambient drifting snow for the hero
function HeroSnow() {
  const flakes = useRef(Array.from({ length: 26 }, (_, i) => ({
    x: Math.random() * 100, d: 3 + Math.random() * 4, delay: -Math.random() * 6,
    s: 1.5 + Math.random() * 2.5, o: .3 + Math.random() * .5,
  }))).current;
  return (
    <div style={{ position: "absolute", inset: 0, overflow: "hidden", pointerEvents: "none" }}>
      {flakes.map((f, i) => (
        <div key={i} style={{ position: "absolute", left: `${f.x}%`, top: -8, width: f.s, height: f.s,
          borderRadius: "50%", background: "#fff", opacity: f.o,
          animation: `fall ${f.d}s ${f.delay}s linear infinite` }} />
      ))}
    </div>
  );
}

// ---- Address search with locate-me + terrain read -------------------------
function AddressSearch({ value, onChange, picked, onPick, compact }) {
  const [locating, setLocating] = useState(false);
  const [focused, setFocused] = useState(false);
  const results = useMemo(() => (picked ? [] : geocode(value)), [value, picked]);

  const useMyLocation = async () => {
    setLocating(true);
    const a = await locateMe();
    setLocating(false);
    onPick(a);
  };

  return (
    <div>
      <Field icon="pin" value={value} onChange={onChange} placeholder="Street address"
        autoFocus={!compact} />

      {/* locate me */}
      {!picked && (
        <button onClick={useMyLocation} disabled={locating}
          style={{ width: "100%", marginTop: 8, display: "flex", alignItems: "center", gap: 10,
            padding: "12px 14px", borderRadius: 12, minHeight: TAP, cursor: "pointer", textAlign: "left",
            background: C.night2, border: `1px solid ${C.line}`, WebkitTapHighlightColor: "transparent" }}>
          <span style={{ width: 28, height: 28, borderRadius: 9, background: C.plow + "1E", display: "grid",
            placeItems: "center", fontSize: 14, flexShrink: 0 }}>
            {locating ? <span style={{ width: 13, height: 13, borderRadius: "50%", border: `2px solid ${C.plow}44`,
              borderTopColor: C.plow, animation: "spin .7s linear infinite", display: "block" }} /> : <Icon e="target" s={14} />}</span>
          <span style={{ font: `600 13px ${FB}`, color: locating ? C.mist : C.plow }}>
            {locating ? "Finding you…" : "Use my current location"}</span>
        </button>
      )}

      {/* results */}
      {results.length > 0 && (
        <div style={{ marginTop: 8, background: C.slate, border: `1px solid ${C.line}`, borderRadius: 14,
          overflow: "hidden", boxShadow: E.mid }}>
          {results.map((a, i) => (
            <button key={a.id} onClick={() => onPick(a)}
              style={{ display: "flex", gap: 11, alignItems: "center", width: "100%", textAlign: "left",
                cursor: "pointer", background: "transparent", border: "none", minHeight: TAP,
                borderBottom: i < results.length - 1 ? `1px solid ${C.lineSoft}` : "none",
                padding: "12px 14px", WebkitTapHighlightColor: "transparent" }}>
              <span style={{ width: 30, height: 30, borderRadius: 9, background: C.night2, display: "grid",
                placeItems: "center", fontSize: 13, flexShrink: 0 }}><Icon e="pin" s={13} /></span>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ font: `600 14px ${FB}`, color: C.ice }}>{a.line1}</div>
                <div style={{ font: `500 13px ${FB}`, color: C.mist, marginTop: 2 }}>
                  {a.hoodLabel} · {a.city}, {a.state} {a.zip}</div>
              </div>
              {a.gradeHint !== "flat" && (
                <Chip color={a.gradeHint === "steep" ? C.danger : C.amber}>
                  {a.gradeHint}</Chip>
              )}
            </button>
          ))}
        </div>
      )}

      {/* confirmed address + terrain read */}
      {picked && (
        <div style={{ marginTop: 10, background: C.push + "10", border: `1px solid ${C.push}44`,
          borderRadius: 14, padding: 14, animation: `rise .25s ${EASE}` }}>
          <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 10 }}>
            <span style={{ width: 26, height: 26, borderRadius: "50%", background: C.push, display: "grid",
              placeItems: "center", fontSize: 13, color: C.onPush, fontWeight: 900, flexShrink: 0 }}><Icon e="check" s={13} /></span>
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ font: `700 14px ${FB}`, color: C.ice }}>{picked.line1}</div>
              <div style={{ font: `500 13px ${FB}`, color: C.mist, marginTop: 1 }}>
                {picked.city}, {picked.state} {picked.zip}</div>
            </div>
            <button onClick={() => { onChange(""); onPick(null); }}
              style={{ ...miniBtn, minHeight: 32, fontSize: 12 }}>Change</button>
          </div>
          {/* terrain auto-detect */}
          <div style={{ display: "flex", alignItems: "center", gap: 9, paddingTop: 10,
            borderTop: `1px solid ${C.push}22` }}>
            <span style={{ fontSize: 14 }}><Icon e="mountain" s={14} /></span>
            <div style={{ font: `500 11px/1.45 ${FB}`, color: C.mist }}>
              <b style={{ color: C.ice }}>{picked.hoodLabel}</b> — {picked.hoodNote}. We've pre-set your
              grade to <b style={{ color: C.amber }}>{MODIFIERS.grade[picked.gradeHint].label.toLowerCase()}</b>; you can change it next.
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

// ---- No plow needed: one small sheet for everything that isn't a driveway ----
// Opened by one quiet line on the booking screen and one under the setup map. A dig-out or
// jump-start only needs where the car is and which car, never a driveway outline.
const HELP = [
  { id: "digout", icon: "car", title: "Dig out my car", sub: "Buried in snow or behind the plow's berm", ask: "Which car?", eg: "Blue Subaru on the street, facing downhill" },
  { id: "jumpstart", icon: "battery", title: "Jump-start", sub: "Dead battery", ask: "Which car?", eg: "Silver F-150 in the driveway" },
];
const helpQuote = (jobType, property, depth) => { const q = quoteJob({ jobType, property, depth }); return withOffer(q, q.standardOffer); };
// Snow on the ground from the weather service ("light" until it answers).
function useSnowDepth() {
  const [d, setD] = useState("light");
  useEffect(() => {
    let on = true;
    fetchSnowForecast().then((f) => { const est = Math.max(f?.last24 || 0, f?.next12 || 0); if (on && est >= 1) setD(depthForInches(est).id); }).catch(() => {});
    return () => { on = false; };
  }, []);
  return d;
}
let setupHelp = null;   // booked during first-time setup; the booking screen picks it up once
const helpLink = (go) => (HELP.some((h) => h.id === go) ? go : null);
function HelpSheet({ start = null, home = null, quoteFor, onShovel, onBook, cardName, onClose }) {
  const [type, setType] = useState(start);
  const [place, setPlace] = useState(home);
  const [q, setQ] = useState(""), [sugs, setSugs] = useState([]), [msg, setMsg] = useState(""), [finding, setFinding] = useState(false);
  const [note, setNote] = useState("");
  const h = HELP.find((x) => x.id === type);
  useEffect(() => {
    if (place || q.trim().length < 4) { setSugs([]); return; }
    let on = true;
    const t = setTimeout(() => searchAddresses(q).then((x) => on && setSugs(x)).catch(() => on && setSugs([])), 220);
    return () => { on = false; clearTimeout(t); };
  }, [q, place]);
  const pick = (p) => {
    if (!inServiceArea(p.lat, p.lng)) { setMsg("That's outside our area for now. We're in the Twin Ports, Hermantown, Proctor, Esko and Cloquet."); return; }
    setPlace(p); setSugs([]); setQ(""); setMsg("");
  };
  const locate = () => { setFinding(true); setMsg(""); whereAmI().then(pick).catch((e) => setMsg(e.message)).finally(() => setFinding(false)); };
  const total = (t) => quoteFor(t, place).riderTotal;
  const input = { width: "100%", boxSizing: "border-box", background: C.slate, border: `1px solid ${C.line}`, borderRadius: 12, padding: "13px 14px", font: `400 16px/1.4 ${FB}`, color: C.ice, outline: "none" };
  const label = { display: "block", font: `600 14.5px ${FB}`, color: C.ice, margin: "18px 0 8px" };
  const link = { background: "none", border: "none", cursor: "pointer", minHeight: 40, padding: 0, font: `600 14px ${FB}`, color: C.amber };
  const ready = h && place && note.trim().length > 2;
  const Row = ({ icon, title, sub: s2, price, onClick }) => (
    <button onClick={onClick} style={{ display: "flex", alignItems: "center", gap: 12, width: "100%", textAlign: "left", cursor: "pointer", minHeight: 62, padding: "10px 14px",
      borderRadius: 14, background: C.slate, border: `1.5px solid ${C.line}`, WebkitTapHighlightColor: "transparent" }}>
      <span style={{ color: C.ice, display: "flex" }}><Icon e={icon} s={20} /></span>
      <span style={{ flex: 1, minWidth: 0 }}><span style={{ display: "block", font: `600 15px ${FB}`, color: C.ice }}>{title}</span>
        <span style={{ display: "block", font: `400 13px ${FB}`, color: C.mist, marginTop: 2 }}>{s2}</span></span>
      {price != null && <b style={{ font: `700 16px ${FB}`, color: C.ice }}>${price}</b>}
    </button>
  );
  return (
    <Sheet onClose={onClose}>
      <div style={{ display: "flex", alignItems: "baseline", justifyContent: "space-between", gap: 12 }}>
        <h3 style={{ ...H(24), margin: h ? 0 : "0 0 14px" }}>{h ? h.title : "No plow needed"}</h3>
        {h && <b style={{ font: `700 20px ${FB}`, color: C.ice }}>${total(type)}</b>}
      </div>
      {!h && <div style={{ display: "grid", gap: 8 }}>
        {onShovel && Row({ icon: "broom", title: "Shoveling only", sub: "Sidewalks, patio, porch. Priced by size.", onClick: onShovel })}
        {HELP.map((x) => <React.Fragment key={x.id}>{Row({ ...x, price: total(x.id), onClick: () => setType(x.id) })}</React.Fragment>)}
      </div>}
      {h && <button onClick={() => setType(null)} style={{ ...link, color: C.mist }}>Not this? See other options</button>}
      {h && <>
        <label htmlFor="help-where" style={{ ...label, marginTop: 8 }}>Where is the car?</label>
        {place ? (
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, padding: "4px 14px", borderRadius: 12, background: C.slate, border: `1px solid ${C.line}` }}>
            <span style={{ font: `500 15px/1.35 ${FB}`, color: C.ice, minWidth: 0, overflowWrap: "anywhere" }}>{place.addr}</span>
            <button onClick={() => setPlace(null)} style={{ ...link, flexShrink: 0 }}>Change</button>
          </div>
        ) : <>
          <input id="help-where" value={q} onChange={(e) => { setQ(e.target.value); setMsg(""); }} placeholder="Street address" autoComplete="street-address" style={input} />
          {sugs.length > 0 && <div style={{ marginTop: 6, borderRadius: 12, overflow: "hidden", border: `1px solid ${C.line}`, background: C.slate }}>
            {sugs.map((p) => <button key={p.addr} onClick={() => pick(p)} style={{ display: "block", width: "100%", textAlign: "left", minHeight: 46, padding: "10px 14px", background: "none", border: "none",
              borderBottom: `1px solid ${C.lineSoft}`, cursor: "pointer", font: `400 15px/1.35 ${FB}`, color: C.ice }}>{p.addr}</button>)}
          </div>}
          <button onClick={locate} disabled={finding} style={{ ...link, display: "inline-flex", alignItems: "center", gap: 7, marginTop: 4 }}><Icon e="target" s={15} /> {finding ? "Finding you…" : "Use my location"}</button>
        </>}
        {msg && <div role="alert" style={{ font: `500 14px/1.45 ${FB}`, color: C.danger, marginTop: 4 }}>{msg}</div>}
        <label htmlFor="help-note" style={label}>{h.ask}</label>
        <input id="help-note" value={note} onChange={(e) => setNote(e.target.value.slice(0, 200))} placeholder={h.eg} style={input} />
        <Btn full kind="good" disabled={!ready} onClick={() => onBook({ type, place, note: note.trim(), quote: quoteFor(type, place) })} style={{ minHeight: 56, marginTop: 18 }}>
          {ready ? `Book ${thing(type)} · $${total(type)}` : place ? "Add which car to book" : "Add an address to book"}</Btn>
        <p style={{ font: `400 13px/1.45 ${FB}`, color: C.mist, textAlign: "center", margin: "10px 6px 0" }}>
          Goes to drivers right away. {cardName ? <>Holds ${total(type)} on your <b style={{ color: C.ice }}>{cardName}</b>, charged</> : "Your card is held, then charged"} only after it's done.</p>
      </>}
    </Sheet>
  );
}

function Onboarding() {
  const { state, dispatch } = useStore();
  const [step, setStep] = useState(state.userId || supabaseEnabled ? 1 : 0); // signed-in users and guests from the homepage skip the welcome hero
  // The homepage price check can hand over the address they typed, so the map opens on their house.
  const [prefill] = useState(() => {
    try { const p = JSON.parse(localStorage.getItem("drift.prefill") || "null"); return p?.center ? { address: p.address, center: p.center } : null; } catch { return null; }
  }); // { address, center, features, sqft, mapImg }
  const go = (n) => setStep(n);
  useEffect(() => { track("map_start"); fbTrack("InitiateCheckout"); }, []);
  // Car dig-out or jump-start: skips the map. Their address is saved so tracking and sign-in work.
  const link = useDeepLink();
  const [help, setHelp] = useState(null);   // null, "" (pick one) or the one they came for
  // Shoveling only: same map, but it asks for the walks and never for a driveway.
  const [want, setWant] = useState(link.go === "shovel" ? "shovel" : "plow");
  const [place, setPlace] = useState(null);   // the address they already gave, kept if they switch
  const [drawn, setDrawn] = useState(false);
  const pickWant = (w) => { consumeLink("go"); setHelp(null); setWant(w); window.scrollTo(0, 0); };
  useEffect(() => {
    const h = helpLink(link.go);
    // Not used up yet: if their account or saved map turns up a moment later, the booking screen still opens on it.
    if (h) { setStep(1); setHelp(h); }
    else if (link.go === "shovel") { setStep(1); setWant("shovel"); }
  }, [link.go]);
  const depth = useSnowDepth();
  const bookHelp = (b) => {
    consumeLink("go");
    setupHelp = b;
    dispatch({ type: "ONBOARD_DONE", profile: state.profile, property: { id: newPropertyId(), label: "My place", addr: b.place.addr, lat: b.place.lat, lng: b.place.lng,
      center: { lat: b.place.lat, lng: b.place.lng }, grade: "flat", hazards: [], shared: false, size: SIZES[1], features: [], zones: [], sqft: 0 } });
    window.scrollTo(0, 0);
  };

  // Straight from the map to their price. Name, phone, email and the agreements are
  // collected when they book (CheckoutAccount + ConsentGate), not before they see a price.
  const finish = (prop) => {
    consumeLink("go");
    const fp = state.profile;
    const property = {
      id: newPropertyId(), label: "Home",
      addr: prop?.address || "Your property",
      lat: prop?.center?.lat, lng: prop?.center?.lng,
      grade: "flat", hazards: [], shared: false,
      size: SIZES[1],
      features: prop?.features || [], sqft: prop?.sqft || 0, center: prop?.center, mapImg: prop?.mapImg,
      zones: prop?.zones || [],
    };
    try { localStorage.removeItem("drift.prefill"); } catch { /* ignore */ }
    // Mapped something to shovel: it starts checked on the booking screen (they can uncheck it).
    if ((prop?.features || []).some(isShovel)) shovelReturn = { jobType: property.sqft > 0 ? "driveway" : "sidewalk" };
    dispatch({ type: "ONBOARD_DONE", profile: fp, property });
    track("map_done");
    window.scrollTo(0, 0);
  };

  return (
    <div style={{ padding: "0 20px", flex: 1, display: "flex", flexDirection: "column" }}>
      {step === 0 && (
        <Fade k="w" style={{ flex: 1, display: "flex", flexDirection: "column", justifyContent: "center", paddingBottom: 24 }}>
          <OnboardHero />

          <h1 style={{ ...H(40), margin: "0 0 10px", textAlign: "center" }}>
            Never shovel <span style={{ color: C.amber }}>again</span></h1>
          <p style={{ ...sub, maxWidth: 320, margin: "0 auto 18px", textAlign: "center", fontSize: 16 }}>
            Set up your driveway once. Then, whenever it snows, tap one button and a local plow operator comes and clears it. You only pay when it's done.
          </p>

          {/* what you get (no made-up reviews or customer counts) */}
          <div style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: 14, flexWrap: "wrap", marginBottom: S.xl,
            font: `600 12px ${FB}`, color: C.mist }}>
            <span>Pay per storm</span><span>·</span><span>Local drivers</span><span>·</span><span>Photo proof</span>
          </div>

          <Btn full onClick={() => go(1)}>Get started</Btn>
          <button onClick={() => dispatch({ type: "ROLE", role: "driver" })}
            style={{ width: "100%", marginTop: S.md, background: "transparent", border: "none", cursor: "pointer",
              color: C.mist, font: `600 14px ${FB}`, padding: 12, WebkitTapHighlightColor: "transparent" }}>
            I want to plow &amp; earn →
          </button>
          <p style={{ font: `500 13px ${FB}`, color: C.mistDim, marginTop: 4, textAlign: "center" }}>
            Setup takes about a minute · no commitment
          </p>
        </Fade>
      )}

      {step === 1 && (
        <Fade k="map" style={{ paddingTop: 6 }}>
          <MapPropertyDesigner key={want} existing={place || prefill} focus={want === "shovel" ? "shovel" : null} saveLabel="Continue" autoStart
            onQuote={(sqft) => quoteJob({ jobType: "driveway", sqft }).riderTotal}
            onShovelQuote={(sqft) => quoteJob({ jobType: "sidewalk", sqft }).riderTotal}
            onPlace={setPlace} onMapped={setDrawn} onDone={finish} />
          {/* gone once they've drawn something, so a stray tap can't throw it away */}
          {!drawn && <button onClick={() => (want === "shovel" ? pickWant("plow") : setHelp(""))} style={{ display: "block", margin: "14px auto 8px", minHeight: 44, padding: "0 12px", background: "none", border: "none", cursor: "pointer",
            font: `500 14px ${FB}`, color: C.mist, textDecoration: "underline", textUnderlineOffset: 3 }}>{want === "shovel" ? "Need the driveway plowed? Get a plow" : "No plow needed? Shoveling, dig-out or jump-start"}</button>}
        </Fade>
      )}
      {help != null && <HelpSheet start={help || null} home={(place || prefill)?.address ? { addr: (place || prefill).address, ...(place || prefill).center } : null}
        quoteFor={(type) => helpQuote(type, null, depth)} onShovel={() => pickWant("shovel")} onBook={bookHelp} onClose={() => { consumeLink("go"); setHelp(null); }} />}
    </div>
  );
}

// ============================================================
// RIDER APP
// ============================================================
function RiderApp() {
  const { state, dispatch } = useStore();
  const [tab, setTab] = useState("home");
  const [sub, setSub] = useState(null); // e.g. "referral"
  const order = state.order;

  // Light presence ping so the owner's Live board can see active customers.
  useEffect(() => {
    if (!isLive(state) || !state.userId) return;
    let alive = true;
    const ping = () => {
      if (!alive || document.visibilityState !== "visible") return;
      const notifs = typeof Notification !== "undefined" && Notification.permission === "granted";
      customerHeartbeat(state.userId, { installed: isStandalone(), notifs });
    };
    ping();
    const iv = setInterval(ping, 120000);
    document.addEventListener("visibilitychange", ping);
    return () => { alive = false; clearInterval(iv); document.removeEventListener("visibilitychange", ping); };
  }, [state.userId]);

  // Load referral status so an earned reward can auto-apply at booking.
  useEffect(() => {
    if (!isLive(state) || !state.userId) return;
    loadReferral(state.userId).then((r) => { if (r) dispatch({ type: "REFERRAL_STATUS", earned: r.earned || 0 }); }).catch(() => {});
  }, [state.userId, order?.state]);

  // Reflect the active property's saved auto-plow setting into app state.
  useEffect(() => {
    const p = state.activeProperty;
    if (!p) return;
    if (p.autoPlow != null && p.autoPlow !== state.autoPlow)
      dispatch({ type: "AUTOPLOW", v: !!p.autoPlow, threshold: p.autoPlowThreshold ?? state.autoPlowThreshold });
  }, [state.activeProperty?.id]);

  // Auto-plow nudge tapped (?property=<id>&auto=1): open that driveway to book,
  // and flag the booking screen so it shows an "it snowed" context banner.
  const dl = useDeepLink();
  useEffect(() => {
    if (!dl.property || !state.properties?.length) return;
    const p = state.properties.find((x) => String(x.id) === String(dl.property));
    if (p) { dispatch({ type: "SET_PROPERTY", p }); setTab("home"); if (dl.auto) autoPlowBookContext = true; }
    consumeLink("property"); consumeLink("auto");
  }, [dl.property, state.properties?.length]);

  const riderTabs = [
    { id: "home", label: "Plow", icon: "snowflake" },
    { id: "props", label: "Properties", icon: "map" },
    { id: "trips", label: "History", icon: "receipt" },
    { id: "account", label: "Account", icon: "user" },
  ];

  const openTab = (t) => { setSub(null); setTab(t); };
  // Everything this customer has going. A driver took one? Home becomes its tracking screen by itself.
  const [plows, setPlows] = useState([]);
  const quiet = useRef(false); quiet.current = !!order || !!state.addingTo;
  const coming = useRef(new Set());   // plows a driver was on, so a finish isn't missed while they're on the booking screen
  useEffect(() => {
    if (!isLive(state) || order) return;
    let on = true;
    const load = () => myActivePlows(state.userId).then((r) => {
      if (!on || r.error) return;
      setPlows(r.data);
      const go = r.data.filter((j) => isGoing(j) && !steppedAway.has(awayKey(j))).sort((a, b) => (b.state === "plowing") - (a.state === "plowing"))[0];
      if (go && !quiet.current && !midBooking) { coming.current.add(go.jobId); dispatch({ type: "SET_ORDER", order: go }); window.scrollTo(0, 0); return; }
      r.data.filter(isGoing).forEach((j) => coming.current.add(j.jobId));
      // One of them isn't going anymore: if it's finished, show the photos, stars and tip.
      const gone = [...coming.current].find((id) => !r.data.some((j) => j.jobId === id));
      if (!gone || quiet.current || midBooking) return;
      fetchJob(gone).then(async ({ data: row }) => {
        if (!on || !row) return;
        const card = row.status === "completed" && row.driver_id ? (await driverCards([row.driver_id]).catch(() => ({})))[row.driver_id] : null;
        if (!on || quiet.current || midBooking) return;
        coming.current.delete(gone);
        if (row.status === "completed" && !receiptClosed(gone)) { dispatch({ type: "SET_ORDER", order: rowToOrder(row, card) }); window.scrollTo(0, 0); }
      }).catch(() => {});
    }).catch(() => {});
    load(); const iv = setInterval(load, 12000);
    const onVis = () => { if (document.visibilityState === "visible") load(); };
    document.addEventListener("visibilitychange", onVis);
    return () => { on = false; clearInterval(iv); document.removeEventListener("visibilitychange", onVis); };
  }, [state.userId, !!order, tab]);
  const track = (j) => { steppedAway.delete(awayKey(j)); dispatch({ type: "SET_ORDER", order: j }); window.scrollTo(0, 0); };
  // A finished job opened from its alert: bring its screen up whatever tab they were on.
  useEffect(() => { if (order?.state === "arrived_done") { openTab("home"); window.scrollTo(0, 0); } }, [order?.jobId, order?.state]);

  return (
    <>
      <div style={{ padding: "0 20px", flex: 1 }}>
        {sub === "referral" ? <RiderReferral onBack={() => setSub(null)} />
          : <>
            {tab === "home" && (order && order.state !== "done" ? <RiderTracking go={openTab} /> : <RiderHome go={openTab} plows={plows} onTrack={track} />)}
            {tab === "props" && <RiderProperties onBackToBook={() => openTab("home")} />}
            {tab === "trips" && <RiderHistory />}
            {tab === "account" && <RiderAccount onTab={openTab} onReferral={() => setSub("referral")} />}
          </>}
      </div>
      <TabBar tabs={riderTabs} active={tab} onChange={openTab} />
    </>
  );
}

// ---- Duluth 24-hr sidewalk ordinance countdown ----------------------------
// City ordinance requires walks cleared within 24 hrs of snowfall ending.
// A reminder of the city's deadline with a one-tap booking.
function OrdinanceCountdown({ onBook, price }) {
  const DEADLINE_HRS = 24;
  const SNOW_ENDED_HRS_AGO = 6; // storm ended 6 hrs ago in this sim
  const [left, setLeft] = useState((DEADLINE_HRS - SNOW_ENDED_HRS_AGO) * 3600);
  useEffect(() => {
    const t = setInterval(() => setLeft(s => Math.max(0, s - 60)), 1000); // 1s = 1min, for demo
    return () => clearInterval(t);
  }, []);
  const h = Math.floor(left / 3600), m = Math.floor((left % 3600) / 60);
  const urgent = h < 6;
  const col = urgent ? C.danger : C.amber;
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 12, padding: "12px 14px", borderRadius: 14, marginBottom: 12,
      background: C.slate, border: `1px solid ${urgent ? C.danger + "66" : C.line}` }}>
      <div style={{ width: 36, height: 36, borderRadius: 10, background: col + "1F", color: col,
        display: "grid", placeItems: "center", flexShrink: 0 }}><Icon e="broom" s={18} /></div>
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ font: `600 14px ${FB}`, color: C.ice, whiteSpace: "nowrap" }}>Sidewalk due in {h}h {String(m).padStart(2, "0")}m</div>
        <div style={{ font: `400 13px ${FB}`, color: C.mist, marginTop: 2 }}>City rule: 24 hrs after snow{price ? ` · $${price}` : ""}</div>
      </div>
      <Btn sm kind="dark" onClick={onBook} style={{ padding: "0 14px" }}>Clear it</Btn>
    </div>
  );
}

// ---- Offline / poor-signal handling ---------------------------------------
// Storms kill cell signal on the hillside. Actions queue locally and sync.
function OfflineBanner() {
  const { state, dispatch } = useStore();
  if (!state.offline) return null;
  return (
    <div style={{ margin: "0 20px 8px", background: C.danger + "18", border: `1px solid ${C.danger}55`,
      borderRadius: 10, padding: "9px 12px", display: "flex", alignItems: "center", gap: 9 }}>
      <span style={{ fontSize: 14 }}><Icon e="signal" s={14} /></span>
      <div style={{ flex: 1 }}>
        <div style={{ font: `700 11px ${FB}`, color: C.danger }}>Offline — working from cache</div>
        <div style={{ font: `500 10px ${FB}`, color: C.mist, marginTop: 1 }}>
          {state.queued} action{state.queued !== 1 ? "s" : ""} queued · will sync automatically</div>
      </div>
      <button onClick={() => { dispatch({ type: "OFFLINE", v: false }); dispatch({ type: "TOAST", msg: `Back online — ${state.queued} action${state.queued !== 1 ? "s" : ""} synced` }); }}
        style={{ ...miniBtn, padding: "6px 10px", fontSize: 11 }}>Retry</button>
    </div>
  );
}

// One-time nudge on the home screen to turn on snow alerts (until they do, or dismiss it).
function SnowAlertNudge() {
  const { state, dispatch } = useStore();
  const [show, setShow] = useState(false);
  const [howTo, setHowTo] = useState(false);
  useEffect(() => {
    let dismissed = false;
    try { dismissed = localStorage.getItem("drift.snowNudge") === "1"; } catch { /* private mode */ }
    if (dismissed) return;
    if (isIOS() && !isStandalone()) { setShow(true); return; }
    if (!pushSupported()) return;
    pushEnabled().then((on) => setShow(!on)).catch(() => {});
  }, []);
  const dismiss = () => { setShow(false); try { localStorage.setItem("drift.snowNudge", "1"); } catch { /* ignore */ } };
  const turnOn = async () => {
    if (isIOS() && !isStandalone()) { setHowTo(true); return; }
    try { await enablePush(state.userId); setShow(false); dispatch({ type: "TOAST", msg: earnNotify(state) ? "Alerts on — 10% off your next plow is saved" : "Snow alerts on — we'll give you a heads-up before storms" }); }
    catch (e) { dispatch({ type: "TOAST", msg: e.message }); }
  };
  if (!show) return howTo ? <InstallSheet onClose={() => setHowTo(false)} /> : null;
  return (
    <div style={{ display: "flex", gap: 12, alignItems: "center", padding: "12px 12px 12px 14px", borderRadius: 14, marginBottom: 12,
      background: C.slate, border: `1px solid ${C.line}` }}>
      <div style={{ width: 36, height: 36, borderRadius: 10, background: C.amber + "1F", color: C.amber,
        display: "grid", placeItems: "center", flexShrink: 0 }}><Icon e="bell" s={18} /></div>
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ font: `600 14px ${FB}`, color: C.ice }}>{canEarnNotify(state) ? "Get 10% off your next plow" : "Get snow alerts"}</div>
        <div style={{ font: `400 13px/1.35 ${FB}`, color: C.mist, marginTop: 2 }}>{canEarnNotify(state) ? "Turn on notifications to unlock it. You'll also hear before a storm." : "A heads-up before a storm so you can book early."}</div>
      </div>
      <Btn sm kind="dark" onClick={turnOn} style={{ padding: "0 12px" }}>Turn on</Btn>
      <button onClick={dismiss} aria-label="Dismiss" style={{ background: "none", border: "none", color: C.mistDim, cursor: "pointer", padding: 4,
        display: "grid", placeItems: "center" }}><Icon e="close" s={15} /></button>
      {howTo && <InstallSheet onClose={() => setHowTo(false)} />}
    </div>
  );
}

// Real forecast (National Weather Service via /api/weather). Only shows when snow is expected.
function LiveSnowBanner() {
  const [f, setF] = useState(null);
  const [hide, setHide] = useState(false);
  useEffect(() => { fetchSnowForecast().then(setF); }, []);
  if (hide || !f || !(f.next24 >= 1)) return null;
  const soon = f.next12 >= 1;
  return (
    <div style={{ display: "flex", gap: 12, alignItems: "center", padding: "12px 12px 12px 14px", borderRadius: 14, marginBottom: 12,
      background: C.slate, border: `1px solid ${C.line}` }}>
      <div style={{ width: 36, height: 36, borderRadius: 10, background: C.plow + "1F", color: C.plow,
        display: "grid", placeItems: "center", flexShrink: 0 }}><Icon e="snowflake" s={19} /></div>
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ font: `600 14px ${FB}`, color: C.ice }}>Snow on the way · {f.range24 || `${f.next24}"`}</div>
        <div style={{ font: `400 13px/1.35 ${FB}`, color: C.mist, marginTop: 2 }}>
          {soon ? "Expected in the next 12 hours." : "Expected in the next 24 hours."} Book now to get in line before the rush.</div>
      </div>
      <button onClick={() => setHide(true)} aria-label="Dismiss" style={{ background: "none", border: "none",
        color: C.mistDim, cursor: "pointer", padding: 6, display: "grid", placeItems: "center",
        WebkitTapHighlightColor: "transparent" }}><Icon e="close" s={16} /></button>
    </div>
  );
}

// Weather-driven storm banner — active storm vs. incoming forecast, dismissible.
function StormBanner() {
  const [hide, setHide] = useState(false);
  if (hide) return null;
  const depth = SNOW_DEPTH_IN, f = FORECAST;
  const incoming = f && (f.low || f.high);
  if (depth < 3 && !incoming) return null; // nothing worth shouting about
  const active = depth >= 3;
  const accent = active ? C.amber : C.plow;
  const title = active ? `Storm active · ${depth}" down` : "Snow day likely";
  const body = active
    ? "Plows ~9 min out · 4 working nearby"
    : `${f.low}–${f.high}" expected ${f.when}. Book ahead of the rush.`;
  return (
    <div style={{ display: "flex", gap: 12, alignItems: "center", padding: "12px 12px 12px 14px", borderRadius: 14, marginBottom: 12,
      background: C.slate, border: `1px solid ${C.line}` }}>
      <div style={{ width: 36, height: 36, borderRadius: 10, background: accent + "1F", color: accent,
        display: "grid", placeItems: "center", flexShrink: 0 }}><Icon e={active ? "snow" : "snowflake"} s={19} /></div>
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ font: `600 14px ${FB}`, color: C.ice }}>{title}</div>
        <div style={{ font: `400 13px/1.35 ${FB}`, color: C.mist, marginTop: 2 }}>{body}</div>
      </div>
      <button onClick={() => setHide(true)} aria-label="Dismiss" style={{ background: "none", border: "none",
        color: C.mistDim, cursor: "pointer", padding: 6, display: "grid", placeItems: "center",
        WebkitTapHighlightColor: "transparent" }}><Icon e="close" s={16} /></button>
    </div>
  );
}

// Small secondary-service tile (dig-out, jump-start) — deliberately quieter than the main card.
// Small frosted chip that sits on the satellite photo.
const heroChip = (tint) => ({ display: "inline-flex", alignItems: "center", gap: 4, padding: "4px 9px", borderRadius: 999,
  font: `600 12px ${FB}`, color: tint || "#fff", background: "rgba(8,10,14,.6)", border: "1px solid rgba(255,255,255,.18)",
  backdropFilter: "blur(8px)", WebkitBackdropFilter: "blur(8px)" });

const CARD_BRANDS = { visa: "Visa", mastercard: "Mastercard", amex: "Amex", discover: "Discover", diners: "Diners Club", jcb: "JCB", unionpay: "UnionPay" };

// One offer the customer can change: minus, type a number, plus, or go back to the suggested price.
function OfferStepper({ label, value, max, suggested, onChange, onReset }) {
  const [typing, setTyping] = useState(null);         // text in the box while typing
  const fit = (n) => Math.min(max, Math.max(OFFER_MIN, n));
  const step = { ...miniBtn, width: 44, minHeight: 44, padding: 0, borderRadius: 11 };
  return (
    <div style={{ marginTop: 8, background: C.night2, borderRadius: 13, padding: "6px 6px 6px 14px", border: `1.5px solid ${C.line}` }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10 }}>
        <span style={{ minWidth: 0 }}>
          <span style={{ display: "block", font: `600 14px/1.3 ${FB}`, color: C.ice }}>{label}</span>
          {value !== suggested && <button onClick={() => { onReset(); setTyping(null); }} style={{ background: "none", border: "none", cursor: "pointer", padding: "5px 0", textAlign: "left",
            font: `600 13px ${FB}`, color: C.amber }}>Back to ${suggested}</button>}
        </span>
        <div style={{ display: "flex", alignItems: "center", gap: 4, flexShrink: 0 }}>
          <button onClick={() => onChange(fit(value - OFFER_STEP))} aria-label={`Lower: ${label}`} disabled={value <= OFFER_MIN}
            style={{ ...step, opacity: value <= OFFER_MIN ? .4 : 1 }}><Icon e="minus" s={16} /></button>
          <label style={{ display: "flex", alignItems: "center", justifyContent: "center", minWidth: 62, height: 44,
            borderRadius: 11, background: C.slate, border: `1px solid ${C.line}`, cursor: "text", padding: "0 6px" }}>
            <span style={{ font: `800 20px ${FD}`, color: C.mist }}>$</span>
            <input type="text" inputMode="numeric" pattern="[0-9]*" aria-label={`${label} in dollars`}
              value={typing ?? String(value)}
              onFocus={(e) => { setTyping(String(value)); e.target.select(); }}
              onChange={(e) => {
                const v = e.target.value.replace(/\D/g, "").slice(0, 3);
                setTyping(v);
                if (parseInt(v, 10) >= OFFER_MIN) onChange(fit(parseInt(v, 10)));
              }}
              onBlur={() => { const n = parseInt(typing, 10); if (n && fit(n) !== value) onChange(fit(n)); setTyping(null); }}
              onKeyDown={(e) => { if (e.key === "Enter") e.currentTarget.blur(); }}
              style={{ width: `${Math.max(2, String(typing ?? value).length)}ch`, border: "none", outline: "none",
                background: "transparent", padding: 0, font: `800 20px ${FD}`, color: C.ice, textAlign: "center" }} />
          </label>
          <button onClick={() => onChange(fit(value + OFFER_STEP))} aria-label={`Raise: ${label}`} disabled={value >= max}
            style={{ ...step, opacity: value >= max ? .4 : 1 }}><Icon e="plus" s={16} /></button>
        </div>
      </div>
    </div>
  );
}

function RiderHome({ go, plows = [], onTrack }) {
  const { state, dispatch } = useStore();
  const LIVE = isLive(state);
  const prop = state.activeProperty;
  // Adding a second service to a plow that's already booked: start on the other one, same time.
  const [adding] = useState(state.addingTo);
  const [back] = useState(() => { const b = shovelReturn; shovelReturn = null; return b; });   // just mapped shoveling areas
  const [jobType, setJobType] = useState(back?.jobType || (adding?.jobType === "driveway" || (!adding && !prop?.sqft && !(prop?.zones || []).length && shovelSqft(prop) > 0) ? "sidewalk" : "driveway")); // only ever mapped shoveling: start there
  // Extras on a plow: shoveling (with optional salt) and a car dig-out, all in one booking.
  const [addShovel, setAddShovel] = useState(!!back);
  const [addCar, setAddCar] = useState(!!back?.car);
  const [showSched, setShowSched] = useState(false);
  const [schedAt, setSchedAt] = useState(() => (adding?.scheduledFor > Date.now() + 3600e3
    ? { when: adding.scheduledFor, label: fmtWindowLocal(adding.scheduledFor) } : null)); // { when, label } — null = as soon as possible
  const [confirmBook, setConfirmBook] = useState(false); // final "here's what happens" step
  const [adjust, setAdjust] = useState(false);     // price / schedule drawer
  const [depthOpen, setDepthOpen] = useState(false);
  const [salt, setSalt] = useState(!!back?.salt);
  const [showBreak, setShowBreak] = useState(false); // breakdown one tap away — keeps the card calm
  const [payOpen, setPayOpen] = useState(false);    // Stripe authorization sheet (only when keys are set)
  // Clickwrap gate: nothing books until the current Terms + Release are signed.
  const [gate, setGate] = useState(null);   // the action to run once they agree
  const [doc, setDoc] = useState(null);     // legal doc open in the reader
  const signed = hasCurrentAcceptance(state.legal?.customer);
  // Guests (mapped their driveway, no account yet) make an account right here, at checkout.
  const needAccount = supabaseEnabled && !state.userId;
  const [acct, setAcct] = useState(null);   // which booking to send once they're signed in
  // Every booking needs a name and phone on file. Older accounts may not have them: ask once, same gate.
  const needContact = supabaseEnabled && !!state.userId && !(okPhone(state.profile?.phone) && state.profile?.name?.trim());
  const proceed = (fn) => (signed && !needContact ? fn() : setGate(() => fn));
  const guard = (fn, kind) => (...args) => (needAccount ? setAcct(kind || "start") : proceed(() => fn(...args)));

  const sqft = prop?.sqft || zonesToSqFt(prop?.zones);
  // sidewalk length: derive a sensible default from the property, editable later
  const linearFt = prop?.sidewalkFt || 80;
  // The customer names the price. DRIFT only recommends (by square footage).
  const [offer, setOffer] = useState(null);           // null = use the Recommended tier
  const [shovelOffer, setShovelOffer] = useState(null); // the shoveling's own offer; null = suggested
  // Read the auto-plow "it snowed" context once (set when they tapped the nudge).
  const [autoCtx] = useState(() => { const v = autoPlowBookContext; autoPlowBookContext = false; return v; });
  useEffect(() => { setOffer(null); setShovelOffer(null); }, [jobType, prop?.id]);
  // Snow on the ground — pre-filled from the weather service until the customer picks one.
  const [depth, setDepthState] = useState("light");
  const [depthNote, setDepthNote] = useState(null);
  const depthTouched = useRef(false);
  const setDepth = (id) => { depthTouched.current = true; setDepthState(id); setOffer(null); setShovelOffer(null); };
  useEffect(() => {
    let on = true;
    fetchSnowForecast().then((f) => {
      if (!on || !f || depthTouched.current) return;
      const est = Math.max(f.last24 || 0, f.next12 || 0);
      if (est >= 1) { setDepthState(depthForInches(est).id); setDepthNote(`Weather service: about ${Math.round(est)}"`); }
    });
    return () => { on = false; };
  }, []);
  const walkSqft = shovelSqft(prop);
  const qRec = quoteJob({ jobType, sqft, linearFt, property: prop, salt, depth });
  const shovelRec = quoteJob({ jobType: "sidewalk", property: prop, salt, depth });
  const shovelAdd = (salted) => quoteJob({ jobType: "sidewalk", property: prop, salt: salted, depth }).suggested;
  const carAdd = quoteJob({ jobType: "digout", property: prop, depth }).standardOffer;
  // The plow, shoveling and dig-out share one limit (OFFER_MAX). Adding one never lowers another:
  // a job over the limit can't be booked here (tooBig).
  const carPart = addCar ? carAdd : 0;
  const shovelNow = shovelOffer ?? shovelRec.suggested;
  const extras = jobType !== "driveway" ? [] : [
    ...(addShovel && walkSqft > 0 ? [{ type: "shovel", offer: shovelNow, sqft: walkSqft, salt }] : []),
    ...(addCar ? [{ type: "digout", offer: carAdd, sqft: 0, salt: false }] : []),
  ];
  const extrasOffer = extras.reduce((sum, x) => sum + x.offer, 0);
  const mainMax = Math.max(OFFER_MIN, OFFER_MAX - extrasOffer);
  const mainOffer = offer ?? qRec.suggested;      // the plow's part of the offer
  const tooBig = mainOffer + extrasOffer > OFFER_MAX;
  const qBase = { ...withOffer(qRec, mainOffer + extrasOffer), extras, plowOffer: mainOffer, low: mainOffer < qRec.standardOffer };
  // A referral reward the user has earned takes precedence over a first-plow
  // promo; otherwise fall back to a stored first-plow promo (FOX21/NOTIFY).
  // The server re-checks eligibility before honoring either, so this is just the
  // on-screen price.
  const referralReady = (state.referralEarned || 0) > 0;
  const promo = referralReady ? { code: "REFERRAL", ...PROMOS.REFERRAL } : activePromo((state.history || []).length > 0, !!state.promoUsed);
  const q = promo ? applyPromo(qBase, promo) : qBase;
  // One-tap extras (dig-out, jump-start, quick sidewalk) book at the Standard
  // suggestion so their totals match what they used to cost. Price shown on the button.
  const quickQuote = (type) => { const qq = quoteJob({ jobType: type, linearFt, property: prop, depth }); return withOffer(qq, qq.standardOffer); };
  const hasShovel = extras.some((x) => x.type === "shovel");
  const lowParts = [mainOffer < qRec.standardOffer && [hasShovel ? "Plow offers" : "Offers", qRec.standardOffer],
    hasShovel && shovelNow < shovelRec.standardOffer && ["Shoveling offers", shovelRec.standardOffer]].filter(Boolean);
  const animPrice = useCountUp(q.riderTotal);
  const first = state.profile.name ? state.profile.name.split(" ")[0] : null;
  const jt = JOB_TYPES[jobType];
  const needsOutline = (jt.basis === "area") && (jobType === "sidewalk" ? walkSqft : sqft) === 0;
  // One-time hazard check before the first plow (existing customers included).
  const needsHazards = !!prop && jt.basis !== "flat" && !(jobType === "sidewalk" ? walkChecked : hazardsChecked)(prop);
  const markHazards = () => { editPropertyOnOpen = prop.id; go("props"); };
  const mapShovel = () => { editPropertyOnOpen = prop.id; editShovel = { jobType, salt, car: addCar }; go("props"); };
  const hazardNotice = !!prop && !walkChecked(prop);
  // Shoveling with no plow: straight to the price, or to the map if nothing is outlined yet.
  const shovelOnly = () => { if (walkSqft > 0) { setJobType("sidewalk"); window.scrollTo({ top: 0, behavior: "smooth" }); return; }
    editPropertyOnOpen = prop.id; editShovel = { jobType: "sidewalk", salt: false, car: false }; go("props"); };
  const [setupShown, setSetupShown] = useState(false);
  // Special instructions the driver sees ("gate code 1234", "don't block the mailbox").
  const [instructions, setInstructions] = useState("");
  const INSTRUCTION_CHIPS = ["Gate code: ", "Watch for pets", "Pile snow here: ", "Clear to the front door", "Don't block the mailbox", "Elderly — go easy on the lawn edge"];
  const addChip = (c) => setInstructions((v) => {
    const base = v.trim();
    if (!base) return c;
    if (base.includes(c.replace(/: $/, ""))) return v;   // already there
    return base.replace(/[.\s]*$/, "") + ". " + c;
  });

  // ---- One-tap "Book again": same driveway, same tier, priced for today's snow ----
  const link = useDeepLink();
  const [lastJob, setLastJob] = useState(null);
  useEffect(() => { if (LIVE && state.userId) lastCompletedJob(state.userId).then(setLastJob).catch(() => {}); }, [LIVE, state.userId]);
  const rbType = lastJob && JOB_TYPES[lastJob.job_type] && lastJob.job_type !== "jumpstart" ? lastJob.job_type : "driveway";
  const rbQuote = lastJob && prop && !hazardNotice && !(JOB_TYPES[rbType].basis === "area" && !(rbType === "sidewalk" ? walkSqft : sqft))
    ? quoteJob({ jobType: rbType, sqft, linearFt, property: prop, depth }) : null;
  const rbQ = rbQuote ? withOffer(rbQuote, rbQuote.suggested) : null;
  const rebook = () => {
    const order = { id: "o" + Date.now(), state: "requested", jobType: rbType, size: prop?.size || SIZES[1], property: prop,
      quote: rbQ, tool: rbQ.tool, createdAt: Date.now(), driverPos: { x: state.driver.x, y: state.driver.y }, eta: 9,
      timeline: [{ k: "requested", t: "now", label: "Booked again" }], photos: { before: [], after: [] } };
    dispatch({ type: "REQUEST", order });
    if (!(isLive(state) && STRIPE_ENABLED)) dispatch({ type: "TOAST", msg: "Offer sent — same as last time" });
    autoMatch(dispatch, state, order);
  };
  useEffect(() => {
    const h = helpLink(link.go);
    if (h) { setHelp(h); consumeLink("go"); }
    else if (link.go === "shovel" && prop) { consumeLink("go"); shovelOnly(); }
  }, [link.go]);
  const rbRef = useRef(null);
  useEffect(() => {
    if (!link.rebook || !rbQ) return;
    (rbRef.current || document.getElementById("send-offer"))?.scrollIntoView({ behavior: "smooth", block: "center" });
    consumeLink("rebook");
  }, [link.rebook, !!rbQ]);
  const firstPlow = !lastJob && !(state.history || []).length;
  // Driveway: the main button already is "book again" (saved driveway, today's price).
  const rebookCard = rbQ && rbType !== "driveway" ? (
    <div ref={rbRef} style={{ display: "flex", gap: 12, alignItems: "center", padding: "12px 12px 12px 14px", borderRadius: 16, marginBottom: 12,
      background: C.slate, border: `1px solid ${C.amber}66` }}>
      <div style={{ width: 38, height: 38, borderRadius: 11, background: C.amber + "1F", color: C.amber, display: "grid", placeItems: "center", flexShrink: 0 }}>
        <Icon e="undo" s={18} /></div>
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ font: `600 14.5px ${FB}`, color: C.ice }}>Book again · ${rbQ.riderTotal}</div>
        <div style={{ font: `400 12.5px/1.35 ${FB}`, color: C.mist, marginTop: 2 }}>
          {JOB_TYPES[rbType].label} · today's price{rbQ.depthMult > 1 ? ` · ${rbQ.depthLabel} snow` : ""}</div>
      </div>
      <Btn sm onClick={guard(rebook, "rebook")} style={{ padding: "0 14px" }}>Book</Btn>
    </div>
  ) : null;

  // ---- Sticky "Send offer" bar: always one thumb-tap away until the whole button is on screen ----
  const [sendVisible, setSendVisible] = useState(true);
  useEffect(() => {
    const el = typeof document !== "undefined" && document.getElementById("send-offer");
    if (!el || typeof IntersectionObserver === "undefined") { setSendVisible(true); return; }
    const io = new IntersectionObserver(([e]) => setSendVisible(e.intersectionRatio > 0.9), { rootMargin: "0px 0px -70px 0px", threshold: [0, 0.5, 0.95, 1] });
    io.observe(el);
    return () => io.disconnect();
  }, [needsOutline, needsHazards, jobType, !!prop]);
  const bookLabel = jobType === "sidewalk" ? `Book shoveling · $${q.riderTotal}` : isPlow(jobType) ? `Book my plow · $${q.riderTotal}` : `Book ${thing(jobType)} · $${q.riderTotal}`;
  const [noteOpen, setNoteOpen] = useState(false);
  const modActive = q.mod !== 1;

  const [help, setHelp] = useState(null);   // "No plow needed" sheet: null = closed, "" = pick one, or the one to open on
  const [otherCard, setOtherCard] = useState(false);   // "Use a different card": go through the card form
  const stepOpen = !!(help != null || confirmBook || payOpen || gate || acct || doc || showSched || adjust || otherCard || instructions.trim() || schedAt || addShovel || addCar || offer != null || shovelOffer != null);
  useEffect(() => { midBooking = stepOpen; return () => { midBooking = false; }; }, [stepOpen]);

  const buildOrder = (extra = {}) => ({
    id: "o" + Date.now(), state: schedAt ? "scheduled" : "requested", jobType, size: prop?.size || SIZES[1],
    // Carry the typed instructions on this job's property snapshot (per-booking, not saved to the property).
    property: prop ? { ...prop, instructions: instructions.trim() || prop.instructions || null } : prop,
    quote: q, tool: q.tool, createdAt: Date.now(), driverPos: { x: state.driver.x, y: state.driver.y },
    eta: 9, timeline: [{ k: "requested", t: "now", label: schedAt ? `Scheduled · ${schedAt.label}` : "Request sent" }],
    photos: { before: [], after: [] },
    ...(schedAt ? { scheduledFor: schedAt.when, windowEnd: schedAt.when + 2 * 3600e3 } : {}), ...extra,
  });

  // One-tap booking: signed in with a saved card. The button names the total and the line
  // under it names the card, so there's no confirm step and no card form.
  const [card, setCard] = useState(null);
  useEffect(() => {
    if (!LIVE || !STRIPE_ENABLED) return;
    let on = true;
    listCards().then((r) => on && setCard(pickCard(r))).catch(() => {});
    return () => { on = false; };
  }, [LIVE, state.userId]);
  const oneTap = card && !otherCard ? card : null;
  const cardName = oneTap ? `${CARD_BRANDS[oneTap.brand] || "Card"} ending in ${oneTap.last4}` : null;
  const sent = useRef(false);     // a fast double tap must never book twice
  // A plow is already waiting at this address for the same time: put this on that job, so
  // drivers see one job instead of two. Returns false if it has to be its own booking.
  const joinWaitingPlow = async (extra, when) => {
    if (!LIVE || !prop) return false;
    const key = (a) => (a || "").trim().toLowerCase();
    const { data } = await myActivePlows(state.userId).catch(() => ({ data: [] }));
    const plow = (data || []).find((j) => j.jobType === "driveway" && !j.driverId && ["requested", "scheduled"].includes(j.state) && key(j.property?.addr) === key(prop.addr)
      && (j.scheduledFor || null) === (when || null) && ["authorized", "not_required"].includes(j.paymentStatus));
    if (!plow) return false;
    try {
      const { job } = await addExtras(plow.jobId, [extra], extra.type === "shovel" ? { features: prop.features, shovelImg: shovelMapUrl(prop.features, prop.center) } : null);
      dispatch({ type: "SET_ORDER", order: rowToOrder(job) });
      dispatch({ type: "TOAST", msg: `Added to your waiting plow. New total: $${Math.round(Number(job.price))}.` });
      window.scrollTo(0, 0);
      return true;
    } catch { return false; }   // already on it, a driver just took it, or the card said no: book it separately
  };

  const request = async () => {
    if (sent.current) return;
    sent.current = true;
    if (jobType === "sidewalk" && await joinWaitingPlow({ type: "shovel", offer: q.offer, sqft: walkSqft, salt }, schedAt?.when)) { sent.current = false; return; }
    setTimeout(() => { sent.current = false; }, 3000);
    const order = buildOrder(oneTap ? { autoHold: { pm: oneTap.id, amount: q.riderTotal } } : {});
    if (order.quote?.promoCode) markPromoUsed(); // first-plow promo spent on this booking
    // Meta conversion: a real booking. Value = what the customer pays, so ad
    // optimization and ROAS are measured against actual dollars.
    fbTrack("Purchase", { value: Number(q.riderTotal) || 0, currency: "USD", content_type: order.jobType });
    dispatch({ type: "REQUEST", order });
    // On a real account, DON'T claim success yet — the booking isn't real until the
    // database confirms the insert. persistNewJob fires the success notification on
    // save, and a loud failure if the insert is rejected (so a customer never walks
    // away thinking they're booked when nothing saved). Demo mode confirms instantly.
    if (!isLive(state)) {
      dispatch({ type: "TOAST", msg: schedAt ? `Scheduled for ${schedAt.label}` : `Offer sent — finding a nearby ${q.tool.toLowerCase()}` });
      notify(dispatch, { kind: "job", title: schedAt ? "Plow scheduled" : "Offer sent", body: schedAt ? `${schedAt.label} · drivers can claim it now.` : `Finding a nearby ${q.tool.toLowerCase()} for ${prop?.label || "your property"}.`, role: "rider" });
    }
    autoMatch(dispatch, state, order);
    setSchedAt(null);
  };

  // With Stripe on, authorize the card first; otherwise straight to the demo request.
  // Card hold (when payments are on) happens on the tracking screen, after the
  // offer is saved — the server reads the amount from the saved job.
  // Final confirm first: make it unmistakable whether a plow is coming NOW or is
  // scheduled, and that the card is only HELD (not charged) until it's plowed.
  const startRequest = () => (oneTap ? doRequest() : setConfirmBook(true));
  const doRequest = () => { setConfirmBook(false); window.scrollTo(0, 0); request(); };
  useEffect(() => {
    if (!acct || needAccount) return;
    const kind = acct; setAcct(null);
    const run = { start: startRequest, rebook: () => rebook(), sidewalk: () => bookSidewalk(), help: () => sendHelp(helpPick.current) }[kind];
    if (!run) return;
    const t = setTimeout(() => proceed(run), 300); // let the account finish loading
    return () => clearTimeout(t);
  }, [needAccount]);
  const onAuthorized = (paymentIntentId) => {
    setPayOpen(false);
    const order = buildOrder({ paymentIntentId });
    if (order.quote?.promoCode) markPromoUsed(); // first-plow promo spent on this booking
    dispatch({ type: "REQUEST", order });
    dispatch({ type: "TOAST", msg: `Card authorized — finding a nearby ${q.tool.toLowerCase()}` });
    notify(dispatch, { kind: "job", title: "Card authorized", body: `We'll only charge $${q.riderTotal} once it's done.`, role: "rider" });
    autoMatch(dispatch, state, order);
  };

  // Car dig-out or jump-start, no plow: sent from HelpSheet.
  const at = prop?.center?.lat != null ? prop.center : prop;
  const homePlace = prop?.addr && at?.lat != null ? { addr: prop.addr, lat: at.lat, lng: at.lng, home: true } : null;
  const helpPick = useRef(null);            // what to send once they've made an account
  const sendHelp = async (b) => {
    if (!b || sent.current) return;
    sent.current = true; setTimeout(() => { sent.current = false; }, 3000);
    // A plow is already waiting at the same address: add the dig-out to it, one set of fees.
    if (b.type === "digout" && b.place.home && await joinWaitingPlow({ type: "digout", offer: carAdd }, null)) {
      dispatch({ type: "TOAST", msg: "Dig-out added to your waiting plow. Message your driver which car once they accept." }); return;
    }
    const where = b.place.home ? prop : { label: null, addr: b.place.addr, lat: b.place.lat, lng: b.place.lng, center: { lat: b.place.lat, lng: b.place.lng }, grade: "flat", hazards: [], features: [], zones: [], sqft: 0 };
    const order = {
      id: "o" + Date.now(), state: "requested", jobType: b.type, size: SIZES[1], property: { ...where, instructions: b.note },
      quote: b.quote, tool: b.quote.tool, emergency: true, createdAt: Date.now(), driverPos: { x: state.driver.x, y: state.driver.y }, eta: 7,
      timeline: [{ k: "requested", t: "now", label: `${JOB_TYPES[b.type].label} requested` }], photos: { before: [], after: [] },
      ...(oneTap ? { autoHold: { pm: oneTap.id, amount: b.quote.riderTotal } } : {}),
    };
    fbTrack("Purchase", { value: Number(b.quote.riderTotal) || 0, currency: "USD", content_type: b.type });
    dispatch({ type: "REQUEST", order });
    window.scrollTo(0, 0);
    if (!isLive(state)) dispatch({ type: "TOAST", msg: `${JOB_TYPES[b.type].label} requested` });
    autoMatch(dispatch, state, order);
  };
  const bookHelp = (b) => { helpPick.current = b; setHelp(null); guard(sendHelp, "help")(b); };
  // Picked during first-time setup: carry on from here (account, terms, send).
  useEffect(() => { const b = setupHelp; setupHelp = null; if (b) bookHelp(b); }, []);

  // Scheduled plow: picked in the sheet, sent with the normal "Send offer" button.
  // Pick a time, then go straight to the confirm sheet (the sticky bar no longer
  // carries a separate "schedule it" button — the two actions ARE the bar).
  const schedule = (when, label) => { setSchedAt({ when, label }); setShowSched(false); if (!oneTap) guard(startRequest)(); };

  const bookSidewalk = () => {
    const oq = quickQuote("sidewalk");
    const order = {
      id: "o" + Date.now(), state: "requested", jobType: "sidewalk", size: prop?.size || SIZES[1], property: prop,
      quote: oq, tool: oq.tool, createdAt: Date.now(), driverPos: { x: state.driver.x, y: state.driver.y },
      eta: 9, timeline: [{ k: "requested", t: "now", label: "Sidewalk clearing requested" }], photos: { before: [], after: [] },
    };
    dispatch({ type: "REQUEST", order });
    dispatch({ type: "TOAST", msg: "Sidewalk clearing requested" });
    autoMatch(dispatch, state, order);
  };

  const hour = new Date().getHours();
  const greet = hour < 12 ? "Good morning" : hour < 18 ? "Good afternoon" : "Good evening";
  const basisLine = jt.basis === "area" ? `per plow · ${sqft.toLocaleString()} sq ft`
    : jt.basis === "linear" ? `per clearing · ~${linearFt} ft of walk`
    : `flat rate · ${jt.label.toLowerCase()}`;

  return (
    <Fade k="home"><section style={{ paddingTop: 10, paddingBottom: 28 }}>
      <h1 style={{ ...H(30), color: C.ice, margin: "6px 0 18px" }}>
        {greet}{first ? `, ${first}` : ""}</h1>
      {LIVE && <ActivePlowsStrip rows={plows} onOpen={onTrack} />}

      {/* arrived from an auto-plow "it snowed" nudge — explain why they're here */}
      {AUTO_PLOW_ON && autoCtx && (
        <div style={{ display: "flex", gap: 12, alignItems: "center", padding: "13px 14px", borderRadius: 14, marginBottom: 12,
          background: C.amber + "14", border: `1px solid ${C.amber}55` }}>
          <span style={{ color: C.amber, display: "flex", flexShrink: 0 }}><Icon e="snow" s={20} /></span>
          <div style={{ font: `600 14px/1.4 ${FB}`, color: C.ice }}>
            Enough snow fell to hit your auto-plow line for <b>{prop?.label || "this driveway"}</b>. Review the price and send a plow — you only pay once it's done.</div>
        </div>
      )}

      {/* First plow: the 10%-off offer sits above the price so they see it before booking. */}
      {firstPlow && <div style={{ marginBottom: 12 }}><JobAlertsPrompt jobKey="home-offer" ready={false} /></div>}

      {/* ---- THE primary action: your saved place + one button (Uber "Home" / DoorDash reorder) ---- */}
      {prop ? (
        <div style={{ marginTop: 4, background: C.slate, border: `1px solid ${C.line}`, borderRadius: 24, overflow: "hidden", boxShadow: E.mid }}>
          {/* hero: their actual driveway from above — larger, map-first */}
          <div style={{ position: "relative", height: 224, background: C.mapBg }}>
            {prop.mapImg ? (
              <img src={prop.mapImg} alt={`Satellite view of ${prop.addr || "your property"}`} style={{ width: "100%", height: "100%", objectFit: "cover", display: "block" }} />
            ) : MAP_ENABLED && prop.center ? (
              <LiveMap center={prop.center} height={224} interactive={false} markers={[{ lng: prop.center.lng, lat: prop.center.lat, size: 26 }]} />
            ) : (
              <StormMap pin blips={supabaseEnabled ? [] : [{ id: 1, x: 62, y: 38 }, { id: 2, x: 30, y: 64 }]} height={2.1} />
            )}
            {/* "your place" chip, floating — Uber Home feel */}
            <div style={{ position: "absolute", top: 10, left: 10, display: "flex", alignItems: "center", gap: 6,
              minHeight: 30, padding: "0 11px 0 9px", borderRadius: 999, background: "rgba(8,10,14,.55)",
              border: "1px solid rgba(255,255,255,.2)", backdropFilter: "blur(10px)", WebkitBackdropFilter: "blur(10px)",
              color: "#fff", font: `600 12.5px ${FB}` }}>
              <Icon e="home" s={13} /> {prop.label || "Your place"}</div>
            <div style={{ position: "absolute", inset: 0, pointerEvents: "none",
              background: "linear-gradient(180deg, rgba(5,7,10,.05) 30%, rgba(5,7,10,.82) 100%)" }} />
            <button onClick={() => go("props")} style={{ position: "absolute", top: 10, right: 10, minHeight: 34, padding: "0 12px",
              borderRadius: 999, border: "1px solid rgba(255,255,255,.22)", background: "rgba(8,10,14,.55)", color: "#fff",
              backdropFilter: "blur(10px)", WebkitBackdropFilter: "blur(10px)", font: `600 13px ${FB}`, cursor: "pointer",
              display: "flex", alignItems: "center", gap: 6 }}><Icon e="edit" s={13} /> Edit</button>
            <div style={{ position: "absolute", left: 14, right: 14, bottom: 12, color: "#fff" }}>
              <div style={{ font: `600 17px/1.2 ${FB}`, textShadow: "0 1px 8px rgba(0,0,0,.5)", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                {prop.addr || prop.label}</div>
              <div style={{ display: "flex", gap: 6, marginTop: 7, flexWrap: "wrap" }}>
                {(sqft > 0 || walkSqft > 0) && <span style={heroChip()}>{sqft > 0 ? `${sqft.toLocaleString()} sq ft` : `${walkSqft.toLocaleString()} sq ft to shovel`}</span>}
                {prop.grade && prop.grade !== "flat" && <span style={heroChip()}>{MODIFIERS.grade[prop.grade].label}</span>}
                {(sqft > 0 ? hazardsChecked : walkChecked)(prop)
                  ? <span style={heroChip("#3DDC84")}><Icon e="check" s={11} strokeWidth={2.6} /> {hazardLabels(prop).length ? `${hazardLabels(prop).length} hazard${hazardLabels(prop).length > 1 ? "s" : ""} marked` : "Hazards checked"}</span>
                  : <span style={heroChip("#FF8A80")}>Hazards not marked</span>}
              </div>
            </div>
          </div>

          <div style={{ padding: "14px 16px 16px" }}>
            {jobType === "sidewalk" && !adding && (
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10 }}>
                <span style={{ font: `600 15px ${FB}`, color: C.ice }}>Shoveling only, no plow</span>
                <button onClick={() => setJobType("driveway")} style={{ background: "none", border: "none", cursor: "pointer", minHeight: 40, padding: 0, font: `600 14px ${FB}`, color: C.amber }}>{sqft > 0 ? "Back to plowing" : "Get a plow instead"}</button>
              </div>
            )}
            {needsOutline ? (
              <div style={{ padding: "18px 2px 2px" }}>
                <div style={{ font: `600 16px ${FB}`, color: C.ice }}>{jobType === "sidewalk" ? "Map what needs shoveling" : "Outline this area to get a price"}</div>
                <div style={{ font: `400 14px/1.45 ${FB}`, color: C.mist, marginTop: 4, marginBottom: 14 }}>
                  {jobType === "sidewalk" ? "Tap around your sidewalks, patio, porch or steps, the same way you mapped your driveway. The size sets the price."
                    : "We'll show you how, then you tap the corners of your driveway. The square footage sets a suggested price — you choose the final number."}</div>
                <Btn full onClick={jobType === "sidewalk" ? mapShovel : markHazards}>Map it</Btn>
              </div>
            ) : (
              <>
                {/* the answer: one price */}
                <div style={{ display: "flex", alignItems: "flex-end", justifyContent: "space-between", gap: 12, marginTop: 18 }}>
                  <div>
                    <div style={{ font: `500 13px ${FB}`, color: C.mist }}>{offer != null && mainOffer !== qRec.suggested ? "Your price" : "Total price"}</div>
                    <div style={{ font: `800 58px/.92 ${FD}`, color: C.ice, letterSpacing: "-.005em", marginTop: 4 }} aria-live="polite">{tooBig ? "Quote" : `$${animPrice}`}</div>
                  </div>
                  {!NO_DEPTH.includes(jobType) && (
                    <button onClick={() => setDepthOpen(v => !v)} aria-expanded={depthOpen} aria-label={`Snow depth: ${depthById(depth).label}. Change`} style={{ display: "flex", alignItems: "center", gap: 7,
                      minHeight: 40, padding: "0 12px", borderRadius: 999, cursor: "pointer", marginBottom: 4,
                      background: depthOpen ? C.amber + "18" : C.night2, border: `1px solid ${depthOpen ? C.amber : C.line}`,
                      color: C.ice, font: `600 13.5px ${FB}`, WebkitTapHighlightColor: "transparent" }}>
                      <Icon e="snowflake" s={14} color={C.amber} /> {depthById(depth).label} snow
                      <span style={{ display: "flex", color: C.mist, transform: depthOpen ? "rotate(180deg)" : "none", transition: "transform .2s" }}><Icon e="chevrondown" s={13} /></span>
                    </button>
                  )}
                </div>
                <div style={{ font: `400 13.5px ${FB}`, color: C.mist, marginTop: 8 }}>
                  Everything included. Tip is optional. You pay after it's done.</div>
                {q.discount > 0 && <div style={{ font: `600 13.5px ${FB}`, color: C.push, marginTop: 4 }}>{Math.round((q.promoPct || 0) * 100)}% off applied · you save ${q.discount}</div>}

                {depthOpen && !NO_DEPTH.includes(jobType) && (
                  <div style={{ marginTop: 12, animation: "fadeIn .18s ease" }}>
                    <div role="radiogroup" aria-label="Snow depth" style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: 6 }}>
                      {DEPTHS.map(d => {
                        const on = depth === d.id;
                        return (
                          <button key={d.id} role="radio" aria-checked={on} onClick={() => { setDepth(d.id); setDepthOpen(false); }}
                            style={{ minHeight: 44, borderRadius: 12, cursor: "pointer", font: `600 14px ${FB}`,
                              color: on ? C.amber : C.ice, background: on ? C.amber + "16" : C.night2,
                              border: `1.5px solid ${on ? C.amber : "transparent"}`, WebkitTapHighlightColor: "transparent" }}>{d.label}</button>
                        );
                      })}
                    </div>
                    <div style={{ font: `400 12.5px ${FB}`, color: C.mistDim, marginTop: 7 }}>
                      {depthNote && !depthTouched.current ? `${depthNote} · ` : ""}Deeper snow is a bigger job, so the suggested price goes up.</div>
                  </div>
                )}

                {needsHazards && (
                  <div role="note" style={{ display: "flex", gap: 9, alignItems: "flex-start", marginTop: 14, padding: "11px 13px",
                    borderRadius: 12, background: C.danger + "10", border: `1px solid ${C.danger}40` }}>
                    <span style={{ color: C.danger, display: "flex", marginTop: 1 }}><Icon e="cone" s={15} /></span>
                    <span style={{ font: `400 13.5px/1.45 ${FB}`, color: C.mist }}>
                      <span style={{ color: C.ice, fontWeight: 600 }}>One-time step:</span> mark curbs, raised concrete, well caps and septic so your driver knows what's under the snow.</span>
                  </div>
                )}
                {schedAt && !needsHazards && (
                  <div style={{ display: "flex", alignItems: "center", gap: 8, marginTop: 14, padding: "10px 12px", borderRadius: 12,
                    background: C.amber + "12", border: `1px solid ${C.amber}55`, font: `500 14px ${FB}`, color: C.ice }}>
                    <Icon e="calendar" s={15} color={C.amber} /> <span style={{ flex: 1 }}>Scheduled for <b>{schedAt.label}</b></span>
                    <button onClick={() => setSchedAt(null)} aria-label="Book now instead" style={{ background: "none", border: "none", color: C.mist, cursor: "pointer", padding: 4, display: "flex" }}><Icon e="close" s={15} /></button>
                  </div>
                )}

                {/* extras: one booking, one set of fees */}
                {jobType === "driveway" && !needsHazards && (
                  <div style={{ marginTop: 16, borderRadius: 14, border: `1px solid ${C.line}`, background: C.night2, overflow: "hidden" }}>
                    <ExtraRow icon="broom" title="Add shoveling or snowblowing" on={hasShovel} price={walkSqft > 0 ? shovelNow : null}
                      sub={walkSqft > 0 ? `Sidewalks, patio, porch · ${walkSqft.toLocaleString()} sq ft` : "Sidewalks, patio, porch. Map it to see the price."}
                      onTap={() => (walkSqft > 0 ? setAddShovel((v) => !v) : mapShovel())} mapIt={!(walkSqft > 0)} />
                    {addShovel && walkSqft > 0 && (
                      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, padding: "0 14px 10px 50px" }}>
                        <label style={{ display: "flex", alignItems: "center", gap: 9, minHeight: 40, cursor: "pointer", font: `500 14px ${FB}`, color: C.ice }}>
                          <input type="checkbox" checked={salt} onChange={(e) => { setSalt(e.target.checked); setShovelOffer(null); }} style={{ width: 20, height: 20, accentColor: C.push }} />
                          Salt it too (+${shovelAdd(true) - shovelAdd(false)})</label>
                        <button onClick={mapShovel} style={{ background: "none", border: "none", cursor: "pointer", minHeight: 40, padding: 0, font: `600 13.5px ${FB}`, color: C.amber }}>Edit areas</button>
                      </div>
                    )}
                    <div style={{ height: 1, background: C.line }} />
                    <ExtraRow icon="car" title="Dig out a car" on={addCar} price={carAdd} sub="Parked and buried by the plow"
                      onTap={() => { setAddCar((v) => !v); if (!addCar) setNoteOpen(true); }} />
                  </div>
                )}
                {jobType === "sidewalk" && !needsHazards && (
                  <label style={{ display: "flex", alignItems: "center", gap: 10, minHeight: 46, marginTop: 14, cursor: "pointer", font: `500 14.5px ${FB}`, color: C.ice }}>
                    <input type="checkbox" checked={salt} onChange={(e) => { setSalt(e.target.checked); setOffer(null); }} style={{ width: 20, height: 20, accentColor: C.push }} />
                    Salt it too (+${shovelAdd(true) - shovelAdd(false)})</label>
                )}

                {/* when: a clear, always-visible choice between now and scheduled */}
                {!needsHazards && (
                  <div style={{ marginTop: 16, display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
                    <button onClick={() => setSchedAt(null)} aria-pressed={!schedAt} style={{ textAlign: "left", cursor: "pointer",
                      padding: "12px 13px", borderRadius: 14, background: !schedAt ? C.push + "16" : C.night2,
                      border: `1.5px solid ${!schedAt ? C.push : C.line}`, WebkitTapHighlightColor: "transparent" }}>
                      <div style={{ display: "flex", alignItems: "center", gap: 7, font: `700 14.5px ${FB}`, color: !schedAt ? C.ice : C.mist }}>
                        <Icon e="snow" s={16} color={!schedAt ? C.push : C.mist} /> Now</div>
                      <div style={{ font: `500 11.5px/1.35 ${FB}`, color: C.mistDim, marginTop: 3 }}>Goes to drivers right away</div>
                    </button>
                    <button onClick={() => setShowSched(true)} aria-pressed={!!schedAt} style={{ textAlign: "left", cursor: "pointer",
                      padding: "12px 13px", borderRadius: 14, background: schedAt ? C.amber + "16" : C.night2,
                      border: `1.5px solid ${schedAt ? C.amber : C.line}`, WebkitTapHighlightColor: "transparent" }}>
                      <div style={{ display: "flex", alignItems: "center", gap: 7, font: `700 14.5px ${FB}`, color: schedAt ? C.ice : C.mist }}>
                        <Icon e="calendar" s={16} color={schedAt ? C.amber : C.mist} /> Pick a time</div>
                      <div style={{ font: `500 11.5px/1.35 ${FB}`, color: C.mistDim, marginTop: 3 }}>
                        {schedAt ? schedAt.label : "Book ahead of the storm"}</div>
                    </button>
                  </div>
                )}

                {/* the one button */}
                <div style={{ marginTop: 12 }}>
                  {needsHazards
                    ? <Btn full onClick={markHazards}>Mark hazards to book · 1 min</Btn>
                    : tooBig
                    ? <div role="note" style={{ padding: "13px 14px", borderRadius: 14, background: C.amber + "12", border: `1px solid ${C.amber}55`, font: `400 14px/1.45 ${FB}`, color: C.ice }}>
                        <b>This one's too big to book in the app.</b> Take something off, or email <a href="mailto:driftplowing@gmail.com?subject=Quote%20for%20a%20big%20lot" style={{ color: C.amber }}>driftplowing@gmail.com</a> and we'll price it for you.</div>
                    : <Btn full onClick={guard(startRequest)} id="send-offer" kind={schedAt ? "primary" : "good"} style={{ minHeight: 58, fontSize: 17 }}>
                        {bookLabel}</Btn>}
                </div>
                {oneTap && !needsHazards && (
                  <div style={{ textAlign: "center", marginTop: 10, font: `400 13px/1.45 ${FB}`, color: C.mist }}>
                    <div><Icon e="lock" s={12} /> Books right away with your <b style={{ color: C.ice }}>{cardName}</b>. Held now, charged after it's done.</div>
                    {extras.length > 0 && <div style={{ marginTop: 4 }}>If the plow driver only wants the plow, a shoveler gets the rest. Your total stays the same.</div>}
                    <button onClick={() => setOtherCard(true)} style={{ background: "none", border: "none", cursor: "pointer", minHeight: 40, padding: "0 8px",
                      font: `600 13.5px ${FB}`, color: C.amber }}>Use a different card</button>
                  </div>
                )}

                {/* two quiet links: change the offer, or see what it's made of */}
                {!needsHazards && !tooBig && (
                  <div style={{ display: "flex", justifyContent: "center", flexWrap: "wrap", gap: "0 22px", marginTop: 8 }}>
                    {[[hasShovel ? "Change my offers" : "Change my offer", adjust, () => { setAdjust(v => !v); setShowBreak(false); }],
                      ["What's in this price?", showBreak, () => { setShowBreak(v => !v); setAdjust(false); }]].map(([label, on, tap]) => (
                      <button key={label} onClick={tap} aria-expanded={on} style={{ background: "none", border: "none", cursor: "pointer", minHeight: 44, padding: 0,
                        font: `600 14px ${FB}`, color: on ? C.ice : C.mist, textDecoration: "underline", textUnderlineOffset: 4, textDecorationColor: C.line,
                        WebkitTapHighlightColor: "transparent" }}>{label}</button>
                    ))}
                  </div>
                )}
                {adjust && !needsHazards && !tooBig && (
                  <div style={{ marginTop: 6, animation: "fadeIn .2s ease" }}>
                    {/* the plow and the shoveling each have their own offer */}
                    <OfferStepper label={extras.length ? "Offer for the plow" : "Offer to your driver"} value={mainOffer} max={mainMax} suggested={qRec.suggested}
                      onChange={setOffer} onReset={() => setOffer(null)} />
                    {hasShovel && <OfferStepper label={salt ? "Offer for shoveling + salt" : "Offer for shoveling"} value={shovelNow} suggested={shovelRec.suggested}
                      max={Math.max(OFFER_MIN, OFFER_MAX - mainOffer - carPart)} onChange={setShovelOffer} onReset={() => setShovelOffer(null)} />}
                    <div style={{ padding: "8px 4px 0", font: `400 13px/1.4 ${FB}`, color: C.mist }}>
                      Plus ${CALLOUT_FEE + DRIFT_FEE} in fees{extras.length ? ", charged once" : ""}. Drivers choose which offers to take.</div>
                    {lowParts.length > 0 && (
                      <div role="note" style={{ display: "flex", gap: 9, alignItems: "flex-start", marginTop: 8, padding: "10px 12px",
                        borderRadius: 12, background: C.amber + "12", border: `1px solid ${C.amber}40` }}>
                        <span style={{ color: C.amber, display: "flex", marginTop: 1 }}><Icon e="warning" s={15} /></span>
                        <span style={{ font: `400 13.5px/1.45 ${FB}`, color: C.mist }}>
                          {lowParts.map(([what, min], i) => `${i ? what.toLowerCase() : what} under $${min}`).join(" and ")} can take longer to get picked up — drivers choose which jobs to accept, especially mid-storm.</span>
                      </div>
                    )}

                  </div>
                )}
                {showBreak && !needsHazards && !tooBig && (
                  <div style={{ marginTop: 6, animation: "fadeIn .2s ease" }}>
                    <div style={{ padding: "12px 14px", borderRadius: 14, background: C.night2 }}>
                      <Row label={extras.length ? "Plow" : "Your offer to the driver"} value={`$${mainOffer}`} />
                      {extras.map((x) => <Row key={x.type} label={`${extraLabel(x)}${x.sqft ? ` · ${x.sqft.toLocaleString()} sq ft` : ""}`} value={`$${x.offer}`} />)}
                      <Row label="Call-out fee (all to your driver)" value={`$${CALLOUT_FEE}`} />
                      <Row label="DRIFT booking fee" value={`$${DRIFT_FEE}`} />
                      {q.discount > 0 && (
                        <Row label={promoRowLabel(q)} value={`−$${q.discount}`} />
                      )}
                      <div style={{ height: 1, background: C.line, margin: "8px 0" }} />
                      <Row label="Total" value={`$${q.riderTotal}`} big />
                      <div style={{ font: `400 12.5px/1.45 ${FB}`, color: C.mistDim, marginTop: 6 }}>
                        Based on {jt.basis === "area" ? `${(jobType === "sidewalk" ? walkSqft : sqft).toLocaleString()} sq ft` : jt.basis === "linear" ? `~${linearFt} ft of walk` : "the job"}{q.depthMult > 1 ? `, ${q.depthLabel} of snow` : ""}{modActive ? " and your property's slope and hazards" : ""}. Tips are optional and go 100% to your driver.</div>
                    </div>
                  </div>
                )}
                {/* Note for the driver — closed until they want it */}
                {!needsHazards && !noteOpen && !instructions && (
                  <button onClick={() => setNoteOpen(true)} style={{ ...miniBtn, width: "100%", minHeight: 46, marginTop: 8, justifyContent: "center", gap: 8, fontSize: 14 }}>
                    <Icon e="chat" s={16} /> Add a note for your driver</button>
                )}
                {!needsHazards && (noteOpen || instructions) && (
                  <div style={{ marginTop: 10, padding: "14px", borderRadius: 16, background: C.night2, border: `1px solid ${C.line}` }}>
                    <div style={{ font: `600 14.5px ${FB}`, color: C.ice, marginBottom: 8 }}>Anything your driver should know?</div>
                    <div style={{ display: "flex", gap: 7, flexWrap: "wrap", marginBottom: 10 }}>
                      {INSTRUCTION_CHIPS.map((c) => {
                        const on = instructions.includes(c.replace(/: $/, ""));
                        return (
                          <button key={c} onClick={() => addChip(c)} type="button"
                            style={{ font: `600 12.5px ${FB}`, color: on ? C.amber : C.mist, cursor: "pointer",
                              background: on ? C.amber + "16" : C.slate, border: `1px solid ${on ? C.amber + "66" : C.line}`,
                              borderRadius: 20, padding: "7px 12px", WebkitTapHighlightColor: "transparent" }}>
                            {on ? "✓ " : "+ "}{c.replace(/: $/, "")}
                          </button>
                        );
                      })}
                    </div>
                    <textarea value={instructions} onChange={(e) => setInstructions(e.target.value.slice(0, 280))}
                      placeholder={addCar && jobType === "driveway" ? "Which car needs digging out? e.g. blue Subaru on the street" : "e.g. Gate code 1234. Please don't pile snow on the walkway."}
                      rows={3} style={{ width: "100%", resize: "vertical", minHeight: 64, boxSizing: "border-box",
                        background: C.slate, border: `1px solid ${C.line}`, borderRadius: 12, padding: "11px 13px",
                        font: `400 16px/1.45 ${FB}`, color: C.ice, outline: "none" }} />
                    <div style={{ font: `400 12px ${FB}`, color: C.mistDim, textAlign: "right", marginTop: 4 }}>
                      {instructions.length}/280 · optional</div>
                  </div>
                )}
                <p style={{ font: `400 12.5px/1.5 ${FB}`, color: C.mistDim, textAlign: "center", margin: "12px 6px 0" }}>
                  Booking connects you with an independent local operator under our{" "}
                  <button onClick={() => setDoc("customerTerms")} style={legalLink}>Terms</button> and{" "}
                  <button onClick={() => setDoc("customerRelease")} style={legalLink}>Release</button>.</p>
              </>
            )}
          </div>
        </div>
      ) : (
        <div style={{ background: C.slate, border: `1px solid ${C.line}`, borderRadius: 20, padding: 20 }}>
          <div style={{ width: 44, height: 44, borderRadius: 12, background: C.amber + "1F", color: C.amber,
            display: "grid", placeItems: "center", marginBottom: 14 }}><Icon e="home" s={22} /></div>
          <div style={{ ...H(22), color: C.ice }}>Add your driveway</div>
          <div style={{ font: `400 14px/1.5 ${FB}`, color: C.mist, margin: "6px 0 18px" }}>
            Search your address, then tap the corners of your driveway — we'll show you how. Takes about a minute, then it's one tap every storm.</div>
          <Btn full onClick={() => go("props")}>Add my driveway</Btn>
        </div>
      )}

      {/* one quiet line, not a menu: we're a plow app first */}
      <button onClick={() => setHelp("")} style={{ display: "flex", alignItems: "center", gap: 12, width: "100%", minHeight: 56, marginTop: 12, padding: "8px 14px", textAlign: "left", cursor: "pointer",
        background: "none", border: `1px solid ${C.line}`, borderRadius: 14, WebkitTapHighlightColor: "transparent" }}>
        <span style={{ flex: 1, minWidth: 0 }}><span style={{ display: "block", font: `600 14.5px ${FB}`, color: C.ice }}>No plow needed?</span>
          <span style={{ display: "block", font: `400 13px ${FB}`, color: C.mist, marginTop: 2 }}>Shoveling, car dig-out or jump-start</span></span>
        <span style={{ color: C.mist, display: "flex", transform: "rotate(-90deg)" }}><Icon e="chevrondown" s={15} /></span>
      </button>
      {/* everything that isn't booking comes after booking */}
      <div style={{ marginTop: 16 }}>
        {rebookCard}
        {!hazardNotice && (isLive(state) || !supabaseEnabled) && <AppSetupCard role="rider" onShown={setSetupShown} />}
        {!hazardNotice && !setupShown && (supabaseEnabled ? <LiveSnowBanner /> : <StormBanner />)}
        {!supabaseEnabled && !hazardNotice && !setupShown && SNOW_DEPTH_IN >= 2 && prop && <OrdinanceCountdown price={quickQuote("sidewalk").riderTotal} onBook={guard(bookSidewalk, "sidewalk")} />}
        <HowItWorksHelper />
        {!firstPlow && <JobAlertsPrompt jobKey="home-offer" ready={false} />}
      </div>
      {help != null && <HelpSheet start={help || null} home={homePlace} cardName={cardName} quoteFor={(type, p) => helpQuote(type, p?.home ? prop : null, depth)}
        onShovel={prop ? () => { setHelp(null); shovelOnly(); } : null} onBook={bookHelp} onClose={() => setHelp(null)} />}

      {showSched && <ScheduleSheet jobType={jobType} price={q.riderTotal} onClose={() => setShowSched(false)} onPick={schedule} />}
      {confirmBook && (
        <Sheet onClose={() => setConfirmBook(false)}>
          <div style={{ width: 48, height: 48, borderRadius: 14, background: (schedAt ? C.amber : C.push) + "1E", color: schedAt ? C.amber : C.push,
            display: "grid", placeItems: "center", marginBottom: 14 }}><Icon e={schedAt ? "calendar" : "snow"} s={24} /></div>
          <h3 style={{ ...H(24), margin: "0 0 6px" }}>{schedAt ? `Schedule this ${thing(jobType)}?` : isPlow(jobType) ? "Send a plow now?" : `Book this ${thing(jobType)} now?`}</h3>
          <p style={{ ...sub, margin: "0 0 16px" }}>
            {schedAt
              ? <>This is booked for <b style={{ color: C.ice }}>{schedAt.label}</b>. A driver comes during that window — <b style={{ color: C.ice }}>not right now</b>. You'll see it in your bookings once a driver claims it.</>
              : <>Nearby drivers get this right away. <b style={{ color: C.ice }}>Your request stays open until a driver takes it or you cancel.</b> Once one does, you'll see who's coming.</>}
          </p>
          {extras.length > 0 && (
            <div style={{ padding: "13px 14px", borderRadius: 14, background: C.night2, border: `1px solid ${C.line}`, marginBottom: 10, font: `400 13px/1.5 ${FB}`, color: C.mist }}>
              <div style={{ font: `600 14.5px ${FB}`, color: C.ice, marginBottom: 4 }}>Plow + {extras.map((x) => extraLabel(x).toLowerCase()).join(" + ")}</div>
              Drivers see this as one job. If nobody takes it in {SPLIT_AFTER_MIN} minutes, a shoveler can take the {extras.map((x) => (x.type === "shovel" ? "shoveling" : "dig-out")).join(" and ")} while we keep looking for your plow.
              If two people split it, your bank may show a second hold until it's done. You're only ever charged your total.</div>
          )}
          <div style={{ display: "flex", gap: 11, alignItems: "flex-start", padding: "13px 14px", borderRadius: 14,
            background: C.night2, border: `1px solid ${C.line}`, marginBottom: 18 }}>
            <span style={{ color: C.good, flexShrink: 0, marginTop: 1 }}><Icon e="lock" s={17} /></span>
            <span style={{ font: `500 13px/1.45 ${FB}`, color: C.ice }}>
              We place a <b>hold</b> of ${q.riderTotal} on your card now — you're <b>not charged</b> until your {jt.label.toLowerCase()} is actually done. Not done, no charge.</span>
          </div>
          <Btn full kind={schedAt ? "primary" : "good"} onClick={doRequest} style={{ minHeight: 52 }}>
            {schedAt ? `Yes — schedule for ${schedAt.label}` : isPlow(jobType) ? "Yes — send a plow now" : "Yes — book it now"}</Btn>
          <Btn full kind="ghost" onClick={() => setConfirmBook(false)} style={{ marginTop: 9 }}>Go back</Btn>
        </Sheet>
      )}
      {prop && !needsOutline && !needsHazards && !tooBig && !sendVisible && !showSched && (
        <div style={{ position: "fixed", left: 0, right: 0, bottom: "calc(65px + env(safe-area-inset-bottom))", zIndex: 19,
          background: C.glassStrong, backdropFilter: "saturate(180%) blur(18px)", WebkitBackdropFilter: "saturate(180%) blur(18px)",
          borderTop: `1px solid ${C.line}`, animation: "fadeIn .15s ease" }}>
          <div style={{ maxWidth: 440, margin: "0 auto", padding: "9px 16px 10px" }}>
            <Btn full kind={schedAt ? "primary" : "good"} onClick={guard(startRequest)} style={{ minHeight: 52 }}>{bookLabel}</Btn>
            <div style={{ font: `400 12.5px ${FB}`, color: C.mist, textAlign: "center", marginTop: 6 }}>{schedAt ? schedAt.label : "Now"} · {oneTap ? `${cardName} · ` : ""}charged after it's done</div>
          </div>
        </div>
      )}
      {gate && needContact && <ContactSheet onClose={() => setGate(null)} onSaved={() => { if (signed) { const run = gate; setGate(null); run(); } }} />}
      {gate && !needContact && <ConsentGate role="customer" onClose={() => setGate(null)}
        onAgree={(rec) => { acceptLegal(dispatch, rec, state.userId); const run = gate; setGate(null); run(); }} />}
      {acct && needAccount && <CheckoutAccount onClose={() => setAcct(null)} />}
      {doc && <LegalReader docId={doc} onClose={() => setDoc(null)} />}
    </section></Fade>
  );
}

// One optional extra on the booking card: tap to add or remove it.
function ExtraRow({ icon, title, sub, price, on, onTap, mapIt }) {
  return (
    <button onClick={onTap} aria-pressed={mapIt ? undefined : on} style={{ display: "flex", alignItems: "center", gap: 12, width: "100%", textAlign: "left", cursor: "pointer",
      minHeight: 62, padding: "10px 14px", border: "none", background: on ? C.push + "12" : "transparent", WebkitTapHighlightColor: "transparent" }}>
      <span style={{ width: 24, height: 24, borderRadius: 7, flexShrink: 0, display: "grid", placeItems: "center", color: on ? C.onPush : C.mist,
        background: on ? C.push : "transparent", border: on ? "none" : `1.5px solid ${C.mistDim}` }}>{on ? <Icon e="check" s={14} strokeWidth={3} /> : null}</span>
      <span style={{ flex: 1, minWidth: 0 }}>
        <span style={{ display: "flex", alignItems: "center", gap: 6, font: `600 14.5px ${FB}`, color: C.ice }}><Icon e={icon} s={15} color={C.mist} /> {title}</span>
        <span style={{ display: "block", font: `400 12.5px/1.35 ${FB}`, color: C.mist, marginTop: 2 }}>{sub}</span>
      </span>
      <span style={{ font: `700 15px ${FB}`, color: mapIt ? C.amber : C.ice, flexShrink: 0 }}>{mapIt ? "Map it" : `+$${price}`}</span>
    </button>
  );
}

// ---- Checkout account: guests sign up right where they book ----------------
// Name, phone, email and a password, then they stay signed in on this phone.
// "Email me a one-time code" is the no-password way in. Both need phone + email.
let checkoutContact = null;   // what they typed; Shell fills any gaps on the account with it
const PW_KEY = "drift.pw";    // this phone last signed in with a password
const usedPassword = (v) => { try { if (v === undefined) return localStorage.getItem(PW_KEY) === "1"; v ? localStorage.setItem(PW_KEY, "1") : localStorage.removeItem(PW_KEY); } catch { /* private mode */ } return false; };

// Code sent, not entered yet. Kept 15 minutes so leaving for the email app and coming
// back to a reloaded page (Facebook's browser does this) still lands on the code box.
const PENDING_KEY = "drift.code";
const pendingCode = (v) => { try {
  if (v === null) localStorage.removeItem(PENDING_KEY); else if (v) localStorage.setItem(PENDING_KEY, JSON.stringify({ ...v, at: Date.now() }));
  else { const p = JSON.parse(localStorage.getItem(PENDING_KEY) || "null"); return p && Date.now() - p.at < 15 * 60e3 ? p : null; }
} catch { /* private mode */ } return null; };

function ContactSheet({ onClose, onSaved }) {
  const { state, dispatch } = useStore();
  const askName = useRef(!state.profile?.name?.trim()).current, askPhone = useRef(!okPhone(state.profile?.phone)).current;
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const save = async () => {
    if (askName && name.trim().length < 2) { setErr("Enter your name."); return; }
    if (askPhone && !okPhone(phone)) { setErr("Enter your 10-digit phone number."); return; }
    const patch = { ...(askName ? { name: name.trim() } : {}), ...(askPhone ? { phone } : {}) };
    setErr(""); setBusy(true);
    const r = await Promise.resolve(updateMyProfile(state.userId, patch)).catch((e) => ({ error: e }));
    setBusy(false);
    if (r?.error) { setErr("Couldn't save it. Check your signal and try again."); return; }
    dispatch({ type: "SET_PROFILE", patch });
    onSaved();
  };
  const input = { width: "100%", boxSizing: "border-box", background: C.night2, color: C.ice, font: `500 16px ${FB}`, outline: "none", padding: 14, borderRadius: 12, border: `1px solid ${C.line}` };
  return (
    <Sheet onClose={onClose}>
      <h3 style={{ ...H(26), margin: "0 0 6px" }}>{askName && askPhone ? "How do we reach you?" : askName ? "What's your name?" : "What's your phone number?"}</h3>
      <p style={{ ...sub, margin: "0 0 16px" }}>So we can reach you if something comes up with your booking. You only do this once.</p>
      <div style={{ display: "grid", gap: 10 }}>
        {askName && <input style={input} value={name} onChange={(e) => setName(e.target.value)} placeholder="Your name" autoComplete="name" aria-label="Your name" />}
        {askPhone && <input style={input} value={phone} onChange={(e) => setPhone(typePhone(e.target.value))} placeholder="Phone" inputMode="tel" autoComplete="tel-national" aria-label="Phone"
          onKeyDown={(e) => { if (e.key === "Enter") save(); }} />}
      </div>
      {err && <p role="alert" style={{ font: `500 14px ${FB}`, color: C.danger, margin: "10px 2px 0" }}>{err}</p>}
      <div style={{ marginTop: 14 }}><Btn full onClick={save} disabled={busy}>{busy ? "Saving…" : "Continue"}</Btn></div>
    </Sheet>
  );
}

function CheckoutAccount({ onClose, booking = true }) {
  const { state, dispatch } = useStore();
  const auth = useAuth();
  // Returning customer: we still have their name + email from a prior booking,
  // but their session dropped (closed app, in-app browser, expired token). Treat
  // it as "welcome back, confirm it's you" instead of "create an account".
  const [pend] = useState(() => pendingCode());   // left for the email app and came back
  const [returning, setReturning] = useState(!!(state.profile?.email && state.profile?.name));
  const [mode, setMode] = useState(pend ? "code" : returning && usedPassword() ? "password" : "email");   // email (new account) | code | password (sign in)
  const [fromSignup, setFromSignup] = useState(!!pend?.fromSignup);   // the code confirms a new password account
  const [codeBack, setCodeBack] = useState("email");     // where "Change email" returns to
  const [showPw, setShowPw] = useState(false);
  const [name, setName] = useState(pend?.name || state.profile?.name || "");
  const [email, setEmail] = useState(pend?.email || state.profile?.email || "");
  const [phone, setPhone] = useState(pend?.phone || state.profile?.phone || "");
  const [code, setCode] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const okEmail = /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email.trim());
  const checkContact = () => {
    const bad = name.trim().length < 2 ? "Enter your name." : !returning && !okPhone(phone) ? "Enter your 10-digit phone number."
      : !okEmail ? "Enter a valid email." : "";
    setErr(bad);
    if (!bad) checkoutContact = { email: email.trim().toLowerCase(), name: name.trim(), phone: phone.trim() };
    return !bad;
  };
  const toCode = (signup, back) => {
    pendingCode({ email: email.trim(), name: name.trim(), phone: phone.trim(), fromSignup: signup });
    setFromSignup(signup); if (back) setCodeBack(back); setCode(""); setMode("code");
  };
  const waitMsg = (m) => (/rate|seconds/i.test(m || "") ? "Wait a minute, then send a new code." : m || "Couldn't send the code.");
  const send = async () => {
    if (!checkContact()) return;
    setBusy(true);
    const r = await auth.sendEmailCode({ email: email.trim(), name: name.trim(), phone: phone.trim() });
    setBusy(false);
    if (r?.error) { setErr(waitMsg(r.error.message)); return; }
    toCode(false, "email");
  };
  const resend = async () => {
    if (!fromSignup) return sendToEmail();
    setErr(""); setBusy(true);
    const r = await auth.resendSignupCode(email.trim());
    setBusy(false);
    if (r?.error) setErr(waitMsg(r.error.message));
  };
  // Code from the sign-in side: only an email is needed. A missing phone is asked for before booking.
  const sendToEmail = async () => {
    setErr("");
    if (!okEmail) { setErr("Enter your email first."); return; }
    setBusy(true);
    const r = await auth.sendEmailCode({ email: email.trim(), name: name.trim(), phone: phone.trim() });
    setBusy(false);
    if (r?.error) { setErr(waitMsg(r.error.message)); return; }
    toCode(false, mode === "password" ? "password" : null);
  };
  const create = async () => {
    if (!checkContact()) return;
    if (password.length < 6) { setErr("Make a password with at least 6 characters."); return; }
    setBusy(true);
    const r = await auth.signUp({ email: email.trim(), password, name: name.trim(), phone: phone.trim(), role: "customer" });
    if (r?.taken) {   // they've been here before: same password? straight in
      const again = await auth.signIn({ email: email.trim(), password });
      setBusy(false);
      if (!again?.error) { usedPassword(true); return; }
      setPassword(""); setMode("password");
      setErr("You already have an account. Enter your password, or get a one-time code.");
      return;
    }
    setBusy(false);
    if (r?.error) { setErr(r.error.message || "Couldn't make your account. Try again."); return; }
    usedPassword(true);
    if (!r?.data?.session) toCode(true, "email");   // email confirmation is on in Supabase
  };
  const verify = async () => {
    setErr("");
    const t = code.replace(/\D/g, "");
    if (t.length < 6) { setErr("Enter the code from your email."); return; }
    setBusy(true);
    checkoutContact = { email: email.trim().toLowerCase(), name: name.trim(), phone: phone.trim() };
    const r = await auth.verifyEmailCode(email.trim(), t);
    setBusy(false);
    if (r?.error) { setErr(/expired|invalid/i.test(r.error.message || "") ? "That code didn't work. Check it, or send a new one." : r.error.message); return; }
    pendingCode(null);
    // Confirmed a new password account: make sure the password they just typed is the one saved
    // (Supabase keeps the first one if that email was started before and never confirmed).
    if (fromSignup && password.length >= 6) auth.updatePassword(password).catch(() => {});
    if (!fromSignup) usedPassword(false);
    // Signed in: the app loads the account and sends the booking.
  };
  const signIn = async () => {
    setErr("");
    if (!okEmail || !password) { setErr("Enter your email and password."); return; }
    setBusy(true);
    const r = await auth.signIn({ email: email.trim(), password });
    setBusy(false);
    if (r?.error) setErr(/invalid/i.test(r.error.message || "") ? "That email and password don't match. Never made a password? Get a one-time code." : r.error.message || "Couldn't sign in.");
    else usedPassword(true);
  };
  const input = { width: "100%", boxSizing: "border-box", background: C.night2, color: C.ice, font: `500 16px ${FB}`,
    outline: "none", padding: "14px 14px", borderRadius: 12, border: `1px solid ${C.line}` };
  const linkBtn = { background: "none", border: "none", cursor: "pointer", font: `600 14px ${FB}`, color: C.amber, padding: "10px 4px" };
  return (
    <Sheet onClose={onClose}>
      {mode === "email" && (returning ? <>
        <h3 style={{ ...H(26), margin: "0 0 6px" }}>Welcome back, {name.split(" ")[0]}</h3>
        <p style={{ ...sub, margin: "0 0 16px" }}>Just confirming it's you before we send your request. We'll email a quick code to <b style={{ color: C.ice }}>{email}</b>.</p>
        {err && <p style={{ font: `500 14px ${FB}`, color: C.danger, margin: "0 2px 10px" }}>{err}</p>}
        <Btn full onClick={send} disabled={busy}>{busy ? "Sending…" : "Send my code"}</Btn>
        <div style={{ display: "flex", justifyContent: "center", gap: 14, marginTop: 4 }}>
          <button onClick={() => { setErr(""); setMode("password"); }} style={linkBtn}>Use my password</button>
          <button onClick={() => { setErr(""); setName(""); setEmail(""); setPhone(""); setReturning(false); }} style={{ ...linkBtn, color: C.mist }}>Not you?</button>
        </div>
      </> : <>
        <h3 style={{ ...H(26), margin: "0 0 6px" }}>{booking ? "Last step: your account" : "Create your account"}</h3>
        <p style={{ ...sub, margin: "0 0 16px" }}>{booking ? "So we can reach you about your booking." : "So we can reach you when you book."} You'll stay signed in on this phone.</p>
        <div style={{ display: "grid", gap: 10 }}>
          <input style={input} value={name} onChange={(e) => setName(e.target.value)} placeholder="Your name" autoComplete="name" aria-label="Your name" />
          <input style={input} value={phone} onChange={(e) => setPhone(typePhone(e.target.value))} placeholder="Phone" inputMode="tel" autoComplete="tel-national" aria-label="Phone" />
          <input style={input} value={email} onChange={(e) => setEmail(e.target.value)} placeholder="Email" inputMode="email" autoComplete="email" aria-label="Email" />
          <div style={{ position: "relative" }}>
            <input style={{ ...input, paddingRight: 68 }} type={showPw ? "text" : "password"} value={password} onChange={(e) => setPassword(e.target.value)} placeholder="Make a password" autoComplete="new-password" autoCapitalize="none" aria-label="Make a password"
              onKeyDown={(e) => { if (e.key === "Enter") create(); }} />
            <button type="button" onClick={() => setShowPw(!showPw)} aria-label={showPw ? "Hide password" : "Show password"} style={{ ...linkBtn, position: "absolute", right: 6, top: 0, bottom: 0, padding: "0 10px", color: C.mist }}>{showPw ? "Hide" : "Show"}</button>
          </div>
        </div>
        {err && <p style={{ font: `500 14px ${FB}`, color: C.danger, margin: "10px 2px 0" }}>{err}</p>}
        <div style={{ marginTop: 14 }}><Btn full onClick={create} disabled={busy}>{busy ? "One moment…" : "Continue"}</Btn></div>
        <div style={{ display: "flex", flexDirection: "column", alignItems: "center", marginTop: 4 }}>
          <button onClick={send} disabled={busy} style={linkBtn}>Skip the password, email me a code</button>
          <button onClick={() => { setErr(""); setPassword(""); setMode("password"); }} style={{ ...linkBtn, color: C.mist }}>Already have an account? Sign in</button>
        </div>
      </>)}
      {mode === "code" && <>
        <h3 style={{ ...H(26), margin: "0 0 6px" }}>Check your email</h3>
        <p style={{ ...sub, margin: "0 0 16px" }}>We sent a code to <b style={{ color: C.ice }}>{email.trim()}</b>. It can take a minute — check spam too.</p>
        <input style={{ ...input, font: `600 26px ${FM}`, letterSpacing: ".4em", textAlign: "center" }} value={code}
          onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 10))} inputMode="numeric" autoComplete="one-time-code"
          placeholder="••••••" aria-label="code from your email" autoFocus onKeyDown={(e) => { if (e.key === "Enter") verify(); }} />
        {err && <p style={{ font: `500 14px ${FB}`, color: C.danger, margin: "10px 2px 0" }}>{err}</p>}
        <div style={{ marginTop: 14 }}><Btn full onClick={verify} disabled={busy || code.length < 6}>{busy ? "Checking…" : booking ? "Continue to booking" : "Continue"}</Btn></div>
        <div style={{ display: "flex", justifyContent: "space-between" }}>
          <button onClick={() => { pendingCode(null); setErr(""); setCode(""); if (codeBack === "email") setReturning(false); setMode(codeBack); }} style={linkBtn}>Change email</button>
          <button onClick={resend} disabled={busy} style={linkBtn}>Send a new code</button>
        </div>
      </>}
      {mode === "password" && <>
        <h3 style={{ ...H(26), margin: "0 0 6px" }}>Sign in</h3>
        <p style={{ ...sub, margin: "0 0 16px" }}>Use the email and password you signed up with.</p>
        <div style={{ display: "grid", gap: 10 }}>
          <input style={input} value={email} onChange={(e) => setEmail(e.target.value)} placeholder="Email" inputMode="email" autoComplete="email" aria-label="Email" />
          <input style={input} type="password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="Password" autoComplete="current-password" aria-label="Password"
            onKeyDown={(e) => { if (e.key === "Enter") signIn(); }} />
        </div>
        {err && <p style={{ font: `500 14px ${FB}`, color: C.danger, margin: "10px 2px 0" }}>{err}</p>}
        <div style={{ marginTop: 14 }}><Btn full onClick={signIn} disabled={busy}>{busy ? "Signing in…" : booking ? "Sign in and book" : "Sign in"}</Btn></div>
        <div style={{ textAlign: "center" }}><button onClick={sendToEmail} disabled={busy} style={linkBtn}>Email me a one-time code instead</button></div>
        <div style={{ textAlign: "center" }}><button onClick={() => { setErr(""); setPassword(""); setReturning(false); setMode("email"); }} style={{ ...linkBtn, color: C.mist }}>New here? Make an account</button></div>
      </>}
    </Sheet>
  );
}

// ---- Schedule sheet: pick when to plow ------------------------------------
// 2-hour windows, up to 6 days out (card holds last about a week).
const SCHED_WINDOWS = [5, 7, 9, 11, 13, 15, 17]; // start hours
const hourLabel = (h) => `${((h + 11) % 12) + 1}${h < 12 ? " AM" : " PM"}`;
const windowLabel = (h) => { const a = hourLabel(h), b = hourLabel(h + 2); return a.slice(-2) === b.slice(-2) ? `${a.slice(0, -3)}–${b}` : `${a}–${b}`; };
const dayWord = (d, i) => i === 0 ? "Today" : i === 1 ? "Tomorrow" : d.toLocaleDateString(undefined, { weekday: "short" });
function fmtWindowLocal(ms) {
  if (!ms) return "";
  const d = new Date(ms), today = new Date(); today.setHours(0, 0, 0, 0);
  const day0 = new Date(d); day0.setHours(0, 0, 0, 0);
  const i = Math.round((day0 - today) / 864e5);
  return `${i === 0 ? "Today" : i === 1 ? "Tomorrow" : d.toLocaleDateString(undefined, { weekday: "short" })} ${windowLabel(d.getHours())}`;
}

function ScheduleSheet({ onClose, onPick, price, jobType }) {
  const days = useMemo(() => Array.from({ length: 7 }, (_, i) => { const d = new Date(); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() + i); return d; }), []);
  const ok = (dayIdx, h) => { const t = new Date(days[dayIdx]); t.setHours(h, 0, 0, 0); return t.getTime() >= Date.now() + 60 * 60 * 1000; };
  const firstDay = SCHED_WINDOWS.some((h) => ok(0, h)) ? 0 : 1;
  const [day, setDay] = useState(firstDay);
  const [slot, setSlot] = useState(null);
  useEffect(() => { setSlot(null); }, [day]);
  const confirm = () => {
    const d = new Date(days[day]); d.setHours(slot, 0, 0, 0);
    onPick(d.getTime(), `${dayWord(days[day], day)} ${windowLabel(slot)}`);
  };
  return (
    <Sheet onClose={onClose}>
      <Eyebrow>Schedule {isPlow(jobType) ? "a plow" : `your ${thing(jobType)}`}</Eyebrow>
      <h2 style={{ ...H(26), margin: "8px 0 4px" }}>When should we come?</h2>
      <p style={{ ...sub, marginBottom: 12 }}>Pick a 2-hour window. Your card is held now and charged only after it's done.</p>
      <div style={{ display: "flex", gap: 10, alignItems: "flex-start", padding: "12px 14px", borderRadius: 14,
        background: C.push + "12", border: `1px solid ${C.push}33`, marginBottom: 16 }}>
        <span style={{ color: C.push, flexShrink: 0, marginTop: 1 }}><Icon e="snowflake" s={17} /></span>
        <div style={{ font: `500 13px/1.45 ${FB}`, color: C.ice }}>
          <b>Booking ahead is the smart move.</b> When a storm hits, everyone orders at once and drivers fill up fast. Lock one in now and yours is set for after the snow falls — no scrambling, no waiting.</div>
      </div>
      <div style={{ display: "flex", gap: 8, overflowX: "auto", paddingBottom: 4, marginBottom: 14, WebkitOverflowScrolling: "touch" }}>
        {days.map((d, i) => {
          const any = SCHED_WINDOWS.some((h) => ok(i, h)), on = day === i;
          return (
            <button key={i} disabled={!any} onClick={() => setDay(i)} style={{ flex: "0 0 auto", cursor: any ? "pointer" : "default",
              padding: "10px 14px", borderRadius: 14, textAlign: "center", minWidth: 64, minHeight: 60, opacity: any ? 1 : .35,
              background: on ? C.amber : C.slate, border: `1px solid ${on ? C.amber : C.line}`, color: on ? C.onAmber : C.ice,
              WebkitTapHighlightColor: "transparent" }}>
              <div style={{ font: `700 11px ${FB}`, opacity: .85 }}>{dayWord(d, i)}</div>
              <div style={{ font: `800 22px ${FD}`, marginTop: 2 }}>{d.getDate()}</div>
            </button>
          );
        })}
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8, marginBottom: 16 }}>
        {SCHED_WINDOWS.map((h) => {
          const can = ok(day, h), on = slot === h;
          return (
            <button key={h} disabled={!can} onClick={() => setSlot(h)} style={{ cursor: can ? "pointer" : "default", minHeight: 52,
              borderRadius: 13, font: `700 15px ${FB}`, opacity: can ? 1 : .35,
              color: on ? C.amber : C.ice, background: on ? C.amber + "18" : C.slate, border: `1.5px solid ${on ? C.amber : C.line}`,
              WebkitTapHighlightColor: "transparent" }}>{windowLabel(h)}</button>
          );
        })}
      </div>
      <Btn full onClick={confirm} disabled={slot == null}>{slot != null ? `Schedule for ${dayWord(days[day], day)} ${windowLabel(slot)}` : "Pick a time window"}</Btn>
      <p style={{ font: `500 11.5px/1.5 ${FB}`, color: C.mistDim, textAlign: "center", marginTop: 10 }}>
        Drivers claim scheduled jobs ahead of time. Free to cancel until your driver starts.</p>
    </Sheet>
  );
}

// simulate driver accepting + driving if no live human driver is online.
// if the driver IS online, leave the job in "requested" so they see the incoming card.
function autoMatch(dispatch, state, order) {
  // Real accounts: save the offer to the database and let real drivers take it.
  if (isLive(state)) { if (order) persistNewJob(dispatch, order, state.userId); return; }
  if (state.driverOnline || order?.scheduledFor) return; // demo: scheduled plows wait for their window
  setTimeout(() => {
    dispatch({ type: "ORDER_STATE", patch: {
      state: "accepted", driver: state.driver, eta: 8,
      timeline: [{ k: "requested", t: "now", label: "Request sent" }, { k: "accepted", t: "now", label: `${state.driver.name} accepted` }],
    }});
    dispatch({ type: "TOAST", msg: `${state.driver.name} is on the way` });
    notify(dispatch, { kind: "job", title: `${state.driver.name} is on the way`,
      body: "Your driver accepted and is heading to your property.", role: "rider" }, state.profile?.phone);
  }, 2400);
}

// ---- Stripe card authorization (real payments, only when keys are set) -----
// Inner form: renders Stripe's PaymentElement and authorizes (not captures) the
// card. Manual capture means the hold is only charged when the job is completed.
function PayForm({ amount, jobId, onAuthorized, onClose, scheduled }) {
  const stripe = useStripe();
  const elements = useElements();
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState(null);
  const pay = async () => {
    if (!stripe || !elements) return;
    setBusy(true); setErr(null);
    const { error } = await stripe.confirmPayment({
      elements,
      confirmParams: { return_url: window.location.href },
      redirect: "if_required", // cards authorize without leaving the app
    });
    if (error) { setErr(error.message || "Card couldn't be authorized"); setBusy(false); return; }
    try { const r = await confirmHold(jobId); onAuthorized(r.job); }
    catch (e) { setErr(e.message); setBusy(false); }
  };
  return (
    <div>
      <PaymentElement options={{ layout: "tabs", wallets: { applePay: "auto", googlePay: "auto" },
        paymentMethodOrder: ["apple_pay", "google_pay", "card"] }} />
      {err && <p style={{ font: `600 12px ${FB}`, color: C.danger, margin: "10px 0 0" }}>{err}</p>}
      <div style={{ marginTop: 16 }}>
        <Btn full onClick={pay} disabled={busy || !stripe}>{busy ? "Holding…" : scheduled ? `Hold $${amount} and schedule` : `Hold $${amount} and send offer`}</Btn>
      </div>
      <p style={{ font: `500 13px ${FB}`, color: C.mistDim, textAlign: "center", marginTop: 10 }}>
        Charged only when the job is done. Payments secured by Stripe.
      </p>
    </div>
  );
}

// Outer sheet: fetches a PaymentIntent, then mounts Stripe Elements.
function PaymentSheet({ amount, jobId, onAuthorized, onClose, scheduled, note }) {
  const [secret, setSecret] = useState(null);
  const [custSecret, setCustSecret] = useState(null);
  const [err, setErr] = useState(null);
  useEffect(() => {
    let ok = true;
    startHold(jobId)
      .then(r => {
        if (!ok) return;
        if (r.alreadyAuthorized || r.authorized || r.required === false) { onAuthorized(r.job); return; }
        if (r.clientSecret) { setCustSecret(r.customerSessionClientSecret || null); setSecret(r.clientSecret); }
        else setErr(r.error || "Couldn't start payment");
      })
      .catch(e => ok && setErr(e.message));
    return () => { ok = false; };
  }, [jobId]);
  const appearance = { theme: isLight ? "stripe" : "night", variables: { colorPrimary: C.amber, colorBackground: C.night2,
    colorText: C.ice, fontFamily: "-apple-system, system-ui, sans-serif", borderRadius: "12px" } };
  return (
    <Sheet onClose={onClose}>
      <Eyebrow>Hold your card</Eyebrow>
      <h3 style={{ font: `800 31px ${FD}`, textTransform: "uppercase", margin: "8px 0 4px" }}>${amount}</h3>
      {note && <p role="alert" style={{ font: `600 14px/1.45 ${FB}`, color: C.amber, margin: "0 0 8px" }}>{note}</p>}
      <p style={{ ...sub, marginBottom: 16 }}>{scheduled
        ? "Your booking goes to drivers once your card is held. You're only charged after it's done. If no driver makes it, the hold is released."
        : "Your offer goes to drivers once your card is held, and stays open until a driver takes it or you cancel. You're only charged after the job is done. If nobody takes it within 6 days, the hold is released."}</p>
      {err ? (
        <div style={{ padding: "14px 16px", background: C.slate, borderRadius: 12, border: `1px solid ${C.danger}55` }}>
          <p style={{ font: `600 13px ${FB}`, color: C.danger, margin: 0 }}>{err}</p>
          <button onClick={onClose} style={{ marginTop: 10, background: "none", border: "none", padding: 0, cursor: "pointer",
            font: `600 13px ${FB}`, color: C.mist }}>Cancel this offer</button>
        </div>
      ) : !secret ? (
        <div style={{ display: "grid", gap: 10 }}>
          <Skeleton h={44} /><Skeleton h={44} /><Skeleton h={48} r={14} />
        </div>
      ) : (
        <Elements stripe={getStripe()} options={{ clientSecret: secret, appearance,
          ...(custSecret ? { customerSessionClientSecret: custSecret } : {}) }}>
          <PayForm amount={amount} jobId={jobId} onAuthorized={onAuthorized} onClose={onClose} scheduled={scheduled} />
        </Elements>
      )}
    </Sheet>
  );
}

// ---- Shared job chat (rider <-> driver) ------------------------------------
// Uses Supabase realtime when the job is persisted (real jobId + Supabase on);
// otherwise falls back to a local, in-session thread so the demo still chats.
// Phone numbers and emails stay out of job chat (keeps jobs and payments in the app).
const hideContact = (t) => String(t || "")
  .replace(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, "[email hidden]")
  .replace(/(\+?1[ .-]?)?\(?\d{3}\)?[ .-]?\d{3}[ .-]?\d{4}/g, "[number hidden]");
function JobChat({ jobId, senderId, peerName, seed, quick }) {
  const { dispatch } = useStore();
  const [sending, setSending] = useState(null); // the one-tap message going out right now
  const live = supabaseEnabled && !!jobId && !!senderId;
  const [msgs, setMsgs] = useState(live || (supabaseEnabled && senderId) ? [] : (seed || []));
  const [text, setText] = useState("");
  const add = (list) => setMsgs(cur => {
    const seen = new Set(cur.map(m => m.id));
    return [...cur, ...(list || []).filter(m => m && !seen.has(m.id)).map(m => ({ id: m.id, me: m.sender_id === senderId, t: m.body }))];
  });

  useEffect(() => {
    if (!live) return;
    let on = true;
    const load = () => loadMessages(jobId).then(({ data }) => { if (on) add(data); });
    load();
    const unsub = subscribeToMessages(jobId, (m) => add([m]));
    // Realtime can drop when a phone sleeps or switches networks — check every 8 seconds too.
    const iv = setInterval(() => { if (!document.hidden) load(); }, 8000);
    return () => { on = false; unsub(); clearInterval(iv); };
  }, [jobId, senderId]);

  const send = async (ready) => {
    const body = hideContact((ready || text).trim()); // the database does this too
    if (!body || sending) return;
    if (ready) setSending(ready); else setText("");
    if (live) {
      const { data, error } = await Promise.resolve(sendMessage(jobId, senderId, body)).catch((e) => ({ error: e }));
      if (data) { add([data]); messageSent(data.id); }   // show it right away, then notify the other person
      else if (error) { if (!ready) setText(body); dispatch({ type: "TOAST", msg: "Didn't send. Check your signal and try again." }); } // keep what they typed so they can resend
    } else {
      setMsgs(c => [...c, { me: true, t: body }]);
    }
    setSending(null);
  };

  return (
    <div id="chatbox" style={{ marginTop: 14, scrollMarginBottom: 90 }}>
      <Eyebrow>Message {peerName}</Eyebrow>
      <div style={{ marginTop: 8, background: C.night2, border: `1px solid ${C.line}`, borderRadius: 12, padding: 12, maxHeight: 150, overflowY: "auto" }}>
        {msgs.length === 0 ? (
          <div style={{ font: `500 13px ${FB}`, color: C.mistDim, textAlign: "center", padding: "6px 0" }}>Say hi <Icon e="wave" s={12} /></div>
        ) : msgs.map((m, i) => (
          <div key={m.id || i} style={{ display: "flex", justifyContent: m.me ? "flex-end" : "flex-start", marginBottom: 6 }}>
            <span style={{ font: `500 13px ${FB}`, background: m.me ? C.amber : C.slate, color: m.me ? C.onAmber : C.ice,
              padding: "7px 11px", borderRadius: 12, maxWidth: "80%" }}>{m.t}</span>
          </div>
        ))}
      </div>
      {quick?.length > 0 && <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 8 }}>
        {quick.map((q) => {
          const last = msgs[msgs.length - 1], done = !!last?.me && last.t === q;   // just sent: no accidental double
          return <button key={q} onClick={() => send(q)} disabled={!!sending || done} style={{ ...miniBtn, minHeight: 48, padding: "0 14px", fontSize: 14.5, opacity: done ? .6 : 1 }}>
            {sending === q ? "Sending…" : done ? `Sent: ${q}` : q}</button>;
        })}
      </div>}
      <div style={{ font: `400 12px ${FB}`, color: C.mistDim, margin: "6px 2px 0" }}>Phone numbers and emails are hidden. Keep it in DRIFT so your job and payment stay covered.</div>
      <div style={{ display: "flex", gap: 8, marginTop: 8 }}>
        <input id="chat-input" value={text} onChange={e => setText(e.target.value)} aria-label={`Message ${peerName}`}
          onKeyDown={e => { if (e.key === "Enter") send(); }} placeholder="Type a message…"
          style={{ flex: 1, minWidth: 0, background: C.slate, border: `1px solid ${C.line}`, borderRadius: 10, padding: "11px 12px",
            color: C.ice, font: `500 16px ${FB}`, outline: "none" }} />
        <Btn sm onClick={() => send()}>Send</Btn>
      </div>
    </div>
  );
}

// Tapped a "new message" notification: that job's chat, on top of whatever screen they're on.
function ChatLinkSheet() {
  const { state } = useStore();
  const link = useDeepLink();
  const [chat, setChat] = useState(null);
  useEffect(() => {
    if (!link.chat || !isLive(state) || !state.userId) return;
    const id = link.chat; consumeLink("chat");
    fetchJob(id).then(({ data: j }) => {
      const mine = j?.customer_id === state.userId;
      if (j && j.driver_id && (mine || j.driver_id === state.userId)) setChat({ id, peer: mine ? "your driver" : "your customer", addr: j.address });
    }).catch(() => {});
  }, [link.chat, state.userId]);
  if (!chat) return null;
  return (
    <Sheet onClose={() => setChat(null)}>
      {chat.addr && <p style={{ ...sub, margin: 0 }}>{chat.addr}</p>}
      <JobChat key={chat.id} jobId={chat.id} senderId={state.userId} peerName={chat.peer} seed={[]} />
      <Btn full kind="ghost" onClick={() => setChat(null)} style={{ marginTop: 12 }}>Close</Btn>
    </Sheet>
  );
}

// A note from the owner ("the bug you reported is fixed"). Sits at the top of the app until they tap Got it.
// Stays under job offers and open sheets, so it never covers a new job.
function OwnerNote() {
  const { state } = useStore();
  const [notes, setNotes] = useState([]);
  const last = useRef(0), gone = useRef(new Set());
  useEffect(() => {
    setNotes([]); last.current = 0;
    if (!isLive(state)) return;
    let on = true;
    const check = () => {
      if (document.hidden || Date.now() - last.current < 15e3) return;
      last.current = Date.now();
      fetchMyNotes().then((r) => { if (on) setNotes((r.notes || []).filter((n) => !gone.current.has(n.id))); }).catch(() => {});
    };
    check();
    document.addEventListener("visibilitychange", check);
    const tapped = (e) => { if (e.data?.type === "open") { last.current = 0; check(); } };
    navigator.serviceWorker?.addEventListener("message", tapped);
    return () => { on = false; document.removeEventListener("visibilitychange", check); navigator.serviceWorker?.removeEventListener("message", tapped); };
  }, [state.userId]);
  const n = notes[0];
  if (!n) return null;
  const close = () => { gone.current.add(n.id); setNotes((l) => l.filter((x) => x.id !== n.id)); markNoteSeen(n.id).catch(() => {}); };
  return (
    <div role="status" style={{ position: "fixed", top: "calc(env(safe-area-inset-top) + 10px)", left: 12, right: 12, maxWidth: 416, margin: "0 auto", zIndex: 35,
      background: C.night2, border: `1px solid ${C.line}`, borderRadius: 18, padding: 16, boxShadow: E.high, animation: "fadeIn .25s ease" }}>
      <div style={{ display: "flex", gap: 12 }}>
        <span style={{ color: C.good, display: "flex", flexShrink: 0, marginTop: 1 }}><Icon e="checkfill" s={22} /></span>
        <div style={{ flex: 1, minWidth: 0, overflowWrap: "anywhere" }}>
          <div style={{ font: `600 16px/1.3 ${FB}`, color: C.ice }}>{n.title}</div>
          <div style={{ font: `400 14.5px/1.45 ${FB}`, color: C.mist, marginTop: 4 }}>{n.body}</div>
          {n.report && <div style={{ font: `400 13px/1.4 ${FB}`, color: C.mistDim, marginTop: 8 }}>You told us: “{n.report}”</div>}
        </div>
      </div>
      <Btn full onClick={close} style={{ marginTop: 14 }}>Got it</Btn>
    </div>
  );
}

// ---- Notification Center ---------------------------------------------------
function timeAgo(ts) {
  const sec = Math.floor((Date.now() - ts) / 1000);
  if (sec < 60) return "just now";
  const m = Math.floor(sec / 60); if (m < 60) return `${m}m ago`;
  const h = Math.floor(m / 60); if (h < 24) return `${h}h ago`;
  return `${Math.floor(h / 24)}d ago`;
}
const NOTIF_ICON = { job: "plowtruck", payment: "cash", system: "snowflake", promo: "gift" };

function unreadCount(state) {
  const role = state.role === "driver" ? "driver" : "rider";
  return state.notifications.filter(n => !n.read && (n.role === "both" || n.role === role)).length;
}

// Bell with unread badge for the header.
function Bell({ count, onClick }) {
  return (
    <button onClick={onClick} aria-label="Notifications" style={{ position: "relative", width: 38, height: 38,
      borderRadius: 12, border: `1px solid ${C.line}`, background: C.night2, cursor: "pointer",
      display: "grid", placeItems: "center", fontSize: 17, WebkitTapHighlightColor: "transparent" }}>
      <Icon e="bell" s={17} />
      {count > 0 && (
        <span style={{ position: "absolute", top: -5, right: -5, minWidth: 18, height: 18, padding: "0 4px",
          borderRadius: 10, background: C.danger, color: "#fff", font: `800 10px ${FB}`,
          display: "grid", placeItems: "center", border: `2px solid ${C.night}` }}>{count > 9 ? "9+" : count}</span>
      )}
    </button>
  );
}

function NotificationSheet({ onClose }) {
  const { state, dispatch } = useStore();
  const role = state.role === "driver" ? "driver" : "rider";
  const list = state.notifications.filter(n => n.role === "both" || n.role === role);
  return (
    <Sheet onClose={onClose}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: 14 }}>
        <div><Eyebrow>Activity</Eyebrow><h3 style={{ ...H(24), margin: "6px 0 0" }}>Notifications</h3></div>
        {list.some(n => !n.read) && (
          <button onClick={() => dispatch({ type: "NOTIF_READ" })} style={{ ...miniBtn, padding: "7px 12px" }}>Mark all read</button>
        )}
      </div>
      {list.length === 0 ? (
        <div style={{ textAlign: "center", padding: "34px 10px" }}>
          <div style={{ fontSize: 34, marginBottom: 8, opacity: .5 }}><Icon e="bell" s={34} /></div>
          <div style={{ font: `700 15px ${FB}`, color: C.ice }}>You're all caught up</div>
          <div style={{ ...sub, marginTop: 4 }}>Job updates and payouts will show up here.</div>
        </div>
      ) : (
        <div style={{ display: "grid", gap: 8 }}>
          {list.map(n => (
            <button key={n.id} onClick={() => dispatch({ type: "NOTIF_READ", id: n.id })}
              style={{ display: "flex", gap: 12, alignItems: "flex-start", textAlign: "left", cursor: "pointer",
                padding: "13px 14px", borderRadius: 13, width: "100%",
                background: n.read ? C.slate : C.slate2, border: `1px solid ${n.read ? C.line : C.amber + "55"}`,
                WebkitTapHighlightColor: "transparent" }}>
              <div style={{ width: 34, height: 34, flexShrink: 0, borderRadius: 10, display: "grid", placeItems: "center",
                background: C.night2, fontSize: 17 }}><Icon e={NOTIF_ICON[n.kind] || "snowflake"} s={17} /></div>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ display: "flex", justifyContent: "space-between", gap: 8, alignItems: "baseline" }}>
                  <span style={{ font: `700 13px ${FB}`, color: C.ice }}>{n.title}</span>
                  <span style={{ font: `500 10px ${FB}`, color: C.mistDim, flexShrink: 0 }}>{timeAgo(n.ts)}</span>
                </div>
                {n.body && <div style={{ font: `500 13px ${FB}`, color: C.mist, marginTop: 3, lineHeight: 1.35 }}>{n.body}</div>}
              </div>
              {!n.read && <span style={{ width: 8, height: 8, borderRadius: "50%", background: C.amber, flexShrink: 0, marginTop: 6 }} />}
            </button>
          ))}
          <button onClick={() => dispatch({ type: "NOTIF_CLEAR" })} style={{ ...miniBtn, marginTop: 6, justifyContent: "center" }}>
            Clear all
          </button>
        </div>
      )}
    </Sheet>
  );
}

function RiderTracking({ go }) {
  const { state, dispatch } = useStore();
  const o = state.order;
  const LIVE = isLive(state);
  // In live mode the driver is whoever actually accepted; the demo uses a sample driver.
  const d = LIVE ? (o.driver || { name: "Your driver", rating: null, jobs: 0, truck: "Plow truck" }) : state.driver;
  const [pos, setPos] = useState(o.driverPos || { x: d.x, y: d.y });
  const [eta, setEta] = useState(o.eta || 8);
  const arrived = o.state === "plowing" || o.state === "arrived" || eta <= 0;
  const trackCenter = o.property?.center;
  const initEta = o.eta || 8;
  const prog = trackCenter ? Math.min(1, Math.max(0, 1 - eta / initEta)) : 0;
  const simLL = trackCenter ? { lng: trackCenter.lng - 0.006 * (1 - prog), lat: trackCenter.lat + 0.004 * (1 - prog) } : null;

  // Subscribe to the driver's REAL location when Supabase is on and the job has a
  // known driver id. Until jobs are persisted with a driver_id this stays dormant
  // and we fall back to the simulated route below.
  const [liveLL, setLiveLL] = useState(null), truckOf = useRef(null);
  useEffect(() => {
    const driverId = o.driverId || o.driver?.id;
    if (truckOf.current !== driverId) { truckOf.current = driverId; setLiveLL(null); }   // never show the last driver's truck
    if (!supabaseEnabled || !driverId) return;
    const unsub = subscribeToDriverLocation(driverId, (row) => {
      if (row && typeof row.lng === "number" && typeof row.lat === "number") {
        setLiveLL({ lng: row.lng, lat: row.lat });
      }
    });
    return unsub;
  }, [o.driverId, o.driver?.id]);
  const driverLL = LIVE ? liveLL : (liveLL || simLL);

  // ---- LIVE: follow the real job in the database ----
  const applyRow = async (row) => {
    if (!row) return;
    if (row.status === "cancelled" || row.status === "expired") {
      dispatch({ type: "CLEAR_ORDER", jobId: o.jobId });
      dispatch({ type: "TOAST", msg: row.status === "expired" ? (row.scheduled_for ? "No driver made your scheduled window — you weren't charged." : "No plow took this offer — you weren't charged. Try a higher offer.")
        : row.payment_status === "captured" ? `Cancelled — $${Number(row.price)} charged for your driver's trip` : "This job was cancelled. You weren't charged." });
      return;
    }
    const map = { requested: "requested", scheduled: "scheduled", accepted: "enroute", enroute: "enroute", plowing: "plowing", completed: "arrived_done" };
    const patch = { quote: { ...o.quote, ...rowToOrder(row).quote }, state: map[row.status] || o.state, driverId: row.driver_id || null, photos: row.photos || o.photos,
      scheduledFor: row.scheduled_for ? new Date(row.scheduled_for).getTime() : o.scheduledFor || null,
      checkedInAt: row.checked_in_at ? new Date(row.checked_in_at).getTime() : null,
      arrivedAt: row.arrived_at ? new Date(row.arrived_at).getTime() : null,
      confirmAskedAt: row.confirm_asked_at ? new Date(row.confirm_asked_at).getTime() : null,
      disputedAt: row.disputed_at ? new Date(row.disputed_at).getTime() : null,
      paymentStatus: row.payment_status, expiresAt: row.expires_at ? new Date(row.expires_at).getTime() : o.expiresAt,
      exclusiveUntil: row.exclusive_until ? new Date(row.exclusive_until).getTime() : null,
      preferredDriverIds: row.preferred_driver_ids || [] };
    if (!row.driver_id) { patch.driver = null; patch.scheduledFor = row.scheduled_for ? patch.scheduledFor : null; }   // no driver (or not anymore)
    // (partial = the details didn't load last time, so try again)
    if (row.driver_id && (!o.driver || o.driver.id !== row.driver_id || o.driver.partial)) {
      const isNew = o.driver?.id !== row.driver_id;
      const card = (await driverCards([row.driver_id]))[row.driver_id];
      patch.driver = card || { id: row.driver_id, name: "Your driver", rating: null, jobs: 0, truck: "", partial: true };
      if (isNew && (o.state === "requested" || (o.state === "scheduled" && row.status === "scheduled"))) {
        notify(dispatch, { kind: "job", title: `${card ? card.name.split(" ")[0] : "A driver"} ${o.state === "scheduled" ? `claimed your scheduled ${thing(o.jobType)}` : `accepted your ${thing(o.jobType)}`}`,
          body: o.state === "scheduled" ? "See who's coming and send them a message." : "Your driver is heading to your property.", role: "rider" }, state.profile?.phone);
      }
    }
    if (row.status === "completed" && o.state !== "arrived_done") {
      patch.completed = true;
      dispatch({ type: "COMPLETE", q: { ...o.quote, driverPay: Number(row.driver_pay) }, size: o.size, driverName: (patch.driver || o.driver)?.name });
      notify(dispatch, { kind: "job", title: doneTitle(o.jobType),
        body: doneBody(o), role: "rider" }, state.profile?.phone);
    }
    dispatch({ type: "ORDER_STATE", jobId: o.jobId, patch });
  };
  useEffect(() => {
    if (!LIVE || !o.jobId) return;
    fetchJob(o.jobId).then(({ data }) => applyRow(data));
    const unsub = subscribeToJob(o.jobId, applyRow);
    const iv = setInterval(() => fetchJob(o.jobId).then(({ data }) => applyRow(data)), 10000); // safety net if realtime drops
    return () => { unsub(); clearInterval(iv); };
  }, [LIVE, o.jobId, o.state, o.driver?.id]);

  // Your driver may have a job or two before yours (drivers can line up 3).
  const [ahead, setAhead] = useState(0);
  useEffect(() => {
    if (!LIVE || !o.jobId || !["accepted", "enroute"].includes(o.state)) { setAhead(0); return; }
    let on = true;
    const check = () => queuePosition(o.jobId).then((n) => on && setAhead(n));
    check(); const iv = setInterval(check, 20000);
    return () => { on = false; clearInterval(iv); };
  }, [LIVE, o.jobId, o.state]);

  // ---- LIVE: a request stays open until a driver takes it or the customer cancels ----
  const [now, setNow] = useState(Date.now());
  const holding = LIVE && !!o.autoHold && (!o.jobId || o.paymentStatus === "pending"); // one-tap: holding their saved card
  const needsCard = LIVE && !!o.jobId && o.paymentStatus === "pending" && !holding;
  const paidJob = LIVE && o.paymentStatus && o.paymentStatus !== "not_required";
  useEffect(() => {
    if (!LIVE || o.state !== "requested" || !o.expiresAt || needsCard) return;
    const iv = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(iv);
  }, [LIVE, o.state, o.expiresAt, needsCard]);
  // Favorite drivers get the offer alone for 2 minutes; then everyone else is alerted.
  const dibsMs = LIVE && o.state === "requested" && o.exclusiveUntil && !needsCard ? Math.max(0, o.exclusiveUntil - now) : 0;
  const favCount = (o.preferredDriverIds || []).length;
  // First look goes to your favorites, or (if none are online) to Elite drivers nearby.
  const [myFavIds, setMyFavIds] = useState(null);
  useEffect(() => { if (LIVE && favCount) listFavorites(state.userId).then((fs) => setMyFavIds((fs || []).map((f) => f.id))); }, [LIVE, favCount]);
  const dibsToFavs = !myFavIds || (o.preferredDriverIds || []).some((id) => myFavIds.includes(id));
  useEffect(() => {
    if (!LIVE || !o.jobId || o.state !== "requested" || !o.exclusiveUntil || needsCard) return;
    const wait = Math.max(0, o.exclusiveUntil - Date.now()) + 1500;
    const t = setTimeout(() => announceJob(o.jobId), wait);
    return () => clearTimeout(t);
  }, [LIVE, o.jobId, o.state, o.exclusiveUntil, needsCard]);

  // once accepted, advance to "en route" so the stepper shows the driving leg
  useEffect(() => {
    if (LIVE) return;
    if (o.state === "accepted" && !state.driverOnline) {
      dispatch({ type: "ORDER_STATE", patch: { state: "enroute" } });
    }
  }, [o.state, state.driverOnline]);

  // drive toward pin while en route
  useEffect(() => {
    if (LIVE) return;
    if (o.state !== "accepted" && o.state !== "enroute") return;
    if (state.driverOnline) return;
    const iv = setInterval(() => {
      setPos(p => ({ x: p.x + (50 - p.x) * .13, y: p.y + (50 - p.y) * .13 }));
      setEta(e => Math.max(0, +(e - .6).toFixed(1)));
    }, 1000);
    return () => clearInterval(iv);
  }, [o.state, state.driverOnline]);

  // arrival: when the ETA runs out during the drive, start plowing (side effect
  // lives here, not inside a setState updater, so StrictMode can't double-fire it)
  useEffect(() => {
    if (LIVE) return;
    if ((o.state === "enroute" || o.state === "accepted") && !state.driverOnline && eta <= 0) {
      dispatch({ type: "ORDER_STATE", patch: { state: "plowing" } });
    }
  }, [eta, o.state, state.driverOnline]);

  // plowing -> done (auto-sim only; if a driver is online they drive the flow + photos)
  useEffect(() => {
    if (LIVE) return;
    if (o.state !== "plowing" || state.driverOnline) return;
    const t = setTimeout(() => {
      // auto-generate before/after photos so the receipt still shows proof
      const before = { seed: 12, phase: "before", ts: Date.now() };
      const after = { seed: 12, phase: "after", ts: Date.now() };
      dispatch({ type: "ADD_PHOTO", phase: "before", photo: before });
      dispatch({ type: "ADD_PHOTO", phase: "after", photo: after });
      const driverPay = driverNetPay(o.quote, state.driver);
      // credit earnings at the driver's flat 80% share
      dispatch({ type: "COMPLETE", q: { ...o.quote, driverPay }, size: o.size });
      dispatch({ type: "ORDER_STATE", patch: { state: "arrived_done", completed: true } });
      notify(dispatch, { kind: "job", title: doneTitle(o.jobType),
        body: `${doneBody(o)} Before & after photos are on your receipt.`, role: "rider" }, state.profile?.phone);
      notify(dispatch, { kind: "payment", title: `Charged $${o.quote?.riderTotal}`,
        body: "Payment complete — thanks for using DRIFT.", role: "rider" });
    }, 4200);
    return () => clearTimeout(t);
  }, [o.state, state.driverOnline]);

  // Once the driver is at your property, cancelling charges the full amount (they made the trip).
  const [chargeWarn, setChargeWarn] = useState(null);
  const cancelOffer = async (quiet, acceptCharge = false) => {
    let charged = false;
    if (LIVE) {
      if (!o.jobId) cancelledBeforeSaved.add(o.id);
      else if (paidJob) {
        try { charged = !!(await cancelJobPaid(o.jobId, "cancelled", acceptCharge))?.charged; }
        catch (e) {
          if (/already at your property/i.test(e.message)) { setChargeWarn(e.message); return; }
          dispatch({ type: "TOAST", msg: `Couldn't cancel — ${e.message}` }); return;
        }
      } else cancelJob(o.jobId);
    }
    setChargeWarn(null);
    dispatch({ type: "CLEAR_ORDER" });
    dispatch({ type: "TOAST", msg: charged ? `Cancelled — $${o.quote?.riderTotal} charged for the driver's trip` : quiet ? "Offer not sent — you weren't charged" : "Request cancelled — you weren't charged" });
  };
  // The driver checked in but never finished: confirm it was done, or say it wasn't.
  const [confirmBusy, setConfirmBusy] = useState(false);
  const [disputeOpen, setDisputeOpen] = useState(false);
  const [disputeNote, setDisputeNote] = useState("");
  const confirmDone = async () => {
    setConfirmBusy(true);
    try { await confirmJobDone(o.jobId); fetchJob(o.jobId).then(({ data }) => applyRow(data)); dispatch({ type: "TOAST", msg: "Thanks — marked done" }); }
    catch (e) { dispatch({ type: "TOAST", msg: e.message }); }
    setConfirmBusy(false);
  };
  const sendDispute = async () => {
    setConfirmBusy(true);
    try { await disputeJob(o.jobId, disputeNote); dispatch({ type: "ORDER_STATE", patch: { disputedAt: Date.now() } }); setDisputeOpen(false);
      dispatch({ type: "TOAST", msg: "Got it — you won't be charged until DRIFT sorts it out" }); }
    catch (e) { dispatch({ type: "TOAST", msg: e.message }); }
    setConfirmBusy(false);
  };

  if (o.state === "arrived_done") return <RiderReceipt />;
  if (o.state === "scheduled") return <RiderScheduled o={o} d={o.driver} go={go} onAdded={applyRow} cancelOffer={cancelOffer} needsCard={needsCard} holding={holding}
    onAuthorized={() => { dispatch({ type: "ORDER_STATE", patch: { paymentStatus: "authorized" } }); dispatch({ type: "TOAST", msg: `Card held — scheduled for ${fmtWindowLocal(o.scheduledFor)}` }); }} />;

  const first = d.name === "Your driver" ? d.name : d.name.split(" ")[0];
  const finding = o.state === "requested";
  const liveArrived = o.state === "plowing";
  const shownArrived = LIVE ? liveArrived : arrived;
  const stage = finding ? 0 : shownArrived ? 2 : 1;         // 0 sent · 1 on the way · 2 plowing · 3 done
  // Live: real distance + drive time from the driver's phone to your driveway.
  const liveEta = LIVE && !finding && !shownArrived && ahead === 0 && driverLL && trackCenter ? driveEstimate(driverLL, trackCenter) : null;
  const big = finding ? (["sidewalk", "digout"].includes(o.jobType) ? "Finding a shoveler" : isPlow(o.jobType) ? "Finding your plow" : "Finding a driver") : shownArrived ? (isPlow(o.jobType) ? "Plowing now" : "Working now") : LIVE ? (liveEta ? `${liveEta.mins} min` : ahead > 0 ? "You're next" : "On the way") : `${Math.max(1, Math.ceil(eta))} min`;
  const line = finding ? (LIVE ? (holding ? `Holding $${o.quote?.riderTotal} on your card and sending your offer…`
        : needsCard ? "Hold your card to send your offer to drivers"
        : !o.jobId ? "Sending your offer…"
        : dibsMs > 0 ? `${dibsToFavs ? `Sent to your favorite driver${favCount === 1 ? "" : "s"} first` : "Sent to top-rated drivers nearby first"} · everyone else sees it in ${Math.floor(dibsMs / 60000)}:${String(Math.floor(dibsMs / 1000) % 60).padStart(2, "0")}`
        : `Your $${o.quote?.offer} offer is live for drivers nearby. It stays open until a driver takes it or you cancel.`)
      : "Sent to drivers near you — usually under 2 minutes")
    : shownArrived ? o.jobType === "jumpstart" ? `${first} is getting your car started` : `${first} is clearing ${o.jobType === "sidewalk" ? "your walks" : o.jobType === "digout" ? "your car" : o.property?.label?.toLowerCase() === "home" ? "your driveway" : (o.property?.label || "your property")}`
    : ahead > 0 ? `${first} is finishing ${ahead} job${ahead > 1 ? "s" : ""} first, then heading to you`
    : liveEta ? `${first} is ${miText(liveEta.mi)} away` : `${first} accepted and is heading to you`;

  return (
    <section style={{ paddingTop: 10, paddingBottom: 28 }}>
      {!!o.jobId && !needsCard && !holding && <BackToBooking o={o} />}
      {/* one big answer, one line (Uber / DoorDash) */}
      <div style={{ padding: "14px 2px 0" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 7, font: `500 12px ${FM}`, letterSpacing: ".1em", textTransform: "uppercase",
          color: finding ? C.amber : shownArrived ? C.push : C.plow }}>
          <span style={{ width: 7, height: 7, borderRadius: "50%", background: "currentColor", animation: "pulse 1.6s ease-in-out infinite" }} />
          {finding ? "Finding a driver" : shownArrived ? "On site" : big === "On the way" ? "Driver assigned" : "On the way"}</div>
        <div style={{ font: `800 ${finding || shownArrived || !/min$/.test(big) ? 42 : 64}px/.92 ${FD}`, textTransform: "uppercase", letterSpacing: ".005em", color: C.ice, marginTop: 8 }}>{big}</div>
        <div style={{ font: `400 15.5px/1.4 ${FB}`, color: C.mist, marginTop: 8 }}>{line}</div>
      </div>
      {LIVE && <JobAlertsPrompt jobType={o.jobType} jobKey={o.jobId} ready={!!o.jobId && !needsCard && !holding} />}
      <BookingParts o={o} />
      {LIVE && finding && !needsCard && !holding && <RaiseOfferCard o={o} dibsMs={dibsMs} />}

      {/* driver checked in but never finished */}
      {LIVE && o.confirmAskedAt && !o.disputedAt && (
        <div style={{ marginTop: 16, background: C.amber + "14", border: `1px solid ${C.amber}66`, borderRadius: 18, padding: 16 }}>
          <div style={{ font: `600 17px ${FB}`, color: C.ice }}>{doneAsk(o.jobType)}</div>
          <p style={{ font: `400 14.5px/1.45 ${FB}`, color: C.mist, margin: "6px 0 12px" }}>
            Your driver checked in but didn't mark it done. If we don't hear from you, it's charged {fmtClock(o.confirmAskedAt + 2 * 3600e3)}.</p>
          <div style={{ display: "flex", gap: 8 }}>
            <Btn full onClick={confirmDone} disabled={confirmBusy}>Yes, it's done</Btn>
            <Btn full kind="ghost" onClick={() => setDisputeOpen(true)} disabled={confirmBusy}>No, it isn't</Btn>
          </div>
        </div>
      )}
      {LIVE && o.disputedAt && (
        <div style={{ marginTop: 16, background: C.slate, border: `1px solid ${C.line}`, borderRadius: 18, padding: 14, font: `400 14.5px/1.45 ${FB}`, color: C.mist }}>
          You reported this job wasn't done. You won't be charged while DRIFT looks into it.</div>
      )}
      {disputeOpen && (
        <Sheet onClose={() => setDisputeOpen(false)}>
          <h3 style={{ ...H(24), margin: "0 0 6px" }}>What's wrong?</h3>
          <p style={{ ...sub, margin: "0 0 12px" }}>Tell us what wasn't done. Your card won't be charged until we sort it out.</p>
          <textarea value={disputeNote} onChange={(e) => setDisputeNote(e.target.value)} rows={3} maxLength={500}
            placeholder="e.g. The end of the driveway is still blocked" style={{ width: "100%", boxSizing: "border-box", padding: 12, borderRadius: 12, background: C.night2,
              border: `1px solid ${C.line}`, color: C.ice, font: `400 15px/1.4 ${FB}`, resize: "vertical", minHeight: 90 }} />
          <div style={{ marginTop: 12 }}><Btn full onClick={sendDispute} disabled={confirmBusy}>{confirmBusy ? "Sending…" : "Report it"}</Btn></div>
        </Sheet>
      )}
      {chargeWarn && (
        <Sheet onClose={() => setChargeWarn(null)}>
          <h3 style={{ ...H(24), margin: "0 0 6px" }}>Your driver is already there</h3>
          <p style={{ ...sub, margin: "0 0 14px" }}>{chargeWarn}</p>
          <div style={{ display: "grid", gap: 8 }}>
            <Btn full onClick={() => setChargeWarn(null)}>Keep my booking</Btn>
            <Btn full kind="ghost" onClick={() => cancelOffer(false, true)}>Cancel and pay</Btn>
          </div>
        </Sheet>
      )}

      {/* your driver, up top */}
      {!finding && (
        <DriverCard d={d} status={shownArrived ? "At your place now" : null} tone={shownArrived ? C.push : C.plow} style={{ marginTop: 16 }} />
      )}

      {/* while finding: a plow working through the neighborhood instead of a map of just your own pin */}
      {finding && !needsCard ? (
        <div style={{ marginTop: 14 }}>
          <PlowScene style={{ border: `1px solid ${C.line}` }} />
          <div style={{ display: "flex", gap: 9, alignItems: "flex-start", marginTop: 12, padding: "12px 14px",
            borderRadius: 14, background: C.slate, border: `1px solid ${C.line}` }}>
            <span style={{ color: C.plow, display: "flex", marginTop: 1 }}><Icon e="shield" s={16} /></span>
            <span style={{ font: `400 13.5px/1.45 ${FB}`, color: C.mist }}>
              You can close the app. We'll keep looking, even if it takes a while. You're only charged once the job's done, and you can cancel free before a driver arrives.</span>
          </div>
        </div>
      ) : (
      /* the live map */
      <div style={{ marginTop: 14, borderRadius: 20, overflow: "hidden", border: `1px solid ${C.line}` }}>
        {MAP_ENABLED && trackCenter ? (
          <LiveMap center={trackCenter} height={300}
            route={finding || !driverLL ? [] : [[driverLL.lng, driverLL.lat], [trackCenter.lng, trackCenter.lat]]}
            markers={finding || !driverLL ? [{ lng: trackCenter.lng, lat: trackCenter.lat, size: 26, pulse: finding }] : [
              { lng: trackCenter.lng, lat: trackCenter.lat, size: 26 },
              { lng: driverLL.lng, lat: driverLL.lat, size: 30, kind: "truck", pulse: true },
            ]} />
        ) : (
          <StormMap pin blips={finding || LIVE ? [] : [{ id: d.id || "d", x: pos.x, y: pos.y }]} selected={{ id: d.id || "d" }}
            tracking={!LIVE} driverPos={pos} showRoute={!finding && !LIVE} height={1.3} />
        )}
      </div>
      )}

      {/* Accepted, but the driver's live location isn't coming through yet. */}
      {!finding && LIVE && !driverLL && ["accepted", "enroute"].includes(o.state) && (
        <div style={{ display: "flex", gap: 9, alignItems: "flex-start", marginTop: 10, padding: "11px 13px",
          borderRadius: 13, background: C.night2, border: `1px solid ${C.line}` }}>
          <span style={{ color: C.plow, flexShrink: 0, marginTop: 1 }}><Icon e="truck" s={16} /></span>
          <span style={{ font: `500 13px/1.45 ${FB}`, color: C.mist }}>
            {first} accepted. The live truck appears here once they start driving.</span>
        </div>
      )}

      {/* proof lands here while they watch — before/after, in-screen (not just on the receipt) */}
      {!finding && ((o.photos?.before?.length || 0) > 0 || (o.photos?.after?.length || 0) > 0) && (
        <div style={{ marginTop: 14, background: C.slate, border: `1px solid ${C.line}`, borderRadius: 18, padding: 14,
          animation: `slideUp .35s ${EASE}` }}>
          <div style={{ font: `600 14px ${FB}`, color: C.ice, marginBottom: 10 }}>
            {(o.photos?.after?.length || 0) > 0 ? "Before & after" : "Your driver started — here's the before"}</div>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
            {["before", "after"].map(phase => {
              const p = (o.photos?.[phase] || [])[0];
              const col = phase === "before" ? C.plow : C.push;
              return (
                <div key={phase} style={{ position: "relative", aspectRatio: "4/3", borderRadius: 12, overflow: "hidden",
                  border: `1px solid ${p ? col + "66" : C.line}`, background: C.night2 }}>
                  {p ? <FauxPhoto seed={p.seed} phase={phase} path={p.path} style={{ width: "100%", height: "100%", objectFit: "cover" }} />
                     : <div style={{ width: "100%", height: "100%", display: "grid", placeItems: "center", color: C.mistDim, font: `500 12px ${FB}` }}>
                         {phase === "after" ? "When it's done" : ""}</div>}
                  <div style={{ position: "absolute", bottom: 5, left: 5, background: "rgba(0,0,0,.6)", borderRadius: 5,
                    padding: "2px 7px", font: `700 9px ${FB}`, color: "#fff" }}>{phase.toUpperCase()}</div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* one thin progress bar */}
      <div style={{ padding: "16px 2px 0" }}>
        <div style={{ display: "flex", gap: 5 }} aria-label={`Step ${stage + 1} of 4`}>
          {[0, 1, 2, 3].map(i => (
            <div key={i} style={{ flex: 1, height: 4, borderRadius: 4, overflow: "hidden", background: C.line }}>
              <div style={{ height: "100%", borderRadius: 4, background: C.amber,
                width: i < stage ? "100%" : i === stage ? "55%" : "0%",
                animation: i === stage ? "pulse 1.6s ease-in-out infinite" : "none",
                transition: `width .6s ${EASE}` }} />
            </div>
          ))}
        </div>
        <div style={{ display: "flex", justifyContent: "space-between", marginTop: 8, font: `500 12.5px ${FB}`, color: C.mistDim }}>
          {["Sent", "On the way", isPlow(o.jobType) ? "Plowing" : "Working", "Done"].map((l, i) => <span key={l} style={{ color: i === stage ? C.ice : i < stage ? C.mist : C.mistDim, fontWeight: i === stage ? 600 : 500 }}>{l}</span>)}
        </div>
      </div>

      {needsCard && (STRIPE_ENABLED
        ? <PaymentSheet amount={o.quote?.riderTotal} jobId={o.jobId} note={o.holdNote} onClose={() => cancelOffer(true)}
            onAuthorized={(job) => {
              dispatch({ type: "ORDER_STATE", patch: { paymentStatus: "authorized",
                expiresAt: job?.expires_at ? new Date(job.expires_at).getTime() : null,
                exclusiveUntil: job?.exclusive_until ? new Date(job.exclusive_until).getTime() : null,
                preferredDriverIds: job?.preferred_driver_ids || [] } });
              dispatch({ type: "TOAST", msg: "Card held — your offer is live" });
            }} />
        : <Sheet onClose={() => cancelOffer(true)}>
            <p style={{ ...sub }}>Card payments aren't switched on in this version of the app yet.</p>
            <Btn full onClick={() => cancelOffer(true)}>Cancel offer</Btn>
          </Sheet>)}

      {/* chat — real Supabase thread when the job is persisted, else in-session */}
      {!finding && <JobChat jobId={o.jobId} senderId={state.userId} peerName={first}
        seed={[{ me: false, t: "On my way — about 8 min." }]} />}

      {LIVE && o.jobId && !needsCard && !holding && <AddServiceButton o={o} go={go} onAdded={applyRow} />}
      {!shownArrived && !(holding && o.jobId) && (
        <button onClick={() => cancelOffer()}
          style={{ display: "block", margin: "18px auto 0", background: "none", border: "none", cursor: "pointer",
            font: `500 14px ${FB}`, color: C.danger, padding: 8 }}>Cancel request</button>
      )}
    </section>
  );
}

// Tracking -> booking screen, without touching the plow that's going.
function BackToBooking({ o }) {
  const { dispatch } = useStore();
  return (
    <button onClick={() => { steppedAway.add(awayKey(o)); dispatch({ type: "STEP_AWAY" }); window.scrollTo(0, 0); }}
      style={{ display: "inline-flex", alignItems: "center", gap: 5, minHeight: 44, padding: "0 10px 0 0", background: "none", border: "none", cursor: "pointer",
        font: `600 15px ${FB}`, color: C.amber, WebkitTapHighlightColor: "transparent" }}>
      <span style={{ display: "flex", transform: "rotate(180deg)" }}><Icon e="chevronright" s={17} /></span>Back to booking</button>
  );
}

// A scheduled plow: when it is, who's on it, and the card hold.
// Still waiting after a few minutes: one tap to raise the offer (drivers nearby get an alert about it).
function RaiseOfferCard({ o, dibsMs }) {
  const { dispatch } = useStore();
  const [busy, setBusy] = useState(null);
  const [, tick] = useState(0);
  useEffect(() => { const iv = setInterval(() => tick((x) => x + 1), 15000); return () => clearInterval(iv); }, []);
  const offer = Math.round(Number(o.quote?.offer || 0));
  // Matches the server nudges: show at 20 min, escalate at 35 min.
  const ageMin = o.createdAt ? (Date.now() - o.createdAt) / 60000 : 0;
  const stage = ageMin >= 35 ? 2 : ageMin >= 20 ? 1 : 0;
  if (!o.jobId || dibsMs > 0 || !offer || stage === 0 || offer >= OFFER_MAX) return null;
  const raise = async (add) => {
    setBusy(add);
    try {
      const { job } = await raiseOffer(o.jobId, add);
      const newOffer = Math.round(Number(job.offer));
      dispatch({ type: "ORDER_STATE", patch: {
        quote: { ...o.quote, offer: newOffer, baseAmount: newOffer, riderTotal: Number(job.price), driverPay: Number(job.driver_pay) },
        expiresAt: job.expires_at ? new Date(job.expires_at).getTime() : o.expiresAt } });
      dispatch({ type: "TOAST", msg: `Offer raised to $${newOffer} — drivers nearby were alerted` });
    } catch (e) { dispatch({ type: "TOAST", msg: e.message }); }
    setBusy(null);
  };
  const adds = [5, 10, 15].filter((a) => offer + a <= 500);
  return (
    <div style={{ marginTop: 14, background: C.slate, border: `1px solid ${C.amber}66`, borderRadius: 18, padding: 16 }}>
      <div style={{ font: `600 16px ${FB}`, color: C.ice }}>{stage === 2 ? "Still no driver" : "No driver yet"}</div>
      <div style={{ font: `400 14px/1.45 ${FB}`, color: C.mist, marginTop: 4 }}>
        {stage === 2
          ? `Your request is still open, and it won't expire on you. Raising your $${offer} offer is the best way to get picked up sooner. Drivers nearby get an alert.`
          : `Drivers nearby may be busy. Raising your $${offer} offer gets you noticed first, and they get an alert about it.`}</div>
      <div style={{ display: "grid", gridTemplateColumns: `repeat(${adds.length}, 1fr)`, gap: 8, marginTop: 12 }}>
        {adds.map((a) => (
          <button key={a} onClick={() => raise(a)} disabled={!!busy} style={{ minHeight: 56, borderRadius: 14, cursor: busy ? "default" : "pointer",
            border: a === 10 ? "none" : `1px solid ${C.line}`, background: a === 10 ? C.amber : C.night2, color: a === 10 ? C.onAmber : C.ice,
            opacity: busy && busy !== a ? .5 : 1, display: "grid", placeItems: "center", padding: "6px 4px" }}>
            <span style={{ font: `700 17px ${FB}` }}>{busy === a ? "…" : `+$${a}`}</span>
            <span style={{ font: `500 12px ${FB}`, opacity: .8 }}>${Math.round(Number(o.quote?.riderTotal || offer + 15)) + a} total</span>
          </button>
        ))}
      </div>
    </div>
  );
}

// Right after booking: ask to turn on notifications (and add DRIFT to the Home Screen)
// so they hear when the plow is coming. Opens once per job; after that it's a small banner.
function JobAlertsPrompt({ jobKey, ready = true, scheduled = false, jobType }) {
  const { state, dispatch } = useStore();
  const [, bump] = useState(0);
  const [pushOn, setPushOn] = useState(null);   // null = still checking
  const [open, setOpen] = useState(false);
  const [howTo, setHowTo] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [hidden, setHidden] = useState(false);
  useEffect(() => onInstallChange(() => bump((x) => x + 1)), []);
  useEffect(() => { pushEnabled().then(setPushOn).catch(() => setPushOn(false)); }, []);
  const installed = isStandalone(), ios = isIOS();
  // Only dangle the 10% if it's actually available to this customer (no promo
  // already used or waiting) and they're a customer, not a driver.
  const offerDiscount = canEarnNotify(state);
  const needsInstallFirst = ios && !installed;             // iPhone: notifications only work from the Home Screen app
  const canPush = pushSupported() && !needsInstallFirst;
  const unavailable = !pushSupported() && !needsInstallFirst;
  useEffect(() => {
    if (!ready || !jobKey || pushOn !== false || unavailable) return;
    const key = `drift.jobAlerts.${jobKey}`;
    try { if (localStorage.getItem(key)) return; } catch { /* private mode: still ask once this session */ }
    const t = setTimeout(() => { setOpen(true); try { localStorage.setItem(key, "1"); } catch { /* ignore */ } }, 1200);
    return () => clearTimeout(t);
  }, [ready, jobKey, pushOn, unavailable]);
  if (pushOn === null || unavailable || (pushOn && installed)) return null;

  const install = async () => { if (canPromptInstall()) { await promptInstall(); bump((x) => x + 1); } else setHowTo(true); };
  const turnOn = async () => {
    if (!canPush) { setHowTo(true); return; }
    setBusy(true); setErr("");
    try {
      await enablePush(state.userId); setPushOn(true);
      // Reward turning alerts on: unlock 10% off their next plow (unless
      // they've already got/used one). The server re-verifies the subscription.
      const earned = earnNotify(state);
      dispatch({ type: "TOAST", msg: earned
        ? "Notifications on — and you've unlocked 10% off your next plow"
        : "Notifications on — we'll tell you when your driver is coming" });
      if (installed || !canPromptInstall()) setOpen(false);   // Android with install offer: show step 2
    } catch (e) { setErr(e.message); }
    setBusy(false);
  };
  const row = (icon, text) => (
    <div style={{ display: "flex", gap: 12, alignItems: "center", padding: "8px 0" }}>
      <div style={{ width: 32, height: 32, borderRadius: 10, background: C.amber + "1F", color: C.amber, display: "grid", placeItems: "center", flexShrink: 0 }}>
        <Icon e={icon} s={16} /></div>
      <div style={{ font: `400 15px/1.35 ${FB}`, color: C.ice }}>{text}</div>
    </div>
  );
  return (
    <>
      {!open && !hidden && !pushOn && (
        <div style={{ display: "flex", gap: 12, alignItems: "center", marginTop: 14, padding: "11px 10px 11px 14px", borderRadius: 14,
          background: C.amber + "12", border: `1px solid ${C.amber}55` }}>
          <span style={{ color: C.amber, display: "flex", flexShrink: 0 }}><Icon e="bell" s={18} /></span>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ font: `600 14px ${FB}`, color: C.ice }}>{offerDiscount ? "Get 10% off your next plow" : needsInstallFirst ? "Get alerts for this booking" : "Notifications are off"}</div>
            <div style={{ font: `400 12.5px/1.35 ${FB}`, color: C.mist, marginTop: 1 }}>
              {offerDiscount ? "Turn on notifications to unlock it — plus hear when your driver's on the way."
                : needsInstallFirst ? "Add DRIFT to your Home Screen to hear when it's on the way." : "You won't hear when your driver is on the way or done."}</div>
          </div>
          <button onClick={() => setOpen(true)} style={{ ...miniBtn, minHeight: 38, padding: "0 13px", fontSize: 13, flexShrink: 0,
            background: C.amber, color: C.onAmber, border: "none" }}>{offerDiscount ? "Get 10%" : "Turn on"}</button>
          <button onClick={() => setHidden(true)} aria-label="Dismiss" style={{ background: "none", border: "none", color: C.mistDim, cursor: "pointer",
            padding: 4, display: "grid", placeItems: "center" }}><Icon e="close" s={15} /></button>
        </div>
      )}
      {open && (
        <Sheet onClose={() => setOpen(false)}>
          {pushOn ? <>
            <h3 style={{ ...H(24), margin: "0 0 4px" }}>Notifications are on</h3>
            <p style={{ ...sub, margin: "0 0 10px" }}>One more thing: add DRIFT to your Home Screen so it opens like an app and booking the next storm is one tap.</p>
            <div style={{ display: "grid", gap: 8 }}>
              <Btn full onClick={async () => { await install(); setOpen(false); }}>Add to Home Screen</Btn>
              <Btn full kind="ghost" onClick={() => setOpen(false)}>Done</Btn>
            </div>
          </> : <>
            <h3 style={{ ...H(24), margin: "0 0 4px" }}>{scheduled ? isPlow(jobType) ? "Get a heads-up on plow day" : "Get a heads-up that day" : isPlow(jobType) ? "Know when your plow shows up" : "Know when they show up"}</h3>
            {offerDiscount && (
              <div style={{ display: "flex", alignItems: "center", gap: 8, margin: "0 0 10px", padding: "10px 12px", borderRadius: 12,
                background: C.push + "14", border: `1px solid ${C.push}55` }}>
                <span style={{ color: C.push, display: "flex", flexShrink: 0 }}><Icon e="gift" s={17} /></span>
                <span style={{ font: `600 14px/1.35 ${FB}`, color: C.ice }}>Turn them on and get <strong>10% off your next plow</strong>.</span>
              </div>
            )}
            <p style={{ ...sub, margin: "0 0 6px" }}>Turn on notifications and we'll let you know when:</p>
            {row("check", scheduled ? `A driver claims your ${thing(jobType)}` : "A driver takes your job")}
            {row("truck", "They're on the way, and when they get there")}
            {row("camera", "It's done, with before and after photos")}
            {row("bell", "We need a quick answer from you, like confirming the job")}
            {needsInstallFirst && (
              <div style={{ marginTop: 8, padding: "11px 13px", borderRadius: 12, background: C.slate, border: `1px solid ${C.line}`,
                font: `400 13.5px/1.45 ${FB}`, color: C.mist }}>
                On iPhone, notifications only work from the Home Screen app. Add it in about 20 seconds, open DRIFT from the new icon, and turn them on there.</div>
            )}
            {err && <div role="alert" style={{ marginTop: 10, font: `500 13.5px/1.4 ${FB}`, color: C.amber }}>{err}</div>}
            <div style={{ display: "grid", gap: 8, marginTop: 14 }}>
              <Btn full onClick={turnOn} disabled={busy}>{busy ? "Turning on…" : needsInstallFirst ? "Show me how" : "Turn on notifications"}</Btn>
              <Btn full kind="ghost" onClick={() => setOpen(false)}>Not now</Btn>
            </div>
          </>}
        </Sheet>
      )}
      {howTo && <InstallSheet onClose={() => setHowTo(false)} />}
    </>
  );
}

// What's in this booking, and links to any part that went out as its own request.
function BookingParts({ o }) {
  const { state, dispatch } = useStore();
  const extras = o.jobType === "driveway" || !o.jobType ? readExtras(o.quote, o.quote?.offer) : [], linked = o.quote?.linked || [], dropped = o.quote?.dropped || [];
  const [busy, setBusy] = useState(null);
  if (!extras.length && !linked.length && !dropped.length) return null;
  const nameOf = (t) => (t === "plow" ? "plow" : t === "shovel" ? "shoveling" : "car dig-out");
  const open = async (id) => {
    setBusy(id);
    const { data: row } = await fetchJob(id).catch(() => ({ data: null }));
    setBusy(null);
    if (!row || ["cancelled", "expired"].includes(row.status)) { dispatch({ type: "TOAST", msg: "That request was closed. You weren't charged for it." }); return; }
    if (row.status === "completed") { dispatch({ type: "TOAST", msg: "That part is done. See it in History." }); return; }
    dispatch({ type: "SET_ORDER", order: rowToOrder(row) }); window.scrollTo(0, 0);
  };
  const box = { marginTop: 14, padding: "12px 14px", borderRadius: 14, background: C.slate, border: `1px solid ${C.line}`, font: `400 13.5px/1.45 ${FB}`, color: C.mist };
  return (
    <>
      {extras.length > 0 && (
        <div style={box}><span style={{ font: `600 14.5px ${FB}`, color: C.ice }}>Plow + {extras.map((x) => extraLabel(x).toLowerCase()).join(" + ")}</span>
          {!o.driverId && !o.driver && <div style={{ marginTop: 3 }}>One job for one driver. After {SPLIT_AFTER_MIN} minutes with no driver, a shoveler can take their part too. Your total stays the same.</div>}</div>
      )}
      {isLive(state) && linked.map((l) => (
        <button key={l.jobId} onClick={() => open(l.jobId)} disabled={busy === l.jobId} style={{ ...box, display: "flex", alignItems: "center", gap: 10, width: "100%", textAlign: "left", cursor: "pointer" }}>
          <Icon e={l.type === "plow" ? "plowtruck" : l.type === "shovel" ? "broom" : "car"} s={18} color={C.amber} />
          <span style={{ flex: 1 }}>Your {(l.types || [l.type]).map(nameOf).join(" and ")} went out as a separate request, with its own driver.</span>
          <span style={{ font: `600 13.5px ${FB}`, color: C.amber }}>{busy === l.jobId ? "…" : "View"}</span>
        </button>
      ))}
      {dropped.length > 0 && <div style={{ ...box, borderColor: C.danger + "55" }}>Your {dropped.map(nameOf).join(" and ")} wasn't booked because your card didn't approve it. You won't be charged for that part.</div>}
    </>
  );
}

// On a booked plow: book the sidewalk (or the driveway) too. It's its own booking.
function AddServiceButton({ o, go, onAdded }) {
  const { state, dispatch } = useStore();
  const [back] = useState(() => { const b = shovelReturn?.forJob === o.jobId ? shovelReturn : null; if (b) shovelReturn = null; return b; });
  const [open, setOpen] = useState(!!back);
  const other = o.jobType === "driveway" ? "sidewalk" : o.jobType === "sidewalk" ? "driveway" : null;
  const have = readExtras(o.quote, o.quote?.offer).map((x) => x.type), gone = (o.quote?.linked || []).flatMap((l) => l.types || [l.type]);
  const left = ["shovel", "digout"].filter((t) => !have.includes(t) && !gone.includes(t));
  // Still waiting for a driver: it goes on the same job, so drivers see one job, not two.
  const same = o.jobType === "driveway" && !o.driverId && ["requested", "scheduled"].includes(o.state) && left.length > 0;
  const separate = () => { dispatch({ type: "BOOK_ANOTHER", from: { jobType: o.jobType, scheduledFor: o.scheduledFor || null } }); window.scrollTo(0, 0); };
  return (
    <div style={{ marginTop: 18 }}>
      {same ? <>
        <Btn full kind="dark" onClick={() => setOpen(true)}>+ Add {left.map((t) => (t === "shovel" ? "shoveling" : "a car dig-out")).join(" or ")}</Btn>
        <p style={{ font: `400 12.5px/1.45 ${FB}`, color: C.mistDim, textAlign: "center", margin: "8px 6px 0" }}>Goes on this same job, with no extra fees.{" "}
          <button onClick={separate} style={{ background: "none", border: "none", padding: 0, cursor: "pointer", font: "inherit", color: C.amber, textDecoration: "underline" }}>Book something separate</button></p>
      </> : <>
        <Btn full kind="dark" onClick={separate}>{o.jobType === "driveway" && left.includes("shovel") ? "+ Add shoveling" : other === "driveway" ? "+ Add a driveway plow" : "+ Book another service"}</Btn>
        <p style={{ font: `400 12.5px/1.45 ${FB}`, color: C.mistDim, textAlign: "center", margin: "8px 6px 0" }}>
          A separate booking with its own price. A different driver may do it.</p>
      </>}
      {open && same && <AddExtrasSheet o={o} left={left} picked={back} go={go} onClose={() => setOpen(false)} onAdded={(row) => { setOpen(false); onAdded?.(row); }} />}
    </div>
  );
}

// Add shoveling / a dig-out to a plow that's still waiting for a driver.
function AddExtrasSheet({ o, left, picked, go, onClose, onAdded }) {
  const { state, dispatch } = useStore();
  const key = (a) => (a || "").trim().toLowerCase();
  const prop = state.properties.find((p) => key(p.addr) === key(o.property?.addr)) || null;
  const walk = shovelSqft(prop), depth = o.quote?.depth || "light";
  const [shovel, setShovel] = useState(left.includes("shovel") && walk > 0 && (!picked || picked.shovel !== false));
  const [salt, setSalt] = useState(!!picked?.salt), [car, setCar] = useState(!!picked?.car);
  const [busy, setBusy] = useState(false), [err, setErr] = useState("");
  const price = (s) => quoteJob({ jobType: "sidewalk", property: prop, salt: s, depth }).suggested;
  const carPrice = quoteJob({ jobType: "digout", property: prop || o.property, depth }).standardOffer;
  // Their own offer for the shoveling (null = suggested). One booking tops out at OFFER_MAX in offers.
  const [shovelOffer, setShovelOffer] = useState(null);
  const shovelRec = quoteJob({ jobType: "sidewalk", property: prop, salt, depth });
  const shovelMax = Math.max(OFFER_MIN, OFFER_MAX - Math.round(Number(o.quote?.offer || 0)) - (car ? carPrice : 0));
  const shovelNow = shovelOffer ?? shovelRec.suggested;   // over the limit: the server says to book it separately
  const extras = [...(shovel && walk > 0 ? [{ type: "shovel", offer: shovelNow, sqft: walk, salt }] : []), ...(car ? [{ type: "digout", offer: carPrice }] : [])];
  const add = extras.reduce((t, x) => t + x.offer, 0), total = Math.round(Number(o.quote?.riderTotal || 0));
  const map = () => { editPropertyOnOpen = prop.id; editShovel = { forJob: o.jobId, salt, car }; go?.("props"); };
  const send = async () => {
    setBusy(true); setErr("");
    try {
      const { job } = await addExtras(o.jobId, extras, extras.some((x) => x.type === "shovel") ? { features: prop.features, shovelImg: shovelMapUrl(prop.features, prop.center) } : null);
      dispatch({ type: "TOAST", msg: `Added. Your new total is $${Math.round(Number(job.price))}.` });
      onAdded(job);
    } catch (e) { setErr(e.message); setBusy(false); }
  };
  return (
    <Sheet onClose={onClose}>
      <h3 style={{ ...H(24), margin: "0 0 4px" }}>Add to your plow</h3>
      <p style={{ ...sub, margin: "0 0 14px" }}>Drivers will see one job at your address.</p>
      <div style={{ borderRadius: 14, border: `1px solid ${C.line}`, background: C.night2, overflow: "hidden" }}>
        {left.includes("shovel") && prop && <>
          <ExtraRow icon="broom" title="Shoveling" on={shovel && walk > 0} price={walk > 0 ? shovelNow : null} mapIt={!(walk > 0)}
            sub={walk > 0 ? `Sidewalks, patio, porch · ${walk.toLocaleString()} sq ft` : "Sidewalks, patio, porch. Map it to see the price."} onTap={() => (walk > 0 ? setShovel((v) => !v) : map())} />
          {shovel && walk > 0 && (
            <label style={{ display: "flex", alignItems: "center", gap: 9, minHeight: 44, padding: "0 14px 8px 50px", cursor: "pointer", font: `500 14px ${FB}`, color: C.ice }}>
              <input type="checkbox" checked={salt} onChange={(e) => { setSalt(e.target.checked); setShovelOffer(null); }} style={{ width: 20, height: 20, accentColor: C.push }} /> Salt it too (+${price(true) - price(false)})</label>
          )}
        </>}
        {left.includes("digout") && <><div style={{ height: 1, background: C.line }} />
          <ExtraRow icon="car" title="Dig out a car" on={car} price={carPrice} sub="Parked and buried by the plow" onTap={() => setCar((v) => !v)} /></>}
      </div>
      {shovel && walk > 0 && <>
        <OfferStepper label={salt ? "Offer for shoveling + salt" : "Offer for shoveling"} value={shovelNow} max={shovelMax} suggested={shovelRec.suggested}
          onChange={setShovelOffer} onReset={() => setShovelOffer(null)} />
        {shovelNow < shovelRec.standardOffer && <p role="note" style={{ font: `400 13px/1.45 ${FB}`, color: C.mist, margin: "8px 4px 0" }}>Shoveling offers under ${shovelRec.standardOffer} can take longer to get picked up.</p>}
      </>}
      {err && <div role="alert" style={{ marginTop: 12, font: `500 14px/1.45 ${FB}`, color: C.danger }}>{err}</div>}
      <div style={{ marginTop: 14 }}><Btn full kind="good" onClick={send} disabled={busy || !add}>{busy ? "Adding…" : add ? `Add for $${add} · new total $${total + add}` : "Pick something to add"}</Btn></div>
      <p style={{ font: `400 12.5px/1.45 ${FB}`, color: C.mist, textAlign: "center", margin: "9px 4px 0" }}>We'll swap your card hold for the new total. You still pay only when it's done.</p>
    </Sheet>
  );
}

// Booking screen: plows already going, one tap to get back to each.
function ActivePlowsStrip({ rows, onOpen }) {
  if (!rows.length) return null;
  return (
    <div style={{ display: "grid", gap: 8, marginBottom: 14 }}>
      {[...rows].sort((a, b) => isGoing(b) - isGoing(a)).map((j) => (
        <button key={j.jobId} onClick={() => onOpen(j)} style={{ display: "flex", alignItems: "center", gap: 10, textAlign: "left",
          padding: "12px 14px", borderRadius: 14, cursor: "pointer", background: C.slate, border: `1px solid ${C.push}66` }}>
          <span style={{ color: C.push, display: "flex" }}><Icon e={JOB_TYPES[j.jobType]?.icon || "plowtruck"} s={18} /></span>
          <span style={{ flex: 1, minWidth: 0 }}>
            <span style={{ display: "block", font: `600 14px ${FB}`, color: C.ice }}>{isGoing(j) ? `${j.driver?.name?.split(" ")[0] || "Your driver"} is ${j.state === "plowing" ? "working now" : j.arrivedAt ? "at your place" : "on the way"}`
              : `${JOB_TYPES[j.jobType]?.label || "Plow"} ${j.paymentStatus === "pending" ? "needs your card" : j.state === "requested" ? "is waiting for a driver" : "booked"}`}</span>
            <span style={{ display: "block", font: `400 12.5px ${FB}`, color: C.mist, marginTop: 2, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
              {j.scheduledFor ? `${fmtWindowLocal(j.scheduledFor)} · ` : ""}{j.property?.addr || "Your property"}</span>
          </span>
          <span style={{ font: `600 13px ${FB}`, color: C.push }}>{isGoing(j) ? "Track" : "View"}</span>
        </button>
      ))}
    </div>
  );
}

function RiderScheduled({ o, d, cancelOffer, needsCard, holding, onAuthorized, go, onAdded }) {
  const { state } = useStore();
  const claimed = !!(o.driverId || d);
  const drv = d || { id: o.driverId, name: "Your driver", rating: null, jobs: 0, truck: "" };
  const first = !claimed ? null : drv.name === "Your driver" ? drv.name : drv.name.split(" ")[0];
  const [confirmCancel, setConfirmCancel] = useState(false);
  // Free to cancel up to 3 hours before the window — matches the driver's free-drop
  // window. Inside 3 hours we still let them cancel, but warn a driver may be routing.
  const hrsLeft = o.scheduledFor ? (o.scheduledFor - Date.now()) / 3600e3 : 99;
  const freeCancel = hrsLeft >= 3;
  const steps = [
    ["Scheduled", true],
    [first ? `${first} claimed it` : "Waiting for a driver to claim it", !!first],
    [first && o.checkedInAt ? `${first} checked in` : "Driver checks in before your window", !!(first && o.checkedInAt)],
    [isPlow(o.jobType) ? "Plowed + photos" : "Done + photos", false],
  ];
  return (
    <section style={{ paddingTop: 14, paddingBottom: 28 }}>
      {!!o.jobId && !needsCard && !holding && <BackToBooking o={o} />}
      <Eyebrow>Scheduled {thing(o.jobType)}</Eyebrow>
      <div style={{ font: `800 44px/.95 ${FD}`, textTransform: "uppercase", color: C.ice, marginTop: 8 }}>{fmtWindowLocal(o.scheduledFor)}</div>
      <div style={{ font: `400 15px ${FB}`, color: C.mist, marginTop: 8 }}>
        {o.property?.addr || o.property?.label || "Your property"} · ${o.quote?.riderTotal} total · charged only after it's done</div>
      {holding && <div role="status" style={{ font: `600 14px ${FB}`, color: C.amber, marginTop: 8 }}>Holding your card and sending it to drivers…</div>}
      {o.jobId && <JobAlertsPrompt jobType={o.jobType} jobKey={o.jobId} ready={!needsCard && !holding} scheduled />}
      <BookingParts o={o} />
      {claimed && <DriverCard d={drv} status={o.checkedInAt ? "Checked in for your window" : `Claimed your ${thing(o.jobType)}`} style={{ marginTop: 18 }} />}
      {claimed && o.jobId && <JobChat jobId={o.jobId} senderId={state.userId} peerName={drv.name === "Your driver" ? "your driver" : first} seed={[]} />}
      <div style={{ marginTop: 18, background: C.slate, border: `1px solid ${C.line}`, borderRadius: 18, padding: "6px 16px" }}>
        {steps.map(([label, done], i) => (
          <div key={i} style={{ display: "flex", alignItems: "center", gap: 12, padding: "12px 0", borderTop: i ? `1px solid ${C.lineSoft}` : "none" }}>
            <span style={{ width: 24, height: 24, borderRadius: 8, display: "grid", placeItems: "center", flexShrink: 0,
              background: done ? C.push + "22" : C.night2, color: done ? C.push : C.mistDim }}>
              {done ? <Icon e="check" s={14} strokeWidth={2.4} /> : <span style={{ font: `700 12px ${FB}` }}>{i + 1}</span>}</span>
            <span style={{ font: `${done ? 600 : 400} 14.5px ${FB}`, color: done ? C.ice : C.mist }}>{label}</span>
          </div>
        ))}
      </div>
      <p style={{ font: `400 13px/1.5 ${FB}`, color: C.mistDim, margin: "14px 2px 0" }}>
        Drivers claim scheduled jobs ahead of time and must check in before your window. If a driver drops out, it goes back to every driver nearby. We'll notify you at each step.</p>
      {needsCard && (STRIPE_ENABLED
        ? <PaymentSheet amount={o.quote?.riderTotal} jobId={o.jobId} note={o.holdNote} scheduled onClose={() => cancelOffer(true)} onAuthorized={onAuthorized} />
        : <Sheet onClose={() => cancelOffer(true)}><p style={{ ...sub }}>Card payments aren't switched on yet.</p><Btn full onClick={() => cancelOffer(true)}>Cancel</Btn></Sheet>)}
      {o.jobId && !needsCard && !holding && <AddServiceButton o={o} go={go} onAdded={onAdded} />}
      {/* Clear, easy cancel with the 3-hour free window stated up front. */}
      <div style={{ marginTop: 20, background: C.slate, border: `1px solid ${C.line}`, borderRadius: 16, padding: "14px 16px" }}>
        <div style={{ font: `600 14px ${FB}`, color: C.ice }}>Need to cancel?</div>
        <div style={{ font: `400 12.5px/1.45 ${FB}`, color: C.mistDim, margin: "4px 0 12px" }}>
          {freeCancel
            ? "Free to cancel now — you won't be charged, and the hold on your card is released right away."
            : "It's less than 3 hours before your window, so a driver may already be planning their route around you. You can still cancel and you won't be charged."}</div>
        <Btn full kind="ghost" onClick={() => setConfirmCancel(true)}
          style={{ minHeight: 48, color: C.danger, borderColor: C.danger + "66" }}>Cancel this {thing(o.jobType)}</Btn>
      </div>
      {confirmCancel && (
        <Sheet onClose={() => setConfirmCancel(false)}>
          <h3 style={{ ...H(24), margin: "0 0 6px" }}>Cancel this booking?</h3>
          <p style={{ ...sub, marginBottom: 14 }}>
            {freeCancel
              ? <>You're more than 3 hours out, so this is <b style={{ color: C.push }}>free</b>. The hold on your card is released and you won't be charged.</>
              : <>It's less than 3 hours before your <b style={{ color: C.ice }}>{fmtWindowLocal(o.scheduledFor)}</b> window. You still won't be charged, but a driver may have planned their route around you — only cancel if you really need to.</>}</p>
          <Btn full kind="primary" onClick={() => { setConfirmCancel(false); cancelOffer(); }} style={{ minHeight: 52 }}>Yes, cancel it</Btn>
          <Btn full kind="ghost" onClick={() => setConfirmCancel(false)} style={{ marginTop: 9 }}>Keep it scheduled</Btn>
        </Sheet>
      )}
    </section>
  );
}

// ---- After a job: report a problem (within 48 hours, photo required) ----
const REPORT_KINDS = [["missed", "Spots were missed"], ["piles", "Snow piled in the wrong spot"], ["damage", "Something got damaged"], ["not_done", "It wasn't done"], ["other", "Something else"]];
// Safety reports are urgent and don't require a photo (you may not have one).
const SAFETY_KIND = ["unsafe", "The driver or their work was unsafe"];
const within48h = (t) => !!t && Date.now() - new Date(t).getTime() < 48 * 3600e3;
// mode: "problem" (bad job) or "safety"
function ReportJobSheet({ jobId, onClose, mode = "problem" }) {
  const { state, dispatch } = useStore();
  const safety = mode === "safety";
  const [kind, setKind] = useState(safety ? "unsafe" : null);
  const [note, setNote] = useState("");
  const [redo, setRedo] = useState(false);
  const [photos, setPhotos] = useState([]);   // [{ path, url }]
  const [uploading, setUploading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const fileRef = useRef(null);
  const addPhotos = async (e) => {
    const files = [...(e.target.files || [])].slice(0, 5 - photos.length);
    e.target.value = "";
    if (!files.length) return;
    setUploading(true); setErr("");
    try {
      for (const f of files) {
        const path = await uploadIssuePhoto(state.userId, jobId, f);
        setPhotos((ps) => [...ps, { path, url: URL.createObjectURL(f) }]);
      }
    } catch (e2) { setErr(`That photo didn't upload — ${e2.message}`); }
    setUploading(false);
  };
  const send = async () => {
    setBusy(true); setErr("");
    try {
      await reportJobProblem(jobId, kind, note, photos.map((p) => p.path), { redo, urgent: safety });
      dispatch({ type: "TOAST", msg: safety ? "Reported — DRIFT is on it right away" : redo ? "Thanks — we'll see about a redo and get back to you" : "Thanks — DRIFT will look at it and get back to you" });
      onClose(true);
    } catch (e2) { setErr(e2.message); setBusy(false); }
  };
  // Safety reports can be sent without a photo; problem reports still need one.
  const ready = kind && (safety || photos.length) && !uploading && !busy;
  return (
    <Sheet onClose={() => onClose(false)}>
      <h3 style={{ ...H(24), margin: "0 0 4px" }}>{safety ? "Report a safety issue" : "What went wrong?"}</h3>
      <p style={{ ...sub, margin: "0 0 12px" }}>{safety
        ? "If you or your property felt unsafe — damage, reckless driving, anything concerning — tell us and we'll act fast. A photo helps but isn't required."
        : "Report it within 48 hours of the job. Add a photo so we can sort it out fast."}</p>
      {safety ? (
        <div style={{ display: "flex", alignItems: "center", gap: 10, padding: "12px 14px", borderRadius: 12,
          background: C.danger + "12", border: `1px solid ${C.danger}44`, marginBottom: 2 }}>
          <Icon e="warning" s={18} color={C.danger} />
          <span style={{ font: `600 14.5px ${FB}`, color: C.ice }}>Flagged urgent to DRIFT</span>
        </div>
      ) : (
        <div style={{ display: "grid", gap: 8 }}>
          {REPORT_KINDS.map(([k, label]) => (
            <button key={k} onClick={() => setKind(k)} aria-pressed={kind === k} style={{ ...miniBtn, minHeight: 48, justifyContent: "flex-start", padding: "0 14px",
              font: `500 15px ${FB}`, background: kind === k ? C.amber + "22" : C.night2, border: `1px solid ${kind === k ? C.amber : C.line}`, color: C.ice }}>
              {label}</button>
          ))}
        </div>
      )}
      {!safety && (
        <button onClick={() => setRedo((v) => !v)} aria-pressed={redo} style={{ display: "flex", alignItems: "center", gap: 10, width: "100%", textAlign: "left",
          marginTop: 12, minHeight: 48, padding: "0 14px", borderRadius: 12, cursor: "pointer",
          background: redo ? C.push + "18" : C.night2, border: `1px solid ${redo ? C.push : C.line}` }}>
          <span style={{ width: 22, height: 22, borderRadius: 6, flexShrink: 0, display: "grid", placeItems: "center",
            background: redo ? C.push : "transparent", border: `2px solid ${redo ? C.push : C.mistDim}` }}>
            {redo && <Icon e="check" s={14} color={C.onPush} strokeWidth={2.8} />}</span>
          <span style={{ font: `600 15px ${FB}`, color: C.ice }}>Ask for a free redo</span>
        </button>
      )}
      <textarea value={note} onChange={(e) => setNote(e.target.value.slice(0, 500))} rows={3}
        placeholder={safety ? "What happened?" : "Tell us more (optional)"} style={{ ...inp, resize: "none", margin: "12px 0 0", font: `400 15px/1.4 ${FB}` }} />
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 12 }}>
        {photos.map((p) => <img key={p.path} src={p.url} alt="" style={{ width: 64, height: 64, objectFit: "cover", borderRadius: 10, border: `1px solid ${C.line}` }} />)}
        {photos.length < 5 && (
          <button onClick={() => fileRef.current?.click()} disabled={uploading} style={{ ...miniBtn, minHeight: 64, padding: "0 14px",
            border: `1px dashed ${photos.length ? C.line : C.amber}`, color: photos.length ? C.ice : C.amber }}>
            <Icon e="camera" s={17} /> {uploading ? "Uploading…" : photos.length ? "Add another" : "Add a photo"}</button>
        )}
        <input ref={fileRef} type="file" accept="image/*" multiple onChange={addPhotos} style={{ display: "none" }} />
      </div>
      {!safety && !photos.length && <div style={{ font: `400 12.5px ${FB}`, color: C.mistDim, marginTop: 6 }}>A photo is required.</div>}
      {err && <div role="alert" style={{ font: `500 13.5px/1.4 ${FB}`, color: C.danger, marginTop: 10 }}>{err}</div>}
      <div style={{ display: "grid", gap: 8, marginTop: 14 }}>
        <Btn full onClick={send} disabled={!ready}>{busy ? "Sending…" : "Send report"}</Btn>
        <Btn full kind="ghost" onClick={() => onClose(false)}>Cancel</Btn>
      </div>
    </Sheet>
  );
}

// ---- Account: delete my account ----
function DeleteAccount({ auth }) {
  const { dispatch } = useStore();
  const [open, setOpen] = useState(false);
  const [typed, setTyped] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [gone, setGone] = useState(false);
  const go = async () => {
    setBusy(true); setErr("");
    try {
      await deleteMyAccount();
      try { Object.keys(localStorage).filter((k) => k.startsWith("drift.") && k !== "drift.aid").forEach((k) => localStorage.removeItem(k)); } catch { /* ignore */ }
      setGone(true);
      setTimeout(async () => { await auth.signOut().catch(() => {}); dispatch({ type: "SIGNED_OUT" }); }, 2200);
    } catch (e) { setErr(e.message); setBusy(false); }
  };
  return (
    <>
      <button onClick={() => setOpen(true)} style={{ display: "block", margin: "18px auto 0", background: "none", border: "none", cursor: "pointer",
        font: `500 13.5px ${FB}`, color: C.mistDim, textDecoration: "underline" }}>Delete my account</button>
      {open && (
        <Sheet onClose={() => !gone && setOpen(false)}>
          {gone ? <div style={{ textAlign: "center", padding: "18px 0 10px" }}>
            <h3 style={{ ...H(24), margin: "0 0 6px" }}>Your account was deleted</h3>
            <p style={{ ...sub, margin: 0 }}>Thanks for using DRIFT. Signing you out…</p>
          </div> : <>
          <h3 style={{ ...H(24), margin: "0 0 6px" }}>Delete your account?</h3>
          <p style={{ ...sub, margin: "0 0 10px" }}>This can't be undone. We'll delete your login, name, phone, email, saved addresses and driveway maps, saved cards and alerts.</p>
          <p style={{ ...sub, margin: "0 0 14px", fontSize: 13.5 }}>Past jobs and payments stay in our records without your name, because we need them for taxes and payment disputes. Drivers: your Stripe payout account stays with Stripe for tax forms.</p>
          <label style={{ font: `500 13px ${FB}`, color: C.mist }}>Type DELETE to confirm
            <input value={typed} onChange={(e) => setTyped(e.target.value)} autoCapitalize="characters" style={{ ...inp, marginTop: 6 }} /></label>
          {err && <div role="alert" style={{ font: `500 13.5px/1.4 ${FB}`, color: C.danger, marginTop: 10 }}>{err}</div>}
          <div style={{ display: "grid", gap: 8, marginTop: 14 }}>
            <button onClick={go} disabled={busy || typed.trim().toUpperCase() !== "DELETE"} style={{ minHeight: 52, borderRadius: 999, border: "none", cursor: "pointer",
              background: C.danger, color: "#fff", font: `600 16px ${FB}`, opacity: busy || typed.trim().toUpperCase() !== "DELETE" ? .45 : 1 }}>
              {busy ? "Deleting…" : "Delete my account"}</button>
            <Btn full kind="ghost" onClick={() => setOpen(false)}>Keep my account</Btn>
          </div>
          </>}
        </Sheet>
      )}
    </>
  );
}

// On the "all done" screen: the 10% for turning on notifications (iPhone needs the
// Home Screen app first), then the plain Home Screen nudge.
function NextPlowCard() {
  const { state, dispatch } = useStore();
  const [, bump] = useState(0);
  const [pushOn, setPushOn] = useState(null);     // null = still checking
  const [justEarned, setJustEarned] = useState(false);
  const [howTo, setHowTo] = useState(false);
  const [busy, setBusy] = useState(false);
  useEffect(() => onInstallChange(() => bump((x) => x + 1)), []);
  useEffect(() => { pushEnabled().then(setPushOn).catch(() => setPushOn(false)); }, []);
  if (pushOn === null) return null;
  const installed = isStandalone(), installFirst = isIOS() && !installed;
  const deal = !pushOn && canEarnNotify(state) && (installFirst || pushSupported());
  if (installed && !deal && !justEarned) return null;
  const install = async () => { if (canPromptInstall()) { await promptInstall(); bump((x) => x + 1); } else setHowTo(true); };
  const turnOn = async () => {
    setBusy(true);
    try {
      await enablePush(state.userId);
      const earned = earnNotify(state); setPushOn(true); setJustEarned(earned);
      dispatch({ type: "TOAST", msg: earned ? "10% off your next plow is saved" : "Notifications on" });
    } catch (e) { dispatch({ type: "TOAST", msg: e.message }); }
    setBusy(false);
  };
  const title = deal ? "Get 10% off your next plow" : justEarned ? "10% off is saved" : "Next storm, book in one tap";
  const body = deal ? (installFirst ? "Add DRIFT to your Home Screen, then turn on notifications there." : "Turn on notifications to unlock it. We'll also warn you before a storm.")
    : justEarned ? (installed ? "It comes off your next plow automatically." : "It comes off your next plow. Add DRIFT to your Home Screen to book in one tap.")
    : "Put DRIFT on your Home Screen. Your driveway's already saved.";
  return (
    <div style={{ marginTop: 18, display: "flex", gap: 12, alignItems: "center", padding: "13px 14px", borderRadius: 16,
      background: C.slate, border: `1px solid ${C.amber}55` }}>
      <span style={{ width: 40, height: 40, borderRadius: 11, background: C.amber, color: C.onAmber, display: "grid", placeItems: "center", flexShrink: 0 }}>
        <Icon e={deal || justEarned ? "gift" : "snowflake"} s={20} /></span>
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ font: `600 15px ${FB}`, color: C.ice }}>{title}</div>
        <div style={{ font: `400 13px/1.35 ${FB}`, color: C.mist, marginTop: 2 }}>{body}</div>
      </div>
      {!(installed && justEarned) && (
        <button onClick={deal && !installFirst ? turnOn : install} disabled={busy} style={{ ...miniBtn, minHeight: 40, padding: "0 13px", fontSize: 13, flexShrink: 0,
          background: C.amber, color: C.onAmber, border: "none" }}>
          {busy ? "…" : deal && !installFirst ? "Turn on" : canPromptInstall() ? "Add" : "Show me"}</button>
      )}
      {howTo && <InstallSheet onClose={() => setHowTo(false)} />}
    </div>
  );
}

function RiderReceipt() {
  const { state, dispatch } = useStore();
  const o = state.order, q = o.quote, d = isLive(state) ? (o.driver || { name: "Your driver", rating: null, jobs: 0, truck: "" }) : state.driver;
  const firstName = d.name && d.name !== "Your driver" ? d.name.split(" ")[0] : "your driver";
  const jtR = JOB_TYPES[o.jobType || "driveway"];
  const isRoadside = ROADSIDE.includes(o.jobType);
  const [rating, setRating] = useState(0);
  const [comment, setComment] = useState("");
  const [fav, setFav] = useState(false);
  const canFav = isLive(state) && !!(d.id || o.driverId);
  const toggleFav = async () => {
    const id = d.id || o.driverId;
    const r = fav ? await removeFavorite(state.userId, id) : await addFavorite(state.userId, id);
    if (r?.error) { dispatch({ type: "TOAST", msg: "Couldn't save that — try again from Account" }); return; }
    setFav(!fav);
    dispatch({ type: "TOAST", msg: fav ? "Removed from favorites" : `${firstName === "your driver" ? "Driver" : firstName} saved — they'll get first dibs on your next offer` });
  };
  const [tip, setTip] = useState(0);
  const [customTip, setCustomTip] = useState(null);   // text while typing their own amount
  const [busy, setBusy] = useState(false);
  const [tipErr, setTipErr] = useState("");
  const [ratedBefore, setRatedBefore] = useState(null);
  const ratingSaved = useRef(false), rateTried = useRef(false);
  // Opened again later (from the alert or a refresh): don't ask for stars twice.
  useEffect(() => { if (isLive(state) && o.jobId) myRating(o.jobId, state.userId).then((n) => { if (n) { ratingSaved.current = true; setRatedBefore(n); } }).catch(() => {}); }, [o.jobId]);
  // Tips go on the card that paid for the job, so only offer one if that charge went through.
  const canTip = !isLive(state) || (o.paymentStatus === "captured" && !(o.tip > 0));
  const [publicOk, setPublicOk] = useState(false);
  const [report, setReport] = useState(false);

  const finish = async () => {
    if (busy) return;
    setBusy(true); setTipErr("");
    // save the rating + written review (shows on the driver's profile)
    if (rating > 0 && state.userId && !ratingSaved.current) {
      const res = await rateJob({ jobId: o.jobId || o.id, raterId: state.userId, rateeId: d.id || o.driverId, stars: rating, comment, publicOk: publicOk && rating >= 4 && !!comment.trim() })
        .catch((e) => ({ error: e }));
      if (!res?.error) ratingSaved.current = true;
      else if (isLive(state) && !rateTried.current) {   // one retry, then let them through
        rateTried.current = true;
        setTipErr(`Your rating didn't save${tip > 0 ? ", and no tip was sent" : ""}. Check your signal and try again.`);
        setBusy(false); return;
      }
    }
    // The tip: only say it was sent once the card has actually been charged.
    if (tip > 0) {
      if (isLive(state) && o.jobId) {
        try { await tipJob(o.jobId, tip); }
        catch (e) {
          // The charge may have gone through even if the answer got lost: check the job.
          const row = await fetchJob(o.jobId).then((x) => x.data).catch(() => null);
          if (!(Number(row?.tip) > 0)) {
            setTipErr(row ? `The tip didn't go through: ${e.message}` : "We couldn't confirm the tip. Check your signal and try again. You won't be charged twice.");
            setBusy(false); return;
          }
        }
      } else {
        dispatch({ type: "TIP", amt: tip });
        notify(dispatch, { kind: "payment", title: `$${tip} tip from your customer`,
          body: `Nice work on ${o.property?.label || "the job"} — 100% of the tip is yours.`, role: "driver" });
      }
    }
    closeReceipt(o.jobId);
    dispatch({ type: "CLEAR_ORDER", jobId: o.jobId });
    dispatch({ type: "TOAST", msg: tip ? `Thanks! $${tip} tip sent to ${firstName}` : "Thanks! Receipt saved to History" });
  };

  return (
    <section style={{ paddingTop: 8 }}>
      <div style={{ textAlign: "center", margin: "12px 0 20px" }}>
        <DoneCheck />
        <h2 style={{ ...H(34), margin: "16px 0 0" }}>{isRoadside ? "Back on the road" : o.jobType === "driveway" ? "Plowed and clear" : "All cleared"}</h2>
        <p style={{ ...sub, marginTop: 8, fontSize: 15 }}>{d.name} finished your {jtR.label.toLowerCase()}{q.salt ? " + salting" : ""}.</p>
      </div>

      {/* proof of work: drag to compare */}
      {(o.photos?.before?.length || o.photos?.after?.length) ? (
        <div style={{ marginBottom: 16 }}>
          <BeforeAfter before={o.photos?.before?.[0]} after={o.photos?.after?.[0]} />
          <div style={{ font: `500 13px ${FB}`, color: C.mist, textAlign: "center", marginTop: 8 }}>Drag to compare before and after</div>
        </div>
      ) : null}

      <div style={{ background: C.night2, border: `1px solid ${C.line}`, borderRadius: 14, padding: 18 }}>
        {q.offer != null && <>
          {/* The call-out goes to the driver, so it's shown with the offer, not next to DRIFT's fee. */}
          <Row label={(readExtras(q, q.offer).length ? (o.jobType === "driveway" || !o.jobType ? "Plow" : jtR.label) : "Your offer") + ((q.calloutFee ?? CALLOUT_FEE) > 0 ? " (with call-out)" : "")}
            value={`$${Number(q.offer) - readExtras(q, q.offer).reduce((s, x) => s + x.offer, 0) + Number(q.calloutFee ?? CALLOUT_FEE)}`} />
          {readExtras(q, q.offer).map((x) => <Row key={x.type} label={extraLabel(x)} value={`$${x.offer}`} />)}
          {(q.driftFee ?? DRIFT_FEE) > 0 && <Row label="DRIFT booking fee" value={`$${q.driftFee ?? DRIFT_FEE}`} />}
          {q.discount > 0 && (
            <Row label={promoRowLabel(q)} value={`−$${q.discount}`} />
          )}
          <div style={{ height: 1, background: C.line, margin: "8px 0" }} />
        </>}
        <Row label={q.offer != null ? "Total" : jtR.label} value={`$${q.riderTotal}`} big />
        <p style={{ font: `400 13px ${FB}`, color: C.mistDim, margin: "8px 0 0" }}>{isLive(state) ? (o.paymentStatus === "captured" ? "Charged to your card when the job was marked done"
          : o.paymentStatus === "failed" ? "We couldn't charge your card — we'll reach out" : "Receipt saved to History")
          : `Charged to ···${state.payment?.last4 || "4242"} when the job was marked done`}</p>
      </div>

      <div style={{ marginTop: 18, textAlign: "center" }}>
        <Eyebrow>{ratedBefore ? "Thanks for rating" : `Rate ${firstName}`}</Eyebrow>
        <div style={{ margin: "10px 0" }}><Stars v={ratedBefore || rating} size={34} onSet={ratedBefore ? undefined : setRating} /></div>
        {rating > 0 && !ratedBefore && (
          <textarea value={comment} onChange={(e) => setComment(e.target.value.slice(0, 500))} rows={3}
            placeholder={rating >= 4 ? "What did they do well? (optional)" : "What could have gone better? (optional)"}
            style={{ ...inp, resize: "none", margin: "4px 0 12px", font: `400 15px/1.4 ${FB}` }} />
        )}
        {isLive(state) && rating >= 4 && comment.trim().length >= 10 && (
          <label style={{ display: "flex", gap: 10, alignItems: "flex-start", textAlign: "left", margin: "0 2px 14px", cursor: "pointer" }}>
            <input type="checkbox" checked={publicOk} onChange={(e) => setPublicOk(e.target.checked)} style={{ marginTop: 3, width: 18, height: 18, accentColor: C.amber }} />
            <span style={{ font: `400 13.5px/1.4 ${FB}`, color: C.mist }}>OK to show this review on driftplowing.com with my first name and town</span>
          </label>
        )}
        {canTip && (
          <div style={{ margin: "14px 0 16px", padding: "16px 14px", borderRadius: 16, background: C.slate, border: `1px solid ${C.line}` }}>
            <div style={{ font: `600 16px ${FB}`, color: C.ice }}>Add a tip</div>
            <div style={{ font: `400 13.5px ${FB}`, color: C.mist, margin: "3px 0 12px" }}>100% goes to {firstName}. Uses the same card.</div>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: 8 }}>
              {[5, 10, 15].map(t => {
                const on = customTip === null && tip === t;
                return <button key={t} aria-pressed={on} disabled={busy} onClick={() => { setCustomTip(null); setTip(on ? 0 : t); setTipErr(""); }}
                  style={{ ...miniBtn, minHeight: 48, padding: 0, font: `600 16px ${FB}`, background: on ? C.amber : C.night2,
                    color: on ? C.onAmber : C.ice, border: `1px solid ${on ? C.amber : C.line}` }}>${t}</button>;
              })}
              <button aria-pressed={customTip !== null} disabled={busy} onClick={() => { setTip(0); setCustomTip(customTip === null ? "" : null); setTipErr(""); }}
                style={{ ...miniBtn, minHeight: 48, padding: 0, font: `600 15px ${FB}`, background: customTip !== null ? C.amber : C.night2,
                  color: customTip !== null ? C.onAmber : C.ice, border: `1px solid ${customTip !== null ? C.amber : C.line}` }}>Other</button>
            </div>
            {customTip !== null && (
              <div style={{ position: "relative", marginTop: 10 }}>
                <span style={{ position: "absolute", left: 14, top: "50%", transform: "translateY(-50%)", font: `600 17px ${FB}`, color: C.mist }}>$</span>
                <input autoFocus inputMode="numeric" aria-label="Tip amount in dollars" placeholder="Amount, up to $200" value={customTip} disabled={busy}
                  onChange={(e) => { const v = e.target.value.replace(/\D/g, "").slice(0, 3); const n = Math.min(200, Number(v || 0)); setCustomTip(v ? String(n) : ""); setTip(n); setTipErr(""); }}
                  style={{ ...inp, background: C.night2, minHeight: 48, paddingLeft: 30, font: `600 17px ${FB}` }} />
              </div>
            )}
          </div>
        )}
        {o.tip > 0 && <div style={{ font: `500 14px ${FB}`, color: C.mist, margin: "4px 0 14px" }}>You tipped ${o.tip}. Thank you!</div>}
        {canFav && (
          <button onClick={toggleFav} style={{ ...miniBtn, margin: "0 auto 12px", display: "inline-flex", alignItems: "center", gap: 6,
            color: fav ? C.onAmber : C.ice, background: fav ? C.amber : C.night2, border: fav ? "none" : `1px solid ${C.line}` }}>
            <Icon e="heart" s={15} /> {fav ? `${firstName === "your driver" ? "Driver" : firstName} is a favorite` : `Save ${firstName} as a favorite`}</button>
        )}
      </div>

      {isLive(state) && <NextPlowCard />}

      {tipErr && <div role="alert" style={{ marginTop: 16, padding: "12px 14px", borderRadius: 12, background: C.danger + "12", border: `1px solid ${C.danger}55`,
        font: `500 14px/1.4 ${FB}`, color: C.ice }}>{tipErr}</div>}
      <div style={{ marginTop: 20 }}>
        <Btn full onClick={finish} disabled={busy}>{busy ? (tip ? "Sending your tip…" : "Saving…") : tip ? `Done, tip $${tip}` : "Done"}</Btn>
      </div>
      {isLive(state) && o.jobId && (
        <button onClick={() => setReport(true)} style={{ display: "block", margin: "16px auto 0", background: "none", border: "none", cursor: "pointer",
          font: `500 14px ${FB}`, color: C.mist }}>Something wrong? <span style={{ color: C.amber, fontWeight: 600 }}>Report a problem</span></button>
      )}
      {report && <ReportJobSheet jobId={o.jobId} onClose={() => setReport(false)} />}
    </section>
  );
}

// ---- Site details: grade, hazards, shared drive (feeds pricing modifiers) --
function SiteDetails({ grade, setGrade, hazards, setHazards, shared, setShared }) {
  const toggleHaz = (h) => setHazards(hs => hs.includes(h) ? hs.filter(x => x !== h) : [...hs, h]);
  const gradeOpts = [
    { id: "flat", label: "Flat", icon: "▬" },
    { id: "moderate", label: "Moderate", icon: "◢" },
    { id: "steep", label: "Steep", icon: "◣" },
  ];
  return (
    <div>
      <Eyebrow color={C.amber}>Site details</Eyebrow>
      <p style={{ font: `500 13px ${FB}`, color: C.mist, margin: "6px 0 12px" }}>
        Duluth's hills and ice change the job. This keeps your price accurate and warns your driver.
      </p>

      {/* grade */}
      <div style={{ font: `600 12px ${FB}`, color: C.mist, marginBottom: 6 }}>Driveway grade</div>
      <div style={{ display: "flex", gap: 8, marginBottom: 16 }}>
        {gradeOpts.map(g => {
          const on = grade === g.id;
          return (
            <button key={g.id} onClick={() => setGrade(g.id)} style={{ flex: 1, cursor: "pointer", padding: "12px 8px",
              borderRadius: 12, background: on ? C.amber + "18" : C.slate, border: `1.5px solid ${on ? C.amber : C.line}` }}>
              <div style={{ fontSize: 18, color: on ? C.amber : C.mist }}>{g.icon}</div>
              <div style={{ font: `700 12px ${FB}`, color: on ? C.amber : C.ice, marginTop: 4 }}>{g.label}</div>
            </button>
          );
        })}
      </div>

      {/* hazards */}
      <div style={{ font: `600 12px ${FB}`, color: C.mist, marginBottom: 6 }}>Hazards on site <span style={{ color: C.mistDim }}>(tap all that apply)</span></div>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 16 }}>
        {Object.entries(MODIFIERS.hazards).map(([id, h]) => {
          const on = hazards.includes(id);
          return (
            <button key={id} onClick={() => toggleHaz(id)} style={{ cursor: "pointer", padding: "10px 13px", borderRadius: 20,
              background: on ? C.danger + "1E" : C.slate, border: `1.5px solid ${on ? C.danger : C.line}`,
              color: on ? C.danger : C.mist, font: `600 12px ${FB}`, display: "flex", alignItems: "center", gap: 6 }}>
              <span>{on ? <Icon e="warning" s={12} /> : "+"}</span>{h.label}
            </button>
          );
        })}
      </div>

      {/* shared drive */}
      <button onClick={() => setShared(!shared)} style={{ width: "100%", cursor: "pointer", textAlign: "left",
        display: "flex", justifyContent: "space-between", alignItems: "center", padding: 14, borderRadius: 12,
        background: C.slate, border: `1.5px solid ${shared ? C.push : C.line}` }}>
        <div><div style={{ font: `700 13px ${FB}`, color: C.ice }}>Shared driveway</div>
          <div style={{ font: `500 13px ${FB}`, color: C.mist, marginTop: 2 }}>Split cost with neighbors — 10% off</div></div>
        <Toggle on={shared} />
      </button>
    </div>
  );
}

// Set by the booking screen when a property still needs its one-time hazard check.
let editPropertyOnOpen = null;
// Set by the booking screen when they're mapping what to shovel; shovelReturn brings their choices back.
let editShovel = null, shovelReturn = null;

function RiderProperties({ onBackToBook }) {
  const { state, dispatch } = useStore();
  // Persist the auto-plow threshold to the active property (debounced) when it's on.
  useEffect(() => {
    if (!AUTO_PLOW_ON || !isLive(state) || !state.autoPlow || !state.activeProperty?.id) return;
    const t = setTimeout(() => { setAutoPlow(state.activeProperty.id, true, state.autoPlowThreshold).catch(() => {}); }, 600);
    return () => clearTimeout(t);
  }, [state.autoPlowThreshold, state.autoPlow, state.activeProperty?.id]);
  // Opened from "Mark hazards" on the booking screen → jump straight into that property's map.
  const [fromBooking] = useState(() => !!editPropertyOnOpen);
  const [shovelFor] = useState(() => { const s = editPropertyOnOpen ? editShovel : null; editShovel = null; return s; });
  const [editing, setEditing] = useState(() => {
    const p = editPropertyOnOpen && state.properties.find((x) => x.id === editPropertyOnOpen);
    editPropertyOnOpen = null;
    return p || null;
  }); // property being edited or "new"
  const [label, setLabel] = useState(""); const [addr, setAddr] = useState("");
  const [grade, setGrade] = useState(() => (editing && editing !== "new" ? editing.grade || "flat" : "flat"));
  const [hazards, setHazards] = useState(() => (editing && editing !== "new" ? editing.hazards || [] : []));
  const [shared, setShared] = useState(() => !!(editing && editing !== "new" && editing.shared));

  const startEdit = (p) => {
    setGrade(p.grade || "flat"); setHazards(p.hazards || []); setShared(!!p.shared);
    setEditing(p);
  };
  const startNew = () => { setLabel(""); setAddr(""); setGrade("flat"); setHazards([]); setShared(false); setEditing("new"); };

  if (editing) {
    const existing = editing === "new" ? null : { center: editing.center, features: editing.features, sqft: editing.sqft, address: editing.addr };
    return (
      <Fade k="edit"><section style={{ paddingTop: 18 }}>
        <button onClick={() => { setEditing(null); if (shovelFor && onBackToBook) onBackToBook(); }} style={{ ...miniBtn, marginBottom: 12 }}>‹ Back</button>
        <Eyebrow>{editing === "new" ? "New property" : "Edit property"}</Eyebrow>
        <h2 style={h2}>{shovelFor ? "What needs shoveling or snowblowing?" : "Set up the property"}</h2>
        {shovelFor && <p style={{ ...sub, marginBottom: 4 }}>Tap around each sidewalk, patio, porch or set of steps. You only do this once.</p>}
        {editing === "new" && (
          <div style={{ display: "grid", gap: 10, marginBottom: 16 }}>
            <input value={label} onChange={e => setLabel(e.target.value)} placeholder="Label (e.g. Home, Office)" style={inp} />
            <input value={addr} onChange={e => setAddr(e.target.value)} placeholder="Address" style={inp} />
          </div>
        )}

        {!shovelFor && <SiteDetails grade={grade} setGrade={setGrade} hazards={hazards} setHazards={setHazards} shared={shared} setShared={setShared} />}

        <div style={{ marginTop: 18 }}>
          {!shovelFor && <Eyebrow color={C.plow}>Map &amp; outline the property</Eyebrow>}
          <div style={{ height: 10 }} />
          <MapPropertyDesigner existing={existing} focus={shovelFor ? "shovel" : null} saveLabel={shovelFor ? "Save and see my price" : undefined}
            onQuote={(sqft) => quoteJob({ jobType: "driveway", sqft, property: { grade, hazards, shared } }).riderTotal}
            onShovelQuote={(sqft) => quoteJob({ jobType: "sidewalk", sqft }).riderTotal}
            onDone={(data) => {
              const details = { grade, hazards, shared };
              const base = { addr: data.address || addr || "Property", center: data.center,
                features: data.features, sqft: data.sqft, mapImg: data.mapImg,
                zones: data.zones || [], hazards: data.hazards || hazards || [] };
              if (editing === "new") {
                const p = { id: newPropertyId(), label: label || "Property", size: SIZES[1], ...base, ...details };
                dispatch({ type: "ADD_PROPERTY", p });
              } else {
                dispatch({ type: "UPDATE_PROPERTY", p: { ...editing, ...base, ...details } });
              }
              dispatch({ type: "TOAST", msg: "Property saved" });
              setEditing(null);
              if ((shovelFor || editing === "new") && (data.features || []).some(isShovel)) shovelReturn = shovelFor || { jobType: data.sqft > 0 ? "driveway" : "sidewalk" };
              if (fromBooking && onBackToBook) onBackToBook();
            }} />
        </div>
      </section></Fade>
    );
  }

  return (
    <Fade k="props"><section style={{ paddingTop: 18 }}>
      <Eyebrow>Your properties</Eyebrow>
      <h2 style={{ ...h2, marginBottom: 6 }}>Properties</h2>
      <p style={{ ...sub, marginBottom: S.lg }}>Set each up once. Every future job reuses the map and site details.</p>

      {state.properties.length === 0 ? (
        <EmptyState icon="map" title="No properties yet"
          body="Add your home or business, outline what needs clearing, and we'll price it instantly."
          action={<Btn onClick={startNew}>Add your first property</Btn>} />
      ) : (
        <div style={{ display: "grid", gap: 10, marginBottom: S.lg }}>
          {state.properties.map(p => {
            const isActive = state.activeProperty?.id === p.id;
            const pq = quoteProperty(p);
            return (
              <Card key={p.id} active={isActive} onClick={() => dispatch({ type: "SET_PROPERTY", p })}
                style={{ display: "flex", gap: 12, alignItems: "center", justifyContent: "space-between" }}>
                <div style={{ display: "flex", gap: 12, alignItems: "center", minWidth: 0 }}>
                  <PropertyThumb zones={p.zones} img={p.mapImg} />
                  <div style={{ minWidth: 0 }}>
                    <div style={{ display: "flex", alignItems: "center", gap: 7 }}>
                      <span style={{ font: `700 15px ${FB}` }}>{p.label}</span>
                      {isActive && <Chip color={C.amber} solid>Active</Chip>}
                    </div>
                    <div style={{ font: `500 13px ${FB}`, color: C.mist, marginTop: 3, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{p.addr}</div>
                    <div style={{ marginTop: 7, display: "flex", gap: 6, flexWrap: "wrap" }}>
                      <Chip color={C.plow}>{p.zones.filter(z => z.mode === "plow").length} plow</Chip>
                      <Chip color={C.push}>{p.zones.filter(z => z.mode === "push").length} push</Chip>
                      {p.grade && p.grade !== "flat" && <Chip color={C.amber}>{MODIFIERS.grade[p.grade].label}</Chip>}
                      {(p.hazards || []).length > 0 && <Chip color={C.danger}>{p.hazards.length} hazard{p.hazards.length > 1 ? "s" : ""}</Chip>}
                    </div>
                  </div>
                </div>
                <div style={{ textAlign: "right", flexShrink: 0 }}>
                  <div style={{ font: `400 12.5px ${FB}`, color: C.mistDim }}>Suggested</div>
                  <div style={{ font: `800 22px ${FD}`, textTransform: "uppercase", color: C.ice }}>${pq.suggested ?? pq.riderTotal}</div>
                  <button onClick={(ev) => { ev.stopPropagation(); startEdit(p); }}
                    style={{ ...miniBtn, minHeight: 32, fontSize: 12, marginTop: 7 }}>Edit</button>
                </div>
              </Card>
            );
          })}
        </div>
      )}

      {state.properties.length > 0 && <Btn full kind="dark" onClick={startNew}>+ Add a property</Btn>}

      {/* auto-plow — set a snow trigger once; when it snows that much we text you
          to send a plow with one tap (we never charge without your tap). */}
      {AUTO_PLOW_ON && <div style={{ marginTop: S.xl }}>
        <Eyebrow>Auto-plow</Eyebrow>
        <Card active={state.autoPlow} onClick={() => { const turningOn = !state.autoPlow; dispatch({ type: "AUTOPLOW", v: turningOn });
          if (isLive(state) && state.activeProperty?.id) setAutoPlow(state.activeProperty.id, turningOn, state.autoPlowThreshold).catch(() => {});
          dispatch({ type: "TOAST", msg: turningOn ? `Auto-plow on — we'll text you at ${state.autoPlowThreshold}"+ snow` : "Auto-plow off" }); }}
          style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginTop: 10, gap: 12 }}>
          <div style={{ display: "flex", gap: 12, alignItems: "center" }}>
            <div style={{ width: 40, height: 40, borderRadius: 12, background: state.autoPlow ? C.amber + "1E" : C.night2,
              display: "grid", placeItems: "center", fontSize: 19, flexShrink: 0 }}><Icon e="repeat" s={19} /></div>
            <div><div style={{ font: `700 14px ${FB}` }}>Auto-plow this winter</div>
              <div style={{ font: `500 13px ${FB}`, color: C.mist, marginTop: 2 }}>
                {state.autoPlow ? `We'll text you to send a plow at ${state.autoPlowThreshold}"+ · one tap, no charge until it's done` : "Set it once — when it snows this much, we text you to send a plow in one tap"}</div></div>
          </div>
          <Toggle on={state.autoPlow} />
        </Card>

        {state.autoPlow && (
          <div style={{ marginTop: 10, background: C.night2, border: `1px solid ${C.line}`, borderRadius: 14, padding: 15 }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", marginBottom: 6 }}>
              <span style={{ font: `600 12px ${FB}`, color: C.mist }}>Send a plow when snow reaches</span>
              <span style={{ font: `800 28px ${FD}`, textTransform: "uppercase", color: C.amber, lineHeight: 1 }}>{state.autoPlowThreshold}"</span>
            </div>
            <input type="range" min="1" max="12" step="1" value={state.autoPlowThreshold}
              onChange={e => dispatch({ type: "AUTOPLOW_THRESHOLD", inches: +e.target.value })}
              style={{ width: "100%", accentColor: C.amber }} />
            <div style={{ display: "flex", justifyContent: "space-between", font: `500 10px ${FB}`, color: C.mistDim, marginTop: 2 }}>
              <span>1" · every dusting</span><span>12" · big storms only</span>
            </div>

            {/* quick presets */}
            <div style={{ display: "flex", gap: 8, marginTop: 12 }}>
              {[2, 3, 4, 6].map(v => {
                const on = state.autoPlowThreshold === v;
                return (
                  <button key={v} onClick={() => dispatch({ type: "AUTOPLOW_THRESHOLD", inches: v })}
                    style={{ flex: 1, cursor: "pointer", padding: "9px 0", borderRadius: 10,
                      background: on ? C.amber + "18" : C.slate, border: `1.5px solid ${on ? C.amber : C.line}`,
                      color: on ? C.amber : C.mist, font: `700 13px ${FB}`, WebkitTapHighlightColor: "transparent" }}>{v}"</button>
                );
              })}
            </div>

            {/* forecast checked against the chosen trigger */}
            <div style={{ marginTop: 12, display: "flex", gap: 10, alignItems: "center", borderTop: `1px solid ${C.line}`, paddingTop: 12 }}>
              <span style={{ fontSize: 16 }}><Icon e="snow" s={16} /></span>
              <span style={{ font: `500 12px/1.45 ${FB}`, color: C.mist }}>
                Next storm: <b style={{ color: C.ice }}>{FORECAST.low}–{FORECAST.high}" {FORECAST.when}</b>.{" "}
                {FORECAST.high >= state.autoPlowThreshold
                  ? <b style={{ color: C.push }}>Meets your {state.autoPlowThreshold}" trigger — we'll text you to send a plow.</b>
                  : <span style={{ color: C.mistDim }}>Below your {state.autoPlowThreshold}" trigger — we'll sit this one out.</span>}
              </span>
            </div>

            <div style={{ marginTop: 10, font: `500 13px ${FB}`, color: C.mistDim, textAlign: "center" }}>
              No monthly fee · $0 when it doesn't snow · turn off anytime
            </div>
          </div>
        )}
      </div>}
    </section></Fade>
  );
}

export function Toggle({ on }) {
  return <div style={{ width: 50, height: 30, borderRadius: 20, flexShrink: 0,
    background: on ? C.amber : C.line,
    position: "relative", transition: `background .28s ${EASE}`,
    boxShadow: "none" }}>
    <div style={{ position: "absolute", top: 3, left: on ? 23 : 3, width: 24, height: 24, borderRadius: "50%",
      background: "#fff", transition: `left .28s ${EASE}`, boxShadow: "0 2px 5px rgba(0,0,0,.28)" }} /></div>;
}
const inp = { background: C.slate, border: `1px solid ${C.line}`, borderRadius: 10, padding: "12px 13px", color: C.ice, font: `500 14px ${FB}`, outline: "none", width: "100%" };

function RiderHistory() {
  const { state, dispatch } = useStore();
  const sched = state.scheduled;
  const [viewPhotos, setViewPhotos] = useState(null);
  const [reportJob, setReportJob] = useState(null);
  const [schedDetail, setSchedDetail] = useState(null); // open scheduled-plow detail + driver chat

  // demo: let user "activate" a scheduled job now to see the live flow
  const activateNow = (job) => {
    const o = {
      id: "o" + Date.now(), state: "requested", size: job.size, property: job.property,
      quote: job.quote, createdAt: Date.now(), driverPos: { x: state.driver.x, y: state.driver.y },
      eta: 9, timeline: [{ k: "requested", t: "now", label: "Scheduled job dispatched" }],
      photos: { before: [], after: [] },
    };
    dispatch({ type: "ACTIVATE_SCHEDULED", id: job.id, order: o });
    dispatch({ type: "TOAST", msg: "Dispatching your scheduled plow now" });
    autoMatch(dispatch, state, o);
  };

  const LIVE = isLive(state);
  // Real accounts: load the customer's own scheduled plows from the DB so they can
  // see whether a driver has claimed each one. Demo accounts use local state.
  const [liveSched, setLiveSched] = useState(null);
  useEffect(() => {
    if (!LIVE || !state.userId) return;
    let on = true;
    const load = () => myScheduledJobs(state.userId).then(({ data }) => { if (on) setLiveSched(data || []); }).catch(() => {});
    load();
    const iv = setInterval(load, 30000); // refresh so "claimed" flips without a reload
    return () => { on = false; clearInterval(iv); };
  }, [LIVE, state.userId]);
  const upcoming = LIVE ? (liveSched || []) : sched;
  const [tab, setTab] = useState(LIVE ? "upcoming" : "upcoming");
  const totalSpent = Math.round(state.history.reduce((s, h) => s + h.total, 0) * 100) / 100;
  const list = tab === "upcoming" ? upcoming : state.history;

  return (
    <Fade k="hist"><section style={{ paddingTop: 18 }}>
      <Eyebrow>Your plows</Eyebrow>
      <h2 style={{ ...h2, marginBottom: S.md }}>Trips</h2>

      {/* summary strip */}
      <div style={{ display: "flex", gap: 10, marginBottom: S.lg }}>
        {[
          { v: upcoming.length, l: "Upcoming", c: C.plow },
          { v: state.history.length, l: "Completed", c: C.push },
          { v: `$${totalSpent}`, l: "Total spent", c: C.amber },
        ].map((s, i) => (
          <div key={i} style={{ flex: 1, background: C.slate, border: `1px solid ${C.line}`, borderRadius: 14, padding: "13px 12px" }}>
            <div style={{ font: `800 26px ${FD}`, textTransform: "uppercase", color: s.c, lineHeight: 1 }}>{s.v}</div>
            <div style={{ font: `500 13px ${FB}`, color: C.mist, marginTop: 4 }}>{s.l}</div>
          </div>
        ))}
      </div>

      <Segmented value={tab} onChange={setTab}
        options={[{ id: "upcoming", label: `Upcoming${upcoming.length ? ` (${upcoming.length})` : ""}` }, { id: "past", label: "Past" }]} />
      <div style={{ height: S.lg }} />

      {/* UPCOMING */}
      {tab === "upcoming" && (
        upcoming.length === 0 ? (
          <EmptyState icon="calendar" title="Nothing scheduled"
            body="Book a plow ahead of the next storm and we'll dispatch automatically."
            note={LIVE ? undefined : `Next storm: 3–5" forecast Friday night`} />
        ) : (
          <div style={{ display: "grid", gap: 10 }}>
            {upcoming.map(job => {
              const jt = JOB_TYPES[job.jobType || "driveway"];
              // Driver status, shown right on the card so the customer can see
              // whether a driver has picked up their scheduled plow.
              const claimed = job.claimed, checkedIn = job.checkedIn;
              const driverFirst = job.driverName ? job.driverName.split(" ")[0] : null;
              const statusColor = checkedIn ? C.push : claimed ? C.plow : C.amber;
              const statusText = checkedIn ? `${driverFirst || "Your driver"} checked in — ready for your window`
                : claimed ? `${driverFirst || "A driver"} claimed it — on their route`
                : "Waiting for a driver to claim it";
              return (
                <Card key={job.id} style={{ borderColor: statusColor + "55" }}>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 10 }}>
                    <div style={{ display: "flex", gap: 12, alignItems: "center", minWidth: 0 }}>
                      <PropertyThumb zones={job.property?.zones} img={job.property?.mapImg} />
                      <div style={{ minWidth: 0 }}>
                        <div style={{ font: `700 15px ${FB}` }}>{LIVE ? fmtWindowLocal(job.scheduledFor) : job.label}</div>
                        <div style={{ font: `500 13px ${FB}`, color: C.mist, marginTop: 3, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{job.property?.addr}</div>
                        <div style={{ marginTop: 7, display: "flex", gap: 6 }}>
                          <Chip color={C.plow}><Icon e={jt.icon} s={13} /> {jt.label}</Chip>
                        </div>
                      </div>
                    </div>
                    <div style={{ textAlign: "right", flexShrink: 0 }}>
                      <div style={{ font: `800 24px ${FD}`, textTransform: "uppercase", color: C.ice }}>${job.quote.riderTotal}</div>
                    </div>
                  </div>
                  {LIVE ? (
                    // Real job: tap to see the driver and message them. Status pill shows
                    // claimed / checked-in at a glance.
                    <button onClick={() => setSchedDetail(job)} style={{ width: "100%", textAlign: "left", cursor: "pointer",
                      marginTop: S.md, display: "flex", alignItems: "center", gap: 8, WebkitTapHighlightColor: "transparent",
                      background: statusColor + "14", border: `1px solid ${statusColor}3a`, borderRadius: 12, padding: "11px 12px" }}>
                      <span style={{ width: 8, height: 8, borderRadius: "50%", background: statusColor, flexShrink: 0,
                        boxShadow: claimed ? `0 0 0 3px ${statusColor}22` : "none" }} />
                      <span style={{ font: `600 13px ${FB}`, color: C.ice, flex: 1 }}>{statusText}</span>
                      <span style={{ font: `600 12px ${FB}`, color: statusColor, display: "inline-flex", alignItems: "center", gap: 3, flexShrink: 0 }}>
                        {claimed ? "View & message" : "Details"} <Icon e="chevronright" s={14} /></span>
                    </button>
                  ) : (
                    <div style={{ display: "flex", gap: 9, marginTop: S.md }}>
                      <Btn sm full onClick={() => activateNow(job)}>Dispatch now</Btn>
                      <button onClick={() => { dispatch({ type: "CANCEL_SCHEDULED", id: job.id }); dispatch({ type: "TOAST", msg: "Booking cancelled" }); }}
                        style={{ ...miniBtn, minHeight: 40, color: C.danger, borderColor: C.danger + "44" }}>Cancel</button>
                    </div>
                  )}
                </Card>
              );
            })}
          </div>
        )
      )}

      {/* PAST */}
      {tab === "past" && (
        state.history.length === 0 ? (
          <EmptyState icon="receipt" title="No plows yet" body="Your completed jobs and before/after photos will show up here." />
        ) : (
          <div style={{ display: "grid", gap: 10 }}>
            {state.history.map(h => {
              const hasPhotos = h.photos && (h.photos.after?.length || h.photos.before?.length);
              return (
                <Card key={h.id} onClick={hasPhotos ? () => setViewPhotos(h) : undefined}
                  style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12 }}>
                  <div style={{ display: "flex", gap: 12, alignItems: "center", minWidth: 0 }}>
                    {hasPhotos ? <PhotoThumb photos={h.photos} />
                      : <div style={{ width: 46, height: 46, borderRadius: 12, background: C.night2,
                          border: `1px solid ${C.line}`, display: "grid", placeItems: "center", fontSize: 19, flexShrink: 0 }}><Icon e="snowflake" s={19} /></div>}
                    <div style={{ minWidth: 0 }}>
                      <div style={{ font: `700 15px ${FB}` }}>{h.jobType && JOB_TYPES[h.jobType] ? JOB_TYPES[h.jobType].label : `${h.size} plow`}</div>
                      <div style={{ font: `500 13px ${FB}`, color: C.mist, marginTop: 3 }}>{h.date} · {h.driver}</div>
                      <div style={{ display: "flex", alignItems: "center", gap: 8, marginTop: 5 }}>
                        {h.rating > 0 && <Stars v={h.rating} size={11} />}
                        {hasPhotos && <span style={{ font: `600 11px ${FB}`, color: C.plow }}><Icon e="camera" s={13} /> Before / after</span>}
                      </div>
                      {LIVE && within48h(h.completedAt) && (
                        <button onClick={(e) => { e.stopPropagation(); setReportJob(h.id); }} style={{ background: "none", border: "none", padding: 0, marginTop: 6,
                          cursor: "pointer", font: `600 12.5px ${FB}`, color: C.amber }}>Report a problem</button>
                      )}
                    </div>
                  </div>
                  <div style={{ textAlign: "right", flexShrink: 0 }}>
                    <div style={{ font: `800 24px ${FD}`, textTransform: "uppercase", color: C.ice }}>${h.total}</div>
                    {hasPhotos && <div style={{ font: `600 11px ${FB}`, color: C.mistDim, marginTop: 2 }}>View ›</div>}
                  </div>
                </Card>
              );
            })}
          </div>
        )
      )}

      {viewPhotos && <PhotoViewer job={viewPhotos} onClose={() => setViewPhotos(null)} />}
      {reportJob && <ReportJobSheet jobId={reportJob} onClose={() => setReportJob(null)} />}
      {schedDetail && <ScheduledDetailSheet job={schedDetail} onClose={() => setSchedDetail(null)} />}
    </section></Fade>
  );
}

// Customer's detail view for a scheduled plow: who the driver is (once claimed),
// the window, and a message thread to send gate codes, changes, or updates.
function ScheduledDetailSheet({ job, onClose }) {
  const { state } = useStore();
  const d = job.driver || { name: "Your driver", rating: null, jobs: 0, truck: "" };
  const first = job.driver?.name ? job.driver.name.split(" ")[0] : null;
  const claimed = job.claimed, checkedIn = job.checkedIn;
  const statusColor = checkedIn ? C.push : claimed ? C.plow : C.amber;
  return (
    <Sheet onClose={onClose}>
      <Eyebrow>Scheduled {thing(job.jobType)}</Eyebrow>
      <h2 style={{ ...H(26), margin: "8px 0 2px" }}>{fmtWindowLocal(job.scheduledFor)}</h2>
      <p style={{ ...sub, marginBottom: 14 }}>{job.property?.addr || job.property?.label || "Your property"} · ${job.quote?.riderTotal} · charged only after it's done</p>

      {/* driver */}
      {claimed ? (
        <DriverCard d={d} status={checkedIn ? "Checked in for your window" : `Claimed your ${thing(job.jobType)}`} tone={statusColor} style={{ marginBottom: 14 }} />
      ) : (
        <div style={{ padding: "14px 16px", borderRadius: 16, background: C.amber + "14", border: `1px solid ${C.amber}3a`, marginBottom: 14 }}>
          <div style={{ font: `600 14px ${FB}`, color: C.ice }}>Waiting for a driver to claim it</div>
          <div style={{ font: `400 12.5px/1.4 ${FB}`, color: C.mistDim, marginTop: 3 }}>
            Drivers claim scheduled jobs ahead of time. As soon as one does, you'll see them here and can message them.</div>
        </div>
      )}

      {/* message thread — only once there's a driver to talk to. JobChat renders its
          own "Message X" header + input. */}
      {claimed && job.jobId ? (
        <>
          <div style={{ font: `400 12.5px/1.4 ${FB}`, color: C.mistDim, margin: "0 2px 2px" }}>
            Send gate codes, access notes, or any changes — {first || "your driver"} gets it before your window.</div>
          <JobChat jobId={job.jobId} senderId={state.userId} peerName={first || "your driver"} seed={[]} />
        </>
      ) : null}
    </Sheet>
  );
}

// ---- Help & support: account-menu hub (report a bad job / safety issue) ----
function HelpSupportSheet({ onClose }) {
  const { state } = useStore();
  const [mode, setMode] = useState(null);        // null | "problem" | "safety"
  const [pickJob, setPickJob] = useState(false);
  const [reportJob, setReportJob] = useState(null);
  const [bug, setBug] = useState(false);
  // Reportable jobs: finished within 48h (same window the server enforces).
  const jobs = (state.history || []).filter((h) => within48h(h.completedAt));
  // Everything else (driver cancelled, nobody came, still waiting) can be reported in words.
  const [others, setOthers] = useState([]);
  const [message, setMessage] = useState(null);   // { job } — write to DRIFT
  useEffect(() => { let on = true; myUnfinishedBookings(state.userId).then((r) => on && setOthers(r)).catch(() => {}); return () => { on = false; }; }, [state.userId]);
  const OTHER = { cancelled: "Cancelled", expired: "No driver came", requested: "Looking for a driver", scheduled: "Scheduled", accepted: "Driver on the way", enroute: "Driver on the way", plowing: "Working now" };

  if (message) return <ReportBugSheet job={message.job} urgent={mode === "safety"} onClose={() => setMessage(null)} onDone={onClose} />;
  if (bug) return <ReportBugSheet onClose={() => setBug(false)} onDone={onClose} />;

  if (reportJob) return <ReportJobSheet jobId={reportJob} mode={mode} onClose={(sent) => { setReportJob(null); if (sent) onClose(); }} />;

  if (pickJob) {
    return (
      <Sheet onClose={() => { setPickJob(false); setMode(null); }}>
        <h3 style={{ ...H(24), margin: "0 0 4px" }}>Which plow?</h3>
        <p style={{ ...sub, margin: "0 0 14px" }}>Pick the job you want to report. It doesn't have to be finished.</p>
        {(
          <div style={{ display: "grid", gap: 8 }}>
            {jobs.map((h) => (
              <button key={h.id} onClick={() => setReportJob(h.id)} style={{ ...miniBtn, minHeight: 60, justifyContent: "space-between", padding: "0 14px",
                background: C.night2, border: `1px solid ${C.line}`, textAlign: "left" }}>
                <span style={{ minWidth: 0 }}>
                  <span style={{ display: "block", font: `600 15px ${FB}`, color: C.ice }}>{h.jobType && JOB_TYPES[h.jobType] ? JOB_TYPES[h.jobType].label : `${h.size} plow`}</span>
                  <span style={{ display: "block", font: `500 13px ${FB}`, color: C.mist, marginTop: 2 }}>{h.date} · {h.driver}</span>
                </span>
                <Icon e="chevronright" s={16} color={C.mistDim} />
              </button>
            ))}
            {others.map((j) => (
              <button key={j.jobId} onClick={() => setMessage({ job: j })} style={{ ...miniBtn, minHeight: 60, justifyContent: "space-between", padding: "0 14px",
                background: C.night2, border: `1px solid ${C.line}`, textAlign: "left" }}>
                <span style={{ minWidth: 0 }}>
                  <span style={{ display: "block", font: `600 15px ${FB}`, color: C.ice }}>{JOB_TYPES[j.jobType]?.label || "Plow"}{j.scheduledFor ? ` · ${fmtWindowLocal(j.scheduledFor)}` : ""}</span>
                  <span style={{ display: "block", font: `500 13px ${FB}`, color: C.mist, marginTop: 2 }}>{OTHER[j.status] || "Booking"} · {j.property?.addr || "Your property"}</span>
                </span>
                <Icon e="chevronright" s={16} color={C.mistDim} />
              </button>
            ))}
            <button onClick={() => setMessage({ job: null })} style={{ ...miniBtn, minHeight: 52, justifyContent: "space-between", padding: "0 14px",
              background: C.night2, border: `1px solid ${C.line}`, textAlign: "left" }}>
              <span style={{ font: `600 15px ${FB}`, color: C.ice }}>Something else</span>
              <Icon e="chevronright" s={16} color={C.mistDim} />
            </button>
          </div>
        )}
        <Btn full kind="ghost" onClick={() => { setPickJob(false); setMode(null); }} style={{ marginTop: 14 }}>Back</Btn>
      </Sheet>
    );
  }

  const start = (m) => { setMode(m); setPickJob(true); };
  return (
    <Sheet onClose={onClose}>
      <h3 style={{ ...H(24), margin: "0 0 4px" }}>Help & support</h3>
      <p style={{ ...sub, margin: "0 0 16px" }}>Tell us what's going on and we'll make it right.</p>
      <div style={{ display: "grid", gap: 10 }}>
        <button onClick={() => start("problem")} style={{ display: "flex", gap: 13, alignItems: "center", textAlign: "left",
          padding: "15px 16px", borderRadius: 16, cursor: "pointer", background: C.night2, border: `1px solid ${C.line}` }}>
          <div style={{ width: 42, height: 42, borderRadius: 12, background: C.amber + "1E", color: C.amber, display: "grid", placeItems: "center", flexShrink: 0 }}>
            <Icon e="flag" s={20} /></div>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ font: `700 15.5px ${FB}`, color: C.ice }}>Problem with a job</div>
            <div style={{ font: `500 13px/1.4 ${FB}`, color: C.mist, marginTop: 2 }}>Driver cancelled, nobody came, spots missed, damage.</div>
          </div>
          <Icon e="chevronright" s={16} color={C.mistDim} />
        </button>
        <button onClick={() => start("safety")} style={{ display: "flex", gap: 13, alignItems: "center", textAlign: "left",
          padding: "15px 16px", borderRadius: 16, cursor: "pointer", background: C.danger + "0E", border: `1px solid ${C.danger}44` }}>
          <div style={{ width: 42, height: 42, borderRadius: 12, background: C.danger + "1E", color: C.danger, display: "grid", placeItems: "center", flexShrink: 0 }}>
            <Icon e="warning" s={20} /></div>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ font: `700 15.5px ${FB}`, color: C.ice }}>Report a safety issue</div>
            <div style={{ font: `500 13px/1.4 ${FB}`, color: C.mist, marginTop: 2 }}>Felt unsafe, property damaged, reckless driving — flagged urgent to DRIFT.</div>
          </div>
          <Icon e="chevronright" s={16} color={C.mistDim} />
        </button>
        <button onClick={() => setBug(true)} style={{ display: "flex", gap: 13, alignItems: "center", textAlign: "left",
          padding: "15px 16px", borderRadius: 16, cursor: "pointer", background: C.night2, border: `1px solid ${C.line}` }}>
          <div style={{ width: 42, height: 42, borderRadius: 12, background: C.push + "1E", color: C.push, display: "grid", placeItems: "center", flexShrink: 0 }}>
            <Icon e="cone" s={20} /></div>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ font: `700 15.5px ${FB}`, color: C.ice }}>Report a bug</div>
            <div style={{ font: `500 13px/1.4 ${FB}`, color: C.mist, marginTop: 2 }}>Something in the app broke, looks wrong, or won't work — tell us what happened.</div>
          </div>
          <Icon e="chevronright" s={16} color={C.mistDim} />
        </button>
      </div>
      <p style={{ font: `400 12.5px/1.5 ${FB}`, color: C.mistDim, textAlign: "center", margin: "16px 6px 0" }}>
        Anything else? Email <a href="mailto:driftplowing@gmail.com" style={{ color: C.amber }}>driftplowing@gmail.com</a>.</p>
    </Sheet>
  );
}

// ---- Report a bug: free-text, writes to app_errors (kind: user_report) ----
function ReportBugSheet({ onClose, onDone, job, urgent }) {
  const { state } = useStore();
  const aboutJob = job !== undefined;   // opened from "Problem with a job" / "Safety issue"
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const submit = async () => {
    if (busy || text.trim().length < 3) return;
    setBusy(true);
    // Signed in: through the server, so it reaches the owner with your name on it.
    const words = `${urgent ? "SAFETY: " : ""}${text.trim()}`;
    let ok = false;
    if (state.userId) { try { await messageDrift(words, { jobId: job?.jobId, context: aboutJob ? "problem with a job" : "bug report" }); ok = true; } catch { /* fall through */ } }
    if (!ok) ok = await reportBug(job?.jobId ? `${words} (job ${job.jobId})` : words, "help-sheet");
    setBusy(false);
    if (ok) { setSent(true); setTimeout(() => onDone(), 1400); }
    else { setSent("err"); }
  };
  if (sent === true) return (
    <Sheet onClose={onDone}>
      <div style={{ textAlign: "center", padding: "20px 8px 8px" }}>
        <div style={{ width: 56, height: 56, borderRadius: 16, background: C.good + "1E", color: C.good,
          display: "grid", placeItems: "center", margin: "0 auto 14px" }}><Icon e="check" s={28} /></div>
        <h3 style={{ ...H(22), margin: "0 0 6px" }}>Got it — thank you</h3>
        <p style={{ ...sub, margin: 0 }}>DRIFT has your message. If it's urgent, email driftplowing@gmail.com too.</p>
      </div>
    </Sheet>
  );
  return (
    <Sheet onClose={onClose}>
      <h3 style={{ ...H(24), margin: "0 0 4px" }}>{aboutJob ? "What happened?" : "Report a bug"}</h3>
      <p style={{ ...sub, margin: "0 0 14px" }}>{aboutJob ? (job ? `About your ${job.scheduledFor ? fmtWindowLocal(job.scheduledFor) + " " : ""}booking at ${job.property?.addr || "your property"}. This goes straight to DRIFT.` : "This goes straight to DRIFT.") : `What happened? The more specific, the faster we can fix it — what you tapped, what you expected, what you saw instead.`}</p>
      <textarea value={text} onChange={(e) => setText(e.target.value)} autoFocus rows={5}
        placeholder={aboutJob ? "e.g. My driver cancelled right before my window" : "e.g. I tried to book a plow and the Pay button did nothing / the map wouldn't load my address / I got logged out…"}
        style={{ width: "100%", boxSizing: "border-box", resize: "vertical", padding: "13px 14px", borderRadius: 14,
          background: C.night2, border: `1px solid ${C.line}`, color: C.ice, font: `500 15px/1.5 ${FB}`, outline: "none" }} />
      {sent === "err" && <p style={{ font: `600 13px ${FB}`, color: C.danger, margin: "10px 2px 0" }}>
        Couldn't send that — check your connection and try again, or email driftplowing@gmail.com.</p>}
      <Btn full onClick={submit} disabled={busy || text.trim().length < 3} style={{ marginTop: 14 }}>
        {busy ? "Sending…" : "Send report"}</Btn>
      <p style={{ font: `400 12px/1.5 ${FB}`, color: C.mistDim, textAlign: "center", margin: "12px 6px 0" }}>
        We can see what screen you're on and your account, so you don't need to include that.</p>
    </Sheet>
  );
}

// reusable empty state
function EmptyState({ icon, title, body, note, action }) {
  return (
    <div style={{ textAlign: "center", padding: `${S.xxl}px ${S.xl}px`, background: C.slate,
      border: `1px dashed ${C.line}`, borderRadius: 18 }}>
      <div style={{ fontSize: 34, marginBottom: S.md, opacity: .9 }}><Icon e={icon} s={34} /></div>
      <div style={{ font: `700 16px ${FB}`, color: C.ice, marginBottom: 6 }}>{title}</div>
      <div style={{ font: `500 13px/1.5 ${FB}`, color: C.mist, maxWidth: 260, margin: "0 auto" }}>{body}</div>
      {note && <div style={{ marginTop: S.md, display: "inline-flex", alignItems: "center", gap: 7,
        background: C.night2, border: `1px solid ${C.line}`, borderRadius: 20, padding: "7px 13px",
        font: `600 11px ${FB}`, color: C.mist }}><Icon e="snow" s={12} /> {note}</div>}
      {action && <div style={{ marginTop: S.lg }}>{action}</div>}
    </div>
  );
}

// reusable error state — same shape as EmptyState, with a retry
function ErrorState({ title = "Something went wrong", body = "We couldn't load this. Check your connection and try again.", onRetry, retryLabel = "Try again" }) {
  return (
    <div style={{ textAlign: "center", padding: `${S.xxl}px ${S.xl}px`, background: C.slate,
      border: `1px solid ${C.danger}44`, borderRadius: 18 }}>
      <div style={{ width: 48, height: 48, borderRadius: 14, margin: "0 auto", display: "grid", placeItems: "center",
        background: C.danger + "16", color: C.danger }}><Icon e="warning" s={24} /></div>
      <div style={{ font: `700 16px ${FB}`, color: C.ice, margin: "14px 0 6px" }}>{title}</div>
      <div style={{ font: `500 13px/1.5 ${FB}`, color: C.mist, maxWidth: 260, margin: "0 auto" }}>{body}</div>
      {onRetry && <div style={{ marginTop: S.lg }}><Btn kind="dark" onClick={onRetry} style={{ padding: "0 22px" }}><Icon e="repeat" s={15} /> {retryLabel}</Btn></div>}
    </div>
  );
}

// tiny before/after thumbnail stack
function PhotoThumb({ photos }) {
  const img = (photos.after?.[0] || photos.before?.[0]);
  return (
    <div style={{ width: 46, height: 46, borderRadius: 10, overflow: "hidden", border: `1px solid ${C.line}`,
      background: img?.bg || C.slate, position: "relative", flexShrink: 0 }}>
      {img && <FauxPhoto seed={img.seed} phase={img.phase} path={img.path} />}
      <div style={{ position: "absolute", bottom: 2, right: 2, background: "rgba(0,0,0,.6)", borderRadius: 4,
        padding: "1px 4px", font: `700 8px ${FB}`, color: "#fff" }}>{(photos.after?.length || 0) + (photos.before?.length || 0)}</div>
    </div>
  );
}

// a generated "photo" — a snowy vs cleared driveway gradient, deterministic by seed
function RealPhoto({ path, style }) {
  const [url, setUrl] = useState(null);
  useEffect(() => {
    const mine = localPhotoUrl(path);          // taken on this phone: show it now, uploaded or not
    if (mine) { setUrl(mine); return; }
    let on = true; signedUrl("job-photos", path).then((u) => on && setUrl(u)); return () => { on = false; };
  }, [path]);
  return url
    ? <img src={url} alt="" style={{ width: "100%", height: "100%", objectFit: "cover", display: "block", ...style }} />
    : <div style={{ width: "100%", height: "100%", background: C.slate, ...style }} />;
}

function FauxPhoto({ seed = 1, phase = "after", style, path }) {
  if (path) return <RealPhoto path={path} style={style} />;
  const snowy = phase === "before";
  return (
    <div style={{ width: "100%", height: "100%", position: "relative", overflow: "hidden",
      background: snowy
        ? "linear-gradient(160deg,#c9d6e5 0%,#e8eef5 45%,#dbe4ee 100%)"
        : "linear-gradient(160deg,#3a3f47 0%,#4b5058 50%,#33383f 100%)", ...style }}>
      {/* driveway */}
      <div style={{ position: "absolute", left: "30%", top: "18%", width: "40%", height: "72%",
        background: snowy ? "linear-gradient(#eef3f9,#dde6f0)" : "linear-gradient(#2b2f35,#23262b)",
        borderRadius: "3px 3px 0 0", transform: "perspective(60px) rotateX(6deg)" }} />
      {/* snow flecks on 'before' */}
      {snowy && [...Array(8)].map((_, i) => (
        <div key={i} style={{ position: "absolute", width: 3, height: 3, borderRadius: "50%", background: "#fff",
          left: `${(seed * 13 + i * 29) % 90 + 3}%`, top: `${(seed * 7 + i * 37) % 80 + 8}%`, opacity: .8 }} />
      ))}
      {/* piles at edges on 'after' */}
      {!snowy && <>
        <div style={{ position: "absolute", left: "22%", top: "20%", width: "8%", height: "70%", background: "#dfe8f2", opacity: .85, borderRadius: 4 }} />
        <div style={{ position: "absolute", right: "22%", top: "20%", width: "8%", height: "70%", background: "#dfe8f2", opacity: .85, borderRadius: 4 }} />
      </>}
    </div>
  );
}

// Animated "done" check: the ring pops, then the tick draws itself.
function DoneCheck({ size = 68, color }) {
  const c = color || C.push;
  return (
    <div style={{ width: size, height: size, margin: "0 auto", borderRadius: "50%", display: "grid", placeItems: "center",
      background: c + "1F", border: `2px solid ${c}`, animation: "ring .45s cubic-bezier(.2,.9,.3,1.2) both" }}>
      <svg width={size * .46} height={size * .46} viewBox="0 0 24 24" fill="none" stroke={c} strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
        <path d="M4.5 12.5l5 5 10-11" strokeDasharray="30" strokeDashoffset="30" style={{ animation: "draw .45s .3s ease-out forwards" }} />
      </svg>
    </div>
  );
}

// Drag-to-compare before/after photo (the moment people screenshot and share).
function BeforeAfter({ before, after, height }) {
  const [x, setX] = useState(50);
  const ref = useRef(null), drag = useRef(false);
  const move = (e) => {
    const r = ref.current?.getBoundingClientRect(); if (!r) return;
    setX(Math.min(97, Math.max(3, ((e.clientX - r.left) / r.width) * 100)));
  };
  return (
    <div ref={ref} role="slider" aria-label="Drag to compare before and after" aria-valuenow={Math.round(x)} tabIndex={0}
      onKeyDown={(e) => { if (e.key === "ArrowLeft") setX((v) => Math.max(3, v - 5)); if (e.key === "ArrowRight") setX((v) => Math.min(97, v + 5)); }}
      onPointerDown={(e) => { drag.current = true; e.currentTarget.setPointerCapture?.(e.pointerId); move(e); }}
      onPointerMove={(e) => drag.current && move(e)} onPointerUp={() => { drag.current = false; }} onPointerCancel={() => { drag.current = false; }}
      style={{ position: "relative", width: "100%", height: height || undefined, aspectRatio: height ? undefined : "1.25", borderRadius: 18,
        overflow: "hidden", border: `1px solid ${C.line}`, touchAction: "pan-y", cursor: "ew-resize", userSelect: "none", background: C.slate }}>
      <div style={{ position: "absolute", inset: 0 }}><FauxPhoto seed={after?.seed || 3} phase="after" path={after?.path} /></div>
      <div style={{ position: "absolute", inset: 0, clipPath: `inset(0 ${100 - x}% 0 0)` }}>
        <FauxPhoto seed={before?.seed || 3} phase="before" path={before?.path} /></div>
      <div style={{ position: "absolute", top: 0, bottom: 0, left: `${x}%`, width: 2, marginLeft: -1, background: "#fff", boxShadow: "0 0 10px rgba(0,0,0,.4)" }} />
      <div style={{ position: "absolute", top: "50%", left: `${x}%`, width: 38, height: 38, margin: "-19px 0 0 -19px", borderRadius: "50%",
        background: "#fff", color: "#14161A", display: "grid", placeItems: "center", boxShadow: "0 4px 14px rgba(0,0,0,.35)" }}>
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round"><path d="M9 6l-6 6 6 6M15 6l6 6-6 6" /></svg>
      </div>
      {[["BEFORE", 10, "left"], ["AFTER", 10, "right"]].map(([t, o, side]) => (
        <div key={t} style={{ position: "absolute", top: 10, [side]: o, background: "rgba(0,0,0,.55)", borderRadius: 7,
          padding: "4px 9px", font: `700 10.5px ${FM}`, letterSpacing: ".08em", color: "#fff" }}>{t}</div>
      ))}
    </div>
  );
}

// full-screen before/after viewer with a wipe slider
function PhotoViewer({ job, onClose }) {
  const before = job.photos?.before?.[0] || { seed: 3, phase: "before" };
  const after = job.photos?.after?.[0] || { seed: 3, phase: "after" };
  const [wipe, setWipe] = useState(50);
  return (
    <div onClick={onClose} style={{ position: "fixed", inset: 0, background: C.scrim, zIndex: 50,
      display: "flex", alignItems: "center", justifyContent: "center", padding: 20 }}>
      <div onClick={e => e.stopPropagation()} style={{ width: "100%", maxWidth: 400 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 12 }}>
          <div style={{ ...H(20), color: C.ice }}>Before & after</div>
          <button onClick={onClose} style={{ ...miniBtn, padding: "7px 12px" }}>Close</button>
        </div>
        <BeforeAfter before={before} after={after} />
        <p style={{ font: `500 13px ${FB}`, color: C.mist, textAlign: "center", marginTop: 10 }}>
          Drag to compare · {job.driver} · {job.date}
        </p>
      </div>
    </div>
  );
}

// ---- iOS-style grouped list (Settings / Account screens) -------------------
export function ListGroup({ children, style }) {
  return <div style={{ background: C.slate, border: `1px solid ${C.line}`, borderRadius: 16, overflow: "hidden", ...style }}>{children}</div>;
}
export function ListRow({ icon, tint, title, sub, right, onClick, last }) {
  const Tag = onClick ? "button" : "div";
  return (
    <Tag onClick={onClick} style={{ width: "100%", display: "flex", alignItems: "center", gap: 12, padding: "13px 14px",
      background: "transparent", border: "none", borderBottom: last ? "none" : `1px solid ${C.lineSoft}`,
      cursor: onClick ? "pointer" : "default", textAlign: "left", WebkitTapHighlightColor: "transparent" }}>
      <span style={{ width: 32, height: 32, borderRadius: 9, background: (tint || C.mist) + "1F", color: tint || C.mist,
        display: "grid", placeItems: "center", flexShrink: 0 }}><Icon e={icon} s={17} /></span>
      <span style={{ flex: 1, minWidth: 0 }}>
        <span style={{ display: "block", font: `600 15px ${FB}`, color: C.ice }}>{title}</span>
        {sub && <span style={{ display: "block", font: `400 13px ${FB}`, color: C.mist, marginTop: 1 }}>{sub}</span>}
      </span>
      {right}
      {onClick && <span style={{ color: C.mistDim, display: "flex" }}><Icon e="chevronright" s={16} /></span>}
    </Tag>
  );
}

// Appearance: Auto follows the phone; Light is easier to read outside in bright snow.
function AppearancePicker() {
  const [mode, setMode] = useState(getThemeMode());
  const opts = [["auto", "Auto", "auto"], ["light", "Light", "sun"], ["dark", "Dark", "moon"]];
  return (
    <ListGroup style={{ padding: 14 }}>
      <div style={{ font: `600 15px ${FB}`, color: C.ice }}>Appearance</div>
      <div style={{ font: `400 13px/1.4 ${FB}`, color: C.mist, marginTop: 2 }}>
        Light is easier to read outside in bright snow. Auto follows your phone.</div>
      <div role="radiogroup" aria-label="Appearance" style={{ display: "flex", background: C.night2, borderRadius: 11, padding: 3, marginTop: 12 }}>
        {opts.map(([id, label, ic]) => {
          const on = mode === id;
          return (
            <button key={id} role="radio" aria-checked={on} onClick={() => { setMode(id); applyTheme(id); }}
              style={{ flex: 1, minHeight: 38, border: "none", borderRadius: 9, cursor: "pointer",
                display: "flex", alignItems: "center", justifyContent: "center", gap: 6,
                font: `600 13px ${FB}`, color: on ? C.ice : C.mist, background: on ? C.slate2 : "transparent",
                boxShadow: on ? E.low : "none", WebkitTapHighlightColor: "transparent" }}>
              <Icon e={ic} s={15} />{label}</button>
          );
        })}
      </div>
    </ListGroup>
  );
}

// ---- Account settings: profile + saved cards ------------------------------
function ProfileSheet({ onClose, driver, intro }) {
  const { state, dispatch } = useStore();
  const [name, setName] = useState(driver ? (state.driver.name || state.profile.name || "") : (state.profile.name || ""));
  const [phone, setPhone] = useState(state.profile.phone || "");
  const [truck, setTruck] = useState(state.driver.truck || "");
  const [tools, setTools] = useState(state.driver.tools || []);
  const hand = driver && isHandCrew(state.driver.tools); // snowblower / shovel only
  const [busy, setBusy] = useState(false);
  const [rigPhoto, setRigPhoto] = useState(state.driver.rigPhoto || null);
  const [rigUrl, setRigUrl] = useState(null);
  const [rigBusy, setRigBusy] = useState(false);
  const rigInput = useRef(null);
  useEffect(() => { if (rigPhoto && isLive(state)) signedUrl("driver-rigs", rigPhoto).then(setRigUrl).catch(() => {}); }, [rigPhoto]);
  const pickRig = async (e) => {
    const f = e.target.files?.[0]; if (!f) return;
    setRigBusy(true);
    try {
      const path = await uploadRigPhoto(state.userId, f);
      setRigPhoto(path);
      dispatch({ type: "DRIVER_PATCH", patch: { rigPhoto: path } });
      dispatch({ type: "TOAST", msg: "Photo updated — customers will see it when you're on the way" });
    } catch (err) { dispatch({ type: "TOAST", msg: `Couldn't upload — ${err.message}` }); }
    setRigBusy(false);
    if (rigInput.current) rigInput.current.value = "";
  };
  const save = async () => {
    // A number on file can be changed, not erased. (The intro hides the box once we have one.)
    if (!(intro && state.profile.phone) && !okPhone(phone)) { dispatch({ type: "TOAST", msg: "Enter your 10-digit phone number" }); return; }
    setBusy(true);
    const patch = { name: name.trim(), phone: phone.trim(), ...(driver ? { truck: hand ? handLabel(tools) : truck.trim(), tools } : {}) };
    if (isLive(state)) {
      const { error } = await updateMyProfile(state.userId, patch);
      if (error) { setBusy(false); dispatch({ type: "TOAST", msg: `Couldn't save — ${error.message}` }); return; }
    }
    dispatch({ type: "SET_PROFILE", patch: { name: patch.name, phone: patch.phone } });
    if (driver) dispatch({ type: "UPDATE_DRIVER", patch: { name: patch.name, truck: patch.truck, tools } });
    dispatch({ type: "TOAST", msg: "Saved" });
    onClose();
  };
  const input = { width: "100%", background: C.slate, border: `1px solid ${C.line}`, borderRadius: 12, padding: "13px 14px",
    color: C.ice, font: `500 16px ${FB}`, outline: "none" };
  const label = { font: `600 13px ${FB}`, color: C.mist, margin: "14px 0 6px", display: "block" };
  return (
    <Sheet onClose={onClose}>
      <h3 style={{ ...H(24), margin: "0 0 4px" }}>{intro ? "Set up your profile" : driver ? "Profile and equipment" : "Your profile"}</h3>
      {intro && <p style={{ ...sub, margin: "0 0 14px" }}>Customers see this when you take their job, so they know who's pulling in. Takes a minute.</p>}
      {driver && isLive(state) && (
        <div style={{ margin: "12px 0 4px" }}>
          <div style={{ font: `600 13px ${FB}`, color: C.mist, marginBottom: 7 }}>What customers see</div>
          <div style={{ display: "flex", gap: 13, alignItems: "center", padding: 12, borderRadius: 16, background: C.slate, border: `1px solid ${C.line}` }}>
            {rigUrl ? <img src={rigUrl} alt="Your photo" style={{ width: 92, height: 70, borderRadius: 12, objectFit: "cover", flexShrink: 0 }} />
              : <button onClick={() => rigInput.current?.click()} disabled={rigBusy} style={{ width: 92, height: 76, borderRadius: 12, flexShrink: 0, background: C.amber + "14", border: `1.5px dashed ${C.amber}`, color: C.amber,
                  cursor: "pointer", display: "grid", placeItems: "center", alignContent: "center", gap: 4, font: `600 12.5px ${FB}` }}><Icon e="camera" s={22} />{rigBusy ? "Uploading…" : "Add photo"}</button>}
            <div style={{ minWidth: 0 }}>
              <div style={{ font: `700 17px/1.2 ${FB}`, color: C.ice, overflowWrap: "anywhere" }}>{name.trim() || "Your name"}</div>
              <div style={{ font: `400 13.5px/1.4 ${FB}`, color: C.mist, marginTop: 3 }}>{hand ? handLabel(tools) : truck.trim() || "Your truck and plow"}</div>
              <div style={{ font: `400 13px ${FB}`, color: C.mist, marginTop: 3 }}>{state.driver.reviews > 0 && state.driver.rating ? `★ ${state.driver.rating} (${state.driver.reviews})` : "No ratings yet"}</div>
            </div>
          </div>
        </div>
      )}
      <label style={label}>Name</label>
      <input value={name} onChange={(e) => setName(e.target.value)} style={input} autoComplete="name" />
      {/* The first-time "what customers see" prompt skips private details once we have a phone number. */}
      {!(intro && state.profile.phone) && <>
        <label style={label}>Phone{driver ? " · private" : ""}</label>
        <input value={phone} onChange={(e) => setPhone(typePhone(e.target.value))} style={input} inputMode="tel" autoComplete="tel-national" aria-label="Phone" placeholder="(218) 555-0123" />
        {driver && <p style={{ font: `400 12.5px/1.4 ${FB}`, color: C.mistDim, margin: "6px 0 0" }}>{PHONE_PRIVATE}</p>}
        <label style={label}>Email{driver ? " · private" : ""}</label>
        <div style={{ ...input, color: C.mist }}>{state.profile.email || "—"}</div>
      </>}
      {driver && <>
        {!hand && <><label style={label}>Truck</label>
        <input value={truck} onChange={(e) => setTruck(e.target.value)} style={input} placeholder="F-350 · 9ft V-Plow" /></>}
        <label style={label}>{hand ? "Photo of you" : "Photo of you or your rig"}</label>
        <p style={{ font: `400 12.5px/1.4 ${FB}`, color: C.mistDim, margin: "0 0 8px" }}>Customers see this when you're on the way — it helps them know {hand ? "it's you" : "which truck is theirs"}. Optional.</p>
        {isLive(state) ? (
          <div style={{ display: "flex", gap: 12, alignItems: "center" }}>
            <div style={{ width: 72, height: 72, borderRadius: 14, overflow: "hidden", flexShrink: 0,
              background: C.night2, border: `1px solid ${C.line}`, display: "grid", placeItems: "center" }}>
              {rigUrl ? <img src={rigUrl} alt="Your rig" style={{ width: "100%", height: "100%", objectFit: "cover" }} />
                : <Icon e="truck" s={26} color={C.mistDim} />}
            </div>
            <div style={{ flex: 1 }}>
              <input ref={rigInput} type="file" accept="image/*" onChange={pickRig} style={{ display: "none" }} />
              <button onClick={() => rigInput.current?.click()} disabled={rigBusy}
                style={{ ...miniBtn, minHeight: 44, padding: "0 16px", display: "inline-flex", alignItems: "center", gap: 8, fontSize: 14 }}>
                <Icon e="camera" s={16} /> {rigBusy ? "Uploading…" : rigPhoto ? "Change photo" : "Add a photo"}</button>
            </div>
          </div>
        ) : (
          <div style={{ ...input, color: C.mist, fontSize: 13 }}>Photo upload turns on once the app is live.</div>
        )}
        <label style={label}>Equipment</label>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          {(hand ? HAND_OPTIONS : TOOL_OPTIONS).map((t) => { const on = tools.includes(t.id); return (
            <button key={t.id} onClick={() => setTools((ts) => on ? ts.filter((x) => x !== t.id) : [...ts, t.id])}
              style={{ display: "flex", alignItems: "center", gap: 6, padding: "10px 13px", borderRadius: 20, cursor: "pointer",
                background: on ? C.push + "18" : C.slate, border: `1px solid ${on ? C.push : C.line}`,
                font: `600 13px ${FB}`, color: on ? C.push : C.mist }}>
              <Icon e={t.icon} s={15} />{t.label}{on && <Icon e="check" s={13} />}</button>); })}
        </div>
        <p style={{ font: `400 13px ${FB}`, color: C.mistDim, margin: "8px 0 0" }}>You'll only see jobs your equipment can do.</p>
        {hand && <button onClick={() => { onClose(); dispatch({ type: "ADD_PLOW", v: true }); }} style={{ ...miniBtn, width: "100%", minHeight: 44, marginTop: 12 }}>
          <Icon e="plowtruck" s={16} /> Got a plow truck? Add it</button>}
      </>}
      <div style={{ marginTop: 18 }}>
        <Btn full onClick={save} disabled={busy || !name.trim() || (driver && !tools.length)}>{busy ? "Saving…" : intro ? "Save my profile" : "Save"}</Btn>
        {intro && <Btn full kind="ghost" onClick={onClose} style={{ marginTop: 8 }}>Do it later</Btn>}
      </div>
    </Sheet>
  );
}

// Snow alerts: on for everyone by default; the phone has to allow notifications.
function SnowAlertsRow({ on, onInstall }) {
  const { state, dispatch } = useStore();
  const auth = useAuth();
  const [phoneOn, setPhoneOn] = useState(null);
  useEffect(() => { pushEnabled().then(setPhoneOn).catch(() => setPhoneOn(false)); }, []);
  const active = on && phoneOn;
  const tap = async () => {
    try {
      if (active) {                               // turn off
        await setSnowAlerts(state.userId, false); auth.refreshProfile();
        dispatch({ type: "TOAST", msg: "Snow alerts off" }); return;
      }
      if (isIOS() && !isStandalone()) { onInstall(); return; }   // iPhone needs the home-screen app first
      await enablePush(state.userId); setPhoneOn(true);
      if (!on) { await setSnowAlerts(state.userId, true); auth.refreshProfile(); }
      dispatch({ type: "TOAST", msg: earnNotify(state) ? "Alerts on — 10% off your next plow is saved" : "Snow alerts on — we'll give you a heads-up before storms" });
    } catch (e) { dispatch({ type: "TOAST", msg: e.message }); }
  };
  return <ListRow icon="snowflake" tint={C.plow} title={active ? "Snow alerts on" : "Turn on snow alerts"}
    sub={active ? "A heads-up before storms · tap to turn off" : "Get a heads-up before a storm hits"} onClick={tap} />;
}

// Customer's favorite drivers (they get the first 2 minutes on every offer).
function FavoritesSheet({ onClose }) {
  const { state, dispatch } = useStore();
  const [list, setList] = useState(null);
  useEffect(() => { listFavorites(state.userId).then(setList); }, [state.userId]);
  const remove = async (id) => {
    await removeFavorite(state.userId, id);
    setList((l) => l.filter((x) => x.id !== id));
    dispatch({ type: "TOAST", msg: "Removed from favorites" });
  };
  return (
    <Sheet onClose={onClose}>
      <h3 style={{ ...H(24), color: C.ice, margin: "0 0 4px" }}>Favorite drivers</h3>
      <p style={{ font: `400 14px/1.45 ${FB}`, color: C.mist, margin: "0 0 14px" }}>
        When you book, your favorites who are online get your offer first, for 2 minutes, before anyone else sees it.</p>
      {list === null ? <div style={{ font: `500 13px ${FB}`, color: C.mist }}>Loading…</div>
        : list.length === 0 ? <div style={{ font: `500 14px/1.45 ${FB}`, color: C.mist, padding: "8px 0 4px" }}>
            None yet. After a job, tap <b style={{ color: C.ice }}>Save as a favorite</b> on your receipt.</div>
        : <div style={{ display: "grid", gap: 10 }}>
          {list.map((f) => (
            <div key={f.id} style={{ display: "flex", alignItems: "center", gap: 12, background: C.slate, border: `1px solid ${C.line}`, borderRadius: 14, padding: "10px 12px" }}>
              <Avatar name={f.name} size={40} />
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ font: `600 15px ${FB}`, color: C.ice }}>{f.name}</div>
                <div style={{ font: `400 13px ${FB}`, color: C.mist }}>{f.rating ? `★ ${f.rating} (${f.reviews})` : "New driver"}{f.truck ? ` · ${f.truck}` : ""}</div>
              </div>
              <button onClick={() => remove(f.id)} style={{ ...miniBtn, color: C.danger }}>Remove</button>
            </div>
          ))}
        </div>}
    </Sheet>
  );
}

// Account → every plow that's still going: what's happening, open it, or cancel it.
function ActivePlows({ onTab }) {
  const { state, dispatch } = useStore();
  const [res, setRes] = useState(null);
  const [failed, setFailed] = useState(false);
  const [ask, setAsk] = useState(null);           // plow being cancelled
  const [charge, setCharge] = useState(null);     // server says the driver is already there
  const [busy, setBusy] = useState(false);
  const load = () => myActivePlows(state.userId).then((r) => { if (r.error) setFailed(true); else { setFailed(false); setRes(r); } }).catch(() => setFailed(true));
  useEffect(() => {
    load(); const iv = setInterval(load, 15000);
    return () => clearInterval(iv);
  }, [state.userId]);
  const rows = res?.data || [];
  const name = (j) => j.driver?.name?.split(" ")[0] || "Your driver";
  const status = (j) => j.paymentStatus === "pending" ? ["Not sent yet — needs your card", C.amber]
    : j.state === "requested" ? ["Looking for a driver · stays open until you cancel", C.amber]
    : j.state === "scheduled" ? (j.checkedInAt ? [`${name(j)} is confirmed`, C.push] : j.driverId ? [`${name(j)} claimed it`, C.plow] : ["Waiting for a driver to claim it", C.amber])
    : j.state === "plowing" ? [`${name(j)} is ${isPlow(j.jobType) ? "plowing" : "working"} now`, C.push] : j.arrivedAt ? [`${name(j)} is at your property`, C.push] : [`${name(j)} is on the way`, C.push];
  const open = (j) => { steppedAway.delete(awayKey(j)); dispatch({ type: "SET_ORDER", order: j }); onTab("home"); };
  const close = () => { setAsk(null); setCharge(null); };
  const cancel = async () => {
    const j = ask; setBusy(true);
    try {
      let charged = false;
      if (j.paymentStatus === "not_required") { const { error } = await cancelJob(j.jobId); if (error) throw new Error(error.message); }
      else charged = !!(await cancelJobPaid(j.jobId, "cancelled", !!charge))?.charged;
      if (state.order?.jobId === j.jobId) dispatch({ type: "CLEAR_ORDER" });
      dispatch({ type: "TOAST", msg: charged ? `Cancelled — $${j.quote?.riderTotal} charged for the driver's trip` : "Booking cancelled — you weren't charged" });
      close();
    } catch (e) {
      if (/already at your property/i.test(e.message)) setCharge(e.message);
      else { close(); dispatch({ type: "TOAST", msg: `Couldn't cancel — ${e.message}` }); }
    }
    setBusy(false); load();
  };
  return (
    <div style={{ marginBottom: 18 }}>
      <Eyebrow>Your active bookings</Eyebrow>
      <div style={{ display: "grid", gap: 10, marginTop: 10 }}>
        {!res && !failed && <Skeleton h={84} r={16} />}
        {failed && !res && <ErrorState title="Can't load your bookings" body="Check your signal and try again." onRetry={load} retryLabel="Retry" />}
        {rows.map((j) => {
          const [text, color] = status(j);
          return (
            <div key={j.jobId} style={{ background: C.slate, border: `1px solid ${color}55`, borderRadius: 16, padding: 14 }}>
              <div style={{ display: "flex", justifyContent: "space-between", gap: 12 }}>
                <div style={{ minWidth: 0 }}>
                  <div style={{ font: `600 15px ${FB}`, color: C.ice }}>{text}</div>
                  <div style={{ font: `600 13px ${FB}`, color: C.mist, marginTop: 4 }}>{JOB_TYPES[j.jobType]?.label || "Plowing"}</div>
                  <div style={{ font: `400 13px/1.4 ${FB}`, color: C.mist, marginTop: 4 }}>{j.scheduledFor ? `${fmtWindowLocal(j.scheduledFor)} · ` : ""}{j.property?.addr || "Your property"}</div>
                </div>
                <div style={{ font: `800 24px/1 ${FD}`, color: C.ice }}>${j.quote?.riderTotal}</div>
              </div>
              <div style={{ display: "flex", gap: 8, marginTop: 12 }}>
                <Btn sm onClick={() => open(j)} style={{ flex: 1 }}>{j.paymentStatus === "pending" ? "Finish booking" : j.state === "scheduled" || j.state === "requested" ? "View" : "Track"}</Btn>
                {j.state !== "plowing" && <Btn sm kind="danger" onClick={() => setAsk(j)} style={{ flex: 1 }}>Cancel</Btn>}
              </div>
            </div>
          );
        })}
        {res && !rows.length && (
          <div style={{ background: C.slate, border: `1px solid ${C.line}`, borderRadius: 16, padding: 14 }}>
            <div style={{ font: `600 15px ${FB}`, color: C.ice }}>{res.expired ? "No driver took your last request" : "No active bookings"}</div>
            <div style={{ font: `400 13px/1.45 ${FB}`, color: C.mist, margin: "4px 0 12px" }}>{res.expired
              ? "It ran out of time and you weren't charged. You can send it again, and a higher offer can help." : "When you book one, you can check on it or cancel it here."}</div>
            <Btn sm full onClick={() => onTab("home")}>{res.expired ? "Request again" : "Book a plow"}</Btn>
          </div>
        )}
      </div>
      {ask && (
        <Sheet onClose={close}>
          <h3 style={{ ...H(24), margin: "0 0 6px" }}>Cancel this booking?</h3>
          <p style={{ ...sub, marginBottom: 14 }}>{charge
            || (["accepted", "enroute"].includes(ask.state) ? "Your driver is on the way. You won't be charged unless they've already arrived."
              : ask.state === "scheduled" && ask.driverId && ask.scheduledFor - Date.now() < 3 * 3600e3 ? "Your driver may have planned their route around you. You won't be charged."
              : "You won't be charged, and any hold on your card is released.")}</p>
          <Btn full kind="danger" onClick={cancel} disabled={busy}>{busy ? "Cancelling…" : charge ? `Cancel and pay $${ask.quote?.riderTotal}` : "Yes, cancel it"}</Btn>
          <div style={{ height: 8 }} />
          <Btn full kind="dark" onClick={close}>Keep my booking</Btn>
        </Sheet>
      )}
    </div>
  );
}

function RiderAccount({ onReferral, onTab }) {
  const { state, dispatch } = useStore();
  const auth = useAuth();
  const p = state.profile, pay = state.payment;
  const ref = state.riderReferral;
  const [legalOpen, setLegalOpen] = useState(false);
  const [editOpen, setEditOpen] = useState(false);
  const [installOpen, setInstallOpen] = useState(false);
  // Real accounts: Stripe keeps the card and shows it (with Remove) in the card box
  // when booking, so there's no separate card screen here.
  const realCards = isLive(state) && STRIPE_ENABLED;
  const [favsOpen, setFavsOpen] = useState(false);
  const snowOn = auth?.profile?.snow_alerts !== false;
  const guestAcct = supabaseEnabled && !state.userId;   // mapped a driveway, no account yet
  const [acctOpen, setAcctOpen] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  return (
    <Fade k="acct"><section style={{ paddingTop: 10, paddingBottom: 28 }}>
      {guestAcct && (
        <div style={{ background: C.slate, border: `1px solid ${C.amber}55`, borderRadius: 18, padding: 18, marginBottom: 18 }}>
          <div style={{ ...H(20), color: C.ice }}>Save your driveway</div>
          <p style={{ font: `400 14.5px/1.45 ${FB}`, color: C.mist, margin: "6px 0 14px" }}>Make a free account to book, get updates and keep your map.</p>
          <Btn full onClick={() => setAcctOpen(true)}>Create account or sign in</Btn>
        </div>
      )}
      {acctOpen && guestAcct && <CheckoutAccount booking={false} onClose={() => setAcctOpen(false)} />}
      {!guestAcct && <button onClick={() => setEditOpen(true)} style={{ display: "flex", gap: 14, alignItems: "center", marginBottom: 22, width: "100%",
        background: "none", border: "none", padding: 0, cursor: "pointer", textAlign: "left" }}>
        <Avatar name={p.name || "You"} size={58} />
        <div style={{ minWidth: 0, flex: 1 }}>
          <div style={{ ...H(24), color: C.ice }}>{p.name || "Your account"}</div>
          <div style={{ font: `400 13px ${FB}`, color: C.mist, marginTop: 2 }}>{[p.phone, p.email].filter(Boolean).join(" · ") || "Add your contact info"}</div>
          <div style={{ font: `600 13px ${FB}`, color: C.amber, marginTop: 4 }}>Edit profile</div>
        </div>
      </button>}

      {isLive(state) && !guestAcct && <ActivePlows onTab={onTab} />}

      <ListGroup>
        <ListRow icon="map" tint={C.plow} title="Your properties" sub={state.properties.length ? state.properties.map((x) => x.addr || x.label).join(" · ") : "Add your driveway"}
          onClick={() => onTab("props")} />
        {!realCards && !guestAcct && <ListRow icon="card" tint={C.plow} title={pay ? `${pay.brand} ···${pay.last4}` : "Add a card"}
          sub="Charged only after a job is done" />}
        {!isStandalone() && <ListRow icon="download" tint={C.plow} title="Add DRIFT to your Home Screen" sub="Opens like an app, one tap away"
          onClick={async () => { if (canPromptInstall()) await promptInstall(); else setInstallOpen(true); }} />}
        {isLive(state) && <SnowAlertsRow on={snowOn} onInstall={() => setInstallOpen(true)} />}
        {isLive(state) && <ListRow icon="heart" tint={C.amber} title="Favorite drivers" sub="They get first dibs on your offers"
          onClick={() => setFavsOpen(true)} />}
        {!supabaseEnabled && <ListRow icon="gift" tint={C.amber} title={`Invite neighbors · $${ref.reward} each`}
          sub={ref.credit > 0 ? `$${ref.credit} earned · ${ref.invited} invited` : `You both get $${ref.reward}`} onClick={onReferral} />}
        <ListRow icon="lifebuoy" tint={C.push} title="Help & support" sub="Report a problem with a job or the app" last
          onClick={() => setHelpOpen(true)} />
      </ListGroup>

      <div style={{ height: 14 }} />
      <AppearancePicker />

      <div style={{ height: 14 }} />
      <ListGroup>
        <ListRow icon="plowtruck" tint={C.amber} title="Earn with DRIFT" sub="Have a plow, snowblower or shovel?"
          onClick={() => dispatch({ type: "ROLE", role: "driver" })} />
        <ListRow icon="doc" tint={C.mist} title="Legal" sub="Terms, release, and what you agreed to"
          onClick={() => setLegalOpen(true)} last />
      </ListGroup>
      {legalOpen && <LegalHub onClose={() => setLegalOpen(false)}
        acceptance={[state.legal?.customer, state.legal?.driver].filter(Boolean)} />}
      {editOpen && <ProfileSheet onClose={() => setEditOpen(false)} />}
      {installOpen && <InstallSheet onClose={() => setInstallOpen(false)} />}
      {helpOpen && <HelpSupportSheet onClose={() => setHelpOpen(false)} />}
      {favsOpen && <FavoritesSheet onClose={() => setFavsOpen(false)} />}

      {auth?.isConfigured && auth?.session && (
        <button onClick={async () => { await auth.signOut(); dispatch({ type: "SIGNED_OUT" }); }}
          style={{ width: "100%", marginTop: 14, background: C.slate, border: `1px solid ${C.line}`, borderRadius: 14,
            color: C.danger, font: `600 15px ${FB}`, cursor: "pointer", padding: 14 }}>Sign out</button>
      )}
      {auth?.isConfigured && auth?.session && <DeleteAccount auth={auth} />}
      {!supabaseEnabled && (
        <button onClick={() => dispatch({ type: "RESET" })}
          style={{ display: "flex", alignItems: "center", gap: 6, margin: "18px auto 0", background: "none", border: "none",
            color: C.mistDim, font: `500 13px ${FB}`, cursor: "pointer", padding: 8 }}>
          <Icon e="undo" s={13} /> Reset demo</button>
      )}
    </section></Fade>
  );
}

// ---- Shared referral card (code, copy, share targets, progress) -----------
function ReferralHero({ code, reward, subtitle, accent = C.amber }) {
  const { dispatch } = useStore();
  const origin = typeof window !== "undefined" ? window.location.origin : "https://driftplowing.com";
  const link = code ? `${origin}/?ref=${encodeURIComponent(code)}` : origin;
  const msg = `I use DRIFT to get my driveway plowed in Duluth — use my link and we both get 15% off. ${link}`;
  const toClipboard = async (text, label) => {
    try { await navigator.clipboard.writeText(text); dispatch({ type: "TOAST", msg: `${label} copied` }); }
    catch { dispatch({ type: "TOAST", msg: text }); }   // fallback: show it so they can copy manually
  };
  const share = async (kind) => {
    if (kind === "code") return toClipboard(code, `Code ${code}`);
    if (kind === "link") {
      if (navigator.share) { try { await navigator.share({ title: "DRIFT", text: msg, url: link }); return; } catch { /* cancelled */ } }
      return toClipboard(link, "Link");
    }
    if (kind === "chat") { window.location.href = `sms:?&body=${encodeURIComponent(msg)}`; return; }
    if (kind === "mail") { window.location.href = `mailto:?subject=${encodeURIComponent("Get your driveway plowed with DRIFT")}&body=${encodeURIComponent(msg)}`; return; }
  };
  return (
    <div style={{ borderRadius: 16, padding: 20, position: "relative", overflow: "hidden",
      background: C.slate, border: `1px solid ${accent}55` }}>
      <div style={{ position: "absolute", top: -40, right: -30, fontSize: 130, opacity: .08 }}><Icon e="gift" s={130} /></div>
      <div style={{ font: `700 13px ${FB}`, color: accent, letterSpacing: ".01em" }}>Your code</div>
      <div style={{ display: "flex", alignItems: "center", gap: 10, margin: "8px 0 14px" }}>
        <div style={{ font: `800 31px ${FD}`, textTransform: "uppercase", letterSpacing: ".04em", color: C.ice }}>{code || "—"}</div>
        <button onClick={() => share("code")} style={{ ...miniBtn, padding: "6px 10px", borderColor: accent + "66" }}>Copy</button>
      </div>
      <p style={{ font: `500 13px ${FB}`, color: C.mist, margin: "0 0 16px", maxWidth: 300 }}>{subtitle}</p>
      <div style={{ display: "flex", gap: 8 }}>
        {[["chat", "Text", "chat"], ["mail", "Email", "mail"], ["link", "Share link", "link"]].map(([ic, lbl, kind]) => (
          <button key={lbl} onClick={() => share(kind)}
            style={{ flex: 1, ...miniBtn, padding: "11px 8px", display: "flex", flexDirection: "column", gap: 4, alignItems: "center" }}>
            <span style={{ fontSize: 17 }}><Icon e={ic} s={17} /></span><span style={{ font: `600 11px ${FB}` }}>{lbl}</span>
          </button>
        ))}
      </div>
    </div>
  );
}

function RiderReferral({ onBack }) {
  const { state, dispatch } = useStore();
  const demo = state.riderReferral;
  const LIVE = isLive(state);
  const [live, setLive] = useState(null);
  useEffect(() => { if (LIVE && state.userId) loadReferral(state.userId).then((r) => r && setLive(r)); }, [LIVE, state.userId]);
  // Real data when we have it, demo otherwise.
  const code = live?.code || demo.code;
  const invited = live ? live.invited : demo.invited;
  const earned = live ? live.earned : 0;       // unredeemed rewards available now
  const reward = demo.reward;                   // 15% off, shown as "$15" style

  return (
    <Fade k="rref"><section style={{ paddingTop: 18 }}>
      <button onClick={onBack} style={{ ...miniBtn, marginBottom: 14 }}>‹ Account</button>
      <Eyebrow>Referrals</Eyebrow>
      <h2 style={h2}>Give 15%, get 15%</h2>

      {/* reward ready banner */}
      {earned > 0 && (
        <div style={{ display: "flex", gap: 11, alignItems: "center", background: C.good + "12", border: `1px solid ${C.good}55`,
          borderRadius: 14, padding: "13px 15px", marginBottom: 14 }}>
          <Icon e="gift" s={20} color={C.good} />
          <div style={{ font: `600 14.5px/1.4 ${FB}`, color: C.ice }}>
            You've got {earned > 1 ? `${earned} rewards` : "a reward"} ready — 15% off your next plow, applied automatically at checkout.</div>
        </div>
      )}

      {/* stats */}
      <div style={{ display: "flex", gap: 10, marginBottom: 14 }}>
        <div style={{ flex: 1, background: C.slate, border: `1px solid ${C.line}`, borderRadius: 12, padding: 14 }}>
          <div style={{ font: `800 28px ${FD}`, textTransform: "uppercase", color: earned > 0 ? C.good : C.amber }}>{earned}</div>
          <div style={{ font: `500 13px ${FB}`, color: C.mist }}>Rewards ready</div>
        </div>
        <div style={{ flex: 1, background: C.slate, border: `1px solid ${C.line}`, borderRadius: 12, padding: 14 }}>
          <div style={{ font: `800 28px ${FD}`, textTransform: "uppercase", color: C.ice }}>{invited}</div>
          <div style={{ font: `500 13px ${FB}`, color: C.mist }}>Neighbors joined</div>
        </div>
      </div>

      <ReferralHero code={code} reward={reward}
        subtitle={`Share your code. When a neighbor books their first plow, you both get 15% off — them on that plow, you on your next.`} />

      {/* how it works */}
      <div style={{ marginTop: 18 }}>
        <Eyebrow color={C.mist}>How it works</Eyebrow>
        <div style={{ marginTop: 10, display: "grid", gap: 8 }}>
          {[["1", "Share your code", "Text or email it to a neighbor."],
            ["2", "They book a plow", "Your code takes 15% off their first job."],
            ["3", "You get 15% off", "Your reward unlocks when their plow is done — used automatically on your next plow."]].map(([n, t, d]) => (
            <div key={n} style={{ display: "flex", gap: 12, alignItems: "flex-start", background: C.slate,
              border: `1px solid ${C.line}`, borderRadius: 12, padding: 13 }}>
              <div style={{ width: 22, height: 22, borderRadius: "50%", background: C.amber, color: C.onAmber,
                display: "grid", placeItems: "center", font: `800 12px ${FB}`, flexShrink: 0 }}>{n}</div>
              <div><div style={{ font: `700 13px ${FB}` }}>{t}</div>
                <div style={{ font: `500 13px ${FB}`, color: C.mist, marginTop: 2 }}>{d}</div></div>
            </div>
          ))}
        </div>
      </div>

      {/* activity (demo detail only; live mode shows the counts above) */}
      {!live && demo.activity.length > 0 && (
        <div style={{ marginTop: 18 }}>
          <Eyebrow color={C.mist}>Your invites</Eyebrow>
          <div style={{ marginTop: 10, display: "grid", gap: 8 }}>
            {demo.activity.map((x, i) => (
              <div key={i} style={{ display: "flex", justifyContent: "space-between", alignItems: "center",
                background: C.slate, border: `1px solid ${C.line}`, borderRadius: 12, padding: 13 }}>
                <div style={{ display: "flex", gap: 10, alignItems: "center" }}>
                  <span style={{ fontSize: 17 }}>{x.status === "first-plow" ? <Icon e="checkfill" s={17} /> : <Icon e="hourglass" s={17} />}</span>
                  <div><div style={{ font: `700 13px ${FB}` }}>{x.name}</div>
                    <div style={{ font: `500 13px ${FB}`, color: C.mist }}>
                      {x.status === "first-plow" ? "Booked first plow" : "Joined — waiting on first plow"}</div></div>
                </div>
                {x.amt > 0 && <Chip color={C.good}>+${x.amt}</Chip>}
              </div>
            ))}
          </div>
        </div>
      )}
    </section></Fade>
  );
}
// ============================================================
// DRIVER APP
// ============================================================
// ============================================================
// DRIVER ONBOARDING — finish setup before you can go online
// ============================================================
const TOOL_OPTIONS = [
  { id: "Plow truck", icon: "plowtruck", label: "Plow truck", note: "Driveways" },
  { id: "Snowblower", icon: "broom", label: "Snowblower", note: "Sidewalks, walks" },
  { id: "Snowblower / shovel", icon: "car", label: "Shovel kit", note: "Car dig-outs" },
  { id: "Roadside kit", icon: "battery", label: "Roadside kit", note: "Jump-starts" },
];

// ---- Driver documents (license, registration) — stored privately ----------
export const HAND_OPTIONS = [
  { id: HAND_TOOLS[0], icon: "broom", label: "Snowblower" },
  { id: HAND_TOOLS[1], icon: "broom", label: "Shovel" },
];
const DOC_LABELS = { license: "Driver's license", registration: "Vehicle registration", insurance: "Insurance card (optional)" };
export function DocUpload({ kind, label, hint, onDone, status }) {
  const { state, dispatch } = useStore();
  const ref = useRef(null);
  const [st, setSt] = useState(status || null); // null | uploading | done
  const pick = async (e) => {
    const f = e.target.files?.[0]; e.target.value = "";
    if (!f) return;
    setSt("uploading");
    try { await uploadDriverDoc(state.userId, kind, f); setSt("done"); onDone && onDone(); dispatch({ type: "TOAST", msg: `${label} uploaded` }); }
    catch (err) { setSt(status || null); dispatch({ type: "TOAST", msg: `Upload failed — ${err.message}` }); }
  };
  const done = st === "done" || st === "approved" || st === "pending";
  const bad = st === "rejected";
  return (
    <button onClick={() => st !== "uploading" && ref.current?.click()} style={{ width: "100%", display: "flex", alignItems: "center", gap: 12,
      padding: 14, borderRadius: 14, minHeight: TAP, cursor: "pointer", textAlign: "left",
      background: done ? C.push + "12" : C.slate, border: `1px solid ${bad ? C.danger + "88" : done ? C.push + "55" : C.line}`,
      WebkitTapHighlightColor: "transparent" }}>
      <input ref={ref} type="file" accept="image/*,application/pdf" onChange={pick} style={{ display: "none" }} />
      <div style={{ width: 38, height: 38, borderRadius: 11, flexShrink: 0, display: "grid", placeItems: "center",
        background: done ? C.push + "26" : C.night2, color: bad ? C.danger : done ? C.push : C.mist }}>
        {st === "uploading" ? <span style={{ width: 16, height: 16, borderRadius: "50%", border: `2px solid ${C.line}`, borderTopColor: C.amber, animation: "spin .7s linear infinite" }} />
          : <Icon e={done ? "check" : "doc"} s={16} />}</div>
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ font: `600 14px ${FB}`, color: C.ice }}>{label}</div>
        <div style={{ font: `400 13px ${FB}`, color: bad ? C.danger : C.mist, marginTop: 2 }}>
          {st === "uploading" ? "Uploading…" : st === "approved" ? "Approved" : bad ? "Needs a new photo — tap to replace" : done ? "Uploaded · tap to replace" : hint}</div>
      </div>
      {!done && st !== "uploading" && <span style={{ font: `600 13px ${FB}`, color: C.amber }}>Upload</span>}
    </button>
  );
}

function DriverDocsCard() {
  const { state } = useStore();
  const [docs, setDocs] = useState(null);
  const hand = isHandCrew(state.driver.tools);
  const load = () => myDriverDocs(state.userId).then(setDocs);
  const uploaded = () => { load(); if (hand) crewSignup().catch(() => {}); }; // tells DRIFT there's a license to check
  useEffect(() => { load(); }, []);
  const latest = (k) => docs?.find((d) => d.kind === k);
  return (
    <Card style={{ marginBottom: 14 }}>
      <Eyebrow>Documents</Eyebrow>
      <p style={{ font: `400 13px/1.45 ${FB}`, color: C.mistDim, margin: "6px 0 10px" }}>
        Stored privately. Only you and DRIFT can see them — never customers.</p>
      {!docs ? <Skeleton h={56} r={14} /> : (
        <div style={{ display: "grid", gap: 8 }}>
          {(hand ? ["license"] : ["license", "registration", "insurance"]).map((k) => {
            const d = latest(k);
            return <DocUpload key={k + (d?.id || "")} kind={k} label={DOC_LABELS[k]} status={d?.status}
              hint={k === "insurance" ? "Optional" : hand ? "Required to take jobs" : "Required to drive"} onDone={uploaded} />;
          })}
          {docs.filter((d) => d.status === "rejected" && d.note).slice(0, 1).map((d) => (
            <p key={d.id} style={{ font: `500 13px ${FB}`, color: C.danger, margin: 0 }}>Note from DRIFT: {d.note}</p>))}
        </div>
      )}
    </Card>
  );
}

const INSURANCE_NOTE = (
  <div style={{ display: "flex", gap: 10, alignItems: "flex-start", padding: "12px 13px", borderRadius: 14, background: C.slate, border: `1px solid ${C.line}` }}>
    <span style={{ color: C.plow, display: "flex", marginTop: 1 }}><Icon e="shield" s={17} /></span>
    <div style={{ font: `400 13px/1.45 ${FB}`, color: C.mist }}>
      <b style={{ color: C.ice }}>About insurance:</b> DRIFT doesn't insure you or your truck. Most personal auto policies don't cover plowing for pay, so check with your agent,
      or compare snow-plowing business coverage online at{" "}
      <a href="https://www.nextinsurance.com/" target="_blank" rel="noopener noreferrer" style={{ color: C.plow, fontWeight: 600 }}>NEXT Insurance</a>.</div>
  </div>
);

const HAND_INSURANCE_NOTE = (
  <div style={{ display: "flex", gap: 10, alignItems: "flex-start", padding: "12px 13px", borderRadius: 14, background: C.slate, border: `1px solid ${C.line}` }}>
    <span style={{ color: C.plow, display: "flex", marginTop: 1 }}><Icon e="shield" s={17} /></span>
    <div style={{ font: `400 13px/1.45 ${FB}`, color: C.mist }}>
      <b style={{ color: C.ice }}>About insurance:</b> DRIFT doesn't insure you or your work. You don't need commercial insurance for shovel and snowblower jobs, but you're responsible for damage or injuries you cause.</div>
  </div>
);

// Plow | Snowblower or shovel
function CrewTabs({ value, onChange, company }) {
  return (
    <div role="tablist" aria-label="What do you have?" style={{ display: "flex", gap: 4, padding: 4, borderRadius: 14, background: C.night2, border: `1px solid ${C.line}`, margin: "14px 0" }}>
      {[["plow", "Plow truck"], ["hand", company ? "Blower / shovel" : "Snowblower / shovel"], ...(company ? [["company", "I run a crew"]] : [])].map(([k, l]) => (
        <button key={k} role="tab" aria-selected={value === k} onClick={() => onChange(k)} style={{ flex: k === "hand" ? 1.35 : 1.1, minHeight: 46, borderRadius: 11, border: "none", padding: "0 4px",
          cursor: "pointer", font: `600 ${company ? 13.5 : 14}px/1.15 ${FB}`, color: value === k ? C.ice : C.mist, background: value === k ? C.slate2 : "transparent",
          boxShadow: value === k ? E.low : "none", WebkitTapHighlightColor: "transparent" }}>{l}</button>
      ))}
    </div>
  );
}

// Snowblower / shovel sign-up: about you + license, how you get paid, agreement. That's it.
function HandSetup({ onBack }) {
  const { state, dispatch } = useStore();
  const LIVE = isLive(state);
  const [step, setStep] = useState(1);
  const [name, setName] = useState(state.profile.name || "");
  const [phone, setPhone] = useState(fmtPhone(state.profile.phone || ""));
  const [tools, setTools] = useState([]);
  const [license, setLicense] = useState(null);     // null | pending | approved | rejected
  const [method, setMethod] = useState(PAYOUT_METHODS[0].id);
  const [handle, setHandle] = useState("");
  const [touched, setTouched] = useState(false);
  const [saving, setSaving] = useState(false);
  // Came back after leaving part-way? The license they already sent still counts.
  useEffect(() => { if (LIVE) driverDocsOrNull(state.userId).then((d) => { const l = d?.find((x) => x.kind === "license"); if (l) setLicense((v) => v || l.status); }); }, []);
  useEffect(() => { window.scrollTo(0, 0); return () => window.scrollTo(0, 0); }, [step]); // each step starts at the top
  const hasLicense = license === "pending" || license === "approved";
  const missing = validators.name(name) !== true ? "Add your name" : validators.phone(phone) !== true ? "Add your phone number"
    : !tools.length ? "Pick what you have" : !hasLicense ? "Add your license" : "";
  const payErr = validatePayoutHandle(method, handle);

  const finish = async (rec) => {
    if (saving) return;
    setSaving(true);
    const truck = handLabel(tools), clean = normalizePayoutHandle(method, handle);
    dispatch({ type: "ACCEPT_LEGAL", rec });
    let paySaved = true;
    if (LIVE) {
      // The database won't switch anyone on as a driver until the signed agreement is saved.
      const signed = await recordLegalAcceptance(state.userId, rec);
      const res = signed?.error ? signed : await becomeDriver(state.userId, { name: name.trim(), phone, truck, tools }, null);
      if (res?.error) { setSaving(false); dispatch({ type: "TOAST", msg: `Couldn't finish setup — ${res.error.message}` }); return; }
      const p = await updateMyProfile(state.userId, { payout_method: method, payout_handle: clean });
      paySaved = !p?.error;
      crewSignup().catch(() => {});   // lets DRIFT know there's a license to check
    }
    if (paySaved) dispatch({ type: "DRIVER_PATCH", patch: { payoutMethod: method, payoutHandle: clean } });
    dispatch({ type: "SET_PROFILE", patch: { name: name.trim(), phone } });
    dispatch({ type: "DRIVER_PATCH", patch: { crewReady: license === "approved", license } });
    dispatch({ type: "DRIVER_ONBOARD_DONE", name: name.trim(), truck, tools, docs: { license: "received" } });
    dispatch({ type: "TOAST", msg: paySaved ? `You're signed up, ${name.trim().split(" ")[0]}.` : "You're signed up. Your payout info didn't save, so add it in Account." });
  };

  return (
    <div>
      <div style={{ display: "flex", alignItems: "center", gap: 12, padding: "4px 0 16px" }}>
        <button aria-label="Back" onClick={() => (step === 1 ? onBack() : setStep(step - 1))} disabled={saving} style={{ ...miniBtn, minHeight: 34, padding: "0 12px" }}>‹</button>
        <div style={{ flex: 1 }}><Steps n={3} i={step - 1} /></div>
      </div>

      {step === 1 && (
        <Fade k="h1">
          <Eyebrow color={C.push}>Step 1 · About you</Eyebrow>
          <h2 style={h2}>Who's clearing snow?</h2>
          <p style={sub}>So customers know who's coming. You need to be 18 or older.</p>
          <div style={{ display: "grid", gap: 12, margin: "16px 0" }}>
            <Field label="Full name" icon="user" value={name} onChange={setName} validate={validators.name} placeholder="Jordan Smith" />
            <Field label="Phone" icon="mobile" value={phone} inputMode="tel" format={fmtPhone} onChange={setPhone} validate={validators.phone} placeholder="(218) 555-0123" />
            <p style={{ font: `400 13px/1.4 ${FB}`, color: C.mist, margin: "-6px 0 0" }}>{PHONE_PRIVATE}</p>
            <div>
              <div style={{ font: `600 12px ${FB}`, color: C.mist, marginBottom: 6 }}>What do you have? Pick both if you can.</div>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
                {HAND_OPTIONS.map((t) => {
                  const on = tools.includes(t.id);
                  return (
                    <button key={t.id} type="button" aria-pressed={on} onClick={() => setTools((ts) => (on ? ts.filter((x) => x !== t.id) : [...ts, t.id]))}
                      style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, padding: "14px", borderRadius: 14, minHeight: TAP, cursor: "pointer",
                        background: on ? C.push + "14" : C.slate, border: `1.5px solid ${on ? C.push : C.line}`, font: `700 14px ${FB}`, color: on ? C.push : C.ice, WebkitTapHighlightColor: "transparent" }}>
                      {t.label}
                      <span style={{ width: 22, height: 22, borderRadius: 7, display: "grid", placeItems: "center", background: on ? C.push : "transparent",
                        border: `2px solid ${on ? C.push : C.line}`, color: C.onPush }}>{on && <Icon e="check" s={12} />}</span>
                    </button>
                  );
                })}
              </div>
            </div>
            {LIVE ? <DocUpload key={license || "none"} kind="license" label="Driver's license" status={license} hint="A clear photo of the front" onDone={() => setLicense("pending")} />
              : <button type="button" onClick={() => setLicense("pending")} style={{ ...miniBtn, width: "100%", minHeight: TAP }}>{hasLicense ? "License added (demo)" : "Driver's license · Upload"}</button>}
            <p style={{ font: `400 13px/1.45 ${FB}`, color: C.mistDim, margin: 0 }}>Kept private. DRIFT checks it before your first job. Customers never see it.</p>
          </div>
          <div style={{ position: "sticky", bottom: 16 }}>
            <Btn full kind="good" onClick={() => setStep(2)} disabled={!!missing}>{missing || "Continue"}</Btn>
          </div>
        </Fade>
      )}

      {step === 2 && (
        <Fade k="h2">
          <Eyebrow color={C.push}>Step 2 · Get paid</Eyebrow>
          <h2 style={h2}>Where should we send your money?</h2>
          <p style={sub}>You keep 80% of every offer, the full ${CALLOUT_FEE} call-out and all of your tips. DRIFT pays you weekly.</p>
          <div style={{ margin: "16px 0" }}>
            <PayoutPicker {...{ method, setMethod, handle, setHandle, touched, setTouched }} methods={PAYOUT_METHODS.filter((m) => !m.comingSoon)} />
          </div>
          <div style={{ position: "sticky", bottom: 16 }}>
            <Btn full kind="good" onClick={() => { if (payErr) setTouched(true); else setStep(3); }}>Continue</Btn>
          </div>
        </Fade>
      )}

      {step === 3 && (
        <Fade k="h3">
          <Eyebrow color={C.push}>Step 3 · Your agreement</Eyebrow>
          <h2 style={h2}>You work for yourself</h2>
          <p style={sub}>DRIFT connects you with customers. It isn't your employer or your insurer. Check each point to finish.</p>
          <div style={{ height: 16 }} />
          <DriverConsent hand busy={saving} agreeLabel={saving ? "Saving…" : "Agree and finish"} onAgree={finish} />
          <div style={{ height: 24 }} />
        </Fade>
      )}
    </div>
  );
}

// Everything for plow companies lives in Crew.jsx and only loads when it's needed.
const CrewLazy = React.lazy(() => import("./Crew.jsx"));
function CrewScreen(props) { return <React.Suspense fallback={<div style={{ paddingTop: 24 }}><Skeleton h={120} r={18} /></div>}><CrewLazy {...props} /></React.Suspense>; }

// Keeps up with the driver's crew: who they work for, whether they're approved, and (for owners) the whole crew.
function useCrewSync() {
  const { state, dispatch } = useStore(), uid = state.userId, on = isLive(state), inCrew = !!myCrew(state);
  const load = () => (on ? crew("mine").then((r) => dispatch({ type: "CREW", crew: { ...r, userId: uid } })).catch(() => {}) : Promise.resolve());
  useEffect(() => {
    if (!on) return;
    load();
    const look = () => { if (document.visibilityState === "visible") load(); };
    document.addEventListener("visibilitychange", look);
    const iv = inCrew ? setInterval(look, 30000) : null;
    return () => { document.removeEventListener("visibilitychange", look); if (iv) clearInterval(iv); };
  }, [on, uid, inCrew]);
  // A job their company just gave them: open it, even though they never tapped Accept.
  const free = on && inCrew && !state.order;
  useEffect(() => {
    if (!free) return;
    let live = true;
    const look = () => listMyQueue(uid).then(({ data }) => {
      const next = live && (data || []).find((j) => !finishPending(j.id));
      if (!next) return;
      dispatch({ type: "SET_ORDER", order: { ...rowToOrder(next, state.driver), driver: state.driver } });
      dispatch({ type: "TOAST", msg: "You've got a job" });
    }).catch(() => {});
    look();
    const iv = setInterval(look, 15000), back = () => { if (document.visibilityState === "visible") look(); };
    document.addEventListener("visibilitychange", back);
    return () => { live = false; clearInterval(iv); document.removeEventListener("visibilitychange", back); };
  }, [free, uid]);
  return load;
}

function DriverOnboarding() {
  const { state, dispatch } = useStore();
  const adding = !!state.addPlow; // already earning with a snowblower or shovel, now adding a plow truck
  const [crewsOn, setCrewsOn] = useState(false);   // can companies sign up yet?
  const [picked, setCrew] = useState(adding ? "plow" : CREW_START);
  const crew = picked === "company" && !crewsOn ? "plow" : picked, co = crew === "company";
  const [joining, setJoining] = useState(() => (adding ? null : joinCode()));
  useEffect(() => { if (supabaseEnabled) crewInvite().then((r) => setCrewsOn(!!r.ready)).catch(() => {}); }, []);
  const [step, setStep] = useState(adding ? 1 : 0); // 0 intro, 1 identity, 2 equipment, 3 contractor agreement, 4 payout
  const [browsing, setBrowsing] = useState(false); // look at open jobs before any paperwork
  const market = useMarket();
  const [name, setName] = useState(adding ? state.driver.name || "" : "");
  const [phone, setPhone] = useState(adding ? fmtPhone(state.profile.phone || "") : "");
  const [truck, setTruck] = useState("");
  const [tools, setTools] = useState(adding ? ["Plow truck", ...(state.driver.tools || [])] : []);
  const [valid, setValid] = useState({});
  const [uploads, setUploads] = useState({});
  const setV = (k, v) => setValid(s => ({ ...s, [k]: v }));
  const TOTAL = 4;
  // Real accounts: document uploads and bank setup aren't wired yet, so don't fake them.
  const LIVE_ONB = isLive(state);


  const upload = (k) => {
    setUploads(u => ({ ...u, [k]: "uploading" }));
    setTimeout(() => { setUploads(u => ({ ...u, [k]: "verified" }));
      dispatch({ type: "TOAST", msg: "Document received" }); }, 900);
  };

  const [saving, setSaving] = useState(false);
  const finish = async () => {
    if (isLive(state)) {
      setSaving(true);
      const res = await becomeDriver(state.userId, { name, phone, truck, tools }, state.legal?.driver);
      setSaving(false);
      if (res?.error) { dispatch({ type: "TOAST", msg: `Couldn't finish setup — ${res.error.message}` }); return; }
    }
    dispatch({ type: "DRIVER_ONBOARD_DONE", name, truck: truck || (LIVE_ONB ? "" : "F-350 · 9ft V-Plow"), tools,
      docs: { license: uploads.license ? "received" : "pending", plate: uploads.plate ? "received" : "pending", w9: uploads.w9 ? "received" : "pending" } });
    dispatch({ type: "TOAST", msg: `You're set up, ${name.split(" ")[0] || "driver"}. Go online whenever you want to work.` });
  };

  const UploadRow = ({ k, label, hint }) => {
    const st = uploads[k];
    return (
      <button onClick={() => !st && upload(k)} disabled={st === "uploading"}
        style={{ width: "100%", display: "flex", alignItems: "center", gap: 12, padding: 14, borderRadius: 14,
          minHeight: TAP, cursor: st ? "default" : "pointer", textAlign: "left",
          background: st === "verified" ? C.push + "12" : C.slate,
          border: `1px solid ${st === "verified" ? C.push + "55" : C.line}`, WebkitTapHighlightColor: "transparent" }}>
        <div style={{ width: 38, height: 38, borderRadius: 11, flexShrink: 0, display: "grid", placeItems: "center",
          background: st === "verified" ? C.push + "26" : C.night2, fontSize: 17 }}>
          {st === "verified" ? <Icon e="check" s={16} /> : st === "uploading" ? "…" : <Icon e="doc" s={16} />}</div>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ font: `700 13px ${FB}`, color: C.ice }}>{label}</div>
          <div style={{ font: `500 13px ${FB}`, color: C.mist, marginTop: 2 }}>
            {st === "verified" ? "Uploaded" : st === "uploading" ? "Uploading…" : hint}</div>
        </div>
        {!st && <span style={{ font: `700 12px ${FB}`, color: C.amber }}>Upload</span>}
      </button>
    );
  };

  if (joining) return <div style={{ padding: `0 ${S.xl}px`, flex: 1 }}><CrewScreen k="join" code={joining} onSkip={() => { forgetJoin(); setJoining(null); }} /></div>;
  if (browsing) return (
    <div style={{ padding: `10px ${S.xl}px 0`, flex: 1 }}>
      <JobsPreview crew={co ? "plow" : crew} onBack={() => setBrowsing(false)} onSetup={() => { setBrowsing(false); setStep(1); }} />
    </div>
  );

  if (co && step > 0) return <div style={{ padding: `0 ${S.xl}px`, flex: 1 }}><CrewScreen k="setup" onBack={() => setStep(0)} /></div>;
  if (crew === "hand" && step > 0) return (
    <div style={{ padding: `0 ${S.xl}px`, flex: 1 }}><HandSetup onBack={() => setStep(0)} /></div>
  );

  return (
    <div style={{ padding: `0 ${S.xl}px`, flex: 1, display: "flex", flexDirection: "column" }}>
      {step > 0 && (
        <div style={{ display: "flex", alignItems: "center", gap: 12, padding: "4px 0 16px" }}>
          <button onClick={() => (adding && step === 1 ? dispatch({ type: "ADD_PLOW", v: false }) : setStep(step - 1))} style={{ ...miniBtn, minHeight: 34, padding: "0 12px" }}>‹</button>
          <div style={{ flex: 1 }}><Steps n={TOTAL} i={step - 1} /></div>
        </div>
      )}

      {step === 0 && (
        <Fade k="di" style={{ flex: 1, display: "flex", flexDirection: "column", justifyContent: "center", paddingBottom: 24 }}>
          <CrewTabs company={crewsOn} value={crew} onChange={(k) => { setCrew(k); try { localStorage.setItem("drift.crew", k); } catch { /* private mode */ } }} />
          <div style={{ position: "relative", height: 170, marginBottom: S.lg, borderRadius: 22, overflow: "hidden",
            background: isLight ? "radial-gradient(120% 100% at 50% 0%, #2B5446 0%, #1C3A30 74%)" : "radial-gradient(120% 100% at 50% 0%, #202026 0%, #141418 74%)",
            color: "#F5F5F7", border: `1px solid ${C.push}44` }}>
            <HeroSnow />
            <div style={{ position: "absolute", inset: 0, display: "grid", placeItems: "center" }}>
              <div style={{ fontSize: 50, color: "#F5F5F7" }}><Icon e={crew === "hand" ? "snowflake" : "plowtruck"} s={50} /></div>
            </div>
          </div>
          <h1 style={{ ...H(38), margin: "0 0 10px", textAlign: "center" }}>
            {co ? <>Put your <span style={{ color: C.amber }}>whole crew</span> to work</> : <>{crew === "hand" ? "Earn" : "Plow"} on your <span style={{ color: C.amber }}>own schedule</span></>}</h1>
          <p style={{ ...sub, maxWidth: 300, margin: "0 auto 16px", textAlign: "center", fontSize: 15 }}>
            {co ? "Fill the gaps in your route. Your customers stay yours." : crew === "hand" ? "Clear sidewalks and dig out cars near you. No plow truck needed." : "Turn on when the snow flies. Take the jobs you want. You're your own boss."}
          </p>
          {crew !== "hand" && market && (market.openNow || 0) + (market.openScheduled || 0) > 0 &&
            <div style={{ font: `500 12px ${FM}`, letterSpacing: ".08em", textTransform: "uppercase", color: C.mist, textAlign: "center", marginBottom: 8 }}>Right now in Duluth</div>}
          <DemandStrip m={crew === "hand" ? {} : market} style={{ marginBottom: 12 }} />
          <div style={{ display: "grid", gap: 10, marginBottom: S.xl }}>
            {(co ? [["send", "Text your drivers one link", "They add a license photo, we check it, they're in"], ["receipt", "Hand out jobs, or let them pick", "Truck breaks down? Move the job in one tap"],
              ["cash", "One payout to your company", "80% of every offer, $10 per job and all tips"]] : [["cash", "80% of every offer + $10 per job", "The call-out fee and all tips are yours"],
              ["bolt", "Work when you want", "Go online during storms — take only the jobs you like"],
              crew === "hand" ? ["bank", "Paid weekly", "Venmo, Cash App, Apple Cash or PayPal"] : ["bank", "Paid through Stripe", "Payouts to your bank via Stripe Connect"]]).map(([i, t, d]) => (
              <div key={t} style={{ display: "flex", gap: 12, alignItems: "center", background: C.slate,
                border: `1px solid ${C.line}`, borderRadius: 14, padding: 13 }}>
                <span style={{ fontSize: 19 }}><Icon e={i} s={19} /></span>
                <div><div style={{ font: `700 13px ${FB}` }}>{t}</div>
                  <div style={{ font: `500 13px ${FB}`, color: C.mist, marginTop: 2 }}>{d}</div></div>
              </div>
            ))}
          </div>
          <Btn full kind="good" onClick={() => setBrowsing(true)}>See open jobs and pay first</Btn>
          <div style={{ height: 8 }} />
          <Btn full kind="dark" onClick={() => setStep(1)}>{co ? "Sign up your company · about 2 min" : crew === "hand" ? "Sign up · about 2 min" : "Start driver setup · about 3 min"}</Btn>
          <button onClick={() => dispatch({ type: "ROLE", role: "rider" })}
            style={{ width: "100%", marginTop: S.md, background: "transparent", border: "none", cursor: "pointer",
              color: C.mist, font: `600 14px ${FB}`, padding: 12 }}>I need a plow instead →</button>
        </Fade>
      )}

      {step === 1 && (
        <Fade k="d1">
          <Eyebrow color={C.push}>Step 1 · Identity</Eyebrow>
          <h2 style={h2}>Who's driving?</h2>
          <p style={sub}>Used for payouts and so customers know who's coming.</p>
          <div style={{ display: "grid", gap: 12, margin: "16px 0" }}>
            <Field label="Full name" icon="user" value={name} autoFocus onChange={setName}
              validate={validators.name} placeholder="Marcus Trent" onValid={v => setV("name", v)} />
            <Field label="Phone" icon="mobile" value={phone} inputMode="tel" format={fmtPhone} onChange={setPhone}
              validate={validators.phone} placeholder="(218) 555-0123" onValid={v => setV("phone", v)} />
            <p style={{ font: `400 13px/1.4 ${FB}`, color: C.mist, margin: "-6px 0 0" }}>{PHONE_PRIVATE}</p>
            {!LIVE_ONB && <UploadRow k="license" label="Driver's license" hint="Front and back · photo or scan" />}
            {LIVE_ONB && <DocUpload kind="license" label="Driver's license" hint="A clear photo of the front" onDone={() => setUploads(u => ({ ...u, license: "verified" }))} />}
          </div>
          <div style={{ position: "sticky", bottom: 16 }}>
            <Btn full kind="good" onClick={() => setStep(2)} disabled={!(valid.name && valid.phone && uploads.license)}>Continue</Btn>
          </div>
        </Fade>
      )}

      {step === 2 && (
        <Fade k="d2">
          <Eyebrow color={C.push}>Step 2 · Equipment</Eyebrow>
          <h2 style={h2}>What do you run?</h2>
          <p style={sub}>You'll only be offered jobs your gear can handle.</p>
          <div style={{ display: "grid", gap: 10, margin: "16px 0" }}>
            {TOOL_OPTIONS.map(t => {
              const on = tools.includes(t.id);
              return (
                <button key={t.id} onClick={() => setTools(ts => on ? ts.filter(x => x !== t.id) : [...ts, t.id])}
                  style={{ display: "flex", alignItems: "center", gap: 13, padding: 14, borderRadius: 14, minHeight: TAP,
                    cursor: "pointer", textAlign: "left", background: on ? C.push + "14" : C.slate,
                    border: `1.5px solid ${on ? C.push : C.line}`, transition: `all .18s ${EASE}`,
                    WebkitTapHighlightColor: "transparent" }}>
                  <span style={{ fontSize: 23 }}><Icon e={t.icon} s={23} /></span>
                  <div style={{ flex: 1 }}>
                    <div style={{ font: `700 14px ${FB}`, color: on ? C.push : C.ice }}>{t.label}</div>
                    <div style={{ font: `500 13px ${FB}`, color: C.mist, marginTop: 2 }}>{t.note}</div>
                  </div>
                  <span style={{ width: 24, height: 24, borderRadius: 8, display: "grid", placeItems: "center",
                    background: on ? C.push : "transparent", border: `2px solid ${on ? C.push : C.line}`,
                    color: C.onPush, fontWeight: 900, fontSize: 12 }}>{on ? <Icon e="check" s={12} /> : ""}</span>
                </button>
              );
            })}
            <Field label="Vehicle" icon="pickup" value={truck} onChange={setTruck}
              placeholder="F-350 · 9ft V-Plow" />
            {!LIVE_ONB && <UploadRow k="plate" label="Registration / plate" hint="Proof the rig is yours" />}
            {LIVE_ONB && <DocUpload kind="registration" label="Vehicle registration" hint="Photo of the registration card" onDone={() => setUploads(u => ({ ...u, plate: "verified" }))} />}
            {INSURANCE_NOTE}
          </div>
          <div style={{ position: "sticky", bottom: 16 }}>
            <Btn full kind="good" onClick={() => setStep(3)} disabled={!(tools.length && uploads.plate)}>
              {tools.length ? "Continue" : "Pick at least one"}</Btn>
          </div>
        </Fade>
      )}

      {step === 3 && (
        <Fade k="d3">
          <Eyebrow color={C.push}>Step 3 · Your agreement</Eyebrow>
          <h2 style={h2}>You work for yourself</h2>
          <p style={sub}>DRIFT is an app that connects you with customers — not your employer, and not your insurer. Confirm each point to continue.</p>
          <div style={{ height: 16 }} />
          <DriverConsent agreeLabel="Agree and continue"
            onAgree={(rec) => { acceptLegal(dispatch, rec, state.userId); setStep(4); }} />
        </Fade>
      )}

      {step === 4 && (
        <Fade k="d4">
          <Eyebrow color={C.push}>Step 4 · Get paid</Eyebrow>
          <h2 style={h2}>How do you want to get paid?</h2>
          <p style={sub}>Choose Venmo, Cash App or Apple Pay in the Earnings tab after setup and add your handle. DRIFT pays you weekly — you keep 80% of every offer, the full ${CALLOUT_FEE} call-out and 100% of tips.</p>
          <div style={{ margin: "16px 0", borderRadius: 16, padding: 18, background: C.slate, border: `1px solid ${C.push}44` }}>
            <div style={{ display: "flex", gap: 10, alignItems: "center" }}>
              <span style={{ color: C.push, display: "flex" }}><Icon e="cash" s={20} /></span>
              <div style={{ font: `600 14px ${FB}`, color: C.ice }}>Venmo · Cash App · Apple Pay · PayPal</div>
            </div>
            <p style={{ font: `400 13px/1.45 ${FB}`, color: C.mist, margin: "8px 0 0" }}>
              Set your payout method in the Earnings tab once you're set up. Bank direct deposit is coming soon.</p>
          </div>
          <div style={{ display: "flex", gap: 8, alignItems: "center", margin: "14px 0", font: `500 13px ${FB}`, color: C.mistDim }}>
            <span><Icon e="lock" s={14} /></span> You'll get a 1099 for taxes · handle your own filing
          </div>
          <div style={{ position: "sticky", bottom: 16 }}>
            <Btn full kind="good" onClick={finish} disabled={saving}>{saving ? "Saving…" : LIVE_ONB ? "Finish setup" : "Finish — start earning"}</Btn>
          </div>
        </Fade>
      )}
    </div>
  );
}

// ============================================================
// Driver tools: demand numbers, browse-before-setup, storm mode, home zone,
// levels, regulars, problem reports, mileage + tax summary.
// ============================================================

// How busy DRIFT is (public counts). Demo mode shows example numbers.
const DEMO_MARKET = { openNow: 3, openScheduled: 6, openPay: 410 }; // open work only, never customer/driver counts
function useMarket() {
  const { state } = useStore();
  const LIVE = isLive(state) || supabaseEnabled;
  const [m, setM] = useState(LIVE ? null : DEMO_MARKET);
  useEffect(() => {
    if (!LIVE) return;
    let on = true;
    const load = () => marketStats().then((x) => on && x && setM(x));
    load(); const iv = setInterval(load, 60000);
    const onVis = () => { if (document.visibilityState === "visible") load(); }; // fresh counts when the app is reopened
    document.addEventListener("visibilitychange", onVis);
    return () => { on = false; clearInterval(iv); document.removeEventListener("visibilitychange", onVis); };
  }, [LIVE]);
  return m;
}

const kindLabel = (k) => (JOB_TYPES[k] || JOB_TYPES.driveway).label;

// "Right now in Duluth" strip — three numbers that sell the gig.
function DemandStrip({ m, style }) {
  if (!m) return <Skeleton h={74} r={16} />;
  const open = (m.openNow || 0) + (m.openScheduled || 0);
  // Between storms there's nothing open — show what's always true instead of "0 jobs / $0".
  const cells = open > 0
    ? [[open, open === 1 ? "open job now" : "open jobs now"], [`$${(m.openPay || 0).toLocaleString()}`, "waiting to be earned"], ["80%", "+ $10 call-out per job"]]
    : [["6", "towns in the Twin Ports"], ["$0", "to sign up"], ["80%", "+ $10 call-out per job"]];
  return (
    <div style={{ display: "grid", gridTemplateColumns: "repeat(3,1fr)", background: C.slate, border: `1px solid ${C.line}`, borderRadius: 16, ...style }}>
      {cells.map(([v, l], i) => (
        <div key={l} style={{ padding: "13px 10px", borderLeft: i ? `1px solid ${C.lineSoft}` : "none", textAlign: "center" }}>
          <div style={{ font: `800 28px/1 ${FD}`, color: i === 1 ? C.push : C.ice }}>{v ?? "—"}</div>
          <div style={{ font: `400 12.5px/1.25 ${FB}`, color: C.mist, marginTop: 5 }}>{l}</div>
        </div>
      ))}
    </div>
  );
}

// Browse open jobs before any paperwork: approximate spots + what each one pays.
function JobsPreview({ onSetup, onBack, crew }) {
  const hand = crew === "hand";
  const { state } = useStore();
  const LIVE = isLive(state);
  const [d, setD] = useState(null);
  const [err, setErr] = useState(null);
  const [pick, setPick] = useState(null);
  useEffect(() => {
    if (!LIVE) {
      const c = DULUTH_CENTER;
      setD({ market: DEMO_MARKET, jobs: [
        { id: "p1", kind: "driveway", lat: c.lat + .012, lng: c.lng - .02, pay: 42, sqft: 620, depth: '4–8"' },
        { id: "p2", kind: "driveway", lat: c.lat + .03, lng: c.lng + .015, pay: 61, sqft: 1400 },
        { id: "p3", kind: "sidewalk", lat: c.lat - .004, lng: c.lng + .03, pay: 27 },
        { id: "p4", kind: "driveway", lat: c.lat + .05, lng: c.lng - .06, pay: 48, sqft: 900, scheduledFor: Date.now() + 14 * 3600e3 },
      ] });
      return;
    }
    previewJobs().then(setD).catch((e) => setErr(e.message));
  }, [LIVE]);
  const jobs = (d?.jobs || []).filter((j) => !hand || HAND_JOBS.includes(j.kind));
  const total = jobs.reduce((t, j) => t + (j.pay || 0), 0);
  const markers = jobs.filter((j) => j.lat != null).map((j) => ({ lat: j.lat, lng: j.lng, label: `$${j.pay}` }));
  return (
    <Fade k="jp">
      <button onClick={onBack} style={{ ...miniBtn, marginBottom: 14 }}>‹ Back</button>
      <Eyebrow color={C.push}>Open jobs right now</Eyebrow>
      <h2 style={{ ...H(28), margin: "6px 0 4px" }}>{d ? (jobs.length ? `$${total} waiting on ${jobs.length} job${jobs.length > 1 ? "s" : ""}` : "No open jobs this minute") : "Loading jobs…"}</h2>
      <p style={{ ...sub, fontSize: 14, marginBottom: 14 }}>
        {jobs.length ? "This is your take-home pay for each job. Spots are approximate until you're set up." : "Jobs pour in when it snows. Finish setup now so you're ready and get alerts for the next storm."}</p>
      {err && <p style={{ ...sub, color: C.danger }}>{err}</p>}
      {MAP_ENABLED && markers.length > 0 && <div style={{ borderRadius: 18, overflow: "hidden", marginBottom: 12 }}>
        <LiveMap center={DULUTH_CENTER} height={210} markers={markers} fit /></div>}
      <div style={{ display: "grid", gap: 8 }}>
        {!d && [0, 1, 2].map((i) => <Skeleton key={i} h={62} r={14} />)}
        {jobs.map((j) => (
          <button key={j.id} onClick={() => setPick(j)} style={{ display: "flex", gap: 12, alignItems: "center", padding: "12px 14px", textAlign: "left",
            background: C.slate, border: `1px solid ${C.line}`, borderRadius: 14, cursor: "pointer", WebkitTapHighlightColor: "transparent" }}>
            <div style={{ font: `800 26px/1 ${FD}`, color: C.push, minWidth: 58 }}>${j.pay}</div>
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ font: `600 14.5px ${FB}`, color: C.ice }}>{kindLabel(j.kind)}{j.sqft ? ` · ${j.sqft.toLocaleString()} sq ft` : ""}</div>
              <div style={{ font: `400 12.5px ${FB}`, color: C.mist, marginTop: 3 }}>
                {[j.scheduledFor ? `Scheduled ${fmtWindowLocal(new Date(j.scheduledFor).getTime())}` : hand ? "Needed now" : "Needs a plow now", j.depth ? `${j.depth} snow` : null].filter(Boolean).join(" · ")}</div>
            </div>
            <Icon e="lock" s={15} color={C.mistDim} />
          </button>
        ))}
      </div>
      <div style={{ position: "sticky", bottom: 16, marginTop: 18 }}>
        <Btn full kind="good" onClick={onSetup}>Finish setup to take jobs · about {hand ? 2 : 3} min</Btn>
      </div>
      {pick && (
        <Sheet onClose={() => setPick(null)}>
          <div style={{ font: `800 48px/1 ${FD}`, color: C.push }}>${pick.pay}</div>
          <div style={{ font: `600 15px ${FB}`, color: C.ice, marginTop: 6 }}>{kindLabel(pick.kind)}{pick.sqft ? ` · ${pick.sqft.toLocaleString()} sq ft` : ""}</div>
          <p style={{ ...sub, fontSize: 14, margin: "10px 0 16px" }}>To take a job you need three quick things: a photo of your license, {hand ? "how you want to get paid" : "your truck"}, and the contractor agreement. {hand ? "Once DRIFT approves your license, jobs" : "Then jobs"} like this one ring your phone.</p>
          <Btn full kind="good" onClick={onSetup}>Finish setup</Btn>
          <div style={{ height: 8 }} />
          <Btn full kind="dark" onClick={() => setPick(null)}>Keep looking</Btn>
        </Sheet>
      )}
    </Fade>
  );
}

// Jobs on the board: open right now | scheduled ahead, side by side, so a driver sees both
// before going online. Same area-wide counts as the live list and the scheduled board.
// Shows a dash (never a made-up 0) until the counts load. Tapping a half opens those jobs.
function DriverBoardCard({ onRoute, onOpenNow }) {
  const m = useMarket();
  const now = m?.openNow || 0, sched = m?.openScheduled || 0, pay = m?.openPay || 0;
  const half = (n, color, dot, label, note) => (<>
    <span style={{ display: "flex", alignItems: "center", gap: 7, font: `600 14px/1.2 ${FB}`, color: C.ice }}>
      <span style={{ width: 8, height: 8, flexShrink: 0, borderRadius: dot ? "50%" : 2.5, background: n > 0 ? color : C.mistDim,
        animation: dot && n > 0 ? "pulse 1.6s infinite" : "none" }} />{label}</span>
    <span style={{ display: "block", font: `800 58px/.95 ${FD}`, color: n > 0 ? color : C.mistDim, margin: "10px 0 8px" }}>{m ? n : "–"}</span>
    {note}
  </>);
  const noteStyle = { display: "flex", alignItems: "center", gap: 3, font: `400 13px/1.3 ${FB}`, color: C.mist };
  const box = (n, color) => ({ minWidth: 0, padding: "14px 14px 13px", borderRadius: 14, textAlign: "left",
    background: n > 0 ? `${color}14` : C.night2, border: `1px solid ${n > 0 ? `${color}40` : C.line}` });
  return (
    <section aria-label="Jobs on the board" style={{ marginBottom: 14, borderRadius: 20, padding: 10, background: C.slate,
      border: `1px solid ${C.line}`, boxShadow: E.low }}>
      <div style={{ display: "flex", alignItems: "baseline", justifyContent: "space-between", gap: 10, padding: "4px 6px 11px" }}>
        <span style={{ font: `700 16.5px ${FB}`, letterSpacing: "-.01em", color: C.ice }}>On the board</span>
        {pay > 0 && <span style={{ font: `400 13.5px ${FB}`, color: C.mist, textAlign: "right" }}>
          <b style={{ color: C.ice }}>${pay.toLocaleString()}</b> up for grabs</span>}
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
        <button onClick={onOpenNow} aria-label={`${m ? now : "No count yet for"} open now. See the open jobs`}
          style={{ ...box(now, C.push), cursor: "pointer", WebkitTapHighlightColor: "transparent" }}>
          {half(now, C.push, true, "Open now", now > 0
            ? <span style={{ ...noteStyle, color: C.push, fontWeight: 600 }}>See and accept<Icon e="chevronright" s={14} color={C.push} /></span>
            : <span style={noteStyle}>{m ? "None waiting" : "Checking…"}</span>)}
        </button>
        <button onClick={onRoute} aria-label={`${m ? sched : "No count yet for"} scheduled ahead. Open the scheduled jobs`}
          style={{ ...box(sched, C.plow), cursor: "pointer", WebkitTapHighlightColor: "transparent" }}>
          {half(sched, C.plow, false, "Scheduled", <span style={{ ...noteStyle, color: C.plow, fontWeight: 600 }}>
            {sched > 0 ? "See and claim" : "Open your route"}<Icon e="chevronright" s={14} color={C.plow} /></span>)}
        </button>
      </div>
    </section>
  );
}

// Every job open right now, online or not. Tap one for the details, then accept it.
function OpenNowSheet({ here, onPick, onClose }) {
  const { state } = useStore();
  const LIVE = isLive(state);
  const [rows, setRows] = useState(LIVE ? null : []);
  const [failed, setFailed] = useState(false);
  const [mine, setMine] = useState(0); // booked with this same account: counted on the board, but not theirs to take
  useEffect(() => {
    if (!LIVE) return;
    let on = true;
    const load = () => listOpenJobs().catch((e) => ({ error: e })).then(({ data, error }) => {
      if (!on) return;
      setFailed(!!error);
      if (!error) setMine((data || []).filter((r) => r.customer_id === state.userId).length);
      if (!error) setRows((data || []).filter((r) => r.customer_id !== state.userId).map((r) => rowToOrder(r)).filter((o) => fitsMe(state.driver, o)));
    });
    load(); const unsub = subscribeOpenJobs(load);
    return () => { on = false; unsub(); };
  }, [LIVE, state.userId]);
  const list = [...(rows || [])].sort((a, b) => (driveEstimate(here, jobLL(a))?.mi ?? 99) - (driveEstimate(here, jobLL(b))?.mi ?? 99));
  return (
    <Sheet onClose={onClose}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10 }}>
        <h2 style={{ ...H(22), color: C.ice, margin: 0 }}>Open now</h2>
        <button onClick={onClose} aria-label="Close" style={{ ...miniBtn, width: 44, height: 44, padding: 0, borderRadius: 14 }}><Icon e="close" s={18} /></button>
      </div>
      <p style={{ font: `400 14px/1.45 ${FB}`, color: C.mist, margin: "2px 0 14px" }}>
        {list.length ? "Tap a job to see the driveway and your pay. First driver to accept gets it." : "These are customers who need someone right now."}</p>
      {failed && !list.length ? <div style={{ font: `400 15px/1.45 ${FB}`, color: C.ice, padding: "6px 0 14px" }}>Can't load jobs right now. Check your signal, we'll keep trying.</div>
        : !rows ? <div style={{ display: "grid", gap: 8 }}><Skeleton h={64} r={14} /><Skeleton h={64} r={14} /></div>
        : !list.length ? <div style={{ font: `400 15px/1.45 ${FB}`, color: C.ice, padding: "6px 0 14px" }}>{mine ? "Nothing else open right now." : "Nothing open right now."} Go online and your phone will ring when one comes in.</div>
        : <div style={{ display: "grid", gap: 8 }}>{list.map((j) => <JobRow key={j.jobId} job={j} here={here} onClick={() => onPick(j)} />)}</div>}
      {mine > 0 && <div role="note" style={{ marginTop: 10, padding: "13px 14px", borderRadius: 14, background: C.amber + "14", border: `1px solid ${C.amber}55`, font: `400 14px/1.45 ${FB}`, color: C.ice }}>
        <b>{mine === 1 ? "One open job is your own booking." : `${mine} open jobs are your own bookings.`}</b> Other drivers can see {mine === 1 ? "it" : "them"}, but you can't take a job from the account that booked it.</div>}
    </Sheet>
  );
}

// Home zone: where you work from + how far you'll drive. Only jobs inside it ring your phone.
const ZONE_OPTIONS = [5, 10, 15, 25, null];
function HomeZoneSheet({ onClose }) {
  const { state, dispatch } = useStore();
  const d = state.driver;
  const [areaAlerts, setAreaAlerts] = useState(d.areaAlerts !== false);
  const [cities, setCities] = useState(Array.isArray(d.serviceCities) ? d.serviceCities : []);
  const [busy, setBusy] = useState(false);
  const toggleCity = (id) => setCities((cs) => cs.includes(id) ? cs.filter((x) => x !== id) : [...cs, id]);
  const save = async () => {
    setBusy(true);
    const r = isLive(state) ? await updateMyProfile(state.userId, { service_cities: cities, area_alerts: areaAlerts }) : {};
    setBusy(false);
    if (r?.error) { dispatch({ type: "TOAST", msg: `Couldn't save — ${r.error.message}` }); return; }
    dispatch({ type: "DRIVER_PATCH", patch: { serviceCities: cities, areaAlerts } });
    dispatch({ type: "TOAST", msg: cities.length ? `Saved — jobs in ${cities.length} ${cities.length === 1 ? "city" : "cities"}` : "Saved — jobs from every city we serve" });
    onClose();
  };
  return (
    <Sheet onClose={onClose}>
      <h3 style={{ ...H(24), margin: "0 0 4px" }}>Where do you want jobs?</h3>
      <p style={{ ...sub, fontSize: 14, marginBottom: 14 }}>Pick the cities you'll plow. You'll only get alerts for jobs in those cities. Leave them all off and you'll hear about jobs everywhere we serve.</p>
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8, marginBottom: 16 }}>
        {CITIES.map((c) => {
          const on = cities.includes(c.id);
          return (
            <button key={c.id} onClick={() => toggleCity(c.id)} aria-pressed={on} style={{ display: "flex", alignItems: "center", gap: 9,
              minHeight: 52, padding: "0 13px", borderRadius: 13, cursor: "pointer", textAlign: "left",
              background: on ? C.push + "16" : C.night2, border: `1.5px solid ${on ? C.push : C.line}`, WebkitTapHighlightColor: "transparent" }}>
              <span style={{ width: 22, height: 22, borderRadius: 7, flexShrink: 0, display: "grid", placeItems: "center",
                background: on ? C.push : "transparent", border: `1.5px solid ${on ? C.push : C.mistDim}`, color: C.onPush }}>
                {on && <Icon e="check" s={13} strokeWidth={2.6} />}</span>
              <span style={{ minWidth: 0 }}>
                <span style={{ display: "block", font: `700 14.5px ${FB}`, color: on ? C.ice : C.ice }}>{c.name}</span>
                <span style={{ display: "block", font: `500 11.5px ${FB}`, color: C.mistDim }}>{c.st}</span>
              </span>
            </button>
          );
        })}
      </div>
      <div style={{ font: `500 12.5px/1.4 ${FB}`, color: C.mistDim, margin: "0 2px 16px", textAlign: "center" }}>
        {cities.length === 0 ? "All cities — you'll hear about every job we serve."
          : `${cities.length} ${cities.length === 1 ? "city" : "cities"} selected.`}</div>
      <button onClick={() => setAreaAlerts(v => !v)}
        style={{ width: "100%", display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12,
          padding: "13px 14px", borderRadius: 14, background: C.night2, border: `1px solid ${C.line}`, cursor: "pointer", marginBottom: 16, textAlign: "left" }}>
        <div style={{ display: "flex", gap: 12, alignItems: "center", minWidth: 0 }}>
          <div style={{ width: 40, height: 40, borderRadius: 12, background: areaAlerts ? C.push + "1E" : C.night, color: areaAlerts ? C.push : C.mist,
            display: "grid", placeItems: "center", flexShrink: 0 }}><Icon e="bell" s={19} /></div>
          <div style={{ minWidth: 0 }}><div style={{ font: `700 14px ${FB}`, color: C.ice }}>Alert me even when I'm off</div>
            <div style={{ font: `500 13px/1.4 ${FB}`, color: C.mist, marginTop: 2 }}>
              {areaAlerts ? "We'll buzz your phone when a job pops up in your cities — no need to be online" : "You'll only hear about jobs while you're toggled online"}</div></div>
        </div>
        <Toggle on={areaAlerts} />
      </button>
      <Btn full kind="good" onClick={save} disabled={busy}>{busy ? "Saving…" : "Save my cities"}</Btn>
    </Sheet>
  );
}
const zoneText = (d) => {
  const n = (d.serviceCities || []).length;
  return n === 0 ? "Every city we serve" : n === 1 ? cityById(d.serviceCities[0])?.name || "1 city" : `${n} cities`;
};
// Is a job in one of this driver's chosen cities? (no cities picked = every job)
function inMyZone(driver, job) {
  const picked = driver?.serviceCities || [];
  if (!picked.length) return true;
  const ll = jobLL(job);
  const city = ll ? cityForPoint(ll.lat, ll.lng) : null;
  return !city || picked.includes(city);
}

// Level badge + what it takes to reach the next one.
const LEVEL_COLOR = { rookie: () => C.mist, pro: () => C.plow, elite: () => C.amber };
function LevelCard({ d }) {
  const input = { jobs_count: d.jobs, rating: d.rating, ratings_count: d.reviews, late_cancels: d.lateCancels };
  const lvl = driverLevel(input), next = nextLevel(input), col = LEVEL_COLOR[lvl]();
  return (
    <Card style={{ marginBottom: 14, borderColor: col + "66" }}>
      <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
        <div style={{ width: 46, height: 46, borderRadius: 14, display: "grid", placeItems: "center", background: col + "22", color: col, flexShrink: 0 }}>
          <Icon e={lvl === "elite" ? "star" : lvl === "pro" ? "shield" : "snowflake"} s={22} /></div>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ font: `500 12px ${FM}`, letterSpacing: ".08em", textTransform: "uppercase", color: C.mist }}>Your level</div>
          <div style={{ font: `800 28px/1 ${FD}`, textTransform: "uppercase", color: col, marginTop: 3 }}>{LEVELS[lvl].label}</div>
        </div>
      </div>
      <div style={{ font: `400 13.5px/1.45 ${FB}`, color: C.ice, marginTop: 10 }}>{LEVELS[lvl].perk}</div>
      {next && <>
        <div style={{ display: "flex", justifyContent: "space-between", font: `600 13px ${FB}`, color: C.mist, margin: "14px 0 6px" }}>
          <span>Next: {LEVELS[next.to].label}</span><span>{Math.round(next.progress * 100)}%</span></div>
        <div style={{ height: 8, borderRadius: 8, background: C.night2, overflow: "hidden" }}>
          <div style={{ width: `${next.progress * 100}%`, height: "100%", background: LEVEL_COLOR[next.to](), transition: `width .6s ${EASE}` }} /></div>
        <div style={{ display: "grid", gap: 6, marginTop: 10 }}>
          {next.items.map((it) => (
            <div key={it.text} style={{ display: "flex", gap: 8, alignItems: "center", font: `400 13.5px ${FB}`, color: it.done ? C.mist : C.ice }}>
              {it.done ? <span style={{ color: C.push, display: "flex" }}><Icon e="check" s={15} strokeWidth={2.6} /></span>
                : <span style={{ width: 13, height: 13, margin: 1, borderRadius: 99, border: `2px solid ${C.mistDim}`, flexShrink: 0 }} />}{it.text}</div>
          ))}
        </div>
        <div style={{ font: `400 12.5px/1.4 ${FB}`, color: C.mistDim, marginTop: 10 }}>{LEVELS[next.to].perk}</div>
      </>}
    </Card>
  );
}

// Customers who made you a favorite — they get you first when they book.
function RegularsSheet({ onClose }) {
  const { state } = useStore();
  const [rows, setRows] = useState(null);
  useEffect(() => {
    if (!isLive(state)) { setRows([{ id: "a", name: "Jane", jobs: 4, last: Date.now() - 6 * 864e5, address: "1420 Woodland Ave" }, { id: "b", name: "Tom", jobs: 2, last: Date.now() - 20 * 864e5, address: "512 N 21st Ave E" }]); return; }
    listRegulars(state.userId).then(({ data }) => setRows(data || []));
  }, []);
  return (
    <Sheet onClose={onClose}>
      <h3 style={{ ...H(24), margin: "0 0 4px" }}>Your regulars</h3>
      <p style={{ ...sub, fontSize: 14, marginBottom: 14 }}>Customers who saved you as a favorite. When they book and you're online, you get it alone for 2 minutes before anyone else.</p>
      {!rows ? <Skeleton h={60} r={14} /> : rows.length === 0 ? (
        <div style={{ padding: "16px 14px", font: `400 14px/1.45 ${FB}`, color: C.mist, background: C.slate, border: `1px solid ${C.line}`, borderRadius: 14 }}>
          No regulars yet. After a job, customers can tap the heart on their receipt. Good photos and a clean edge are what earn it.</div>
      ) : (
        <div style={{ display: "grid", gap: 8 }}>
          {rows.map((r) => (
            <div key={r.id} style={{ display: "flex", gap: 12, alignItems: "center", padding: "12px 14px", background: C.slate, border: `1px solid ${C.line}`, borderRadius: 14 }}>
              <div style={{ width: 38, height: 38, borderRadius: 99, background: C.amber + "22", color: C.amber, display: "grid", placeItems: "center", font: `700 15px ${FB}` }}>{(r.name || "?")[0]}</div>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ font: `600 15px ${FB}`, color: C.ice }}>{r.name}</div>
                <div style={{ font: `400 12.5px ${FB}`, color: C.mist, marginTop: 2, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                  {r.jobs} job{r.jobs === 1 ? "" : "s"} with you{r.last ? ` · last ${new Date(r.last).toLocaleDateString(undefined, { month: "short", day: "numeric" })}` : ""}{r.address ? ` · ${r.address}` : ""}</div>
              </div>
              <Icon e="heart" s={16} color={C.danger} />
            </div>
          ))}
        </div>
      )}
      <div style={{ height: 14 }} /><Btn full kind="dark" onClick={onClose}>Done</Btn>
    </Sheet>
  );
}

// Share a link that brings another plow owner to the Drive page, carrying the
// driver's real referral code so both earn when the new driver gets going.
async function inviteDriver(state, dispatch) {
  const origin = typeof window !== "undefined" ? window.location.origin : "https://driftplowing.com";
  let code = null;
  if (isLive(state) && state.userId) { try { const r = await loadReferral(state.userId); code = r?.code || null; } catch { /* ignore */ } }
  const url = code ? `${origin}/drive.html?ref=${encodeURIComponent(code)}` : `${origin}/drive.html`;
  const text = "I plow driveways through DRIFT. You pick the jobs, keep 80% plus a $10 call-out on each one, and get paid fast. Use my link and we both get a bonus.";
  try {
    if (navigator.share) { await navigator.share({ title: "Plow with DRIFT", text, url }); return; }
    await navigator.clipboard.writeText(`${text} ${url}`);
    dispatch({ type: "TOAST", msg: "Invite link copied — send it to a plow buddy" });
  } catch { /* share sheet closed */ }
}

// Report a problem during a job. Drivers can also give the job back (before plowing starts).
const PROBLEMS = [
  { id: "blocked", icon: "car", label: "Something's in the way", hint: "Car parked in the driveway, trash cans, a pile you can't move" },
  { id: "no_access", icon: "lock", label: "Can't get to the property", hint: "Gate locked, road closed, wrong address" },
  { id: "unsafe", icon: "warning", label: "Unsafe to plow", hint: "Ice, people or pets in the way, a hazard that wasn't marked" },
  { id: "damage", icon: "shield", label: "Something got damaged", hint: "Curb, lawn, mailbox, your truck. Report it right away" },
  { id: "other", icon: "chat", label: "Something else", hint: "Anything DRIFT should know" },
];
function ProblemSheet({ job, canRelease, onClose, onReleased }) {
  const { state, dispatch } = useStore();
  const [kind, setKind] = useState(null);
  const [note, setNote] = useState("");
  const [release, setRelease] = useState(false);
  const [busy, setBusy] = useState(false);
  const showRelease = canRelease && ["blocked", "no_access", "unsafe"].includes(kind);
  const send = async () => {
    setBusy(true);
    if (!isLive(state)) { dispatch({ type: "TOAST", msg: "Reported (demo)" }); onClose(); return; }
    try {
      const r = await reportIssue(job.jobId, kind, note, showRelease && release);
      dispatch({ type: "TOAST", msg: r.released ? "Job given back — DRIFT is finding another driver" : "Reported — the customer and DRIFT can see it" });
      if (r.released) onReleased?.(); else onClose();
    } catch (e) { dispatch({ type: "TOAST", msg: e.message }); setBusy(false); }
  };
  return (
    <Sheet onClose={onClose}>
      <h3 style={{ ...H(24), margin: "0 0 4px" }}>What's wrong?</h3>
      <p style={{ ...sub, fontSize: 14, marginBottom: 12 }}>It goes to the customer's chat and to DRIFT. If someone's hurt, call 911 first.</p>
      <div style={{ display: "grid", gap: 8 }}>
        {PROBLEMS.map((p) => {
          const on = kind === p.id;
          return (
            <button key={p.id} onClick={() => setKind(p.id)} aria-pressed={on} style={{ display: "flex", gap: 12, alignItems: "center", padding: "12px 14px", minHeight: 62,
              textAlign: "left", borderRadius: 14, cursor: "pointer", background: on ? C.amber + "14" : C.slate,
              border: `1.5px solid ${on ? C.amber : C.line}`, WebkitTapHighlightColor: "transparent" }}>
              <span style={{ color: on ? C.amber : C.mist, display: "flex" }}><Icon e={p.icon} s={20} /></span>
              <div style={{ flex: 1 }}><div style={{ font: `600 15px ${FB}`, color: C.ice }}>{p.label}</div>
                <div style={{ font: `400 12.5px/1.35 ${FB}`, color: C.mist, marginTop: 2 }}>{p.hint}</div></div>
            </button>
          );
        })}
      </div>
      {kind && <>
        <textarea value={note} onChange={(e) => setNote(e.target.value)} rows={3} maxLength={500} placeholder="Add a quick note (optional)"
          style={{ width: "100%", boxSizing: "border-box", marginTop: 12, padding: 12, borderRadius: 12, background: C.night2, border: `1px solid ${C.line}`,
            color: C.ice, font: `400 15px/1.4 ${FB}`, resize: "vertical" }} />
        {showRelease && (
          <label style={{ display: "flex", gap: 10, alignItems: "flex-start", marginTop: 12, padding: 12, borderRadius: 12, background: C.slate, border: `1px solid ${C.line}`, cursor: "pointer" }}>
            <input type="checkbox" checked={release} onChange={(e) => setRelease(e.target.checked)} style={{ width: 20, height: 20, marginTop: 1, accentColor: C.amber }} />
            <span style={{ font: `400 14px/1.4 ${FB}`, color: C.ice }}><b>I can't do this job — give it back.</b> It goes back to other drivers right away. No late cancel on your record.</span>
          </label>
        )}
        <div style={{ height: 12 }} />
        <Btn full kind={release && showRelease ? "danger" : "primary"} onClick={send} disabled={busy}>{busy ? "Sending…" : release && showRelease ? "Report and give job back" : "Send report"}</Btn>
      </>}
    </Sheet>
  );
}

// Year-to-date earnings, miles and the mileage deduction estimate, plus a CSV for taxes.
function TaxCard() {
  const { state, dispatch } = useStore();
  const LIVE = isLive(state);
  const year = new Date().getFullYear();
  const [rows, setRows] = useState(null);
  useEffect(() => {
    if (!LIVE) { setRows([{ completed_at: new Date().toISOString(), job_type: "driveway", address: "1420 Woodland Ave", driver_pay: 42, tip: 5, driver_miles: 3.1 },
      { completed_at: new Date().toISOString(), job_type: "driveway", address: "512 N 21st Ave E", driver_pay: 58, tip: 0, driver_miles: 4.4 }]); return; }
    driverYear(state.userId, year).then(({ data }) => setRows(data || []));
  }, [LIVE, state.userId]);
  if (!rows) return null;
  const earned = rows.reduce((t, r) => t + Number(r.driver_pay || 0) + Number(r.tip || 0), 0);
  const miles = rows.reduce((t, r) => t + Number(r.driver_miles || 0), 0);
  const deduction = rows.reduce((t, r) => t + Number(r.driver_miles || 0) * mileageRate(r.completed_at), 0);
  const money = (v) => `$${Math.round(v).toLocaleString()}`;
  const download = () => {
    const head = ["Date", "Job", "Address", "Pay", "Tip", "Total", "Miles", "Mileage deduction (est.)"];
    const esc = (v) => `"${String(v ?? "").replace(/"/g, '""')}"`;
    const lines = rows.map((r) => {
      const mi = Number(r.driver_miles || 0), pay = Number(r.driver_pay || 0), tip = Number(r.tip || 0);
      return [new Date(r.completed_at).toLocaleDateString("en-US"), kindLabel(r.job_type), r.address || "", pay.toFixed(2), tip.toFixed(2), (pay + tip).toFixed(2),
        mi.toFixed(1), (mi * mileageRate(r.completed_at)).toFixed(2)].map(esc).join(",");
    });
    const csv = [head.map(esc).join(","), ...lines, "", `${esc("Totals")},,,,,${esc(earned.toFixed(2))},${esc(miles.toFixed(1))},${esc(deduction.toFixed(2))}`].join("\n");
    const blob = new Blob([csv], { type: "text/csv" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob); a.download = `DRIFT-${year}-earnings-and-miles.csv`;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
    dispatch({ type: "TOAST", msg: "Downloaded — give it to whoever does your taxes" });
  };
  return (
    <Card style={{ marginBottom: S.lg }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline" }}>
        <Eyebrow color={C.mist}>{year} for taxes</Eyebrow>
        <span style={{ font: `500 12.5px ${FB}`, color: C.mistDim }}>{rows.length} job{rows.length === 1 ? "" : "s"}</span>
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(3,1fr)", gap: 8, margin: "12px 0 10px" }}>
        {[[money(earned), "Earned"], [`${miles.toFixed(miles < 100 ? 1 : 0)}`, "Miles on jobs"], [money(deduction), "Mileage deduction"]].map(([v, l], i) => (
          <div key={l}><div style={{ font: `800 24px/1 ${FD}`, color: i === 2 ? C.push : C.ice }}>{v}</div>
            <div style={{ font: `400 12.5px ${FB}`, color: C.mist, marginTop: 4 }}>{l}</div></div>
        ))}
      </div>
      <div style={{ font: `400 12.5px/1.45 ${FB}`, color: C.mistDim }}>
        Miles are logged from your phone's GPS while you're on a DRIFT job. The deduction uses the IRS standard mileage rate (76¢ a mile since July 2026) and is an estimate. Stripe sends your 1099. Ask a tax pro what you can claim.</div>
      <button onClick={download} disabled={!rows.length} style={{ ...miniBtn, width: "100%", minHeight: 46, marginTop: 12, display: "flex", alignItems: "center", justifyContent: "center", gap: 8, opacity: rows.length ? 1 : .5 }}>
        <Icon e="download" s={16} /> Download {year} spreadsheet (CSV)</button>
    </Card>
  );
}

// Miles driven on the current job, from GPS fixes (kept across page reloads).
const milesKey = (jobId) => `drift.miles.${jobId}`;
function addJobMiles(jobId, prev, next) {
  if (!jobId || !prev || !next) return;
  const mi = milesBetween(prev, next);
  if (mi == null || mi < 0.015 || mi > 3) return; // ignore GPS jitter and jumps
  try { const cur = Number(localStorage.getItem(milesKey(jobId)) || 0); localStorage.setItem(milesKey(jobId), String(cur + mi)); } catch { /* private mode */ }
}
function jobMiles(jobId) { try { return Number(localStorage.getItem(milesKey(jobId)) || 0); } catch { return 0; } }

// Snowblower / shovel drivers: has DRIFT approved the license yet? Checks when the app
// opens or comes back to the front, and every 45 seconds while they wait.
function useCrewStatus() {
  const { state, dispatch } = useStore();
  const wait = crewWait(state);
  const on = isLive(state) && (isHandCrew(state.driver.tools) || wait), ready = state.driver.crewReady === true && !wait;
  useEffect(() => {
    if (!on) return;
    let live = true;
    const load = () => driverDocsOrNull(state.userId).then((docs) => {
      if (!live || !docs) return;   // no signal: keep what we knew
      const l = docs.find((d) => d.kind === "license");
      dispatch({ type: "DRIVER_PATCH", patch: { crewReady: handCrewReady(docs), license: l?.status || "missing", licenseNote: l?.note || "" } });
    }).catch(() => {});
    load();
    const back = () => { if (document.visibilityState === "visible") load(); };
    document.addEventListener("visibilitychange", back);
    const iv = ready ? null : setInterval(load, 45000);
    return () => { live = false; document.removeEventListener("visibilitychange", back); if (iv) clearInterval(iv); };
  }, [on, ready, state.userId]);
}

// Shown instead of "Go online" until the license is approved.
function CrewHoldCard({ onGoAccount }) {
  const { state } = useStore();
  const { license, licenseNote } = state.driver, crewNow = myCrew(state);
  const note = (title, body) => (
    <div role="status" style={{ marginBottom: 14, padding: "16px", borderRadius: 18, background: C.plow + "14", border: `1.5px solid ${C.plow}66` }}>
      <div style={{ font: `700 17px ${FB}`, color: C.ice }}>{title}</div>
      <p style={{ font: `400 14px/1.5 ${FB}`, color: C.mist, margin: "6px 0 0" }}>{body}</p></div>);
  if (crewGiven(state)) return note(`${crewNow.company.name} hands out the jobs`, "When you get one, it opens here by itself. Turn on notifications so you don't miss it.");
  if (crewWait(state) && license === "approved") return note(`We're checking ${crewNow.company.name}`, "Your license is approved. You can start as soon as the company is.");
  if (license === undefined) return <div style={{ marginBottom: 14 }}><Skeleton h={68} r={18} /></div>;
  const wait = license === "pending";
  return (
    <div role="status" style={{ marginBottom: 14, padding: "16px", borderRadius: 18, background: C.amber + "14", border: `1.5px solid ${C.amber}66` }}>
      <div style={{ display: "flex", alignItems: "center", gap: 9, font: `700 17px ${FB}`, color: C.ice }}>
        <span style={{ color: C.amber, display: "flex" }}><Icon e={wait ? "hourglass" : "warning"} s={18} /></span>
        {wait ? "We're checking your license" : license === "rejected" ? "We need a new license photo" : crewNow?.me.role === "owner" ? "Want to plow too? Add your license" : "Add your license"}</div>
      <p style={{ font: `400 14px/1.5 ${FB}`, color: C.mist, margin: "8px 0 0" }}>
        {wait ? "You can go online as soon as it's approved. Turn on notifications below and we'll let you know."
          : license === "rejected" ? (licenseNote || "The last one didn't work. Send a clear photo of the front.") : "DRIFT checks it before your first job."}</p>
      {!wait && <div style={{ marginTop: 12 }}><Btn full kind="good" onClick={onGoAccount}>Add a photo</Btn></div>}
    </div>
  );
}

function DriverApp() {
  const { state } = useStore();
  useCrewStatus();
  const reloadCrew = useCrewSync(), crewNow = myCrew(state), boss = crewNow?.me.role === "owner";
  const [joining, setJoining] = useState(joinCode);
  useEffect(() => { if (joining && crewNow) { forgetJoin(); setJoining(null); } }, [joining, !!crewNow]);
  const [tab, setTab] = useState("drive");
  // Just signed up a company: start on the Crew tab, where the invite link is.
  useEffect(() => { try { if (boss && sessionStorage.getItem("drift.openCrew")) { sessionStorage.removeItem("drift.openCrew"); setTab("crew"); } } catch { /* ignore */ } }, [boss]);
  const [sub, setSub] = useState(null);
  const driverTabs = [
    { id: "drive", label: "Drive", icon: "plowtruck" },
    ...(boss ? [{ id: "crew", label: "Crew", icon: "handshake" }] : []),
    { id: "earn", label: "Earnings", icon: "cash" },
    { id: "account", label: "Account", icon: "id" },
  ];
  const openTab = (t) => { setSub(null); setTab(t); };
  const link = useDeepLink();
  useEffect(() => { if (link.checkin) { openTab("drive"); consumeLink("checkin"); } }, [link.checkin]);
  useEffect(() => { if (link.go === "crew" && boss) { openTab("crew"); consumeLink("go"); } }, [link.go, boss]);
  return (
    <>
      <div style={{ padding: "0 20px", flex: 1 }}>
        {sub === "referral" ? <DriverReferral onBack={() => setSub(null)} />
          : <>
            {tab === "crew" && boss && <CrewScreen k="home" reload={reloadCrew} />}
            {(tab === "drive" || (tab === "crew" && !boss)) && <DriverDrive onGoAccount={() => openTab("account")} />}
            {tab === "earn" && <DriverEarnings onReferral={() => setSub("referral")} />}
            {tab === "account" && <DriverAccount reloadCrew={reloadCrew} onReferral={() => setSub("referral")} />}
          </>}
        {joining && !crewNow && state.crew?.ready && <CrewScreen k="joinSheet" code={joining} reload={reloadCrew} onClose={() => { forgetJoin(); setJoining(null); }} />}
      </div>
      <TabBar tabs={driverTabs} active={tab} onChange={openTab} />
    </>
  );
}

// ---- Job alerts + "Add to Home Screen" --------------------------------------
// Facebook / Instagram open links in their own browser, which can't add to the Home Screen.
const inAppBrowser = () => typeof navigator !== "undefined" && /FBAN|FBAV|FB_IAB|Instagram|Messenger/i.test(navigator.userAgent);

// Which browser are they in? Each one hides "Add to Home Screen" somewhere different.
function browserKind() {
  if (typeof navigator === "undefined") return "desktop";
  const ua = navigator.userAgent;
  if (inAppBrowser()) return "inapp";
  if (isIOS()) return /CriOS/.test(ua) ? "ios-chrome" : /FxiOS|EdgiOS|OPiOS|DuckDuckGo/.test(ua) ? "ios-other" : "ios-safari";
  if (/SamsungBrowser/.test(ua)) return "samsung";
  if (/Android/.test(ua)) return /Firefox/.test(ua) ? "android-firefox" : "android-chrome";
  return "desktop";
}

// ---- little pictures of the browser buttons, with the one to tap highlighted ----
const TapRing = ({ children, round }) => (
  <span style={{ position: "relative", display: "inline-grid", placeItems: "center" }}>
    <span style={{ position: "absolute", inset: -5, borderRadius: round ? "50%" : 12, border: `2px solid ${C.amber}`, animation: "pulse 1.6s ease-in-out infinite" }} />
    {children}
  </span>
);
const ShotBox = ({ children, pad = "10px 12px", align = "center" }) => (
  <div aria-hidden style={{ marginTop: 8, background: C.slate, border: `1px solid ${C.line}`, borderRadius: 14, padding: pad,
    display: "flex", alignItems: "center", justifyContent: align, gap: 10, overflow: "hidden" }}>{children}</div>
);
const MenuRow = ({ icon, label, hot, last }) => (
  <div style={{ display: "flex", alignItems: "center", gap: 10, padding: "8px 4px", width: "100%", opacity: hot ? 1 : .38,
    borderBottom: last ? "none" : `1px solid ${C.lineSoft}`, position: "relative" }}>
    <span style={{ font: `500 14px ${FB}`, color: C.ice, flex: 1 }}>{label}</span>
    {icon && <span style={{ color: C.ice, display: "flex" }}>{icon}</span>}
    {hot && <span style={{ position: "absolute", inset: "1px -6px", borderRadius: 10, border: `2px solid ${C.amber}`, animation: "pulse 1.6s ease-in-out infinite" }} />}
  </div>
);
const dots = <span style={{ font: `800 18px/1 ${FB}`, letterSpacing: ".05em", color: C.ice }}>•••</span>;
const plusSquare = <span style={{ width: 18, height: 18, border: `1.8px solid ${C.ice}`, borderRadius: 5, display: "grid", placeItems: "center", font: `700 14px/1 ${FB}` }}>+</span>;
const urlPill = (w = "auto") => (
  <span style={{ flex: w === "auto" ? 1 : "none", background: C.night2, border: `1px solid ${C.line}`, borderRadius: 999, padding: "8px 14px",
    font: `500 13px ${FB}`, color: C.mist, textAlign: "center", whiteSpace: "nowrap" }}>driftplowing.com</span>
);
const ShotSafariBar = () => <ShotBox>{urlPill()}<TapRing round>{dots}</TapRing></ShotBox>;
const ShotSafariMenu = () => <ShotBox pad="4px 12px"><div style={{ width: "100%" }}><MenuRow label="Bookmarks" /><MenuRow label="Share" hot icon={<Icon e="share" s={16} />} /><MenuRow label="Reader" last /></div></ShotBox>;
const ShotShareSheet = () => <ShotBox pad="4px 12px"><div style={{ width: "100%" }}><MenuRow label="Add to Favorites" /><MenuRow label="Add to Home Screen" hot icon={plusSquare} /><MenuRow label="Find on Page" last /></div></ShotBox>;
const ShotWebAppAdd = () => (
  <ShotBox pad="10px 12px" align="space-between">
    <span style={{ display: "flex", alignItems: "center", gap: 10 }}>
      <span style={{ width: 40, height: 22, borderRadius: 999, background: C.push, position: "relative" }}>
        <span style={{ position: "absolute", right: 2, top: 2, width: 18, height: 18, borderRadius: "50%", background: "#fff" }} /></span>
      <span style={{ font: `500 14px ${FB}`, color: C.ice }}>Open as Web App</span>
    </span>
    <TapRing><span style={{ font: `700 15px ${FB}`, color: C.plow, padding: "2px 6px" }}>Add</span></TapRing>
  </ShotBox>
);
const ShotIcon = () => (
  <ShotBox>
    <span style={{ display: "grid", justifyItems: "center", gap: 4 }}>
      <TapRing><DriftMark s={46} radius={12} /></TapRing>
      <span style={{ font: `500 11px ${FB}`, color: C.ice }}>DRIFT</span>
    </span>
  </ShotBox>
);
const ShotChromeIosBar = () => <ShotBox>{urlPill()}<TapRing round><span style={{ color: C.ice, display: "flex" }}><Icon e="share" s={18} /></span></TapRing></ShotBox>;
const ShotAndroidBar = () => <ShotBox>{urlPill()}<TapRing round><span style={{ font: `800 20px/1 ${FB}`, color: C.ice, padding: "0 4px" }}>⋮</span></TapRing></ShotBox>;
const ShotAndroidMenu = ({ label = "Add to Home screen" }) => <ShotBox pad="4px 12px"><div style={{ width: "100%" }}><MenuRow label="New tab" /><MenuRow label={label} hot icon={plusSquare} /><MenuRow label="Settings" last /></div></ShotBox>;
const ShotInstall = ({ word = "Install" }) => <ShotBox align="flex-end"><span style={{ font: `500 14px ${FB}`, color: C.mist, marginRight: "auto" }}>DRIFT</span><span style={{ font: `600 14px ${FB}`, color: C.mist }}>Cancel</span><TapRing><span style={{ font: `700 14px ${FB}`, color: C.plow, padding: "2px 6px" }}>{word}</span></TapRing></ShotBox>;
const ShotSamsungBar = () => (
  <ShotBox align="space-around">{["‹", "›", "⌂"].map((g) => <span key={g} style={{ font: `600 20px/1 ${FB}`, color: C.mistDim }}>{g}</span>)}
    <TapRing><span style={{ display: "grid", gap: 3, padding: "3px 2px" }}>{[0, 1, 2].map((i) => <span key={i} style={{ width: 18, height: 2.5, borderRadius: 2, background: C.ice }} />)}</span></TapRing></ShotBox>
);
const ShotSamsungMenu = () => <ShotBox pad="4px 12px"><div style={{ width: "100%" }}><MenuRow label="Bookmarks" /><MenuRow label="Add page to" hot /><MenuRow label="Downloads" last /></div></ShotBox>;
const ShotSamsungTo = () => <ShotBox pad="4px 12px"><div style={{ width: "100%" }}><MenuRow label="Bookmarks" /><MenuRow label="Home screen" hot icon={plusSquare} last /></div></ShotBox>;

// "Add DRIFT to your Home Screen": step-by-step for the browser they're actually in, with pictures.
function InstallSheet({ onClose }) {
  const kind = browserKind();
  const [copied, setCopied] = useState(false);
  const copyLink = async () => { try { await navigator.clipboard.writeText("https://driftplowing.com"); setCopied(true); } catch { /* ignore */ } };
  const step = (n, text, pic, note) => (
    <div style={{ display: "flex", gap: 12, alignItems: "flex-start", padding: "10px 0", borderTop: n > 1 ? `1px solid ${C.lineSoft}` : "none" }}>
      <div style={{ width: 26, height: 26, borderRadius: 8, background: C.amber, flexShrink: 0, display: "grid", placeItems: "center",
        font: `700 13px ${FB}`, color: C.onAmber, marginTop: 1 }}>{n}</div>
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ font: `500 15px/1.45 ${FB}`, color: C.ice }}>{text}</div>
        {note && <div style={{ font: `400 13px/1.4 ${FB}`, color: C.mist, marginTop: 3 }}>{note}</div>}
        {pic}
      </div>
    </div>
  );
  const down = (label) => (   // points at the browser's own toolbar, below the page
    <div aria-hidden style={{ display: "flex", justifyContent: "flex-end", alignItems: "center", gap: 6, marginTop: 8, color: C.amber, font: `600 13px ${FB}` }}>
      {label}<span style={{ display: "inline-block", animation: "nudgeDown 1s ease-in-out infinite", fontSize: 20, lineHeight: 1 }}>↓</span>
    </div>
  );
  const copyBtn = (where) => (
    <button onClick={copyLink} style={{ ...miniBtn, width: "100%", minHeight: 44, marginTop: 8 }}>
      <Icon e="link" s={15} /> {copied ? `Link copied — paste it in ${where}` : "Copy the link"}</button>
  );
  const steps = {
    "ios-safari": <>
      {step(1, <>Tap <b>•••</b> next to the address bar at the bottom of Safari.</>, <ShotSafariBar />, "See a Share button instead? Tap it and skip to step 3.")}
      {step(2, <>Tap <b>Share</b>.</>, <ShotSafariMenu />)}
      {step(3, <>Scroll down and tap <b>Add to Home Screen</b>.</>, <ShotShareSheet />)}
      {step(4, <>Keep <b>Open as Web App</b> on, then tap <b>Add</b>.</>, <ShotWebAppAdd />)}
      {step(5, <>Open DRIFT from the new icon and tap <b>Turn on notifications</b>.</>, <ShotIcon />)}
      {down("••• is down here")}
    </>,
    "ios-chrome": <>
      {step(1, <>Tap the <b>Share</b> button in the address bar at the top.</>, <ShotChromeIosBar />)}
      {step(2, <>Tap <b>Add to Home Screen</b>. You may need to scroll or tap <b>More</b>.</>, <ShotShareSheet />)}
      {step(3, <>Tap <b>Add</b>, then open DRIFT from the new icon and turn on notifications.</>, <ShotIcon />)}
    </>,
    "ios-other": <>
      {step(1, <>This browser can't add DRIFT to your Home Screen. Open <b>driftplowing.com</b> in <b>Safari</b>.</>, copyBtn("Safari"))}
      {step(2, <>In Safari, tap <b>•••</b> → <b>Share</b> → <b>Add to Home Screen</b> → <b>Add</b>.</>, <ShotSafariBar />)}
    </>,
    inapp: <>
      {step(1, <>You're in the Facebook or Instagram browser, which can't do this. Tap <b>{isIOS() ? "•••" : "⋮"}</b> at the top and choose <b>{isIOS() ? "Open in Safari" : "Open in Chrome"}</b>.</>, copyBtn(isIOS() ? "Safari" : "Chrome"))}
      {step(2, <>Then tap this button again for the next steps.</>)}
    </>,
    samsung: <>
      {step(1, <>Tap the <b>menu</b> button at the bottom right.</>, <ShotSamsungBar />)}
      {step(2, <>Tap <b>Add page to</b>.</>, <ShotSamsungMenu />)}
      {step(3, <>Tap <b>Home screen</b>, then <b>Add</b>.</>, <ShotSamsungTo />)}
      {step(4, <>Open DRIFT from the new icon and tap <b>Turn on notifications</b>.</>, <ShotIcon />)}
      {down("Menu is down here")}
    </>,
    "android-chrome": <>
      {step(1, <>Tap <b>⋮</b> at the top right of Chrome.</>, <ShotAndroidBar />)}
      {step(2, <>Tap <b>Add to Home screen</b> (or <b>Install app</b>).</>, <ShotAndroidMenu />)}
      {step(3, <>Tap <b>Install</b>, then open DRIFT from the new icon.</>, <ShotInstall />)}
    </>,
    "android-firefox": <>
      {step(1, <>Tap <b>⋮</b> (top or bottom right).</>, <ShotAndroidBar />)}
      {step(2, <>Tap <b>Add app to Home screen</b> (or <b>Install</b>).</>, <ShotAndroidMenu label="Add app to Home screen" />)}
      {step(3, <>Tap <b>Add</b>, then open DRIFT from the new icon.</>, <ShotInstall word="Add" />)}
    </>,
    desktop: <>
      {step(1, <>Open <b>driftplowing.com</b> on your phone and tap <b>Add DRIFT to your Home Screen</b> there.</>, copyBtn("a text to yourself"))}
    </>,
  }[kind];
  return (
    <Sheet onClose={onClose}>
      <style>{`@keyframes nudgeDown{0%,100%{transform:translateY(0)}50%{transform:translateY(5px)}}`}</style>
      <h3 style={{ ...H(24), margin: "0 0 4px" }}>Add DRIFT to your Home Screen</h3>
      <p style={{ ...sub, marginBottom: 6 }}>It opens full screen like a regular app, one tap away{kind.startsWith("ios") ? ", and on iPhone it's how notifications work" : ""}. Takes about 20 seconds.</p>
      {steps}
      <div style={{ marginTop: 12 }}><Btn full kind="dark" onClick={onClose}>Got it</Btn></div>
    </Sheet>
  );
}

// "Get the app" card: 1) add to Home Screen  2) turn on notifications.
// Shows until both are done (or they tap Later — then it comes back in a few days).
function AppSetupCard({ role = "rider", onShown }) {
  const { state, dispatch } = useStore();
  const [, bump] = useState(0);
  const [pushOn, setPushOn] = useState(null); // null = still checking
  const [howTo, setHowTo] = useState(false);
  const [busy, setBusy] = useState(false);
  const [later, setLater] = useState(() => {
    try { return Number(localStorage.getItem("drift.setupLater") || 0) > Date.now(); } catch { return false; }
  });
  useEffect(() => onInstallChange(() => bump((x) => x + 1)), []);
  useEffect(() => { pushEnabled().then(setPushOn).catch(() => setPushOn(false)); }, []);
  const installed = isStandalone();
  const needsInstallFirst = isIOS() && !installed;           // iPhone: notifications only work from the Home Screen app
  const canPush = pushSupported() && !needsInstallFirst;
  const hide = later || pushOn === null || (installed && pushOn) || (installed && !pushSupported());
  useEffect(() => { onShown?.(!hide); }, [hide]);
  if (hide) return null;

  const install = async () => { if (canPromptInstall()) await promptInstall(); else setHowTo(true); };
  const turnOn = async () => {
    if (!canPush) { setHowTo(true); return; }
    setBusy(true);
    try { await enablePush(state.userId); setPushOn(true);
      dispatch({ type: "TOAST", msg: role === "driver" ? "Job alerts are on for this phone" : earnNotify(state) ? "Notifications on — 10% off your next plow is saved" : "Notifications on — we'll tell you when your plow is coming" }); }
    catch (e) { dispatch({ type: "TOAST", msg: e.message }); }
    setBusy(false);
  };
  const snooze = () => { setLater(true); try { localStorage.setItem("drift.setupLater", String(Date.now() + 3 * 864e5)); } catch { /* ignore */ } };

  const item = (n, done, title, body, action) => (
    <div style={{ display: "flex", gap: 12, alignItems: "center", padding: "11px 0", borderTop: n > 1 ? `1px solid ${C.lineSoft}` : "none" }}>
      <div style={{ width: 28, height: 28, borderRadius: 9, flexShrink: 0, display: "grid", placeItems: "center",
        background: done ? C.push + "22" : C.night2, color: done ? C.push : C.ice, font: `700 13px ${FB}` }}>
        {done ? <Icon e="check" s={15} strokeWidth={2.4} /> : n}</div>
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ font: `600 14px ${FB}`, color: done ? C.mist : C.ice, textDecoration: done ? "line-through" : "none" }}>{title}</div>
        {!done && <div style={{ font: `400 12.5px/1.35 ${FB}`, color: C.mist, marginTop: 2 }}>{body}</div>}
      </div>
      {!done && action}
    </div>
  );
  const small = { ...miniBtn, minHeight: 38, padding: "0 13px", fontSize: 13, flexShrink: 0 };
  return (
    <div style={{ marginBottom: 12, background: C.slate, border: `1px solid ${C.amber}55`, borderRadius: 16, padding: "13px 14px 4px" }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 8, font: `600 15px ${FB}`, color: C.ice }}>
          <span style={{ color: C.amber, display: "flex" }}><Icon e="mobile" s={17} /></span> Get the DRIFT app</div>
        <button onClick={snooze} style={{ background: "none", border: "none", color: C.mistDim, cursor: "pointer", font: `500 12.5px ${FB}`, padding: 4 }}>Later</button>
      </div>
      {item(1, installed, "Add to your Home Screen", "Opens like a real app, one tap away.",
        <button onClick={install} style={{ ...small, background: C.amber, color: C.onAmber, border: "none" }}>{canPromptInstall() ? "Install" : "Show me"}</button>)}
      {item(2, !!pushOn, "Turn on notifications",
        needsInstallFirst ? "On iPhone, do step 1 first, then open DRIFT from your Home Screen."
          : role === "driver" ? "Get new jobs even when DRIFT is closed." : "Know when your plow is on the way, plus snow alerts.",
        <button onClick={turnOn} disabled={busy} style={small}>{busy ? "…" : needsInstallFirst ? "How" : "Turn on"}</button>)}
      {howTo && <InstallSheet onClose={() => setHowTo(false)} />}
    </div>
  );
}

// Shown when a driver goes online without job alerts set up. Strong nudge, skippable.
function GoOnlineNudge({ onClose, onGo }) {
  const { state, dispatch } = useStore();
  const [, bump] = useState(0);
  const [pushOn, setPushOn] = useState(false);
  const [busy, setBusy] = useState(false);
  const [howTo, setHowTo] = useState(false);
  useEffect(() => onInstallChange(() => bump((x) => x + 1)), []);
  useEffect(() => { pushEnabled().then(setPushOn).catch(() => {}); }, []);
  const installed = isStandalone(), ios = isIOS();
  const needsInstallFirst = ios && !installed;
  const install = async () => { if (canPromptInstall()) await promptInstall(); else setHowTo(true); };
  const turnOn = async () => {
    if (needsInstallFirst || !pushSupported()) { setHowTo(true); return; }
    setBusy(true);
    try { await enablePush(state.userId); setPushOn(true); dispatch({ type: "TOAST", msg: "Job alerts are on for this phone" }); }
    catch (e) { dispatch({ type: "TOAST", msg: e.message }); }
    setBusy(false);
  };
  const ready = pushOn && (installed || !ios);
  const row = (n, done, title, body, action) => (
    <div style={{ display: "flex", gap: 12, alignItems: "center", padding: "14px 0", borderTop: n > 1 ? `1px solid ${C.lineSoft}` : "none" }}>
      <div style={{ width: 32, height: 32, borderRadius: 10, flexShrink: 0, display: "grid", placeItems: "center",
        background: done ? C.push + "22" : C.night2, border: `1px solid ${done ? C.push + "55" : C.line}`, color: done ? C.push : C.ice, font: `700 14px ${FB}` }}>
        {done ? <Icon e="check" s={16} strokeWidth={2.4} /> : n}</div>
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ font: `600 15.5px ${FB}`, color: done ? C.mist : C.ice }}>{title}</div>
        {!done && <div style={{ font: `400 13.5px/1.4 ${FB}`, color: C.mist, marginTop: 3 }}>{body}</div>}
      </div>
      {!done && action}
    </div>
  );
  const small = { ...miniBtn, minHeight: 42, padding: "0 15px", fontSize: 14, flexShrink: 0 };
  return (
    <Sheet onClose={onClose}>
      <h3 style={{ ...H(26), margin: "0 0 6px" }}>Don't miss jobs</h3>
      <p style={{ ...sub, margin: "0 0 6px" }}>Jobs go to whoever taps first. With alerts on, DRIFT rings your phone for new jobs and storm heads-ups, even when the app is closed.</p>
      {row(1, installed || !ios, "Add DRIFT to your Home Screen", ios ? "Needed on iPhone for notifications. Takes 20 seconds." : "Opens like a normal app, one tap away.",
        <button onClick={install} style={{ ...small, background: C.amber, color: C.onAmber, border: "none" }}>{canPromptInstall() ? "Install" : "Show me"}</button>)}
      {row(2, pushOn, "Turn on notifications", needsInstallFirst ? "Do step 1, then open DRIFT from your Home Screen." : "New jobs, check-in reminders and storm alerts.",
        <button onClick={turnOn} disabled={busy} style={small}>{busy ? "…" : needsInstallFirst ? "How" : "Turn on"}</button>)}
      <div style={{ display: "grid", gap: 8, marginTop: 14 }}>
        <Btn full kind={ready ? "good" : "primary"} onClick={onGo}>{ready ? "Go online" : "Go online anyway"}</Btn>
        {!ready && <p style={{ font: `400 12.5px/1.4 ${FB}`, color: C.mistDim, margin: 0, textAlign: "center" }}>Without alerts you'll only see jobs while DRIFT is open on your screen.</p>}
      </div>
      {howTo && <InstallSheet onClose={() => setHowTo(false)} />}
    </Sheet>
  );
}

function DriverAlertsCard() {
  const { state, dispatch } = useStore();
  const [, bump] = useState(0);
  const [pushOn, setPushOn] = useState(false);
  const [busy, setBusy] = useState(false);
  const [howTo, setHowTo] = useState(false);
  const [testing, setTesting] = useState(false);
  const testTimer = useRef(null);
  useEffect(() => () => { clearTimeout(testTimer.current); stopRing(); }, []); // tidy up on unmount
  useEffect(() => onInstallChange(() => bump((x) => x + 1)), []);
  useEffect(() => { pushEnabled().then(setPushOn); }, []);
  const installed = isStandalone();
  const install = async () => { if (canPromptInstall()) await promptInstall(); else setHowTo(true); };
  const turnOnPush = async () => {
    setBusy(true);
    try { await enablePush(state.userId); setPushOn(true); dispatch({ type: "TOAST", msg: "Job alerts are on for this phone" }); }
    catch (e) { dispatch({ type: "TOAST", msg: e.message }); }
    setBusy(false);
  };
  const testRing = () => {
    // Always clear any pending auto-stop first, so a stale timer can't kill a new ring.
    clearTimeout(testTimer.current);
    if (testing) { stopRing(); setTesting(false); return; }
    startRing(); setTesting(true);
    testTimer.current = setTimeout(() => { stopRing(); setTesting(false); }, 4000);
  };
  const row = { display: "flex", alignItems: "center", gap: 12, padding: "12px 0", borderTop: `1px solid ${C.lineSoft}` };
  const small = { ...miniBtn, minHeight: 36, padding: "0 12px", fontSize: 13, flexShrink: 0 };
  const canPush = pushSupported() && !(isIOS() && !installed);
  return (
    <div style={{ marginTop: 14, background: C.slate, border: `1px solid ${C.line}`, borderRadius: 16, padding: "14px 16px 4px" }}>
      <div style={{ font: `600 15px ${FB}`, color: C.ice }}>Job alerts</div>
      <div style={{ ...row, borderTop: "none", paddingTop: 8 }}>
        <span style={{ color: C.amber, display: "flex" }}><Icon e="bell" s={18} /></span>
        <div style={{ flex: 1, font: `400 13.5px/1.4 ${FB}`, color: C.mist }}>{testing ? "Ringing now. Can't hear it? Turn your volume up and check silent mode." : "Rings and vibrates for new jobs while DRIFT is open. Your screen stays on while you're online."}</div>
        <button onClick={testRing} style={small}>{testing ? "Stop" : "Test ring"}</button>
      </div>
      {!installed && (
        <div style={row}>
          <span style={{ color: C.plow, display: "flex" }}><Icon e="download" s={18} /></span>
          <div style={{ flex: 1, font: `400 13.5px/1.4 ${FB}`, color: C.mist }}>Add DRIFT to your Home Screen so it opens like an app.</div>
          <button onClick={install} style={small}>{canPromptInstall() ? "Install" : "How"}</button>
        </div>
      )}
      <div style={row}>
        <span style={{ color: pushOn ? C.push : C.mist, display: "flex" }}><Icon e={pushOn ? "checkfill" : "mobile"} s={18} /></span>
        <div style={{ flex: 1, font: `400 13.5px/1.4 ${FB}`, color: C.mist }}>
          {pushOn ? "Alerts when DRIFT is closed are on for this phone. No sound on them? In your phone's settings, open Notifications, then DRIFT, and turn on Sounds. No Sounds switch there? Delete DRIFT from your Home Screen, add it again, then turn notifications back on."
            : canPush ? "Get a notification for new jobs even when DRIFT is closed."
            : isIOS() && !installed ? "On iPhone, add DRIFT to your Home Screen first to get alerts when it's closed."
            : "This browser can't show alerts when DRIFT is closed."}</div>
        {!pushOn && canPush && isLive(state) && <button onClick={turnOnPush} disabled={busy} style={small}>{busy ? "…" : "Turn on"}</button>}
      </div>
      {howTo && <InstallSheet onClose={() => setHowTo(false)} />}
    </div>
  );
}

// ---- Driver: nearby jobs, queue (up to 3) and scheduled routes ----------------
const jobLL = (j) => j?.property?.center?.lat != null ? j.property.center
  : j?.lat != null ? { lat: j.lat, lng: j.lng } : j?.property?.lat != null ? { lat: j.property.lat, lng: j.property.lng } : null;
const miText = (mi) => `${mi < 10 ? mi.toFixed(1) : Math.round(mi)} mi`;

function JobRow({ job, here, onClick, right, sub, num }) {
  const { state } = useStore();
  const pay = driverNetPay(job.quote, state.driver);
  const dr = driveEstimate(here, jobLL(job));
  const jt = JOB_TYPES[job.jobType || "driveway"];
  const sqft = job.jobType === "sidewalk" ? job.quote?.sqft : job.property?.sqft || job.quote?.sqft;
  // Hide the exact address until the driver has committed to this job (anti-cut-out).
  // A scheduled job the driver has ALREADY claimed (it's on their route) counts as
  // committed — they need the address and directions to actually do it.
  const mineClaimed = job.state === "scheduled" && job.driverId && job.driverId === state.userId;
  const preAccept = !mineClaimed && !["accepted", "enroute", "plowing", "arrived_done"].includes(job.state);
  const ll = jobLL(job);
  const area = preAccept ? ((ll && cityById(cityForPoint(ll.lat, ll.lng))?.name) || "Nearby area") : (job.property?.addr || job.address || "Nearby");
  const addOns = addOnWords(job.jobType || "driveway", job.quote, job.quote?.offer);   // " + shoveling + salt"
  const bits = [sub, dr ? miText(dr.mi) : null, job.jobType === "sidewalk" && !addOns ? `${jt.label}${job.quote?.sqft ? ` · ${job.quote.sqft.toLocaleString()} sq ft` : ""}` : jt.basis === "area" && sqft ? `${sqft.toLocaleString()} sq ft` : addOns ? null : jt.label,
    job.quote?.depthMult > 1 ? `${job.quote.depthLabel} snow` : null].filter(Boolean);
  return (
    <div onClick={onClick} role={onClick ? "button" : undefined} style={{ minWidth: 0, display: "flex", gap: 12, alignItems: "center", padding: "12px 14px",
      background: C.slate, border: `1px solid ${C.line}`, borderRadius: 14, cursor: onClick ? "pointer" : "default", WebkitTapHighlightColor: "transparent" }}>
      {num != null && <div aria-label={`Stop ${num}`} style={{ width: 30, height: 30, borderRadius: 99, flex: "none", display: "grid", placeItems: "center",
        background: C.amber, color: C.onAmber, font: `800 16px/1 ${FD}` }}>{num}</div>}
      <div style={{ font: `800 26px/1 ${FD}`, color: C.ice, minWidth: 58 }}>${pay}</div>
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ font: `600 14.5px ${FB}`, color: C.ice, whiteSpace: preAccept ? "nowrap" : "normal", overflow: "hidden", textOverflow: "ellipsis" }}>
          {area}</div>
        {addOns && <div data-kind style={{ font: `600 13px/1.35 ${FB}`, color: C.ice, marginTop: 3 }}>{jt.label}{addOns}</div>}
        <div style={{ font: `400 12.5px ${FB}`, color: C.mist, marginTop: 3 }}>{bits.join(" · ")}{preAccept ? " · address after you accept" : ""}</div>
      </div>
      {right !== undefined ? right : <Icon e="chevronright" s={16} color={C.mistDim} />}
    </div>
  );
}

function JobsMap({ jobs, here, height = 200, numbered, onPick }) {
  const { state } = useStore();
  const markers = [
    ...(here ? [{ lng: here.lng, lat: here.lat, size: 28, kind: "truck" }] : []),
    ...jobs.map((j) => ({ ll: jobLL(j), j })).filter((x) => x.ll).map(({ ll, j }, i) => ({
      lng: ll.lng, lat: ll.lat,
      label: numbered ? `${i + 1} · $${driverNetPay(j.quote, state.driver)}` : `$${driverNetPay(j.quote, state.driver)}`,
      // Tap the money pin to open the job (then accept it from the card).
      ...(onPick ? { onClick: () => onPick(j) } : {}),
    })),
  ];
  if (!MAP_ENABLED) return null;
  return <LiveMap center={here || DULUTH_CENTER} height={height} markers={markers} fit />;
}

// Open jobs near the driver: price-tag pins on a map + a list sorted by distance.
function NearbyJobs({ pool, here, onOpen, emptyText }) {
  const sorted = [...pool].sort((a, b) => (driveEstimate(here, jobLL(a))?.mi ?? 99) - (driveEstimate(here, jobLL(b))?.mi ?? 99));
  return (
    <div>
      {sorted.length > 0 && <div style={{ borderRadius: 18, overflow: "hidden", marginBottom: 10 }}><JobsMap jobs={sorted} here={here} onPick={onOpen} /></div>}
      {sorted.length === 0
        ? <div style={{ padding: "18px 14px", textAlign: "center", font: `400 14px ${FB}`, color: C.mist, background: C.slate, border: `1px solid ${C.line}`, borderRadius: 14 }}>{emptyText || "No open jobs right now."}</div>
        : <div style={{ display: "grid", gap: 8 }}>{sorted.map((j) => <JobRow key={j.jobId} job={j} here={here} sub={isDueScheduled(j) ? fmtWindowLocal(j.scheduledFor) : undefined} onClick={() => onOpen(j)} />)}</div>}
    </div>
  );
}

// A scheduled job taken from the live map: claim it, then start it right away so it
// becomes a normal live job. Throws if another driver has it. If it was claimed but
// couldn't start, it's safe on the driver's scheduled route (started: false).
const isDueScheduled = (j) => j?.state === "scheduled";
async function takeScheduledNow(job, userId, plowOnly) {
  const jobId = job.part ? (await takePart(job.jobId)).job.id : job.jobId;
  if (!job.part) await schedClaim(jobId, plowOnly);
  try { return { started: true, row: (await schedStart(jobId)).job }; }
  catch (e) {
    // The start may have gone through even if the reply got lost on a weak signal.
    const { data: row } = await fetchJob(jobId).catch(() => ({ data: null }));
    if (row?.driver_id === userId && row.status === "accepted") return { started: true, row };
    return { started: false, reason: e.message };
  }
}

// The work on a plow changed since this driver opened it: part of it was split off, or the
// customer just added shoveling or a dig-out. Returns what to tell them, or null if it's the
// same job they're looking at (or we can't tell, and then the server decides).
async function jobChanged(job) {
  if (job.part || (job.jobType && job.jobType !== "driveway")) return null;
  const { data: row } = await fetchJob(job.jobId).catch(() => ({ data: null }));
  if (!row) return null;
  const had = readExtras(job.quote, job.quote?.offer), now = readExtras(row.quote, row.offer);
  const added = now.filter((x) => !had.some((h) => h.type === x.type));
  if (added.length) return `The customer just added ${extraNames(added)}. Open the job again to see the new pay.`;
  if (had.length && Number(row.offer) < Number(job.quote.offer)) return "Part of this job just went to its own request. Open the job again to see the new pay.";
  return null;
}
// Take a live job: all of it, or just the plow. Tells the customer who's coming.
async function claimLive(job, plowOnly) {
  if (job.part) {   // just the shoveling / dig-out: it becomes its own job with a new id
    try { return { data: (await takePart(job.jobId)).job.id }; } catch (e) { return { error: e }; }
  }
  if (plowOnly) {
    try { return { data: (await takePlowOnly(job.jobId)).job.id }; } catch (e) { return { error: e }; }
  }
  const r = await (job.stale ? claimRescue(job.jobId) : claimJob(job.jobId));
  if (r.data) tellAccepted(job.jobId);
  return r;
}

// Sheet to add more live jobs while working (up to 3 at a time).
function NearbySheet({ here, onClose, onAdded, queued }) {
  const { state, dispatch } = useStore();
  const [pool, setPool] = useState([]);
  const [open, setOpen] = useState(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    let on = true;
    const load = () => listLiveBoard().then(({ data }) => on && setPool(poolFor(state.driver, data, state.userId)));
    load(); const unsub = subscribeOpenJobs(load);
    return () => { on = false; unsub(); };
  }, []);
  const take = async (j, { plowOnly } = {}) => {
    setBusy(true);
    const changed = plowOnly ? null : await jobChanged(j);
    if (changed) { setBusy(false); setOpen(null); dispatch({ type: "TOAST", msg: changed }); return; }
    if (isDueScheduled(j)) {
      try {
        const r = await takeScheduledNow(j, state.userId, plowOnly);
        dispatch({ type: "TOAST", msg: r.started ? "Added to your queue" : `It's on your scheduled route — start it from there. ${r.reason}` });
        onAdded();
      } catch (e) { dispatch({ type: "TOAST", msg: e.message }); }
      setBusy(false); setOpen(null);
      return;
    }
    const { data, error } = await claimLive(j, plowOnly);
    setBusy(false); setOpen(null);
    if (error || !data) { dispatch({ type: "TOAST", msg: error ? error.message : "Another driver already took this one" }); return; }
    dispatch({ type: "TOAST", msg: "Added to your queue" });
    onAdded();
  };
  return (
    <Sheet onClose={onClose}>
      <Eyebrow>Nearby jobs</Eyebrow>
      <h3 style={{ ...H(24), margin: "6px 0 4px" }}>Line up your next job</h3>
      <p style={{ ...sub, marginBottom: 12 }}>You can hold up to 3 jobs at once ({queued} now). Finish them in order — customers see you're on the way after your current one.</p>
      <NearbyJobs pool={pool} here={here} onOpen={setOpen} emptyText="No open jobs nearby right now." />
      {open && <IncomingJob order={open} here={here} browse busy={busy} acceptLabel="Add to queue" onAccept={(opt) => take(open, opt)} onPass={() => setOpen(null)} />}
    </Sheet>
  );
}

// Scheduled plows: build a route ahead of a storm, check in, start each job.
function RouteBoard({ here }) {
  const { state, dispatch } = useStore();
  const [rows, setRows] = useState(null);
  const [open, setOpen] = useState(null);
  const [busy, setBusy] = useState(null);
  const [confirmDrop, setConfirmDrop] = useState(null);
  const [now, setNow] = useState(Date.now());
  const load = () => listScheduledJobs().then(({ data }) => setRows(poolFor(state.driver, data, state.userId)));
  useEffect(() => { load(); const unsub = subscribeOpenJobs(load); const iv = setInterval(() => setNow(Date.now()), 30000); return () => { unsub(); clearInterval(iv); }; }, []);
  if (!rows) return <div style={{ display: "grid", gap: 8 }}><Skeleton h={64} r={14} /><Skeleton h={64} r={14} /></div>;
  const mine = rows.filter((r) => r.driverId === state.userId).sort((a, b) => a.scheduledFor - b.scheduledFor);
  // Route summary: stops in time order, miles from here → stop 1 → stop 2 …
  let routeMi = 0, prevLL = here, routePay = 0;
  mine.forEach((j) => { const ll = jobLL(j); const d = driveEstimate(prevLL, ll); if (d) routeMi += d.mi; if (ll) prevLL = ll; routePay += driverNetPay(j.quote, state.driver) || 0; });
  // Open board must match the "X booked ahead" banner (marketStats) exactly:
  // unclaimed, not my own booking, and payment settled (authorized/not_required).
  // Otherwise a real customer's scheduled job counts in the banner but no driver
  // can see it here to claim it.
  const open_ = rows.filter((r) => !r.driverId && r.customerId !== state.userId
    && ["authorized", "not_required"].includes(r.paymentStatus || "not_required"));
  const soon = mine.filter((r) => r.scheduledFor - now < 12 * 3600e3);
  const needCheckin = soon.filter((r) => !r.checkedInAt);
  const firstNeed = needCheckin[0];
  const deadline = firstNeed ? firstNeed.scheduledFor - 45 * 60e3 : null;
  const minsLeft = deadline ? Math.max(0, Math.round((deadline - now) / 60e3)) : null;
  const clock = (ms) => new Date(ms).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });

  const run = async (key, fn, okMsg) => {
    setBusy(key);
    try { const r = await fn(); if (okMsg) dispatch({ type: "TOAST", msg: typeof okMsg === "function" ? okMsg(r) : okMsg }); await load(); return r; }
    catch (e) { dispatch({ type: "TOAST", msg: e.message }); }
    finally { setBusy(null); }
  };
  const claim = (j, { plowOnly } = {}) => run(j.jobId, async () => {
    const changed = plowOnly ? null : await jobChanged(j);
    if (changed) { setOpen(null); load(); throw new Error(changed); }
    return j.part ? takePart(j.jobId) : schedClaim(j.jobId, plowOnly);
  }, "Added to your route").then(() => setOpen(null));
  const checkIn = () => run("checkin", () => schedCheckin(), (r) => `Checked in for ${r.checkedIn} job${r.checkedIn === 1 ? "" : "s"} — customers have been told`);
  const drop = (j) => run(j.jobId, () => schedBackout(j.jobId), (r) => r.late ? "Dropped — counted as a late cancel" : "Dropped from your route").then(() => setConfirmDrop(null));
  const start = async (j) => {
    const r = await run(j.jobId, () => schedStart(j.jobId));
    if (!r?.job) return;
    if (state.order && ["accepted", "enroute", "plowing"].includes(state.order.state)) { dispatch({ type: "TOAST", msg: "Started — it's next in your queue" }); return; }
    dispatch({ type: "SET_ORDER", order: { ...rowToOrder(r.job, state.driver), state: "accepted", driver: state.driver, timeline: [{ k: "accepted", t: "now", label: "Started scheduled job" }] } });
  };
  const byDay = {};
  open_.forEach((j) => { const k = new Date(j.scheduledFor).toDateString(); (byDay[k] ||= []).push(j); });
  const lateDrop = (j) => Date.now() > j.scheduledFor - 3 * 3600e3;

  return (
    <div>
      {firstNeed && (
        <div style={{ padding: "16px 16px 14px", borderRadius: 18, marginBottom: 14, background: C.amber + "1A", border: `2px solid ${C.amber}` }}>
          <div style={{ font: `800 24px/1 ${FD}`, textTransform: "uppercase", color: C.amber }}>Check in by {clock(deadline)}</div>
          <div style={{ font: `400 14px/1.45 ${FB}`, color: C.ice, marginTop: 8 }}>
            You have {needCheckin.length} scheduled job{needCheckin.length > 1 ? "s" : ""} starting {fmtWindowLocal(firstNeed.scheduledFor)}.
            {" "}<b>If you don't check in {minsLeft != null && minsLeft < 180 ? `in the next ${minsLeft} min` : "by then"}, your jobs go to other drivers and it counts as a late cancel.</b></div>
          <button onClick={checkIn} disabled={busy === "checkin"} style={{ width: "100%", marginTop: 12, minHeight: 56, borderRadius: 16, border: "none",
            cursor: "pointer", background: C.amber, color: C.onAmber, font: `700 18px ${FB}` }}>{busy === "checkin" ? "Checking in…" : "I'm on it — check in"}</button>
        </div>
      )}

      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline" }}>
        <Eyebrow>My route</Eyebrow>
        {mine.length > 0 && <div style={{ font: `500 13px ${FM}`, color: C.mist }}>{mine.length} stop{mine.length > 1 ? "s" : ""}{routeMi > 0 ? ` · ${miText(routeMi)}` : ""} · <b style={{ color: C.push }}>${Math.round(routePay)}</b></div>}
      </div>
      {mine.length > 1 && <div style={{ borderRadius: 18, overflow: "hidden", marginTop: 8 }}><JobsMap jobs={mine} here={here} height={170} numbered /></div>}
      <div style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr)", gap: 8, margin: "8px 0 18px" }}>
        {mine.length === 0 && <div style={{ padding: "16px 14px", font: `400 14px/1.45 ${FB}`, color: C.mist, background: C.slate, border: `1px solid ${C.line}`, borderRadius: 14 }}>
          No scheduled jobs yet. Add some below the night or day before a storm. You'll check in 45 minutes before your first one.</div>}
        {mine.map((j, i) => {
          const canStart = now >= j.scheduledFor - 90 * 60e3;
          return (
            <div key={j.jobId}>
              <JobRow job={j} here={i === 0 ? here : jobLL(mine[i - 1]) || here} num={mine.length > 1 ? i + 1 : undefined} sub={fmtWindowLocal(j.scheduledFor)} onClick={() => setOpen(j)} right={j.checkedInAt
                ? <Chip color={C.push}>Checked in</Chip> : <Chip color={C.amber}>Check in by {clock(j.scheduledFor - 45 * 60e3)}</Chip>} />
              <div style={{ display: "flex", gap: 8, marginTop: 8 }}>
                {canStart && <Btn sm kind="good" onClick={() => start(j)} disabled={busy === j.jobId} style={{ flex: 1 }}>Start this job</Btn>}
                <Btn sm kind="dark" onClick={() => openDirections({ lat: jobLL(j)?.lat, lng: jobLL(j)?.lng, addr: j.property?.addr })} style={{ flex: 1 }}>Directions</Btn>
                <Btn sm kind="danger" onClick={() => setConfirmDrop(j)} style={{ flex: canStart ? "0 0 auto" : 1 }}>Drop</Btn>
              </div>
            </div>
          );
        })}
      </div>

      <Eyebrow>Open scheduled jobs</Eyebrow>
      <div style={{ font: `400 13px ${FB}`, color: C.mist, margin: "6px 0 10px" }}>Claim them now to plan your route. Free to drop until 3 hours before.</div>
      {open_.length > 0 && <div style={{ borderRadius: 18, overflow: "hidden", marginBottom: 10 }}><JobsMap jobs={open_} here={here} onPick={setOpen} /></div>}
      {open_.length === 0 ? <div style={{ padding: "16px 14px", font: `400 14px ${FB}`, color: C.mist, background: C.slate, border: `1px solid ${C.line}`, borderRadius: 14, textAlign: "center" }}>
        No open scheduled jobs right now. We'll notify you when customers book ahead.</div>
        : Object.entries(byDay).map(([k, js]) => (
          <div key={k} style={{ marginBottom: 12 }}>
            <div style={{ font: `600 13px ${FB}`, color: C.ice, margin: "4px 2px 8px" }}>{fmtWindowLocal(js[0].scheduledFor).split(" ")[0]} · {js.length} job{js.length > 1 ? "s" : ""}</div>
            <div style={{ display: "grid", gap: 8 }}>{js.map((j) => <JobRow key={j.jobId} job={j} here={here} sub={fmtWindowLocal(j.scheduledFor).split(" ").slice(1).join(" ")} onClick={() => setOpen(j)} />)}</div>
          </div>
        ))}

      {open && <IncomingJob order={open} here={here} browse busy={busy === open.jobId} acceptLabel="Add to my route" onAccept={(opt) => claim(open, opt)} onPass={() => setOpen(null)} />}
      {confirmDrop && (
        <Sheet onClose={() => setConfirmDrop(null)}>
          <h3 style={{ ...H(24), margin: "0 0 6px" }}>Drop this job?</h3>
          <p style={{ ...sub, marginBottom: 14 }}>{lateDrop(confirmDrop)
            ? <><b style={{ color: C.danger }}>It's less than 3 hours before the window, so this counts as a late cancel</b> on your record. The customer is counting on you — only drop it if you really can't make it.</>
            : "It's more than 3 hours out, so dropping it is free. It goes back to every driver and the customer is told we're finding someone new."}</p>
          <Btn full kind="danger" onClick={() => drop(confirmDrop)} disabled={busy === confirmDrop.jobId}>{lateDrop(confirmDrop) ? "Drop anyway (late cancel)" : "Drop it"}</Btn>
          <div style={{ height: 8 }} />
          <Btn full kind="dark" onClick={() => setConfirmDrop(null)}>Keep it</Btn>
        </Sheet>
      )}
    </div>
  );
}

// "Get ready to earn" — shows on the Drive tab until the driver has finished the
// four things that actually let them take and get paid for jobs. Disappears once
// everything's done. Each row jumps to where it's fixed.
function DriverSetupChecklist({ onGoAccount }) {
  const { state, dispatch } = useStore();
  const d = state.driver || {};
  const [pushOn, setPushOn] = useState(true); // assume on until we learn otherwise (no false alarm)
  const [photoOpen, setPhotoOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  useEffect(() => { pushEnabled().then(setPushOn).catch(() => setPushOn(false)); }, []);

  const hasEquipment = !!(d.truck && d.truck.trim()) || (Array.isArray(d.tools) && d.tools.length > 0);
  const hasPayout = !!d.payoutHandle && (d.payoutMethod || "bank") !== "bank";
  const hasZone = Array.isArray(d.serviceCities) && d.serviceCities.length > 0;
  const items = [
    { k: "pay", done: hasPayout, label: "Set how you get paid", sub: hasPayout ? payoutMethodDef(d.payoutMethod).label : "Venmo, Cash App, Apple Cash or PayPal", go: onGoAccount },
    { k: "gear", done: hasEquipment, label: isHandCrew(d.tools) ? "Add your gear" : "Add your truck & tools", sub: hasEquipment ? (d.truck || `${(d.tools || []).length} tools`) : "So you only get jobs you're equipped for", go: onGoAccount },
    { k: "alerts", done: pushOn, label: "Turn on job alerts", sub: pushOn ? "You'll hear new jobs" : "Don't miss jobs while you're online", go: async () => {
        setBusy(true); try { await enablePush(state.userId); setPushOn(true); dispatch({ type: "TOAST", msg: "Alerts on — you'll hear new jobs" }); } catch (e) { dispatch({ type: "TOAST", msg: e.message }); } setBusy(false); } },
    { k: "zone", done: hasZone, label: "Pick your cities", sub: hasZone ? zoneText(d) : "Choose where you want jobs (optional)", go: onGoAccount },
  ];
  if (paidByCrew(state)) items.shift();   // their company gets paid, so there's nothing to set up
  items.unshift({ k: "profile", done: !!d.rigPhoto && hasEquipment, label: "Set up your profile",
    sub: d.rigPhoto ? "Customers see it when you take their job" : isHandCrew(d.tools) ? "Add a photo so customers know it's you" : "Add a photo of you or your rig for customers", go: () => setPhotoOpen(true) });
  // Ask once when they open the app without a photo, then again after a week. Never while
  // they're online or on a job, and it never blocks taking jobs.
  useEffect(() => {
    if (!isLive(state) || d.rigPhoto || state.driverOnline || state.order) return;
    try {
      if (Date.now() - Number(localStorage.getItem("drift.profileAsk") || 0) < 7 * 864e5) return;
      localStorage.setItem("drift.profileAsk", String(Date.now()));
    } catch { return; }
    setPhotoOpen(true);
  }, []);
  const doneCount = items.filter(i => i.done).length;
  if (doneCount === items.length) return photoOpen ? <ProfileSheet driver intro onClose={() => setPhotoOpen(false)} /> : null;   // fully set up — hide it

  return (
    <div style={{ background: C.slate, border: `1px solid ${C.amber}55`, borderRadius: 18, padding: S.lg, marginBottom: 14 }}>
      <div style={{ display: "flex", alignItems: "baseline", justifyContent: "space-between", marginBottom: 4 }}>
        <div style={{ font: `700 16px ${FB}`, color: C.ice }}>Get ready to earn</div>
        <div style={{ font: `600 12px ${FM}`, color: C.amber }}>{doneCount}/{items.length} done</div>
      </div>
      <div style={{ height: 6, borderRadius: 6, background: C.night2, overflow: "hidden", marginBottom: 12 }}>
        <div style={{ width: `${(doneCount / items.length) * 100}%`, height: "100%", background: C.amber, transition: `width .4s ${EASE}` }} />
      </div>
      <div style={{ display: "grid", gap: 8 }}>
        {items.map((it) => (
          <button key={it.k} type="button" disabled={it.done || (it.k === "alerts" && busy)} onClick={it.go}
            style={{ display: "flex", gap: 12, alignItems: "center", textAlign: "left", width: "100%", cursor: it.done ? "default" : "pointer",
              padding: "11px 12px", borderRadius: 12, background: it.done ? "transparent" : C.night2, border: `1px solid ${it.done ? "transparent" : C.line}`,
              opacity: it.done ? 0.7 : 1, WebkitTapHighlightColor: "transparent" }}>
            <span style={{ width: 24, height: 24, borderRadius: 999, flexShrink: 0, display: "grid", placeItems: "center",
              background: it.done ? C.push : "transparent", border: `2px solid ${it.done ? C.push : C.mistDim}` }}>
              {it.done && <Icon e="check" s={14} color={C.onPush || "#fff"} strokeWidth={3} />}</span>
            <span style={{ flex: 1, minWidth: 0 }}>
              <span style={{ display: "block", font: `600 14.5px ${FB}`, color: C.ice, textDecoration: it.done ? "line-through" : "none" }}>{it.label}</span>
              <span style={{ display: "block", font: `400 12.5px ${FB}`, color: C.mist, marginTop: 1 }}>{it.sub}</span>
            </span>
            {!it.done && <Icon e="chevronright" s={16} color={C.mistDim} />}
          </button>
        ))}
      </div>
      {photoOpen && <ProfileSheet driver intro onClose={() => setPhotoOpen(false)} />}
    </div>
  );
}

function DriverDrive({ onGoAccount }) {
  const { state, dispatch } = useStore();
  const LIVE = isLive(state);
  const online = state.driverOnline;
  const standby = !online && !!state.driverStandby, watching = online || standby; // standby still sees and hears jobs
  const hand = isHandCrew(state.driver.tools), held = crewHeld(state);
  const o = state.order;
  // Contractor agreement must be signed (current version) before going online.
  const [gate, setGate] = useState(false);

  // Live jobs vs scheduled routes. Tapping a "check in" / scheduled-job alert opens the route.
  const link = useDeepLink();
  const [view, setView] = useState(() => (deepLink.route ? "route" : "live"));
  useEffect(() => { if (link.route) { setView("route"); consumeLink("route"); } }, [link.route]);

  // ---- LIVE: the real pool of open offers from customers nearby ----
  const [allPool, setPool] = useState([]);
  const [showAll, setShowAll] = useState(false); // jobs outside your home zone are hidden unless you ask
  const pool = showAll ? allPool : allPool.filter(j => inMyZone(state.driver, j));
  const outsideZone = allPool.length - pool.length;
  const [passed, setPassed] = useState(() => new Set());
  const passedRef = useRef(passed);
  useEffect(() => { passedRef.current = passed; }, [passed]);
  const [claiming, setClaiming] = useState(false);
  const [browseJob, setBrowseJob] = useState(null);
  const [openList, setOpenList] = useState(false); // the "Open now" list, usable before going online
  const [poolError, setPoolError] = useState(false);
  const [poolRetry, setPoolRetry] = useState(0);
  // Jobs already open when you go online show in the list; only NEW ones ring.
  const seen = useRef(new Set()), primed = useRef(false);
  const prevPool = useRef(new Map());   // jobId -> order, to spot ones taken by someone else
  useEffect(() => {
    if (!LIVE || !watching) { setPool([]); primed.current = false; prevPool.current = new Map(); return; }
    let on = true;
    const load = () => listLiveBoard().then(({ data, error }) => {
      if (!on) return;
      if (error) { setPoolError(true); return; }
      setPoolError(false);
      const rows = poolFor(state.driver, data, state.userId);
      // A job that was open last refresh but is gone now — and that WE didn't pass —
      // was taken by another driver. One quiet note so the feed doesn't feel dead.
      if (primed.current) {
        const nowIds = new Set(rows.map(r => r.jobId));
        let takenNear = 0;
        prevPool.current.forEach((job, id) => {
          if (!nowIds.has(id) && !isDueScheduled(job) && !passedRef.current.has(id) && (!job.expiresAt || job.expiresAt > Date.now()) && inMyZone(state.driver, job)) takenNear += 1;
        });
        if (takenNear > 0) dispatch({ type: "TOAST", msg: takenNear === 1 ? "A nearby job was just taken by another driver" : `${takenNear} nearby jobs were just taken` });
      }
      // Scheduled jobs due soon show on the map and list but never ring: online drivers
      // already get the "Open now" alert from the server when one opens up.
      rows.filter(isDueScheduled).forEach(r => seen.current.add(r.jobId));
      if (!primed.current) { rows.forEach(r => seen.current.add(r.jobId)); primed.current = true; }
      prevPool.current = new Map(rows.map(r => [r.jobId, r]));
      setPool(rows);
    }).catch(() => { if (on) setPoolError(true); });
    load();
    const unsub = subscribeOpenJobs(load);
    return () => { on = false; unsub(); };
  }, [LIVE, watching, state.userId, poolRetry]);
  // Live: show where the driver actually is (asks for location once they go online or open the route).
  const [here, setHere] = useState(null);
  useEffect(() => {
    if (!LIVE || !(watching || openList || view === "route") || typeof navigator === "undefined" || !navigator.geolocation) return;
    const id = navigator.geolocation.watchPosition(
      (p) => setHere({ lng: p.coords.longitude, lat: p.coords.latitude }),
      () => {}, { enableHighAccuracy: false, maximumAge: 60000, timeout: 20000 });
    return () => navigator.geolocation.clearWatch(id);
  }, [LIVE, watching, openList, view]);
  const liveOffer = LIVE && watching && !o && !browseJob && view === "live"
    ? pool.find(j => !passed.has(j.jobId) && !seen.current.has(j.jobId) && (!j.expiresAt || j.expiresAt > Date.now())) : null;
  // A tapped "new request" notification opens that job.
  useEffect(() => {
    if (!link.offer || !allPool.length) return;
    const j = allPool.find(x => x.jobId === link.offer);
    if (j) { setView("live"); setBrowseJob(j); }
    consumeLink("offer");
  }, [link.offer, allPool.length]);

  // driver "has a job" if there's an order that they've accepted, OR an incoming request while online
  const incoming = LIVE ? !!liveOffer : online && o && o.state === "requested";
  const working = o && ["accepted", "enroute", "plowing", "arrived_done"].includes(o.state);

  const [nudge, setNudge] = useState(false); // "Don't miss jobs" sheet when going online without alerts
  if (working) return <DriverActiveJob key={o.jobId || o.id} />; // a fresh screen for each job

  const goOnline = (v) => {
    dispatch({ type: "ONLINE", v });
    if (v) unlockRinger();   // this tap lets the phone ring later on its own
    keepAwake(v);            // keep the screen on while online
    if (LIVE) setDriverStatus(state.userId, { is_online: v });
    if (v) track("online");
    dispatch({ type: "TOAST", msg: v ? "You're online — requests will pop up here" : "You're offline" });
  };
  // First tap wins — the database decides, so two drivers can never get the same job.
  const acceptLive = async (job, { plowOnly } = {}) => {
    if (claiming || !job) return;
    if (!online && !hasCurrentAcceptance(state.legal?.driver)) { setBrowseJob(null); setOpenList(false); setGate(true); return; }
    setClaiming(true);
    const changed = plowOnly ? null : await jobChanged(job);
    if (changed) { setClaiming(false); setBrowseJob(null); setPoolRetry((n) => n + 1); dispatch({ type: "TOAST", msg: changed }); return; }
    if (isDueScheduled(job)) {
      let r;
      try { r = await takeScheduledNow(job, state.userId, plowOnly); }
      catch (e) {
        setClaiming(false); setBrowseJob(null);
        dispatch({ type: "TOAST", msg: `Couldn't accept — ${e.message}` });
        return;
      }
      setClaiming(false); setBrowseJob(null);
      if (!online) goOnline(true);
      stayOnline();
      if (!r.started) {
        setView("route");
        dispatch({ type: "TOAST", msg: `It's on your route — tap Start this job. ${r.reason}` });
        return;
      }
      dispatch({ type: "SET_ORDER", order: { ...rowToOrder(r.row, state.driver), state: "accepted", driver: state.driver,
        timeline: [{ k: "accepted", t: "now", label: "You accepted" }] } });
      dispatch({ type: "TOAST", msg: "Job accepted — tap Navigate for directions" });
      return;
    }
    // A job past its window (stale) uses the rescue path; fresh jobs use the normal claim.
    const { data, error } = await claimLive(job, plowOnly);
    seen.current.add(job.jobId); setBrowseJob(null);
    if (error || !data) {
      setClaiming(false);
      setPassed(p => new Set(p).add(job.jobId));
      dispatch({ type: "TOAST", msg: error ? `Couldn't accept — ${error.message}` : "Another driver already took this one" });
      return;
    }
    const { data: row } = await fetchJob(data);
    setClaiming(false); setOpenList(false);
    if (!online) goOnline(true); // took it from the list while offline: now they're working
    stayOnline(); // accepting resets the idle timer
    dispatch({ type: "SET_ORDER", order: { ...(row ? rowToOrder(row, state.driver) : { ...job, jobId: data }), state: "accepted", driver: state.driver,
      timeline: [{ k: "accepted", t: "now", label: "You accepted" }] } });
    dispatch({ type: "TOAST", msg: "Job accepted — tap Navigate for directions" });
  };
  const passLive = (job, auto) => {
    if (job) { setPassed(p => new Set(p).add(job.jobId)); seen.current.add(job.jobId); }
    dispatch({ type: "TOAST", msg: auto ? "Request passed to the next driver" : "Request passed" });
  };
  // Going online: strongly nudge Home Screen + notifications first (they can skip).
  const toggle = async () => {
    unlockRinger();
    if (!online && held) return;
    if (!online && !hasCurrentAcceptance(state.legal?.driver)) { setGate(true); return; }
    if (!online && LIVE) {
      const pushOn = await pushEnabled().catch(() => false);
      if (!(isStandalone() && pushOn) && !(pushOn && !isIOS())) { setNudge(true); return; }
    }
    goOnline(!online);
  };

  return (
    <Fade k="drive"><section style={{ paddingTop: 10, paddingBottom: 28 }}>
      <div style={{ display: "flex", alignItems: "center", gap: 8, font: `500 14px ${FB}`, color: online ? C.push : standby ? C.amber : C.mist }}>
        <span style={{ width: 8, height: 8, borderRadius: "50%", background: online ? C.push : standby ? C.amber : C.mistDim,
          animation: online ? "pulse 1.6s infinite" : "none" }} />
        {online ? "Online" : standby ? "On standby" : "Offline"}
      </div>
      <h1 style={{ ...H(30), color: C.ice, margin: "6px 0 4px" }}>
        {online ? "Watching for requests" : standby ? "Still watching for you" : hand ? "Ready to work?" : "Ready to plow?"}</h1>
      <p style={{ font: `400 15px ${FB}`, color: C.mist, margin: "0 0 16px" }}>
        {online ? (LIVE ? `${pool.length} open request${pool.length === 1 ? "" : "s"} nearby` : `${SNOW_DEPTH_IN}" down · 12 open requests nearby`)
          : standby ? "It's been a quiet hour. New jobs still show up here, and taking one puts you back online."
          : LIVE ? (crewGiven(state) ? "You're ready for your next job." : held ? "You're signed up. One last check before your first job." : "Go online to see requests from customers near you.") : `${SNOW_DEPTH_IN}" down in Duluth — demand is high right now.`}</p>

      {view === "live" && <StormCheckinCard onGoAccount={onGoAccount} onRoute={() => setView("route")} />}
      {held && !online && <CrewHoldCard onGoAccount={onGoAccount} />}
      {!online && view === "live" && <DriverSetupChecklist onGoAccount={onGoAccount} />}

      {view === "live" && !hand && <DriverBoardCard onOpenNow={() => setOpenList(true)} onRoute={() => setView("route")} />}

      {/* live jobs vs scheduled routes */}
      <div role="tablist" style={{ display: "flex", gap: 4, padding: 4, borderRadius: 14, background: C.night2, border: `1px solid ${C.line}`, marginBottom: 14 }}>
        {[["live", "Live jobs"], ["route", "Scheduled route"]].map(([k, l]) => (
          <button key={k} role="tab" aria-selected={view === k} onClick={() => setView(k)} style={{ flex: 1, minHeight: 42, borderRadius: 11, border: "none",
            cursor: "pointer", font: `600 14px ${FB}`, color: view === k ? C.ice : C.mist, background: view === k ? C.slate2 : "transparent",
            boxShadow: view === k ? E.low : "none", WebkitTapHighlightColor: "transparent" }}>{l}</button>
        ))}
      </div>

      {view === "route" ? <RouteBoard here={here} /> : <>
      <div style={{ borderRadius: 20, overflow: "hidden", border: `1px solid ${C.line}` }}>
        {LIVE ? (MAP_ENABLED ? (watching && pool.length ? <JobsMap jobs={pool} here={here} height={230} onPick={setBrowseJob} /> :
          <LiveMap center={here || DULUTH_CENTER} height={210}
            markers={here ? [{ lng: here.lng, lat: here.lat, size: 30, kind: "truck", pulse: online }] : []} />
        ) : <StormMap blips={[]} height={1.75} />)
        : MAP_ENABLED && state.driver.lng ? (
          <LiveMap center={{ lng: state.driver.lng, lat: state.driver.lat }} height={210}
            markers={[{ lng: state.driver.lng, lat: state.driver.lat, size: 30, kind: "truck", pulse: online }]} />
        ) : (
          <StormMap blips={[{ id: "me", x: state.driver.x, y: state.driver.y }]} selected={online ? { id: "me" } : null} height={1.75} />
        )}
      </div>

      {/* THE primary action — oversized for gloves */}
      {!(held && !online) && <button onClick={toggle} aria-pressed={online}
        style={{ width: "100%", marginTop: 14, minHeight: 68, borderRadius: 18, cursor: "pointer",
          font: `700 19px ${FB}`, letterSpacing: "-.01em",
          display: "flex", alignItems: "center", justifyContent: "center", gap: 10,
          background: online ? C.slate : C.push, color: online ? C.ice : C.onPush,
          border: online ? `1px solid ${C.line}` : "none",
          transition: `background .25s ${EASE}, color .25s`, WebkitTapHighlightColor: "transparent" }}>
        <Icon e={online ? "pause" : "play"} s={20} />
        {online ? "Go offline" : standby ? "Go back online" : "Go online"}
      </button>}
      {standby && <button onClick={() => { keepAwake(false); dispatch({ type: "ONLINE", v: false }); dispatch({ type: "TOAST", msg: "You're offline" }); }}
        style={{ display: "block", margin: "6px auto 0", minHeight: 48, padding: "0 18px", background: "none", border: "none", cursor: "pointer", font: `600 15px ${FB}`, color: C.mist }}>Go offline</button>}

      {/* today at a glance — one card, three numbers */}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(3,1fr)", marginTop: 14, background: C.slate,
        border: `1px solid ${C.line}`, borderRadius: 16 }}>
        {[[`$${state.earnings.today}`, "Today"], [state.earnings.jobsToday, "Jobs"], [`$${state.earnings.week}`, "This week"]].map(([v, l], i) => (
          <div key={l} style={{ padding: "14px 12px", borderLeft: i ? `1px solid ${C.lineSoft}` : "none" }}>
            <div style={{ font: `800 25px/1 ${FD}`, textTransform: "uppercase", letterSpacing: ".005em", color: C.ice }}>{v}</div>
            <div style={{ font: `400 12.5px ${FB}`, color: C.mist, marginTop: 5 }}>{l}</div>
          </div>
        ))}
      </div>

      <AppSetupCard role="driver" />
      <DriverAlertsCard />

      {/* couldn't reach the job pool */}
      {LIVE && watching && poolError && pool.length === 0 && (
        <div style={{ marginTop: 18 }}>
          <ErrorState title="Can't load jobs right now" body="We couldn't reach the job pool. Check your connection. We'll keep trying."
            onRetry={() => setPoolRetry(n => n + 1)} retryLabel="Retry" />
        </div>
      )}

      {/* open jobs nearby — tap one to see the details and accept */}
      {LIVE && watching && pool.length > 0 && (
        <div style={{ marginTop: 18 }}>
          <Eyebrow>Open jobs nearby</Eyebrow>
          <div style={{ display: "grid", gap: 8, marginTop: 8 }}>
            {[...pool].sort((a, b) => (driveEstimate(here, jobLL(a))?.mi ?? 99) - (driveEstimate(here, jobLL(b))?.mi ?? 99))
              .map(j => <JobRow key={j.jobId} job={j} here={here} sub={isDueScheduled(j) ? fmtWindowLocal(j.scheduledFor) : undefined} onClick={() => setBrowseJob(j)} />)}
          </div>
        </div>
      )}
      {LIVE && watching && (outsideZone > 0 || showAll) && (
        <button onClick={() => setShowAll(v => !v)} style={{ ...miniBtn, width: "100%", minHeight: 44, marginTop: 10 }}>
          {showAll ? "Only show jobs in my home zone" : `${outsideZone} more job${outsideZone > 1 ? "s" : ""} outside your home zone · show`}</button>
      )}

      {/* waiting state — calm, not empty */}
      {watching && !incoming && !(LIVE && pool.length) && (
        <div style={{ marginTop: 18 }}>
          <div style={{ font: `500 13px ${FB}`, color: C.mist, textAlign: "center", marginBottom: 10 }}>
            Listening for nearby requests…</div>
          <div style={{ display: "grid", gap: 8, opacity: .5 }}>
            {[0, 1].map(i => (
              <div key={i} style={{ background: C.slate, border: `1px solid ${C.line}`, borderRadius: 14, padding: 14,
                display: "flex", gap: 12, alignItems: "center" }}>
                <Skeleton h={36} w={36} r={10} />
                <div style={{ flex: 1 }}><Skeleton h={11} w="60%" /><div style={{ height: 7 }} /><Skeleton h={9} w="38%" /></div>
                <Skeleton h={20} w={48} r={8} />
              </div>
            ))}
          </div>
        </div>
      )}

      {/* demo: hillside dead-zone simulator (hidden once real accounts are on) */}
      {!supabaseEnabled && (
        <button onClick={() => { dispatch({ type: "OFFLINE", v: !state.offline });
            if (!state.offline) { dispatch({ type: "QUEUE" }); dispatch({ type: "TOAST", msg: "Signal lost — job data cached locally" }); } }}
          style={{ display: "flex", alignItems: "center", gap: 6, margin: "18px auto 0", background: "none", border: "none",
            cursor: "pointer", font: `500 13px ${FB}`, color: state.offline ? C.danger : C.mistDim, padding: 8 }}>
          <Icon e={state.offline ? "nosignal" : "signal"} s={14} />
          {state.offline ? "Offline mode — tap to reconnect" : "Simulate a dead zone"}
        </button>
      )}

      </>}

      {incoming && (LIVE
        ? <IncomingJob key={liveOffer.jobId} order={liveOffer} busy={claiming} here={here}
            onAccept={(opt) => acceptLive(liveOffer, opt)} onPass={(auto) => passLive(liveOffer, auto)} />
        : <IncomingJob order={o} here={{ lng: state.driver.lng, lat: state.driver.lat }} />)}
      {openList && !browseJob && !incoming && <OpenNowSheet here={here} onClose={() => setOpenList(false)} onPick={setBrowseJob} />}
      {browseJob && <IncomingJob key={"b" + browseJob.jobId} order={browseJob} busy={claiming} here={here} browse
        onAccept={(opt) => acceptLive(browseJob, opt)} onPass={() => setBrowseJob(null)} />}
      {nudge && <GoOnlineNudge onClose={() => setNudge(false)} onGo={() => { setNudge(false); goOnline(true); }} />}
      {gate && <ConsentGate role="driver" hand={hand} onClose={() => setGate(false)}
        onAgree={async (rec) => {
          setGate(false);
          if (LIVE) {
            // Save the signed agreement FIRST — the database won't let anyone drive without it.
            dispatch({ type: "ACCEPT_LEGAL", rec });
            await recordLegalAcceptance(state.userId, rec);
            const r = await becomeDriver(state.userId, {}, null);
            if (r?.error) { dispatch({ type: "TOAST", msg: `Couldn't go online — ${r.error.message}` }); return; }
          } else acceptLegal(dispatch, rec, state.userId);
          goOnline(true); }} />}
    </section></Fade>
  );
}

const ON_SITE_M = 500;          // "at the property" (matches the server)
const AUTO_CHECKIN_M = 150;     // check the driver in automatically inside this
const PHOTO_MAX_AGE_MIN = 10;   // job photos must be fresh from the camera
const fmtDist = (m) => (m < 400 ? `${m} m` : `${(m / 1609.34).toFixed(m < 16000 ? 1 : 0)} mi`);
const fmtClock = (ms) => new Date(ms).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
// Straight-line miles between two {lat, lng} points.
function milesBetween(a, b) {
  if (!a || !b || a.lat == null || b.lat == null) return null;
  const R = 3958.8, rad = Math.PI / 180;
  const dLat = (b.lat - a.lat) * rad, dLng = (b.lng - a.lng) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}
// Road distance is longer than a straight line (Duluth's hills + grid): ~1.3x.
// Drive time assumes ~20 mph on snowy streets, plus a minute to get rolling.
const ROAD_FACTOR = 1.3, SNOW_MPH = 20;
function driveEstimate(from, to) {
  const crow = milesBetween(from, to);
  if (crow == null) return null;
  const mi = crow * ROAD_FACTOR;
  return { mi, mins: Math.max(2, Math.round(1 + (mi / SNOW_MPH) * 60)) };
}

// The extra work on a job, with its own picture of what to shovel.
const PicTag = ({ color, children }) => <span style={{ position: "absolute", top: 8, left: 8, zIndex: 2, padding: "4px 9px", borderRadius: 8, background: "rgba(8,10,14,.72)", color: "#fff",
  font: `600 12.5px ${FB}`, display: "flex", alignItems: "center", gap: 6, pointerEvents: "none" }}><span style={{ width: 9, height: 9, borderRadius: 3, background: color }} />{children}</span>;
const shovelPic = (extras, property) => (extras.some((x) => x.type === "shovel") ? property?.shovelImg || shovelMapUrl(property?.features, property?.center) : null);
// "shoveling", "a car dig-out" or "shoveling and a car dig-out".
const extraNames = (extras) => extras.map((x) => (x.type === "shovel" ? "shoveling" : "a car dig-out")).join(" and ");
// Take-home for each part of a plow with extras. The parts always add up to the total shown.
function partPays(q, extras, total) {
  const plow = splitMoney({ offer: q.offer, callout: q.calloutFee, fee: q.driftFee }, extras).plow.driverPay;
  let left = total - plow;
  return { plow, extras: extras.map((x, i) => { const p = i === extras.length - 1 ? left : Math.round(x.offer * DRIVER_SHARE); left -= p; return p; }) };
}
// The customer is paying for salt, so the driver needs to have some.
function SaltNote({ title, children }) {
  return (
    <div data-salt style={{ display: "flex", gap: 10, alignItems: "flex-start", marginTop: 10, padding: "12px 14px", borderRadius: 14, flexShrink: 0,
      background: SHOVEL_COLOR + "14", border: `1px solid ${SHOVEL_COLOR}66` }}>
      <span style={{ color: SHOVEL_COLOR, display: "flex", flexShrink: 0, marginTop: 1 }}><Icon e="snowflake" s={17} /></span>
      <div style={{ minWidth: 0 }}>
        <div style={{ font: `700 14.5px ${FB}`, color: C.ice }}>{title}</div>
        <div style={{ font: `400 13px/1.45 ${FB}`, color: C.mist, marginTop: 2 }}>{children}</div>
      </div>
    </div>
  );
}
// A plow with extras, part by part: what each one is and what it pays.
function JobParts({ extras, pays, sqft, choose }) {
  const row = (key, color, label, sub, pay) => (
    <div key={key} style={{ display: "flex", alignItems: "center", gap: 10, padding: "10px 14px", borderTop: key === "plow" ? "none" : `1px solid ${C.line}` }}>
      <span style={{ width: 10, height: 10, borderRadius: 3, background: color, flexShrink: 0 }} />
      <span style={{ flex: 1, minWidth: 0 }}><span style={{ font: `600 15px ${FB}`, color: C.ice }}>{label}</span>
        {sub && <span style={{ font: `400 13px ${FB}`, color: C.mist }}> · {sub}</span>}</span>
      <span style={{ font: `700 16px ${FB}`, color: C.ice }}>${pay}</span>
    </div>
  );
  const size = (n) => (n ? `${n.toLocaleString()} sq ft` : null);
  return (
    <div data-parts style={{ marginTop: 14, borderRadius: 16, border: `1px solid ${C.line}`, background: C.slate, overflow: "hidden", flexShrink: 0 }}>
      {choose && <div style={{ padding: "10px 14px", font: `600 13.5px ${FB}`, color: C.ice, borderBottom: `1px solid ${C.line}` }}>
        This job has {extras.length + 1} parts. Take {extras.length > 1 ? "all of them" : "both"} or just the plow.</div>}
      {row("plow", C.plow, "Plow", size(sqft), pays.plow)}
      {extras.map((x, i) => row(x.type, x.type === "shovel" ? SHOVEL_COLOR : C.amber, extraLabel(x), x.type === "shovel" ? size(x.sqft) : null, pays.extras[i]))}
    </div>
  );
}

function ExtrasForDriver({ extras, property, noPicture, pays }) {
  const img = noPicture ? null : extras.some((x) => x.type === "shovel") ? property?.shovelImg || shovelMapUrl(property?.features, property?.center) : null;
  const [failed, setFailed] = useState(false);
  return (
    <div data-extras style={{ marginTop: 16, borderRadius: 18, border: `1px solid ${C.line}`, background: C.slate, overflow: "hidden", flexShrink: 0 }}>
      <div style={{ padding: "12px 14px" }}>
        <div style={{ font: `600 15px ${FB}`, color: C.ice, marginBottom: 4 }}>Also on this job (included in your pay)</div>
        {extras.map((x, i) => (
          <div key={x.type} style={{ display: "flex", justifyContent: "space-between", gap: 10, font: `400 14px/1.6 ${FB}`, color: C.mist }}>
            <span>{x.type === "shovel" ? <><span style={{ color: SHOVEL_COLOR }}>■</span> Shovel {x.sqft ? `${x.sqft.toLocaleString()} sq ft` : "the marked areas"}{x.salt ? ", then salt" : ""}</> : "Dig out a parked car"}</span>
            <span style={{ font: `600 14px ${FB}`, color: C.ice }}>${pays ? pays[i] : Math.round(x.offer * DRIVER_SHARE)}</span>
          </div>
        ))}
      </div>
      {img && !failed && <div style={{ position: "relative", aspectRatio: "4 / 3" }}><ZoomImage fill src={img} alt="The areas to shovel" onError={() => setFailed(true)} /></div>}
    </div>
  );
}

function IncomingJob({ order, onAccept, onPass, busy, here, browse, acceptLabel }) {
  const { state, dispatch } = useStore();
  const [mapImgFailed, setMapImgFailed] = useState(false);
  const [chatOpen, setChatOpen] = useState(false);
  const q = order.quote;
  const prop = order.property;
  const dPay = driverNetPay(q, state.driver); // take-home
  const jobAt = prop?.center?.lat != null ? prop.center : (prop?.lat != null ? { lat: prop.lat, lng: prop.lng } : null);
  const drive = driveEstimate(here, jobAt);
  const jt = JOB_TYPES[order.jobType || "driveway"];
  const gearOk = canDo(state.driver.tools, order.jobType || "driveway", order.tool || jt.tool);
  const held = crewHeld(state);              // license not approved yet (snowblower / shovel drivers)
  const toolMatch = gearOk && !held;
  const hazards = (prop?.hazards || []).map(h => MODIFIERS.hazards[h]?.label).filter(Boolean);
  const extras = readExtras(q, q.offer);
  const walkImg = jt.id === "driveway" ? shovelPic(extras, prop) : null;
  const parts = extras.length > 0 && jt.id === "driveway" ? partPays(q, extras, dPay) : null;   // a plow with extras
  const canSplit = !!parts && !!onAccept;                                                        // they can take just the plow
  const salt = wantsSalt(jt.id, q, q.offer), addOns = addOnWords(jt.id, q, q.offer);
  const every = extras.length > 1 ? `all ${extras.length + 1}` : "both";
  const steep = prop?.grade === "steep";
  const markedHazards = hazardLabels(prop);
  const headsUp = [...(steep ? ["Steep hillside"] : []), ...hazards, ...markedHazards];
  const plowN = prop?.zones?.filter(z => z.mode === "plow").length || (prop?.features || []).filter(f => f.geometry?.type === "Polygon" && f.properties?.mode !== "push" && f.properties?.mode !== "hazard" && f.properties?.mode !== "shovel").length;
  const pushN = prop?.zones?.filter(z => z.mode === "push").length || (prop?.features || []).filter(f => f.properties?.mode === "push").length;

  // Before the driver accepts, hide the exact street address. They still see the
  // area, the driveway image and the distance — enough to decide — but a job can't
  // be harvested and dropped. Unlocks once it's theirs (accepted/enroute/plowing),
  // OR it's a scheduled job this driver already claimed (on their route — committed).
  const mineClaimedSched = order.state === "scheduled" && order.driverId && order.driverId === state.userId;
  const preAccept = !mineClaimedSched && !["accepted", "enroute", "plowing", "arrived_done"].includes(order.state);
  const areaCity = jobAt ? cityForPoint(jobAt.lat, jobAt.lng) : null;
  const approxArea = (areaCity && cityById(areaCity)?.name) || "Nearby";

  // Ring loudly (and buzz) until the driver accepts or passes (not when just browsing the list).
  useEffect(() => {
    if (browse) return;
    startRing();
    // Ring + a system banner together, even with the app open (force=true), so an
    // online driver gets both. Area only — never the street address.
    localAlert(`New ${order.jobType === "driveway" ? "plow" : "snow job"} request · $${dPay}`, `${jt.label}${addOns}${approxArea && approxArea !== "Nearby" ? ` · ${approxArea}` : ""}`, true);
    return () => stopRing();
  }, []);

  // 25s auto-pass countdown (jobs are time-sensitive in a storm); after it
  // lapses for everyone the job drops into Open Jobs for any driver to claim.
  const OFFER_SECS = 25;
  const [secs, setSecs] = useState(OFFER_SECS);
  useEffect(() => {
    if (browse) return;
    if (secs <= 0) { decline(true); return; }
    const t = setTimeout(() => setSecs(s => s - 1), 1000);
    return () => clearTimeout(t);
  }, [secs]);

  const accept = (opt) => {
    if (onAccept) { onAccept(opt); return; }
    dispatch({ type: "ORDER_STATE", patch: { state: "accepted", driver: state.driver, eta: 8,
      timeline: [...(order.timeline || []), { k: "accepted", t: "now", label: "You accepted" }] }});
    dispatch({ type: "TOAST", msg: "Job accepted — navigate to the property" });
  };
  const decline = (auto) => { if (onPass) { onPass(auto); return; } dispatch({ type: "CLEAR_ORDER" }); dispatch({ type: "TOAST", msg: auto ? "Request passed to the next driver" : "Request passed" }); };

  // Full-screen takeover: one decision, nothing else competing for attention.
  return (
    <div role="dialog" aria-modal="true" aria-label="New plow request" style={{ position: "fixed", inset: 0, zIndex: 40,
      background: C.night, display: "flex", justifyContent: "center", animation: "fadeIn .18s ease" }}>
      <div style={{ width: "100%", maxWidth: 440, display: "flex", flexDirection: "column",
        padding: "calc(18px + env(safe-area-inset-top)) 20px calc(18px + env(safe-area-inset-bottom))", overflowY: "auto" }}>

        {/* top: label + countdown */}
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <div style={{ font: `600 15px ${FB}`, color: order.stale ? C.push : C.amber }}>{order.scheduledFor ? `Scheduled · ${fmtWindowLocal(order.scheduledFor)}`
            : (order.preferredDriverIds || []).includes(state.userId) ? "Your regular customer · first dibs" : order.stale ? "Still waiting · up for grabs" : browse ? "Open job" : "New request"}</div>
          {browse ? <button onClick={() => decline(false)} aria-label="Close" style={{ ...miniBtn, width: 44, height: 44, padding: 0, borderRadius: 14 }}><Icon e="close" s={18} /></button>
          : <div style={{ position: "relative", width: 44, height: 44 }} aria-label={`${secs} seconds left`}>
            <svg width="44" height="44" style={{ transform: "rotate(-90deg)" }}>
              <circle cx="22" cy="22" r="18" fill="none" stroke={C.line} strokeWidth="3.5" />
              <circle cx="22" cy="22" r="18" fill="none" stroke={secs <= 5 ? C.danger : C.amber} strokeWidth="3.5"
                strokeDasharray={113} strokeDashoffset={113 * (1 - secs / OFFER_SECS)} strokeLinecap="round" style={{ transition: "stroke-dashoffset 1s linear" }} />
            </svg>
            <div style={{ position: "absolute", inset: 0, display: "grid", placeItems: "center", font: `600 15px ${FB}`, color: secs <= 5 ? C.danger : C.ice }}>{secs}</div>
          </div>}
        </div>

        {/* pay — the only number that matters: their take-home */}
        <div style={{ font: `800 71px/1 ${FD}`, textTransform: "uppercase", letterSpacing: ".005em", color: C.ice, marginTop: 14 }}>${dPay}</div>
        <div style={{ font: `600 16px ${FB}`, color: C.ice, marginTop: 8 }}>You take home</div>
        <div style={{ font: `400 14px ${FB}`, color: C.mist, marginTop: 3 }}>
          {[parts ? null : `${jt.label}${addOns}`, q.depthLabel && !NO_DEPTH.includes(order.jobType) ? `${q.depthLabel} snow` : null].filter(Boolean).join(" · ")}</div>

        {parts && <JobParts extras={extras} pays={parts} sqft={prop?.sqft || q.sqft} choose={canSplit && !mineClaimedSched} />}
        {salt && <SaltNote title={canSplit && !mineClaimedSched ? "The shoveling includes salt" : "Bring salt or ice melt"}>
          {canSplit && !mineClaimedSched ? "The customer is paying extra for it. Bring salt or ice melt if you take that part."
            : "The customer is paying extra to have the shoveled areas salted. It's included in your pay."}</SaltNote>}

        {order.stale && (
          <div style={{ display: "flex", gap: 10, alignItems: "flex-start", marginTop: 14, padding: "11px 13px",
            background: C.push + "14", border: `1px solid ${C.push}44`, borderRadius: 13 }}>
            <span style={{ color: C.push, flexShrink: 0, marginTop: 1 }}><Icon e="hourglass" s={17} /></span>
            <span style={{ font: `500 13px/1.45 ${FB}`, color: C.ice }}>
              This customer's been waiting past the usual window and still needs help. Grab it and you've got the job.</span>
          </div>
        )}

        {/* distance · area · time — everything needed to decide, before accepting */}
        {(() => {
          const sqft = (order.jobType === "sidewalk" ? q.sqft : prop?.sqft || q.sqft) || 0;
          const areaTile = jt.basis === "area"
            ? { v: sqft ? `${sqft.toLocaleString()}` : "—", unit: sqft ? "sq ft" : "", l: order.jobType === "sidewalk" ? "to shovel" : `${plowN || 1} plow area${(plowN || 1) !== 1 ? "s" : ""}` }
            : jt.basis === "linear"
              ? { v: `~${q.linearFt || 80}`, unit: "ft", l: "of walkway" }
              : { v: "Flat", unit: "", l: "one-time job" };
          // "On site" time estimate removed — it was way off and drivers can judge
          // the job themselves from the distance, area, and the customer's outline.
          const tiles = [
            { k: "dist", label: "Drive", v: drive ? `~${drive.mins}` : "—",
              unit: drive ? "min" : "", l: drive ? `${miText(drive.mi)} away` : "turn on location" },
            { k: "area", label: jt.basis === "linear" ? "Walkway" : "Area", ...areaTile },
          ];
          return (
            <div style={{ display: "grid", gridTemplateColumns: "repeat(2, 1fr)", gap: 8, marginTop: 16 }}>
              {tiles.map(t => (
                <div key={t.k} style={{ background: C.slate, border: `1px solid ${C.line}`, borderRadius: 14, padding: "11px 12px 10px" }}>
                  <div style={{ font: `500 10.5px ${FM}`, letterSpacing: ".08em", textTransform: "uppercase", color: C.mistDim }}>{t.label}</div>
                  <div style={{ display: "flex", alignItems: "baseline", gap: 4, marginTop: 5 }}>
                    <span style={{ font: `800 26px/1 ${FD}`, textTransform: "uppercase", color: C.ice }}>{t.v}</span>
                    {t.unit && <span style={{ font: `600 12px ${FB}`, color: C.mist }}>{t.unit}</span>}
                  </div>
                  <div style={{ font: `400 13px ${FB}`, color: C.mist, marginTop: 4 }}>{t.l}</div>
                </div>
              ))}
            </div>
          );
        })()}
        {/* Before accepting, the exact street address is hidden — the driver sees
            the area, the driveway they'll plow and the distance, but not the house
            number, so a job can't be harvested and dropped. It unlocks on accept. */}
        {preAccept ? (
          <div style={{ display: "flex", alignItems: "center", gap: 6, font: `500 15px ${FB}`, color: C.mist, marginTop: 16 }}>
            <span style={{ display: "flex" }}><Icon e="pin" s={16} /></span>
            {approxArea}{drive ? ` · ${drive.mi < 10 ? drive.mi.toFixed(1) : Math.round(drive.mi)} mi away` : ""}
            <span style={{ font: `600 12px ${FB}`, color: C.mistDim, marginLeft: 2 }}>· address after you accept</span></div>
        ) : (
          <div style={{ display: "flex", alignItems: "center", gap: 6, font: `500 15px ${FB}`, color: C.ice, marginTop: 16 }}>
            <span style={{ color: C.mist, display: "flex" }}><Icon e="pin" s={16} /></span>{prop?.addr || "Nearby"}</div>
        )}

        {/* where + what — the driveway the customer drew. The box holds a fixed 4:3
            so a slow/old/broken image can never collapse to a thin sliver. If the
            stored image fails to load, fall back to the live map so the driver always
            sees the property. */}
        {/* flexShrink:0 is critical — this card is a flex column, and without it the
            flexbox compresses the map into a thin strip to fit other content. THAT was
            the recurring 'smushed photo' root cause, not the box's own aspect ratio. */}
        {/* Plow + shoveling: both pictures side by side, so they can judge the whole job at once. */}
        <div style={{ display: "grid", gridTemplateColumns: walkImg ? "1fr 1fr" : "1fr", gap: 8, marginTop: 16, flexShrink: 0 }}>
        <div data-pic="plow" style={{ borderRadius: 18, overflow: "hidden", border: `1px solid ${C.line}`,
          background: C.night2, aspectRatio: walkImg ? "4 / 5" : "4 / 3", position: "relative", width: "100%" }}>
          {walkImg && <PicTag color={C.plow}>Plow</PicTag>}
          {prop?.mapImg && !mapImgFailed ? (
            <ZoomImage fill src={prop.mapImg} alt={order.jobType === "sidewalk" ? "The areas to shovel" : "The driveway to plow"} onError={() => setMapImgFailed(true)}
              status={browse ? undefined : `${secs}s left to accept`} />
          ) : MAP_ENABLED && jobAt ? (
            // No stored image, but we have coordinates (same lookup the gold map pin
            // uses) — show a live satellite view so the driver always sees the lot.
            <LiveMap center={jobAt} height="100%" interactive={false} markers={[{ lng: jobAt.lng, lat: jobAt.lat, size: 26 }]} />
          ) : (
            <StormMap pin="Job" height={2.2} />
          )}
        </div>
        {walkImg && <div data-pic="shovel" style={{ borderRadius: 18, overflow: "hidden", border: `1px solid ${C.line}`, background: C.night2, aspectRatio: "4 / 5", position: "relative", width: "100%" }}>
          <PicTag color={SHOVEL_COLOR}>Shovel</PicTag>
          <ZoomImage fill src={walkImg} alt="The areas to shovel" />
        </div>}
        </div>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, marginTop: 8 }}>
          <div style={{ font: `400 13px ${FB}`, color: C.mist, flex: 1 }}>
            {order.jobType === "sidewalk" ? "Clear the purple areas the customer marked." : !isPlow(order.jobType) ? "The pin is where the car is. The customer's note says which one." : <>Follow the customer's outline — {plowN || 1} plow area{(plowN || 1) !== 1 ? "s" : ""}{pushN ? `, ${pushN} snow pile spot${pushN !== 1 ? "s" : ""}` : ""}.</>}</div>
          {!preAccept && (
            <button onClick={() => { const ok = openDirections(jobAt ? { ...jobAt, addr: prop?.addr } : { addr: prop?.addr }); if (!ok) dispatch({ type: "TOAST", msg: "No address on this job yet" }); }}
              style={{ flex: "none", display: "inline-flex", alignItems: "center", gap: 6, padding: "9px 13px", borderRadius: 12,
                background: C.slate, border: `1px solid ${C.line}`, color: C.ice, font: `600 13px ${FB}`, cursor: "pointer" }}>
              <Icon e="send" s={15} color={C.plow} /> Open in Maps</button>
          )}
        </div>

        {extras.length > 0 && !parts && <ExtrasForDriver extras={extras} property={prop} noPicture={!!walkImg} />}

        {/* heads up — hazards before you accept */}
        {headsUp.length > 0 && (
          <div style={{ marginTop: 14, padding: "12px 14px", borderRadius: 14, background: C.danger + "12", border: `1px solid ${C.danger}40` }}>
            <div style={{ display: "flex", alignItems: "center", gap: 7, font: `600 14px ${FB}`, color: C.danger, marginBottom: 8 }}>
              <Icon e="warning" s={15} /> Heads up</div>
            <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
              {headsUp.map((h, i) => <Chip key={i} color={C.danger}>{h}</Chip>)}
            </div>
          </div>
        )}

        {/* customer's note — hidden until accept (can hold gate codes / landmarks) */}
        {prop?.instructions && (preAccept ? (
          <div style={{ marginTop: 14, padding: "12px 14px", borderRadius: 14, background: C.night2, border: `1px solid ${C.line}` }}>
            <div style={{ display: "flex", alignItems: "center", gap: 7, font: `600 13px ${FB}`, color: C.mist }}>
              <Icon e="chat" s={14} /> Customer left a note — you'll see it when you accept</div>
          </div>
        ) : (
          <div style={{ marginTop: 14, padding: "12px 14px", borderRadius: 14, background: C.amber + "12", border: `1px solid ${C.amber}44` }}>
            <div style={{ display: "flex", alignItems: "center", gap: 7, font: `600 13px ${FB}`, color: C.amber, marginBottom: 6 }}>
              <Icon e="chat" s={14} /> Customer's note</div>
            <p style={{ font: `500 14.5px/1.5 ${FB}`, color: C.ice, margin: 0 }}>{prop.instructions}</p>
          </div>
        ))}

        {held && gearOk && (
          <div style={{ marginTop: 12, display: "flex", alignItems: "center", gap: 8, padding: "11px 14px", borderRadius: 14,
            background: C.slate, border: `1px solid ${C.line}`, font: `500 13px ${FB}`, color: C.mist }}>
            <span style={{ color: C.amber, display: "flex" }}><Icon e="hourglass" s={15} /></span>
            You can take this once DRIFT approves your license.</div>
        )}
        {!gearOk && (
          <div style={{ marginTop: 12, display: "flex", alignItems: "center", gap: 8, padding: "11px 14px", borderRadius: 14,
            background: C.slate, border: `1px solid ${C.line}`, font: `500 13px ${FB}`, color: C.mist }}>
            <span style={{ color: C.danger, display: "flex" }}><Icon e="warning" s={15} /></span>
            Needs a {(order.tool || jt.tool).toLowerCase()} — add it in Account to accept jobs like this.</div>
        )}

        <div style={{ flex: 1, minHeight: 20 }} />

        {mineClaimedSched ? (
          // Already on this driver's route — give them directions + a line to the customer,
          // not an accept button.
          <>
            <div style={{ display: "flex", gap: 8 }}>
              <Btn full kind="good" onClick={() => openDirections({ lat: jobAt?.lat, lng: jobAt?.lng, addr: prop?.addr })} style={{ minHeight: 56 }}>
                <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}><Icon e="pin" s={16} /> Directions</span></Btn>
              <Btn full kind="dark" onClick={() => setChatOpen(true)} style={{ minHeight: 56 }}>
                <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}><Icon e="chat" s={16} /> Message customer</span></Btn>
            </div>
            <button onClick={() => decline(false)}
              style={{ display: "block", margin: "12px auto 0", background: "none", border: "none", cursor: "pointer",
                font: `500 15px ${FB}`, color: C.mist, padding: 10 }}>Back to my route</button>
            {chatOpen && (
              <Sheet onClose={() => setChatOpen(false)}>
                <Eyebrow>Message the customer</Eyebrow>
                <p style={{ ...sub, marginBottom: 6 }}>Running late, need the gate code, or a question about the property? Message them here.</p>
                <JobChat jobId={order.jobId} senderId={state.userId} peerName="your customer" seed={[]} />
              </Sheet>
            )}
          </>
        ) : (
          // Stays on screen while they scroll, so the choice is always in reach.
          <div data-choice style={{ position: "sticky", bottom: "calc(-18px - env(safe-area-inset-bottom))", zIndex: 3, flexShrink: 0, background: C.night, borderTop: `1px solid ${C.line}`,
            margin: "0 -20px calc(-18px - env(safe-area-inset-bottom))", padding: "10px 20px calc(8px + env(safe-area-inset-bottom))" }}>
            {/* one decision — theirs */}
            <p style={{ font: `400 12.5px/1.45 ${FB}`, color: C.mistDim, textAlign: "center", margin: "0 8px 10px" }}>
              Your call. Accepting means you're taking this job as an independent contractor under your Driver Agreement.</p>
            <button onClick={() => accept()} disabled={!toolMatch || busy}
              style={{ width: "100%", minHeight: 64, borderRadius: 18, border: "none", cursor: toolMatch ? "pointer" : "not-allowed",
                background: toolMatch ? C.push : C.line, color: toolMatch ? C.onPush : C.mistDim,
                font: `700 19px ${FB}`, letterSpacing: "-.01em", WebkitTapHighlightColor: "transparent" }}>
              {busy ? "Accepting…" : canSplit ? <>
                {acceptLabel ? acceptLabel.replace("Add", `Add ${every}`) : `Accept ${every}`} · ${dPay}
                <span style={{ display: "block", font: `600 13px/1.3 ${FB}`, letterSpacing: 0, marginTop: 2 }}>Plow{addOns}</span>
              </> : `${acceptLabel || "Accept"} · $${dPay}`}</button>
            {canSplit && (
              <button onClick={() => accept({ plowOnly: true })} disabled={!toolMatch || busy}
                style={{ width: "100%", minHeight: 56, marginTop: 9, borderRadius: 18, cursor: toolMatch ? "pointer" : "not-allowed", background: C.slate,
                  border: `1px solid ${C.line}`, color: C.ice, font: `700 16px ${FB}`, WebkitTapHighlightColor: "transparent" }}>
                Just the plow · ${parts.plow}
                <span style={{ display: "block", font: `400 13px/1.3 ${FB}`, color: C.mist, marginTop: 2 }}>We'll find someone else for the {extras.length > 1 ? "rest" : extraNames(extras).replace("a car", "car")}</span></button>
            )}
            <button onClick={() => decline(false)}
              style={{ display: "block", margin: "10px auto 0", background: "none", border: "none", cursor: "pointer",
                font: `500 15px ${FB}`, color: C.mist, padding: 10 }}>{browse ? "Back to the list" : "Pass"}</button>
          </div>
        )}
      </div>
    </div>
  );
}

// ---- Density routing: batch nearby jobs on one street run -----------------
function ClusterRoute() {
  const { dispatch } = useStore();
  const [added, setAdded] = useState({});
  const nearby = [
    { id: "c1", addr: "1432 Woodland Ave", type: "driveway", pay: 61, dist: "1 block", mins: 18 },
    { id: "c2", addr: "1440 Woodland Ave", type: "sidewalk", pay: 54, dist: "1 block", mins: 15 },
    { id: "c3", addr: "205 Chester Pkwy", type: "digout", pay: 45, dist: "3 blocks", mins: 20 },
  ];
  const addedList = nearby.filter(n => added[n.id]);
  const bonusPay = addedList.reduce((s, n) => s + n.pay, 0);

  return (
    <div style={{ marginTop: 14 }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
        <Eyebrow color={C.plow}>Nearby on your route</Eyebrow>
        {bonusPay > 0 && <Chip color={C.push}>+${bonusPay} added</Chip>}
      </div>
      <p style={{ font: `500 13px ${FB}`, color: C.mist, margin: "6px 0 10px" }}>
        Batch these while you're on this street — less deadhead, more per hour.
      </p>
      <div style={{ display: "grid", gap: 8 }}>
        {nearby.map(n => {
          const jt = JOB_TYPES[n.type];
          const on = added[n.id];
          return (
            <button key={n.id} onClick={() => { setAdded(a => ({ ...a, [n.id]: !a[n.id] }));
              dispatch({ type: "TOAST", msg: on ? "Removed from route" : `Added ${n.addr} to your route` }); }}
              style={{ display: "flex", alignItems: "center", gap: 12, textAlign: "left", cursor: "pointer",
                background: on ? C.push + "14" : C.slate, border: `1.5px solid ${on ? C.push : C.line}`, borderRadius: 12, padding: 13 }}>
              <span style={{ fontSize: 22 }}><Icon e={jt.icon} s={22} /></span>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ font: `700 13px ${FB}`, color: C.ice }}>{n.addr}</div>
                <div style={{ font: `500 13px ${FB}`, color: C.mist, marginTop: 2 }}>{jt.label} · {n.dist} · {n.mins} min</div>
              </div>
              <div style={{ textAlign: "right" }}>
                <div style={{ font: `800 18px ${FD}`, textTransform: "uppercase", color: C.push }}>${n.pay}</div>
                <div style={{ font: `700 11px ${FB}`, color: on ? C.push : C.mistDim }}>{on ? <><Icon e="check" s={11} /> Added</> : "+ Add"}</div>
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
}

// ---- "You plowing tomorrow?" — asked the evening before snow ----
const CHECKIN = [["yes", "Yes"], ["maybe", "Maybe"], ["out", "Out"]];
function StormCheckinCard({ onGoAccount, onRoute }) {
  const { state, dispatch } = useStore();
  const LIVE = isLive(state), d = state.driver || {}, hand = isHandCrew(d.tools);
  const [s, setS] = useState(null), [busy, setBusy] = useState(null), [alertsOn, setAlertsOn] = useState(null), [locOff, setLocOff] = useState(false), [zone, setZone] = useState(false);
  useEffect(() => {
    if (!LIVE) return;
    let on = true;
    const load = () => stormCheckin().then((r) => on && setS(r.ask ? r : null)).catch(() => {});
    load();
    pushEnabled().then((v) => on && setAlertsOn(v)).catch(() => on && setAlertsOn(false));
    try { navigator.permissions?.query({ name: "geolocation" }).then((p) => on && setLocOff(p.state === "denied")).catch(() => {}); } catch { /* older phones */ }
    const back = () => { if (document.visibilityState === "visible") load(); };
    document.addEventListener("visibilitychange", back);
    return () => { on = false; document.removeEventListener("visibilitychange", back); };
  }, [LIVE, state.userId]);
  if (!s) return null;
  const answer = async (a) => {
    setBusy(a);
    try { setS(await stormCheckin(a, !!alertsOn)); }
    catch (e) { dispatch({ type: "TOAST", msg: e.status ? e.message : "Didn't send. Check your signal and try again." }); }
    setBusy(null);
  };
  const turnOn = async () => {
    setBusy("alerts");
    try { await enablePush(state.userId); setAlertsOn(true); if (s.answer) await stormCheckin(s.answer, true); dispatch({ type: "TOAST", msg: "Job alerts are on for this phone" }); }
    catch (e) { dispatch({ type: "TOAST", msg: e.message }); }
    setBusy(null);
  };
  const coming = s.answer === "yes" || s.answer === "maybe";
  const fix = [
    alertsOn === false && ["bell", "Job alerts are off on this phone", busy === "alerts" ? "…" : "Turn on", turnOn],
    !paidByCrew(state) && !(d.payoutHandle && (d.payoutMethod || "bank") !== "bank") && ["cash", "We don't know how to pay you yet", "Add it", onGoAccount],
    locOff && ["pin", "Location is off for DRIFT. Turn it on in your phone's settings so you can check in at jobs."],
  ].filter(Boolean);
  const said = { yes: "You're in for tomorrow", maybe: "You're a maybe for tomorrow", out: "Got it, you're out tomorrow" }[s.answer];
  return (
    <section aria-label="Tomorrow's snow" style={{ marginBottom: 14, padding: 16, borderRadius: 18, background: C.slate, border: `1.5px solid ${s.answer ? C.line : C.amber}` }}>
      <div style={{ font: `700 18px/1.25 ${FB}`, color: C.ice }}>{said || (hand ? "You working tomorrow?" : "You plowing tomorrow?")}</div>
      <p style={{ font: `400 14px/1.45 ${FB}`, color: C.mist, margin: "4px 0 12px" }}>{s.sample ? "This is a sample. " : ""}About {Math.round(s.inches)}" of snow is coming.{s.answer ? " Change your answer any time." : ""}</p>
      <div role="group" aria-label="Your answer" style={{ display: "grid", gridTemplateColumns: "repeat(3,1fr)", gap: 8 }}>
        {CHECKIN.map(([k, l]) => { const on = s.answer === k; return (
          <button key={k} aria-pressed={on} disabled={!!busy} onClick={() => answer(k)} style={{ minHeight: 56, borderRadius: 14, cursor: "pointer", font: `700 16px ${FB}`, WebkitTapHighlightColor: "transparent",
            background: on ? C.push : C.night2, color: on ? C.onPush : C.ice, border: `1px solid ${on ? C.push : C.line}` }}>{busy === k ? "…" : l}</button>); })}
      </div>
      {coming && fix.length > 0 && <div style={{ marginTop: 14 }}>
        <div style={{ font: `600 14px ${FB}`, color: C.ice }}>Fix {fix.length === 1 ? "this" : "these"} tonight</div>
        {fix.map(([icon, text, label, go]) => (
          <div key={icon} style={{ display: "flex", alignItems: "center", gap: 10, minHeight: 52, font: `400 14px/1.4 ${FB}`, color: C.mist }}>
            <span style={{ color: C.amber, display: "flex" }}><Icon e={icon} s={18} /></span><span style={{ flex: 1 }}>{text}</span>
            {go && <button onClick={go} disabled={!!busy} style={{ ...miniBtn, minHeight: 44, padding: "0 14px", flexShrink: 0 }}>{label}</button>}
          </div>))}
      </div>}
      {coming && <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8, marginTop: 12 }}>
        <button onClick={() => setZone(true)} style={{ ...miniBtn, minHeight: 48 }}>Where I'll work</button>
        <button onClick={onRoute} style={{ ...miniBtn, minHeight: 48 }}>Scheduled jobs</button>
      </div>}
      {zone && <HomeZoneSheet onClose={() => setZone(false)} />}
    </section>
  );
}

// ---- Can't finish? Hand the job to DRIFT and move on ----
function CantFinishSheet({ job, onClose, onSent }) {
  const { dispatch } = useStore();
  const [done, setDone] = useState(null), [note, setNote] = useState(""), [busy, setBusy] = useState(false);
  const send = async () => {
    setBusy(true);
    try {
      const real = (k) => (job.photos?.[k] || []).filter((p) => p.path);
      const r = await cantFinish(job.jobId, done, note, { before: real("before"), after: real("after") });
      dispatch({ type: "TOAST", msg: r.alreadyDone ? "This job is already finished" : "Sent to DRIFT. You can move on" });
      onSent();
    } catch (e) { dispatch({ type: "TOAST", msg: e.status ? e.message : "No signal. Try again when you have a bar or two." }); setBusy(false); }
  };
  const opts = [[true, "checkfill", "It's done, but the app won't let me finish", "DRIFT checks it and settles your pay"], [false, "warning", "I couldn't do the job", "The customer isn't charged unless DRIFT decides otherwise"]];
  return (
    <Sheet onClose={onClose}>
      <h3 style={{ ...H(24), margin: "0 0 4px" }}>Can't finish?</h3>
      <p style={{ ...sub, fontSize: 14, marginBottom: 12 }}>Send it to DRIFT and head to your next job.</p>
      <div style={{ display: "grid", gap: 8 }}>
        {opts.map(([v, icon, label, about]) => { const on = done === v; return (
          <button key={label} aria-pressed={on} onClick={() => setDone(v)} style={{ display: "flex", gap: 12, alignItems: "center", padding: "12px 14px", minHeight: 66, textAlign: "left", borderRadius: 14, cursor: "pointer",
            background: on ? C.amber + "14" : C.slate, border: `1.5px solid ${on ? C.amber : C.line}`, WebkitTapHighlightColor: "transparent" }}>
            <span style={{ color: on ? C.amber : C.mist, display: "flex" }}><Icon e={icon} s={20} /></span>
            <span style={{ flex: 1 }}><span style={{ display: "block", font: `600 15px ${FB}`, color: C.ice }}>{label}</span>
              <span style={{ display: "block", font: `400 13px/1.35 ${FB}`, color: C.mist, marginTop: 2 }}>{about}</span></span>
          </button>); })}
      </div>
      {done !== null && <>
        <textarea value={note} onChange={(e) => setNote(e.target.value)} rows={2} maxLength={400} aria-label="What happened" placeholder="What happened? (optional)"
          style={{ width: "100%", boxSizing: "border-box", margin: "12px 0", padding: 12, borderRadius: 12, background: C.night2, border: `1px solid ${C.line}`, color: C.ice, font: `400 16px/1.4 ${FB}`, resize: "vertical" }} />
        <Btn full onClick={send} disabled={busy} style={{ minHeight: 56 }}>{busy ? "Sending…" : "Send to DRIFT"}</Btn>
      </>}
    </Sheet>
  );
}

// ---- Just finished: the closest open job ----
function NextJobCard({ here }) {
  const { state, dispatch } = useStore();
  const [pool, setPool] = useState([]), [open, setOpen] = useState(null), [busy, setBusy] = useState(false);
  useEffect(() => {
    let on = true;
    const load = () => listLiveBoard().then(({ data, error }) => { if (on && !error) setPool(poolFor(state.driver, data, state.userId).filter((j) => inMyZone(state.driver, j))); }).catch(() => {});
    load(); const unsub = subscribeOpenJobs(load);
    return () => { on = false; unsub(); };
  }, [state.userId]);
  const far = (j) => driveEstimate(here, jobLL(j))?.mi ?? 99;
  const next = [...pool].sort((a, b) => far(a) - far(b))[0];
  const say = (msg) => dispatch({ type: "TOAST", msg });
  const take = async (job, { plowOnly } = {}) => {
    if (busy) return;
    setBusy(true);
    try {
      let row = null;
      const changed = plowOnly ? null : await jobChanged(job);
      if (changed) say(changed);
      else if (isDueScheduled(job)) {
        const r = await takeScheduledNow(job, state.userId, plowOnly);
        if (r.started) row = r.row; else say(`It's on your scheduled route. Start it from there. ${r.reason}`);
      } else {
        const { data, error } = await claimLive(job, plowOnly);
        if (error || !data) say(error ? `Couldn't accept — ${error.message}` : "Another driver already took this one");
        else row = (await fetchJob(data)).data || (await fetchJob(data)).data;
        if (data && !row) say("It's yours. Tap Back online to open it.");
      }
      if (row) {
        stayOnline();
        dispatch({ type: "SET_ORDER", order: { ...rowToOrder(row, state.driver), state: "accepted", driver: state.driver, timeline: [{ k: "accepted", t: "now", label: "You accepted" }] } });
        say("Job accepted — tap Navigate for directions");
        return;
      }
    } catch (e) { say(e.message); }
    setBusy(false); setOpen(null);
  };
  if (!next && !open) return null;
  const dr = next && driveEstimate(here, jobLL(next));
  return (
    <div data-next style={{ marginBottom: 12 }}>
      {next && <button onClick={() => setOpen(next)} style={{ width: "100%", display: "flex", alignItems: "center", gap: 14, padding: "16px", borderRadius: 18, textAlign: "left", cursor: "pointer", background: C.slate,
        border: `1.5px solid ${C.push}`, WebkitTapHighlightColor: "transparent" }}>
        <span style={{ font: `800 40px/1 ${FD}`, color: C.ice }}>${driverNetPay(next.quote, state.driver)}</span>
        <span style={{ flex: 1, minWidth: 0 }}><span style={{ display: "block", font: `700 16px ${FB}`, color: C.ice }}>Closest open job</span>
          <span style={{ display: "block", font: `400 14px ${FB}`, color: C.mist, marginTop: 2 }}>{JOB_TYPES[next.jobType || "driveway"].label}{addOnWords(next.jobType || "driveway", next.quote, next.quote?.offer)}{dr ? ` · about ${dr.mins} min away` : ""}</span></span>
        <span style={{ font: `700 15px ${FB}`, color: C.push }}>See it</span>
      </button>}
      {open && <IncomingJob order={open} here={here} browse busy={busy} onAccept={(opt) => take(open, opt)} onPass={() => setOpen(null)} />}
    </div>
  );
}

function DriverActiveJob() {
  const { state, dispatch } = useStore();
  const LIVE = isLive(state);
  const o = state.order, q = o.quote;
  const latest = useRef(o); latest.current = o;
  const [here, setHere] = useState(o.state === "plowing" || !!o.arrivedAt);
  const [checkingIn, setCheckingIn] = useState(false);
  const dPay = driverNetPay(q, state.driver); // take-home
  const dHourly = driverHourlyFor(dPay, o.size?.mins || q.mins);
  const [pos, setPos] = useState({ x: state.driver.x, y: state.driver.y });
  const [eta, setEta] = useState(o.eta || 8);
  const [checks, setChecks] = useState({});
  const zones = o.property?.zones || [];
  const plowZones = zones.filter(z => z.mode === "plow");
  // flat roadside/dig-out jobs have no plow zones to check off
  const jtA = JOB_TYPES[o.jobType || "driveway"];
  const jobExtras = readExtras(q, q.offer);
  const checkableZones = [...(o.jobType === "driveway" || !o.jobType ? (plowZones.length || !jobExtras.length ? plowZones.map((_, i) => `Plow zone ${i + 1} cleared`) : ["Driveway plowed"]) : []),
    ...jobExtras.map((x) => (x.type === "shovel" ? `Shoveling done${x.salt ? " and salted" : ""}` : "Car dug out")),
    ...(o.jobType === "sidewalk" ? [`Shoveling done${q.salt ? " and salted" : ""}`] : [])];

  const [gps, setGps] = useState(null); // real device location {lng, lat, heading}
  const [problemOpen, setProblemOpen] = useState(false);
  const lastFix = useRef(null);         // previous GPS fix, for the mileage log

  // LIVE: tell the customer you're on the way, and bail out if they cancel.
  useEffect(() => {
    if (!LIVE || !o.jobId) return;
    if (o.state === "accepted") dispatch({ type: "ORDER_STATE", patch: { state: "enroute" } });
    const unsub = subscribeToJob(o.jobId, (row) => {
      if (row?.status === "cancelled") {
        dropFinish(o.jobId);
        dispatch({ type: "CLEAR_ORDER" });
        dispatch({ type: "TOAST", msg: row.payment_status === "captured" ? "The customer cancelled — you still get paid for the trip" : "The customer cancelled this job" });
      } else if (row?.status === "completed" && row.completed_by && row.completed_by !== "driver") {
        dispatch({ type: "CLEAR_ORDER" });
        dispatch({ type: "TOAST", msg: row.completed_by === "customer" ? "The customer confirmed this job — it's marked done" : "This job was closed and the customer was charged" });
      } else if (row?.disputed_at && !o.disputedAt) {
        dispatch({ type: "ORDER_STATE", patch: { disputedAt: Date.now() } });
        dispatch({ type: "TOAST", msg: "The customer reported a problem — DRIFT will follow up" });
      } else if (row && row.driver_id !== state.userId) look();   // could be an old update arriving late, so read the job fresh
    });
    // DRIFT can take a driver off a job. Once it's someone else's this phone can't see it at all,
    // so also look every 20 seconds. (Nothing found has to happen twice: one could be a hiccup.)
    let gone = false, missed = 0;
    const check = async (row) => {
      if (gone || !row || row.driver_id === state.userId || ["completed", "cancelled"].includes(row.status) || !isGoing(latest.current) || finishPending(o.jobId)) return;
      gone = true;
      dropFinish(o.jobId);
      const { data: mine } = await listMyQueue(state.userId).catch(() => ({ data: [] }));
      const next = (mine || []).find((r) => r.id !== o.jobId && !finishPending(r.id));
      if (latest.current.jobId !== o.jobId) return;
      dispatch({ type: "CLEAR_ORDER", jobId: o.jobId });
      if (next) dispatch({ type: "SET_ORDER", order: rowToOrder(next, state.driver) });
      dispatch({ type: "TOAST", msg: `${myCrew(state) ? "That job was moved to someone else" : "DRIFT took you off that job"}. ${next ? "Here's your next one" : "It doesn't count against you"}` });
    };
    const look = () => fetchJob(o.jobId).then(({ data, error }) => {
      if (error) return;
      missed = data ? 0 : missed + 1;
      if (data) check(data); else if (missed >= 2) check({ driver_id: null });
    }).catch(() => {});
    const iv = setInterval(look, 20000);
    const back = () => { if (document.visibilityState === "visible") look(); };
    document.addEventListener("visibilitychange", back);
    return () => { gone = true; unsub(); clearInterval(iv); document.removeEventListener("visibilitychange", back); };
  }, [LIVE, o.jobId]);

  useEffect(() => {
    if (LIVE) return;
    if (o.state !== "accepted" && o.state !== "enroute") return;
    if (eta <= 0) return; // truck has arrived — stop the drive sim
    const iv = setInterval(() => {
      setPos(p => ({ x: p.x + (50 - p.x) * .13, y: p.y + (50 - p.y) * .13 }));
      setEta(e => Math.max(0, +(e - .7).toFixed(1)));
    }, 1000);
    return () => clearInterval(iv);
  }, [o.state, eta]);

  // Real GPS: while a job is active, stream the driver's true location to the map
  // and (when Supabase is on) push it so the customer can watch the truck live.
  const [gpsBlocked, setGpsBlocked] = useState(false);
  useEffect(() => {
    const active = ["accepted", "enroute", "plowing"].includes(o.state);
    if (!active || typeof navigator === "undefined" || !navigator.geolocation) { if (active) setGpsBlocked(true); return; }
    const id = navigator.geolocation.watchPosition(
      (p) => {
        setGpsBlocked(false);
        const loc = { lng: p.coords.longitude, lat: p.coords.latitude, heading: p.coords.heading || 0 };
        setGps(loc);
        if (!(p.coords.accuracy > 100)) { addJobMiles(o.jobId, lastFix.current, loc); lastFix.current = loc; } // miles for the tax log
        if (supabaseEnabled && state.userId) {
          pushDriverLocation(state.userId, loc.lng, loc.lat, loc.heading);
        }
      },
      // Permission denied / unavailable: the customer can't see the truck move and
      // the driver can't finish on-site. Flag it loudly so the driver can fix it.
      (err) => { if (err?.code === 1 || err?.code === 2) setGpsBlocked(true); },
      { enableHighAccuracy: true, maximumAge: 5000, timeout: 15000 }
    );
    return () => navigator.geolocation.clearWatch(id);
  }, [o.state, state.userId]);

  const arrived = LIVE ? (here || o.state === "plowing") : (eta <= 0 || o.state === "plowing");
  // LIVE: the job can only be checked in, photographed and finished at the property.
  const siteLL = o.property?.center || (o.lat != null ? { lat: o.lat, lng: o.lng } : null);
  const siteM = gps && siteLL ? Math.round((milesBetween(gps, siteLL) || 0) * 1609.34) : null;
  const onSite = !LIVE || !siteLL || (siteM != null && siteM <= ON_SITE_M);
  const siteError = () => !LIVE || !siteLL ? null
    : siteM == null ? "Turn on location for DRIFT — photos and finishing only work at the property."
    : siteM > ON_SITE_M ? `You're about ${fmtDist(siteM)} from the property. Do this while you're there.` : null;
  const lastTry = useRef(0);
  const checkIn = async (at, auto) => {
    if (!LIVE || !o.jobId || checkingIn || here) return;
    const err = siteError();
    if (err) { if (!auto) dispatch({ type: "TOAST", msg: err }); return; }
    if (auto && Date.now() - lastTry.current < 60000) return;   // after a failed check-in, don't retry on every GPS update
    setCheckingIn(true);
    try {
      lastTry.current = Date.now();
      await arriveAtJob(o.jobId, at || gps);
      setHere(true);
      dispatch({ type: "ORDER_STATE", patch: { arrivedAt: Date.now() } });
      dispatch({ type: "TOAST", msg: "Checked in — take a before photo" });
    } catch (e) {
      if (e.status && e.status < 500) dispatch({ type: "TOAST", msg: e.message });
      else {   // no signal: they're here (their GPS says so), so let them work and send it later
        queueArrival(o.jobId, at || gps); setHere(true);
        dispatch({ type: "ORDER_STATE", patch: { arrivedAt: Date.now() } });
        dispatch({ type: "TOAST", msg: "You're checked in. No signal, so we'll send it when it's back" });
      }
    }
    setCheckingIn(false);
  };
  // Auto check-in when the phone gets within 150 m of the driveway.
  useEffect(() => {
    if (LIVE && !here && gps && siteM != null && siteM <= AUTO_CHECKIN_M) checkIn(gps, true);
  }, [LIVE, here, siteM]);
  // One thing to do needs no checklist: tapping Done says it.
  const allChecked = checkableZones.length <= 1 || checkableZones.every((_, i) => checks[i]);
  const jobCenter = o.property?.center;
  const initEtaD = o.eta || 8;
  const progD = jobCenter ? Math.min(1, Math.max(0, 1 - eta / initEtaD)) : 0;
  const driverLLD = LIVE ? null : jobCenter ? { lng: jobCenter.lng - 0.006 * (1 - progD), lat: jobCenter.lat + 0.004 * (1 - progD) } : null;
  const meLL = gps || driverLLD;

  const startPlow = () => dispatch({ type: "ORDER_STATE", patch: { state: "plowing" } });
  // Photos are saved on this phone first and uploaded in the background (src/lib/outbox.js).
  const savePhoto = (phase, photo) => {
    const cur = latest.current.photos || { before: [], after: [] };
    const photos = { ...cur, [phase]: [...(cur[phase] || []), photo] };
    latest.current = { ...latest.current, photos };
    dispatch({ type: "ADD_PHOTO", phase, photo });
    return photos;
  };
  // Once a photo is uploaded, add it to the job so the customer can see it too.
  const [, bump] = useState(0);
  useEffect(() => onOutbox(bump), []);
  const sent = (k) => (o.photos?.[k] || []).filter((p) => p.path && !photoPending(p.path));
  const sentKey = [...sent("before"), ...sent("after")].map((p) => p.path).join("|"), sentWas = useRef(o.photosOnJob ?? sentKey);
  useEffect(() => {
    if (!LIVE || !o.jobId || o.state === "arrived_done" || !sentKey || sentKey === sentWas.current) return;
    sentWas.current = sentKey;
    patchJob(o.jobId, { photos: { before: sent("before"), after: sent("after") } });
  }, [sentKey]);
  const [finishing, setFinishing] = useState(false);
  const [cantOpen, setCantOpen] = useState(false);
  const complete = async (photos = latest.current.photos) => {
    const err = siteError();
    if (err) { dispatch({ type: "TOAST", msg: err }); return; }
    if (LIVE && o.jobId) Promise.resolve(saveJobMiles(o.jobId, jobMiles(o.jobId))).catch(() => {}); // tax log
    if (LIVE && o.jobId && o.paymentStatus && o.paymentStatus !== "not_required") {
      setFinishing(true);
      let r;
      try { r = await sendFinish(o.jobId, photos, gps); }
      catch (e) { setFinishing(false); dispatch({ type: "ORDER_STATE", jobId: o.jobId, patch: { finishError: e.message } }); return; }
      setFinishing(false);
      // No signal: it's saved, and the app finishes it when the signal is back (see Shell).
      if (r.waiting) { dispatch({ type: "ORDER_STATE", jobId: o.jobId, patch: { state: "arrived_done", sending: true, finishError: null } }); return; }
    }
    dispatch({ type: "COMPLETE", q: { ...q, driverPay: dPay }, size: o.size });
    dispatch({ type: "ORDER_STATE", patch: { state: "arrived_done", completed: true, finishError: null } });
    dispatch({ type: "TOAST", msg: `Job complete · $${dPay} added to today` });
    notify(dispatch, { kind: "payment", title: `You earned $${dPay}`,
      body: `${o.property?.label || "Job"} complete · ${paidByCrew(state) ? `paid to ${paidByCrew(state)}` : isLive(state) ? "sent to your payouts" : "paid out to your account"}.`, role: "driver" });
    notify(dispatch, { kind: "job", title: doneTitle(o.jobType),
      body: `${doneBody(o)} Photos are on your receipt.`, role: "rider" });
  };
  // Start and Done open the camera themselves. The phone's own "Use photo" is the confirm step.
  const beforeCam = useJobCamera({ phase: "before", jobId: o.jobId, guard: siteError, onCapture: (photo) => { savePhoto("before", photo); startPlow(); } });
  const afterCam = useJobCamera({ phase: "after", jobId: o.jobId, guard: siteError, onCapture: (photo) => complete(savePhoto("after", photo)) });

  // ---- Queue: up to 3 live jobs, done in order ----
  const [queue, setQueue] = useState([]);
  const [nearbyOpen, setNearbyOpen] = useState(false);
  const loadQueue = () => { if (LIVE) listMyQueue(state.userId).then(({ data }) => setQueue((data || []).filter((r) => r.id !== o.jobId && !finishPending(r.id)))); };
  useEffect(() => { loadQueue(); const iv = setInterval(loadQueue, 20000); return () => clearInterval(iv); }, [LIVE, o.jobId, o.state]);
  const startNext = () => {
    const next = queue[0];
    if (!next) { dispatch({ type: "CLEAR_ORDER" }); return; }
    dispatch({ type: "SET_ORDER", order: { ...rowToOrder(next, state.driver), state: "accepted", driver: state.driver,
      timeline: [{ k: "accepted", t: "now", label: "Next job" }] } });
  };
  const queueBlock = LIVE && (
    <div style={{ marginTop: 14 }}>
      {queue.length > 0 && <>
        <Eyebrow>Up next ({queue.length})</Eyebrow>
        <div style={{ display: "grid", gap: 8, marginTop: 8 }}>
          {queue.map((r, i) => { const j = rowToOrder(r, state.driver); return <JobRow key={j.jobId} job={j} here={meLL} sub={i === 0 ? "Next" : `#${i + 2}`} right={null} />; })}
        </div>
      </>}
      {queue.length < 2 && o.state !== "arrived_done" && (
        <button onClick={() => setNearbyOpen(true)} style={{ ...miniBtn, width: "100%", minHeight: 46, marginTop: 10, justifyContent: "center", gap: 8 }}>
          <Icon e="plus" s={16} /> Line up another nearby job ({queue.length + 1}/3)</button>
      )}
      {nearbyOpen && <NearbySheet here={meLL} queued={queue.length + 1} onClose={() => setNearbyOpen(false)} onAdded={() => { setNearbyOpen(false); loadQueue(); }} />}
    </div>
  );

  // driver's own completion screen
  if (o.state === "arrived_done") {
    return (
      <Fade k="jobdone"><section style={{ paddingTop: 8 }}>
        <div style={{ textAlign: "center", margin: "20px 0" }}>
          <DoneCheck size={72} />
          <h2 style={{ ...H(34), margin: "16px 0 0" }}>{o.sending ? "Saved on your phone" : "Job complete"}</h2>
          <p role="status" style={{ ...sub, marginTop: 6 }}>{o.sending ? "There's no signal right now. This job finishes by itself when it's back, so you can head out. Keep DRIFT open if you can."
            : "Nice work. Payout added to today's earnings."}</p>
        </div>
        <div style={{ background: C.night2, border: `1px solid ${C.line}`, borderRadius: 14, padding: 18, marginBottom: 14 }}>
          <Row label={o.sending ? "You'll earn" : "You earned"} value={`$${dPay}`} big />
          <Row label="Effective rate" value={`$${dHourly}/hr`} amber />
        </div>
        {(o.photos?.before?.length || o.photos?.after?.length) ? (
          <div style={{ display: "flex", gap: 10, marginBottom: 14 }}>
            {["before", "after"].map(phase => {
              const p = o.photos?.[phase]?.[0];
              return p ? (
                <div key={phase} style={{ flex: 1, aspectRatio: "1.2", borderRadius: 12, overflow: "hidden",
                  border: `1px solid ${phase === "before" ? C.plow : C.push}55`, position: "relative" }}>
                  <FauxPhoto seed={p.seed} phase={phase} path={p.path} />
                  <div style={{ position: "absolute", top: 6, left: 6, background: "rgba(0,0,0,.6)", borderRadius: 5, padding: "2px 7px", font: `700 9px ${FB}`, color: "#fff" }}>{phase.toUpperCase()}</div>
                </div>
              ) : null;
            })}
          </div>
        ) : null}
        {queue.length > 0
          ? <Btn full kind="good" onClick={startNext}>Next job · {queue[0].address || "up next"}</Btn>
          : <>{LIVE && !o.sending && <NextJobCard here={meLL} />}
            <Btn full kind="good" onClick={() => dispatch({ type: "CLEAR_ORDER" })}>{o.sending ? "Back to my jobs" : "Back online for more jobs"}</Btn></>}
        {queue.length > 1 && <p style={{ ...sub, textAlign: "center", marginTop: 8 }}>{queue.length} jobs left in your queue</p>}
      </section></Fade>
    );
  }

  const hand = !isPlow(o.jobType), before = o.photos?.before || [], after = o.photos?.after || [];
  const big = { minHeight: 68, fontSize: 19, borderRadius: 18 };
  const hint = (t) => <p style={{ font: `500 13px/1.45 ${FB}`, color: C.mist, margin: "8px 2px 0", textAlign: "center" }}>{t}</p>;
  const cantFinishLink = LIVE && !o.disputedAt && (
    <button onClick={() => setCantOpen(true)} style={{ display: "block", margin: "2px auto 0", minHeight: 48, padding: "0 18px", background: "none", border: "none", cursor: "pointer",
      font: `600 15px ${FB}`, color: C.mist, WebkitTapHighlightColor: "transparent" }}>Can't finish?</button>
  );
  // At the property: the one thing to do next, right at the top.
  const actionBlock = arrived && (
    <div data-action style={{ marginBottom: 14 }}>
      {beforeCam.input}{afterCam.input}
      {o.finishError && <div role="alert" style={{ marginBottom: 10, padding: "12px 14px", borderRadius: 14, background: C.danger + "14", border: `1px solid ${C.danger}55`, font: `500 14px/1.45 ${FB}`, color: C.ice }}>
        <b>This job didn't finish.</b> {o.finishError}</div>}
      {o.state !== "plowing" ? <>
        <Btn full kind="good" onClick={() => (before.length ? startPlow() : beforeCam.open())} disabled={beforeCam.busy} style={big}>
          {!before.length && <Icon e="camera" s={20} />} {beforeCam.busy ? "Saving photo…" : hand ? "Start the job" : "Start plowing"}</Btn>
        {hint(before.length ? "Your before photo is saved." : "Opens your camera for a quick before photo. The customer sees it as proof of how it looked.")}
      </> : <>
        {checkableZones.length > 1 && <div style={{ display: "grid", gap: 8, marginBottom: 10 }}>
          {checkableZones.map((z, i) => (
            <button key={i} aria-pressed={!!checks[i]} onClick={() => setChecks(c => ({ ...c, [i]: !c[i] }))}
              style={{ display: "flex", gap: 12, alignItems: "center", textAlign: "left", cursor: "pointer",
                background: C.slate, border: `1px solid ${checks[i] ? C.push : C.line}`, borderRadius: 14, padding: "16px 14px", minHeight: 58 }}>
              <span style={{ width: 26, height: 26, borderRadius: 7, flexShrink: 0, display: "grid", placeItems: "center",
                background: checks[i] ? C.push : "transparent", border: `2px solid ${checks[i] ? C.push : C.line}`,
                color: C.onPush, fontWeight: 800 }}>{checks[i] ? <Icon e="check" s={13} /> : ""}</span>
              <span style={{ font: `600 15px ${FB}`, color: C.ice }}>{z}</span>
            </button>
          ))}
        </div>}
        {!before.length ? <>
          <Btn full onClick={beforeCam.open} disabled={beforeCam.busy} style={big}><Icon e="camera" s={20} /> {beforeCam.busy ? "Saving photo…" : "Add a before photo"}</Btn>
          {hint("This job is missing its before photo. Add one, then you can finish.")}
        </> : <>
        <Btn full onClick={() => (after.length ? complete() : afterCam.open())} disabled={!allChecked || finishing || afterCam.busy || !onSite} style={big}>
          {allChecked && onSite && !after.length && !afterCam.busy && !finishing && <Icon e="camera" s={20} />} {finishing ? "Finishing…" : afterCam.busy ? "Saving photo…" : !allChecked ? "Check off everything first"
            : !onSite ? (siteM == null ? "Waiting for your location…" : "Finish at the property") : after.length ? `Finish · collect $${dPay}` : `Done · collect $${dPay}`}</Btn>
        {hint(after.length ? "Your after photo is saved. The customer is charged when you finish." : "Opens your camera for the after photo, then finishes the job and charges the customer.")}
        </>}
      </>}
      {before.length > 0 && <div style={{ marginTop: 14 }}>
        <div style={{ font: `500 13px ${FB}`, color: C.mist, marginBottom: 8 }}>{o.state === "plowing" ? after.length ? "After photos" : "Want more than one after photo? Add extras here first." : "Before photos"}</div>
        <PhotoCapture phase={o.state === "plowing" ? "after" : "before"} photos={o.state === "plowing" ? after : before} jobId={o.jobId} guard={siteError}
          onCapture={(photo) => savePhoto(o.state === "plowing" ? "after" : "before", photo)} />
      </div>}
      {cantFinishLink}
    </div>
  );

  return (
    <section style={{ paddingTop: 18 }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-end", marginBottom: 12 }}>
        <div>
          <Eyebrow color={arrived ? C.push : C.amber}>{arrived ? "At the property" : "En route"}</Eyebrow>
          <h2 style={{ ...H(28), margin: "6px 0 0" }}>{arrived ? (isPlow(o.jobType) ? "Plow the job" : "Do the job") : LIVE ? "Head to the property" : `${Math.ceil(eta)} min to site`}</h2>
        </div>
        <div style={{ font: `800 24px ${FD}`, textTransform: "uppercase", color: C.push }}>${dPay}</div>
      </div>

      {LIVE && gpsBlocked && (
        <div style={{ display: "flex", gap: 11, alignItems: "flex-start", padding: "13px 14px", borderRadius: 14,
          background: C.danger + "14", border: `1px solid ${C.danger}55`, marginBottom: 12 }}>
          <span style={{ color: C.danger, flexShrink: 0, marginTop: 1 }}><Icon e="nosignal" s={18} /></span>
          <div style={{ minWidth: 0 }}>
            <div style={{ font: `700 14px ${FB}`, color: C.ice }}>Location is off — turn it on</div>
            <div style={{ font: `500 13px/1.45 ${FB}`, color: C.mist, marginTop: 2 }}>
              Your customer can't see your truck moving, and you can't check in or finish the job without it. Allow Location for driftplowing.com in your browser settings, then tap below.</div>
            <button onClick={() => { setGpsBlocked(false); navigator.geolocation?.getCurrentPosition(
              (p) => { setGps({ lng: p.coords.longitude, lat: p.coords.latitude, heading: p.coords.heading || 0 }); dispatch({ type: "TOAST", msg: "Location on — you're broadcasting now" }); },
              () => { setGpsBlocked(true); dispatch({ type: "TOAST", msg: "Still blocked — check your browser's location setting" }); },
              { enableHighAccuracy: true, timeout: 15000 }); }}
              style={{ ...miniBtn, minHeight: 40, padding: "0 14px", marginTop: 9, display: "inline-flex", alignItems: "center", gap: 7, fontSize: 13.5 }}>
              <Icon e="target" s={15} /> Try again</button>
          </div>
        </div>
      )}

      {wantsSalt(jtA.id, q, q.offer) && <div style={{ marginBottom: 12 }}><SaltNote title={arrived ? "Salt after you shovel" : "Bring salt or ice melt"}>
        The customer is paying extra to have the shoveled areas salted. It's included in your pay.</SaltNote></div>}

      {actionBlock}

      {MAP_ENABLED && jobCenter ? (
        <LiveMap center={jobCenter} height={220}
          route={meLL ? [[meLL.lng, meLL.lat], [jobCenter.lng, jobCenter.lat]] : []}
          markers={[
            { lng: jobCenter.lng, lat: jobCenter.lat, size: 24 },
            ...(meLL ? [{ lng: meLL.lng, lat: meLL.lat, size: 26, pulse: true }] : []),
          ]} />
      ) : (
        <StormMap pin="Site" blips={[{ id: "me", x: pos.x, y: pos.y }]} selected={{ id: "me" }} tracking driverPos={pos} showRoute />
      )}

      {/* navigation / address — nav card with distance + zone summary */}
      {(() => {
        const plowCt = zones.filter(z => z.mode === "plow").length;
        const pushCt = zones.filter(z => z.mode === "push").length;
        // crow-flies distance: real GPS when we have it, else the route sim estimate
        const dist = !arrived && meLL && jobCenter ? (milesBetween(meLL, jobCenter) || null) : null;
        return (
          <Card style={{ marginTop: 14 }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 12 }}>
              <div style={{ minWidth: 0, flex: 1 }}>
                <div style={{ font: `700 15px ${FB}`, color: C.ice }}>{o.property?.addr || "Nearby"}</div>
                <div style={{ font: `500 13px ${FB}`, color: C.mist, marginTop: 2 }}>
                  {o.property?.label || "Property"} · {jtA.label}{addOnWords(jtA.id, q, q.offer)}</div>
                <div style={{ display: "flex", gap: 14, marginTop: 10, font: `600 12.5px ${FB}`, color: C.mist, flexWrap: "wrap" }}>
                  {!arrived && dist != null && <span style={{ color: C.ice }}><Icon e="pin" s={13} color={C.plow} /> {dist < 10 ? dist.toFixed(1) : Math.round(dist)} mi away</span>}
                  {plowCt > 0 && <span><span style={{ color: C.plow }}>■</span> {plowCt} plow area{plowCt !== 1 ? "s" : ""}</span>}
                  {pushCt > 0 && <span><span style={{ color: C.push }}>■</span> {pushCt} pile spot{pushCt !== 1 ? "s" : ""}</span>}
                </div>
              </div>
            </div>
            <Btn full onClick={() => {
              const ok = openDirections({ lat: jobCenter?.lat, lng: jobCenter?.lng, addr: o.property?.addr });
              dispatch({ type: "TOAST", msg: ok ? "Opening directions in Maps…" : "No address on this job yet" });
            }} style={{ minHeight: 52, marginTop: 14 }}><Icon e="send" s={18} /> {arrived ? "Open in Maps" : "Navigate there"}</Btn>
          </Card>
        );
      })()}

      {/* LIVE: checked in automatically at the property (or tap once you're there) */}
      {LIVE && !arrived && (
        <div style={{ marginTop: 12 }}>
          <Btn full kind="good" onClick={() => checkIn(gps)} disabled={checkingIn || (siteLL && siteM == null)}
            style={{ minHeight: 64, fontSize: 18, borderRadius: 18 }}>
            {checkingIn ? "Checking in…" : siteLL && siteM == null ? "Waiting for your location…" : "I'm at the property"}</Btn>
          <p style={{ font: `500 13px/1.45 ${FB}`, color: C.mist, margin: "8px 2px 0", textAlign: "center" }}>
            {siteM == null ? "Turn on location for DRIFT. You're checked in automatically when you pull up."
              : siteM > ON_SITE_M ? `About ${fmtDist(siteM)} away · you'll be checked in automatically when you pull up`
              : "You're here — tap to check in"}</p>
          {cantFinishLink}
        </div>
      )}
      {cantOpen && <CantFinishSheet job={o} onClose={() => setCantOpen(false)} onSent={() => { setCantOpen(false); dropFinish(o.jobId); startNext(); }} />}

      {/* density routing: cluster of nearby jobs to batch (demo only for now) */}
      {!arrived && !LIVE && <ClusterRoute />}
      {queueBlock}

      <button onClick={() => setProblemOpen(true)} style={{ width: "100%", marginTop: 12, minHeight: 50, borderRadius: 14, cursor: "pointer",
        background: "transparent", border: `1px solid ${C.line}`, color: C.ice, font: `600 15px ${FB}`,
        display: "flex", alignItems: "center", justifyContent: "center", gap: 8, WebkitTapHighlightColor: "transparent" }}>
        <Icon e="warning" s={17} color={C.amber} /> Report a problem</button>
      {problemOpen && <ProblemSheet job={o} canRelease={o.state !== "plowing"} onClose={() => setProblemOpen(false)}
        onReleased={() => { setProblemOpen(false); startNext(); }} />}

      {/* chat with the customer */}
      <JobChat jobId={o.jobId} senderId={state.userId} peerName="your customer" seed={[]}
        quick={arrived ? ["Please move your car", "All done"] : ["On my way", "Please move your car", "Running a few minutes late"]} />

      {/* property map with zones — the driver's instructions */}
      <div style={{ marginTop: 14 }}>
        <Eyebrow color={C.plow}>Property map</Eyebrow>
        {o.property?.mapImg ? (
        <div style={{ marginTop: 8, borderRadius: 14, overflow: "hidden", border: `1px solid ${C.line}` }}>
          <ZoomImage src={o.property.mapImg} alt="Property outline" /></div>
        ) : (
        <div style={{ marginTop: 8, position: "relative", borderRadius: 14, overflow: "hidden", border: `1px solid ${C.line}` }}>
          <div style={{ position: "absolute", inset: 0, background: "linear-gradient(115deg,#2c3a2a,#38472f 40%,#2a3526)" }} />
          <svg viewBox="0 0 150 100" preserveAspectRatio="xMidYMid slice" style={{ position: "relative", width: "100%", aspectRatio: "1.7", display: "block" }}>
            <rect x="57" y="20" width="36" height="18" rx="1" fill="#5a4634" /><rect x="70" y="38" width="12" height="42" fill="#4b4b52" opacity=".85" />
            <rect x="18" y="72" width="114" height="9" fill="#3a3a40" opacity=".7" />
            {zones.filter((z) => z.pts).map((z, i) => {
              const legacy = Math.max(...z.pts.map(p => p.x)) <= 100 && !z._n;
              const pts = legacy ? z.pts.map(p => ({ x: p.x * 1.5, y: p.y })) : z.pts;
              const col = z.mode === "plow" ? C.plow : C.push;
              return (
                <g key={i}>
                  <polygon points={pts.map(p => `${p.x},${p.y}`).join(" ")} fill={col + "3A"} stroke={col} strokeWidth="1.1" strokeLinejoin="round" />
                  {pts.map((p, j) => <circle key={j} cx={p.x} cy={p.y} r="1.4" fill={col} />)}
                </g>
              );
            })}
          </svg>
        </div>
        )}
        <div style={{ display: "flex", gap: 12, marginTop: 8, font: `600 11px ${FB}` }}>
          {o.jobType === "sidewalk" ? <span style={{ color: SHOVEL_COLOR }}>■ Shovel these</span>
            : <><span style={{ color: C.plow }}>■ Plow these</span><span style={{ color: C.push }}>■ Push snow here</span></>}
          {hazardLabels(o.property).length > 0 && <span style={{ color: C.danger }}>■ Hazards</span>}
        </div>
        {hazardLabels(o.property).length > 0 && (
          <div style={{ marginTop: 10, padding: "11px 13px", borderRadius: 12, background: C.danger + "12", border: `1px solid ${C.danger}40` }}>
            <div style={{ display: "flex", alignItems: "center", gap: 7, font: `600 13px ${FB}`, color: C.danger, marginBottom: 7 }}>
              <Icon e="warning" s={14} /> Watch for</div>
            <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
              {hazardLabels(o.property).map((h, i) => <Chip key={i} color={C.danger}>{h}</Chip>)}
            </div>
          </div>
        )}
      </div>

      {jobExtras.length > 0 && <ExtrasForDriver extras={jobExtras} property={o.property} pays={jtA.id === "driveway" ? partPays(q, jobExtras, dPay).extras : undefined} />}

      {/* customer's special instructions — their own words to the driver */}
      {o.property?.instructions && (
        <div style={{ marginTop: 14, padding: "14px", borderRadius: 14, background: C.amber + "12", border: `1px solid ${C.amber}44` }}>
          <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 7 }}>
            <Icon e="chat" s={16} color={C.amber} />
            <Eyebrow color={C.amber}>From the customer</Eyebrow>
          </div>
          <p style={{ font: `500 15px/1.5 ${FB}`, color: C.ice, margin: 0 }}>{o.property.instructions}</p>
        </div>
      )}

    </section>
  );
}

// ---- Job camera: one tap opens the phone's camera. The photo is saved on the phone first,
// so a weak signal never loses it. (The demo makes a pretend photo instead.)
function useJobCamera({ phase, jobId, guard, onCapture }) {
  const { state, dispatch } = useStore();
  const [busy, setBusy] = useState(false);
  const fileRef = useRef(null);
  const real = isLive(state) && !!jobId;
  const onFile = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    // Photos must be taken now, at the property (no old camera-roll shots).
    const err = guard?.();
    if (err) { dispatch({ type: "TOAST", msg: err }); return; }
    if (file.lastModified && Date.now() - file.lastModified > PHOTO_MAX_AGE_MIN * 60000) {
      dispatch({ type: "TOAST", msg: "Use a photo you take right now with the camera." }); return;
    }
    setBusy(true);
    let photo = null;
    try { photo = await addPhoto(jobId, phase, file); }
    catch (e2) { dispatch({ type: "TOAST", msg: `Photo didn't save — ${e2.message}` }); }
    setBusy(false);
    if (photo) onCapture(photo);
  };
  const open = () => {
    if (busy) return;
    if (real) {
      const err = guard?.();
      if (err) { dispatch({ type: "TOAST", msg: err }); return; }
      fileRef.current?.click(); return;
    }
    setBusy(true);
    setTimeout(() => { setBusy(false); onCapture({ seed: Math.floor(Math.random() * 90) + 1, phase, ts: Date.now() }); }, 550);
  };
  return { open, busy, input: real ? <input ref={fileRef} data-camera={phase} type="file" accept="image/*" capture="environment" onChange={onFile} style={{ display: "none" }} /> : null };
}

// The photos so far, plus a tile to add another.
function PhotoCapture({ phase, photos, onCapture, jobId, guard }) {
  const { open: snap, busy: capturing, input } = useJobCamera({ phase, jobId, guard, onCapture });
  const col = phase === "before" ? C.plow : C.push;
  return (
    <div>
      {input}
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
        {photos.map((p, i) => (
          <div key={i} style={{ width: 72, height: 72, borderRadius: 10, overflow: "hidden", border: `1px solid ${col}66`, position: "relative" }}>
            <FauxPhoto seed={p.seed} phase={phase} path={p.path} />
            <div style={{ position: "absolute", bottom: 3, left: 3, background: "rgba(0,0,0,.6)", borderRadius: 4, padding: "1px 5px", font: `700 8px ${FB}`, color: "#fff" }}>{p.path && photoPending(p.path) ? "SENDING" : phase.toUpperCase()}</div>
          </div>
        ))}
        <button onClick={snap} disabled={capturing} aria-label={`Add another ${phase} photo`}
          style={{ width: 72, height: 72, borderRadius: 10, cursor: capturing ? "default" : "pointer",
            background: C.slate, border: `1.5px dashed ${col}88`, color: col, display: "grid", placeItems: "center" }}>
          {capturing
            ? <span style={{ width: 20, height: 20, borderRadius: "50%", border: `2px solid ${col}44`, borderTopColor: col, animation: "spin .7s linear infinite" }} />
            : <span style={{ fontSize: 22 }}><Icon e="camera" s={22} /></span>}
        </button>
      </div>
    </div>
  );
}

// ---- Driver payouts (Stripe Connect, embedded onboarding) -----------------
// Signed-in drivers set up payouts right inside the app. Stripe collects bank
// and tax (W-9) details; DRIFT never sees them.
function PayoutsCard() {
  const { dispatch } = useStore();
  const [st, setSt] = useState(null);       // { hasAccount, ready, due, owed, paidNow }
  const [err, setErr] = useState(null);
  const [open, setOpen] = useState(false);
  const refresh = () => connectStatus()
    .then((r) => { setSt(r); setErr(null);
      if (r.paidNow > 0) dispatch({ type: "TOAST", msg: `$${r.paidNow} in earnings sent to your Stripe balance` }); })
    .catch((e) => setErr(e.message));
  // Stripe Connect is dormant: don't hit the Connect endpoints at all.
  useEffect(() => { if (CONNECT_ENABLED) refresh(); }, []);
  if (!CONNECT_ENABLED) return null;
  const openDashboard = async () => {
    try { const { url } = await connectDashboard(); window.open(url, "_blank", "noopener"); }
    catch (e) { dispatch({ type: "TOAST", msg: e.message }); }
  };
  const card = { background: C.slate, border: `1px solid ${C.line}`, borderRadius: 16, padding: S.lg, marginBottom: S.md };
  if (err) return <div style={card}><div style={{ font: `600 14px ${FB}`, color: C.ice }}>Payouts</div>
    <p style={{ font: `400 13px ${FB}`, color: C.mist, margin: "6px 0 0" }}>{err}</p></div>;
  if (!st) return <div style={card}><Skeleton h={16} w="40%" /><div style={{ height: 10 }} /><Skeleton h={44} r={12} /></div>;
  return (
    <div style={card}>
      <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
        <span style={{ color: st.ready ? C.push : C.amber, display: "flex" }}><Icon e="bank" s={20} /></span>
        <div style={{ flex: 1 }}>
          <div style={{ font: `600 15px ${FB}`, color: C.ice }}>{st.ready ? "Payouts are on" : "Set up payouts"}</div>
          <div style={{ font: `400 13px ${FB}`, color: C.mist, marginTop: 2 }}>
            {st.ready ? "Your share of each job goes to your Stripe balance and then your bank automatically."
              : "Add your bank and tax info with Stripe so you can get paid. Takes a few minutes."}</div>
        </div>
      </div>
      {st.owed > 0 && (
        <div style={{ marginTop: 12, padding: "10px 12px", borderRadius: 12, background: C.night2, font: `500 13px ${FB}`, color: C.ice }}>
          ${Math.round(st.owed)} in earnings is waiting for you{st.ready ? "" : " — finish setup to get it"}.
        </div>
      )}
      <div style={{ marginTop: 14, display: "grid", gap: 8 }}>
        {!st.ready && <Btn full kind="good" onClick={() => setOpen(true)}>{st.hasAccount ? "Continue setup" : "Set up payouts"}</Btn>}
        {st.hasAccount && <Btn full kind="dark" onClick={openDashboard}>Payout history and tax forms</Btn>}
      </div>
      <p style={{ font: `400 13px ${FB}`, color: C.mistDim, textAlign: "center", margin: "10px 0 0" }}>
        Secured by Stripe · DRIFT never sees your bank details</p>
      {open && <PayoutSetupSheet askType={!st.hasAccount} onClose={() => { setOpen(false); refresh(); }} />}
    </div>
  );
}

// First time only: are you getting paid as yourself or as a business?
function PayoutTypeStep({ onPick }) {
  const [type, setType] = useState("individual");
  const [biz, setBiz] = useState("");
  const opt = (id, icon, title, sub) => (
    <button onClick={() => setType(id)} style={{ textAlign: "left", width: "100%", cursor: "pointer", display: "flex", gap: 12, alignItems: "flex-start",
      padding: "14px 14px", borderRadius: 14, background: type === id ? C.amber + "14" : C.slate,
      border: `1.5px solid ${type === id ? C.amber : C.line}`, color: C.ice, WebkitTapHighlightColor: "transparent" }}>
      <span style={{ color: type === id ? C.amber : C.mist, display: "flex", marginTop: 2 }}><Icon e={icon} s={20} /></span>
      <span><span style={{ display: "block", font: `600 15px ${FB}` }}>{title}</span>
        <span style={{ display: "block", font: `400 13px/1.45 ${FB}`, color: C.mist, marginTop: 3 }}>{sub}</span></span>
    </button>
  );
  return (
    <div>
      <p style={{ ...sub, margin: "0 0 14px" }}>Who should DRIFT pay?</p>
      <div style={{ display: "grid", gap: 10 }}>
        {opt("individual", "user", "Me", "Paid to your personal bank account. You'll use your SSN for tax forms.")}
        {opt("company", "building", "My business", "Paid to your business bank account under its EIN. Great for plow or landscaping companies — you pay your own crew.")}
      </div>
      {type === "company" && (
        <input value={biz} onChange={(e) => setBiz(e.target.value)} placeholder="Legal business name (e.g. North Shore Plowing LLC)"
          style={{ ...inp, marginTop: 12 }} />
      )}
      <div style={{ marginTop: 16 }}>
        <Btn full disabled={type === "company" && biz.trim().length < 2} onClick={() => onPick({ entityType: type, businessName: biz.trim() })}>Continue</Btn>
      </div>
      <p style={{ font: `400 13px ${FB}`, color: C.mistDim, textAlign: "center", margin: "10px 0 0" }}>This can't be switched later, so pick the one your taxes go under.</p>
    </div>
  );
}

function PayoutSetupSheet({ onClose, askType }) {
  const [choice, setChoice] = useState(askType ? null : {});
  return (
    <Sheet onClose={onClose}>
      <h3 style={{ ...H(24), margin: "0 0 12px" }}>Set up payouts</h3>
      {choice ? <PayoutOnboarding choice={choice} onClose={onClose} /> : <PayoutTypeStep onPick={setChoice} />}
    </Sheet>
  );
}

function PayoutOnboarding({ choice, onClose }) {
  const [attempt, setAttempt] = useState(0);
  const [err, setErr] = useState("");
  if (err) return (
    <div style={{ padding: "8px 0 4px" }}>
      <div style={{ font: `600 15px/1.4 ${FB}`, color: C.ice, marginBottom: 6 }}>Payout setup couldn't start</div>
      <div style={{ font: `400 14px/1.5 ${FB}`, color: C.mist, marginBottom: 16 }}>{err}</div>
      <Btn full onClick={() => { setErr(""); setAttempt((a) => a + 1); }}>Try again</Btn>
    </div>
  );
  return <PayoutOnboardingFrame key={attempt} choice={choice} onClose={onClose} onError={setErr} />;
}

function PayoutOnboardingFrame({ choice, onClose, onError }) {
  const fail = (e, where) => {
    const msg = (e && (e.message || e.type)) || String(e || "Unknown error");
    try { logError(e instanceof Error ? e : new Error(msg), `payout setup: ${where}`); } catch { /* ignore */ }
    onError(msg);
  };
  const [instance] = useState(() => loadConnectAndInitialize({
    publishableKey: STRIPE_PK,
    fetchClientSecret: async () => {
      try { return await connectSession(choice); }
      catch (e) { fail(e, "server"); throw e; }
    },
    appearance: {
      overlays: "dialog",
      variables: { colorPrimary: C.amber, colorBackground: C.night2, colorText: C.ice,
        colorSecondaryText: C.mist, colorBorder: C.line, borderRadius: "12px",
        fontFamily: "-apple-system, system-ui, sans-serif" },
    },
  }));
  return (
    <ConnectComponentsProvider connectInstance={instance}>
      <ConnectNotificationBanner />
      <ConnectAccountOnboarding onExit={onClose} onLoadError={({ error }) => fail(error, "stripe")} />
    </ConnectComponentsProvider>
  );
}

// ---- Payout method (bank is the Stripe default; Venmo/CashApp/Apple Pay are
// paid out manually each week by DRIFT, so the driver just saves their handle) ----
export const PAYOUT_METHODS = [
  { id: "venmo", label: "Venmo", icon: "cash", hint: "Paid weekly to your Venmo",
    fieldLabel: "Venmo username", handle: "@your-username", example: "@jordan-smith",
    find: "Open Venmo → Me. Your username is the @name under your profile.", inputMode: "text" },
  { id: "cashapp", label: "Cash App", icon: "cash", hint: "Paid weekly to your $Cashtag",
    fieldLabel: "Cash App $Cashtag", handle: "$YourCashtag", example: "$JordanSmith",
    find: "Open Cash App → tap your profile. Your $Cashtag is under your name.", inputMode: "text" },
  { id: "applepay", label: "Apple Pay / Apple Cash", icon: "mobile", hint: "Sent weekly as Apple Cash to your phone number",
    fieldLabel: "Phone number (for Apple Cash)", handle: "(218) 555-0199", example: "(218) 555-0199",
    find: "Apple Cash is sent by text to the phone number on your iPhone's Apple ID.", inputMode: "tel" },
  { id: "paypal", label: "PayPal", icon: "cash", hint: "Paid weekly to your PayPal",
    fieldLabel: "PayPal email or PayPal.Me link", handle: "you@email.com or paypal.me/you", example: "jordan@email.com",
    find: "Use the email on your PayPal account, or your paypal.me/ link.", inputMode: "email" },
  { id: "bank", label: "Bank / direct deposit", icon: "bank", hint: "Coming soon — automatic weekly deposits",
    fieldLabel: "Bank details", handle: "Routing + account", find: "", comingSoon: true },
];
export const payoutMethodDef = (id) => PAYOUT_METHODS.find((m) => m.id === id) || PAYOUT_METHODS[0];
// Light format checks so money doesn't go to a mistyped handle. Returns an error
// string to show, or "" when it looks right. Deliberately forgiving — it nudges,
// it doesn't nitpick.
export function validatePayoutHandle(method, raw) {
  const v = (raw || "").trim();
  if (v.length < 2) return "Add your handle so DRIFT knows where to pay you.";
  const digits = v.replace(/\D/g, "");
  switch (method) {
    case "venmo":
      if (/\s/.test(v)) return "Venmo usernames have no spaces — it's the @name on your profile.";
      if (!/^@?[A-Za-z0-9_.-]{3,}$/.test(v)) return "That doesn't look like a Venmo username. It's the @name on your profile.";
      return "";
    case "cashapp":
      if (!/^\$?[A-Za-z][A-Za-z0-9_]{1,}$/.test(v)) return "A $Cashtag starts with $ and has no spaces, e.g. $JordanSmith.";
      return "";
    case "applepay":
      if (digits.length !== 10 && !(digits.length === 11 && digits[0] === "1"))
        return "Enter the 10-digit phone number on your iPhone's Apple ID — Apple Cash is sent there by text.";
      return "";
    case "paypal":
      if (/^https?:\/\/(www\.)?paypal\.me\//i.test(v) || /^paypal\.me\//i.test(v)) return "";
      if (/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(v)) return "";
      return "Use your PayPal email, or your paypal.me/ link.";
    default:
      return "";
  }
}
// Normalize to the canonical shape before saving (add @, $, format phone).
export function normalizePayoutHandle(method, raw) {
  const v = (raw || "").trim();
  if (method === "venmo") return v.startsWith("@") ? v : "@" + v;
  if (method === "cashapp") return v.startsWith("$") ? v : "$" + v;
  if (method === "applepay") {
    const d = v.replace(/\D/g, "").replace(/^1/, "");
    return d.length === 10 ? `(${d.slice(0, 3)}) ${d.slice(3, 6)}-${d.slice(6)}` : v;
  }
  return v;
}
function payoutMethodSub(driver) {
  const method = driver?.payoutMethod || "bank";
  const m = payoutMethodDef(method);
  // "bank" is the stored default but it's Coming soon, so an un-set driver needs to pick one.
  if (method === "bank" || !driver?.payoutHandle) return "Tap to choose how you get paid";
  return `${m.label} · ${driver.payoutHandle}`;
}

// Pick an app and type your handle. Used in Account and in snowblower / shovel sign-up.
export function PayoutPicker({ method, setMethod, handle, setHandle, touched, setTouched, methods = PAYOUT_METHODS }) {
  const def = payoutMethodDef(method);
  const err = def.comingSoon ? "" : validatePayoutHandle(method, handle);
  return (
    <>
      <div style={{ display: "grid", gap: 8 }}>
        {methods.map((m) => {
          const on = method === m.id;
          const soon = !!m.comingSoon;
          return (
            <button key={m.id} type="button" disabled={soon} onClick={() => { if (!soon) { setMethod(m.id); setTouched(false); } }}
              style={{ display: "flex", gap: 12, alignItems: "flex-start", textAlign: "left", cursor: soon ? "default" : "pointer",
                padding: "13px 14px", borderRadius: 14, background: on ? C.amber + "14" : C.slate, opacity: soon ? 0.55 : 1,
                border: `1.5px solid ${on ? C.amber : C.line}`, WebkitTapHighlightColor: "transparent" }}>
              <span style={{ color: on ? C.amber : C.mist, display: "flex", marginTop: 1 }}><Icon e={m.icon} s={20} /></span>
              <span style={{ flex: 1 }}>
                <span style={{ display: "flex", alignItems: "center", gap: 8 }}>
                  <span style={{ font: `600 15px ${FB}`, color: C.ice }}>{m.label}</span>
                  {soon && <span style={{ font: `600 10.5px ${FB}`, letterSpacing: ".04em", textTransform: "uppercase", color: C.mist, background: C.night2, borderRadius: 6, padding: "2px 7px" }}>Coming soon</span>}
                </span>
                <span style={{ display: "block", font: `400 13px/1.4 ${FB}`, color: C.mist, marginTop: 2 }}>{m.hint}</span>
              </span>
              {on && <Icon e="check" s={16} color={C.amber} />}
            </button>
          );
        })}
      </div>
      {!def.comingSoon && (
        <div style={{ marginTop: 14 }}>
          <label style={{ font: `600 13px ${FB}`, color: C.mist }}>{def.fieldLabel || `Your ${def.label} handle`}</label>
          <input value={handle} onChange={(e) => setHandle(e.target.value)} onBlur={() => setTouched(true)} placeholder={def.handle}
            inputMode={def.inputMode || "text"} autoCapitalize="none" autoCorrect="off" spellCheck={false}
            autoComplete="off" style={{ ...inp, marginTop: 6, borderColor: touched && err ? C.danger : undefined }} />
          {touched && err && (
            <p style={{ display: "flex", gap: 7, alignItems: "flex-start", font: `500 12.5px/1.45 ${FB}`, color: C.danger, margin: "8px 0 0" }}>
              <span style={{ display: "flex", marginTop: 1, flexShrink: 0 }}><Icon e="warning" s={14} /></span>
              <span>{err}</span></p>
          )}
          {def.find && !(touched && err) && (
            <p style={{ display: "flex", gap: 7, alignItems: "flex-start", font: `400 12.5px/1.45 ${FB}`, color: C.mist, margin: "8px 0 0" }}>
              <span style={{ color: C.plow, display: "flex", marginTop: 1, flexShrink: 0 }}><Icon e="pin" s={14} /></span>
              <span>{def.find}</span></p>
          )}
          <p style={{ font: `400 12.5px/1.45 ${FB}`, color: C.mistDim, margin: "8px 0 0" }}>
            Double-check this — it's exactly where your money goes. DRIFT sends your {def.label} payout by hand each week.</p>
        </div>
      )}
    </>
  );
}

function PayoutMethodSheet({ onClose }) {
  const { state, dispatch } = useStore();
  const d = state.driver || {};
  // Start on the driver's saved method if it's a real (selectable) one, else the first app method.
  const savedReal = PAYOUT_METHODS.find((m) => m.id === d.payoutMethod && !m.comingSoon);
  const [method, setMethod] = useState(savedReal ? savedReal.id : PAYOUT_METHODS[0].id);
  const [handle, setHandle] = useState(d.payoutHandle || "");
  const [touched, setTouched] = useState(false);
  const [saving, setSaving] = useState(false);
  const def = payoutMethodDef(method);
  const err = def.comingSoon ? "" : validatePayoutHandle(method, handle);
  const ready = !err && !def.comingSoon;
  const save = async () => {
    if (def.comingSoon) return;
    if (err) { setTouched(true); return; }
    setSaving(true);
    const clean = normalizePayoutHandle(method, handle);
    const patch = { payout_method: method, payout_handle: clean };
    if (isLive(state)) {
      const { error } = await updateMyProfile(state.userId, patch);
      if (error) { setSaving(false); dispatch({ type: "TOAST", msg: `Couldn't save — ${error.message}` }); return; }
    }
    dispatch({ type: "DRIVER_PATCH", patch: { payoutMethod: method, payoutHandle: clean } });
    setSaving(false);
    dispatch({ type: "TOAST", msg: `${def.label} payout saved` });
    onClose();
  };
  return (
    <Sheet onClose={onClose}>
      <h3 style={{ ...H(24), margin: "0 0 4px" }}>How you get paid</h3>
      <p style={{ ...sub, margin: "0 0 16px" }}>Pick where your earnings go and save your handle. DRIFT sends your weekly earnings there — nothing to set up, no Stripe account needed.</p>
      <PayoutPicker {...{ method, setMethod, handle, setHandle, touched, setTouched }} />
      <div style={{ marginTop: 16 }}>
        <Btn full kind="good" disabled={!ready || saving} onClick={save}>{saving ? "Saving…" : "Save payout method"}</Btn>
      </div>
    </Sheet>
  );
}

// The payout banner in the Earnings tab: shows the driver's chosen app payout
// method (or prompts them to pick one) and opens the method sheet. No Stripe
// onboarding button — earnings are paid out by DRIFT each week.
function PayoutMethodBanner() {
  const { state } = useStore();
  const d = state.driver || {};
  const [open, setOpen] = useState(false);
  const hasMethod = d.payoutHandle && (d.payoutMethod || "bank") !== "bank";
  const def = payoutMethodDef(d.payoutMethod || "bank");
  return (
    <div style={{ background: C.slate, border: `1px solid ${hasMethod ? C.push : C.amber}55`, borderRadius: 16, padding: S.lg, marginBottom: S.md }}>
      <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 8 }}>
        <span style={{ color: hasMethod ? C.push : C.amber, display: "flex" }}><Icon e="cash" s={20} /></span>
        <div style={{ flex: 1 }}>
          <div style={{ font: `700 15px ${FB}`, color: C.ice }}>{hasMethod ? "Payouts are set" : "Set up your payout"}</div>
          <div style={{ font: `400 13px ${FB}`, color: C.mist, marginTop: 2 }}>
            {hasMethod ? `${def.label} · ${d.payoutHandle}` : "Choose Venmo, Cash App or Apple Pay and add your handle."}</div>
        </div>
      </div>
      <Btn full kind={hasMethod ? "dark" : "good"} onClick={() => setOpen(true)}>{hasMethod ? "Change payout method" : "Choose how you get paid"}</Btn>
      <p style={{ font: `400 13px ${FB}`, color: C.mistDim, textAlign: "center", margin: "10px 0 0" }}>
        You keep 80% of every offer, the full ${CALLOUT_FEE} call-out and 100% of tips. DRIFT pays you weekly.</p>
      {open && <PayoutMethodSheet onClose={() => setOpen(false)} />}
    </div>
  );
}

// What DRIFT has actually sent this driver, all time, with every payout listed.
function PaidCard({ p, failed, onRetry }) {
  const [all, setAll] = useState(false);
  const usd = (v) => `$${Number(v).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  if (!p) return (
    <Card style={{ marginBottom: S.lg }}><Eyebrow color={C.mist}>Paid to you, all time</Eyebrow>
      {failed ? <><p style={{ font: `400 14px/1.45 ${FB}`, color: C.mist, margin: "10px 0 12px" }}>Couldn't load your payouts.</p><Btn kind="dark" onClick={onRetry}>Try again</Btn></>
        : <div style={{ marginTop: 12 }}><Skeleton h={34} w="45%" /></div>}
    </Card>
  );
  const rows = all ? p.payouts : p.payouts.slice(0, 3);
  return (
    <Card style={{ marginBottom: S.lg }}>
      <Eyebrow color={C.mist}>Paid to you, all time</Eyebrow>
      <div style={{ font: `800 40px/1 ${FD}`, color: C.push, marginTop: 10 }}>{usd(p.paid)}</div>
      {p.unpaid > 0 && <div style={{ font: `500 14px ${FB}`, color: C.mist, marginTop: 6 }}>Plus {usd(p.unpaid)} earned, not paid yet</div>}
      {!p.payouts.length && <div style={{ font: `400 14px/1.45 ${FB}`, color: C.mist, marginTop: 6 }}>Your payouts show up here once DRIFT sends them.</div>}
      {rows.length > 0 && <div style={{ marginTop: 14 }}>{rows.map((r) => (
        <div key={r.id} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, padding: "11px 0", borderTop: `1px solid ${C.lineSoft}` }}>
          <div style={{ minWidth: 0 }}>
            <div style={{ font: `600 14px ${FB}`, color: C.ice }}>{new Date(r.at).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" })}</div>
            {(r.method || r.handle) && <div style={{ font: `400 13px ${FB}`, color: C.mist, marginTop: 2, overflowWrap: "anywhere" }}>{[r.method && payoutMethodDef(r.method)?.label, r.handle].filter(Boolean).join(" · ")}</div>}
          </div>
          <b style={{ font: `700 15px ${FB}`, color: C.ice, flexShrink: 0 }}>{usd(r.amount)}</b>
        </div>))}</div>}
      {p.payouts.length > 3 && <div style={{ marginTop: 8 }}><Btn full kind="dark" onClick={() => setAll(!all)}>{all ? "Show less" : `See all ${p.payouts.length} payouts`}</Btn></div>}
    </Card>
  );
}

function DriverEarnings({ onReferral }) {
  const { state, dispatch } = useStore();
  const LIVE = isLive(state);
  const e = state.earnings;
  const ref = state.driverReferral;
  const max = Math.max(...e.payouts.map(p => p.amt), 1);
  const [sel, setSel] = useState(null);
  const animWeek = useCountUp(e.week, 600);
  const [paid, setPaid] = useState(null), [paidErr, setPaidErr] = useState(false);
  const loadPaid = () => fetchMyPayouts().then((r) => { setPaid(r); setPaidErr(false); }).catch(() => setPaidErr(true));
  useEffect(() => {
    if (!LIVE) return;
    loadPaid();
    const back = () => { if (document.visibilityState === "visible") loadPaid(); };   // coming back from the "You've been paid" alert
    document.addEventListener("visibilitychange", back);
    return () => document.removeEventListener("visibilitychange", back);
  }, [LIVE, state.userId]);
  const due = paid ? paid.unpaid : e.week;

  // Reliability badge + rating — real data only (star rating never faked).
  const d = state.driver || {};
  const tier = reliabilityTier(d);
  const rel = RELIABILITY[tier];
  const relColor = { top: "#C98A2B", reliable: C.push, new: C.plow }[tier];
  const relChip = { top: "★ Top-rated", reliable: "● Reliable", new: "● New driver" }[tier];
  const rating = Number(d.rating || 0);
  const hasRating = rating > 0 && (d.reviews || d.ratingsCount || d.ratings_count || 0) > 0;
  // Where payouts go (shown in the "Paid Monday" pill).
  const co = paidByCrew(state);
  const payTo = d.payoutHandle && (d.payoutMethod || "bank") !== "bank"
    ? `direct to ${payoutMethodDef(d.payoutMethod).label}` : "set up payout";

  return (
    <Fade k="earn"><section style={{ paddingTop: 18 }}>
      {/* hero — this week's earnings, the one number that matters */}
      <div style={{ borderRadius: 22, padding: "22px 20px 20px", marginBottom: S.md, position: "relative", overflow: "hidden",
        background: `linear-gradient(155deg, ${C.amber} 0%, ${C.amberDeep} 100%)`, boxShadow: E.mid }}>
        <div style={{ position: "absolute", right: -40, top: -50, width: 200, height: 200, borderRadius: 99,
          background: "radial-gradient(circle, rgba(255,255,255,.16), transparent 70%)" }} />
        <div style={{ font: `600 11px ${FM}`, letterSpacing: ".12em", textTransform: "uppercase", color: "rgba(255,255,255,.72)" }}>This week</div>
        <div style={{ font: `800 56px/1 ${FD}`, textTransform: "uppercase", letterSpacing: ".005em", color: "#fff", margin: "6px 0 2px" }}>${animWeek}</div>
        <div style={{ display: "inline-flex", alignItems: "center", gap: 7, background: "rgba(255,255,255,.14)",
          border: "1px solid rgba(255,255,255,.22)", padding: "6px 11px", borderRadius: 99, font: `600 12.5px ${FB}`, color: "#fff", marginTop: 6 }}>
          <span style={{ width: 7, height: 7, borderRadius: 99, background: "#9BE3BE", boxShadow: "0 0 0 3px rgba(155,227,190,.28)" }} />
          {co ? `Paid to ${co}` : `Paid Monday · ${payTo}`}
        </div>
        <div style={{ font: `500 13px ${FB}`, color: "rgba(255,255,255,.82)", marginTop: 12 }}>
          {e.week > 0 ? `$${e.today} today · ${e.jobsToday} job${e.jobsToday !== 1 ? "s" : ""} completed`
            : "Your first cleared driveway shows up here."}
        </div>
        <div style={{ position: "absolute", left: 0, right: 0, bottom: 0, height: 5,
          background: "linear-gradient(90deg, transparent, rgba(255,255,255,.5), transparent)" }} />
      </div>

      {/* trust strip — reliability badge + rating (real) */}
      <div style={{ display: "flex", gap: 10, marginBottom: S.lg }}>
        <div style={{ flex: 1, background: C.slate, border: `1px solid ${C.line}`, borderRadius: 16, padding: "13px 14px" }}>
          <div style={{ font: `600 11px ${FM}`, letterSpacing: ".08em", textTransform: "uppercase", color: C.mistDim }}>Reliability</div>
          <span style={{ display: "inline-flex", alignItems: "center", gap: 6, marginTop: 7, padding: "5px 10px", borderRadius: 99,
            font: `700 12.5px ${FB}`, color: relColor, background: relColor + "1A", border: `1px solid ${relColor}55` }}>{relChip}</span>
        </div>
        <div style={{ flex: 1, background: C.slate, border: `1px solid ${C.line}`, borderRadius: 16, padding: "13px 14px" }}>
          <div style={{ font: `600 11px ${FM}`, letterSpacing: ".08em", textTransform: "uppercase", color: C.mistDim }}>Rating</div>
          {hasRating ? (
            <div style={{ display: "flex", alignItems: "center", gap: 6, marginTop: 7 }}>
              <span style={{ font: `700 18px ${FD}`, color: C.ice }}>{rating.toFixed(1)}</span>
              <Stars v={rating} size={13} />
            </div>
          ) : (
            <div style={{ marginTop: 7 }}>
              <span style={{ color: C.mistDim }}><Stars v={0} size={13} /></span>
              <div style={{ font: `500 11px ${FB}`, color: C.mistDim, marginTop: 2 }}>No ratings yet</div>
            </div>
          )}
        </div>
      </div>

      {/* this week, day by day */}
      <Card style={{ marginBottom: S.lg }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", marginBottom: 14 }}>
          <Eyebrow color={C.mist}>{LIVE ? "Last 7 days" : "Daily payouts"}</Eyebrow>
          <span style={{ font: `500 13px ${FB}`, color: sel ? C.ice : C.mist }}>{sel ? `${sel.d} · $${sel.amt}` : `$${Math.round(e.payouts.reduce((t, p) => t + p.amt, 0))} total`}</span>
        </div>
        {e.payouts.every(p => !p.amt) ? (
          <div style={{ height: 120, display: "grid", placeItems: "center", textAlign: "center", font: `400 14px/1.45 ${FB}`, color: C.mist,
            borderRadius: 12, background: `repeating-linear-gradient(0deg, transparent 0 29px, ${C.lineSoft} 29px 30px)` }}>
            No payouts yet this week.<br />Your first storm will show up here.</div>
        ) : (
          <div style={{ position: "relative", display: "flex", alignItems: "flex-end", gap: 8, height: 140, paddingTop: 18,
            background: `repeating-linear-gradient(0deg, ${C.lineSoft} 0 1px, transparent 1px 30px)` }}>
            {e.payouts.map((p, i) => {
              const on = sel?.d === p.d, today = i === e.payouts.length - 1;
              return (
                <button key={p.d + i} onClick={() => setSel(on ? null : p)} aria-label={`${p.d}: $${p.amt}`}
                  style={{ flex: 1, height: "100%", display: "flex", flexDirection: "column", justifyContent: "flex-end", alignItems: "center", gap: 6,
                    background: "none", border: "none", cursor: "pointer", padding: 0, WebkitTapHighlightColor: "transparent" }}>
                  {p.amt > 0 && <span style={{ font: `600 11.5px ${FB}`, color: on || today ? C.ice : C.mist }}>${Math.round(p.amt)}</span>}
                  <div style={{ width: "100%", height: p.amt ? `${Math.max(6, (p.amt / max) * 88)}px` : 3, borderRadius: "7px 7px 3px 3px",
                    background: on ? C.push : today ? C.amber : C.amber + "99", transition: `all .25s ${EASE}` }} />
                  <span style={{ font: `${today ? 700 : 500} 12px ${FB}`, color: on || today ? C.ice : C.mist }}>{today ? "Today" : p.d}</span>
                </button>
              );
            })}
          </div>
        )}
        {e.week > 0 && !co && <div style={{ display: "flex", gap: 8, alignItems: "flex-start", marginTop: 14, paddingTop: 12, borderTop: `1px solid ${C.lineSoft}`,
          font: `400 13px/1.45 ${FB}`, color: C.mist }}>
          <Icon e="bank" s={15} style={{ marginTop: 2, flexShrink: 0 }} />
          <span>Taxes aren't taken out — a common rule of thumb is to set aside about 25%, so <b style={{ color: C.ice }}>${Math.round(e.week * 0.25)}</b> of this week. Ask a tax pro for your situation.</span>
        </div>}
      </Card>

      {/* all-time — who you are on the platform (real lifetime numbers) */}
      {(() => {
        const ltJobs = e.lifetimeJobs != null ? e.lifetimeJobs : (d.jobs || 0);
        const ltEarned = e.lifetimeEarned != null ? e.lifetimeEarned : null;
        const relLabel = { top: "Top-rated", reliable: "Reliable", new: "New" }[tier];
        return (
          <Card style={{ marginBottom: S.lg }}>
            <Eyebrow color={C.mist}>All time</Eyebrow>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 10, marginTop: 12 }}>
              <div>
                <div style={{ font: `800 26px ${FD}`, textTransform: "uppercase", color: C.ice }}>{ltJobs}</div>
                <div style={{ font: `500 12.5px ${FB}`, color: C.mist, marginTop: 3 }}>Jobs done</div>
              </div>
              <div>
                <div style={{ font: `800 26px ${FD}`, textTransform: "uppercase", color: C.amber }}>{ltEarned != null ? `$${Math.round(ltEarned).toLocaleString()}` : "—"}</div>
                <div style={{ font: `500 12.5px ${FB}`, color: C.mist, marginTop: 3 }}>Earned</div>
              </div>
              <div>
                <div style={{ font: `800 26px ${FD}`, textTransform: "uppercase", color: relColor }}>{relLabel}</div>
                <div style={{ font: `500 12.5px ${FB}`, color: C.mist, marginTop: 3 }}>Standing</div>
              </div>
            </div>
          </Card>
        );
      })()}

      {/* all-time pay: counts only what the owner marked as paid */}
      {co && <Card style={{ marginBottom: S.lg }}><Eyebrow color={C.ice}>{co} pays you</Eyebrow>
        <p style={{ font: `400 14px/1.5 ${FB}`, color: C.mist, margin: "6px 0 0" }}>DRIFT sends them the pay and tips for your jobs. Ask them about your cut and payday.</p></Card>}
      {LIVE && (!co || paid?.payouts.length > 0 || paid?.unpaid > 0) && <PaidCard p={paid} failed={paidErr} onRetry={loadPaid} />}

      {/* next payout — the weekly-Monday promise, front and center */}
      {!co && <div style={{ display: "flex", alignItems: "center", gap: 12, background: C.night2, border: `1px dashed ${C.amber}`,
        borderRadius: 16, padding: "14px 16px", marginBottom: S.md }}>
        <div style={{ width: 40, height: 40, borderRadius: 12, background: C.amber + "16", color: C.amber, display: "grid", placeItems: "center", flexShrink: 0 }}>
          <Icon e="cash" s={19} /></div>
        <div style={{ minWidth: 0 }}>
          <div style={{ font: `700 14px ${FB}`, color: C.ice }}>
            {due > 0 ? <>Next payout <b>Monday</b></> : <>Payouts land <b>every Monday</b></>}</div>
          <div style={{ font: `500 13px ${FB}`, color: C.mist, marginTop: 2 }}>
            {due > 0 ? `$${due.toFixed(2)} heading your way · every Monday, like clockwork`
              : "Finish a job this week and you'll get paid this coming Monday."}</div>
        </div>
      </div>}

      <TaxCard />

      {/* payouts: choose an app method (Venmo/Cash App/Apple Pay); DRIFT pays weekly */}
      {!co && <PayoutMethodBanner />}

      {/* referral CTA (demo only until referrals are real) */}
      {!LIVE && <Card onClick={onReferral} style={{ display: "flex", justifyContent: "space-between", alignItems: "center",
        borderColor: C.push + "55", background: C.slate }}>
        <div style={{ display: "flex", gap: 12, alignItems: "center" }}>
          <div style={{ width: 40, height: 40, borderRadius: 12, background: C.push + "1E", display: "grid",
            placeItems: "center", fontSize: 19, flexShrink: 0 }}><Icon e="handshake" s={19} /></div>
          <div><div style={{ font: `700 14px ${FB}` }}>Refer a driver · earn ${ref.reward}</div>
            <div style={{ font: `500 13px ${FB}`, color: C.mist, marginTop: 2 }}>
              {ref.credit > 0 ? `$${ref.credit} earned · ${ref.invited} referred` : `Paid when they finish ${ref.threshold} jobs`}</div></div></div>
        <Icon e="chevronright" s={16} color={C.mistDim} />
      </Card>}
    </section></Fade>
  );
}

function DriverAccount({ onReferral, reloadCrew }) {
  const { state, dispatch } = useStore();
  const auth = useAuth();
  const base = state.driver;
  const ref = state.driverReferral;
  const [legalOpen, setLegalOpen] = useState(false);
  const [editOpen, setEditOpen] = useState(false);
  const [reviewsOpen, setReviewsOpen] = useState(false);
  const [zoneOpen, setZoneOpen] = useState(false);
  const [regularsOpen, setRegularsOpen] = useState(false);
  const [payMethodOpen, setPayMethodOpen] = useState(false);
  const [crewOpen, setCrewOpen] = useState(null), crewNow = myCrew(state);   // "mine" | "start"
  const LIVE = isLive(state);
  const hand = isHandCrew(state.driver.tools);
  const [fresh, setFresh] = useState(null); // latest rating / jobs from the database
  useEffect(() => { if (LIVE) getProfile(state.userId).then(({ data }) => data && setFresh(profileToDriver(data))); }, [LIVE, state.userId]);
  const d = fresh ? { ...base, rating: fresh.rating, reviews: fresh.reviews, jobs: fresh.jobs, lateCancels: fresh.lateCancels } : base;
  const openPayouts = async () => {
    try { const { url } = await connectDashboard(); window.open(url, "_blank", "noopener"); }
    catch (e) { dispatch({ type: "TOAST", msg: "Set up payouts in the Earnings tab first" }); }
  };
  const docRow = (label, status) => {
    const ok = status === "received" || status === "verified";
    return (
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "11px 0", borderBottom: `1px solid ${C.lineSoft}` }}>
        <span style={{ font: `600 13px ${FB}`, color: C.ice }}>{label}</span>
        <Chip color={ok ? C.good : C.amber}>{ok ? "On file" : "Needed"}</Chip>
      </div>
    );
  };
  return (
    <section style={{ paddingTop: 18 }}>
      <div style={{ display: "flex", gap: 14, alignItems: "center", marginBottom: 16 }}>
        <div style={{ width: 56, height: 56, borderRadius: 16, background: C.slate, border: `1px solid ${C.line}`,
          display: "grid", placeItems: "center", fontSize: 26 }}><Icon e={hand ? "user" : "pickup"} s={26} /></div>
        <div style={{ minWidth: 0 }}><div style={{ font: `700 19px ${FB}` }}>{d.name}</div>
          <div style={{ display: "flex", gap: 8, alignItems: "center", marginTop: 3, flexWrap: "wrap" }}>
            {d.rating ? <><Stars v={Number(d.rating)} size={13} /><span style={{ font: `600 12px ${FB}`, color: C.mist }}>{d.rating} · {d.jobs} jobs</span></>
              : <span style={{ font: `600 12px ${FB}`, color: C.mist }}>{d.jobs ? `${d.jobs} jobs · no ratings yet` : "New driver"}</span>}
            {(() => {
              const t = reliabilityTier(d), col = { top: "#C98A2B", reliable: C.push, new: C.plow }[t];
              const lbl = { top: "★ Top-rated", reliable: "Reliable", new: "New" }[t];
              return <span style={{ display: "inline-flex", alignItems: "center", font: `700 11px ${FB}`, color: col,
                background: col + "1A", border: `1px solid ${col}55`, borderRadius: 99, padding: "3px 9px" }}>{lbl}</span>;
            })()}
          </div></div>
      </div>
      <LevelCard d={d} />

      <ListGroup style={{ marginBottom: 14 }}>
        <ListRow icon="pin" tint={C.push} title="Home zone" sub={zoneText(base)} onClick={() => setZoneOpen(true)} />
        <ListRow icon="heart" tint={C.danger} title="Your regulars" sub="Customers who get you first" onClick={() => setRegularsOpen(true)} />
        <ListRow icon="share" tint={C.plow} title="Invite a plow buddy" sub="Send them a link to drive with DRIFT" onClick={() => inviteDriver(state, dispatch)} last />
      </ListGroup>

      <ListGroup style={{ marginBottom: 14 }}>
        <ListRow icon="user" tint={C.amber} title="Profile and equipment" sub={hand ? "Name, phone and gear" : "Name, phone, truck and gear"} onClick={() => setEditOpen(true)} last={!LIVE} />
        {LIVE && <ListRow icon="star" tint={C.amber} title="Your reviews"
          sub={d.reviews ? `${d.rating} average · ${d.reviews} review${d.reviews === 1 ? "" : "s"}` : "What customers say will show here"}
          onClick={() => setReviewsOpen(true)} />}
        {crewNow?.me.role === "driver" && <ListRow icon="handshake" tint={C.push} title={crewNow.company.name} sub="Your crew" onClick={() => setCrewOpen("mine")} />}
        {LIVE && state.crew?.ready && !crewNow && <ListRow icon="handshake" tint={C.push} title="Run a crew?" sub="Add your drivers and hand out jobs" onClick={() => setCrewOpen("start")} />}
        {paidByCrew(state) ? <ListRow icon="cash" tint={C.plow} title="Pay" sub={`Goes to ${paidByCrew(state)}, who pays you`} last />
          : <ListRow icon="cash" tint={C.plow} title="Payout method"
          sub={payoutMethodSub(state.driver)} onClick={() => setPayMethodOpen(true)} last />}
      </ListGroup>

      {/* your share — one flat rate, no tiers */}
      {!paidByCrew(state) && <Card style={{ marginBottom: 14 }}>
        <Eyebrow>Your share</Eyebrow>
        <div style={{ font: `800 38px/1 ${FD}`, textTransform: "uppercase", letterSpacing: ".005em", color: C.ice, marginTop: 8 }}>
          80%<span style={{ font: `400 14px ${FB}`, color: C.mist, letterSpacing: 0 }}> of every offer</span></div>
        <p style={{ font: `400 13px/1.45 ${FB}`, color: C.mist, margin: "8px 0 0" }}>
          Plus the full $10 call-out fee and 100% of tips. Customers set their offer — you choose which ones to take. Same rate for every driver.</p>
      </Card>}

      {/* equipment — determines which job types you can accept */}
      <Card style={{ marginBottom: 14 }}>
        <Eyebrow color={C.plow}>Your equipment</Eyebrow>
        <p style={{ font: `500 13px ${FB}`, color: C.mistDim, margin: "6px 0 10px" }}>
          You'll only be offered jobs your gear can handle.
        </p>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          {hand ? HAND_OPTIONS.filter((t) => d.tools.includes(t.id)).map((t) => <Chip key={t.id} color={C.push}>{t.label}</Chip>)
          : Array.from(new Map(Object.values(JOB_TYPES).map(jt => [jt.tool, jt])).values()).map(jt => {
            const has = d.tools?.includes(jt.tool);
            return (
              <div key={jt.id} style={{ display: "flex", alignItems: "center", gap: 6, padding: "8px 11px", borderRadius: 20,
                background: has ? C.push + "16" : C.slate, border: `1px solid ${has ? C.push + "55" : C.line}`,
                font: `600 11px ${FB}`, color: has ? C.push : C.mistDim }}>
                <span><Icon e={jt.icon} s={14} /></span>{jt.tool}{has ? <> <Icon e="check" s={12} /></> : ""}
              </div>
            );
          })}
        </div>
      </Card>

      {LIVE && <DriverDocsCard />}
      {LIVE && <div style={{ marginBottom: 14 }}>{hand ? HAND_INSURANCE_NOTE : INSURANCE_NOTE}</div>}
      {/* documents (demo only) */}
      {!LIVE && <Card style={{ marginBottom: 14 }}>
        <Eyebrow>Documents</Eyebrow>
        <div style={{ marginTop: 8 }}>
          {docRow("Driver's license", d.docs?.license || "pending")}
          {docRow("Vehicle registration", d.docs?.plate || "pending")}
          {docRow("W-9 / tax info", d.docs?.w9 || "pending")}
        </div>
        <p style={{ font: `500 13px ${FB}`, color: C.mistDim, margin: "10px 0 0" }}>
          DRIFT doesn't provide insurance. Any coverage you carry is your own choice and your responsibility.
        </p>
      </Card>}

      {!LIVE && <Card style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
        <div style={{ display: "flex", gap: 10, alignItems: "center" }}><span style={{ fontSize: 20 }}><Icon e="cash" s={20} /></span>
          <div><div style={{ font: `700 13px ${FB}` }}>Payout method</div>
            <div style={{ font: `500 13px ${FB}`, color: C.mist }}>Venmo · Cash App · Apple Pay · PayPal</div></div></div>
        <Chip color={C.mist}>Choose one</Chip>
      </Card>}

      {/* referral entry (demo only) */}
      {!LIVE && <Card onClick={onReferral} style={{ marginTop: 10, display: "flex", justifyContent: "space-between", alignItems: "center",
        borderColor: C.push + "55" }}>
        <div style={{ display: "flex", gap: 10, alignItems: "center" }}><span style={{ fontSize: 20 }}><Icon e="handshake" s={20} /></span>
          <div><div style={{ font: `700 13px ${FB}` }}>Refer drivers · earn ${ref.reward} each</div>
            <div style={{ font: `500 13px ${FB}`, color: C.mist }}>Bring on plow operators you trust</div></div></div>
        <span style={{ color: C.push, display: "flex" }}><Icon e="chevronright" s={16} /></span>
      </Card>}

      <div style={{ height: 14 }} />
      <AppearancePicker />
      <div style={{ height: 14 }} />
      <ListGroup>
        <ListRow icon="home" tint={C.plow} title="Switch to customer app" sub="Order a plow for your own place"
          onClick={() => dispatch({ type: "ROLE", role: "rider" })} />
        <ListRow icon="doc" tint={C.mist} title="Legal" sub="Your contractor agreement and terms"
          onClick={() => setLegalOpen(true)} last />
      </ListGroup>
      {legalOpen && <LegalHub onClose={() => setLegalOpen(false)}
        acceptance={[state.legal?.driver, state.legal?.customer].filter(Boolean)} />}
      {editOpen && <ProfileSheet driver onClose={() => setEditOpen(false)} />}
      {zoneOpen && <HomeZoneSheet onClose={() => setZoneOpen(false)} />}
      {regularsOpen && <RegularsSheet onClose={() => setRegularsOpen(false)} />}
      {payMethodOpen && <PayoutMethodSheet onClose={() => setPayMethodOpen(false)} />}
      {crewOpen && <CrewScreen k={crewOpen === "start" ? "startSheet" : "mineSheet"} reload={reloadCrew} onClose={() => setCrewOpen(null)} />}
      {reviewsOpen && <ReviewsSheet userId={state.userId} name="" rating={d.rating} count={d.reviews || 0} onClose={() => setReviewsOpen(false)} />}

      {auth?.isConfigured && auth?.session && (
        <button onClick={async () => { await auth.signOut(); dispatch({ type: "SIGNED_OUT" }); }}
          style={{ width: "100%", marginTop: 14, background: C.slate, border: `1px solid ${C.line}`, borderRadius: 12,
            color: C.ice, font: `700 13px ${FB}`, cursor: "pointer", padding: 13 }}>
          Sign out
        </button>
      )}
      {auth?.isConfigured && auth?.session && <DeleteAccount auth={auth} />}
    </section>
  );
}

function DriverReferral({ onBack }) {
  const { state, dispatch } = useStore();
  const ref = state.driverReferral;
  const LIVE = isLive(state);
  const [live, setLive] = useState(null);
  useEffect(() => { if (LIVE && state.userId) loadReferral(state.userId).then((r) => r && setLive(r)); }, [LIVE, state.userId]);
  const code = live?.code || ref.code;
  const invited = live ? live.invited : ref.invited;
  const earned = live ? live.earned : 0;        // referred drivers who've done their first job (bonus owed)
  return (
    <Fade k="dref"><section style={{ paddingTop: 18 }}>
      <button onClick={onBack} style={{ ...miniBtn, marginBottom: 14 }}>‹ Back</button>
      <Eyebrow color={C.push}>Driver referrals</Eyebrow>
      <h2 style={h2}>Earn ${ref.reward} per driver</h2>

      {earned > 0 && (
        <div style={{ display: "flex", gap: 11, alignItems: "center", background: C.push + "12", border: `1px solid ${C.push}55`,
          borderRadius: 14, padding: "13px 15px", marginBottom: 14 }}>
          <Icon e="gift" s={20} color={C.push} />
          <div style={{ font: `600 14.5px/1.4 ${FB}`, color: C.ice }}>
            {earned} referred driver{earned > 1 ? "s" : ""} got going — DRIFT adds ${ref.reward * earned} to your next Monday payout.</div>
        </div>
      )}

      <div style={{ display: "flex", gap: 10, marginBottom: 14 }}>
        <div style={{ flex: 1, background: C.slate, border: `1px solid ${C.line}`, borderRadius: 12, padding: 14 }}>
          <div style={{ font: `800 28px ${FD}`, textTransform: "uppercase", color: C.push }}>{earned}</div>
          <div style={{ font: `500 13px ${FB}`, color: C.mist }}>Bonuses earned</div>
        </div>
        <div style={{ flex: 1, background: C.slate, border: `1px solid ${C.line}`, borderRadius: 12, padding: 14 }}>
          <div style={{ font: `800 28px ${FD}`, textTransform: "uppercase", color: C.ice }}>{invited}</div>
          <div style={{ font: `500 13px ${FB}`, color: C.mist }}>Drivers referred</div>
        </div>
      </div>

      <ReferralHero code={code} reward={ref.reward} accent={C.push}
        subtitle={`Share your code with plow operators. You earn $${ref.reward} once each referred driver completes their first job — added to your weekly payout.`} />

      <div style={{ marginTop: 14 }}>
        <Btn full kind="good" onClick={() => inviteDriver(state, dispatch)}>Invite a driver</Btn>
      </div>

      {!live && ref.activity.length > 0 && (
        <div style={{ marginTop: 18 }}>
          <Eyebrow color={C.mist}>Referred drivers</Eyebrow>
          <div style={{ marginTop: 10, display: "grid", gap: 8 }}>
            {ref.activity.map((x, i) => (
              <div key={i} style={{ background: C.slate, border: `1px solid ${C.line}`, borderRadius: 12, padding: 13 }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 8 }}>
                  <div style={{ font: `700 13px ${FB}` }}>{x.name}</div>
                  <Chip color={C.amber}>{x.jobs}/{ref.threshold} jobs</Chip>
                </div>
                <div style={{ height: 6, borderRadius: 6, background: C.night, overflow: "hidden" }}>
                  <div style={{ width: `${(x.jobs / ref.threshold) * 100}%`, height: "100%", background: C.push }} />
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </section></Fade>
  );
}

// ============================================================
// SHELL
// ============================================================
// ============================================================
// AUTH SCREEN — real sign up / log in (Supabase)
// ============================================================
function AuthScreen({ auth, onDemo, initialRole, signInOnly, title, subtitle, onBack, initialMode, onGuest, onDriveSignup }) {
  const [mode, setMode] = useState(signInOnly ? "signin" : initialMode || "signup"); // signup | signin | forgot | code
  const [codeSent, setCodeSent] = useState(false);
  const [code, setCode] = useState("");
  const [role, setRole] = useState(initialRole || "customer"); // customer | driver
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [info, setInfo] = useState("");

  const submit = async () => {
    setErr(""); setInfo("");
    if (mode === "code") {   // sign in with an emailed code (accounts made at checkout have no password)
      if (!/.+@.+\..+/.test(email.trim())) { setErr("Enter your email."); return; }
      setBusy(true);
      if (!codeSent) {
        const r = await auth.sendEmailCode({ email: email.trim() });
        setBusy(false);
        if (r?.error) { setErr(/rate|seconds/i.test(r.error.message || "") ? "Wait a minute, then send a new code." : r.error.message || "Couldn't send the code."); return; }
        setCodeSent(true); setInfo(`We sent a code to ${email.trim()}. Check spam too.`);
        return;
      }
      const r = await auth.verifyEmailCode(email.trim(), code.replace(/\D/g, ""));
      setBusy(false);
      if (r?.error) setErr(/expired|invalid/i.test(r.error.message || "") ? "That code didn't work. Check it, or send a new one." : r.error.message);
      return;
    }
    if (mode === "forgot") {
      if (!/.+@.+\..+/.test(email.trim())) { setErr("Enter the email you signed up with."); return; }
      setBusy(true);
      const r = await auth.resetPassword(email.trim());
      setBusy(false);
      if (r?.error) { setErr(r.error.message || "Couldn't send the email. Try again."); return; }
      setInfo("Check your email for a link to reset your password. It can take a minute — check spam too.");
      return;
    }
    if (mode === "signup" && name.trim().length < 2) { setErr("Enter your name."); return; }
    if (mode === "signup" && !okPhone(phone)) { setErr("Enter your 10-digit phone number."); return; }
    if (!email || !password) { setErr("Enter your email and a password."); return; }
    if (mode === "signup" && password.length < 6) { setErr("Password must be at least 6 characters."); return; }
    setBusy(true);
    const res = mode === "signup"
      ? await auth.signUp({ email: email.trim(), password, name: name.trim(), phone, role })
      : await auth.signIn({ email: email.trim(), password });
    setBusy(false);
    if (!res?.error) usedPassword(true);
    if (res?.taken) { setMode("signin"); setErr("That email already has an account. Sign in, or get a code by email."); return; }
    if (res?.error) { setErr(res.error.message || "Something went wrong."); return; }
    if (mode === "signup" && !res?.data?.session) {   // email confirmation is on in Supabase
      setInfo(`We sent a code to ${email.trim()}. Check spam too.`);
      setCodeSent(true); setCode(""); setMode("code");
    }
    // on success with a session, the auth listener flips the app in automatically
  };

  const field = (props) => (
    <input {...props} style={{ width: "100%", background: C.slate, color: C.ice, font: `500 15px ${FB}`,
      outline: "none", padding: "13px 14px", borderRadius: 11, border: `1px solid ${C.line}` }} />
  );

  return (
    <div style={{ minHeight: "100vh", background: C.night, color: C.ice, fontFamily: FB, display: "flex", justifyContent: "center" }}>
      <style>{`*{box-sizing:border-box;-webkit-font-smoothing:antialiased} input::placeholder{color:${C.mistDim}}`}</style>
      <div style={{ width: "100%", maxWidth: 440, minHeight: "100vh", display: "flex", flexDirection: "column", justifyContent: "center", padding: "32px 24px" }}>
        {onBack && (
          <button onClick={onBack} style={{ alignSelf: "flex-start", background: "none", border: "none", cursor: "pointer", color: C.mist,
            font: `600 14px ${FB}`, padding: "8px 0", marginBottom: 12, display: "flex", alignItems: "center", gap: 6 }}>‹ Back</button>
        )}
        <div style={{ marginBottom: 24 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <DriftMark s={34} />
            <span style={{ font: `900 28px/1 ${FD}`, textTransform: "uppercase", letterSpacing: ".06em" }}>DRIFT</span>
          </div>
          <h1 style={{ ...H(36), margin: "28px 0 8px", color: C.ice }}>
            {mode === "forgot" ? <>Reset your <span style={{ color: C.amber }}>password</span></>
              : title && (mode !== "signup" || joinCode()) ? title : mode === "signup" ? (role === "driver" ? <>Earn with <span style={{ color: C.amber }}>DRIFT</span></> : <>Create your <span style={{ color: C.amber }}>account</span></>)
              : <>Welcome <span style={{ color: C.amber }}>back</span></>}</h1>
          <div style={{ font: `400 16px/1.5 ${FB}`, color: C.mist }}>
            {subtitle && mode !== "forgot" && (mode !== "signup" || joinCode()) ? subtitle : mode === "forgot" ? "Enter your email and we'll send you a link to set a new one."
              : mode === "code" ? "We'll email you a code. No password needed."
              : mode === "signup" ? (role === "driver" ? "Create your account, then see open jobs and what they pay before any paperwork." : "It takes about a minute.") : "Sign in to your DRIFT account."}</div>
        </div>

        {mode === "signup" && (
          <div style={{ display: "flex", gap: 10, marginBottom: 14 }}>
            {[["customer", "I need plowing"], ["driver", "I want to earn"]].map(([id, label]) => {
              const on = role === id;
              return (
                <button key={id} onClick={() => setRole(id)} style={{ flex: 1, cursor: "pointer", padding: "13px 8px",
                  borderRadius: 12, background: on ? C.amber + "1E" : C.slate, border: `1.5px solid ${on ? C.amber : C.line}`,
                  color: on ? C.amber : C.mist, font: `700 13px ${FB}` }}>{label}</button>
              );
            })}
          </div>
        )}

        <div style={{ display: "grid", gap: 11 }}>
          {mode === "signup" && field({ value: name, onChange: (e) => setName(e.target.value), placeholder: "Full name", autoComplete: "name", "aria-label": "Full name" })}
          {mode === "signup" && field({ value: phone, onChange: (e) => setPhone(typePhone(e.target.value)), placeholder: "Phone", inputMode: "tel", autoComplete: "tel-national", "aria-label": "Phone" })}
          {field({ value: email, onChange: (e) => setEmail(e.target.value), placeholder: "Email", type: "email", inputMode: "email", autoComplete: "email",
            onKeyDown: (e) => { if (e.key === "Enter" && mode === "code") submit(); } })}
          {mode === "code" && codeSent && field({ value: code, onChange: (e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 10)), placeholder: "Code from your email",
            inputMode: "numeric", autoComplete: "one-time-code", "aria-label": "code from your email", autoFocus: true, onKeyDown: (e) => { if (e.key === "Enter") submit(); } })}
          {mode !== "forgot" && mode !== "code" && field({ value: password, onChange: (e) => setPassword(e.target.value), placeholder: "Password", type: "password",
            autoComplete: mode === "signup" ? "new-password" : "current-password",
            onKeyDown: (e) => { if (e.key === "Enter") submit(); } })}
        </div>
        {mode === "signin" && !signInOnly && (
          <button onClick={() => { setErr(""); setInfo(""); setCodeSent(false); setMode("code"); }}
            style={{ marginTop: 12, width: "100%", minHeight: 46, borderRadius: 12, background: C.slate, border: `1px solid ${C.line}`, cursor: "pointer",
              color: C.ice, font: `600 14px ${FB}` }}>No password? Email me a sign-in code</button>
        )}
        {mode === "signin" && (
          <button onClick={() => { setErr(""); setInfo(""); setMode("forgot"); }}
            style={{ alignSelf: "flex-end", marginTop: 8, background: "none", border: "none", cursor: "pointer",
              color: C.amber, font: `600 13px ${FB}`, padding: "6px 2px" }}>Forgot password?</button>
        )}

        {err && <div style={{ marginTop: 12, font: `600 12px ${FB}`, color: C.danger }}>{err}</div>}
        {info && <div style={{ marginTop: 12, font: `600 12px ${FB}`, color: C.push }}>{info}</div>}

        <div style={{ marginTop: 16 }}>
          <Btn full onClick={submit} disabled={busy}>
            {busy ? "One moment…" : mode === "forgot" ? "Email me a reset link" : mode === "code" ? (codeSent ? "Sign in" : "Email me a code") : mode === "signup" ? "Create account" : "Sign in"}</Btn>
        </div>
        {mode === "code" && (
          <div style={{ display: "flex", justifyContent: "space-between", marginTop: 6 }}>
            {codeSent ? <button onClick={() => { setCodeSent(false); setCode(""); setInfo(""); }} style={{ background: "none", border: "none", cursor: "pointer", color: C.mist, font: `600 13px ${FB}`, padding: 8 }}>Send a new code</button> : <span />}
            <button onClick={() => { setErr(""); setInfo(""); setMode("signin"); }} style={{ background: "none", border: "none", cursor: "pointer", color: C.mist, font: `600 13px ${FB}`, padding: 8 }}>Use a password</button>
          </div>
        )}
        {onGuest && (
          <button onClick={onGuest} style={{ width: "100%", marginTop: 10, background: "transparent", border: "none", cursor: "pointer",
            color: C.amber, font: `600 14px ${FB}`, padding: 8 }}>New to DRIFT? Map your driveway</button>
        )}
        {onDriveSignup && (
          <button onClick={onDriveSignup} style={{ width: "100%", marginTop: 2, background: "transparent", border: "none", cursor: "pointer",
            color: C.mist, font: `600 14px ${FB}`, padding: 8 }}>Want to earn with DRIFT? Sign up</button>
        )}

        {mode === "code" ? null : mode === "forgot" ? <button onClick={() => { setErr(""); setInfo(""); setMode("signin"); }}
          style={{ width: "100%", marginTop: 14, background: "transparent", border: "none", cursor: "pointer",
            color: C.mist, font: `600 13px ${FB}`, padding: 8 }}>Back to sign in</button>
        : !signInOnly && <button onClick={() => { setErr(""); setInfo(""); setMode(mode === "signup" ? "signin" : "signup"); }}
          style={{ width: "100%", marginTop: 14, background: "transparent", border: "none", cursor: "pointer",
            color: C.mist, font: `600 13px ${FB}`, padding: 8 }}>
          {mode === "signup" ? "Already have an account? Sign in" : "New here? Create an account"}
        </button>}

      </div>
    </div>
  );
}


// Shown after someone opens the reset link from their email.
function ResetPasswordScreen({ auth }) {
  const [pw, setPw] = useState("");
  const [pw2, setPw2] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const save = async () => {
    setErr("");
    if (pw.length < 6) { setErr("Use at least 6 characters."); return; }
    if (pw !== pw2) { setErr("Those passwords don't match."); return; }
    setBusy(true);
    const r = await auth.updatePassword(pw);
    setBusy(false);
    if (r?.error) setErr(r.error.message || "Couldn't save it. Try again.");
  };
  const box = { width: "100%", background: C.slate, color: C.ice, font: `500 15px ${FB}`, outline: "none",
    padding: "13px 14px", borderRadius: 11, border: `1px solid ${C.line}` };
  return (
    <div style={{ minHeight: "100vh", background: C.night, color: C.ice, fontFamily: FB, display: "flex", justifyContent: "center" }}>
      <div style={{ width: "100%", maxWidth: 440, minHeight: "100vh", display: "flex", flexDirection: "column", justifyContent: "center", padding: "0 24px" }}>
        <h1 style={{ ...H(36), margin: "0 0 10px" }}>
          New <span style={{ color: C.amber }}>password</span></h1>
        <div style={{ font: `400 15px/1.5 ${FB}`, color: C.mist, marginBottom: 22 }}>
          Pick a new password for {auth.user?.email || "your account"}.</div>
        <div style={{ display: "grid", gap: 11 }}>
          <input type="password" autoComplete="new-password" placeholder="New password" value={pw} onChange={(e) => setPw(e.target.value)} style={box} />
          <input type="password" autoComplete="new-password" placeholder="Type it again" value={pw2} onChange={(e) => setPw2(e.target.value)}
            onKeyDown={(e) => { if (e.key === "Enter") save(); }} style={box} />
        </div>
        {err && <div style={{ marginTop: 12, font: `600 12px ${FB}`, color: C.danger }}>{err}</div>}
        <div style={{ marginTop: 16 }}><Btn full onClick={save} disabled={busy}>{busy ? "Saving…" : "Save new password"}</Btn></div>
      </div>
    </div>
  );
}

function restyleStatics() {
  Object.assign(sub, { color: C.mist });
  Object.assign(legalLink, { color: C.plow });
  Object.assign(miniBtn, { background: C.slate, color: C.ice, border: `1px solid ${C.line}` });
  Object.assign(canvasBtn, { background: C.glassStrong, color: C.ice, border: `1px solid ${C.line}` });
  Object.assign(inp, { background: C.slate, border: `1px solid ${C.line}`, color: C.ice });
}

function Shell({ startEntered = false }) {
  const [state, dispatch] = useReducer(reducer, initial);
  const store = useMemo(() => ({ state, dispatch }), [state]);
  const auth = useAuth();
  const [bypass, setBypass] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [persistWarnDismissed, setPersistWarnDismissed] = useState(false);
  const [legalDoc, setLegalDoc] = useState(null); // landing-page footer → document reader
  const [signinIntent, setSigninIntent] = useState(SIGNIN_INTENT); // open on the sign-in screen
  const [entered, setEntered] = useState(DRIVE_INTENT || SIGNIN_INTENT || startEntered || ["book", "shovel"].includes(deepLink.go) || !!helpLink(deepLink.go)); // false = show the marketing homepage first
  const [homeScreenGuest, setHomeScreenGuest] = useState(false);       // opened from the Home Screen icon, chose "new here"
  const [wantAuth, setWantAuth] = useState(false); // guest tapped "Sign in"
  const guestSeen = useRef(false);                 // keep the guest's screen up while their new account loads
  const stateRef = useRef(state); stateRef.current = state;
  // Automated tests only (never set in Vercel): lets a test finish onboarding without a map.
  useEffect(() => { if (import.meta.env.VITE_E2E && typeof window !== "undefined") window.__driftDispatch = dispatch; }, []);
  // Tidy the address bar so a refresh doesn't re-trigger driver sign-up.
  useEffect(() => { if ((DRIVE_INTENT || SIGNIN_PARAM) && typeof window !== "undefined") window.history.replaceState(null, "", window.location.pathname); }, []);
  // A driver who signs out (or gets signed out) lands back on driver sign-in, not the customer map.
  const hadUser = useRef(false);
  useEffect(() => {
    if (state.userId) { hadUser.current = true; return; }
    if (hadUser.current && !auth.session && WAS_DRIVER()) { setSigninIntent(true); setEntered(true); }
    hadUser.current = false;
  }, [state.userId, auth.session]);
  // Re-render everything when the theme flips (Account → Appearance, or the phone's setting in Auto).
  const [, setThemeTick] = useState(0);
  useEffect(() => onThemeChange(() => { restyleStatics(); setThemeTick(t => t + 1); }), []);

  useEffect(() => {
    if (!state.toast) return;
    const t = setTimeout(() => dispatch({ type: "TOAST", msg: null }), 2600);
    return () => clearTimeout(t);
  }, [state.toast]);

  // Pull fresh storm conditions on load (no-op with demo data; live once a
  // weather API key is set — see src/lib/weather.js).
  useEffect(() => { refreshConditions(); refreshMarket(); }, []);


  // Keep the persisted job row in sync as the order moves through its lifecycle
  // (best-effort; only fires once the job has a real Supabase id).
  useEffect(() => {
    const o = state.order;
    if (!o?.jobId) return;
    // Live: only the driver moves the job along; the customer's screen just follows.
    if (supabaseEnabled && state.role !== "driver") return;
    const statusMap = { requested: "requested", accepted: "accepted", enroute: "enroute",
      plowing: "plowing", arrived_done: "completed" };
    const status = statusMap[o.state];
    if (!status) return;
    if (status === "requested" || status === "accepted") return; // set by the database itself
    if (status === "completed" && o.paymentStatus && o.paymentStatus !== "not_required") return; // done by the payment server
    const patch = { status };
    if (status === "completed") patch.photos = o.photos || undefined; // money + timestamps are set by the database
    patchJob(o.jobId, patch);
  }, [state.order?.state, state.order?.jobId]);

  const savedProps = useRef(null);                     // the list that came from (or was just sent to) the database
  const [loadFailed, setLoadFailed] = useState(false); // signed in, but the account couldn't be loaded
  const [loadTry, setLoadTry] = useState(0);
  // Hydrate the app from the signed-in account (profile + saved properties).
  useEffect(() => {
    if (!supabaseEnabled || !auth.session || !auth.profileReady) return;
    let cancelled = false;
    (async () => {
      const uid = auth.user.id;
      const meta = auth.user.user_metadata || {};
      // Normally the profile row exists; if it somehow doesn't, still treat this as a
      // real account (never fall back to the demo) using the sign-up details.
      let prof = auth.profile || { id: uid, email: auth.user.email, name: meta.name || "", phone: meta.phone || "", role: meta.role || "customer", is_driver: false };
      const role = (driveIntentPending || prof.role === "driver" || prof.is_driver) ? "driver" : "rider";
      // Never treat "couldn't load" as "has no driveway": retry, then offer a Retry screen.
      let props = [], propsErr = null;
      const giveUp = new Promise((f) => setTimeout(() => f({ error: { message: "timed out" } }), 10000));
      for (let i = 0; i < 2; i++) {
        if (cancelled) return;
        const r = await Promise.race([loadProperties(uid).catch((e) => ({ error: e })), giveUp]);
        props = r.data || []; propsErr = r.error || null;
        if (!propsErr) break;
      }
      if (cancelled) return;
      const again = stateRef.current.userId === uid;   // already open, just refreshing
      if (propsErr) {
        if (again) props = stateRef.current.properties || [];
        else if (role === "rider") { setLoadFailed(true); return; }
      }
      setLoadFailed(false);
      if (cancelled) return;
      // Made the account at checkout: bring along the driveway they mapped as a guest.
      let fromGuest = false;
      if (role === "rider" && !props.length) {
        let draft = null;
        try { draft = JSON.parse(localStorage.getItem("drift.guest") || "null"); } catch { /* ignore */ }
        const fresh = draft && Date.now() - (draft.at || 0) < 7 * 864e5 ? draft.properties : null;
        const guestProps = stateRef.current.properties?.length && !stateRef.current.userId ? stateRef.current.properties : fresh;
        if (guestProps?.length) { props = withPropertyIds(guestProps); fromGuest = true; }
      }
      // Bookings on file but no driveway: it was lost, so bring it back from the booking.
      let restored = false;
      if (!props.length && !propsErr && !(again && stateRef.current.properties?.length)) {
        const back = await propertiesFromJobs(uid).catch(() => []);
        if (cancelled) return;
        if (back.length) { props = back; restored = true; }
      }
      // Keep anything mapped on this phone that hasn't finished saving yet.
      if (again && !fromGuest && !restored) {
        const have = new Set(props.map((p) => p.id));
        props = [...props, ...(stateRef.current.properties || []).filter((p) => !have.has(p.id))];
      }
      if (fromGuest || restored) saveProperties(uid, props).then(({ error }) => { if (error) logError(error.message, "saving a property"); });
      savedProps.current = props;
      if (fromGuest) {
        try { localStorage.removeItem("drift.guest"); } catch { /* ignore */ }
        const rec = stateRef.current.legal?.customer;
        if (rec && hasCurrentAcceptance(rec)) recordLegalAcceptance(uid, rec);
        const gp = stateRef.current.profile || {};
        if ((gp.phone && !prof.phone) || (gp.name && !prof.name)) updateMyProfile(uid, { ...(gp.phone && !prof.phone ? { phone: gp.phone } : {}), ...(gp.name && !prof.name ? { name: gp.name } : {}) });
      }
      // Older account with no name or phone on file: keep what they just typed at checkout.
      const typed = checkoutContact; checkoutContact = null;
      if (typed && typed.email === (auth.user.email || "").toLowerCase()) {
        const gap = { ...(okPhone(typed.phone) && !okPhone(prof.phone) ? { phone: typed.phone } : {}), ...(typed.name && !prof.name ? { name: typed.name } : {}) };
        if (Object.keys(gap).length) { updateMyProfile(uid, gap); prof = { ...prof, ...gap }; }
      }
      const me = profileToDriver(prof);
      // Photos and finished jobs still waiting on this phone (never hold up opening the app for them).
      const waiting = role === "driver" ? await Promise.race([setOutboxUser(uid), new Promise((f) => setTimeout(() => f(null), 1500))]).catch(() => null) : null;
      if (cancelled) return;
      if (role === "driver") { try { localStorage.setItem("drift.wasDriver", "1"); } catch { /* private mode */ } }
      driveIntentPending = false;   // used up only now: this load can start over, and the next try still needs it
      setTrackUser(uid, role); track("active");
      dispatch({ type: "HYDRATE_USER", userId: uid, role, isDriver: !!prof.is_driver,
        driver: me && { ...me, tools: prof.tools || [] },
        profile: { name: prof.name || "", phone: prof.phone || "", email: prof.email || auth.user.email || "" },
        properties: props });
      loadAccountStats(uid).then((st) => { if (!cancelled && st) dispatch({ type: "ACCOUNT_STATS", ...st }); }).catch(() => {});
      // If they arrived via a neighbor's referral link (?ref=DRIFT-XXXX), record it
      // once. The server ignores unknown codes, self-referrals, and repeats.
      try {
        const rc = localStorage.getItem("drift.refcode");
        if (rc) { recordReferral(rc, uid).finally(() => { try { localStorage.removeItem("drift.refcode"); } catch { /* ignore */ } }); }
      } catch { /* private mode: no stored code */ }
      // Already agreed on another phone? Don't make them agree again here.
      loadMyAcceptances(uid, LEGAL_VERSION).then((rows) => {
        if (cancelled) return;
        for (const role of ["customer", "driver"]) {
          const r = rows.find((x) => x.role === role);
          if (r && !hasCurrentAcceptance(stateRef.current.legal?.[role]))
            dispatch({ type: "ACCEPT_LEGAL", rec: { role, docs: r.documents, version: r.version, at: r.accepted_at } });
        }
      }).catch(() => {});
      // Sign-up source (?ref= link they arrived from), saved once.
      try { const ref = localStorage.getItem("drift.ref"); if (ref && !prof.ref_source) updateMyProfile(uid, { ref_source: ref }); } catch { /* ignore */ }
      // Pick up a job that was in progress (page refresh, dead battery, new phone).
      const { data: row } = await loadActiveJob(uid);
      // Plow finished while the app was closed: show the photos, rating and tip once.
      // A plow that's happening now comes first; a scheduled one can wait.
      if (role === "rider" && !again && (!row || row.status === "scheduled")) {
        const seen = await loadUnseenReceipt(uid, receiptClosed).catch(() => null);
        if (cancelled) return;
        if (seen && !stateRef.current.order && !stateRef.current.addingTo) { dispatch({ type: "SET_ORDER", order: rowToOrder(seen) }); return; }
      }
      if (stateRef.current.order?.state === "arrived_done") return;   // opened from the "it's plowed" alert
      if (cancelled || !row || stateRef.current.addingTo) return;   // mid-way through booking a second one
      if (role === "driver" && stateRef.current.role === "driver" && row.driver_id === uid) {
        let live = row;
        const sending = finishPending(row.id);
        if (!sending && waiting?.finishes.includes(row.id)) {   // it went through while we were loading
          live = (await fetchJob(row.id).catch(() => ({}))).data || row;
          if (cancelled || !["accepted", "enroute", "plowing"].includes(live.status)) return;
        }
        const order = rowToOrder(live, me), extra = [...(waiting?.photos || []), ...pendingPhotos(row.id)].filter((p) => p.jobId === row.id || p.path.startsWith(`${row.id}/`));
        const add = (k) => [...new Map([...(order.photos[k] || []), ...extra.filter((p) => p.phase === k)].map((p) => [p.path || p.ts, p])).values()];
        const photosOnJob = [...(order.photos.before || []), ...(order.photos.after || [])].map((p) => p.path).join("|");
        dispatch({ type: "SET_ORDER", order: { ...order, photos: { before: add("before"), after: add("after") }, photosOnJob, ...(sending ? { state: "arrived_done", sending: true } : {}) } });
      }
      if (role === "rider" && row.customer_id === uid) {
        const mine = rowToOrder(row);
        if (!midBooking && !steppedAway.has(awayKey(mine))) dispatch({ type: "SET_ORDER", order: mine });
      }
    })();
    return () => { cancelled = true; };
  }, [auth.session, auth.profile, auth.profileReady, loadTry]);

  // Drivers: keep sending anything saved while there was no signal, and finish those jobs.
  useEffect(() => {
    if (!supabaseEnabled || !state.userId || state.role !== "driver") return;
    const uid = state.userId, reload = () => loadAccountStats(uid).then((st) => { if (st) dispatch({ type: "ACCOUNT_STATS", ...st }); }).catch(() => {});
    // Alerts allowed on this phone but never saved to the account (an old setup-screen bug): save them now.
    pushEnabled().then((on) => (on ? enablePush(uid) : null)).catch(() => {});
    return startOutbox(uid, {
      finished: (jobId, r) => {
        const pay = Math.round(Number(r?.job?.driver_pay || 0)), where = r?.job?.address ? r.job.address.split(",")[0] : "Your job";
        dispatch({ type: "ORDER_STATE", jobId, patch: { state: "arrived_done", sending: false, completed: true, finishError: null } });
        dispatch({ type: "TOAST", msg: "Signal's back. Your job is finished" });
        notify(dispatch, { kind: "payment", title: pay ? `You earned $${pay}` : "Job finished", body: `${where} is finished and sent to your payouts.`, role: "driver" });
        reload();
      },
      refused: (jobId, msg) => {
        dispatch({ type: "ORDER_STATE", jobId, patch: { state: "plowing", sending: false, finishError: msg } });
        dispatch({ type: "TOAST", msg: "A job didn't finish. Open it to see why" });
        notify(dispatch, { kind: "job", title: "A job didn't finish", body: `${msg} Open the job and tap Finish, or tap "Can't finish?" to send it to DRIFT.`, role: "driver" });
      },
    });
  }, [state.userId, state.role]);

  // Back on the driver side with a job that was waiting there: make sure it's still theirs.
  useEffect(() => {
    const o = stateRef.current.order;
    if (!supabaseEnabled || state.role !== "driver" || !o?.jobId || !isGoing(o) || finishPending(o.jobId)) return;
    fetchJob(o.jobId).then(({ data, error }) => {
      if (!error && data && (data.driver_id !== stateRef.current.userId || !["accepted", "enroute", "plowing"].includes(data.status))) dispatch({ type: "CLEAR_ORDER", jobId: o.jobId });
    }).catch(() => {});
  }, [state.role]);

  // Scheduled plows need a heartbeat (reminders, check-in deadlines, hand-offs). The
  // server cron does it; any open app also nudges it as a backup (throttled server-side).
  useEffect(() => {
    if (!supabaseEnabled || !state.userId) return;
    schedTick();
    const iv = setInterval(schedTick, 3 * 60 * 1000);
    return () => clearInterval(iv);
  }, [state.userId]);

  // Driver presence: while online the phone checks in about once a minute with its
  // location (for the owner map). The server switches drivers offline after 60 min
  // without taking a job (with a "Still there?" first) or 10 min without a check-in.
  const [stillThere, setStillThere] = useState(false);
  const lastLoc = useRef(null);
  const driverIsOnline = supabaseEnabled && !!state.userId && state.role === "driver" && state.driverOnline;
  useEffect(() => {
    if (!driverIsOnline) { setStillThere(false); return; }
    const since = Date.now();   // the "online" save may still be in flight for a moment
    let watch = null;
    if (typeof navigator !== "undefined" && navigator.geolocation) {
      watch = navigator.geolocation.watchPosition(
        (p) => { lastLoc.current = { lng: p.coords.longitude, lat: p.coords.latitude, heading: p.coords.heading || 0 }; },
        () => {}, { enableHighAccuracy: false, maximumAge: 60000, timeout: 30000 });
    }
    const beat = async () => {
      const { data } = await driverHeartbeat(state.userId, lastLoc.current).catch(() => ({ data: null }));
      if (!data) return;
      if (!data.is_online) {
        if (Date.now() - since < 20000) return;
        const standby = data.offline_reason === "idle";
        dispatch({ type: "ONLINE", v: false, standby }); if (!standby) keepAwake(false);
        dispatch({ type: "TOAST", msg: standby ? "You're on standby. New jobs still show up here" : "You were switched offline — go back online when you're ready" });
        return;
      }
      const warned = data.idle_warned_at && (!data.active_at || new Date(data.idle_warned_at) >= new Date(data.active_at));
      setStillThere(!!warned);
    };
    const first = setTimeout(beat, 4000);   // give the GPS a moment so the first check-in has a location
    const iv = setInterval(beat, 60 * 1000);
    const onVis = () => { if (document.visibilityState === "visible") beat(); };
    document.addEventListener("visibilitychange", onVis);
    return () => { clearTimeout(first); clearInterval(iv); document.removeEventListener("visibilitychange", onVis); if (watch != null) navigator.geolocation.clearWatch(watch); };
  }, [driverIsOnline, state.userId]);
  const imHere = () => { setStillThere(false); stayOnline(); dispatch({ type: "TOAST", msg: "You're still online" }); };

  // Deep links that belong to the driver side (route / new offer / "Drive" shortcut).
  const link = useDeepLink();
  // Tapped "Your driveway is plowed": open that job's photos, rating and tip.
  useEffect(() => {
    if (!link.job || !state.userId) return;
    const id = link.job; consumeLink("job");
    fetchJob(id).then(({ data }) => {
      if (data?.status !== "completed" || data.customer_id !== stateRef.current.userId) return;
      if (stateRef.current.role === "driver") {
        if (stateRef.current.order || stateRef.current.driverOnline) return;   // never interrupt someone who's working
        dispatch({ type: "ROLE", role: "rider" });
      }
      dispatch({ type: "SET_ORDER", order: rowToOrder(data) });
    }).catch(() => {});
  }, [link.job, state.userId]);
  useEffect(() => { if (link.stay && state.userId) { consumeLink("stay"); if (state.driverOnline) imHere(); } }, [link.stay, state.userId]);
  useEffect(() => {
    if (!state.userId) return;
    const driverLink = link.route || link.offer || link.checkin || link.go === "drive" || link.go === "crew";
    if (driverLink && state.driverOnboarded && state.role !== "driver") dispatch({ type: "ROLE", role: "driver" });
    if (link.go === "drive" || link.go === "book") consumeLink("go");
  }, [state.userId, link.route, link.offer, link.go, link.checkin]);

  // Returning-but-logged-out: if there's no session yet but we saved this person's
  // name/email from a prior booking, seed it back so checkout greets them with
  // "Welcome back" + one-tap code instead of a cold "create your account" form.
  const guestRestored = useRef(false);
  useEffect(() => {
    if (guestRestored.current || !supabaseEnabled || state.userId || state.profile?.email) return;
    guestRestored.current = true;
    try {
      const g = JSON.parse(localStorage.getItem("drift.guest") || "null");
      const p = g?.profile;
      if (p && (p.email || p.name) && Date.now() - (g.at || 0) < 60 * 864e5) {
        dispatch({ type: "SET_PROFILE", patch: { name: p.name || "", email: p.email || "", phone: p.phone || "" } });
      }
    } catch { /* ignore */ }
  }, [state.userId, state.profile?.email]);

  // Guest came back, or the page reloaded (Facebook's browser does that when they check
  // email): reopen the driveway they already outlined, unless they just picked a new address.
  const draftRestored = useRef(false);
  useEffect(() => {
    if (draftRestored.current || !supabaseEnabled || auth.loading) return;
    draftRestored.current = true;
    if (auth.session || state.onboarded) return;
    try {
      const g = JSON.parse(localStorage.getItem("drift.guest") || "null");
      const mapped = g && Date.now() - (g.at || 0) < 7 * 864e5 ? (g.properties || []).find((x) => x?.id && (x.sqft > 0 || shovelSqft(x) > 0)) : null;
      if (mapped && !localStorage.getItem("drift.prefill")) dispatch({ type: "ONBOARD_DONE", property: mapped });
    } catch { /* ignore */ }
  }, [auth.loading, auth.session]);

  // Guests: keep their mapped driveway on this phone until they make an account at
  // checkout (also covers tapping the sign-in link from the email in a new tab).
  useEffect(() => {
    if (!supabaseEnabled || state.userId || !state.onboarded || !state.properties?.length) return;
    try { localStorage.setItem("drift.guest", JSON.stringify({ properties: state.properties, profile: state.profile, at: Date.now() })); } catch { /* full or private mode */ }
  }, [state.properties, state.onboarded, state.userId]);

  // Persist a customer's properties to Supabase whenever they change.
  useEffect(() => {
    if (!supabaseEnabled || !state.userId || state.role !== "rider") return;
    if (state.properties === savedProps.current) return;   // just loaded, nothing new to save
    saveProperties(state.userId, state.properties).then(({ error }) => {
      if (error) { logError(error.message, "saving a property"); dispatch({ type: "TOAST", msg: "Couldn't save your property — check your signal" }); }
    });
  }, [state.properties]);

  // Someone with a plow in progress always gets the app (track, cancel), never the setup screens.
  const onboarding = state.role === "rider" && !state.onboarded && !(state.userId && state.order);
  const driverSetup = state.role === "driver" && !state.driverOnboarded;
  const inSetup = onboarding || driverSetup;
  const showPersistWarn = supabaseEnabled && !inSetup && !persistWarnDismissed && !storagePersists();

  // DEV ONLY — floating "Skip" that clears the auth gate + both onboarding flows. Remove before production.
  // Demo bypass removed — no Skip/explore-demo entry points in any build.
  // `bypass` stays wired (always false) so the guest-flow conditions below read cleanly.
  const SkipButton = null;
  void setBypass;

  // Opened the "reset your password" email link → set a new one first.
  if (supabaseEnabled && auth.recovering) return <ResetPasswordScreen auth={auth} />;

  // Owner dashboard at /owner (old links: ?admin=1 or ?ops=1). Sign in with an owner account;
  // the server refuses everyone else.
  if (ADMIN_ROUTE) {
    if (!supabaseEnabled) return <div style={{ padding: 40, color: C.ice, background: C.night, minHeight: "100vh", fontFamily: FB }}>Connect Supabase to use the owner dashboard.</div>;
    if (auth.loading) return <div style={{ minHeight: "100vh", background: C.night }} />;
    if (!auth.session) return <AuthScreen auth={auth} signInOnly title="Owner sign in" />;
    return <React.Suspense fallback={<div style={{ minHeight: "100vh", background: C.night }} />}>
      {React.createElement(OLD_OWNER ? AdminApp : OwnerDashboard, { email: auth.user?.email, onSignOut: async () => { await auth.signOut(); dispatch({ type: "SIGNED_OUT" }); } })}
    </React.Suspense>;
  }

  if (supabaseEnabled && loadFailed && auth.session && !state.userId) return (
    <div style={{ minHeight: "100vh", background: C.night, color: C.ice, fontFamily: FB, display: "grid", placeItems: "center", padding: 24 }}>
      <div style={{ width: "100%", maxWidth: 380 }}>
        <ErrorState title="Can't load your account" body="Your driveway and bookings are safe. Check your signal and try again."
          onRetry={() => { setLoadFailed(false); setLoadTry((n) => n + 1); }} retryLabel="Try again" />
      </div>
    </div>
  );
  // Auth gate: when Supabase is configured, require sign-in (demo escape hatch stays).
  if (supabaseEnabled && (auth.loading || (auth.session && !state.userId && !bypass && !guestSeen.current))) {
    return <div style={{ minHeight: "100vh", background: C.night, color: C.mist, fontFamily: FB,
      display: "grid", placeItems: "center" }}>
      <span style={{ width: 26, height: 26, borderRadius: "50%", border: `3px solid ${C.line}`,
        borderTopColor: C.amber, animation: "spin .7s linear infinite" }} />
      <style>{`@keyframes spin{to{transform:rotate(360deg)}}`}</style>
    </div>;
  }
  // Opened from the Home Screen icon and not signed in: straight to a quick email-code sign-in
  // (not the marketing page), with a way in for someone new.
  if (supabaseEnabled && !auth.session && !bypass && !DRIVE_INTENT && !homeScreenGuest && isStandalone()) {
    const drv = SIGNIN_PARAM === "driver" || WAS_DRIVER();
    driveIntentPending = drv;   // signing in here as a driver opens the driver side, whatever the account last used
    return <AuthScreen auth={auth} initialMode="code" initialRole={drv ? "driver" : "customer"}
      title={drv ? <>Driver <span style={{ color: C.amber }}>sign in</span></> : <>Welcome to <span style={{ color: C.amber }}>DRIFT</span></>}
      subtitle={drv ? "Enter your email and we'll send you a code. No password needed." : "Customers and drivers: enter your email and we'll send you a code to open your account."}
      onGuest={drv ? undefined : () => { setHomeScreenGuest(true); setEntered(true); }}
      onDriveSignup={drv ? undefined : () => { window.location.href = "/?drive=1"; }} />;
  }
  // Marketing homepage: the public front door for anyone not signed in yet.
  if (!auth.session && !bypass && !entered) {
    return <>{SkipButton}<Landing onStart={() => setEntered(true)} onLegal={setLegalDoc} />
      {legalDoc && <LegalReader docId={legalDoc} onClose={() => setLegalDoc(null)} />}</>;
  }

  // Customers can map their driveway and see their price before making an account
  // (they sign up at checkout). Drivers, and anyone who taps "Sign in", get the sign-in screen.
  const guestMode = supabaseEnabled && !auth.session && !bypass;
  if (guestMode && (DRIVE_INTENT || wantAuth || signinIntent || state.role === "driver")) {
    const signingIn = wantAuth || signinIntent;
    const drv = DRIVE_INTENT || state.role === "driver" || (signinIntent && (SIGNIN_PARAM === "driver" || WAS_DRIVER()));
    driveIntentPending = drv;   // driver sign-in → driver side; customer sign-in → the account's usual side
    return <>{SkipButton}<AuthScreen key={signingIn ? "in" : "up"} auth={auth}
      initialRole={drv ? "driver" : "customer"} initialMode={signingIn ? "signin" : "signup"}
      title={joinCode() ? <CrewScreen k="title" code={joinCode()} /> : signingIn && drv ? <>Driver <span style={{ color: C.amber }}>sign in</span></> : undefined}
      subtitle={joinCode() ? "First, a login. Then a photo of your license and you're done." : signingIn && drv ? "Welcome back. Sign in to see open jobs and go online." : undefined}
      onBack={DRIVE_INTENT ? undefined : () => {
        setWantAuth(false);
        if (signinIntent) { setSigninIntent(false); if (!startEntered) setEntered(false); }
        if (state.role === "driver") dispatch({ type: "ROLE", role: "rider" });
      }} /></>;
  }
  if (guestMode) guestSeen.current = true;

  return (
    <StoreCtx.Provider value={store}>
      {inSetup && SkipButton}
      <div style={{ minHeight: "100vh", background: C.night, color: C.ice, fontFamily: FB, display: "flex", justifyContent: "center" }}>
        <style>{`
          *{box-sizing:border-box;-webkit-font-smoothing:antialiased} button{font-family:inherit} input{font-family:inherit}
          ::-webkit-scrollbar{width:0}
          input::placeholder{color:${C.mistDim}}
          @keyframes pop{0%{transform:scale(.4);opacity:0}60%{transform:scale(1.2)}100%{transform:scale(1);opacity:1}}
          @keyframes rise{from{transform:translateY(48px);opacity:0}to{transform:translateY(0);opacity:1}}
          @keyframes fadeIn{from{opacity:0}to{opacity:1}}
          @keyframes toastIn{0%{transform:translate(-50%,18px);opacity:0}60%{transform:translate(-50%,-3px)}100%{transform:translate(-50%,0);opacity:1}}
          @keyframes ping{0%{transform:scale(1);opacity:.9}100%{transform:scale(2.4);opacity:0}}
          @keyframes pulse{0%,100%{opacity:.4}50%{opacity:1}}
          @keyframes spin{to{transform:rotate(360deg)}}
          @keyframes shimmer{0%{background-position:-200% 0}100%{background-position:200% 0}}
          @keyframes draw{to{stroke-dashoffset:0}}
          @keyframes ring{0%{transform:scale(.6);opacity:0}70%{transform:scale(1.06);opacity:1}100%{transform:scale(1);opacity:1}}
          @keyframes fall{to{transform:translateY(210px)}}
          @keyframes slideUp{from{transform:translateY(14px);opacity:0}to{transform:translateY(0);opacity:1}}
          @media (prefers-reduced-motion: reduce){*{animation-duration:.01ms!important;transition-duration:.01ms!important}}
        `}</style>

        <div style={{ width: "100%", maxWidth: 440, minHeight: "100vh", display: "flex", flexDirection: "column", position: "relative",
          background: isLight ? C.night : `radial-gradient(90% 38% at 100% 0%, ${C.amber}12, transparent 70%), radial-gradient(80% 40% at 0% 100%, #0E1A2B, transparent 70%), ${C.night}` }}>
          {showPersistWarn && (
            <div role="alert" style={{ display: "flex", alignItems: "flex-start", gap: 10, padding: `calc(${S.sm}px + env(safe-area-inset-top)) 14px ${S.sm}px`,
              background: C.amber + "1C", borderBottom: `1px solid ${C.amber}55`, position: "relative", zIndex: 31 }}>
              <span style={{ color: C.amber, flexShrink: 0, marginTop: 1 }}><Icon e="warning" s={16} /></span>
              <div style={{ flex: 1, minWidth: 0, font: `500 12.5px/1.45 ${FB}`, color: C.ice }}>
                <b>You're in a private browser — you'll have to sign in every time.</b> Open <b>driftplowing.com</b> in a normal Safari/Chrome tab (not Private), then tap Share → "Add to Home Screen" to stay signed in.
              </div>
              <button onClick={() => setPersistWarnDismissed(true)} aria-label="Dismiss" style={{ background: "none", border: "none", color: C.mistDim, cursor: "pointer", padding: 2, flexShrink: 0 }}>
                <Icon e="close" s={15} /></button>
            </div>
          )}
          <header style={{ display: "flex", alignItems: "center", justifyContent: "space-between",
            padding: `calc(${S.md}px + env(safe-area-inset-top)) ${S.xl}px ${S.md}px`, position: "sticky", top: 0, zIndex: 30,
            background: C.glass, backdropFilter: "saturate(180%) blur(20px)", WebkitBackdropFilter: "saturate(180%) blur(20px)",
            borderBottom: `1px solid ${C.line}` }}>
            <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
              <DriftMark s={32} />
              <div>
                <div style={{ font: `900 25px/1 ${FD}`, textTransform: "uppercase", letterSpacing: ".06em", color: C.ice }}>DRIFT</div>
                <div style={{ font: `500 10px ${FM}`, letterSpacing: ".08em", textTransform: "uppercase", color: C.mistDim, marginTop: 3 }}>
                  {state.role === "driver" && !inSetup ? "Driver · Duluth, MN" : "Duluth, MN"}</div>
              </div>
            </div>
            <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
              {/* During signup only: a quiet link for people who meant to drive (or meant to order). */}
              {supabaseEnabled && !auth.session && !bypass && (
                <button onClick={() => setWantAuth(true)} style={{ background: "none", border: "none", cursor: "pointer", font: `600 13px ${FB}`, color: C.ice,
                  padding: "8px 4px", WebkitTapHighlightColor: "transparent" }}>Sign in</button>
              )}
              {inSetup && (
                <button onClick={() => dispatch({ type: "ROLE", role: onboarding ? "driver" : "rider" })}
                  style={{ background: "none", border: "none", cursor: "pointer", font: `600 13px ${FB}`, color: C.mist,
                    padding: "8px 4px", WebkitTapHighlightColor: "transparent" }}>
                  {onboarding ? "Earn with DRIFT" : "I need a plow"}</button>
              )}
              <Bell count={unreadCount(state)} onClick={() => setNotifOpen(true)} />
            </div>
          </header>

          {PREVIEW && <div role="note" style={{ padding: "8px 84px 8px 20px", background: C.plow, color: C.night, font: `600 13px/1.4 ${FB}` }}>{PREVIEW_NOTE}</div>}
          <OfflineBanner />
          {stillThere && state.role === "driver" && (
            <div role="alert" style={{ margin: "10px 20px 0", background: C.amber + "1A", border: `1px solid ${C.amber}88`, borderRadius: 14,
              padding: "12px 12px 12px 14px", display: "flex", alignItems: "center", gap: 12 }}>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ font: `600 15px ${FB}`, color: C.ice }}>Still there?</div>
                <div style={{ font: `400 13px/1.4 ${FB}`, color: C.mist, marginTop: 2 }}>You'll go on standby in a few minutes unless you tap.</div>
              </div>
              <Btn sm onClick={imHere}>I'm here</Btn>
            </div>
          )}

          {/* Demo-only hint (hidden once real accounts are on) */}
          {state.order && !inSetup && !supabaseEnabled && (
            <div style={{ margin: "10px 20px 0", background: C.slate, border: `1px solid ${C.line}`, borderRadius: 10,
              padding: "8px 12px", font: `500 13px ${FB}`, color: C.mist, display: "flex", alignItems: "center", gap: 8 }}>
              <span style={{ width: 7, height: 7, borderRadius: "50%", background: C.amber }} />
              Demo: this job is live on both sides — switch views from Account.
            </div>
          )}

          {onboarding ? <Onboarding />
            : state.role === "rider" ? <RiderApp />
            : !state.driverOnboarded || state.addPlow ? <DriverOnboarding key={state.addPlow ? "add" : "new"} />
            : <DriverApp />}
          <Toast msg={state.toast} />
          {!inSetup && !(state.role === "rider" && state.order?.state === "arrived_done") && <FloatingBugButton />}
          <ChatLinkSheet />
          <OwnerNote />
          {notifOpen && <NotificationSheet onClose={() => setNotifOpen(false)} />}
        </div>
      </div>
    </StoreCtx.Provider>
  );
}

// Small sticky "report a bug" tab on the right edge — present on every screen so a
// customer or driver can flag something the moment it happens. Deliberately quiet
// (low opacity at rest) so it's noticeable but never in the way. Writes to the
// same app_errors / admin Errors tab as the Help-menu bug report.
function FloatingBugButton() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button onClick={() => setOpen(true)} aria-label="Report a bug"
        style={{ position: "fixed", right: 0, top: "calc(env(safe-area-inset-top) + 74px)", zIndex: 25, display: "flex", alignItems: "center", gap: 5,
          padding: "5px 9px 5px 10px", border: `1px solid ${C.line}`, borderRight: "none",
          borderRadius: "11px 0 0 11px", background: C.glassStrong, backdropFilter: "blur(10px)", WebkitBackdropFilter: "blur(10px)",
          color: C.mistDim, font: `600 10.5px ${FB}`, cursor: "pointer", opacity: 0.5, boxShadow: E.low,
          WebkitTapHighlightColor: "transparent", transition: "opacity .15s" }}
        onMouseEnter={(e) => (e.currentTarget.style.opacity = "1")}
        onMouseLeave={(e) => (e.currentTarget.style.opacity = "0.5")}>
        <Icon e="cone" s={12} /> Bug?
      </button>
      {open && <ReportBugSheet onClose={() => setOpen(false)} onDone={() => setOpen(false)} />}
    </>
  );
}

export default function App({ startEntered }) { return <Shell startEntered={startEntered} />; }
