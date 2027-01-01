// Everything the CRM screens share. Sample data only: it lives in memory and is gone on reload.
// When the database is connected, the actions below become calls to /api/crm and the screens stay the same.
import React, { createContext, useContext, useEffect, useMemo, useReducer, useRef } from "react";
import { samplePhoto } from "./photo.js";
import { MAPBOX_TOKEN, MAP_ENABLED } from "../mapConfig.js";
import { CREW, CUSTOMERS, DRIFT_JOBS, INVOICES, SETTINGS, SHIFTS, SHOP, TRIPS, TRUCKS } from "./sample.js";
import { legs } from "./geo.js";
import { follow } from "./roads.js";
import { dueFor, meters, miles, planPrice, readGps, routeMiles, splitTrucks, extraMiles, visitPrice } from "./logic.js";

let made = 0;
const blank = () => ({ settings: SETTINGS, shop: SHOP, customers: CUSTOMERS, crew: CREW, invoices: INVOICES, shifts: SHIFTS, drift: DRIFT_JOBS,
  storm: { inches: 5, on: false, trucks: ["sam", "dana"], mine: false, skip: {} }, routes: null, n: 1012, visits: [], reports: [], asks: [], trucks: TRUCKS, trips: TRIPS, checks: [], pos: {}, near: {}, play: {} });
const uid = (p) => `${p}${Date.now().toString(36)}${made++}`;
const stop = (id, drift) => ({ id, drift: !!drift, status: "todo", began: null, photos: { before: [], after: [] }, extras: [], auto: false, away: false, reason: "", at: null });
const MIN = 6e4;
// Opens partway through a storm, so every screen has something real going on.
function start() {
  let s = blank();
  const sets = splitTrucks(s.shop, s.customers.filter((c) => dueFor(c, s.storm.inches, s.settings).due), 2);
  s = reducer(s, { type: "start", plan: sets.map((stops, i) => ({ who: s.storm.trucks[i], stops })) });
  s = { ...s, storm: { ...s.storm, on: true }, shifts: [{ id: "n1", who: "sam", start: Date.now() - 104 * MIN, end: null, breaks: [], ok: false }, { id: "n2", who: "dana", start: Date.now() - 97 * MIN, end: null, breaks: [], ok: false }, ...s.shifts],
    trips: [{ id: "n1", who: "sam", truck: "t1", at: Date.now() - 101 * MIN, end: null, odoStart: 91559, odoEnd: null, personal: 0, purpose: "Snow plowing for customers", places: [], est: null, photos: [], fixes: [] }, { id: "n2", who: "dana", truck: "t2", at: Date.now() - 94 * MIN, end: null, odoStart: 129994, odoEnd: null, personal: 0, purpose: "Snow plowing for customers", places: [], est: null, photos: [], fixes: [] }, ...s.trips],
    checks: [{ id: "k1", who: "sam", truck: "t1", at: Date.now() - 101 * MIN, bad: [] }, { id: "k2", who: "dana", truck: "t2", at: Date.now() - 94 * MIN, bad: [] }] };
  const did = (who, k, ago, mins) => {
    const { id } = s.routes.find((r) => r.who === who).stops[k], at = Date.now() - ago * MIN, shape = s.customers.find((c) => c.id === id).shape;
    s = { ...s, routes: editStop(s.routes, who, id, { began: at - mins * MIN, auto: true, extras: k === 2 ? ["salt"] : [], photos: { before: [{ url: samplePhoto("before", shape), at: at - mins * MIN }], after: [{ url: samplePhoto("after", shape), at }] } }) };
    s = reducer(s, { type: "finish", who, id, at });
  };
  did("sam", 0, 78, 11); did("sam", 1, 58, 9); did("sam", 2, 34, 14); did("sam", 3, 14, 10);
  did("dana", 0, 71, 12); did("dana", 1, 49, 10); did("dana", 2, 22, 15);
  return s;
}
const editStop = (routes, who, id, patch) => routes.map((r) => (r.who !== who ? r : { ...r, stops: r.stops.map((s) => (s.id === id ? { ...s, ...patch } : s)) }));

