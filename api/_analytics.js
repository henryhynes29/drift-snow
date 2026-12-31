// Owner analytics for any period, with an optional second period to compare against.
// READ ONLY: this file only ever selects. Days are Duluth days (America/Chicago).
import { admin, HttpError, testMode } from "./_lib.js";
import { PRICE_COLS, priceStats, customerStats } from "./_customers.js";

const num = (v) => Number(v || 0), r2 = (v) => Math.round(v * 100) / 100, DAY = 864e5;
const fee = (d) => (d > 0 ? d * 0.029 + 0.3 : 0);
const fmt = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Chicago", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23" });
const local = (t) => { const p = Object.fromEntries(fmt.formatToParts(new Date(t)).map((x) => [x.type, x.value])); return { day: `${p.year}-${p.month}-${p.day}`, time: `${p.hour}:${p.minute}:${p.second}`, hour: Number(p.hour) }; };
const noon = (d) => new Date(`${d}T12:00:00Z`).getTime();
const addDays = (d, n) => new Date(noon(d) + n * DAY).toISOString().slice(0, 10);
const span = (a, b) => Math.round((noon(b) - noon(a)) / DAY) + 1;
const isDay = (d) => /^\d{4}-\d{2}-\d{2}$/.test(String(d || "")) && !Number.isNaN(noon(d)) && new Date(noon(d)).toISOString().slice(0, 10) === d;

// Every row, past the 1,000-row page limit, in a steady order so none is skipped or counted twice.
const MAX = 100000;
async function read(table, select, order, build) {
  const page = async (i) => { let q = admin.from(table).select(select); if (build) q = build(q); const { data, error } = await q.order(order).range(i * 1000, i * 1000 + 999); if (error) throw new HttpError(500, error.message); return data || []; };
  const out = [];
  for (let i = 0; i * 1000 < MAX; i += 4) { const got = await Promise.all([0, 1, 2, 3].map((k) => page(i + k))); out.push(...got.flat()); if (got[3].length < 1000) return { rows: out, capped: false }; }
  return { rows: out, capped: true };
}

