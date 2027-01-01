// Owner dashboard: data, wording and building blocks shared by every layout.
// All data comes from the same /api/admin actions as before; nothing here talks to
// the database directly, and the server still checks the owner list on every call.
import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { C, FD, FB } from "../theme.js";
import Icon from "../Icon.jsx";
import { authedFetch } from "../lib/payments.js";

export async function api(action, body) {
  const res = await authedFetch(`/api/admin?action=${action}`, body
    ? { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) } : {});
  let data = {};
  try { data = await res.json(); } catch { /* empty */ }
  if (!res.ok) { const e = new Error(data.error || `Request failed (${res.status})`); e.status = res.status; throw e; }
  return data;
}

// ---------- formatting ----------
const n0 = (v) => Number(v || 0);
export const money = (v) => { const n = Math.round(n0(v) * 100) / 100; const dec = Number.isInteger(n) ? 0 : 2;
  return `${n < 0 ? "-" : ""}$${Math.abs(n).toLocaleString(undefined, { minimumFractionDigits: dec, maximumFractionDigits: dec })}`; };
export const when = (d) => {
  if (!d) return "—";
  const t = new Date(d), today = new Date(), tm = t.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
  const diff = Math.round((new Date(t).setHours(0, 0, 0, 0) - new Date(today).setHours(0, 0, 0, 0)) / 864e5);
  const dayName = diff === 0 ? "Today" : diff === 1 ? "Tomorrow" : diff === -1 ? "Yesterday" : t.toLocaleDateString(undefined, { month: "short", day: "numeric" });
  return `${dayName}, ${tm}`;
};
export const day = (d) => (d ? new Date(d).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" }) : "—");
export const minsSince = (t) => (t ? Math.max(0, Math.round((Date.now() - new Date(t).getTime()) / 60000)) : 0);
export const ago = (t) => { if (!t) return ""; const m = minsSince(t); return m < 60 ? `${m} min` : m < 1440 ? `${Math.floor(m / 60)} hr${m % 60 ? ` ${m % 60} min` : ""}` : `${Math.floor(m / 1440)} day${m >= 2880 ? "s" : ""}`; };
// Phone numbers as links the phone understands; null if it isn't a real number.
export const digits = (p) => { const d = String(p || "").replace(/[^0-9]/g, ""); return d.length === 10 ? `+1${d}` : d.length === 11 && d[0] === "1" ? `+${d}` : null; };
export const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
export const street = (a) => (a ? a.split(",")[0].trim() : "No address");

// ---------- plain words for database values ----------
export const JOB_KIND = { driveway: "Driveway plow", sidewalk: "Shoveling", digout: "Car dig-out", salt: "Salting", jumpstart: "Jump start" };
// The whole job in words, add-ons included: "Driveway plow + shoveling + salt".
export const jobWords = (j, none = "Job") => `${JOB_KIND[j.kind] || none}${j.addOns || ""}`;
export const PAYMENT = { pending: ["Card not entered", "warn"], authorized: ["Card held", "info"], captured: ["Paid", "good"], canceled: ["Hold released"], failed: ["Charge failed", "bad"],
  refunded: ["Refunded"], disputed: ["Disputed", "bad"], not_required: ["No card needed"] };
export const PAYOUT = { owed: ["Not paid yet", "warn"], held: ["On hold", "bad"], paid: ["Paid", "good"], none: ["—"] };
export const METHOD = { venmo: "Venmo", cashapp: "Cash App", applepay: "Apple Cash", paypal: "PayPal", bank: "Bank" };
export const DOC = { approved: ["Approved", "good"], pending: ["Needs review", "warn"], rejected: ["Rejected", "bad"], missing: ["Not uploaded"] };
export const ISSUE = { blocked: "Something in the way", no_access: "Can't get to the property", damage: "Damage", unsafe: "Safety issue", other: "Other problem",
  missed: "Spots were missed", piles: "Snow piled in the wrong spot", not_done: "Customer says it wasn't plowed" };
const words = (map, k) => map[k] || [k ? String(k).replace(/_/g, " ") : "—"];

const ACTIVE = ["accepted", "enroute", "plowing"];
export const CAN_CANCEL = ["requested", "scheduled", ...ACTIVE];
export function stageOf(j) {
  if (["requested", "scheduled"].includes(j.status) && ["pending", "failed"].includes(j.payment)) return "unfinished";
  if (j.status === "requested") return "waiting";
  if (j.status === "scheduled") return "scheduled";
  if (ACTIVE.includes(j.status)) return "active";
  if (j.status === "completed") return "done";
  return "canceled";
}
export function statusOf(j) {
  const s = stageOf(j);
  if (s === "unfinished") return ["Checkout not finished"];
  if (s === "waiting") return ["Waiting for a driver", "warn"];
  if (s === "scheduled") return j.checkedIn ? ["Driver checked in", "good"] : j.driver ? ["Scheduled", "info"] : ["Scheduled, no driver", "warn"];
  if (s === "active") return [j.status === "plowing" ? "Plowing now" : "Driver on the way", "good"];
  if (s === "done") return ["Done", "good"];
  return [j.status === "expired" ? "Expired" : "Canceled"];
}
export const canRefund = (j) => ["captured", "refunded"].includes(j.payment) && n0(j.price) - n0(j.refunded) >= 1;
export const payoutSetUp = (d) => !!(d.company?.role === "driver" || d.payouts_ready || (d.payout_method && d.payout_method !== "bank" && d.payout_handle));

// ---------- loading ----------
// Keeps the last good answer on screen if a refresh fails, and ignores answers that arrive out of order.
export function useLoad(action, body, everyMs) {
  const [s, setS] = useState({ data: null, error: null, busy: true });
  const seq = useRef(0), alive = useRef(true), key = JSON.stringify(body || null);
  const reload = useCallback(async () => {
    const my = ++seq.current;
    setS((x) => ({ ...x, busy: true }));
    try { const data = await api(action, key === "null" ? undefined : JSON.parse(key)); if (alive.current && my === seq.current) setS({ data, error: null, busy: false }); }
    catch (e) { if (alive.current && my === seq.current) setS((x) => ({ ...x, error: e.message, busy: false })); }
  }, [action, key]);
  useEffect(() => { alive.current = true; setS({ data: null, error: null, busy: true }); reload(); return () => { alive.current = false; }; }, [reload]);
  useEffect(() => {
    if (!everyMs) return;
    const iv = setInterval(() => { if (!document.hidden) reload(); }, everyMs);
    const back = () => { if (!document.hidden) reload(); };
    document.addEventListener("visibilitychange", back);
    return () => { clearInterval(iv); document.removeEventListener("visibilitychange", back); };
  }, [reload, everyMs]);
  return { ...s, reload };
}

const Ctx = createContext(null);
export const useOwner = () => useContext(Ctx);
const addrKey = (a) => street(a).toLowerCase().replace(/[^a-z0-9]/g, "");

export function OwnerProvider({ children }) {
  const live = useLoad("live", null, 20000);
  const scheduled = useLoad("scheduled", null, 20000);
  const jobsR = useLoad("jobs", null, 60000);
  const issues = useLoad("issues", null, 60000);
  const watch = useLoad("watch", null, 180000);
  const payouts = useLoad("manual-payouts", null, 180000);
  const drivers = useLoad("drivers", null, 180000);
  const companies = useLoad("companies", null, 180000);
  const summary = useLoad("summary", null, 180000);
  const customers = useLoad("customers", null, 300000);
  const [patches, setPatches] = useState({});    // what you just changed, until the server list catches up
  const patchJob = (id, p) => setPatches((x) => ({ ...x, [id]: { ...(x[id] || {}), ...p } }));

  // A job appeared, moved or got a driver on the live board: refresh the full list too.
  const sig = (live.data?.jobs || []).map((j) => `${j.id}${j.status}${j.driver || ""}`).join("|");
  const lastSig = useRef(null);
  useEffect(() => { if (!live.data) return; if (lastSig.current !== null && lastSig.current !== sig) jobsR.reload(); lastSig.current = sig; }, [sig, !!live.data]);

  const jobs = useMemo(() => {
    const m = new Map();
    const put = (id, o) => { const clean = Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined)); m.set(id, { ...(m.get(id) || { id }), ...clean }); };
    for (const j of jobsR.data?.jobs || []) put(j.id, { status: j.status, kind: j.job_type || "driveway", addOns: j.addOns, address: j.address, offer: j.offer, price: n0(j.price), driverPay: n0(j.driver_pay), fee: n0(j.platform_fee), tip: n0(j.tip),
      payment: j.payment_status, payout: j.payout_status, customer: j.customer, driver: j.driver, customerId: j.customer_id, driverId: j.driver_id, createdAt: j.created_at, completedAt: j.completed_at, refunded: n0(j.refunded_amount), refundNote: j.refund_note, photoCount: j.photoCount || 0 });
    for (const j of scheduled.data?.jobs || []) put(j.id, { status: "scheduled", kind: j.jobType || "driveway", addOns: j.addOns, address: j.address, price: n0(j.price), driverPay: n0(j.driverPay), customer: j.customer, driver: j.driver, checkedIn: j.checkedIn,
      scheduledFor: j.scheduledFor, windowEnd: j.windowEnd, note: j.instructions, mapImg: j.mapImg, zones: j.zones, hazards: j.hazards, sqft: j.sqft, paymentOk: j.paymentOk, lat: j.lat, lng: j.lng });
    for (const j of live.data?.jobs || []) put(j.id, { status: j.status, address: j.address, price: n0(j.price), driver: j.driver, scheduledFor: j.scheduledFor || undefined, createdAt: j.createdAt, lat: j.lat ?? undefined, lng: j.lng ?? undefined });
    for (const [id, p] of Object.entries(patches)) if (m.has(id)) put(id, p);
    return [...m.values()].sort((a, b) => new Date(b.createdAt || b.scheduledFor || 0) - new Date(a.createdAt || a.scheduledFor || 0));
  }, [jobsR.data, scheduled.data, live.data, patches]);
  const by = (s) => jobs.filter((j) => stageOf(j) === s);
  const waiting = by("waiting").sort((a, b) => new Date(a.createdAt) - new Date(b.createdAt));
  const active = by("active");
  const upcoming = by("scheduled").sort((a, b) => new Date(a.scheduledFor || 0) - new Date(b.scheduledFor || 0));
  const online = (live.data?.drivers || []).filter((d) => d.online);

  // ---------- everything that needs a decision, most urgent first ----------
  const needs = useMemo(() => {
    const out = [];
    for (const i of issues.data?.issues || []) out.push({ key: `i${i.id}`, rank: i.urgent ? 0 : 2, bad: i.urgent || ["damage", "unsafe"].includes(i.kind), icon: "warning", type: "issue", ref: i,
      title: `${i.urgent ? "Urgent: " : ""}${ISSUE[i.kind] || i.kind}`, sub: `${street(i.address)} · from ${i.reporter?.name || (i.byDriver ? "the driver" : "the customer")}`, action: "Open" });
    for (const j of watch.data?.disputed || []) out.push({ key: `d${j.id}`, rank: 1, bad: true, icon: "warning", type: "dispute", ref: j, title: "Customer says it wasn't done", sub: `${street(j.address)} · ${money(j.price)} not charged yet`, action: "Decide" });
    for (const j of watch.data?.handoffs || []) out.push({ key: `d${j.id}`, rank: 1, bad: true, icon: "warning", type: "dispute", ref: j, title: j.handoff.done ? "Driver couldn't finish in the app" : "Driver couldn't do the job", sub: `${street(j.address)} · ${money(j.price)} not charged yet`, action: "Decide" });
    for (const j of jobs) if (["failed", "disputed"].includes(j.payment) && !["cancelled", "expired"].includes(j.status)) out.push({ key: `f${j.id}`, rank: 1, bad: true, icon: "card", type: "job", ref: j, title: j.payment === "failed" ? "Card charge failed" : "Payment disputed", sub: `${street(j.address)} · ${money(j.price)}`, action: "Open" });
    for (const j of waiting) if (minsSince(j.createdAt) >= 20) out.push({ key: `w${j.id}`, rank: 3, icon: "hourglass", type: "job", ref: j, title: `No driver for ${ago(j.createdAt)}`, sub: `${street(j.address)} · ${JOB_KIND[j.kind] || "Job"} · ${money(j.price)}`, action: "Open" });
    for (const j of upcoming) {
      const h = (new Date(j.scheduledFor) - Date.now()) / 36e5;
      if (!j.driver && h < 12) out.push({ key: `u${j.id}`, rank: 3, icon: "calendar", type: "job", ref: j, title: "Scheduled soon, no driver", sub: `${when(j.scheduledFor)} · ${street(j.address)}`, action: "Open" });
      if (j.paymentOk === false) out.push({ key: `p${j.id}`, rank: 3, icon: "card", type: "job", ref: j, title: "Scheduled, but card not held", sub: `${when(j.scheduledFor)} · ${street(j.address)}`, action: "Open" });
    }
    const groups = {};
    for (const j of [...waiting, ...active, ...upcoming]) if (j.address) (groups[addrKey(j.address)] ||= []).push(j);
    for (const [k, l] of Object.entries(groups)) if (l.length > 1) out.push({ key: `x${k}`, rank: 4, icon: "repeat", type: "double", ref: l.map((j) => j.id), title: `${l.length} open jobs at one address`, sub: `${street(l[0].address)} · ${l.map((j) => money(j.price)).join(" and ")}`, action: "Review" });
    for (const j of watch.data?.held || []) out.push({ key: `h${j.id}`, rank: 5, icon: "lock", type: "held", ref: j, title: "Driver payout on hold", sub: `${j.driver || "Driver"} · ${money(j.driverPay)} · ${j.reason || "no photos"}`, action: "Review" });
    for (const d of drivers.data?.drivers || []) if (d.license === "pending" || d.registration === "pending") out.push({ key: `r${d.id}`, rank: 6, icon: "doc", type: "driver", ref: d, title: "Documents to review", sub: d.name || d.email || "Driver", action: "Review" });
    for (const c of companies.data?.companies || []) if (c.status === "pending") out.push({ key: `c${c.id}`, rank: 6, icon: "handshake", type: "company", ref: c, title: "Plow company to approve", sub: `${c.name} · ${plural(c.trucks, "truck")}`, action: "Review" });
    const owed = (payouts.data?.drivers || []).filter((r) => r.owed > 0);
    if (owed.length) out.push({ key: "pay", rank: 7, icon: "cash", type: "money", title: `Pay ${plural(owed.length, "driver")}`, sub: `${money(payouts.data.totalOwed)} owed`, action: "Pay" });
    return out.sort((a, b) => a.rank - b.rank);
  }, [issues.data, watch.data, drivers.data, payouts.data, companies.data, jobs]);

  const res = { live, scheduled, jobs: jobsR, issues, watch, payouts, drivers, companies, summary, customers };
  const refresh = (...names) => Promise.all((names.length ? names : Object.keys(res)).map((k) => res[k].reload()));
  // Anything that failed to load, so "nothing needs you" is never shown when we simply couldn't check.
  const failed = Object.entries({ live: "live jobs", scheduled: "scheduled jobs", jobs: "jobs", issues: "problem reports", watch: "payout holds", payouts: "driver payouts", drivers: "drivers" })
    .filter(([k]) => res[k].error).map(([, l]) => l);
  const ready = ["live", "scheduled", "jobs", "issues", "watch", "payouts", "drivers"].every((k) => res[k].data || res[k].error);
  const loadingAny = Object.values(res).some((r) => r.busy);
  return <Ctx.Provider value={{ ...res, jobList: jobs, waiting, active, upcoming, online, needs, needsReady: ready, failed, refresh, patchJob, loadingAny }}>{children}</Ctx.Provider>;
}

