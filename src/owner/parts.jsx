// Owner dashboard: every feature, written once. The layouts only decide where each one goes.
import React, { Suspense, createContext, lazy, useContext, useEffect, useState } from "react";
import { C } from "../theme.js";
import Icon from "../Icon.jsx";
import ZoomImage from "../ZoomImage.jsx";
import { MAP_ENABLED, plowMapUrl, shovelMapUrl, SHOVEL_COLOR } from "../mapConfig.js";
import { releasePayout, resolveDispute, refundJob, unassignDriver } from "../lib/payments.js";
import { api, money, when, day, ago, minsSince, plural, street, jobWords, METHOD, ISSUE, CAN_CANCEL, digits, stageOf, statusOf, canRefund, payoutSetUp, useLoad, useOwner, useUi,
  Btn, Pill, Status, Payment, Payout, Doc, Seg, Section, Card, Row, Stat, Stats, Facts, Empty, Loaded, Search, Sheet, copyText } from "./core.jsx";
const LiveMap = lazy(() => import("../PropertyMap.jsx").then((m) => ({ default: m.LiveMap })));

// ---------- pop-up sheets: anything can open a job, driver, problem or message ----------
const Nav = createContext(null);
export const useNav = () => useContext(Nav);
export function SheetHost({ go, backRef, children }) {
  const [stack, setStack] = useState([]);
  const open = (type, ref) => setStack((s) => [...s, { type, ref, k: Math.random() }]);
  const close = () => setStack((s) => s.slice(0, -1));
  const nav = { open, close, go: (where) => { setStack([]); go(where); } };
  if (backRef) backRef.current = () => { if (!stack.length) return false; close(); return true; };
  return <Nav.Provider value={nav}>{children}{stack.map((x, i) => {
    const S = SHEETS[x.type]; return S ? <S key={x.k} v={x.ref} onClose={close} z={50 + i} /> : null; })}</Nav.Provider>;
}

// Someone on a job, with call and text one tap away.
export function Person({ role, name, phone, onOpen, text }) {
  const d = digits(phone), sms = d && `sms:${d}${text ? `?&body=${encodeURIComponent(text)}` : ""}`;
  return <div className="o-person"><div><small>{role}</small><b>{onOpen ? <button type="button" className="o-link" onClick={onOpen}>{name}</button> : name}</b>{phone && <small>{phone}</small>}</div>
    {sms && <a className="o-round" href={sms} aria-label={`Text ${name}`}><Icon name="chat" s={20} /></a>}{d && <a className="o-round" href={`tel:${d}`} aria-label={`Call ${name}`}><Icon name="phone" s={20} /></a>}</div>;
}
export function usePeople(j) {
  const o = useOwner();
  return { cust: j && (o.customers.data?.customers || []).find((c) => c.id === j.customerId), drv: j && (o.drivers.data?.drivers || []).find((d) => d.id === j.driverId) };
}
const STEP = (j) => ({ waiting: 0, scheduled: j.driver ? 1 : 0, active: j.status === "plowing" ? 2 : 1, done: 3 })[stageOf(j)];

const fail = (ui, what) => (e) => ui.say(`${what}: ${e.message}`, true);

// The property the way the driver sees it: what the customer outlined, with a second picture
// when there's shoveling too. No picture (or it won't load) = a satellite view with a pin.
function JobMap({ r, kind }) {
  const [bad, setBad] = useState({}), m = r.data;
  const box = (ratio, inside, tag, color) => <div key={tag || "map"} style={{ position: "relative", aspectRatio: ratio, borderRadius: 14, overflow: "hidden", border: "1px solid var(--line)", background: "var(--line)" }}>
    {tag && <span style={{ position: "absolute", top: 8, left: 8, zIndex: 2, padding: "4px 9px", borderRadius: 8, background: "rgba(8,10,14,.72)", color: "#fff", fontSize: 12.5, fontWeight: 600, display: "flex", alignItems: "center", gap: 6, pointerEvents: "none" }}>
      <span style={{ width: 9, height: 9, borderRadius: 3, background: color }} />{tag}</span>}{inside}</div>;
  if (!m) return r.error ? <p className="o-note" style={{ marginTop: 14 }}>Couldn't load the map. <button type="button" className="o-link" onClick={r.reload}>Try again</button></p>
    : <div style={{ marginTop: 14 }} aria-busy="true" aria-label="Loading the map">{box("4 / 3")}</div>;
  const drawn = m.features.length > 0, walkOnly = kind === "sidewalk";
  const main = m.mapImg || (drawn ? (walkOnly ? shovelMapUrl : plowMapUrl)(m.features, m.center) : null);
  const walk = kind === "driveway" && m.shovel ? m.shovelImg || shovelMapUrl(m.features, m.center) : null;
  const two = walk && !bad.walk, ratio = two ? "4 / 5" : "4 / 3";
  const pic = main && !bad.main ? <ZoomImage fill src={main} alt={walkOnly ? "The areas to shovel" : "The driveway to plow"} onError={() => setBad((b) => ({ ...b, main: true }))} />
    : MAP_ENABLED && m.center ? <Suspense fallback={null}><LiveMap center={m.center} height="100%" interactive={false} markers={[{ lng: m.center.lng, lat: m.center.lat, size: 26 }]} /></Suspense> : null;
  if (!pic && !two) return null;
  return <div style={{ marginTop: 14, display: "grid", gridTemplateColumns: pic && two ? "1fr 1fr" : "1fr", gap: 8 }}>
    {pic && box(ratio, pic, two ? "Plow" : null, C.plow)}
    {two && box(ratio, <ZoomImage fill src={walk} alt="The areas to shovel" onError={() => setBad((b) => ({ ...b, walk: true }))} />, "Shovel", SHOVEL_COLOR)}</div>;
}

