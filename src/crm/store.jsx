// Everything the CRM screens share. Sample data only: it lives in memory and is gone on reload.
// When the database is connected, the actions below become calls to /api/crm and the screens stay the same.
import React, { createContext, useContext, useMemo, useReducer } from "react";
import { CREW, CUSTOMERS, DRIFT_JOBS, INVOICES, SETTINGS, SHIFTS, SHOP } from "./sample.js";
import { dueFor, miles, routeMiles, splitTrucks, extraMiles, visitPrice } from "./logic.js";

const start = () => ({ settings: SETTINGS, shop: SHOP, customers: CUSTOMERS, crew: CREW, invoices: INVOICES, shifts: SHIFTS, drift: DRIFT_JOBS,
  storm: { inches: 5, on: false, trucks: ["sam", "dana"], mine: false, skip: {} }, routes: null, n: 1012 });
let made = 0;
const uid = (p) => `${p}${Date.now().toString(36)}${made++}`;
const today = () => new Date().toLocaleDateString("en-US", { month: "short", day: "numeric" });
const stop = (id, drift) => ({ id, drift: !!drift, status: "todo", before: null, after: null, reason: "", at: null });
const editStop = (routes, who, id, patch) => routes.map((r) => (r.who !== who ? r : { ...r, stops: r.stops.map((s) => (s.id === id ? { ...s, ...patch } : s)) }));

function reducer(s, a) {
  switch (a.type) {
    case "settings": {
      const settings = { ...s.settings, ...a.patch };
      return { ...s, settings, customers: s.customers.map((c) => (c.custom ? c : { ...c, price: visitPrice(c.sqft, settings) })) };
    }
    case "customer": return { ...s, customers: s.customers.map((c) => (c.id === a.id ? { ...c, ...a.patch } : c)) };
    case "add": return { ...s, customers: [...a.list, ...s.customers] };
    case "storm": return { ...s, storm: { ...s.storm, ...a.patch } };
    case "start": return { ...s, storm: { ...s.storm, on: true }, routes: a.plan.map((r) => ({ who: r.who, stops: r.stops.map((c) => stop(c.id)) })) };
    case "end": return { ...s, storm: { ...s.storm, on: false, skip: {} }, routes: null, drift: DRIFT_JOBS };
    case "stop": return { ...s, routes: editStop(s.routes, a.who, a.id, a.patch) };
    case "skip": return { ...s, routes: editStop(s.routes, a.who, a.id, { status: "skipped", reason: a.reason, at: Date.now() }) };
    case "finish": {
      const routes = editStop(s.routes, a.who, a.id, { status: "done", after: Date.now(), at: Date.now() });
      if (a.drift) return { ...s, routes };
      const c = s.customers.find((x) => x.id === a.id), customers = s.customers.map((x) => (x.id === a.id ? { ...x, last: Date.now() } : x));
      if (!s.settings.autoInvoice || c.plan === "seasonal") return { ...s, routes, customers };
      return { ...s, routes, customers, n: s.n + 1, invoices: [{ id: uid("v"), no: s.n + 1, customer: a.id, at: Date.now(), amount: c.price, status: "sent", what: `Plowed ${today()}`, auto: true }, ...s.invoices] };
    }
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
      routes: !a.yes ? s.routes : s.routes.map((r) => { if (r.who !== a.who) return r; const i = r.stops.findIndex((x) => x.status === "todo"); const stops = [...r.stops]; stops.splice(i < 0 ? stops.length : i, 0, stop(a.id, true)); return { ...r, stops }; }) };
    case "invoice": return { ...s, invoices: s.invoices.map((v) => (v.id === a.id ? { ...v, ...a.patch } : v)) };
    case "clockin": return { ...s, shifts: [{ id: uid("s"), who: a.who, start: Date.now(), end: null, breaks: [], ok: false }, ...s.shifts] };
    case "clockout": return { ...s, shifts: s.shifts.map((x) => (x.who === a.who && !x.end ? { ...x, end: Date.now(), breaks: x.breaks.map((b) => ({ ...b, end: b.end || Date.now() })) } : x)) };
    case "break": return { ...s, shifts: s.shifts.map((x) => { if (x.who !== a.who || x.end) return x; const on = x.breaks.find((b) => !b.end);
      return { ...x, breaks: on ? x.breaks.map((b) => (b === on ? { ...b, end: Date.now() } : b)) : [...x.breaks, { start: Date.now(), end: null }] }; }) };
    case "shift": return { ...s, shifts: s.shifts.map((x) => (x.id === a.id ? { ...x, ...a.patch } : x)) };
    default: return s;
  }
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
      return { ...r, person: crewById[r.who], stops, done, left, next: left[0], at: here?.c || passed?.c || s.shop, miles: routeMiles(s.shop, stops.map((x) => x.c)) };
    });
    // The closest open DRIFT job that barely adds to this driver's drive.
    const offerFor = (who) => {
      const r = routes.find((x) => x.who === who);
      if (!s.settings.driftJobs || !r || !r.next || r.next.status !== "todo" || !r.done) return null;
      const near = s.drift.filter((d) => !d.taken).map((d) => ({ d, extra: extraMiles(r.at, d, r.next.c) })).sort((a, b) => a.extra - b.extra)[0];
      return near && near.extra < 2.5 ? near : null;
    };
    const onNow = (who) => s.shifts.find((x) => x.who === who && !x.end);
    return { ...s, dispatch, byId, crewById, owes, active, checked, due, plan, routes, offerFor, onNow, miles };
  }, [s]);
  return <Ctx.Provider value={v}>{children}</Ctx.Provider>;
}
// Adds navigation (go, openCustomer) on top of the shared data.
export const CrmScope = Ctx.Provider;