const arriveAt = (s, who, id, auto) => {
  s = reducer(s, { type: "next", who, id });
  return { ...s, routes: editStop(s.routes, who, id, { status: "here", began: Date.now(), auto: !!auto, away: false }) };
};
function reducer(s, a) {
  switch (a.type) {
    case "settings": {
      const settings = { ...s.settings, ...a.patch };
      return { ...s, settings, customers: s.customers.map((c) => (c.custom || c.agreed || c.status === "quoted" || c.status === "draft" ? c : { ...c, price: visitPrice(c.sqft, settings) })) };
    }
    case "customer": return { ...s, customers: s.customers.map((c) => (c.id === a.id ? { ...c, ...a.patch } : c)) };
    // The customer's tap on Accept or Decline. An accepted price stays put even if the company's rates change later.
    case "answer": {
      const c = s.customers.find((x) => x.id === a.id), at = Date.now(); if (!c || c.status !== "quoted") return s;
      if (!a.yes) return { ...s, customers: s.customers.map((x) => (x.id === a.id ? { ...x, status: "declined", answer: { yes: false, at, why: a.why } } : x)) };
      const now = { ...c, status: "active", agreed: at, plan: a.plan, extras: a.extras, hazards: a.hazards, email: a.email || c.email, notes: [c.notes, a.more && `From the customer: ${a.more}`].filter(Boolean).join(" "), answer: { yes: true, at } };
      const season = a.plan === "seasonal" && s.settings.autoInvoice;
      return { ...s, customers: s.customers.map((x) => (x.id === a.id ? now : x)), n: s.n + (season ? 1 : 0), invoices: season ? [{ id: uid("v"), no: s.n + 1, customer: c.id, at, amount: planPrice("seasonal", c.price, s.settings), status: "sent", what: "Season price", auto: true }, ...s.invoices] : s.invoices };
    }
    case "add": return { ...s, customers: [...a.list, ...s.customers] };
    case "storm": return { ...s, storm: { ...s.storm, ...a.patch } };
    case "start": return { ...s, storm: { ...s.storm, on: true }, routes: a.plan.map((r) => ({ who: r.who, stops: r.stops.map((c) => stop(c.id)) })) };
    case "end": return { ...s, reports: [], pos: {}, near: {}, play: {}, storm: { ...s.storm, on: false, skip: {} }, routes: null, drift: DRIFT_JOBS };
    case "stop": return { ...s, routes: editStop(s.routes, a.who, a.id, a.patch) };
    case "skip": return { ...s, routes: editStop(s.routes, a.who, a.id, { status: "skipped", reason: a.reason, at: Date.now() }) };
    case "arrive": return arriveAt(s, a.who, a.id, false);
    // One GPS reading. The rules for what counts as arriving are in readGps.
    case "pos": {
      const p = { lat: a.lat, lng: a.lng, acc: a.acc ?? 10, speed: a.speed, at: Date.now() }, raw = (s.routes || []).find((x) => x.who === a.who);
      const out = { ...s, pos: { ...s.pos, [a.who]: p } };
      if (!raw || !s.settings.autoCheck || !s.shifts.some((x) => x.who === a.who && !x.end && !x.breaks.some((b) => !b.end))) return out;
      const got = readGps({ stops: raw.stops.map((x) => ({ ...x, c: (x.drift ? s.drift : s.customers).find((c) => c.id === x.id) })) }, p, s.near[a.who]);
      out.near = { ...s.near, [a.who]: got.near || null };
      if (got.arrived) return arriveAt(out, a.who, got.arrived, true);
      const here = raw.stops.find((x) => x.status === "here");
      return here && here.away !== !!got.away ? { ...out, routes: editStop(out.routes, a.who, here.id, { away: !!got.away }) } : out;
    }
    case "play": return { ...s, play: a.play };
    case "extra": return { ...s, routes: s.routes.map((r) => (r.who !== a.who ? r : { ...r, stops: r.stops.map((x) => (x.id === a.id ? { ...x, extras: x.extras.includes(a.k) ? x.extras.filter((k) => k !== a.k) : [...x.extras, a.k] } : x)) })) };
    case "ask": { // the owner decides on extra work the customer hadn't okayed
      const q = s.asks.find((x) => x.id === a.id), rest = { ...s, asks: s.asks.filter((x) => x.id !== a.id) };
      return a.bill ? { ...rest, n: s.n + 1, invoices: [{ id: uid("v"), no: s.n + 1, customer: q.customer, at: Date.now(), amount: q.amount, status: "sent", what: q.what, auto: true }, ...s.invoices] } : rest;
    }
    case "truckcheck": {
      const at = Date.now(), bad = a.bad || [];
      return { ...s, checks: [{ id: uid("k"), who: a.who, truck: a.truck, at, bad, note: a.note }, ...s.checks],
        trips: [{ id: uid("m"), who: a.who, truck: a.truck, at, end: null, odoStart: a.odo, odoEnd: null, personal: 0, purpose: "Snow plowing for customers", places: [], est: null, photos: a.photos || [], fixes: [] }, ...s.trips],
        reports: bad.length ? [{ id: uid("r"), who: a.who, stop: null, kind: "Truck check", text: `${bad.join(", ")}${a.note ? `. ${a.note}` : ""}`, photos: [], at }, ...s.reports] : s.reports };
    }
    case "tripend": {
      const r = (s.routes || []).find((x) => x.who === a.who), spots = (r?.stops || []).filter((x) => x.status === "done").map((x) => (x.drift ? s.drift : s.customers).find((c) => c.id === x.id));
      const places = spots.map((c) => `${c.addr}, ${c.town}`);
      return { ...s, trips: s.trips.map((t) => (t.who === a.who && t.odoEnd == null && !t.end ? { ...t, end: Date.now(), odoEnd: a.odo, personal: a.personal || 0, photos: [...t.photos, ...(a.photos || [])], places, est: spots.length ? Math.round(routeMiles(s.shop, spots) + miles(spots[spots.length - 1], s.shop)) : null } : t)) };
    }
    case "tripfix": return { ...s, trips: s.trips.map((t) => (t.id === a.id ? { ...t, ...a.patch, end: t.end || Date.now(), fixes: [...t.fixes, { at: Date.now(), was: `${t.odoStart ?? "none"} to ${t.odoEnd ?? "none"}`, why: a.why }] } : t)) };
    case "finish": {
      const at = a.at || Date.now(), was = s.routes.find((r) => r.who === a.who).stops.find((x) => x.id === a.id), routes = editStop(s.routes, a.who, a.id, { status: "done", at });
      if (a.drift) return { ...s, routes };
      const c = s.customers.find((x) => x.id === a.id), A = s.settings.addons, say = (l) => l.map((k) => A[k].label.toLowerCase()).join(" and "), cost = (l) => l.reduce((m, k) => m + A[k].price, 0);
      const okay = was.extras.filter((k) => c.extras?.includes(k)), check = was.extras.filter((k) => !c.extras?.includes(k)), day = new Date(at).toLocaleDateString("en-US", { month: "short", day: "numeric" });
      s = { ...s, visits: [{ id: uid("t"), customer: a.id, who: a.who, at, mins: a.mins || Math.max(1, Math.round((at - (was.began || at)) / 6e4)), photos: was.photos, extras: was.extras }, ...s.visits],
        asks: check.length ? [{ id: uid("e"), customer: a.id, who: a.who, extras: check, amount: cost(check), what: `${say(check)[0].toUpperCase()}${say(check).slice(1)}, ${day}` }, ...s.asks] : s.asks };
      const plowing = c.plan === "seasonal" ? 0 : c.price, amount = plowing + cost(okay), customers = s.customers.map((x) => (x.id === a.id ? { ...x, last: at } : x));
      if (!s.settings.autoInvoice || !amount) return { ...s, routes, customers };
      return { ...s, routes, customers, n: s.n + 1, invoices: [{ id: uid("v"), no: s.n + 1, customer: a.id, at, amount, status: "sent", what: `${plowing ? "Plowed" : "Extra work"} ${day}${okay.length ? `, ${say(okay)}` : ""}`, auto: true }, ...s.invoices] };
    }
    case "photo": return { ...s, routes: s.routes.map((r) => (r.who !== a.who ? r : { ...r, stops: r.stops.map((x) => (x.id === a.id ? { ...x, photos: { ...x.photos, [a.phase]: [...x.photos[a.phase], ...a.list] } } : x)) })) };
    case "unphoto": return { ...s, routes: s.routes.map((r) => (r.who !== a.who ? r : { ...r, stops: r.stops.map((x) => (x.id === a.id ? { ...x, photos: { ...x.photos, [a.phase]: x.photos[a.phase].filter((p) => p.url !== a.url) } } : x)) })) };
    case "note": return { ...s, customers: s.customers.map((c) => (c.id === a.id ? { ...c, driverNotes: [{ id: uid("o"), text: a.text, who: a.who, at: Date.now() }, ...(c.driverNotes || [])] } : c)) };
    case "report": return { ...s, reports: [{ id: uid("r"), who: a.who, stop: a.stop, kind: a.kind, text: a.text, photos: a.photos, at: Date.now() }, ...s.reports] };
    case "reportdone": return { ...s, reports: s.reports.filter((r) => r.id !== a.id) };
    case "place": return { ...s, customers: s.customers.map((c) => (a.spots[c.id] ? { ...c, ...a.spots[c.id], approx: false } : c)) };
    case "next": return { ...s, routes: s.routes.map((r) => {   // do this stop first, keep the rest in order
      if (r.who !== a.who) return r;
      const it = r.stops.find((x) => x.id === a.id), rest = r.stops.filter((x) => x !== it), i = rest.findIndex((x) => x.status === "todo");
      return { ...r, stops: [...rest.slice(0, i < 0 ? rest.length : i), { ...it, status: "todo", reason: "", at: null }, ...rest.slice(i < 0 ? rest.length : i)] };
    }) };
    case "move": return { ...s, routes: s.routes.map((r) => {
      if (r.who !== a.who) return r;
      const i = r.stops.findIndex((x) => x.id === a.id), j = i + a.by;
      if (j < 0 || j >= r.stops.length || r.stops[j].status !== "todo") return r;
      const stops = [...r.stops]; [stops[i], stops[j]] = [stops[j], stops[i]]; return { ...r, stops };
    }) };
    case "give": {
      const it = s.routes.find((r) => r.who === a.from).stops.find((x) => x.id === a.id);
      return { ...s, routes: s.routes.map((r) => (r.who === a.from ? { ...r, stops: r.stops.filter((x) => x.id !== a.id) } : r.who === a.to ? { ...r, stops: [...r.stops, it] } : r)) };
    }
    case "drift": return { ...s, drift: s.drift.map((d) => (d.id === a.id ? { ...d, taken: a.yes ? a.who : "passed" } : d)),
      routes: !a.yes ? s.routes : s.routes.map((r) => { if (r.who !== a.who) return r; const i = r.stops.findIndex((x) => x.id === a.before); const stops = [...r.stops]; stops.splice(i < 0 ? stops.length : i, 0, stop(a.id, true)); return { ...r, stops }; }) };
    case "invoice": return { ...s, invoices: s.invoices.map((v) => (v.id === a.id ? { ...v, ...a.patch } : v)) };
    case "clockin": return { ...s, shifts: [{ id: uid("s"), who: a.who, start: Date.now(), end: null, breaks: [], ok: false }, ...s.shifts] };
    case "clockout": return { ...s, shifts: s.shifts.map((x) => (x.who === a.who && !x.end ? { ...x, end: Date.now(), breaks: x.breaks.map((b) => ({ ...b, end: b.end || Date.now() })) } : x)) };
    case "break": return { ...s, shifts: s.shifts.map((x) => { if (x.who !== a.who || x.end) return x; const on = x.breaks.find((b) => !b.end);
      return { ...x, breaks: on ? x.breaks.map((b) => (b === on ? { ...b, end: Date.now() } : b)) : [...x.breaks, { start: Date.now(), end: null }] }; }) };
    case "shift": return { ...s, shifts: s.shifts.map((x) => (x.id === a.id ? { ...x, ...a.patch } : x)) };
    default: return s;
  }
}

