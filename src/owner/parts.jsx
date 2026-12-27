// Owner dashboard: every feature, written once. The layouts only decide where each one goes.
import React, { Suspense, createContext, lazy, useContext, useEffect, useState } from "react";
import { C } from "../theme.js";
import Icon from "../Icon.jsx";
import ZoomImage from "../ZoomImage.jsx";
import { releasePayout, resolveDispute, refundJob } from "../lib/payments.js";
import { api, money, when, day, ago, minsSince, plural, street, JOB_KIND, METHOD, ISSUE, CAN_CANCEL, stageOf, statusOf, canRefund, payoutSetUp, useLoad, useOwner, useUi,
  Btn, Pill, Status, Payment, Payout, Doc, Seg, Section, Card, Row, Stat, Stats, Facts, Empty, Loaded, Search, Sheet, copyText } from "./core.jsx";
const LiveMap = lazy(() => import("../PropertyMap.jsx").then((m) => ({ default: m.LiveMap })));

// ---------- pop-up sheets: anything can open a job, driver, problem or message ----------
const Nav = createContext(null);
export const useNav = () => useContext(Nav);
export function SheetHost({ go, children }) {
  const [stack, setStack] = useState([]);
  const open = (type, ref) => setStack((s) => [...s, { type, ref, k: Math.random() }]);
  const close = () => setStack((s) => s.slice(0, -1));
  const nav = { open, close, go: (where) => { setStack([]); go(where); } };
  return <Nav.Provider value={nav}>{children}{stack.map((x, i) => {
    const S = SHEETS[x.type]; return S ? <S key={x.k} v={x.ref} onClose={close} z={50 + i} /> : null; })}</Nav.Provider>;
}

const fail = (ui, what) => (e) => ui.say(`${what}: ${e.message}`, true);

