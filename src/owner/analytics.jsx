// Analytics: any period, compared with any other.
import React, { useEffect, useMemo, useState } from "react";
import Icon from "../Icon.jsx";
import { money, plural, useLoad, useOwner, JOB_KIND, Btn, Seg, Section, Card, Row, Stat, Stats, Empty, Loaded, Sheet } from "./core.jsx";
import { TotalsPanel, useNav } from "./parts.jsx";

// ---------- days (always Duluth days, as YYYY-MM-DD) ----------
const DAY = 864e5, noon = (d) => new Date(`${d}T12:00:00Z`).getTime(), iso = (t) => new Date(t).toISOString().slice(0, 10);
export const todayCT = () => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Chicago", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
const add = (d, n) => iso(noon(d) + n * DAY), span = (a, b) => Math.round((noon(b) - noon(a)) / DAY) + 1;
const monthEnd = (d) => add(`${iso(noon(`${d.slice(0, 7)}-28`) + 5 * DAY).slice(0, 7)}-01`, -1);
const sameDay = (ym, dd) => { const last = monthEnd(`${ym}-01`); const x = `${ym}-${dd}`; return x > last ? last : x; };
const lastYear = (d) => sameDay(`${Number(d.slice(0, 4)) - 1}${d.slice(4, 7)}`, d.slice(8));
const valid = (d) => /^\d{4}-\d{2}-\d{2}$/.test(d || "") && !Number.isNaN(noon(d));
export const PRESETS = [["today", "Today"], ["yesterday", "Yesterday"], ["7", "Last 7 days"], ["14", "Last 14 days"], ["30", "Last 30 days"], ["90", "Last 90 days"], ["month", "This month"], ["lastmonth", "Last month"], ["winter", "This winter"], ["year", "This year"], ["all", "All time"], ["custom", "Pick dates"]];
const COMPARE = [["before", "The period before"], ["year", "Same dates last year"], ["custom", "Pick dates"], ["none", "Don't compare"]];
export function resolve(p, t = todayCT()) {
  let from, to = t, prev = null; const ym = t.slice(0, 7), lastYm = add(`${ym}-01`, -1).slice(0, 7);
  if (p.kind === "all") return { from: null, to: null, compareFrom: null, compareTo: null };
  if (p.kind === "custom") { from = p.from; to = p.to; }
  else if (p.kind === "today") from = t;
  else if (p.kind === "yesterday") from = to = add(t, -1);
  else if (p.kind === "month") { from = `${ym}-01`; prev = [`${lastYm}-01`, sameDay(lastYm, t.slice(8))]; }
  else if (p.kind === "lastmonth") { from = `${lastYm}-01`; to = monthEnd(from); const b = add(from, -1).slice(0, 7); prev = [`${b}-01`, monthEnd(`${b}-01`)]; }
  else if (p.kind === "winter") { const y = Number(t.slice(0, 4)), m = Number(t.slice(5, 7)); from = `${m >= 11 ? y : y - 1}-11-01`; const e = `${m >= 11 ? y + 1 : y}-04-30`; if (e < t) to = e; prev = [lastYear(from), lastYear(to)]; }
  else if (p.kind === "year") { from = `${t.slice(0, 4)}-01-01`; prev = [lastYear(from), lastYear(to)]; }
  else from = add(t, 1 - Number(p.kind));
  if (p.cmp === "none") return { from, to, compareFrom: null, compareTo: null };
  if (p.cmp === "custom") return { from, to, compareFrom: p.cFrom, compareTo: p.cTo };
  if (p.cmp === "year") return { from, to, compareFrom: lastYear(from), compareTo: lastYear(to) };
  if (!prev) { const n = span(from, to); prev = [add(from, -n), add(from, -1)]; }
  return { from, to, compareFrom: prev[0], compareTo: prev[1] };
}
const d1 = (d, y) => new Date(noon(d)).toLocaleDateString(undefined, { month: "short", day: "numeric", timeZone: "UTC", ...(y ? { year: "numeric" } : {}) });
export const range = (a, b) => { const y = a.slice(0, 4) !== b.slice(0, 4) || b.slice(0, 4) !== todayCT().slice(0, 4); return a === b ? d1(a, y) : `${d1(a, y)} to ${d1(b, y)}`; };