export async function analytics({ from, to, compareFrom, compareTo } = {}) {
  const now = local(Date.now()), today = now.day;
  for (const d of [from, to, compareFrom, compareTo]) if (d && !isDay(d)) throw new HttpError(400, "Pick a real date");
  if (!!compareFrom !== !!compareTo) throw new HttpError(400, "Pick both comparison dates");
  // Test accounts are left out of the Customers numbers (and test bookings, once test-mode.sql is in).
  const test = await testMode(), testers = new Set(test.users);
  const [P, J] = await Promise.all([read("profiles", "id, name, email, is_driver, ref_source, created_at", "id"),
    read("jobs", "id, status, job_type, address, price, driver_pay, tip, refunded_amount, driver_clawback, payment_status, customer_id, driver_id, scheduled_for, created_at, accepted_at, completed_at, cancelled_at, " + PRICE_COLS + (test.ready ? ", is_test" : ""), "id")]);
  const people = P.rows.map((p) => ({ ...p, at: local(p.created_at) }));
  // Money counts on the day the job was finished (or canceled with a charge), bookings on the day they were made.
  const jobs = J.rows.map((j) => ({ ...j, at: local(j.created_at), paidAt: local(j.completed_at || j.cancelled_at || j.created_at) }));
  const first = [...people, ...jobs].reduce((m, x) => (x.at.day < m ? x.at.day : m), today);
  const end = to && to < today ? to : today, start = from || first;
  if (start > end) throw new HttpError(400, "The start date is after the end date");
  if (compareFrom && compareFrom > compareTo) throw new HttpError(400, "The comparison start date is after its end date");
  if (span(start, end) > 3700 || (compareFrom && span(compareFrom, compareTo) > 3700)) throw new HttpError(400, "That's too long a period");
  const cmpEnd = compareTo && compareTo > today ? today : compareTo;
  const sameLength = !!compareFrom && span(start, end) === span(compareFrom, cmpEnd);
  // Today isn't over: compare against the earlier period up to this same time of day.
  const partial = !!compareFrom && sameLength && end === today && cmpEnd < today;

  const lo = compareFrom && compareFrom < start ? compareFrom : start, hi = compareTo && cmpEnd > end ? cmpEnd : end;
  const E = await read("app_events", "id, created_at, day, name, anon_id, user_id, role, source", "id", (q) => q.gte("day", lo).lte("day", hi));
  const events = E.rows.map((e) => ({ ...e, time: local(e.created_at).time }));
  const { data: firstEvent } = await admin.from("app_events").select("day").order("day").limit(1);
  const visitsSince = firstEvent?.[0]?.day || null;

  const build = (a, b, cut) => {
    const inside = (d, t) => d >= a && d <= b && !(cut && d === b && t > cut);
    const n = span(a, b), unit = n <= 45 ? "day" : n <= 210 ? "week" : "month", buckets = [];
    if (unit === "month") for (let d = `${a.slice(0, 7)}-01`; d <= b; d = addDays(`${d.slice(0, 7)}-28`, 5).slice(0, 7) + "-01") buckets.push(d < a ? a : d);
    else for (let d = a; d <= b; d = addDays(d, unit === "week" ? 7 : 1)) buckets.push(d);
    const at = (d) => (unit === "month" ? buckets.findIndex((x) => x.slice(0, 7) === d.slice(0, 7)) : Math.floor((span(a, d) - 1) / (unit === "week" ? 7 : 1)));
    const series = buckets.map((d) => ({ day: d, visitors: new Set(), gross: 0, cut: 0, bookings: 0, completed: 0, customers: 0, drivers: 0, online: new Set() }));

    const paid = jobs.filter((j) => ["captured", "refunded"].includes(j.payment_status) && inside(j.paidAt.day, j.paidAt.time));
    const m = { gross: 0, tips: 0, driverPay: 0, refunds: 0, fees: 0 };
    for (const j of paid) {
      const g = num(j.price) - num(j.refunded_amount), d = num(j.driver_pay) - num(j.driver_clawback);
      m.gross += g; m.tips += num(j.tip); m.driverPay += d; m.refunds += num(j.refunded_amount); m.fees += fee(num(j.price)) + fee(num(j.tip));
      const s = series[at(j.paidAt.day)]; s.gross += g; s.cut += g - d;
    }
    const cutTotal = m.gross - m.driverPay;
    const booked = jobs.filter((j) => j.payment_status !== "pending" && inside(j.at.day, j.at.time));
    const done = jobs.filter((j) => j.status === "completed" && inside(j.paidAt.day, j.paidAt.time));
    for (const j of booked) series[at(j.at.day)].bookings += 1;
    for (const j of done) series[at(j.paidAt.day)].completed += 1;
    const signups = people.filter((p) => inside(p.at.day, p.at.time));
    for (const p of signups) series[at(p.at.day)][p.is_driver ? "drivers" : "customers"] += 1;
    const waits = booked.filter((j) => j.accepted_at && !j.scheduled_for).map((j) => (new Date(j.accepted_at) - new Date(j.created_at)) / 6e4).filter((x) => x >= 0).sort((x, y) => x - y);

    const steps = () => ({ visited: new Set(), started: new Set(), mapped: new Set(), signedUp: new Set(), booked: new Set(), completed: new Set() });
    const total = steps(), bySource = {}, money = {};
    const add = (step, id, s) => { total[step].add(id); (bySource[s || "(no link)"] ||= steps())[step].add(id); };
    const activeC = new Set(), activeD = new Set(), online = new Set();
    for (const e of events) {
      if (!inside(e.day, e.time)) continue;
      const id = e.user_id || e.anon_id;
      if (e.name === "visit") { add("visited", e.anon_id, e.source); series[at(e.day)].visitors.add(e.anon_id); }
      if (e.name === "map_start") add("started", e.anon_id, e.source);
      if (e.name === "map_done") add("mapped", e.anon_id, e.source);
      if (e.name === "active") (e.role === "driver" ? activeD : activeC).add(id);
      if (e.name === "online") { online.add(id); series[at(e.day)].online.add(id); }
    }
    const byId = new Map(people.map((p) => [p.id, p]));
    for (const p of signups) if (!p.is_driver) add("signedUp", p.id, p.ref_source);
    for (const j of booked) add("booked", j.customer_id, byId.get(j.customer_id)?.ref_source);
    for (const j of done) add("completed", j.customer_id, byId.get(j.customer_id)?.ref_source);
    for (const j of paid) { const s = byId.get(j.customer_id)?.ref_source || "(no link)"; money[s] = r2(num(money[s]) + num(j.price) - num(j.refunded_amount)); }
    const size = (s) => Object.fromEntries(Object.entries(s).map(([k, v]) => [k, v.size]));

    const group = (list, key, val) => { const o = {}; for (const j of list) { const k = key(j); if (!k) continue; (o[k] ||= { key: k, jobs: 0, total: 0 }); o[k].jobs += 1; o[k].total = r2(o[k].total + val(j)); } return Object.values(o).sort((x, y) => y.jobs - x.jobs || y.total - x.total); };
    const town = (j) => { const p = String(j.address || "").split(",").map((x) => x.trim()); return p.length > 1 ? p[1] : "Unknown"; };
    // How often customers came back: finished jobs up to the end of the period.
    const perCustomer = {}; for (const j of jobs) if (j.status === "completed" && (j.paidAt.day < b || inside(j.paidAt.day, j.paidAt.time))) perCustomer[j.customer_id] = (perCustomer[j.customer_id] || 0) + 1;
    const served = new Set(done.map((j) => j.customer_id));
    const hours = Array(24).fill(0); for (const j of booked) hours[j.at.hour] += 1;
    const real = (j) => !j.is_test && !testers.has(j.customer_id), upTo = (x) => x.day < b || inside(x.day, x.time);
    const st = (f) => booked.filter(f).length;
    return { from: a, to: b, days: n, unit,
      money: { gross: r2(m.gross), tips: r2(m.tips), driverPay: r2(m.driverPay), cut: r2(cutTotal), fees: r2(m.fees), profit: r2(cutTotal - m.fees), refunds: r2(m.refunds), jobs: paid.length, average: paid.length ? r2(m.gross / paid.length) : null },
      jobs: { booked: booked.length, done: done.length, bookedDone: st((j) => j.status === "completed"), canceled: st((j) => j.status === "cancelled"), expired: st((j) => j.status === "expired"), open: st((j) => ["requested", "scheduled", "accepted", "enroute", "plowing"].includes(j.status)),
        wait: waits.length ? Math.round(waits[Math.floor(waits.length / 2)]) : null },
      people: { customers: signups.filter((p) => !p.is_driver).length, drivers: signups.filter((p) => p.is_driver).length, served: served.size, repeat: [...served].filter((c) => perCustomer[c] > 1).length, activeCustomers: activeC.size, activeDrivers: activeD.size, onlineDrivers: online.size, workingDrivers: new Set(done.map((j) => j.driver_id).filter(Boolean)).size },
      prices: priceStats(done.filter(real), booked.filter(real)),
      customers: customerStats(people.filter((p) => !testers.has(p.id) && upTo(p.at)), jobs.filter((j) => real(j) && upTo(j.at)).map((j) => ({ ...j, settled: upTo(j.paidAt) }))),
      funnel: size(total), visitsTracked: !!visitsSince && b >= visitsSince, visitsPartly: !!visitsSince && a < visitsSince && b >= visitsSince,
      sources: Object.entries(bySource).map(([source, s]) => ({ source, ...size(s), gross: num(money[source]) })).sort((x, y) => y.visited - x.visited || y.booked - x.booked),
      towns: group(done, town, (j) => num(j.price)), kinds: group(done, (j) => j.job_type || "driveway", (j) => num(j.price)),
      topDrivers: group(done, (j) => j.driver_id, (j) => num(j.driver_pay) - num(j.driver_clawback) + num(j.tip)).slice(0, 10).map((x) => ({ ...x, name: byId.get(x.key)?.name || byId.get(x.key)?.email || "Deleted driver" })), hours,
      series: series.map((s) => ({ ...s, visitors: s.visitors.size, online: s.online.size, gross: r2(s.gross), cut: r2(s.cut) })) };
  };
  return { now: build(start, end, null), before: compareFrom ? build(compareFrom, cmpEnd, partial ? now.time : null) : null, first, today, visitsSince, partial, sameLength, capped: P.capped || J.capped || E.capped };
}