// ---------- one job ----------
function JobSheet({ v, onClose, z }) {
  const o = useOwner(), ui = useUi(), nav = useNav();
  const j = o.jobList.find((x) => x.id === v);
  const [busy, setBusy] = useState(false);
  if (!j) return <Sheet title="Job" onClose={onClose} z={z}><Empty>This job isn't in the recent list anymore.</Empty></Sheet>;
  const s = stageOf(j), plowN = (j.zones || []).filter((x) => x.mode === "plow").length, pushN = (j.zones || []).filter((x) => x.mode === "push").length;
  const driver = (o.drivers.data?.drivers || []).find((d) => (d.name || d.email) === j.driver);
  const cancel = async () => {
    const ok = await ui.confirm({ title: "Cancel this job?", danger: true, yes: "Cancel the job", no: "Keep it",
      body: <>{j.customer || "The customer"} · {street(j.address)} · {money(j.price)}<br /><br />Any card hold is released and nobody is charged. They get an alert that says "Your plow was cancelled"{j.driver ? `, and ${j.driver} is told it's off their route` : ""}. This can't be undone.</> });
    if (!ok) return;
    setBusy(true);
    try {
      const r = await api("cancel-job", { jobId: j.id });
      o.patchJob(j.id, r.already ? { status: r.already } : { status: "cancelled", ...(r.holdReleased ? { payment: "canceled" } : {}) });
      ui.say(r.already ? `This job was already ${r.already === "cancelled" ? "canceled" : r.already}.` : r.holdReleased ? "Canceled. Card hold released, no charge." : "Canceled. No charge.");
      o.refresh("jobs", "live", "scheduled");
    } catch (e) { fail(ui, "Couldn't cancel")(e); }
    setBusy(false);
  };
  return <Sheet title={street(j.address)} sub={(j.address || "").split(",").slice(1).join(",").trim() || undefined} onClose={onClose} z={z}>
    <div className="o-pills"><Status j={j} />{j.payment && s !== "unfinished" && <Payment v={j.payment} />}</div>
    {j.mapImg && <div style={{ marginTop: 14 }}><div style={{ aspectRatio: "4 / 3", borderRadius: 14, overflow: "hidden" }}><ZoomImage fill src={j.mapImg} alt="Property with plow zones" /></div></div>}
    {j.zones && <p className="o-note" style={{ marginTop: 8 }}>{plowN || pushN ? `${plural(plowN, "plow area")}${pushN ? ` · ${plural(pushN, "snow-pile spot")}` : ""}` : "The customer didn't draw plow areas."}{j.hazards?.length ? ` · ${plural(j.hazards.length, "hazard")} marked` : ""}</p>}
    <Facts rows={[
      ["Job", JOB_KIND[j.kind] || j.kind || "Driveway plow"],
      j.scheduledFor && ["Scheduled for", when(j.scheduledFor)],
      ["Customer", j.customer || "—"],
      ["Driver", j.driver || "No driver yet"],
      j.createdAt && ["Booked", when(j.createdAt)],
      j.completedAt && s === "done" && ["Finished", when(j.completedAt)],
      j.sqft ? ["Size", `${Number(j.sqft).toLocaleString()} sq ft`] : null,
    ]} />
    {j.note && <Card><small style={{ color: C.mist }}>Customer note</small><div>{j.note}</div></Card>}
    <h3>Money</h3>
    <Facts rows={[
      ["Customer total", money(j.price)], j.driverPay != null && ["Driver's pay", money(j.driverPay)], j.fee != null && ["DRIFT's cut", money(j.fee)],
      j.tip ? ["Tip (all to driver)", money(j.tip)] : null, j.refunded ? ["Refunded", money(j.refunded)] : null,
      j.paymentOk != null && s === "scheduled" ? ["Card", j.paymentOk ? "Held" : "Not held"] : null,
      s === "done" && j.payout ? ["Driver payout", <Payout v={j.payout} />] : null,
    ]} />
    {j.refundNote && <p className="o-note" style={{ marginTop: 8, whiteSpace: "pre-line" }}>{j.refundNote}</p>}
    <div className="o-actions">
      {j.photoCount > 0 && <Btn icon="camera" onClick={() => nav.open("photos", j)}>{`See ${plural(j.photoCount, "photo")}`}</Btn>}
      {driver && <Btn icon="user" onClick={() => nav.open("driver", driver)}>Open driver</Btn>}
      {s === "waiting" && <Btn icon="bell" kind="main" onClick={() => nav.open("message", { audience: "online_drivers", preset: 0 })}>Alert drivers</Btn>}
      {s === "scheduled" && !j.driver && <Btn icon="bell" kind="main" onClick={() => nav.open("message", { audience: "drivers" })}>Message all drivers</Btn>}
      {canRefund(j) && <Btn icon="undo" onClick={() => nav.open("refund", j)}>Refund</Btn>}
      {CAN_CANCEL.includes(j.status) && <Btn kind="danger" busy={busy} onClick={cancel}>Cancel job</Btn>}
    </div>
  </Sheet>;
}

function PhotosSheet({ v: j, onClose, z }) {
  const r = useLoad("job-photos", { id: j.id });
  return <Sheet title="Before and after" sub={street(j.address)} onClose={onClose} z={z}><Loaded r={r} what="photos">{(p) => <div className="o-photos">
    {["before", "after"].map((ph) => <div key={ph}><h3 style={{ marginTop: 0 }}>{ph === "before" ? "Before" : "After"}</h3>
      {(p[ph] || []).filter(Boolean).map((u, i) => <div className="o-photo" style={{ marginBottom: 10 }} key={i}><ZoomImage fill src={u} alt={`${ph === "before" ? "Before" : "After"} photo ${i + 1}`} /></div>)}
      {!(p[ph] || []).filter(Boolean).length && <Empty>None</Empty>}</div>)}</div>}</Loaded></Sheet>;
}

// The job can come from the job list or from a problem report, so read both shapes.
// The live list wins, so a second refund always starts from what's really left.
function RefundSheet({ v: from, onClose, z }) {
  const o = useOwner(), ui = useUi(), v = o.jobList.find((j) => j.id === from.id && j.payment) || from;
  const price = Number(v.price || 0), refunded = Number(v.refunded ?? v.refunded_amount ?? 0), left = Math.round((price - refunded) * 100) / 100;
  const [amount, setAmount] = useState(String(left)), [fromDriver, setFrom] = useState(false), [note, setNote] = useState(""), [busy, setBusy] = useState(false), [err, setErr] = useState(null);
  const amt = Math.round(Number(amount) * 100) / 100, ok = amt >= 1 && amt <= left;
  const quick = [["Full", left], ["Half", Math.round(left * 50) / 100], ["$10", 10]].filter(([l, x]) => x >= 1 && x <= left && (l === "Full" || x < left));
  const go = async () => {
    setBusy(true); setErr(null);
    try {
      const r = await refundJob(v.id, amt, fromDriver, note.trim());
      if (r.job) o.patchJob(v.id, { refunded: Number(r.job.refunded_amount ?? refunded + amt), payment: r.job.payment_status, refundNote: r.job.refund_note, payout: r.job.payout_status });
      ui.say(r.warning || `Refunded ${money(amt)}.`, !!r.warning); o.refresh("jobs", "issues", "payouts", "summary"); onClose();
    } catch (e) { setErr(e.message); setBusy(false); }
  };
  return <Sheet title="Refund this job" onClose={onClose} small z={z}>
    <p className="o-body">{v.customer || "Customer"} · {street(v.address)}<br />Paid {money(price)}{refunded ? `, ${money(refunded)} already refunded` : ""}. Tips aren't included.</p>
    <div style={{ marginTop: 14 }}><Seg label="Quick amounts" value={amt} onChange={(x) => setAmount(String(x))} options={quick.map(([l, x]) => [x, l])} /></div>
    <label className="o-label">Amount ($)<input className="o-in" value={amount} inputMode="decimal" onChange={(e) => setAmount(e.target.value.replace(/[^0-9.]/g, ""))} /></label>
    {amount !== "" && !ok && <p className="o-err" style={{ marginTop: 8 }}>Enter $1 to {money(left)}.</p>}
    <label className="o-check"><input type="checkbox" checked={fromDriver} onChange={(e) => setFrom(e.target.checked)} /><span>Take it out of the driver's pay<small>For their mistakes, like a missed area or damage. Leave this off to cover it from DRIFT's cut.</small></span></label>
    <label className="o-label">Reason (just for your records)<input className="o-in" value={note} maxLength={200} onChange={(e) => setNote(e.target.value)} placeholder="Walkway was missed" /></label>
    {err && <p className="o-err" role="alert" style={{ marginTop: 10 }}>{err}</p>}
    <div className="o-actions"><Btn onClick={onClose}>Go back</Btn><Btn kind="main" busy={busy} disabled={!ok} onClick={go}>{ok ? `Refund ${money(amt)}` : "Refund"}</Btn></div>
  </Sheet>;
}

// ---------- problems and decisions ----------
function IssueSheet({ v: r, onClose, z }) {
  const o = useOwner(), ui = useUi(), nav = useNav(), [busy, setBusy] = useState(false);
  const done = async () => { setBusy(true); try { await api("resolve-issue", { id: r.id }); ui.say("Marked handled."); o.refresh("issues", "summary"); onClose(); } catch (e) { fail(ui, "Couldn't save")(e); setBusy(false); } };
  const person = (p) => (p ? <>{p.name}{p.phone && <><br /><a href={`tel:${p.phone}`} style={{ color: "var(--main)" }}>{p.phone}</a></>}</> : "—");
  const live = o.jobList.find((j) => j.id === r.job_id), known = !!live;
  const refundable = canRefund(live?.payment ? live : { payment: r.job?.payment_status, price: r.job?.price, refunded: r.job?.refunded_amount });
  return <Sheet title={ISSUE[r.kind] || r.kind} sub={`${street(r.address)} · ${when(r.created_at)}`} onClose={onClose} z={z}>
    <div className="o-pills">{r.urgent && <Pill v={["Urgent", "bad"]} />}{r.redo && <Pill v={["Wants a redo", "warn"]} />}{r.released && <Pill v={["Driver gave the job back", "warn"]} />}</div>
    {r.note && <Card className="gap"><div>“{r.note}”</div></Card>}
    {r.photoUrls?.length > 0 && <div className="o-photos" style={{ marginTop: 12 }}>{r.photoUrls.map((u, i) => <div className="o-photo" key={i}><ZoomImage fill src={u} alt={`Reported problem ${i + 1}`} /></div>)}</div>}
    <div style={{ marginTop: 10 }}><Facts rows={[["Reported by", `${r.reporter?.name || ""} (${r.byDriver ? "driver" : "customer"})`.trim()], ["Customer", person(r.customer)], ["Driver", person(r.driver)]]} /></div>
    <div className="o-actions">
      {known && <Btn icon="receipt" onClick={() => nav.open("job", r.job_id)}>Open job</Btn>}
      {!r.byDriver && r.job && refundable && <Btn icon="undo" onClick={() => nav.open("refund", r.job)}>Refund</Btn>}
      <Btn kind="main" busy={busy} onClick={done}>Mark handled</Btn>
    </div>
  </Sheet>;
}
function DisputeSheet({ v: j, onClose, z }) {
  const o = useOwner(), ui = useUi(), [busy, setBusy] = useState(false);
  const settle = async (outcome) => {
    const charge = outcome === "charge";
    const ok = await ui.confirm({ title: charge ? `Charge ${money(j.price)}?` : "Close with no charge?", yes: charge ? `Charge ${money(j.price)}` : "Don't charge", danger: !charge,
      body: charge ? `You're saying the job was done. ${j.customer || "The customer"} is charged and ${j.driver || "the driver"} gets paid. Both are told.` : `You're saying it wasn't done. ${j.customer || "The customer"} isn't charged and ${j.driver || "the driver"} isn't paid. The driver is told.` });
    if (!ok) return; setBusy(true);
    try { await resolveDispute(j.id, outcome); ui.say(charge ? "Charged. The driver will be paid." : "Closed. Nobody was charged."); o.refresh("watch", "jobs", "live", "payouts", "summary"); onClose(); } catch (e) { fail(ui, "Couldn't settle it")(e); setBusy(false); }
  };
  return <Sheet title="Was this job done?" sub={street(j.address)} onClose={onClose} z={z}>
    <p className="o-body">The customer says it wasn't done. Nobody is charged until you decide. Their note is in the problem report.</p>
    <Facts rows={[["Customer", j.customer || "—"], ["Driver", j.driver || "—"], ["Total", money(j.price)], ["Driver's pay", money(j.driverPay)], ["When", when(j.at)]]} />
    <div className="o-actions"><Btn busy={busy} onClick={() => settle("release")}>Not done, no charge</Btn><Btn kind="main" busy={busy} onClick={() => settle("charge")}>It was done, charge</Btn></div>
  </Sheet>;
}
const BY = { auto: "Charged automatically after 2 hours", customer: "Customer confirmed it", driver: "Driver", owner: "You" };
function HeldSheet({ v: j, onClose, z }) {
  const o = useOwner(), ui = useUi(), nav = useNav(), [busy, setBusy] = useState(false), full = o.jobList.find((x) => x.id === j.id);
  const release = async () => { setBusy(true); try { await releasePayout(j.id); ui.say("Payout released. The driver can be paid."); o.refresh("watch", "jobs", "payouts", "summary"); onClose(); } catch (e) { fail(ui, "Couldn't release it")(e); setBusy(false); } };
  return <Sheet title="Payout on hold" sub={street(j.address)} onClose={onClose} z={z}>
    <p className="o-body">The customer was charged, but something about the job needs a look first. Release it once you're satisfied it was done.</p>
    <Facts rows={[["Why", j.reason || "No before and after photos"], ["Driver", j.driver || "—"], ["Driver's pay", money(j.driverPay)], ["Customer", j.customer || "—"], ["Finished by", BY[j.by] || j.by || "—"], ["When", when(j.at)]]} />
    <div className="o-actions">{full && <Btn icon="receipt" onClick={() => nav.open("job", j.id)}>Open job</Btn>}<Btn kind="main" busy={busy} onClick={release}>Release payout</Btn></div>
  </Sheet>;
}
function DoubleSheet({ v: ids, onClose, z }) {
  const o = useOwner(), jobs = o.jobList.filter((j) => ids.includes(j.id));
  return <Sheet title="Same address, more than one job" sub={street(jobs[0]?.address)} onClose={onClose} z={z}>
    <p className="o-body">Different job types can both be real. Two of the same type usually means they booked again to change something, so check with the customer before you cancel one.</p>
    <Card className="list gap">{jobs.map((j) => <JobRow key={j.id} j={j} byKind />)}</Card></Sheet>;
}
export function openNeed(nav, n) {
  if (n.type === "job") nav.open("job", n.ref.id); else if (n.type === "money") nav.go("money"); else nav.open(n.type, n.ref);
}
export function NeedsList({ limit, onMore }) {
  const o = useOwner(), nav = useNav(), list = limit ? o.needs.slice(0, limit) : o.needs;
  if (!o.needsReady) return <Card><p className="o-empty" aria-busy="true">Checking…</p></Card>;
  return <>
    {o.failed.length > 0 && <p className="o-warn" role="alert">Couldn't check {o.failed.join(", ")}. <button type="button" className="o-link" onClick={() => o.refresh()}>Try again</button></p>}
    {list.length ? <Card className="list need">{list.map((n) => <Row key={n.key} icon={n.icon} tone={n.bad ? "bad" : "warn"} title={n.title} sub={n.sub} action={n.action} onClick={() => openNeed(nav, n)} />)}
      {limit && o.needs.length > limit && <Row icon="plus" title={`${o.needs.length - limit} more`} onClick={onMore} />}</Card>
      : o.failed.length === 0 && <Card className="o-allgood"><span className="o-ico good"><Icon name="check" s={20} /></span><span className="o-main"><b>Nothing needs you right now</b><small>Problems, waiting jobs and driver pay show up here.</small></span></Card>}
  </>;
}

// ---------- jobs ----------
export function JobRow({ j, byKind }) {
  const nav = useNav(), s = stageOf(j), kind = JOB_KIND[j.kind] || "Job";
  const time = s === "waiting" ? `${ago(j.createdAt)} so far` : s === "scheduled" ? when(j.scheduledFor) : s === "active" ? "" : when(j.completedAt || j.createdAt);
  const short = s === "waiting" ? ["Waiting", "warn"] : s === "scheduled" && !j.driver ? ["No driver", "warn"] : s === "active" && j.status !== "plowing" ? ["On the way", "good"] : s === "unfinished" ? ["Not finished"] : statusOf(j);
  return <button type="button" className="o-row tap" onClick={() => nav.open("job", j.id)}>
    <span className="o-main"><b>{byKind ? kind : street(j.address)}</b><small>{[byKind ? null : kind, time].filter(Boolean).join(" · ")}</small><small>{[j.customer, j.driver && `Driver: ${j.driver}`].filter(Boolean).join(" · ")}</small></span>
    <span className="o-right">{money(j.price)}<Pill v={short} /></span></button>;
}
const matchJob = (j, q) => `${j.address} ${j.customer} ${j.driver} ${JOB_KIND[j.kind] || ""}`.toLowerCase().includes(q.trim().toLowerCase());
export const STAGES = [["waiting", "Waiting"], ["active", "In progress"], ["scheduled", "Scheduled"], ["done", "Done"], ["canceled", "Canceled"], ["unfinished", "Not finished booking"]];
export function JobsPanel({ board, start }) {
  const o = useOwner(), [f, setF] = useState(start || "open"), [q, setQ] = useState(""), [n, setN] = useState(40);
  const found = q.trim() ? o.jobList.filter((j) => matchJob(j, q)) : o.jobList;
  const open = ["waiting", "active", "scheduled"], inF = (j, k) => k === "all" || (k === "open" ? open.includes(stageOf(j)) : stageOf(j) === k);
  const order = (k, l) => (k === "open" ? open.flatMap((x) => order(x, l.filter((j) => stageOf(j) === x))) : k === "waiting" ? [...l].sort((a, b) => new Date(a.createdAt) - new Date(b.createdAt)) : k === "scheduled" ? [...l].sort((a, b) => new Date(a.scheduledFor || 0) - new Date(b.scheduledFor || 0)) : l);
  const opts = [["open", "Open"], ...STAGES, ["all", "All"]].map(([k, l]) => [k, l, found.filter((j) => inF(j, k)).length]);
  const list = order(f, found.filter((j) => inF(j, f)));
  const label = opts.find(([k]) => k === f)[1].toLowerCase();
  const col = (k, l) => { const x = order(k, found.filter((j) => stageOf(j) === k)); return <div key={k} className="o-col"><h2>{l} <i>{x.length}</i></h2><Card className="list">{x.length ? x.slice(0, 30).map((j) => <JobRow key={j.id} j={j} />) : <Empty>None</Empty>}</Card></div>; };
  return <div className="o-page" style={{ gap: 14 }}>
    <Search value={q} onChange={(x) => { setQ(x); setN(40); }} placeholder="Search address, customer or driver" />
    <Seg label="Show jobs" value={f} onChange={(k) => { setF(k); setN(40); }} options={opts} />
    <Loaded r={o.jobs} what="jobs">{() => <>
      {board && f === "open" && <div className="o-board">{STAGES.slice(0, 3).map(([k, l]) => col(k, l))}</div>}
      <div className={board && f === "open" ? "o-boardlist" : ""}><Card className="list">{list.length ? list.slice(0, n).map((j) => <JobRow key={j.id} j={j} />) : <Empty>{q.trim() ? `No ${f === "all" ? "" : `${label} `}jobs match “${q.trim()}”.` : `No ${f === "all" ? "" : `${label} `}jobs.`}</Empty>}</Card>
        {list.length > n && <div style={{ marginTop: 12 }}><Btn full onClick={() => setN(n + 40)}>Show more</Btn></div>}</div>
      <p className="o-note" style={{ marginTop: 12 }}>Shows the latest 150 jobs, plus anything still scheduled.</p></>}</Loaded>
  </div>;
}

// ---------- live map ----------
const PIN = { waiting: "#FFB020", scheduled: "#4C9BFF", active: "#3DDC84" };
const freshLoc = (t) => t && Date.now() - new Date(t).getTime() < 15 * 60e3;
export function MapPanel({ height = 340, bare }) {
  const o = useOwner(), nav = useNav();
  const soon = new Set((o.live.data?.jobs || []).map((j) => j.id));
  const jobs = [...o.waiting, ...o.active, ...o.upcoming].filter((j) => soon.has(j.id));
  // Two jobs at one address sit on the same spot, so they share one pin that opens both.
  const spots = {};
  for (const j of jobs) if (j.lat != null && j.lng != null) (spots[`${Number(j.lat).toFixed(4)},${Number(j.lng).toFixed(4)}`] ||= []).push(j);
  const markers = [...Object.values(spots).map((l) => ({ lat: l[0].lat, lng: l[0].lng, label: l.length > 1 ? `${l.length} jobs` : `$${Math.round(l[0].price)}`, color: PIN[stageOf(l[0])],
      onClick: () => (l.length > 1 ? nav.open("double", l.map((j) => j.id)) : nav.open("job", l[0].id)) })),
    ...(o.live.data?.drivers || []).filter((x) => x.lat != null && freshLoc(x.seenAt)).map((x) => ({ lat: x.lat, lng: x.lng, kind: "truck", pulse: x.busy > 0, name: (x.name || "Driver").split(" ")[0] }))];
  const map = <Suspense fallback={<div style={{ height }} />}><LiveMap height={height} markers={markers} fit={markers.length > 0} /></Suspense>;
  if (bare) return <div className="o-map">{map}</div>;
  return <Loaded r={o.live} what="the map">{(d) => <Card><div className="o-map">{map}</div>
    <div className="o-legend"><span><i style={{ background: PIN.waiting }} />Waiting</span><span><i style={{ background: PIN.active }} />In progress</span><span><i style={{ background: PIN.scheduled }} />Scheduled, next 12 hours</span><span><Icon name="truck" s={15} />Driver</span></div>
    <p className="o-note" style={{ marginTop: 10 }}>{markers.length ? "Tap a price to open the job. " : "No open jobs or drivers sharing their location. "}Updated {new Date(d.at).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" })}, every 20 seconds.</p></Card>}</Loaded>;
}
export const driverLine = (x) => [x.online ? `Online ${ago(x.onlineSince)}`.trim() : "Offline", x.busy ? plural(x.busy, "job") : x.online && x.activeAt ? `idle ${ago(x.activeAt)}` : null,
  x.seenAt ? (freshLoc(x.seenAt) ? "location live" : `last location ${when(x.seenAt)}`) : "no location yet", x.truck].filter(Boolean).join(" · ");
export function DriversNow() {
  const o = useOwner(), nav = useNav();
  return <Loaded r={o.live} what="drivers">{(d) => <Card className="list">{d.drivers.length ? d.drivers.map((x) => <Row key={x.id} icon="truck" tone={x.online ? "good" : ""} title={x.name || "Driver"} sub={driverLine(x)} onClick={() => nav.open("driver", x)} />) : <Empty>No drivers online.</Empty>}</Card>}</Loaded>;
}
export function CustomersNow() {
  const o = useOwner(), nav = useNav();
  return <Loaded r={o.live} what="customers">{(d) => <Card className="list">{(d.customersActive || []).length ? d.customersActive.map((c) => <Row key={c.id} icon="user" tone="good" title={c.name || "Customer"} sub={minsSince(c.seenAt) ? `Active ${ago(c.seenAt)} ago` : "Active now"} onClick={() => nav.open("customer", c)} />) : <Empty>No customers in the app right now.</Empty>}</Card>}</Loaded>;
}
export function TodayStats({ go }) {
  const o = useOwner();
  return <Loaded r={o.live} what="today's numbers">{(d) => { const t = d.today || {}; return <Stats>
    <Stat label="Booked" value={t.jobsBooked ?? 0} sub={`${t.jobsCompleted ?? 0} of them done`} onClick={() => go("jobs")} />
    <Stat label="Customers paid" value={money(t.gross)} sub="With tips" onClick={() => go("money")} />
    <Stat label="DRIFT's cut" value={money(t.driftRevenue)} tone="good" sub="Before card fees" onClick={() => go("money")} />
    <Stat label="New customers" value={t.newCustomers ?? 0} sub={t.newDrivers ? `And ${plural(t.newDrivers, "new driver")}` : "No new drivers"} onClick={() => go("people")} /></Stats>; }}</Loaded>;
}

// ---------- people ----------
export function DriversPanel() {
  const o = useOwner(), nav = useNav(), [q, setQ] = useState(""), [f, setF] = useState("all");
  return <Loaded r={o.drivers} what="drivers">{({ drivers }) => {
    const TEST = { all: () => true, online: (d) => d.is_online, review: (d) => d.license === "pending" || d.registration === "pending", alerts: (d) => !d.notificationsOn, payout: (d) => !payoutSetUp(d), suspended: (d) => d.suspended };
    const found = drivers.filter((d) => `${d.name} ${d.email} ${d.phone} ${d.truck}`.toLowerCase().includes(q.trim().toLowerCase())), shown = found.filter(TEST[f]);
    return <div className="o-page" style={{ gap: 14 }}>
      <Stats><Stat label="Can get job alerts" value={`${drivers.filter((d) => d.notificationsOn).length} of ${drivers.length}`} sub="Notifications on" /><Stat label="Have the app" value={`${drivers.filter((d) => d.appInstalled).length} of ${drivers.length}`} sub="On their home screen" /></Stats>
      <Search value={q} onChange={setQ} placeholder="Search drivers" />
      <Seg label="Show drivers" value={f} onChange={setF} options={[["all", "All"], ["online", "Online"], ["review", "Documents to review"], ["alerts", "Alerts off"], ["payout", "No payout info"], ["suspended", "Suspended"]].map(([k, l]) => [k, l, found.filter(TEST[k]).length])} />
      <Card className="list">{shown.length ? shown.map((d) => <Row key={d.id} title={d.name || d.email || "Driver"} sub={[d.truck, plural(d.jobsDone, "job"), `${money(d.earned)} earned`, !d.notificationsOn && "alerts off", !payoutSetUp(d) && "no payout info", (d.license === "pending" || d.registration === "pending") && "documents to review"].filter(Boolean).join(" · ")}
        right={<Pill v={d.suspended ? ["Suspended", "bad"] : d.is_online ? ["Online", "good"] : ["Offline"]} />} onClick={() => nav.open("driver", d)} />) : <Empty>No drivers match.</Empty>}</Card></div>; }}</Loaded>;
}
export function CustomersPanel() {
  const nav = useNav(), r = useLoad("customers"), [q, setQ] = useState(""), [n, setN] = useState(40), [f, setF] = useState("all");
  return <Loaded r={r} what="customers">{({ customers }) => {
    const TEST = { all: () => true, plowed: (c) => c.completed > 0, booked: (c) => c.jobs > 0 && !c.completed, never: (c) => !c.jobs };
    const found = customers.filter((c) => `${c.name} ${c.email} ${c.phone}`.toLowerCase().includes(q.trim().toLowerCase())), shown = found.filter(TEST[f]);
    return <div className="o-page" style={{ gap: 14 }}><Search value={q} onChange={(x) => { setQ(x); setN(40); }} placeholder="Search customers" />
      <Seg label="Show customers" value={f} onChange={(k) => { setF(k); setN(40); }} options={[["all", "All"], ["plowed", "Got plowed"], ["booked", "Booked, not plowed"], ["never", "Never booked"]].map(([k, l]) => [k, l, found.filter(TEST[k]).length])} />
      <Card className="list">{shown.length ? shown.slice(0, n).map((c) => <Row key={c.id} title={c.name || c.email || "Customer"} sub={[c.phone, c.jobs ? `${plural(c.jobs, "booking")}, ${c.completed} done` : "never booked", `joined ${day(c.created_at)}`].filter(Boolean).join(" · ")} right={c.spent ? money(c.spent) : null} onClick={() => nav.open("customer", c)} />) : <Empty>No customers match.</Empty>}</Card>
      {shown.length > n && <Btn full onClick={() => setN(n + 40)}>Show more</Btn>}</div>; }}</Loaded>;
}
function CustomerSheet({ v, onClose, z }) {
  const r = useLoad("customers"), o = useOwner(), c = r.data?.customers.find((x) => x.id === v.id) || (v.email ? v : null), nm = c?.name || c?.email || v.name || "Customer";
  const jobs = (o.jobs.data?.jobs || []).filter((j) => j.customer_id === v.id).map((j) => j.id), mine = o.jobList.filter((j) => jobs.includes(j.id));
  return <Sheet title={nm} onClose={onClose} z={z}>
    {c ? <Facts rows={[["Email", c.email || "—"], ["Phone", c.phone ? <a href={`tel:${c.phone}`} style={{ color: "var(--main)" }}>{c.phone}</a> : "—"], ["Joined", day(c.created_at)], ["Came from", c.ref_source || "No link"], ["Bookings", c.jobs ?? "—"], ["Done", c.completed ?? "—"], ["Spent", c.spent != null ? money(c.spent) : "—"]]} />
      : r.error ? <p className="o-err">Couldn't load details: {r.error}</p> : <Empty>{r.data ? "No customer record found." : "Loading…"}</Empty>}
    <h3>Recent jobs</h3><Card className="list">{mine.length ? mine.map((j) => <JobRow key={j.id} j={j} />) : <Empty>None in the latest 150 jobs.</Empty>}</Card></Sheet>;
}
function DriverSheet({ v, onClose, z }) {
  const o = useOwner(), ui = useUi(), nav = useNav(), r = useLoad("driver", { id: v.id }), [busy, setBusy] = useState(false);
  const row = (o.drivers.data?.drivers || []).find((x) => x.id === v.id);
  const act = async (fn, ok) => { setBusy(true); try { await fn(); ui.say(ok); await Promise.all([r.reload(), o.refresh("drivers", "live", "summary")]); } catch (e) { fail(ui, "That didn't save")(e); } setBusy(false); };
  const review = async (doc, status) => {
    let note = null;
    if (status === "rejected") { const a = await ui.confirm({ title: "Reject this document?", yes: "Reject", danger: true, input: { label: "Reason (the driver sees this)", value: "Photo is blurry. Please upload a clearer one." } }); if (!a) return; note = a.text; }
    act(() => api("review-document", { id: doc.id, status, note }), status === "approved" ? "Approved." : "Rejected. The driver will see your reason.");
  };
  const suspend = async (p, on) => {
    if (on && !(await ui.confirm({ title: `Suspend ${p.name || "this driver"}?`, yes: "Suspend", danger: true, body: "They go offline and can't see or accept jobs until you restore them." }))) return;
    act(() => api("suspend", { id: p.id, suspended: on }), on ? "Driver suspended." : "Driver restored.");
  };
  const del = async (p) => {
    if (!(await ui.confirm({ title: `Delete ${p.name || p.email || "this driver"}?`, yes: "Delete for good", no: "Keep driver", danger: true, body: "This removes their login and access for good. Their past jobs stay on the books. This can't be undone." }))) return;
    setBusy(true); try { await api("deleteDriver", { id: p.id }); ui.say("Driver deleted."); o.refresh("drivers", "live", "payouts", "summary"); onClose(); } catch (e) { fail(ui, "Couldn't delete")(e); setBusy(false); }
  };
  return <Sheet title={r.data?.profile?.name || v.name || "Driver"} sub={r.data?.profile?.truck || v.truck || undefined} onClose={onClose} z={z}><Loaded r={r} what="this driver">{(d) => { const p = d.profile; return <>
    <div className="o-pills">{p.suspended ? <Pill v={["Suspended", "bad"]} /> : <Pill v={p.is_online ? ["Online", "good"] : ["Offline"]} />}{row && <Pill v={row.notificationsOn ? [`Alerts on${row.deviceCount > 1 ? `, ${row.deviceCount} phones` : ""}`, "good"] : ["Alerts off", "warn"]} />}{row && <Pill v={row.appInstalled ? ["Has the app", "good"] : ["No app"]} />}{row?.level && <Pill v={[row.level[0].toUpperCase() + row.level.slice(1), "info"]} />}</div>
    <div className="o-actions"><Btn icon="bell" kind="main" disabled={p.suspended} onClick={() => nav.open("message", { audience: "one_driver", driverId: p.id })}>Message</Btn>{p.phone && <a className="o-btn" style={{ textDecoration: "none" }} href={`tel:${p.phone}`}><Icon name="phone" s={18} />Call</a>}</div>
    <h3>Details</h3><Facts rows={[["Phone", p.phone || "—"], ["Email", p.email || "—"], ["Equipment", (p.tools || []).join(", ") || "—"], ["Works within", p.home_radius_mi ? `${p.home_radius_mi} miles` : "Any distance"], ["Joined", day(p.created_at)], ["Rating", p.rating ? `${Number(p.rating).toFixed(1)} (${p.ratings_count || 0})` : "No ratings yet"], ["Jobs done", p.jobs_count || 0], row && ["Earned", money(row.earned)],
      ["Late cancels", `${p.late_cancels || 0}${(p.late_cancels || 0) >= 3 ? ", consider suspending" : ""}`]]} />
    <p className="o-note" style={{ marginTop: 6 }}>Late cancels are scheduled jobs dropped within 3 hours, or a missed check-in.</p>
    <h3>How they get paid</h3><Facts rows={[["Sends to", p.payout_method && p.payout_method !== "bank" ? `${METHOD[p.payout_method] || p.payout_method}: ${p.payout_handle || "no handle saved"}` : "Not set up"],
      p.stripe_account_id && ["Stripe", d.stripeStatus?.ready ? "Ready" : `In progress${d.stripeStatus?.due?.length ? `, needs ${d.stripeStatus.due.join(", ")}` : ""}`]]} />
    <h3>Documents</h3>{d.documents.length ? <div className="o-page" style={{ gap: 12 }}>{d.documents.map((doc) => <Card key={doc.id}><div className="o-sechead"><b>{doc.kind ? doc.kind[0].toUpperCase() + doc.kind.slice(1) : "Document"}</b><Doc v={doc.status} /></div>
      <p className="o-note">Uploaded {when(doc.uploaded_at)}</p>{doc.url && (/\.pdf$/i.test(doc.path || "") ? <a href={doc.url} target="_blank" rel="noopener" style={{ color: "var(--main)", fontWeight: 600 }}>Open PDF</a> : <div style={{ height: 210, borderRadius: 12, overflow: "hidden" }}><ZoomImage fill src={doc.url} alt={doc.kind || "Document"} /></div>)}
      {doc.note && <p className="o-note" style={{ marginTop: 10 }}>Note: {doc.note}</p>}
      <div className="o-actions">{doc.status !== "rejected" && <Btn kind="danger" disabled={busy} onClick={() => review(doc, "rejected")}>Reject</Btn>}{doc.status !== "approved" && <Btn kind="main" disabled={busy} onClick={() => review(doc, "approved")}>Approve</Btn>}</div></Card>)}</div> : <Empty>No documents uploaded yet.</Empty>}
    <h3>Reviews</h3><Card className="list">{(d.reviews || []).length ? d.reviews.map((x) => <Row key={x.id} title={<span aria-label={plural(x.stars, "star")}>{"★".repeat(x.stars)}{"☆".repeat(Math.max(0, 5 - x.stars))}</span>} sub={`${x.comment ? `${x.comment} · ` : ""}${x.rater || "Customer"}, ${when(x.created_at)}`} />) : <Empty>No reviews yet.</Empty>}</Card>
    {(d.backouts || []).length > 0 && <><h3>Dropped scheduled jobs</h3><Card className="list">{d.backouts.map((b, i) => <Row key={i} title={b.reason === "no_checkin" ? "Missed check-in" : "Backed out"} sub={when(b.created_at)} right={<Pill v={b.late ? ["Late", "bad"] : ["In time"]} />} />)}</Card></>}
    <h3>Jobs</h3><Card className="list">{d.jobs.length ? d.jobs.map((j) => <Row key={j.id} title={street(j.address)} sub={`${when(j.created_at)} · ${statusOf({ ...j, payment: j.payment_status, driver: p.name })[0]}`} right={<>{money(Number(j.driver_pay) + Number(j.tip || 0))}{j.status === "completed" && <Payout v={j.payout_status} />}</>} onClick={o.jobList.some((x) => x.id === j.id) ? () => nav.open("job", j.id) : undefined} />) : <Empty>No jobs yet.</Empty>}</Card>
    <h3>Signed agreements</h3><Card className="list">{d.agreements.length ? d.agreements.map((a, i) => <Row key={i} title={a.role === "driver" ? "Independent contractor agreement" : "Customer terms and release"} sub={<>Version {a.version} · agreed {when(a.accepted_at)} · recorded {when(a.recorded_at)}<br />{a.user_agent}</>} />) : <Empty>None recorded.</Empty>}</Card>
    <h3>Access</h3><p className="o-note">Suspended drivers can't see or accept jobs. Deleting is permanent.</p>
    <div className="o-actions" style={{ marginTop: 0 }}>{p.suspended ? <Btn kind="main" disabled={busy} onClick={() => suspend(p, false)}>Restore driver</Btn> : <Btn kind="danger" disabled={busy} onClick={() => suspend(p, true)}>Suspend</Btn>}<Btn kind="danger" disabled={busy} onClick={() => del(p)}>Delete driver</Btn></div></>; }}</Loaded></Sheet>;
}

// ---------- money ----------
export function MoneyPanel() {
  const o = useOwner(), [range, setRange] = useState("last7");
  return <Loaded r={o.summary} what="money">{(d) => { const m = d.money[range]; return <div className="o-page" style={{ gap: 12 }}>
    <Seg label="Period" value={range} onChange={setRange} options={[["last7", "7 days"], ["last30", "30 days"], ["allTime", "All time"]]} />
    <Stats><Stat label="You made (est.)" value={money(m.profitEst)} tone="good" sub="DRIFT's cut minus card fees" /><Stat label="Customers paid" value={money(m.gross)} sub={`${plural(m.jobs, "charged job")} · ${money(m.tips)} tips on top${m.refunds ? ` · ${money(m.refunds)} refunded` : ""}`} />
      <Stat label="Drivers' share" value={money(m.driverPay)} sub="80% of offers plus call-out fees. Tips are extra." /><Stat label="DRIFT's cut" value={money(m.driftRevenue)} sub="$5 fee plus 20% of each offer" /><Stat label="Card fees (est.)" value={money(m.stripeFeesEst)} sub="2.9% + 30¢ a charge. Exact in Stripe." />
      {d.stripeBalance && <Stat label={`In Stripe${d.stripeBalance.livemode ? "" : " (test mode)"}`} value={money(d.stripeBalance.available)} sub={`${money(d.stripeBalance.pending)} still clearing`} />}</Stats></div>; }}</Loaded>;
}
export function PayoutsPanel() {
  const o = useOwner(), ui = useUi(), [busy, setBusy] = useState(null);
  const heldFor = (name) => (o.watch.data?.held || []).filter((h) => h.driver === name).length;
  const pay = async (r) => {
    const how = METHOD[r.method] || r.method, held = heldFor(r.name);
    const a = await ui.confirm({ title: `Did you send ${money(r.owed)}?`, yes: "Yes, mark paid", no: "Not yet", input: { label: "Transaction note (optional)", placeholder: "Venmo confirmation number" },
      body: <>Send it to <b>{r.name}</b> in {how} at <b>{r.handle}</b> first. This doesn't move money. It records the payment and tells the driver they've been paid.{held > 0 && <><br /><br /><b>{plural(held, "job")} on hold is included in this amount.</b> Check {held === 1 ? "it" : "them"} before you pay.</>}</> });
    if (!a) return; setBusy(r.id);
    try { await api("mark-paid", { id: r.id, amount: r.owed, method: r.method, handle: r.handle, reference: a.text }); ui.say(`Marked paid: ${money(r.owed)} to ${r.name}.`); await o.refresh("payouts", "jobs", "watch", "summary"); } catch (e) { fail(ui, "Couldn't mark paid")(e); }
    setBusy(null);
  };
  const copy = async (h) => ui.say((await copyText(h)) ? `Copied ${h}` : `Couldn't copy. It's ${h}`);
  return <Loaded r={o.payouts} what="driver payouts">{(d) => { const rows = d.drivers || [], owed = rows.filter((r) => r.owed > 0), rest = rows.filter((r) => !(r.owed > 0)), unset = (o.drivers.data?.drivers || []).filter((x) => !payoutSetUp(x)).length;
    return <div className="o-page" style={{ gap: 12 }}><Stats><Stat label="Owed to drivers" value={money(d.totalOwed)} tone={d.totalOwed > 0 ? "warn" : "good"} sub="With tips" /><Stat label="Set up to get paid" value={rows.length} sub={unset ? `${plural(unset, "driver")} not set up` : "Every driver"} /></Stats>
      {o.summary.data && o.summary.data.jobs.owedToDrivers > d.totalOwed && <p className="o-warn" style={{ margin: "0" }}>Finished driver pay adds up to {money(o.summary.data.jobs.owedToDrivers)} before tips, which is more than the total here. A driver you owe hasn't added payout info yet.</p>}
      {owed.map((r) => <Card key={r.id}><div className="o-sechead"><div><b style={{ fontSize: 17 }}>{r.name}</b><div style={{ color: "var(--mid)", fontSize: 14 }}>{plural(r.owedJobs, "job")}{r.phone ? ` · ${r.phone}` : ""}</div></div><strong style={{ font: "800 28px/1 'Big Shoulders Display',sans-serif" }}>{money(r.owed)}</strong></div>
        <Facts rows={[[METHOD[r.method] || r.method, r.handle || <span style={{ color: "var(--bad)" }}>No handle saved</span>], ["Paid so far", money(r.paidToDate)], ["Last paid", r.lastPaidAt ? day(r.lastPaidAt) : "Never"]]} />
        <div className="o-actions">{r.handle && <Btn icon="doc" onClick={() => copy(r.handle)}>Copy handle</Btn>}<Btn kind="main" busy={busy === r.id} disabled={!r.handle || !!busy} onClick={() => pay(r)}>Mark paid</Btn></div></Card>)}
      {!owed.length && <Card><Empty>{rows.length ? "Everyone's paid up." : "No drivers have added payout info yet."}</Empty></Card>}
      {rest.length > 0 && <Section title="Paid up"><Card className="list">{rest.map((r) => <Row key={r.id} title={r.name} sub={`${METHOD[r.method] || r.method}: ${r.handle || "no handle saved"} · last paid ${r.lastPaidAt ? day(r.lastPaidAt) : "never"}`} right={money(r.paidToDate)} />)}</Card></Section>}</div>; }}</Loaded>;
}

// ---------- messages ----------
const PRESETS = { online_drivers: [["Jobs waiting — get moving", "Open jobs right now in your area. Open DRIFT to grab them."]],
  drivers: [["Storm tonight — get online", "Snow's coming to Duluth. Go online in DRIFT and earn while it falls."], ["Payday reminder", "Payouts go out Monday. Make sure your payout method is set in DRIFT."]],
  customers: [["Snow's coming — book your plow", "A storm's headed for Duluth. Book your driveway now so a driver's lined up."], ["Beat the rush", "Big snow forecast. Book early in DRIFT — drivers fill up fast once it starts."]] };
const AUD = [["online_drivers", "Drivers online now"], ["drivers", "All drivers"], ["one_driver", "One driver"], ["customers", "All customers"]];
export function MessagePanel({ start = {}, onSent }) {
  const o = useOwner(), ui = useUi(), first = start.preset != null ? PRESETS[start.audience]?.[start.preset] : null;
  const [aud, setAud] = useState(start.audience || "online_drivers"), [id, setId] = useState(start.driverId || ""), [title, setTitle] = useState(first?.[0] || ""), [body, setBody] = useState(first?.[1] || ""), [busy, setBusy] = useState(false), [res, setRes] = useState(null);
  const one = aud === "one_driver", drivers = [...(o.drivers.data?.drivers || [])].filter((d) => !d.suspended).sort((a, b) => (a.name || a.email || "").localeCompare(b.name || b.email || "")), who = drivers.find((d) => d.id === id);
  const ready = !!(title.trim() && body.trim() && (!one || who?.notificationsOn));
  const send = async () => {
    const to = one ? who.name || who.email : AUD.find(([k]) => k === aud)[1].toLowerCase();
    if (!(await ui.confirm({ title: `Send to ${to}?`, yes: "Send now", body: <><b>{title.trim()}</b><br />{body.trim()}</> }))) return;
    setBusy(true); setRes(null);
    try { const r = await api("broadcast", { audience: aud, title: title.trim(), body: body.trim(), ...(one ? { driverId: id } : {}) });
      const msg = one ? (r.sent ? `Sent to ${r.name}.` : r.note) : r.sent ? `Sent to ${plural(r.sent, "person", "people")}. ${r.reachable} of ${r.recipients} have alerts on.` : r.note || "Nobody in that group has alerts on, so nothing was sent.";
      if (r.sent) { setTitle(""); setBody(""); } if (r.sent && onSent) { ui.say(msg); onSent(); return; } setRes({ ok: !!r.sent, msg }); } catch (e) { setRes({ msg: `Couldn't send: ${e.message}` }); }
    setBusy(false);
  };
  return <div><Seg label="Send to" value={aud} onChange={(k) => { setAud(k); setRes(null); }} options={AUD} />
    {one && <label className="o-label">Driver<select className="o-in" value={id} onChange={(e) => { setId(e.target.value); setRes(null); }}><option value="">{o.drivers.data ? "Pick a driver" : o.drivers.error ? "Couldn't load drivers" : "Loading drivers…"}</option>{drivers.map((d) => <option key={d.id} value={d.id}>{(d.name || d.email || "Driver") + (d.notificationsOn ? "" : " (alerts off)")}</option>)}</select></label>}
    {one && who && !who.notificationsOn && <p className="o-err" style={{ marginTop: 8 }}>Alerts are off for {who.name || "this driver"}, so this won't reach them. {who.phone ? `Text or call ${who.phone}.` : "There's no phone number on file."}</p>}
    {PRESETS[aud] && <div style={{ marginTop: 14 }}><p className="o-note" style={{ margin: "0 0 6px" }}>Start from</p><Seg label="Ready-made messages" value={null} onChange={(i) => { setTitle(PRESETS[aud][i][0]); setBody(PRESETS[aud][i][1]); setRes(null); }} options={PRESETS[aud].map((p, i) => [i, p[0]])} /></div>}
    <label className="o-label">Title<input className="o-in" value={title} maxLength={80} onChange={(e) => { setTitle(e.target.value); setRes(null); }} placeholder="Storm tonight, get online" /></label>
    <label className="o-label">Message<textarea className="o-in" rows={3} value={body} maxLength={180} onChange={(e) => { setBody(e.target.value); setRes(null); }} /></label>
    <p className="o-note" style={{ margin: "6px 0 14px" }}>{body.length} of 180. Only people with notifications on get it.</p>
    <Btn full kind="main" icon="send" busy={busy} disabled={!ready} onClick={send}>Review and send</Btn>
    {res && <p role="alert" className={res.ok ? "" : "o-err"} style={{ marginTop: 12, fontWeight: 600, color: res.ok ? "var(--good)" : undefined }}>{res.msg}</p>}</div>;
}
const MessageSheet = ({ v, onClose, z }) => <Sheet title="Send a message" sub="Shows up as a notification on their phone" onClose={onClose} z={z}><MessagePanel start={v || {}} onSent={onClose} /></Sheet>;
export function SnowPanel() {
  const ui = useUi(), f = useLoad("snow-forecast"), [who, setWho] = useState("customers"), [title, setTitle] = useState(""), [body, setBody] = useState(""), [busy, setBusy] = useState(false), [res, setRes] = useState(null);
  const send = async () => {
    if (!(await ui.confirm({ title: `Send to ${who === "all" ? "everyone" : `all ${who}`}?`, yes: "Send now", body: <><b>{title.trim()}</b><br />{body.trim()}</> }))) return; setBusy(true); setRes(null);
    try { const r = await api("snow-alert", { title: title.trim(), body: body.trim(), audience: who }); setRes({ ok: true, msg: `Sent to ${plural(r.customers || 0, "customer phone")} and ${plural(r.drivers || 0, "driver phone")}.` }); setTitle(""); setBody(""); } catch (e) { setRes({ msg: `Couldn't send: ${e.message}` }); } setBusy(false);
  };
  return <div><Loaded r={f} what="the forecast">{(x) => <Stats><Stat label="Next 12 hours" value={`${x.next12}"`} /><Stat label="Next 24 hours" value={`${x.next24}"`} /><Stat label="Next 36 hours" value={`${x.next36}"`} /></Stats>}</Loaded>
    <p className="o-note" style={{ margin: "10px 0 14px" }}>Duluth snow from the National Weather Service. An alert goes out by itself around 3 PM when 2" or more is expected in the next 24 hours, once a day at most.</p>
    <Seg label="Send snow alert to" value={who} onChange={setWho} options={[["customers", "Customers"], ["drivers", "Drivers"], ["all", "Everyone"]]} />
    <label className="o-label">Alert title<input className="o-in" value={title} maxLength={80} onChange={(e) => { setTitle(e.target.value); setRes(null); }} placeholder={'Snow\'s coming, 4 to 6" tonight'} /></label><label className="o-label">Alert message (optional)<input className="o-in" value={body} maxLength={160} onChange={(e) => { setBody(e.target.value); setRes(null); }} placeholder="Book now to get in line before the rush." /></label>
    <div style={{ marginTop: 14 }}><Btn full kind="main" icon="snowflake" busy={busy} disabled={!title.trim()} onClick={send}>Send snow alert</Btn></div>{res && <p role="alert" className={res.ok ? "" : "o-err"} style={{ marginTop: 12, fontWeight: 600, color: res.ok ? "var(--good)" : undefined }}>{res.msg}</p>}</div>;
}

// ---------- reports ----------
function Bars({ title, days, field, fmt = (v) => v }) {
  const [on, setOn] = useState(null), vals = days.map((d) => d[field] || 0), max = Math.max(1, ...vals), d = on == null ? null : days[on], lab = (k) => new Date(`${k}T12:00:00`).toLocaleDateString(undefined, { month: "short", day: "numeric" });
  return <Card><div className="o-statl">{title}</div><strong style={{ font: "800 28px/1.1 'Big Shoulders Display',sans-serif", display: "block", marginTop: 4 }}>{fmt(d ? d[field] || 0 : vals.reduce((a, b) => a + b, 0))}</strong><small style={{ color: "var(--dim)" }}>{d ? lab(d.day) : `Total, last ${days.length} days`}</small>
    <div className="o-bars">{days.map((x, i) => <button type="button" key={x.day} className={on != null && on !== i ? "dim" : ""} aria-label={`${lab(x.day)}: ${fmt(vals[i])}`} aria-pressed={on === i} onClick={() => setOn(on === i ? null : i)}><i style={{ height: vals[i] ? `${Math.max(4, (vals[i] / max) * 100)}%` : 0 }} /></button>)}</div><div className="o-axis"><span>{lab(days[0].day)}</span><span>Today</span></div></Card>;
}
export function TrafficPanel() {
  const r = useLoad("activity", { days: 14 });
  return <Loaded r={r} what="visitors">{({ days }) => { const t = days[days.length - 1] || {}, y = days[days.length - 2] || {}, vs = (k) => `${y[k] ?? 0} yesterday`; return <div className="o-page" style={{ gap: 12 }}><Stats><Stat label="Visitors today" value={t.visitors ?? 0} sub={vs("visitors")} /><Stat label="Customers active" value={t.customers ?? 0} sub={vs("customers")} /><Stat label="Drivers active" value={t.drivers ?? 0} sub={`${t.online ?? 0} went online · ${vs("drivers")}`} /><Stat label="Bookings" value={t.bookings ?? 0} sub={vs("bookings")} /><Stat label="Sign-ups" value={t.signups ?? 0} sub={vs("signups")} /></Stats>
    <div className="o-grid"><Bars title="Visits by phones, added up by day" days={days} field="visitors" /><Bars title="Signed-in people, added up by day" days={days} field="active" /><Bars title="Drivers who went online, added up by day" days={days} field="online" /></div><p className="o-note" style={{ margin: 0 }}>Visitors are phones that opened the site or app, counted once a day. Active means a signed-in customer or driver opened it.</p></div>; }}</Loaded>;
}
export function GrowthPanel() {
  const [n, setN] = useState(30), r = useLoad("trends", { days: n });
  return <div className="o-page" style={{ gap: 12 }}><Seg label="Period" value={n} onChange={setN} options={[[14, "14 days"], [30, "30 days"], [90, "90 days"]]} /><Loaded r={r} what="charts">{({ days }) => <div className="o-grid"><Bars title="Customer sign-ups" days={days} field="customers" /><Bars title="Driver sign-ups" days={days} field="drivers" /><Bars title="Jobs done" days={days} field="completed" /><Bars title="Customers paid, with tips" days={days} field="gross" fmt={money} /></div>}</Loaded></div>;
}
export function TotalsPanel() {
  const o = useOwner();
  return <Loaded r={o.summary} what="totals">{(d) => <Stats><Stat label="Customers" value={d.people.customers} sub={`${d.people.customersInstalled || 0} have the app · ${d.people.customersNotifsOn || 0} alerts on`} /><Stat label="Drivers" value={d.people.drivers} sub={`${d.people.driversOnline} online · ${d.people.driversPayoutsReady} with payout info`} /><Stat label="New in 7 days" value={d.people.newLast7} sub="Customers and drivers" /><Stat label="Suspended drivers" value={d.people.driversSuspended} />
    <Stat label="All bookings" value={d.jobs.total} sub={`${d.jobs.last7} in the last 7 days`} /><Stat label="Open now" value={d.jobs.open} sub="Not counting scheduled" /><Stat label="Done" value={d.jobs.completed} /><Stat label="Canceled or expired" value={d.jobs.cancelled} /><Stat label="Problems" value={d.jobs.failedPayments + d.jobs.disputes + (d.jobs.openIssues || 0)} sub={`${d.jobs.openIssues || 0} reported · ${d.jobs.failedPayments} failed charges · ${d.jobs.disputes} disputes`} tone={d.jobs.openIssues ? "warn" : ""} /></Stats>}</Loaded>;
}
const STEPS = [["visited", "Visited"], ["started", "Started mapping"], ["mapped", "Finished mapping"], ["signedUp", "Made an account"], ["booked", "Booked a plow"], ["completed", "Got plowed"]], pct = (a, b) => (b ? `${Math.round((a / b) * 100)}%` : "—");
const Mini = ({ rows }) => <div className="o-mini">{rows.map(([l, v]) => <div key={l}><b>{v}</b>{l}</div>)}</div>;
export function FunnelPanel() {
  const [n, setN] = useState(14), r = useLoad("activity", { days: n });
  return <div className="o-page" style={{ gap: 12 }}><Seg label="Period" value={n} onChange={setN} options={[[7, "7 days"], [14, "14 days"], [30, "30 days"], [60, "60 days"]]} /><Loaded r={r} what="booking steps">{({ funnel, sources }) => { const top = Math.max(1, ...STEPS.map(([k]) => funnel[k] || 0)); return <><Card>{STEPS.map(([k, l], i) => <div key={k} style={{ padding: "10px 0" }}><div style={{ display: "flex", justifyContent: "space-between", gap: 10 }}><span>{l}</span><span><b>{funnel[k] || 0}</b>{i > 0 && <small style={{ color: "var(--mid)" }}> · {pct(funnel[k] || 0, funnel[STEPS[i - 1][0]] || 0)} of the step before</small>}</span></div><div className="o-meter"><i style={{ width: `${((funnel[k] || 0) / top) * 100}%` }} /></div></div>)}<p className="o-note" style={{ margin: "8px 0 0" }}>The first three steps count phones. The last three count customer accounts.</p></Card>
    <Section title="By link">{sources.length ? <div className="o-grid">{sources.map((s) => <Card key={s.source}><div style={{ display: "flex", justifyContent: "space-between", gap: 10 }}><b style={{ overflowWrap: "anywhere" }}>{s.source}</b><small style={{ color: "var(--mid)", flex: "none" }}>{pct(s.booked, s.visited)} booked</small></div><Mini rows={[["Visited", s.visited], ["Started map", s.started], ["Mapped", s.mapped], ["Accounts", s.signedUp], ["Booked", s.booked], ["Plowed", s.completed]]} /></Card>)}</div> : <Empty>Nothing yet.</Empty>}</Section></>; }}</Loaded></div>;
}
export function LinksPanel() {
  const ui = useUi(), r = useLoad("sources"), [name, setName] = useState(""), slug = name.trim().toLowerCase().replace(/[^a-z0-9]+/g, "-").slice(0, 40).replace(/^-|-$/g, ""), link = slug ? `https://driftplowing.com/?ref=${slug}` : "";
  return <div className="o-page"><Section title="Make a tracking link" note="Use a different one for each Facebook group, ad or flyer, so you can see which ones bring people in."><Card><label className="o-label" style={{ marginTop: 0 }}>Where will you post it?<input className="o-in" value={name} onChange={(e) => setName(e.target.value)} placeholder="Hermantown moms group" /></label>{link && <p style={{ margin: "12px 0", fontWeight: 600, overflowWrap: "anywhere", userSelect: "all" }}>{link}</p>}<div style={{ marginTop: 12 }}><Btn full kind="main" icon="link" disabled={!link} onClick={async () => { const ok = await copyText(link); ui.say(ok ? "Link copied." : "Couldn't copy. Press and hold the link to copy it.", !ok); }}>Copy link</Btn></div></Card></Section>
    <Section title="Where sign-ups come from"><Loaded r={r} what="sign-up sources">{({ sources }) => sources.length ? <div className="o-grid">{sources.map((s) => <Card key={s.source}><div style={{ display: "flex", justifyContent: "space-between", gap: 10 }}><b style={{ overflowWrap: "anywhere" }}>{s.source}</b><b>{money(s.revenue)}</b></div><Mini rows={[["Sign-ups", s.signups], ["Last 7 days", s.last7], ["Customers", s.customers], ["Drivers", s.drivers], ["Got plowed", s.bookedCustomers]]} /></Card>)}</div> : <Empty>Nothing yet.</Empty>}</Loaded></Section></div>;
}
export function PatternsPanel() {
  const o = useOwner(), nav = useNav();
  return <Loaded r={o.watch} what="patterns">{(d) => <div className="o-page"><Section title="Customers who cancel after a driver accepts" note="Two or more times in 45 days. Can mean they're paying someone off the app."><Card className="list">{d.cancelAfterAccept.length ? d.cancelAfterAccept.map((r, i) => <Row key={i} title={r.customer || "Customer"} sub={`Drivers: ${r.drivers.join(", ") || "—"} · last ${when(r.last)}`} right={plural(r.count, "cancel")} />) : <Empty>None.</Empty>}</Card></Section>
    <Section title="Regulars who went quiet" note="Did two or more jobs together, then the customer stopped booking for 3 weeks."><Card className="list">{d.quietPairs.length ? d.quietPairs.map((r, i) => <Row key={i} title={`${r.customer || "Customer"} and ${r.driver || "driver"}`} sub={`Last job ${when(r.lastJob)}`} right={plural(r.jobs, "job")} />) : <Empty>None.</Empty>}</Card></Section>
    <Section title="Finished without the driver tapping Complete" note="The customer confirmed it, or it was charged by itself after 2 hours."><Card className="list">{d.notByDriver.length ? d.notByDriver.map((j) => <Row key={j.id} title={street(j.address)} sub={`${BY[j.by] || j.by} · driver ${j.driver || "—"} · ${when(j.at)}`} right={money(j.price)} onClick={o.jobList.some((x) => x.id === j.id) ? () => nav.open("job", j.id) : undefined} />) : <Empty>None.</Empty>}</Card></Section></div>}</Loaded>;
}
export function ErrorsPanel() {
  const [n, setN] = useState(7), [open, setOpen] = useState(null), r = useLoad("errors", { days: n });
  return <div className="o-page" style={{ gap: 12 }}><Seg label="Period" value={n} onChange={(k) => { setN(k); setOpen(null); }} options={[[1, "24 hours"], [7, "7 days"], [30, "30 days"]]} /><p className="o-note" style={{ margin: 0 }}>Look at server errors first. Those are failed charges, payouts and crashes on DRIFT's side. App errors happened on someone's phone.</p>
    <Loaded r={r} what="errors">{(d) => d.groups.length ? <><p style={{ fontWeight: 600 }}>{plural(d.total, "error")}</p>{d.groups.map((g) => { const k = `${g.kind}|${g.message}`, user = /^User report:/.test(g.message); return <Card key={k}><div className="o-sechead"><Pill v={g.kind === "server" ? ["Server", "bad"] : user ? ["Someone reported this", "info"] : ["App", "warn"]} /><small style={{ color: "var(--mid)" }}>{plural(g.count, "time")} · {plural(g.users, "person", "people")} · last {when(g.lastAt)}</small></div><div style={{ overflowWrap: "anywhere", fontWeight: 500 }}>{g.message}</div><div style={{ marginTop: 12 }}><Btn small aria-expanded={open === k} onClick={() => setOpen(open === k ? null : k)}>{open === k ? "Hide details" : "Details"}</Btn></div>{open === k && <pre className="o-pre">{[g.sample.url && `Page: ${g.sample.url}`, g.sample.role && `Who: ${g.sample.role}`, g.sample.ua && `Phone: ${g.sample.ua}`, g.sample.detail].filter(Boolean).join("\n\n") || "No more details."}</pre>}</Card>; })}</> : <Card><Empty>No errors in this period.</Empty></Card>}</Loaded></div>;
}

const SHEETS = { job: JobSheet, photos: PhotosSheet, refund: RefundSheet, issue: IssueSheet, dispute: DisputeSheet, held: HeldSheet, double: DoubleSheet, driver: DriverSheet, customer: CustomerSheet, message: MessageSheet };