const KEY = "drift.owner.period", START = { kind: "7", cmp: "before" };
const okPeriod = (p) => p && PRESETS.some(([k]) => k === p.kind) && COMPARE.some(([k]) => k === p.cmp) && (p.kind !== "custom" || (valid(p.from) && valid(p.to) && p.from <= p.to)) && (p.cmp !== "custom" || (valid(p.cFrom) && valid(p.cTo) && p.cFrom <= p.cTo));
let period = (() => { try { const p = JSON.parse(localStorage.getItem(KEY)); return okPeriod(p) ? p : START; } catch { return START; } })();
const subs = new Set();
function usePeriod() {
  const [p, set] = useState(period); useEffect(() => { subs.add(set); set(period); return () => { subs.delete(set); }; }, []);
  return [p, (n) => { period = n; try { localStorage.setItem(KEY, JSON.stringify(n)); } catch { /* private mode */ } subs.forEach((f) => f(n)); }];
}

const Dates = ({ a, b, onA, onB, max, label }) => <div className="o-dates" role="group" aria-label={label}><label className="o-label">First day<input className="o-in" type="date" value={a || ""} max={max} onChange={(e) => onA(e.target.value)} /></label><label className="o-label">Last day<input className="o-in" type="date" value={b || ""} max={max} onChange={(e) => onB(e.target.value)} /></label></div>;
const Choices = ({ value, onChange, options, label }) => <div className="o-choices" role="group" aria-label={label}>{options.map(([k, l]) => <button type="button" key={k} aria-pressed={value === k} onClick={() => onChange(k)}>{l}</button>)}</div>;
function PeriodSheet({ value, onSave, onClose }) {
  const t = todayCT(), [p, setP] = useState(() => { const r = resolve(value); return { from: r.from || add(t, -6), to: r.to || t, cFrom: r.compareFrom || add(t, -13), cTo: r.compareTo || add(t, -7), ...value }; }), up = (x) => setP((o) => ({ ...o, ...x }));
  const err = p.kind === "custom" && !(valid(p.from) && valid(p.to)) ? "Pick both dates." : p.kind === "custom" && p.from > p.to ? "The first day needs to be before the last day." : p.kind === "custom" && p.from > t ? "Those days haven't happened yet."
    : p.kind !== "all" && p.cmp === "custom" && !(valid(p.cFrom) && valid(p.cTo)) ? "Pick both dates to compare with." : p.kind !== "all" && p.cmp === "custom" && p.cFrom > p.cTo ? "For the comparison, the first day needs to be before the last day." : p.kind !== "all" && p.cmp === "custom" && p.cFrom > t ? "Those comparison days haven't happened yet." : null;
  const r = err ? null : resolve(p);
  return <Sheet title="Choose a period" onClose={onClose}><Choices label="Period" value={p.kind} onChange={(kind) => up({ kind })} options={PRESETS} />
    {p.kind === "custom" && <Dates label="Your dates" a={p.from} b={p.to} max={t} onA={(from) => up({ from })} onB={(to) => up({ to })} />}
    {p.kind === "all" ? <p className="o-note" style={{ marginTop: 18 }}>All time goes back to your first sign-up, so there's nothing earlier to compare it with.</p> : <><h3>Compare with</h3><Choices label="Compare with" value={p.cmp} onChange={(cmp) => up({ cmp })} options={COMPARE} />{p.cmp === "custom" && <Dates label="Comparison dates" a={p.cFrom} b={p.cTo} max={t} onA={(cFrom) => up({ cFrom })} onB={(cTo) => up({ cTo })} />}</>}
    <p className={err ? "o-err" : "o-note"} role="status" style={{ margin: "16px 0 0" }}>{err || (r.from ? `${range(r.from, r.to)}${r.compareFrom ? `, compared with ${range(r.compareFrom, r.compareTo)}` : ""}` : "Everything since you started")}</p>
    <div className="o-actions"><Btn kind="main" disabled={!!err} onClick={() => { onSave(p); onClose(); }}>Show it</Btn></div></Sheet>;
}
export function PeriodBar() {
  const [p, set] = usePeriod(), [open, setOpen] = useState(false), quick = ["7", "30", "winter", "all"], r = resolve(p);
  return <div className="o-period"><Seg label="Period" value={p.kind} onChange={(kind) => set({ ...p, kind })} options={[["7", "7 days"], ["30", "30 days"], ["winter", "This winter"], ["all", "All time"], ...(quick.includes(p.kind) ? [] : [[p.kind, p.kind === "custom" ? range(p.from, p.to) : PRESETS.find(([k]) => k === p.kind)[1]]])]} />
    <button type="button" className="o-pick" onClick={() => setOpen(true)}><Icon name="calendar" s={18} /><span><b>{r.from ? range(r.from, r.to) : "Everything since you started"}</b><small>{r.compareFrom ? `Compared with ${range(r.compareFrom, r.compareTo)}` : r.from ? "Not compared with anything" : "First sign-up to today"}</small></span><em>Change</em></button>
    {open && <PeriodSheet value={p} onSave={set} onClose={() => setOpen(false)} />}</div>;
}
export function useAnalytics() { const [p] = usePeriod(), r = resolve(p); return useLoad("analytics", Object.fromEntries(Object.entries(r).filter(([, v]) => v))); }

// ---------- numbers with their change ----------
export function change(now, before) {
  if (before == null || now == null) return null; if (now === before) return { txt: "Same", dir: 0 };
  if (!before) return { txt: "Up from 0", dir: 1 }; const pc = Math.round(((now - before) / Math.abs(before)) * 100);
  return { txt: Math.abs(pc) < 1 ? (now > before ? "Up slightly" : "Down slightly") : `${pc > 0 ? "Up" : "Down"} ${Math.abs(pc).toLocaleString()}%`, dir: now > before ? 1 : -1 };
}
// good: 1 when more is better, -1 when less is better, 0 when it's neither
function Num({ label, now, before, fmt = (v) => v, note, good = 1, points }) {
  // A percentage moves in points: 64% to 45% is down 19 points, not down 30%.
  const df = points && now != null && before != null ? now - before : null, c = df != null ? { txt: df ? `${df > 0 ? "Up" : "Down"} ${plural(Math.abs(df), "point")}` : "Same", dir: Math.sign(df) } : change(now, before), small = !points && before && Math.abs((now - before) / before) < 0.05, tone = !c || !c.dir || !good || small ? "" : c.dir === good ? "good" : "bad";
  return <Stat label={label} value={now == null ? "—" : fmt(now)} sub={<>{c && <span className={`o-chg ${tone}`}>{c.txt}{c.txt !== "Up from 0" && ` · was ${fmt(before)}`}</span>}{note && <span style={{ display: "block" }}>{note}</span>}</>} />;
}
const pct = (a, b) => (b ? Math.round((a / b) * 100) : null), pf = (v) => `${v}%`, mins = (v) => (v < 60 ? `${v} min` : `${Math.floor(v / 60)} hr${v % 60 ? ` ${v % 60} min` : ""}`);
const G = (x, f) => (x ? f(x) : null);

function Trend({ title, now, before, field, fmt = (v) => v }) {
  const [on, setOn] = useState(null); useEffect(() => setOn(null), [now, before]);
  const a = now.series, b = before?.series || [], n = Math.max(a.length, b.length), max = Math.max(1, ...a.map((x) => x[field]), ...b.map((x) => x[field])), sum = (l) => l.reduce((t, x) => t + x[field], 0), shown = on == null ? null : a[on];
  const lab = (s) => (now.unit === "month" ? new Date(noon(s.day)).toLocaleDateString(undefined, { month: "short", year: "numeric", timeZone: "UTC" }) : now.unit === "week" ? `Week of ${d1(s.day)}` : d1(s.day)), unitB = before?.unit === now.unit;
  const old = on == null ? null : b[on];
  return <Card><div className="o-statl">{title}</div><strong className="o-big">{fmt(shown ? shown[field] : sum(a))}</strong><small style={{ color: "var(--mid)", display: "block", minHeight: "1.45em" }}>{shown ? <>{lab(shown)}{old && unitB ? ` · ${fmt(old[field])} on ${d1(old.day)}` : ""}</> : before ? `Was ${fmt(sum(b))}` : `Total by ${now.unit}`}</small>
    <div className="o-bars">{Array.from({ length: n }, (_, i) => { const x = a[i], y = unitB ? b[i] : null; return x ? <button type="button" key={i} className={on != null && on !== i ? "dim" : ""} aria-pressed={on === i} aria-label={`${lab(x)}: ${fmt(x[field])}${y ? `, compared with ${fmt(y[field])}` : ""}`} onClick={() => setOn(on === i ? null : i)}>{y && <u style={{ height: y[field] > 0 ? `${Math.max(3, (y[field] / max) * 100)}%` : 0 }} />}<i style={{ height: x[field] > 0 ? `${Math.max(3, (x[field] / max) * 100)}%` : 0 }} /></button> : null; })}</div>
    <div className="o-axis"><span>{d1(a[0].day)}</span><span>{now.to === todayCT() ? "Today" : d1(now.to)}</span></div></Card>;
}
const Note = ({ d }) => { const b = d.before, out = [];
  if (d.partial) out.push("Today isn't over yet, so the earlier period is counted up to this same time of day.");
  if (b && !d.sameLength) out.push(`These periods aren't the same length: ${plural(d.now.days, "day")} against ${plural(b.days, "day")}.`);
  if (d.capped) out.push("This period is so big that some rows were left out."); return out.length ? <p className="o-note" style={{ margin: 0 }}>{out.join(" ")}</p> : null; };
const VisitNote = ({ d }) => { const s = d.visitsSince, x = d.now, b = d.before; if (!s) return <p className="o-note" style={{ margin: 0 }}>No visits have been recorded yet.</p>;
  return x.from < s || (b && b.from < s) ? <p className="o-note" style={{ margin: 0 }}>Visitor counting started {d1(s, true)}, so there's nothing before that.</p> : null; };

export function MoneyNumbers({ d }) { const a = d.now.money, b = d.before?.money, g = (k) => (b ? b[k] : null); return <Stats><Num label="You made (est.)" now={a.profit} before={g("profit")} fmt={money} note="DRIFT's cut minus card fees" /><Num label="Customers paid" now={a.gross} before={g("gross")} fmt={money} note={`${plural(a.jobs, "charged job")}, after refunds, before tips`} /><Num label="DRIFT's cut" now={a.cut} before={g("cut")} fmt={money} /><Num label="Drivers' share" now={a.driverPay} before={g("driverPay")} fmt={money} note="Tips are extra" /><Num label="Average job" now={a.average} before={g("average")} fmt={money} /><Num label="Tips to drivers" now={a.tips} before={g("tips")} fmt={money} /><Num label="Card fees (est.)" now={a.fees} before={g("fees")} fmt={money} good={0} note="2.9% + 30¢ a charge" /><Num label="Refunds" now={a.refunds} before={g("refunds")} fmt={money} good={-1} /></Stats>; }
function StripeNow() { const o = useOwner(), b = o.summary.data?.stripeBalance; return b ? <Card className="list"><Row icon="card" title={`In Stripe now${b.livemode ? "" : " (test mode)"}`} sub={`${money(b.pending)} still clearing`} right={money(b.available)} /></Card> : null; }
export function EarningsPanel() { const r = useAnalytics(); return <div className="o-page" style={{ gap: 12 }}><PeriodBar /><Loaded r={r} what="earnings">{(d) => <><MoneyNumbers d={d} /><Note d={d} /></>}</Loaded><StripeNow /></div>; }

const STEPS = [["visited", "Visited"], ["started", "Started mapping"], ["mapped", "Finished mapping"], ["signedUp", "Made an account"], ["booked", "Booked a plow"], ["completed", "Got plowed"]];
const Mini = ({ rows }) => <div className="o-mini">{rows.map(([l, v]) => <div key={l}><b>{v}</b>{l}</div>)}</div>;
const Ranked = ({ list, name, sub, empty }) => { const top = Math.max(1, ...list.map((x) => x.jobs)); return <Card>{list.length ? list.map((x) => <div key={x.key} style={{ padding: "9px 0" }}><div className="o-rank"><b>{name(x)}</b><span>{sub(x)}</span></div><div className="o-meter"><i style={{ width: `${(x.jobs / top) * 100}%` }} /></div></div>) : <Empty>{empty}</Empty>}</Card>; };
const hr = (h) => (h % 12 || 12) + (h < 12 ? " AM" : " PM");

const TABS = [["overview", "Overview"], ["customers", "Customers"], ["jobs", "Jobs"], ["visitors", "Visitors"], ["drivers", "Drivers"], ["totals", "Totals now"]];
export function AnalyticsPanel({ start }) {
  const r = useAnalytics(), [tab, setTab] = useState(TABS.some(([k]) => k === start) ? start : "overview");
  return <div className="o-page" style={{ gap: 14 }}><Seg label="Analytics" value={tab} onChange={setTab} options={TABS} />{tab === "totals" ? <><p className="o-note" style={{ margin: 0 }}>Everything on DRIFT as of right now.</p><TotalsPanel /></> : <><PeriodBar /><Loaded r={r} what="analytics">{(d) => <div className="o-page" style={{ gap: 14 }}><Note d={d} />{tab === "overview" ? <Overview d={d} /> : tab === "customers" ? <Customers d={d} /> : tab === "jobs" ? <Jobs d={d} /> : tab === "visitors" ? <Visitors d={d} /> : <Drivers d={d} />}</div>}</Loaded></>}</div>;
}
function Overview({ d }) { const a = d.now, b = d.before; return <><Section title="Money"><MoneyNumbers d={d} /></Section>
  <Section title="Growth"><Stats><Num label="Jobs done" now={a.jobs.done} before={G(b, (x) => x.jobs.done)} /><Num label="Bookings" now={a.jobs.booked} before={G(b, (x) => x.jobs.booked)} /><Num label="New customers" now={a.people.customers} before={G(b, (x) => x.people.customers)} /><Num label="New drivers" now={a.people.drivers} before={G(b, (x) => x.people.drivers)} /></Stats></Section>
  <Section title="Over time" note={b ? "Solid bars are this period. Faint bars are the one you're comparing with. Tap a bar for the number." : "Tap a bar for the number."}><div className="o-grid"><Trend title="Customers paid" now={a} before={b} field="gross" fmt={money} /><Trend title="Jobs done" now={a} before={b} field="completed" /><Trend title="Bookings" now={a} before={b} field="bookings" /><Trend title="New customers" now={a} before={b} field="customers" /></div></Section></>; }
function Jobs({ d }) { const a = d.now, b = d.before, rate = (x) => pct(x.jobs.bookedDone, x.jobs.booked - x.jobs.open), busiest = Math.max(...a.hours); return <><Section title="Of everyone who booked"><Stats><Num label="Got plowed" now={rate(a)} before={G(b, rate)} fmt={pf} points note={`${a.jobs.bookedDone} of ${plural(a.jobs.booked - a.jobs.open, "finished booking")}`} /><Num label="Canceled" now={a.jobs.canceled} before={G(b, (x) => x.jobs.canceled)} good={-1} /><Num label="Expired, no driver" now={a.jobs.expired} before={G(b, (x) => x.jobs.expired)} good={-1} /><Num label="Still open" now={a.jobs.open} /><Num label="Usual wait for a driver" now={a.jobs.wait} before={G(b, (x) => x.jobs.wait)} fmt={mins} good={-1} note="Plow-now jobs that got one" /></Stats></Section>
  <Section title="Customers coming back"><Stats><Num label="Customers plowed" now={a.people.served} before={G(b, (x) => x.people.served)} /><Num label="Had a plow before" now={a.people.repeat} before={G(b, (x) => x.people.repeat)} note="Two or more jobs so far" /></Stats></Section>
  <Section title="Where the jobs are"><Ranked list={a.towns} name={(x) => x.key} sub={(x) => `${plural(x.jobs, "job")} · ${money(x.total)}`} empty="No finished jobs in this period." /></Section>
  <Section title="Kinds of jobs"><Ranked list={a.kinds} name={(x) => JOB_KIND[x.key] || x.key} sub={(x) => `${plural(x.jobs, "job")} · ${money(x.total)}`} empty="No finished jobs in this period." /></Section>
  <Section title="When people book"><Card>{busiest ? <><div className="o-statl">Busiest hour</div><strong className="o-big">{hr(a.hours.indexOf(busiest))}</strong><div className="o-bars" role="img" aria-label={`Bookings by hour, busiest at ${hr(a.hours.indexOf(busiest))}`}>{a.hours.map((v, i) => <span key={i}><i style={{ height: v ? `${Math.max(4, (v / busiest) * 100)}%` : 0 }} /></span>)}</div><div className="o-axis"><span>12 AM</span><span>Noon</span><span>11 PM</span></div></> : <Empty>No bookings in this period.</Empty>}</Card></Section></>; }
function Visitors({ d }) { const a = d.now, b = d.before, f = a.funnel, top = Math.max(1, ...STEPS.map(([k]) => f[k])); const vb = b && b.visitsTracked && !b.visitsPartly ? b : null; return <><VisitNote d={d} /><Stats><Num label="Visitors" now={f.visited} before={G(vb, (x) => x.funnel.visited)} note="Different phones" /><Num label="Active customers" now={a.people.activeCustomers} before={G(vb, (x) => x.people.activeCustomers)} note="Opened it signed in" /><Num label="Active drivers" now={a.people.activeDrivers} before={G(vb, (x) => x.people.activeDrivers)} /></Stats>
  <Trend title="Visits, counted once a day per phone" now={a} before={vb} field="visitors" />
  <Section title="Booking steps" note="The first three count phones. The last three count customer accounts."><Card>{STEPS.map(([k, l], i) => <div key={k} style={{ padding: "10px 0" }}><div className="o-rank"><span style={{ color: "var(--ink)" }}>{l}</span><span><b>{f[k]}</b>{i > 0 && f[STEPS[i - 1][0]] > 0 && ` · ${pct(f[k], f[STEPS[i - 1][0]])}% of the step before`}{b && (i > 2 || vb) && ` · was ${b.funnel[k]}`}</span></div><div className="o-meter"><i style={{ width: `${(f[k] / top) * 100}%` }} /></div></div>)}</Card></Section>
  <Section title="By link">{a.sources.length ? <div className="o-grid">{a.sources.map((s) => <Card key={s.source}><div className="o-rank"><b>{s.source}</b><span>{money(s.gross)} paid</span></div><Mini rows={[["Visited", s.visited], ["Started map", s.started], ["Mapped", s.mapped], ["Accounts", s.signedUp], ["Booked", s.booked], ["Plowed", s.completed]]} /></Card>)}</div> : <Card><Empty>Nothing in this period.</Empty></Card>}</Section></>; }
function Drivers({ d }) { const a = d.now, b = d.before, vb = b && b.visitsTracked && !b.visitsPartly ? b : null; return <><Stats><Num label="Drivers who did a job" now={a.people.workingDrivers} before={G(b, (x) => x.people.workingDrivers)} /><Num label="Drivers who went online" now={a.people.onlineDrivers} before={G(vb, (x) => x.people.onlineDrivers)} /><Num label="New drivers" now={a.people.drivers} before={G(b, (x) => x.people.drivers)} /><Num label="Average pay per job" now={a.jobs.done && a.money.jobs ? a.money.driverPay / a.money.jobs : null} before={G(b, (x) => (x.money.jobs ? x.money.driverPay / x.money.jobs : null))} fmt={money} note="Before tips" /></Stats>
  <Section title="Who did the work"><Ranked list={a.topDrivers} name={(x) => x.name} sub={(x) => `${plural(x.jobs, "job")} · ${money(x.total)} earned`} empty="No finished jobs in this period." /></Section><div className="o-grid"><Trend title="Drivers online, by day" now={a} before={vb} field="online" /><Trend title="New drivers" now={a} before={b} field="drivers" /></div></>; }

// ---------- customers: suggested price against what they paid, and who comes back ----------
const few = (n) => n > 0 && n < 10 && <p className="o-note" style={{ margin: "10px 0 0" }}>Only {plural(n, "job")} so far, so one booking can swing this a lot.</p>;
// Two dots on one line: DRIFT's suggested price and what people paid.
function PriceLine({ p }) {
  const lo = Math.min(p.suggested, p.paid), hi = Math.max(p.suggested, p.paid), pad = Math.max(10, (hi - lo) * 0.6), x = (v) => ((v - lo + pad) / (hi - lo + pad * 2)) * 100, diff = Math.round((p.paid - p.suggested) * 100) / 100, pc = Math.abs(Math.round((diff / p.suggested) * 100));
  return <Card><div className="c-two"><div><span className="o-statl"><i className="c-dot hollow" />Suggested</span><strong className="o-big">{money(p.suggested)}</strong></div><div><span className="o-statl"><i className="c-dot" />They paid</span><strong className="o-big">{money(p.paid)}</strong></div></div>
    <div className="c-line" role="img" aria-label={`Suggested ${money(p.suggested)}, paid ${money(p.paid)}`}><u style={{ left: `${x(lo)}%`, width: `${x(hi) - x(lo)}%` }} /><i className="c-dot hollow" style={{ left: `${x(p.suggested)}%` }} /><i className="c-dot" style={{ left: `${x(p.paid)}%` }} /></div>
    <b>{diff ? `${money(Math.abs(diff))} ${diff < 0 ? "under" : "over"} the suggested price${pc ? ` (${pc}%)` : ""}` : "Right at the suggested price"}</b>{few(p.jobs)}</Card>;
}
// Drag a price, see how bookings at or above it did next to the ones below it.
function PriceSlider({ p }) {
  const [at, setAt] = useState(100), half = (l) => { const w = l.map((x) => x.wait).filter((x) => x != null).sort((a, b) => a - b); return { n: l.length, done: l.filter((x) => x.done).length, wait: w.length ? w[Math.floor(w.length / 2)] : null }; };
  const up = half(p.points.filter((x) => x.p >= at)), down = half(p.points.filter((x) => x.p < at));
  const Side = ({ title, v }) => <div><span className="o-statl">{title}</span><strong className="o-big">{v.n ? `${pct(v.done, v.n)}%` : "—"}</strong><small>{v.n ? <>got plowed<br />{v.done} of {plural(v.n, "booking")}<br />{v.wait == null ? "No wait times" : `Usual wait ${mins(v.wait)}`}</> : "No bookings here"}</small></div>;
  return <Card><label className="c-slide"><b>{at === 100 ? "The suggested price" : `${Math.abs(at - 100)}% ${at < 100 ? "under" : "over"} suggested`}</b>{p.suggested != null && <span>About {money(Math.round((p.suggested * at) / 100))} on an average job</span>}
    <input type="range" min="50" max="150" step="5" value={at} onChange={(e) => setAt(Number(e.target.value))} aria-valuetext={`${at}% of the suggested price`} /></label>
    <div className="o-axis" aria-hidden="true"><span>Half</span><span>Suggested</span><span>1.5 times</span></div>
    <div className="c-two" style={{ marginTop: 16 }}><Side title="This price or more" v={up} /><Side title="Below it" v={down} /></div>{few(p.points.length)}</Card>;
}
const Split = ({ rows, unit }) => { const t = rows.reduce((s, [, v]) => s + v, 0); return <Card>{rows.map(([l, v]) => <div key={l} style={{ padding: "9px 0" }}><div className="o-rank"><b>{l}</b><span>{plural(v, unit)}{t ? ` · ${pct(v, t)}%` : ""}</span></div><div className="o-meter"><i style={{ width: `${t ? (v / t) * 100 : 0}%` }} /></div></div>)}</Card>; };
function Customers({ d }) {
  const nav = useNav(), a = d.now, b = d.before, p = a.prices, c = a.customers, share = (x) => pct(x.prices.same + x.prices.above, x.prices.jobs), back = (x) => pct(x.customers.two + x.customers.more, x.customers.served);
  return <><CustomerStyles />
    <Section title="Suggested price and what they paid" note="Average finished plow, with the call-out and booking fees. Add-ons and discounts are left out.">{p.jobs ? <PriceLine p={p} /> : <Card><Empty>No finished plows with a saved price in this period.</Empty></Card>}
      {p.missing > 0 && <p className="o-note" style={{ margin: "8px 0 0" }}>{plural(p.missing, "job")} left out: no suggested price was saved.</p>}</Section>
    {p.jobs > 0 && <><Section title="What they did with the price"><Split unit="job" rows={[["Paid less", p.below], ["Paid the suggested price", p.same], ["Paid more", p.above]]} /></Section>
      <Stats><Num label="Paid suggested or more" now={share(a)} before={G(b, share)} fmt={pf} points /><Num label="Average they paid" now={p.paid} before={G(b, (x) => x.prices.paid)} fmt={money} /><Num label="Raised while waiting" now={p.raised} before={G(b, (x) => x.prices.raised)} good={0} note={p.raised ? `By ${money(p.raisedBy)} on average` : null} /><Num label="Used a discount" now={p.discounted} before={G(b, (x) => x.prices.discounted)} good={0} note={p.discounted ? `${money(p.discount)} off on average` : null} /></Stats></>}
    {p.points.length > 0 && <Section title="Does paying more get you plowed?" note="Drag to a price. Counts every plow booking that's over, including canceled and expired ones."><PriceSlider p={p} /></Section>}
    {p.sizes.length > 0 && <Section title="By driveway size"><Card>{p.sizes.map((s) => <div key={s.label} style={{ padding: "9px 0" }}><div className="o-rank"><b>{s.label}</b><span>{plural(s.jobs, "job")}</span></div><div className="o-rank"><span style={{ color: "var(--mid)", fontSize: 14 }}>Suggested {money(s.suggested)}</span><span><b>Paid {money(s.paid)}</b></span></div></div>)}</Card></Section>}
    <Section title="Your customers so far" note={`Everyone up to ${d1(a.to)}, not just this period.`}><Stats><Num label="Spent per customer" now={c.spent} before={G(b, (x) => x.customers.spent)} fmt={money} note="Plowed at least once, after refunds" /><Num label="Came back" now={back(a)} before={G(b, back)} fmt={pf} points note={`${c.two + c.more} of ${plural(c.served, "customer")}`} /><Num label="Jobs per customer" now={c.jobsEach} before={G(b, (x) => x.customers.jobsEach)} /><Num label="Sign-up to first booking" now={c.daysToBook} before={G(b, (x) => x.customers.daysToBook)} fmt={(v) => (v < 1 ? "Same day" : plural(v, "day"))} good={0} note="The usual customer" /></Stats></Section>
    <Section title="How far they've gotten"><Split unit="customer" rows={[["Never booked", c.never], ["Booked, never plowed", c.tried], ["Plowed once", c.one], ["Plowed twice", c.two], ["Plowed 3 or more times", c.more]]} /></Section>
    <Section title="Biggest customers"><Card className="list">{c.top.length ? c.top.map((x) => <Row key={x.id} title={x.name} sub={`${plural(x.jobs, "job")} done`} right={money(x.spent)} onClick={() => nav.open("customer", { id: x.id, name: x.name })} />) : <Empty>Nobody has paid yet.</Empty>}</Card></Section>
    <p className="o-note" style={{ margin: 0 }}>Your test accounts aren't counted on this page.</p></>;
}
const CustomerStyles = () => <style>{`
.c-two{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:14px}.c-two small{color:var(--mid);font-size:13px;line-height:1.45;display:block;margin-top:4px}
.c-dot{display:inline-block;width:14px;height:14px;border-radius:99px;background:var(--main);border:3px solid var(--main);vertical-align:-2px;margin-right:7px}.c-dot.hollow{background:var(--card)}
.c-line{position:relative;height:6px;border-radius:9px;background:color-mix(in srgb,var(--mid) 16%,transparent);margin:24px 8px 20px}.c-line u{position:absolute;top:0;height:6px;background:color-mix(in srgb,var(--main) 45%,transparent)}.c-line .c-dot{position:absolute;top:50%;width:20px;height:20px;margin:-10px 0 0 -10px}
.c-slide b{display:block;font-size:17px}.c-slide span{display:block;color:var(--mid);font-size:14px;min-height:1.45em}.c-slide input{display:block;width:100%;height:44px;margin:4px 0 0;accent-color:var(--main);cursor:pointer}
`}</style>;