const asked = new Set();
async function locate(list) {
  const out = {};
  await Promise.all(list.map(async (c) => {
    try {
      const r = await fetch(`https://api.mapbox.com/geocoding/v5/mapbox.places/${encodeURIComponent(`${c.addr}, ${c.town}, ${c.town === "Superior" ? "WI" : "MN"}`)}.json?types=address&limit=1&country=us&bbox=-92.6,46.55,-91.8,46.98&access_token=${MAPBOX_TOKEN}`);
      const f = (await r.json()).features?.[0]; asked.add(c.addr);
      if (f && f.relevance >= 0.7) out[c.id] = { lng: f.center[0], lat: f.center[1] };
    } catch { /* keep the rough spot */ }
  }));
  return out;
}
// Sample only: drives trucks along their routes by feeding made-up GPS readings through the same check-in rules.
// play = { sam: "drive" } goes to the next stop and lets you do the work. "all" also takes sample photos and moves on.
function usePlayback(v) {
  const now = useRef(v), runs = useRef({}); now.current = v;
  const on = Object.keys(v.play).join();
  useEffect(() => {
    if (!on) { runs.current = {}; return; }
    const iv = setInterval(() => {
      const s = now.current;
      for (const [who, how] of Object.entries(s.play)) {
        const r = s.routes.find((x) => x.who === who), x = r?.next, stopIt = () => { const { [who]: _, ...play } = now.current.play; s.dispatch({ type: "play", play }); };
        if (!x || !s.onNow(who)) { stopIt(); return; }
        const run = runs.current[who] ||= {};
        if (x.status === "here") {
          if (how === "drive") { delete runs.current[who]; stopIt(); return; }
          run.wait = (run.wait || 0) + 1;
          if (run.wait === 3) s.dispatch({ type: "photo", who, id: x.id, phase: "before", list: [{ url: samplePhoto("before", x.c.shape), at: Date.now() }] });
          if (run.wait >= 8) { s.dispatch({ type: "photo", who, id: x.id, phase: "after", list: [{ url: samplePhoto("after", x.c.shape), at: Date.now() }] }); s.dispatch({ type: "finish", who, id: x.id, drift: x.c.drift, mins: 8 + (x.c.sqft % 7) }); runs.current[who] = {}; }
          continue;
        }
        if (run.to !== x.id) { // plan the drive to this stop
          const a = { lat: r.at.lat, lng: r.at.lng }, set = (l) => { const p = [a, ...l, x.c]; const d = p.slice(1).map((q, i) => meters(p[i], q)); runs.current[who] = { to: x.id, p, d, all: d.reduce((m, n) => m + n, 0), gone: 0 }; };
          set(legs([a, x.c]).slice(1, -1));
          if (MAP_ENABLED) follow([a, x.c]).then((l) => { if (l && runs.current[who]?.to === x.id && !runs.current[who].gone) set(l.map(([lng, lat]) => ({ lat, lng }))); });
          continue;
        }
        run.gone = Math.min(run.all, run.gone + Math.max(45, run.all / 11));
        let left = run.gone, i = 0; while (i < run.d.length - 1 && left > run.d[i]) left -= run.d[i++];
        const f = run.d[i] ? Math.min(1, left / run.d[i]) : 1, a = run.p[i], b = run.p[i + 1];
        s.dispatch({ type: "pos", who, lat: a.lat + (b.lat - a.lat) * f, lng: a.lng + (b.lng - a.lng) * f, speed: run.gone >= run.all ? 0 : 12 });
      }
    }, 550);
    return () => clearInterval(iv);
  }, [on]);
}