// ---------- one job ----------
function JobSheet({ v, onClose, z }) {
  const o = useOwner(), ui = useUi(), nav = useNav();
  const map = useLoad("job-map", { id: v }), listed = o.jobList.find((x) => x.id === v);
  const j = listed && { ...listed, ...(map.data ? { zones: map.data.zones, hazards: map.data.hazards, sqft: map.data.sqft, addOns: map.data.addOns, parts: map.data.parts } : {}) };
  const [busy, setBusy] = useState(false), { cust, drv: driver } = usePeople(j);
  if (!j) return <Sheet title="Job" onClose={onClose} z={z}><Empty>This job isn't in the recent list anymore.</Empty></Sheet>;
  const s = stageOf(j), plowN = (j.zones || []).filter((x) => x.mode === "plow").length, pushN = (j.zones || []).filter((x) => x.mode === "push").length;
  const step = STEP(j);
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
  // Something happened to the driver: take them off and send the job back out.
  const unassign = async () => {
    const who = j.driver, started = j.status === "plowing", a = await ui.confirm({ title: `Take ${who} off this job?`, danger: true, yes: "Take them off", no: "Keep them on",
      body: <>{street(j.address)} · {money(j.price)}<br /><br />The job goes back out to every driver nearby{started ? ", and the next driver starts fresh and gets the full pay" : ""}. The customer keeps their spot, is told you're finding a new driver and isn't charged.<br /><br />{who} gets an alert that they're off it{s === "active" ? " and goes offline, unless they have another job going" : ""}. It doesn't count against them.</>,
      input: { label: "What happened? (optional, only you see this)", placeholder: "Truck broke down" } });
    if (!a) return;
    setBusy(true);
    try {
      const r = await unassignDriver(j.id, j.driverId, a.text);
      ui.say(`${who} is off this job. ${r.told ? `${plural(r.told, "other driver phone")} alerted.` : "It's open again, but no driver phones got an alert."}`);
    } catch (e) { fail(ui, "Couldn't take them off")(e); }
    // Always re-read from the server: a saved "no driver" here would hide the next driver.
    await o.refresh("jobs", "live", "scheduled", "watch", "drivers");
    setBusy(false);
  };
  return <Sheet title={street(j.address)} sub={(j.address || "").split(",").slice(1).join(",").trim() || undefined} onClose={onClose} z={z}>
    <div className="o-pills"><Status j={j} />{j.payment && s !== "unfinished" && <Payment v={j.payment} />}</div>
    {step != null && <ol className="o-steps" aria-label="Progress">{["Booked", "Driver", "Plowing", "Done"].map((l, i) => <li key={l} className={i <= step ? "on" : ""} aria-current={i === step ? "step" : undefined}>{l}</li>)}</ol>}
    <JobMap r={map} kind={j.kind || "driveway"} />
    {j.zones && (j.kind || "driveway") === "driveway" && <p className="o-note" style={{ marginTop: 8 }}>{plowN || pushN ? `${plural(plowN, "plow area")}${pushN ? ` · ${plural(pushN, "snow-pile spot")}` : ""}` : "The customer didn't draw plow areas."}{j.hazards?.length ? ` · ${plural(j.hazards.length, "hazard")} marked` : ""}</p>}
    <Facts rows={[
      ["Job", jobWords(j, j.kind || "Driveway plow")],
      j.scheduledFor && ["Scheduled for", when(j.scheduledFor)],
      j.createdAt && ["Booked", when(j.createdAt)],
      j.completedAt && s === "done" && ["Finished", when(j.completedAt)],
      j.sqft ? ["Size", `${Number(j.sqft).toLocaleString()} sq ft`] : null,
    ]} />
    <h3>People</h3>
    <Card className="list"><Person role="Customer" name={j.customer || cust?.name || "Customer"} phone={cust?.phone} onOpen={j.customerId ? () => nav.open("customer", { id: j.customerId, name: j.customer }) : undefined} />
      {j.driver ? <Person role="Driver" name={j.driver} phone={driver?.phone} onOpen={driver ? () => nav.open("driver", driver) : undefined} /> : <div className="o-person"><div><small>Driver</small><b>{s === "waiting" ? `Nobody yet, waiting ${ago(j.createdAt)}` : "Nobody yet"}</b></div></div>}</Card>
    {j.note && <Card className="gap"><small style={{ color: C.mist }}>Customer note</small><div>{j.note}</div></Card>}
    <h3>Money</h3>
    <Facts rows={[
      ...(j.parts || []).map((p) => [`${p.label}${p.sqft ? ` · ${p.sqft.toLocaleString()} sq ft` : ""}`, money(p.amount)]),
      ["Customer total", money(j.price)], j.driverPay != null && ["Driver's pay", money(j.driverPay)], j.fee != null && ["DRIFT's cut", money(j.fee)],
      j.tip ? ["Tip (all to driver)", money(j.tip)] : null, j.refunded ? ["Refunded", money(j.refunded)] : null,
      j.paymentOk != null && s === "scheduled" ? ["Card", j.paymentOk ? "Held" : "Not held"] : null,
      s === "done" && j.payout ? ["Driver payout", <Payout v={j.payout} />] : null,
    ]} />
    {j.refundNote && <p className="o-note" style={{ marginTop: 8, whiteSpace: "pre-line" }}>{j.refundNote}</p>}
    <div className="o-actions">
      {j.photoCount > 0 && <Btn icon="camera" onClick={() => nav.open("photos", j)}>{`See ${plural(j.photoCount, "photo")}`}</Btn>}
      {j.address && !["done", "canceled"].includes(s) && <a className="o-btn" target="_blank" rel="noopener" href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(j.address)}`}><Icon name="pin" s={18} />Directions</a>}
      {s === "waiting" && <Btn icon="bell" kind="main" onClick={() => nav.open("message", { audience: "online_drivers", preset: 0 })}>Alert drivers</Btn>}
      {s === "scheduled" && !j.driver && <Btn icon="bell" kind="main" onClick={() => nav.open("message", { audience: "drivers" })}>Message all drivers</Btn>}
      {canRefund(j) && <Btn icon="undo" onClick={() => nav.open("refund", j)}>Refund</Btn>}
      {j.driver && j.driverId && ["active", "scheduled"].includes(s) && <Btn icon="undo" busy={busy} onClick={unassign}>Take driver off</Btn>}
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
  const live = o.jobList.find((j) => j.id === r.job_id), known = !!live;
  const refundable = canRefund(live?.payment ? live : { payment: r.job?.payment_status, price: r.job?.price, refunded: r.job?.refunded_amount });
  return <Sheet title={ISSUE[r.kind] || r.kind} sub={`${street(r.address)} · ${when(r.created_at)}`} onClose={onClose} z={z}>
    <div className="o-pills">{r.urgent && <Pill v={["Urgent", "bad"]} />}{r.redo && <Pill v={["Wants a redo", "warn"]} />}{r.released && <Pill v={["Driver gave the job back", "warn"]} />}</div>
    {r.note && <Card className="gap"><div>“{r.note}”</div></Card>}
    {r.photoUrls?.length > 0 && <div className="o-photos" style={{ marginTop: 12 }}>{r.photoUrls.map((u, i) => <div className="o-photo" key={i}><ZoomImage fill src={u} alt={`Reported problem ${i + 1}`} /></div>)}</div>}
    <Card className="list gap">{r.customer && <Person role={r.byDriver ? "Customer" : "Customer, reported this"} name={r.customer.name} phone={r.customer.phone} />}{r.driver && <Person role={r.byDriver ? "Driver, reported this" : "Driver"} name={r.driver.name} phone={r.driver.phone} />}</Card>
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
    <p className="o-body">{!j.handoff ? "The customer says it wasn't done. Nobody is charged until you decide. Their note is in the problem report."
      : j.handoff.done ? "The driver says it's done but couldn't finish it in the app. Their note is in the problem report. If the driver was checked in, the customer was asked too, and it's charged after 2 hours without an answer."
      : "The driver says they couldn't do it. Nobody is charged until you decide. Their note is in the problem report."}</p>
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
  const o = useOwner(), jobs = o.jobList.filter((j) => ids.includes(j.id)), { cust } = usePeople(jobs[0]), first = (cust?.name || "").split(" ")[0];
  return <Sheet title="Same address, more than one job" sub={street(jobs[0]?.address)} onClose={onClose} z={z}>
    <p className="o-body">Different job types can both be real. Two of the same type usually means they booked again to change something, so check with the customer before you cancel one.</p>
    <Card className="list gap">{jobs.map((j) => <JobRow key={j.id} j={j} byKind />)}</Card>
    {cust && <Card className="list gap"><Person role="Ask the customer" name={cust.name || "Customer"} phone={cust.phone} text={`Hi${first ? ` ${first}` : ""}, it's DRIFT Plowing. I see ${jobs.length} requests for ${street(jobs[0]?.address)}: ${jobs.map((j) => `${jobWords(j, "job").toLowerCase()} for ${money(j.price)}`).join(" and ")}. Did you want ${jobs.length === 2 ? "both" : "all of them"}, or should I cancel one? You won't be charged for a canceled one.`} /></Card>}</Sheet>;
}
export function openNeed(nav, n) {
  if (n.type === "job") nav.open("job", n.ref.id); else if (n.type === "money") nav.go("money"); else nav.open(n.type, n.ref);
}
export function NeedsList({ limit, onMore, split }) {
  const o = useOwner(), nav = useNav(), list = limit ? o.needs.slice(0, limit) : o.needs;
  if (!o.needsReady) return <Card><p className="o-empty" aria-busy="true">Checking…</p></Card>;
  const rows = (l) => l.map((n) => <Row key={n.key} icon={n.icon} tone={n.bad ? "bad" : "warn"} title={n.title} sub={n.sub} action={n.action} onClick={() => openNeed(nav, n)} />);
  const soon = list.filter((n) => n.rank <= 4), later = list.filter((n) => n.rank > 4);
  if (split && list.length) return <>{o.failed.length > 0 && <p className="o-warn" role="alert">Couldn't check {o.failed.join(", ")}. <button type="button" className="o-link" onClick={() => o.refresh()}>Try again</button></p>}
    <div className="o-page">{soon.length > 0 && <Section title="Do now"><Card className="list need">{rows(soon)}</Card></Section>}{later.length > 0 && <Section title="When you have a minute"><Card className="list">{rows(later)}</Card></Section>}</div></>;
  return <>
    {o.failed.length > 0 && <p className="o-warn" role="alert">Couldn't check {o.failed.join(", ")}. <button type="button" className="o-link" onClick={() => o.refresh()}>Try again</button></p>}
    {list.length ? <Card className="list need">{rows(list)}
      {limit && o.needs.length > limit && <Row icon="plus" title={`${o.needs.length - limit} more`} onClick={onMore} />}</Card>
      : o.failed.length === 0 && <Card className="o-allgood"><span className="o-ico good"><Icon name="check" s={20} /></span><span className="o-main"><b>Nothing needs you right now</b><small>Problems, waiting jobs and driver pay show up here.</small></span></Card>}
  </>;
}

// ---------- jobs ----------
export function JobRow({ j, byKind }) {
  const nav = useNav(), s = stageOf(j), kind = jobWords(j);
  const time = s === "waiting" ? "" : s === "scheduled" ? when(j.scheduledFor) : s === "active" ? "" : when(j.completedAt || j.createdAt);
  const short = s === "waiting" ? [`Waiting ${ago(j.createdAt)}`, "warn"] : s === "scheduled" && !j.driver ? ["No driver", "warn"] : s === "active" && j.status !== "plowing" ? ["On the way", "good"] : s === "unfinished" ? ["Not finished"] : statusOf(j);
  return <button type="button" className="o-row tap" onClick={() => nav.open("job", j.id)}>
    <span className="o-main"><b>{byKind ? kind : street(j.address)}</b><small>{[byKind ? null : kind, time].filter(Boolean).join(" · ")}</small><small>{[j.customer, j.driver && `Driver: ${j.driver}`].filter(Boolean).join(" · ")}</small></span>
    <span className="o-right">{money(j.price)}<Pill v={short} /></span></button>;
}
const matchJob = (j, q) => `${j.address} ${j.customer} ${j.driver} ${jobWords(j, "")}`.toLowerCase().includes(q.trim().toLowerCase());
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
  const o = useOwner(), nav = useNav(), [q, setQ] = useState(""), [f, setF] = useState("all"), [crew, setCrew] = useState("all");
  return <Loaded r={o.drivers} what="drivers">{({ drivers }) => {
    const TEST = { all: () => true, online: (d) => d.is_online, review: (d) => d.license === "pending" || d.registration === "pending", alerts: (d) => !d.notificationsOn, payout: (d) => !payoutSetUp(d), suspended: (d) => d.suspended };
    const kind = (k) => drivers.filter((d) => k === "all" || (d.crew || "plow") === k);
    const found = kind(crew).filter((d) => `${d.company?.name || ""} ${d.name} ${d.email} ${d.phone} ${d.truck}`.toLowerCase().includes(q.trim().toLowerCase())), shown = found.filter(TEST[f]);
    return <div className="o-page" style={{ gap: 14 }}>
      <Stats><Stat label="Can get job alerts" value={`${drivers.filter((d) => d.notificationsOn).length} of ${drivers.length}`} sub="Notifications on" /><Stat label="Have the app" value={`${drivers.filter((d) => d.appInstalled).length} of ${drivers.length}`} sub="On their home screen" /></Stats>
      <Seg label="What they have" value={crew} onChange={setCrew} options={[["all", "Everyone"], ["plow", "Plows"], ["hand", "Snowblowers & shovels"]].map(([k, l]) => [k, l, kind(k).length])} />
      <Search value={q} onChange={setQ} placeholder="Search drivers" />
      <Seg label="Show drivers" value={f} onChange={setF} options={[["all", "All"], ["online", "Online"], ["review", "Documents to review"], ["alerts", "Alerts off"], ["payout", "No payout info"], ["suspended", "Suspended"]].map(([k, l]) => [k, l, found.filter(TEST[k]).length])} />
      <Card className="list">{shown.length ? shown.map((d) => <Row key={d.id} title={d.name || d.email || "Driver"} sub={[d.company?.name, d.truck, plural(d.jobsDone, "job"), `${money(d.earned)} earned`, !d.notificationsOn && "alerts off", !payoutSetUp(d) && "no payout info", (d.license === "pending" || d.registration === "pending") && "documents to review"].filter(Boolean).join(" · ")}
        right={<Pill v={d.suspended ? ["Suspended", "bad"] : d.is_online ? ["Online", "good"] : ["Offline"]} />} onClick={() => nav.open("driver", d)} />) : <Empty>No drivers match.</Empty>}</Card></div>; }}</Loaded>;
}
export function CompaniesPanel() {
  const o = useOwner(), nav = useNav();
  return <Loaded r={o.companies} what="companies">{({ ready, companies }) => <div className="o-page" style={{ gap: 14 }}>
    {!ready ? <Card><Empty>Turn this on by running supabase/companies.sql in Supabase. Until then nobody sees the crew sign-up.</Empty></Card>
      : <Card className="list">{companies.length ? companies.map((c) => <Row key={c.id} title={c.name} sub={`${c.owner.name} · ${plural(c.trucks, "truck")} · ${plural(c.crew.length, "person", "people")} · ${plural(c.jobs, "job")}, ${money(c.earned)}`} right={<Pill v={COMPANY[c.status]} />} onClick={() => nav.open("company", c)} />)
        : <Empty>No plow companies yet. Send them to driftplowing.com/drive.html?crew=company</Empty>}</Card>}</div>}</Loaded>;
}
const COMPANY = { pending: ["Needs approval", "warn"], approved: ["Approved", "good"], paused: ["Paused", "bad"] };
function CompanySheet({ v, onClose, z }) {
  const o = useOwner(), ui = useUi(), nav = useNav(), [busy, setBusy] = useState(false), c = (o.companies.data?.companies || []).find((x) => x.id === v.id) || (v.crew ? v : null);
  if (!c) return null;
  const set = async (status) => {
    if (status === "paused" && !(await ui.confirm({ title: `Pause ${c.name}?`, yes: "Pause", danger: true, body: "Nobody in this crew can take jobs until you approve them again. Jobs they already have stay with them." }))) return;
    setBusy(true); try { await api("review-company", { id: c.id, status }); ui.say(status === "approved" ? `${c.name} is approved.` : `${c.name} is paused.`); await o.refresh("companies", "drivers"); } catch (e) { fail(ui, "That didn't save")(e); } setBusy(false);
  };
  const waiting = c.crew.filter((m) => !m.cleared).length;
  return <Sheet title={c.name} sub={`Signed up ${day(c.createdAt)}`} onClose={onClose} z={z}>
    <div className="o-pills"><Pill v={COMPANY[c.status]} /></div>
    <Card className="list gap"><Person role="Owner" name={c.owner.name} phone={c.owner.phone} onOpen={() => nav.open("driver", { id: c.owner.id, name: c.owner.name })} /></Card>
    <Facts rows={[["Trucks", c.trucks], ["Gets paid by", c.payout ? `${METHOD[c.payout.method] || c.payout.method}: ${c.payout.handle || "no handle saved"}` : "Not set up"], ["Jobs done", c.jobs], ["Earned, with tips", money(c.earned)], ["Who picks jobs", c.selfTake ? "Drivers can, and the owner" : "Only the owner"]]} />
    <h3>Crew</h3>{waiting > 0 && <p className="o-note">{plural(waiting, "person", "people")} can't take jobs yet. Tap a name to check the license.</p>}
    <Card className="list">{c.crew.map((m) => <Row key={m.id} title={m.name} sub={m.role === "owner" ? "Owner" : "Driver"} right={<Pill v={!m.cleared ? ["On hold", "warn"] : m.online ? ["Online", "good"] : ["Offline"]} />} onClick={() => nav.open("driver", { id: m.id, name: m.name })} />)}</Card>
    <div className="o-actions">{c.status !== "paused" && c.status !== "pending" && <Btn kind="danger" disabled={busy} onClick={() => set("paused")}>Pause company</Btn>}{c.status !== "approved" && <Btn kind="main" busy={busy} onClick={() => set("approved")}>Approve company</Btn>}</div>
  </Sheet>;
}
export function CustomersPanel() {
  const nav = useNav(), r = useOwner().customers, [q, setQ] = useState(""), [n, setN] = useState(40), [f, setF] = useState("all");
  return <Loaded r={r} what="customers">{({ customers }) => {
    const TEST = { all: () => true, plowed: (c) => c.completed > 0, booked: (c) => c.jobs > 0 && !c.completed, never: (c) => !c.jobs, both: (c) => c.appInstalled && c.notificationsOn, noalerts: (c) => !c.notificationsOn };
    const has = (t) => customers.filter(t).length, of = `Of ${plural(customers.length, "customer")}`;
    const found = customers.filter((c) => `${c.name} ${c.email} ${c.phone}`.toLowerCase().includes(q.trim().toLowerCase())), shown = found.filter(TEST[f]);
    return <div className="o-page" style={{ gap: 14 }}>
      <Stats lead><Stat label="App + notifications" value={has(TEST.both)} tone="good" sub={of} onClick={() => { setF("both"); setN(40); }} /><Stat label="On Home Screen" value={has((c) => c.appInstalled)} sub={of} /><Stat label="Notifications on" value={has((c) => c.notificationsOn)} sub={of} /></Stats>
      <Search value={q} onChange={(x) => { setQ(x); setN(40); }} placeholder="Search customers" />
      <Seg label="Show customers" value={f} onChange={(k) => { setF(k); setN(40); }} options={[["all", "All"], ["plowed", "Got plowed"], ["booked", "Booked, not plowed"], ["never", "Never booked"], ["both", "App + notifications"], ["noalerts", "Notifications off"]].map(([k, l]) => [k, l, found.filter(TEST[k]).length])} />
      <Card className="list">{shown.length ? shown.slice(0, n).map((c) => <Row key={c.id} title={c.name || c.email || "Customer"} sub={[c.phone, c.jobs ? `${plural(c.jobs, "booking")}, ${c.completed} done` : "never booked", `joined ${day(c.created_at)}`].filter(Boolean).join(" · ")} right={c.spent ? money(c.spent) : null} onClick={() => nav.open("customer", c)} />) : <Empty>No customers match.</Empty>}</Card>
      {shown.length > n && <Btn full onClick={() => setN(n + 40)}>Show more</Btn>}</div>; }}</Loaded>;
}
function CustomerSheet({ v, onClose, z }) {
  const o = useOwner(), r = o.customers, c = r.data?.customers.find((x) => x.id === v.id) || (v.email ? v : null), nm = c?.name || c?.email || v.name || "Customer";
  const mine = o.jobList.filter((j) => j.customerId === v.id);
  return <Sheet title={nm} onClose={onClose} z={z}>
    {c && <Card className="list"><Person role="Customer" name={nm} phone={c.phone || "No phone number"} /></Card>}
    {c ? <Facts rows={[["Email", c.email || "—"], ["Joined", day(c.created_at)], ["DRIFT on Home Screen", c.appInstalled == null ? "—" : c.appInstalled ? "Yes" : "Not seen yet"], ["Notifications", c.notificationsOn == null ? "—" : c.notificationsOn ? "On" : "Off"], ["Came from", c.ref_source || "No link"], ["Bookings", c.jobs ?? "—"], ["Done", c.completed ?? "—"], ["Spent", c.spent != null ? money(c.spent) : "—"]]} />
      : r.error ? <p className="o-err">Couldn't load details: {r.error}</p> : <Empty>{r.data ? "No customer record found." : "Loading…"}</Empty>}
    <h3>Recent jobs</h3><Card className="list">{mine.length ? mine.map((j) => <JobRow key={j.id} j={j} />) : <Empty>None in the latest 150 jobs.</Empty>}</Card></Sheet>;
}
function DriverSheet({ v, onClose, z }) {
  const o = useOwner(), ui = useUi(), nav = useNav(), r = useLoad("driver", { id: v.id }), [busy, setBusy] = useState(false);
  const row = (o.drivers.data?.drivers || []).find((x) => x.id === v.id);
  const act = async (fn, ok) => { setBusy(true); try { await fn(); ui.say(ok); await Promise.all([r.reload(), o.refresh("drivers", "companies", "live", "summary")]); } catch (e) { fail(ui, "That didn't save")(e); } setBusy(false); };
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
    <div className="o-actions"><Btn icon="bell" kind="main" disabled={p.suspended} onClick={() => nav.open("message", { audience: "one_driver", driverId: p.id })}>Send alert</Btn>{digits(p.phone) && <><a className="o-btn" href={`sms:${digits(p.phone)}`}><Icon name="chat" s={18} />Text</a><a className="o-btn" href={`tel:${digits(p.phone)}`}><Icon name="phone" s={18} />Call</a></>}</div>
    <h3>Details</h3><Facts rows={[["Phone", p.phone || "—"], ["Email", p.email || "—"], ["Equipment", (p.tools || []).join(", ") || "—"], ["Works within", p.home_radius_mi ? `${p.home_radius_mi} miles` : "Any distance"], ["Joined", day(p.created_at)], ["Rating", p.rating ? `${Number(p.rating).toFixed(1)} (${p.ratings_count || 0})` : "No ratings yet"], ["Jobs done", p.jobs_count || 0], row && ["Earned", money(row.earned)],
      ["Late cancels", `${p.late_cancels || 0}${(p.late_cancels || 0) >= 3 ? ", consider suspending" : ""}`]]} />
    <p className="o-note" style={{ marginTop: 6 }}>Late cancels are scheduled jobs dropped within 3 hours, or a missed check-in.</p>
    <h3>How they get paid</h3><Facts rows={[row?.company && ["Company", <button type="button" className="o-link" onClick={() => nav.open("company", { id: row.company.id })}>{row.company.name}</button>], row?.company?.role === "driver" && ["Their pay", "Goes to the company"], ["Sends to", p.payout_method && p.payout_method !== "bank" ? `${METHOD[p.payout_method] || p.payout_method}: ${p.payout_handle || "no handle saved"}` : "Not set up"],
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
export function PayoutsPanel() {
  const o = useOwner(), ui = useUi(), [busy, setBusy] = useState(null);
  const heldFor = (r) => o.jobList.filter((j) => j.payout === "held" && j.driverId === r.id).length || (o.watch.data?.held || []).filter((h) => h.driver === r.name).length;
  // Opens the pay app; you still check the name and press send yourself.
  const payLink = (r) => { const h = String(r.handle || "").trim();
    if (r.method === "cashapp" && /^\$?[A-Za-z][A-Za-z0-9_-]*$/.test(h)) return `https://cash.app/$${h.replace(/^\$/, "")}/${r.owed}`;
    if (r.method === "venmo" && /^@?[A-Za-z0-9_-]*[A-Za-z][A-Za-z0-9_-]*$/.test(h)) return `https://venmo.com/u/${h.replace(/^@/, "")}`; return null; };
  const pay = async (r, d) => {
    const how = METHOD[r.method] || r.method, held = heldFor(r);
    const a = await ui.confirm({ title: `Did you send ${money(r.owed)}?`, yes: "Yes, mark paid", no: "Not yet", input: { label: "Transaction note (optional)", placeholder: "Venmo confirmation number" },
      body: <>Send it to <b>{r.name}</b> in {how} at <b>{r.handle}</b> first. This doesn't move money. It records the payment and tells the driver they've been paid.{held > 0 && <><br /><br /><b>{plural(held, "job")} on hold is included in this amount.</b> Check {held === 1 ? "it" : "them"} before you pay.</>}</> });
    if (!a) return; setBusy(r.id);
    try { await api("mark-paid", { id: r.id, amount: r.owed, method: r.method, handle: r.handle, reference: a.text, asOf: d.asOf, covers: r.covers }); ui.say(`Marked paid: ${money(r.owed)} to ${r.name}.`); await o.refresh("payouts", "jobs", "watch", "summary"); } catch (e) { fail(ui, "Couldn't mark paid")(e); }
    setBusy(null);
  };
  const copy = async (h) => ui.say((await copyText(h)) ? `Copied ${h}` : `Couldn't copy. It's ${h}`);
  return <Loaded r={o.payouts} what="driver payouts">{(d) => { const rows = d.drivers || [], owed = rows.filter((r) => r.owed > 0), rest = rows.filter((r) => !(r.owed > 0)), unset = (o.drivers.data?.drivers || []).filter((x) => !payoutSetUp(x)).length;
    return <div className="o-page" style={{ gap: 12 }}><Stats><Stat label="Owed to drivers" value={money(d.totalOwed)} tone={d.totalOwed > 0 ? "warn" : "good"} sub="With tips" /><Stat label="Set up to get paid" value={rows.length} sub={unset ? `${plural(unset, "driver")} not set up` : "Every driver"} /></Stats>
      {o.summary.data && o.summary.data.jobs.owedToDrivers > d.totalOwed && <p className="o-warn" style={{ margin: "0" }}>Finished driver pay adds up to {money(o.summary.data.jobs.owedToDrivers)} before tips, which is more than the total here. A driver you owe hasn't added payout info yet.</p>}
      {owed.map((r) => <Card key={r.id}><div className="o-sechead"><div><b style={{ fontSize: 17 }}>{r.company || r.name}</b><div style={{ color: "var(--mid)", fontSize: 14 }}>{r.owedJobs || !r.lateTips ? plural(r.owedJobs, "job") : ""}{r.lateTips ? `${r.owedJobs ? " + " : ""}${plural(r.lateTips, "late tip")}` : ""}{r.company ? ` · ${r.name}` : ""}{r.phone ? ` · ${r.phone}` : ""}</div></div><strong style={{ font: "800 28px/1 'Big Shoulders Display',sans-serif" }}>{money(r.owed)}</strong></div>
        <Facts rows={[[METHOD[r.method] || r.method, r.handle || <span style={{ color: "var(--bad)" }}>No handle saved</span>], ...(r.tips > 0 ? [["Tips in this amount", money(r.tips)]] : []), ["Paid so far", money(r.paidToDate)], ["Last paid", r.lastPaidAt ? day(r.lastPaidAt) : "Never"]]} />
        <div className="o-actions">{r.handle && <Btn icon="doc" onClick={() => copy(r.handle)}>Copy handle</Btn>}{payLink(r) && <a className="o-btn" target="_blank" rel="noopener" href={payLink(r)}><Icon name="send" s={18} />Open {METHOD[r.method]}</a>}<Btn kind="main" busy={busy === r.id} disabled={!r.handle || !!busy} onClick={() => pay(r, d)}>Mark paid</Btn></div></Card>)}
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
  const [aud, setAud] = useState(start.audience || "online_drivers"), [id, setId] = useState(start.driverId || ""), [title, setTitle] = useState(start.title || first?.[0] || ""), [body, setBody] = useState(start.body || first?.[1] || ""), [busy, setBusy] = useState(false), [res, setRes] = useState(null);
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

// ---------- totals and links ----------
export function TotalsPanel() {
  const o = useOwner();
  return <Loaded r={o.summary} what="totals">{(d) => <Stats><Stat label="Customers" value={d.people.customers} sub={`${d.people.customersReach ?? 0} have the app and notifications on`} /><Stat label="Drivers" value={d.people.drivers} sub={`${d.people.driversOnline} online · ${d.people.driversPayoutsReady} with payout info`} /><Stat label="New in 7 days" value={d.people.newLast7} sub="Customers and drivers" /><Stat label="Suspended drivers" value={d.people.driversSuspended} />
    <Stat label="All bookings" value={d.jobs.total} sub={`${d.jobs.last7} in the last 7 days`} /><Stat label="Open now" value={d.jobs.open} sub="Not counting scheduled" /><Stat label="Done" value={d.jobs.completed} /><Stat label="Canceled or expired" value={d.jobs.cancelled} /><Stat label="Problems" value={d.jobs.failedPayments + d.jobs.disputes + (d.jobs.openIssues || 0)} sub={`${d.jobs.openIssues || 0} reported · ${d.jobs.failedPayments} failed charges · ${d.jobs.disputes} disputes`} tone={d.jobs.openIssues ? "warn" : ""} /></Stats>}</Loaded>;
}
const Mini = ({ rows }) => <div className="o-mini">{rows.map(([l, v]) => <div key={l}><b>{v}</b>{l}</div>)}</div>;
// Share kit: the picture, link and post for each side. Each spot gets its own label, so sign-ups show who shared what, where.
const SITE = "https://www.driftplowing.com";
const SHARE = {
  customers: { label: "Get customers", path: "/", img: "/share-customer.png", alt: "Customer share picture: Order a plow from your phone",
    post: (l) => `Need your driveway plowed? You can order a plow from your phone.\n\nOutline your driveway on the map, see your price and book. A local driver takes the job, you track them live, and you pay when it's done. No contract. A 2-car driveway runs about $69.\n\nDrivers pick their own jobs, so book early when snow's coming.\n\nDuluth, Superior, Hermantown, Proctor, Esko and Cloquet:\n${l}` },
  drivers: { label: "Get drivers", path: "/drive.html", img: "/share-driver.png", alt: "Driver share picture: Got a plow? Get paid.",
    post: (l) => `Got a plow? Get paid for the next driveway.\n\nDRIFT needs more drivers around Duluth and Superior before the next storm. You see the job, the map and your pay before you accept. A typical 2-car driveway pays about $53 plus tips.\n\nTake the jobs you want and skip the rest. No monthly fee. Snowblowers and shovels welcome too. Plow drivers need their own insurance that covers plowing for pay.\n\nSee open jobs:\n${l}` },
};
const SPOTS = [["facebook", "Facebook"], ["nextdoor", "Nextdoor"], ["text", "Text"], ["other", "Other"]];
const slugOf = (t, max) => t.trim().toLowerCase().replace(/[^a-z0-9]+/g, "-").slice(0, max).replace(/^-|-$/g, "");
// "drivers-facebook" reads as "Drivers · Facebook". Older links keep the name they were made with.
const sourceName = (s) => { const m = /^(customers|drivers)-(.+)$/.exec(s || ""); if (!m) return /^page-/.test(s || "") ? `Google or direct: ${s.slice(5).replace(/-/g, " ")}` : s; const w = (SPOTS.find(([k]) => k === m[2]) || [])[1] || m[2].replace(/-/g, " "); return `${m[1] === "drivers" ? "Drivers" : "Customers"} · ${w[0].toUpperCase()}${w.slice(1)}`; };
function ShareKit() {
  const ui = useUi(), [who, setWho] = useState("customers"), [spot, setSpot] = useState("facebook"), [name, setName] = useState("");
  const k = SHARE[who], tag = spot === "other" ? slugOf(name, 28) : spot, ref = tag && `${who}-${tag}`, link = ref ? `${SITE}${k.path}?ref=${ref}` : "";
  const copy = async (t, what) => { const ok = await copyText(t); ui.say(ok ? `${what} copied.` : "Couldn't copy. Press and hold the text to copy it.", !ok); };
  return <Section title="Share DRIFT" note="Pick who you want and where you're posting. The picture shows up by itself when you paste the link."><Card>
    <Seg label="Who do you want?" value={who} onChange={setWho} options={Object.entries(SHARE).map(([v, x]) => [v, x.label])} />
    <img src={k.img} alt={k.alt} width="1200" height="630" style={{ display: "block", width: "100%", maxWidth: 560, height: "auto", borderRadius: 12, border: "1px solid var(--line)", margin: "14px 0" }} />
    <Seg label="Where are you posting?" value={spot} onChange={setSpot} options={SPOTS} />
    {spot === "other" && <label className="o-label">Name the place<input className="o-in" value={name} onChange={(e) => setName(e.target.value)} placeholder="Hermantown moms group" /></label>}
    {link && <><p style={{ margin: "14px 0 2px", fontWeight: 700 }}>{sourceName(ref)}</p><p style={{ margin: 0, overflowWrap: "anywhere", userSelect: "all", color: "var(--mid)" }}>{link}</p>
      <p style={{ margin: "14px 0 0", whiteSpace: "pre-line", overflowWrap: "anywhere", userSelect: "text" }}>{k.post(link)}</p></>}
    <div className="o-actions"><Btn kind="main" icon="doc" disabled={!link} onClick={() => copy(k.post(link), "Post")}>Copy post</Btn><Btn icon="link" disabled={!link} onClick={() => copy(link, "Link")}>Copy link</Btn><a className="o-btn" href={k.img} download={k.img.slice(1)}><Icon name="download" s={18} />Save picture</a></div>
  </Card></Section>;
}
// Who wants DRIFT in a town it isn't in yet. Plows first: they decide where it can open.
export function TownsPanel() {
  const r = useLoad("town-signups"), [pick, setPick] = useState(null), key = (t) => t.toLowerCase().replace(/[^a-z]/g, "");
  return <Loaded r={r} what="town sign-ups">{(d) => {
    const by = new Map();
    for (const p of d.people) { const k = key(p.town), t = by.get(k) || { k, name: p.town, plows: 0, people: [] }; t.people.push(p); if (p.plow) t.plows++; by.set(k, t); }
    const towns = [...by.values()].sort((a, b) => b.plows - a.plows || b.people.length - a.people.length), plows = d.people.filter((p) => p.plow).length;
    if (!towns.length) return <div className="o-page"><Card><Empty>Nobody yet. Sign-ups from your new town pages show up here.</Empty></Card></div>;
    return <div className="o-page" style={{ gap: 14 }}>
      <Stats><Stat label="Have a plow" value={plows} tone="good" /><Stat label="Want plowing" value={d.people.length - plows} /></Stats>
      {towns.map((t) => <Card key={t.k}>
        <Row title={t.name} sub={`${plural(t.plows, "plow")} · ${plural(t.people.length - t.plows, "customer")}`} right={pick === t.k ? "Hide" : "See who"} onClick={() => setPick(pick === t.k ? null : t.k)} />
        {pick === t.k && [...t.people].sort((a, b) => b.plow - a.plow).map((p) => <Row key={p.id} title={`${p.name}${p.plow ? " · has a plow" : ""}`} sub={<>{p.phone && <a href={`tel:${digits(p.phone)}`}>{p.phone}</a>}{p.phone && p.email ? " · " : ""}{p.email && <a href={`mailto:${p.email}`}>{p.email}</a>}</>} right={day(p.at)} />)}
      </Card>)}
    </div>;
  }}</Loaded>;
}
export function LinksPanel() {
  const r = useLoad("sources");
  return <div className="o-page"><ShareKit />
    <Section title="Where sign-ups come from"><Loaded r={r} what="sign-up sources">{({ sources }) => sources.length ? <div className="o-grid">{sources.map((s) => <Card key={s.source}><div style={{ display: "flex", justifyContent: "space-between", gap: 10 }}><b style={{ overflowWrap: "anywhere" }}>{sourceName(s.source)}</b><b>{money(s.revenue)}</b></div><Mini rows={[["Sign-ups", s.signups], ["Last 7 days", s.last7], ["Customers", s.customers], ["Drivers", s.drivers], ["Got plowed", s.bookedCustomers]]} /></Card>)}</div> : <Empty>Nothing yet.</Empty>}</Loaded></Section></div>;
}
export function PatternsPanel() {
  const o = useOwner(), nav = useNav();
  return <Loaded r={o.watch} what="patterns">{(d) => <div className="o-page"><Section title="Customers who cancel after a driver accepts" note="Two or more times in 45 days. Can mean they're paying someone off the app."><Card className="list">{d.cancelAfterAccept.length ? d.cancelAfterAccept.map((r, i) => <Row key={i} title={r.customer || "Customer"} sub={`Drivers: ${r.drivers.join(", ") || "—"} · last ${when(r.last)}`} right={plural(r.count, "cancel")} />) : <Empty>None.</Empty>}</Card></Section>
    <Section title="Regulars who went quiet" note="Did two or more jobs together, then the customer stopped booking for 3 weeks."><Card className="list">{d.quietPairs.length ? d.quietPairs.map((r, i) => <Row key={i} title={`${r.customer || "Customer"} and ${r.driver || "driver"}`} sub={`Last job ${when(r.lastJob)}`} right={plural(r.jobs, "job")} />) : <Empty>None.</Empty>}</Card></Section>
    <Section title="Finished without the driver tapping Complete" note="The customer confirmed it, or it was charged by itself after 2 hours."><Card className="list">{d.notByDriver.length ? d.notByDriver.map((j) => <Row key={j.id} title={street(j.address)} sub={`${BY[j.by] || j.by} · driver ${j.driver || "—"} · ${when(j.at)}`} right={money(j.price)} onClick={o.jobList.some((x) => x.id === j.id) ? () => nav.open("job", j.id) : undefined} />) : <Empty>None.</Empty>}</Card></Section></div>}</Loaded>;
}
const phoneKind = (ua) => (/iPhone/.test(ua || "") ? "iPhone" : /iPad/.test(ua || "") ? "iPad" : /Android/.test(ua || "") ? "Android" : /Macintosh|Windows|CrOS|Linux/.test(ua || "") ? "Computer" : null);
// Who sent a report or hit an error. Tap a name to open them.
function ReplySheet({ v, onClose, z }) {
  const ui = useUi(), nm = v.name || "them", [title, setTitle] = useState("Fixed. Thanks for telling us."), [body, setBody] = useState("The problem you reported is fixed. Close DRIFT and open it again to get the update."), [busy, setBusy] = useState(false);
  const send = async () => { setBusy(true);
    try { const r = await api("reply-report", { userId: v.id, report: v.report, title, body }); ui.say(r.sent ? `Sent to ${r.name}'s phone.` : `${r.name} has notifications off. They'll see it next time they open DRIFT.`); v.done?.(); onClose(); }
    catch (e) { ui.say(`Couldn't send: ${e.message}`, true); setBusy(false); } };
  return <Sheet title={`Message ${nm}`} sub="A notification on their phone, and a card in DRIFT until they tap Got it" onClose={onClose} z={z}>
    <p className="o-note" style={{ margin: 0 }}>They reported: “{v.report.replace(/^User report:\s*/, "")}”</p>
    <label className="o-label">Title<input className="o-in" value={title} maxLength={80} onChange={(e) => setTitle(e.target.value)} /></label>
    <label className="o-label">Message<textarea className="o-in" rows={3} value={body} maxLength={180} onChange={(e) => setBody(e.target.value)} /></label>
    <p className="o-note" style={{ margin: "6px 0 14px" }}>{body.length} of 180</p>
    <Btn full kind="main" icon="send" busy={busy} disabled={!title.trim() || !body.trim()} onClick={send}>Send</Btn></Sheet>;
}
function ErrorPeople({ g, user, reload }) {
  const nav = useNav(), list = g.people || [], more = g.users - list.length;
  if (!list.length) return user ? <p className="o-note" style={{ margin: "10px 0 0" }}>They weren't signed in, so there's no name.</p> : null;
  return <div style={{ marginTop: 10 }}>{list.map((p) => <Row key={p.id} icon={p.driver ? "truck" : "user"} title={p.name || (p.driver == null ? "Name not found" : "No name yet")}
    sub={[p.driver == null ? null : p.driver ? "Driver" : "Customer", p.phone, phoneKind(p.ua)].filter(Boolean).join(" · ")}
    onClick={p.driver == null ? undefined : () => nav.open(p.driver ? "driver" : "customer", { id: p.id, name: p.name })} />)}
    {user && list.filter((p) => p.driver != null).map((p) => <div key={`r${p.id}`} style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 10, marginTop: 10 }}>
      <Btn small icon="send" onClick={() => nav.open("reply", { id: p.id, name: p.name, report: g.message, done: reload })}>{p.told ? "Message again" : `Tell ${list.length > 1 ? p.name || "them" : "them"} it's fixed`}</Btn>
      {p.told && <small style={{ color: p.told.seenAt ? "var(--good)" : "var(--mid)", fontWeight: 600 }}>{p.told.seenAt ? `Seen ${when(p.told.seenAt)}` : `Sent ${when(p.told.at)}, not seen yet`}</small>}</div>)}
    {more > 0 && <p className="o-note" style={{ margin: "6px 0 0" }}>and {plural(more, "more person", "more people")}</p>}</div>;
}
export function ErrorsPanel() {
  const [n, setN] = useState(7), [open, setOpen] = useState(null), r = useLoad("errors", { days: n });
  return <div className="o-page" style={{ gap: 12 }}><Seg label="Period" value={n} onChange={(k) => { setN(k); setOpen(null); }} options={[[1, "24 hours"], [7, "7 days"], [30, "30 days"]]} /><p className="o-note" style={{ margin: 0 }}>Look at server errors first. Those are failed charges, payouts and crashes on DRIFT's side. App errors happened on someone's phone.</p>
    <Loaded r={r} what="errors">{(d) => d.groups.length ? <><p style={{ fontWeight: 600 }}>{plural(d.total, "error")}</p>{d.groups.map((g) => { const k = `${g.kind}|${g.message}`, user = /^User report:/.test(g.message); return <Card key={k}><div className="o-sechead"><Pill v={g.kind === "server" ? ["Server", "bad"] : user ? ["Someone reported this", "info"] : ["App", "warn"]} /><small style={{ color: "var(--mid)" }}>{plural(g.count, "time")} · {plural(g.users, "person", "people")} · last {when(g.lastAt)}</small></div><div style={{ overflowWrap: "anywhere", fontWeight: 500 }}>{user ? g.message.replace(/^User report:\s*/, "") : g.message}</div><ErrorPeople g={g} user={user} reload={r.reload} /><div style={{ marginTop: 12 }}><Btn small aria-expanded={open === k} onClick={() => setOpen(open === k ? null : k)}>{open === k ? "Hide details" : "Details"}</Btn></div>{open === k && <pre className="o-pre">{[g.sample.url && `Page: ${g.sample.url}`, g.sample.role && `Who: ${g.sample.role}`, g.sample.ua && `Phone: ${g.sample.ua}`, g.sample.detail].filter(Boolean).join("\n\n") || "No more details."}</pre>}</Card>; })}</> : <Card><Empty>No errors in this period.</Empty></Card>}</Loaded></div>;
}

// ---------- one search for everything ----------
function FindSheet({ v, onClose, z }) {
  const o = useOwner(), nav = useNav(), [q, setQ] = useState(""), k = q.trim().toLowerCase(), num = k.replace(/[^0-9]/g, "");
  const hit = (...f) => f.filter(Boolean).join(" ").toLowerCase().includes(k), ph = (p) => num.length >= 4 && num.length === k.replace(/[\s()+.-]/g, "").length && String(p || "").replace(/[^0-9]/g, "").includes(num);
  const pages = v.pages.filter(([, l, about]) => !k || hit(l, about)), all = k ? { jobs: o.jobList.filter((j) => hit(j.address, j.customer, j.driver)), drivers: (o.drivers.data?.drivers || []).filter((d) => hit(d.name, d.email) || ph(d.phone)), customers: (o.customers.data?.customers || []).filter((c) => hit(c.name, c.email) || ph(c.phone)) } : { jobs: [], drivers: [], customers: [] };
  const none = k && !pages.length && !all.jobs.length && !all.drivers.length && !all.customers.length, cut = Object.entries(all).some(([, l]) => l.length > 8);
  return <Sheet title="Find" onClose={onClose} z={z}><Search value={q} onChange={setQ} placeholder="Name, address, phone or page" autoFocus />
    {all.drivers.length > 0 && <><h3>Drivers</h3><Card className="list">{all.drivers.slice(0, 8).map((d) => <Row key={d.id} icon="truck" title={d.name || d.email} sub={[d.phone, d.truck].filter(Boolean).join(" · ")} onClick={() => nav.open("driver", d)} />)}</Card></>}
    {all.customers.length > 0 && <><h3>Customers</h3><Card className="list">{all.customers.slice(0, 8).map((c) => <Row key={c.id} icon="user" title={c.name || c.email} sub={c.phone || c.email} onClick={() => nav.open("customer", c)} />)}</Card></>}
    {all.jobs.length > 0 && <><h3>Jobs</h3><Card className="list">{all.jobs.slice(0, 8).map((j) => <JobRow key={j.id} j={j} />)}</Card></>}
    {pages.length > 0 && <><h3>{k ? "Pages" : "Go to"}</h3><Card className="list">{pages.map(([p, l, about, icon]) => <Row key={p} icon={icon} title={l} sub={about} onClick={() => nav.go(p)} />)}</Card></>}
    {none && <Empty>Nothing matches “{q.trim()}”.{o.customers.error || o.drivers.error || o.jobs.error ? " Some lists didn't load, so this may be incomplete." : ""}</Empty>}{cut && <p className="o-note" style={{ marginTop: 12 }}>Showing the first 8 of each. Keep typing to narrow it down.</p>}</Sheet>;
}

const SHEETS = { find: FindSheet, job: JobSheet, photos: PhotosSheet, refund: RefundSheet, issue: IssueSheet, dispute: DisputeSheet, held: HeldSheet, double: DoubleSheet, driver: DriverSheet, company: CompanySheet, customer: CustomerSheet, message: MessageSheet, reply: ReplySheet };