// ---------- pop-ups you can trust on a phone: confirm with an optional text box, and short messages ----------
const Ui = createContext(null);
export const useUi = () => useContext(Ui);
export function UiProvider({ children, backRef }) {
  const [ask, setAsk] = useState(null), [text, setText] = useState(""), [toast, setToast] = useState(null);
  const timer = useRef(null);
  const confirm = (o) => new Promise((done) => { setText(o.input?.value || ""); setAsk({ ...o, done }); });
  const say = (msg, bad) => { clearTimeout(timer.current); setToast({ msg, bad }); timer.current = setTimeout(() => setToast(null), bad ? 8000 : 5000); };
  useEffect(() => () => clearTimeout(timer.current), []);
  const finish = (v) => { ask.done(v); setAsk(null); };
  if (backRef) backRef.current = () => { if (!ask) return false; finish(null); return true; };
  return (
    <Ui.Provider value={{ confirm, say }}>
      {children}
      {ask && <Sheet title={ask.title} onClose={() => finish(null)} small z={80}>
        {ask.body && <div className="o-body">{ask.body}</div>}
        {ask.input && <label className="o-label">{ask.input.label}
          <input className="o-in" value={text} maxLength={200} placeholder={ask.input.placeholder} onChange={(e) => setText(e.target.value)} /></label>}
        <div className="o-actions">
          <Btn onClick={() => finish(null)}>{ask.no || "Go back"}</Btn>
          <Btn kind={ask.danger ? "danger" : "main"} onClick={() => finish(ask.input ? { text: text.trim() } : {})}>{ask.yes}</Btn>
        </div>
      </Sheet>}
      <div role="status" aria-live="polite">{toast && <button className={`o-toast${toast.bad ? " bad" : ""}`} onClick={() => setToast(null)}>{toast.msg}</button>}</div>
    </Ui.Provider>
  );
}