const Ctx = createContext(null);
export const useCrm = () => useContext(Ctx);
export function CrmProvider({ children }) {
  const [s, dispatch] = useReducer(reducer, null, start);
  const v = useMemo(() => {
    const byId = Object.fromEntries([...s.customers, ...s.drift].map((c) => [c.id, c]));
    const crewById = Object.fromEntries(s.crew.map((c) => [c.id, c]));
    const owes = {};
    for (const i of s.invoices) if (i.status === "sent") owes[i.customer] = (owes[i.customer] || 0) + i.amount;
    const active = s.customers.filter((c) => c.status === "active");
    const checked = active.map((c) => ({ c, ...dueFor(c, s.storm.inches, s.settings) }));
    const due = checked.filter((x) => x.due && !s.storm.skip[x.c.id]);
    const plan = () => {
      const list = due.map((x) => x.c), n = s.storm.trucks.length;
      if (!n) return [];
      const size = Math.ceil(list.length / n);
      const sets = s.storm.mine ? s.storm.trucks.map((_, i) => list.slice(i * size, (i + 1) * size)) : splitTrucks(s.shop, list, n);
      return s.storm.trucks.map((who, i) => ({ who, stops: sets[i] || [] }));
    };
    const routes = (s.routes || []).map((r) => {
      const stops = r.stops.map((x) => ({ ...x, c: byId[x.id] })), done = stops.filter((x) => x.status === "done").length, left = stops.filter((x) => x.status === "todo" || x.status === "here");
      const passed = stops.filter((x) => x.at).sort((a, b) => b.at - a.at)[0], here = stops.find((x) => x.status === "here");
      const from = passed?.c || s.shop, at = s.pos[r.who] || here?.c || from, took = stops.filter((x) => x.status === "done" && x.began).map((x) => (x.at - x.began) / 6e4), each = took.length ? Math.min(30, Math.max(5, took.reduce((m, x) => m + x, 0) / took.length)) : 12;
      // About when they'll reach each stop: average time per stop so far, plus driving at 22 mph.
      let t = Date.now(), p = at; const eta = {};
      for (const x of left) { if (x.status === "here") t = Math.max(t, x.began + each * 6e4); else { t += (miles(p, x.c) / 22) * 36e5; eta[x.id] = t; t += each * 6e4; } p = x.c; }
      return { ...r, person: crewById[r.who], stops, done, left, next: left[0], from, at, eta, ends: t, miles: routeMiles(s.shop, stops.map((x) => x.c)) };
    });
    // An open DRIFT job that barely adds to this driver's drive.
    const offerFor = (who) => {
      const r = routes.find((x) => x.who === who);
      if (!s.settings.driftJobs || !r || !r.next || r.next.status !== "todo" || !r.done) return null;
      // Try each open job in every gap that's left, and keep the cheapest spot.
      const todo = r.left.map((x) => x.c), from = [r.at, ...todo];
      const near = s.drift.filter((d) => !d.taken).flatMap((d) => from.slice(0, -1).map((p, i) => ({ d, before: todo[i], extra: extraMiles(p, d, todo[i]) }))).sort((a, b) => a.extra - b.extra)[0];
      return near && near.extra < 1 ? near : null;
    };
    const onNow = (who) => s.shifts.find((x) => x.who === who && !x.end);
    const truckById = Object.fromEntries(s.trucks.map((t) => [t.id, t])), tripNow = (who) => s.trips.find((t) => t.who === who && !t.end && t.odoEnd == null);
    return { ...s, dispatch, byId, crewById, truckById, tripNow, owes, active, checked, due, plan, routes, offerFor, onNow, miles };
  }, [s]);
  // With a map key, look up real spots for addresses we only have a rough guess for.
  const guess = s.customers.filter((c) => c.approx && !asked.has(c.addr)).map((c) => c.id).join();
  useEffect(() => { if (!MAP_ENABLED || !guess) return; let off = false; locate(s.customers.filter((c) => c.approx && !asked.has(c.addr))).then((spots) => { if (!off && Object.keys(spots).length) dispatch({ type: "place", spots }); }); return () => { off = true; }; }, [guess]);
  usePlayback(v);
  return <Ctx.Provider value={v}>{children}</Ctx.Provider>;
}
// Adds navigation (go, openCustomer) on top of the shared data.
export const CrmScope = Ctx.Provider;