// ---------- building blocks ----------
export function Btn({ children, onClick, kind, icon, busy, disabled, full, small, ...p }) {
  return <button type="button" className={`o-btn ${kind || ""}${full ? " full" : ""}${small ? " small" : ""}`} onClick={onClick} disabled={disabled || busy} {...p}>
    {icon && <Icon name={icon} s={small ? 16 : 18} />}{busy ? "Working…" : children}</button>;
}
export function Pill({ v, children }) {
  const [label, tone] = v || [children];
  return <span className={`o-pill ${tone || ""}`}>{label}</span>;
}
export const Status = ({ j }) => <Pill v={statusOf(j)} />;
export const Payment = ({ v }) => <Pill v={words(PAYMENT, v)} />;
export const Payout = ({ v }) => <Pill v={words(PAYOUT, v)} />;
export const Doc = ({ v }) => <Pill v={words(DOC, v)} />;
export function Seg({ value, onChange, options, label }) {
  return <div className="o-seg" role="group" aria-label={label}>{options.map(([k, l, n]) =>
    <button type="button" key={k} aria-pressed={value === k} onClick={() => onChange(k)}>{l}{n != null && <i>{n}</i>}</button>)}</div>;
}
export function Section({ title, right, note, children, className = "" }) {
  return <section className={`o-sec ${className}`}>
    {(title || right) && <div className="o-sechead">{title && <h2>{title}</h2>}{right}</div>}
    {note && <p className="o-note">{note}</p>}{children}</section>;
}
export const Card = ({ children, className = "" }) => <div className={`o-card ${className}`}>{children}</div>;
export function Row({ icon, tone, title, sub, right, onClick, action, label }) {
  const inner = <>{icon && <span className={`o-ico ${tone || ""}`}><Icon name={icon} s={19} /></span>}
    <span className="o-main"><b>{title}</b>{sub && <small>{sub}</small>}</span>
    {right != null && <span className="o-right">{right}</span>}
    {onClick && (action ? <span className="o-go">{action}</span> : <Icon name="chevronright" s={17} color={C.mistDim} />)}</>;
  return onClick ? <button type="button" className="o-row tap" onClick={onClick} aria-label={label}>{inner}</button> : <div className="o-row">{inner}</div>;
}
export function Stat({ label, value, sub, tone, onClick }) {
  const inner = <><span className="o-statl">{label}</span><strong className={tone || ""}>{value}</strong>{sub && <small>{sub}</small>}</>;
  return onClick ? <button type="button" className="o-stat tap" onClick={onClick}>{inner}</button> : <div className="o-stat">{inner}</div>;
}
export const Stats = ({ children, lead }) => <div className={`o-stats${lead ? " lead" : ""}`}>{children}</div>;
export const Facts = ({ rows }) => <dl className="o-facts">{rows.filter(Boolean).map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>;
export const Empty = ({ children }) => <p className="o-empty">{children}</p>;
// Loading, failed or ready, in one place.
export function Loaded({ r, children, what = "this" }) {
  if (r.data) return <>{r.error && <p className="o-warn" role="alert">Couldn't refresh {what}, so this may be out of date. <button type="button" className="o-link" onClick={r.reload}>Try again</button></p>}{children(r.data)}</>;
  if (r.error) return <div className="o-card"><p className="o-err" role="alert">Couldn't load {what}: {r.error}</p><Btn onClick={r.reload} icon="repeat">Try again</Btn></div>;
  return <div className="o-card o-skel" aria-busy="true" aria-label={`Loading ${what}`}><i /><i /><i /></div>;
}
export function Search({ value, onChange, placeholder, autoFocus }) {
  const ref = useRef(null); useEffect(() => { if (autoFocus) ref.current?.focus(); }, []);
  return <div className="o-search"><input ref={ref} className="o-in" type="search" aria-label={placeholder} value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} /></div>;
}
const openSheets = [];
export function Sheet({ title, sub, onClose, children, small, z = 50 }) {
  const box = useRef(null), me = useRef({}), close = useRef(onClose); close.current = onClose;
  useEffect(() => {
    const from = document.activeElement; const id = me.current; openSheets.push(id);
    if (!box.current?.contains(from)) box.current?.focus({ preventScroll: true });
    if (openSheets.length === 1) document.body.style.overflow = "hidden";
    const key = (e) => { if (e.key === "Escape" && openSheets[openSheets.length - 1] === id && !document.querySelector('[role=dialog][style*="z-index: 90"]')) close.current(); };
    document.addEventListener("keydown", key);
    return () => { document.removeEventListener("keydown", key); openSheets.splice(openSheets.indexOf(id), 1); if (!openSheets.length) document.body.style.overflow = ""; if (from?.isConnected) from.focus?.({ preventScroll: true }); };
  }, []);
  return <div className="o-scrim" style={{ zIndex: z }} onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
    <div className={`o-sheet${small ? " sm" : ""}`} role="dialog" aria-modal="true" aria-label={title} tabIndex={-1} ref={box}>
      <header><div><h2>{title}</h2>{sub && <p>{sub}</p>}</div><button type="button" className="o-x" onClick={onClose} aria-label="Close"><Icon name="close" s={20} /></button></header>
      <div className="o-sheetbody">{children}</div>
    </div></div>;
}
// Copy text; if the phone refuses, say so instead of pretending it worked.
export async function copyText(t) { try { await navigator.clipboard.writeText(t); return true; } catch { return false; } }

// ---------- styles (colors come from the DRIFT theme, so light and dark both work) ----------
export function OwnerStyles() {
  const dark = C.night === "#111820", warn = dark ? "#F0B357" : "#94580A", info = dark ? "#8DB6D6" : "#3F627E", good = dark ? C.push : "#2A664F";
  return <style>{`
.o-root{--bg:${C.night};--in:${C.night2};--card:${C.slate};--line:${C.line};--soft:${C.lineSoft};--ink:${C.ice};--mid:${C.mist};--dim:${dark ? "#8B9AA0" : "#6C756F"};--main:${C.amber};--onmain:${C.onAmber};--good:${good};--warn:${warn};--bad:${dark ? "#EE8672" : C.danger};--info:${info};
 min-height:100vh;min-height:100dvh;background:var(--bg);color:var(--ink);font:400 15px/1.45 ${FB};-webkit-text-size-adjust:100%}
.o-root *{box-sizing:border-box}.o-root button{font-family:inherit;-webkit-tap-highlight-color:transparent}.o-root h1,.o-root h2,.o-root h3,.o-root p,.o-root dl,.o-root dd{margin:0}
.o-root h1{font:800 32px/1.05 ${FD}}.o-root h2{font:700 17px/1.25 ${FB}}.o-root h3{font:700 15px/1.3 ${FB};margin:22px 0 8px}
.o-root :focus-visible{outline:2px solid var(--main);outline-offset:2px}.o-sheet:focus{outline:none}
.o-page{display:grid;grid-template-columns:minmax(0,1fr);gap:26px}.o-sec{min-width:0}.o-sechead{display:flex;justify-content:space-between;align-items:center;gap:10px;margin-bottom:10px;flex-wrap:wrap;min-height:28px}
.o-root .o-note{color:var(--mid);font-size:13.5px;margin:-4px 0 10px}.o-body{color:var(--mid);font-size:15px}.o-body b{color:var(--ink)}
.o-card{background:var(--card);border:1px solid var(--line);border-radius:16px;padding:16px;min-width:0}.o-card.list{padding:0 16px}.o-card.need{border-color:color-mix(in srgb,var(--warn) 50%,var(--line))}
.o-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,300px),1fr));gap:12px}
.o-row{display:flex;align-items:center;gap:12px;width:100%;min-height:62px;padding:11px 0;border:0;border-top:1px solid var(--soft);background:none;color:inherit;text-align:left}.o-row:first-child{border-top:0}.o-row.tap{cursor:pointer}
.o-main{flex:1;min-width:0;display:block}.o-main b{display:block;font-weight:600;font-size:15.5px;line-height:1.3;overflow-wrap:anywhere}.o-main small{display:block;font-size:13.5px;color:var(--mid);margin-top:2px;line-height:1.4;overflow-wrap:anywhere}
.o-right{text-align:right;font-weight:600;flex:none;display:grid;gap:4px;justify-items:end;font-variant-numeric:tabular-nums}.o-go{flex:none;font-weight:600;font-size:14px;color:var(--main);background:color-mix(in srgb,var(--main) 11%,transparent);padding:8px 13px;border-radius:99px}
.o-ico{width:38px;height:38px;border-radius:11px;display:grid;place-items:center;flex:none;background:color-mix(in srgb,var(--mid) 12%,transparent);color:var(--mid)}.o-ico.warn{background:color-mix(in srgb,var(--warn) 14%,transparent);color:var(--warn)}.o-ico.bad{background:color-mix(in srgb,var(--bad) 13%,transparent);color:var(--bad)}.o-ico.good{background:color-mix(in srgb,var(--good) 13%,transparent);color:var(--good)}.o-ico.info{background:color-mix(in srgb,var(--info) 14%,transparent);color:var(--info)}
.o-pill{display:inline-block;font-size:12.5px;font-weight:600;line-height:1.3;padding:3px 9px;border-radius:99px;white-space:nowrap;color:var(--mid);background:color-mix(in srgb,var(--mid) 12%,transparent)}.o-pill.good{color:var(--good);background:color-mix(in srgb,var(--good) 12%,transparent)}.o-pill.warn{color:var(--warn);background:color-mix(in srgb,var(--warn) 13%,transparent)}.o-pill.bad{color:var(--bad);background:color-mix(in srgb,var(--bad) 12%,transparent)}.o-pill.info{color:var(--info);background:color-mix(in srgb,var(--info) 13%,transparent)}
.o-pills{display:flex;flex-wrap:wrap;gap:6px}
.o-stats{display:grid;grid-template-columns:repeat(auto-fit,minmax(145px,1fr));gap:10px}
@media (max-width:700px){.o-stats.lead>:first-child{grid-column:1/-1}}.o-stat{background:var(--card);border:1px solid var(--line);border-radius:16px;padding:14px 16px;text-align:left;color:inherit;min-width:0;display:block;width:100%}.o-stat.tap{cursor:pointer}.o-statl{display:block;font-size:13.5px;color:var(--mid)}.o-stat strong{display:block;font:800 30px/1.1 ${FD};margin-top:5px;overflow-wrap:anywhere}.o-stat small{display:block;font-size:13px;color:var(--dim);margin-top:5px;line-height:1.35}strong.good{color:var(--good)}strong.warn{color:var(--warn)}strong.bad{color:var(--bad)}
.o-btn{display:inline-flex;align-items:center;justify-content:center;gap:8px;min-height:44px;padding:10px 16px;border-radius:12px;border:1px solid var(--line);background:var(--card);color:var(--ink);font-weight:600;font-size:15px;cursor:pointer;white-space:nowrap}.o-btn.main{background:var(--main);border-color:var(--main);color:var(--onmain)}.o-btn.danger{color:var(--bad);border-color:color-mix(in srgb,var(--bad) 45%,var(--line))}.o-btn.full{width:100%}.o-btn.small{font-size:14px;padding:8px 13px}.o-btn:disabled{opacity:.5;cursor:default}
.o-actions{display:flex;gap:10px;margin-top:18px;flex-wrap:wrap}.o-actions .o-btn{flex:1 1 140px;white-space:normal}
.o-seg{display:flex;gap:6px;overflow-x:auto;scrollbar-width:none;padding:2px 0;max-width:100%}.o-seg::-webkit-scrollbar{display:none}.o-seg button{flex:none;min-height:40px;padding:8px 14px;border-radius:99px;border:1px solid var(--line);background:var(--card);color:var(--mid);font-weight:600;font-size:14px;cursor:pointer;white-space:nowrap}.o-seg button[aria-pressed=true]{background:var(--ink);border-color:var(--ink);color:var(--bg)}.o-seg i{font-style:normal;margin-left:6px;opacity:.7}
.o-in{width:100%;min-height:46px;background:var(--in);border:1px solid var(--line);border-radius:12px;padding:11px 14px;color:var(--ink);font:400 16px/1.4 ${FB};outline-offset:1px}.o-label{display:block;font-size:14px;font-weight:500;color:var(--mid);margin-top:14px}.o-label .o-in{margin-top:5px}textarea.o-in{resize:vertical}
.o-check{display:flex;gap:12px;margin-top:16px;cursor:pointer}.o-check input{width:22px;height:22px;flex:none;accent-color:var(--main)}.o-check small{display:block;color:var(--mid);font-size:13.5px}
.o-facts>div{display:flex;justify-content:space-between;gap:16px;padding:10px 0;border-top:1px solid var(--soft)}.o-facts>div:first-child{border-top:0}.o-facts dt{color:var(--mid);flex:none}.o-facts dd{font-weight:600;text-align:right;min-width:0;overflow-wrap:anywhere}
.o-empty{color:var(--mid);padding:14px 0!important}.o-root .o-err{color:var(--bad);font-weight:500;margin-bottom:12px}.o-root .o-warn{color:var(--warn);font-size:14px;margin-bottom:10px}.o-link{border:0;background:none;padding:0;color:var(--main);font:inherit;font-weight:600;cursor:pointer;text-decoration:underline}
.o-allgood{display:flex;align-items:center;gap:12px}
.o-scrim{position:fixed;inset:0;background:${C.scrim};display:flex;justify-content:center;align-items:flex-end}.o-sheet{background:var(--bg);width:100%;max-width:560px;max-height:92vh;max-height:92dvh;border-radius:22px 22px 0 0;display:flex;flex-direction:column}.o-sheet>header{display:flex;gap:12px;justify-content:space-between;padding:18px 18px 12px}.o-sheet header h2{font:800 25px/1.1 ${FD};overflow-wrap:anywhere}.o-sheet header p{color:var(--mid);font-size:14px;margin-top:4px}.o-x{width:44px;height:44px;flex:none;border-radius:99px;border:0;background:color-mix(in srgb,var(--mid) 13%,transparent);color:var(--ink);cursor:pointer;display:grid;place-items:center}.o-sheetbody{overflow-y:auto;padding:2px 18px calc(22px + env(safe-area-inset-bottom));-webkit-overflow-scrolling:touch}
@media(min-width:700px){.o-scrim{align-items:center;padding:24px}.o-sheet{border-radius:22px;max-height:88vh}.o-sheet.sm{max-width:440px}}
a.o-btn{text-decoration:none}
.o-toast{position:fixed;z-index:95;left:50%;transform:translateX(-50%);bottom:calc(92px + env(safe-area-inset-bottom));width:max-content;max-width:calc(100vw - 32px);border:0;border-radius:14px;padding:13px 18px;background:var(--ink);color:var(--bg);font-weight:600;font-size:14.5px;text-align:left;box-shadow:0 8px 28px rgba(0,0,0,.25);cursor:pointer}.o-toast.bad{background:${C.danger};color:#fff}
.o-map{border-radius:16px;overflow:hidden}.o-legend{display:flex;gap:14px;flex-wrap:wrap;font-size:13px;color:var(--mid);margin-top:10px}.o-legend span{display:inline-flex;align-items:center;gap:6px}.o-legend i{width:10px;height:10px;border-radius:99px}
.o-img{width:100%;border-radius:12px;display:block;border:0;padding:0;background:none;cursor:zoom-in}.o-photos{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px}.o-photo{aspect-ratio:1;border-radius:12px;overflow:hidden;border:1px solid var(--line)}
.o-bars{position:relative;display:flex;align-items:flex-end;height:96px;margin-top:12px;border-bottom:1px solid var(--line)}.o-bars button{flex:1;height:100%;min-width:0;border:0;background:none;padding:0 1px;display:flex;align-items:flex-end;cursor:pointer}.o-bars button i{display:block;width:100%;border-radius:3px 3px 0 0;background:var(--main)}.o-bars button.dim i{opacity:.4}
.o-bars button{position:relative}.o-bars u{position:absolute;left:0;right:0;bottom:0;border-radius:3px 3px 0 0;background:color-mix(in srgb,var(--mid) 24%,transparent);margin:0 1px}.o-bars button:has(u) i{position:relative;width:62%;margin:0 auto}.o-bars>span{flex:1;height:100%;min-width:0;padding:0 1px;display:flex;align-items:flex-end}.o-bars>span i{display:block;width:100%;border-radius:3px 3px 0 0;background:var(--main)}.o-big{display:block;font:800 30px/1.1 ${FD};margin-top:4px}
.o-chg{display:block;font-weight:600;color:var(--mid)}.o-chg.good{color:var(--good)}.o-chg.bad{color:var(--bad)}.o-rank{display:flex;justify-content:space-between;align-items:baseline;gap:12px}.o-rank>:first-child{overflow-wrap:anywhere;min-width:0}.o-rank>span:last-child{color:var(--mid);font-size:14px;text-align:right}.o-rank b{color:var(--ink)}
.o-period{display:grid;grid-template-columns:minmax(0,1fr);gap:10px}.o-pick{display:flex;align-items:center;gap:12px;width:100%;min-height:58px;padding:9px 14px;border:1px solid var(--line);border-radius:14px;background:var(--card);color:var(--main);text-align:left;cursor:pointer}.o-pick span{flex:1;min-width:0;color:var(--ink)}.o-pick b,.o-pick small{display:block}.o-pick b{font-weight:600;font-size:15px}.o-pick small{color:var(--mid);font-size:13px}.o-pick em{font-style:normal;font-weight:600;font-size:14px}
.o-choices{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px}.o-choices button{min-height:46px;padding:8px 10px;border:1px solid var(--line);border-radius:12px;background:var(--card);color:var(--ink);font-weight:500;font-size:14.5px;cursor:pointer}.o-choices button[aria-pressed=true]{background:var(--main);border-color:var(--main);color:var(--onmain);font-weight:600}.o-dates{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px}.o-dates .o-in{padding:11px 8px;-webkit-appearance:none;appearance:none}
.o-axis{display:flex;justify-content:space-between;font-size:12.5px;color:var(--dim);margin-top:5px}
.o-meter{height:8px;border-radius:9px;background:color-mix(in srgb,var(--mid) 13%,transparent);margin-top:7px;overflow:hidden}.o-meter i{display:block;height:100%;border-radius:9px;background:var(--main)}
.o-mini{display:grid;grid-template-columns:repeat(auto-fit,minmax(84px,1fr));gap:10px;margin-top:10px}.o-mini div{font-size:12.5px;color:var(--mid);line-height:1.3}.o-mini b{display:block;color:var(--ink);font-size:16px}
.o-pre{white-space:pre-wrap;overflow-wrap:anywhere;font:400 12.5px/1.5 ui-monospace,Menlo,monospace;background:var(--in);border-radius:10px;padding:12px;color:var(--mid);margin:10px 0 0;max-height:300px;overflow:auto}
.o-skel i{display:block;height:15px;border-radius:8px;background:color-mix(in srgb,var(--mid) 15%,transparent);margin:9px 0;animation:osk 1.3s ease-in-out infinite alternate}.o-skel i:nth-child(2){width:72%}.o-skel i:nth-child(3){width:46%}@keyframes osk{to{opacity:.45}}
.o-steps{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:6px;margin:16px 0 6px;padding:0;list-style:none}.o-steps li{border-top:4px solid color-mix(in srgb,var(--mid) 20%,transparent);padding-top:7px;font-size:12.5px;line-height:1.25;color:var(--dim)}.o-steps li.on{border-color:var(--good);color:var(--ink);font-weight:600}
.o-person{display:flex;align-items:center;gap:8px;padding:10px 0;border-top:1px solid var(--soft)}.o-person:first-child{border-top:0}.o-person>div{flex:1;min-width:0}.o-person small{display:block;font-size:13px;color:var(--mid)}.o-person b{font-weight:600;overflow-wrap:anywhere}.o-round{width:44px;height:44px;border-radius:99px;display:grid;place-items:center;flex:none;color:var(--main);background:color-mix(in srgb,var(--main) 11%,transparent);border:0;cursor:pointer}
@media(prefers-reduced-motion:reduce){.o-root *{animation:none!important;transition:none!important}}
`}</style>;
}
