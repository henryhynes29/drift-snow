// Plow companies with a crew: sign-up, joining from an invite link, and the owner's Crew tab.
// Loaded by App.jsx only when it's needed. The rules live on the server (api/_company.js).
import React, { useEffect, useRef, useState } from "react";
import { useStore, isLive, myCrew, forgetJoin, Btn, Card, Chip, Eyebrow, Sheet, Skeleton, Field, Fade, Steps, ListGroup, ListRow, Toggle, PayoutPicker, DocUpload,
  validatePayoutHandle, normalizePayoutHandle, validators, fmtPhone, h2, sub, miniBtn, H, HAND_OPTIONS, PAYOUT_METHODS } from "./App.jsx";
import { crew as send, crewInvite } from "./lib/payments.js";
import { becomeDriver, recordLegalAcceptance, updateMyProfile } from "./lib/db.js";
import { driverDocsOrNull } from "./lib/photos.js";
import { DriverConsent } from "./LegalDocs.jsx";
import { isHandCrew, handLabel } from "../api/_crew.js";
import Icon from "./Icon.jsx";
import { C, FB, FD } from "./theme.js";

const usd = (v) => `$${Math.round(Number(v || 0)).toLocaleString("en-US")}`;
const plural = (n, one) => `${n} ${one}${n === 1 ? "" : "s"}`;
const firstName = (s) => String(s || "").trim().split(/\s+/)[0] || "Driver";
const KIND = { driveway: "Plow", sidewalk: "Shoveling", digout: "Car dig-out", jumpstart: "Jump-start" };
const small = { font: `400 13.5px/1.45 ${FB}`, margin: 0 };
const bar = { position: "sticky", bottom: 16 };

export default function CrewScreen({ k, ...p }) {
  const V = { title: InviteTitle, join: Join, joinSheet: JoinSheet, setup: Setup, startSheet: StartSheet, mineSheet: MineSheet, home: Home }[k];
  return V ? <V {...p} /> : null;
}

// ---------- shared bits ----------
function useInvite(code) {
  const [r, setR] = useState({ name: null, state: "loading" });
  useEffect(() => { let on = true; crewInvite(code).then((x) => on && setR({ name: x.name, state: x.name ? "ok" : "bad" })).catch(() => on && setR({ name: null, state: "error" })); return () => { on = false; }; }, [code]);
  return r;
}
function InviteTitle({ code }) { const { name } = useInvite(code); return <>Join <span style={{ color: C.amber }}>{name || "your crew"}</span></>; }
function CheckBox({ on, onChange, children }) {
  return (
    <button type="button" role="checkbox" aria-checked={on} onClick={() => onChange(!on)} style={{ display: "flex", gap: 12, alignItems: "flex-start", textAlign: "left", width: "100%", cursor: "pointer", padding: "13px 14px",
      borderRadius: 14, background: on ? C.push + "12" : C.slate, border: `1px solid ${on ? C.push + "66" : C.line}`, WebkitTapHighlightColor: "transparent" }}>
      <span style={{ width: 22, height: 22, borderRadius: 7, flexShrink: 0, display: "grid", placeItems: "center", background: on ? C.push : "transparent", border: `2px solid ${on ? C.push : C.mistDim}`, color: C.onPush }}>{on && <Icon e="check" s={12} />}</span>
      <span style={{ font: `400 13.5px/1.45 ${FB}`, color: C.ice }}>{children}</span>
    </button>
  );
}
const PayAck = ({ on, onChange }) => <CheckBox on={on} onChange={onChange}><b>I pay my own crew.</b> DRIFT sends the pay and tips for all their jobs to my company. Paying my drivers, their taxes and any insurance is up to me.</CheckBox>;
function Trucks({ value, onChange }) {
  const b = (d, l, i) => <button type="button" aria-label={l} disabled={value + d < 1 || value + d > 99} onClick={() => onChange(value + d)} style={{ ...miniBtn, width: 52, minHeight: 48, padding: 0, display: "grid", placeItems: "center" }}><Icon e={i} s={16} /></button>;
  return (
    <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
      <span style={{ font: `600 15px ${FB}`, color: C.ice }}>How many trucks?</span>
      <span style={{ display: "flex", alignItems: "center", gap: 6 }}>{b(-1, "One less truck", "minus")}<b aria-live="polite" style={{ minWidth: 40, textAlign: "center", font: `800 26px/1 ${FD}`, color: C.ice }}>{value}</b>{b(1, "One more truck", "plus")}</span>
    </div>
  );
}
function Back({ onBack, n, i, busy }) {
  return <div style={{ display: "flex", alignItems: "center", gap: 12, padding: "4px 0 16px" }}>
    <button aria-label="Back" onClick={onBack} disabled={busy} style={{ ...miniBtn, minHeight: 34, padding: "0 12px" }}>‹</button><div style={{ flex: 1 }}><Steps n={n} i={i} /></div></div>;
}
// A license they already sent (came back part-way) still counts.
function useLicense(state) {
  const [license, setLicense] = useState(null);
  useEffect(() => { if (isLive(state)) driverDocsOrNull(state.userId).then((d) => { const l = d?.find((x) => x.kind === "license"); if (l) setLicense((v) => v || l.status); }); }, []);
  const upload = <><DocUpload key={license || "none"} kind="license" label="Driver's license" status={license} hint="A clear photo of the front" onDone={() => setLicense("pending")} />
    <p style={{ ...small, color: C.mistDim }}>Kept private. DRIFT checks it before the first job.</p></>;
  return [license === "pending" || license === "approved", upload, license];
}
const useTop = (step) => useEffect(() => { window.scrollTo(0, 0); }, [step]);

// ---------- the owner signs up ----------
function Setup({ onBack }) {
  const { state, dispatch } = useStore();
  const [step, setStep] = useState(1), [busy, setBusy] = useState(false);
  const [co, setCo] = useState(""), [trucks, setTrucks] = useState(2), [drives, setDrives] = useState(null);
  const [name, setName] = useState(state.profile.name || ""), [phone, setPhone] = useState(fmtPhone(state.profile.phone || ""));
  const [method, setMethod] = useState(PAYOUT_METHODS[0].id), [handle, setHandle] = useState(""), [touched, setTouched] = useState(false), [ack, setAck] = useState(false);
  const [hasLicense, upload, license] = useLicense(state);
  useTop(step);
  const missing = co.trim().length < 2 ? "Add your company's name" : validators.name(name) !== true ? "Add your name" : validators.phone(phone) !== true ? "Add your phone number"
    : drives === null ? "Pick if you plow too" : drives && !hasLicense ? "Add your license" : "";
  const payErr = validatePayoutHandle(method, handle);
  const finish = async (rec) => {
    if (busy || !ack) return;
    setBusy(true);
    const stop = (m) => { setBusy(false); dispatch({ type: "TOAST", msg: `Couldn't finish: ${m}` }); };
    const signed = await recordLegalAcceptance(state.userId, rec);
    dispatch({ type: "ACCEPT_LEGAL", rec });
    const tools = ["Plow truck"], me = signed?.error ? signed : await becomeDriver(state.userId, { name: name.trim(), phone, truck: "", tools }, null);
    if (me?.error) return stop(me.error.message);
    const clean = normalizePayoutHandle(method, handle), p = await updateMyProfile(state.userId, { payout_method: method, payout_handle: clean });
    if (!p?.error) dispatch({ type: "DRIVER_PATCH", patch: { payoutMethod: method, payoutHandle: clean } });
    let made = true;
    try { await send("start", { name: co, trucks, agree: true }); } catch (e) { made = false; dispatch({ type: "TOAST", msg: `You're signed up, but the company didn't save: ${e.message} Try "Run a crew?" in Account.` }); }
    dispatch({ type: "SET_PROFILE", patch: { name: name.trim(), phone } });
    dispatch({ type: "DRIVER_PATCH", patch: { license: license || "missing" } });
    dispatch({ type: "DRIVER_ONBOARD_DONE", name: name.trim(), truck: "", tools, docs: {} });
    if (made) { openCrewNext(); dispatch({ type: "TOAST", msg: p?.error ? "Signed up. Your payout info didn't save, so add it in Account." : `${co.trim()} is signed up.` }); }
  };
  return (
    <div>
      <Back onBack={() => (step === 1 ? onBack() : setStep(step - 1))} n={3} i={step - 1} busy={busy} />
      {step === 1 && <Fade k="c1">
        <Eyebrow color={C.push}>Step 1 · Your company</Eyebrow>
        <h2 style={h2}>Who's running the crew?</h2>
        <p style={sub}>You add your drivers after this. They never see your payout info.</p>
        <div style={{ display: "grid", gap: 12, margin: "16px 0" }}>
          <Field label="Company name" icon="building" value={co} onChange={setCo} validate={(v) => (v.trim().length >= 2 ? true : "Add your company's name")} placeholder="Smith Plowing" />
          <Field label="Your name" icon="user" value={name} onChange={setName} validate={validators.name} placeholder="Jordan Smith" />
          <Field label="Phone" icon="mobile" value={phone} inputMode="tel" format={fmtPhone} onChange={setPhone} validate={validators.phone} placeholder="(218) 555-0123" />
          <Card flat><Trucks value={trucks} onChange={setTrucks} /></Card>
          <div role="group" aria-label="Do you plow too?">
            <div style={{ font: `600 15px ${FB}`, color: C.ice, margin: "4px 0 8px" }}>Do you plow too?</div>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>{[[true, "Yes, I drive"], [false, "No, just my crew"]].map(([v, l]) => (
              <button key={l} type="button" aria-pressed={drives === v} onClick={() => setDrives(v)} style={{ ...miniBtn, minHeight: 50, font: `600 14px ${FB}`, background: drives === v ? C.push + "14" : C.slate, border: `1.5px solid ${drives === v ? C.push : C.line}`, color: drives === v ? C.push : C.ice }}>{l}</button>))}</div>
          </div>
          {drives && upload}
        </div>
        <div style={bar}><Btn full kind="good" onClick={() => setStep(2)} disabled={!!missing}>{missing || "Continue"}</Btn></div>
      </Fade>}
      {step === 2 && <Fade k="c2">
        <Eyebrow color={C.push}>Step 2 · Get paid</Eyebrow>
        <h2 style={h2}>Where should {co.trim()} get paid?</h2>
        <p style={sub}>One weekly payout for the whole crew: 80% of every offer, $10 per job and all tips.</p>
        <div style={{ margin: "16px 0" }}><PayoutPicker {...{ method, setMethod, handle, setHandle, touched, setTouched }} methods={PAYOUT_METHODS.filter((m) => !m.comingSoon)} /></div>
        <div style={bar}><Btn full kind="good" onClick={() => { if (payErr) setTouched(true); else setStep(3); }}>Continue</Btn></div>
      </Fade>}
      {step === 3 && <Fade k="c3">
        <Eyebrow color={C.push}>Step 3 · The agreement</Eyebrow>
        <h2 style={h2}>You run your own business</h2>
        <p style={sub}>DRIFT connects you with customers. It isn't your employer or your insurer. Check each point to finish.</p>
        <div style={{ margin: "16px 0 8px" }}><PayAck on={ack} onChange={setAck} /></div>
        <DriverConsent busy={busy || !ack} agreeLabel={busy ? "Saving…" : ack ? "Agree and finish" : "Check \"I pay my own crew\" too"} onAgree={finish} />
        <div style={{ height: 24 }} />
      </Fade>}
    </div>
  );
}
// After sign-up, land on the Crew tab, where the invite link is.
function openCrewNext() { try { sessionStorage.setItem("drift.openCrew", "1"); } catch { /* ignore */ } }

// Already drives for DRIFT, now adding a crew. Nothing about their own driving changes.
function StartSheet({ onClose, reload }) {
  const { dispatch } = useStore();
  const [co, setCo] = useState(""), [trucks, setTrucks] = useState(2), [ack, setAck] = useState(false), [busy, setBusy] = useState(false), [err, setErr] = useState("");
  const go = async () => {
    setBusy(true); setErr("");
    try { await send("start", { name: co, trucks, agree: ack }); await reload(); dispatch({ type: "TOAST", msg: "Your Crew tab is ready." }); onClose(); }
    catch (e) { setErr(e.message); setBusy(false); }
  };
  return <Sheet onClose={onClose}>
    <h3 style={{ ...H(24), color: C.ice, margin: "0 0 4px" }}>Add your crew</h3>
    <p style={sub}>Text your drivers a link, then hand out jobs or let them pick. Once DRIFT approves the company, new jobs you take pay to it, using the payout you already set up.</p>
    <div style={{ display: "grid", gap: 14, margin: "16px 0" }}>
      <Field label="Company name" icon="building" value={co} onChange={setCo} validate={(v) => (v.trim().length >= 2 ? true : "Add your company's name")} placeholder="Smith Plowing" />
      <Trucks value={trucks} onChange={setTrucks} />
      <PayAck on={ack} onChange={setAck} />
    </div>
    {err && <Err>{err}</Err>}
    <Btn full kind="good" disabled={busy || co.trim().length < 2 || !ack} onClick={go}>{busy ? "Saving…" : co.trim().length < 2 ? "Add your company's name" : !ack ? "Check the box to continue" : "Start my crew"}</Btn>
  </Sheet>;
}
const Err = ({ children }) => <p role="alert" style={{ font: `500 14px/1.45 ${FB}`, color: C.danger, margin: "0 0 12px" }}>{children}</p>;

// ---------- a driver joins from the link ----------
const theySee = (n) => <>{n} gets paid for your jobs and pays you. They can see your name, phone number, jobs and what each job paid.</>;
function Join({ code, onSkip }) {
  const { state, dispatch } = useStore(), inv = useInvite(code), nm = inv.name;
  const [step, setStep] = useState(1), [busy, setBusy] = useState(false);
  const [name, setName] = useState(state.profile.name || ""), [phone, setPhone] = useState(fmtPhone(state.profile.phone || "")), [tools, setTools] = useState(["Plow truck"]);
  const [hasLicense, upload, license] = useLicense(state);
  useTop(step);
  if (inv.state === "loading") return <div style={{ paddingTop: 24 }}><Skeleton h={120} r={18} /></div>;
  if (!nm) return <div style={{ paddingTop: 30 }}><h2 style={h2}>{inv.state === "error" ? "Couldn't check the link" : "This link doesn't work anymore"}</h2>
    <p style={{ ...sub, marginBottom: 18 }}>{inv.state === "error" ? "Check your signal and try again." : "Ask your boss for a new one, or sign up to drive on your own."}</p>
    {inv.state === "error" ? <Btn full kind="good" onClick={() => window.location.reload()}>Try again</Btn> : <Btn full kind="good" onClick={onSkip}>Sign up on my own</Btn>}</div>;
  const hand = isHandCrew(tools);
  const missing = validators.name(name) !== true ? "Add your name" : validators.phone(phone) !== true ? "Add your phone number" : !tools.length ? "Pick what you'll use" : !hasLicense ? "Add your license" : "";
  const finish = async (rec) => {
    if (busy) return;
    setBusy(true);
    const signed = await recordLegalAcceptance(state.userId, rec), truck = hand ? handLabel(tools) : "";
    dispatch({ type: "ACCEPT_LEGAL", rec });
    const me = signed?.error ? signed : await becomeDriver(state.userId, { name: name.trim(), phone, truck, tools }, null);
    if (me?.error) { setBusy(false); dispatch({ type: "TOAST", msg: `Couldn't finish: ${me.error.message}` }); return; }
    let msg;
    try { await send("join", { code }); forgetJoin(); msg = `You're in ${nm}'s crew.`; } catch (e) { msg = e.message; }   // the link is still saved, so the app asks again
    dispatch({ type: "SET_PROFILE", patch: { name: name.trim(), phone } });
    dispatch({ type: "DRIVER_PATCH", patch: { crewReady: license === "approved", license } });
    dispatch({ type: "DRIVER_ONBOARD_DONE", name: name.trim(), truck, tools, docs: { license: "received" } });
    dispatch({ type: "TOAST", msg });
  };
  return (
    <div>
      {step === 2 ? <Back onBack={() => setStep(1)} n={2} i={1} busy={busy} /> : <div style={{ padding: "14px 0 16px" }}><Steps n={2} i={0} /></div>}
      {step === 1 && <Fade k="j1">
        <h2 style={h2}>Join <span style={{ color: C.amber }}>{nm}</span></h2>
        <p style={sub}>{theySee(nm)} You need to be 18 or older.</p>
        <div style={{ display: "grid", gap: 12, margin: "16px 0" }}>
          <Field label="Full name" icon="user" value={name} onChange={setName} validate={validators.name} placeholder="Jordan Smith" />
          <Field label="Phone" icon="mobile" value={phone} inputMode="tel" format={fmtPhone} onChange={setPhone} validate={validators.phone} placeholder="(218) 555-0123" />
          <div>
            <div style={{ font: `600 15px ${FB}`, color: C.ice, margin: "4px 0 8px" }}>What will you use?</div>
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>{[{ id: "Plow truck", label: "Plow truck" }, ...HAND_OPTIONS].map((t) => { const on = tools.includes(t.id); return (
              <button key={t.id} type="button" aria-pressed={on} onClick={() => setTools((l) => (on ? l.filter((x) => x !== t.id) : [...l, t.id]))} style={{ ...miniBtn, flex: "1 1 auto", minHeight: 48, font: `600 14px ${FB}`, background: on ? C.push + "14" : C.slate, border: `1.5px solid ${on ? C.push : C.line}`, color: on ? C.push : C.ice }}>{t.label}</button>); })}</div>
          </div>
          {upload}
        </div>
        <div style={bar}><Btn full kind="good" onClick={() => setStep(2)} disabled={!!missing}>{missing || "Continue"}</Btn></div>
        <button type="button" onClick={onSkip} style={{ display: "block", width: "100%", margin: "20px 0 10px", minHeight: 44, background: "none", border: "none", cursor: "pointer", font: `600 14px ${FB}`, color: C.mist }}>I'm not with {nm}</button>
      </Fade>}
      {step === 2 && <Fade k="j2">
        <h2 style={h2}>One last thing</h2>
        <p style={sub}>DRIFT isn't your employer or your insurer. {nm} pays you, not DRIFT. Check each point to finish.</p>
        <div style={{ height: 16 }} />
        <DriverConsent key={hand ? "h" : "p"} inCrew hand={hand} busy={busy} agreeLabel={busy ? "Saving…" : "Agree and join"} onAgree={finish} />
        <div style={{ height: 24 }} />
      </Fade>}
    </div>
  );
}
// Someone who already drives for DRIFT opened an invite link.
function JoinSheet({ code, onClose, reload }) {
  const { dispatch } = useStore(), inv = useInvite(code), [busy, setBusy] = useState(false), [err, setErr] = useState("");
  if (inv.state === "loading") return null;
  if (!inv.name) return <Sheet onClose={onClose}><h3 style={{ ...H(22), color: C.ice, margin: "0 0 6px" }}>That crew link doesn't work</h3><p style={{ ...sub, marginBottom: 16 }}>{inv.state === "error" ? "Check your signal, then open the link again." : "Ask for a new one."}</p><Btn full kind="dark" onClick={onClose}>OK</Btn></Sheet>;
  const go = async () => { setBusy(true); setErr(""); try { await send("join", { code }); await reload(); dispatch({ type: "TOAST", msg: `You're in ${inv.name}'s crew.` }); onClose(); } catch (e) { setErr(e.message); setBusy(false); } };
  return <Sheet onClose={busy ? undefined : onClose}>
    <h3 style={{ ...H(24), color: C.ice, margin: "0 0 6px" }}>Join {inv.name}?</h3>
    <p style={{ ...sub, marginBottom: 10 }}>{theySee(inv.name)}</p>
    <p style={{ ...sub, marginBottom: 16 }}>Jobs you've already taken still pay you. You can leave the crew anytime in Account.</p>
    {err && <Err>{err}</Err>}
    <Btn full kind="good" disabled={busy} onClick={go}>{busy ? "Joining…" : `Join ${inv.name}`}</Btn><div style={{ height: 8 }} /><Btn full kind="dark" disabled={busy} onClick={onClose}>Not now</Btn>
  </Sheet>;
}
function MineSheet({ onClose, reload }) {
  const { state, dispatch } = useStore(), c = myCrew(state), [sure, setSure] = useState(false), [busy, setBusy] = useState(false), [err, setErr] = useState("");
  if (!c) return null;
  const leave = async () => { setBusy(true); setErr(""); try { await send("leave"); await reload(); dispatch({ type: "TOAST", msg: "You left the crew. Check your payout method below." }); onClose(); } catch (e) { setErr(e.message); setBusy(false); } };
  return <Sheet onClose={onClose}>
    <h3 style={{ ...H(24), color: C.ice, margin: "0 0 6px" }}>{c.company.name}</h3>
    <p style={{ ...sub, marginBottom: 16 }}>{sure ? "New jobs you take will pay you directly. Jobs you did with the crew still pay the company." : theySee(c.company.name)}</p>
    {err && <Err>{err}</Err>}
    {sure ? <><Btn full kind="danger" disabled={busy} onClick={leave}>{busy ? "Leaving…" : "Leave the crew"}</Btn><div style={{ height: 8 }} /><Btn full kind="dark" onClick={() => setSure(false)}>Stay</Btn></> : <Btn full kind="dark" onClick={() => setSure(true)}>Leave this crew</Btn>}
  </Sheet>;
}

// ---------- the owner's Crew tab ----------
const STORM = { yes: ["In", "push"], maybe: ["Maybe", "amber"], out: ["Out", "danger"] };
function standing(d) {
  if (d.suspended) return ["Paused by DRIFT", C.danger];
  if (!d.cleared) return d.license === "missing" ? [d.role === "owner" ? "Not driving" : "No license yet", C.mist] : d.license === "rejected" ? ["New license photo needed", C.danger] : ["Being checked", C.amber];
  if (d.busy) return [d.busy > 1 ? `On ${d.busy} jobs` : "On a job", C.push];
  return d.online ? ["Online", C.push] : ["Offline", C.mist];
}
function Home({ reload }) {
  const { state, dispatch } = useStore(), c = myCrew(state), say = (msg) => dispatch({ type: "TOAST", msg });
  const [open, setOpen] = useState(null), [busy, setBusy] = useState(null), alive = useRef(true);
  useEffect(() => { alive.current = true; reload(); const iv = setInterval(() => { if (document.visibilityState === "visible") reload(); }, 15000); return () => { alive.current = false; clearInterval(iv); }; }, []);
  if (!c?.crew) return <Skeleton h={160} r={18} />;
  const { company, crew, jobs, open: free, storm, money } = c, ok = company.status === "approved", name = (id) => { const d = crew.find((x) => x.id === id); return d ? (d.id === state.userId ? "You" : d.name) : "Someone"; };
  const link = `${window.location.origin}/?join=${company.code}`, text = `Join ${company.name} on DRIFT so I can send you plow jobs. Takes about 2 minutes, have your license handy: ${link}`;
  const act = async (key, what, body, done) => { setBusy(key); try { const r = await send(what, body); await reload(); if (alive.current && done) say(typeof done === "function" ? done(r) : done); return r; } catch (e) { say(e.message); return null; } finally { if (alive.current) setBusy(null); } };
  const copy = async () => { try { await navigator.clipboard.writeText(link); say("Link copied"); } catch { say(link); } };
  const alone = crew.length === 1, ready = crew.filter((d) => d.cleared && !d.suspended).length;
  const said = (a) => crew.filter((d) => d.storm === a), quiet = crew.filter((d) => !d.storm && d.id !== state.userId);
  const invite = <div style={{ display: "flex", gap: 8 }}>
    <a href={`sms:?&body=${encodeURIComponent(text)}`} style={{ flex: 1, minHeight: 50, borderRadius: 999, display: "flex", alignItems: "center", justifyContent: "center", gap: 8, textDecoration: "none", font: `700 16px ${FB}`, background: alone ? C.amber : C.slate, color: alone ? C.onAmber : C.ice, border: `1px solid ${alone ? "transparent" : C.line}` }}><Icon e="chat" s={18} />{alone ? "Text my crew" : "Text a new driver"}</a>
    <button type="button" onClick={copy} style={{ ...miniBtn, minHeight: 50, borderRadius: 999, padding: "0 18px" }}>Copy link</button></div>;
  const job = (j, action) => <div key={j.id} style={{ display: "flex", alignItems: "center", gap: 12, padding: "13px 14px", borderBottom: `1px solid ${C.lineSoft}` }}>
    <div style={{ flex: 1, minWidth: 0 }}><div style={{ font: `600 15px/1.3 ${FB}`, color: C.ice, overflowWrap: "anywhere" }}>{(j.address || "Address in the app").split(",")[0]}</div>
      <div style={{ ...small, color: C.mist, marginTop: 2 }}>{[usd(j.pay), KIND[j.kind] || "Job", j.when, j.driverId && `${name(j.driverId)}${j.when ? "" : j.started ? " is there" : " is on the way"}`].filter(Boolean).join(" · ")}</div></div>
    <button type="button" disabled={!ok} onClick={() => setOpen({ k: "give", j })} style={{ ...miniBtn, minHeight: 44, flexShrink: 0, ...(action === "Give" ? { background: C.push, color: C.onPush, border: "1px solid transparent" } : {}) }}>{action}</button></div>;
  const head = (t, right) => <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", margin: "24px 2px 8px" }}><h2 style={{ font: `700 18px ${FB}`, color: C.ice, margin: 0 }}>{t}</h2>{right && <span style={{ ...small, color: C.mist }}>{right}</span>}</div>;
  return (
    <section style={{ paddingTop: 14, paddingBottom: 28 }}>
      <h1 style={{ ...H(30), color: C.ice, margin: "0 0 4px", overflowWrap: "anywhere" }}>{company.name}</h1>
      <p style={{ ...sub, marginBottom: 14 }}>{alone ? "Add your drivers to get rolling." : `${plural(crew.length, "person").replace("persons", "people")}, ${ready} ready for jobs.`}</p>
      {!ok && <div role="status" style={{ padding: 16, borderRadius: 18, background: C.amber + "14", border: `1.5px solid ${C.amber}66`, marginBottom: 14 }}>
        <div style={{ font: `700 17px ${FB}`, color: C.ice }}>{company.status === "paused" ? "Your company is paused" : "DRIFT is checking your company"}</div>
        <p style={{ ...small, color: C.mist, marginTop: 6 }}>{company.status === "paused" ? "Nobody in the crew can take jobs. Contact DRIFT at driftplowing@gmail.com." : "You can text your crew now so they're ready when you're approved. We'll send you a notification."}</p></div>}
      {alone && company.status !== "paused" && invite}

      {storm && !alone && <Card style={{ marginBottom: 4 }}>
        <div style={{ font: `700 17px ${FB}`, color: C.ice }}>About {storm.inches}" is coming</div>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(4,1fr)", margin: "12px 0" }}>{[["In", said("yes").length, C.push], ["Maybe", said("maybe").length, C.amber], ["Out", said("out").length, C.danger], ["No answer", crew.filter((d) => !d.storm).length, C.mist]].map(([l, n, col]) => <div key={l}><div style={{ font: `800 28px/1 ${FD}`, color: n ? col : C.mistDim }}>{n}</div><div style={{ ...small, fontSize: 12.5, color: C.mist, marginTop: 3 }}>{l}</div></div>)}</div>
        {quiet.length > 0 && <Btn full sm kind="dark" disabled={busy === "nudge"} onClick={() => act("nudge", "nudge", {}, (r) => (r.sent ? `Asked ${plural(r.asked, "driver")}` : "They don't have notifications on. Text them instead."))}>Ask {quiet.length === 1 ? firstName(quiet[0].name) : `the other ${quiet.length}`}</Btn>}
      </Card>}

      {jobs.length > 0 && <>{head("Your crew's jobs")}<ListGroup>{jobs.map((j) => job(j, "Move"))}</ListGroup></>}
      {ok && <>{head("Open jobs", free.length ? String(free.length) : null)}{free.length ? <ListGroup>{free.map((j) => job(j, "Give"))}</ListGroup>
        : <Card flat><p style={{ ...small, color: C.mist }}>No open jobs right now. New ones show up here when customers book.</p></Card>}</>}

      {!alone && <>{head("Drivers")}<ListGroup>{crew.map((d, i) => { const [w, col] = standing(d); return (
        <button key={d.id} type="button" onClick={() => setOpen({ k: "driver", id: d.id })} style={{ width: "100%", display: "flex", alignItems: "center", gap: 12, padding: "13px 14px", background: "none", border: "none", borderBottom: i === crew.length - 1 ? "none" : `1px solid ${C.lineSoft}`, cursor: "pointer", textAlign: "left" }}>
          <span style={{ flex: 1, minWidth: 0 }}><span style={{ display: "block", font: `600 15px/1.3 ${FB}`, color: C.ice, overflowWrap: "anywhere" }}>{d.id === state.userId ? `${d.name} (you)` : d.name}</span>
            <span style={{ display: "block", ...small, color: C.mist, marginTop: 2 }}><span style={{ color: col, fontWeight: 600 }}>{w}</span>{storm && d.storm ? ` · ${STORM[d.storm][0]} for the storm` : ""}</span></span>
          <span style={{ textAlign: "right", flexShrink: 0 }}><span style={{ display: "block", font: `700 15px ${FB}`, color: C.ice }}>{usd(d.week)}</span><span style={{ display: "block", ...small, fontSize: 12.5, color: C.mist }}>this week</span></span>
          <Icon e="chevronright" s={16} color={C.mistDim} /></button>); })}</ListGroup>
        {company.status !== "paused" && <div style={{ marginTop: 10 }}>{invite}</div>}</>}

      {head("Money")}
      <Card><div style={{ display: "grid", gridTemplateColumns: "repeat(3,1fr)", gap: 8 }}>{[["This week", money.week, plural(money.weekJobs, "job")], ["Not paid yet", money.waiting, "coming to you"], ["All time", money.total, plural(money.totalJobs, "job")]].map(([l, v, s]) => <div key={l}><div style={{ ...small, fontSize: 12.5, color: C.mist }}>{l}</div><div style={{ font: `800 26px/1.1 ${FD}`, color: C.ice, marginTop: 2 }}>{usd(v)}</div><div style={{ ...small, fontSize: 12.5, color: C.mist }}>{s}</div></div>)}</div>
        <p style={{ ...small, color: C.mist, marginTop: 12 }}>Tips included. DRIFT pays the company weekly, and you pay your drivers.</p></Card>

      {head("Settings")}
      <ListGroup>
        <button type="button" role="switch" aria-checked={company.selfTake} disabled={busy === "self"} onClick={() => act("self", "save", { selfTake: !company.selfTake }, company.selfTake ? "Only you hand out jobs now" : "Drivers can take jobs themselves")}
          style={{ width: "100%", display: "flex", alignItems: "center", gap: 12, padding: 14, background: "none", border: "none", borderBottom: `1px solid ${C.lineSoft}`, cursor: "pointer", textAlign: "left" }}>
          <span style={{ flex: 1 }}><span style={{ display: "block", font: `600 15px ${FB}`, color: C.ice }}>Drivers can take jobs themselves</span><span style={{ display: "block", ...small, color: C.mist, marginTop: 1 }}>{company.selfTake ? "They see open jobs and pick" : "Only you hand out jobs"}</span></span><Toggle on={company.selfTake} /></button>
        <ListRow icon="building" tint={C.plow} title="Company name and trucks" sub={plural(company.trucks, "truck")} onClick={() => setOpen({ k: "edit" })} />
        <ListRow icon="link" tint={C.mist} title="Get a new invite link" sub="Turns off the old one" onClick={() => setOpen({ k: "link" })} last />
      </ListGroup>

      {open?.k === "give" && <GiveSheet j={open.j} crew={crew} me={state.userId} busy={busy} onClose={() => setOpen(null)} name={name}
        onPick={async (d) => { const r = await act(d.id, "give", { jobId: open.j.id, memberId: d.id, from: open.j.driverId || undefined }, d.id === state.userId ? "It's yours. Opening it now." : `${firstName(d.name)} has it now`); setOpen(null); if (!r) reload(); }} />}
      {open?.k === "driver" && <DriverSheet d={crew.find((x) => x.id === open.id)} me={open.id === state.userId} co={company.name} busy={!!busy} onClose={() => setOpen(null)} act={act} />}
      {open?.k === "edit" && <EditSheet company={company} busy={!!busy} onClose={() => setOpen(null)} onSave={async (b) => { if (await act("edit", "save", b, "Saved")) setOpen(null); }} />}
      {open?.k === "link" && <Sheet onClose={() => setOpen(null)}><h3 style={{ ...H(22), color: C.ice, margin: "0 0 6px" }}>Turn off the old link?</h3><p style={{ ...sub, marginBottom: 16 }}>Do this if it got passed to someone who shouldn't have it. Your current drivers stay in the crew.</p>
        <Btn full kind="good" disabled={!!busy} onClick={async () => { await act("link", "newlink", {}, "New link ready"); setOpen(null); }}>Get a new link</Btn><div style={{ height: 8 }} /><Btn full kind="dark" onClick={() => setOpen(null)}>Keep this one</Btn></Sheet>}
    </section>
  );
}

function GiveSheet({ j, crew, me, busy, onClose, onPick, name }) {
  return <Sheet onClose={onClose}>
    <h3 style={{ ...H(24), color: C.ice, margin: "0 0 4px" }}>{j.driverId ? "Move this job to" : "Give this job to"}</h3>
    <p style={{ ...sub, marginBottom: 14 }}>{[(j.address || "").split(",")[0], usd(j.pay), j.when].filter(Boolean).join(" · ")}{j.driverId ? `. ${name(j.driverId)} ${name(j.driverId) === "You" ? "have" : "has"} it now.` : ""}{j.started ? " The new driver starts with their own before photo." : ""}</p>
    <ListGroup>{crew.filter((d) => d.id !== j.driverId).map((d, i, l) => { const [w, col] = standing(d), off = !d.cleared || d.suspended; return (
      <button key={d.id} type="button" disabled={off || !!busy} onClick={() => onPick(d)} style={{ width: "100%", display: "flex", alignItems: "center", gap: 12, minHeight: 60, padding: "12px 14px", background: "none", border: "none", borderBottom: i === l.length - 1 ? "none" : `1px solid ${C.lineSoft}`, cursor: off ? "default" : "pointer", textAlign: "left", opacity: off ? 0.6 : 1 }}>
        <span style={{ flex: 1, minWidth: 0 }}><span style={{ display: "block", font: `600 15px ${FB}`, color: C.ice }}>{d.id === me ? "Me" : d.name}</span><span style={{ display: "block", ...small, color: col, marginTop: 1 }}>{w}{d.storm === "out" ? " · said they're out" : ""}</span></span>
        {busy === d.id ? <span style={{ ...small, color: C.mist }}>Sending…</span> : !off && <Icon e="chevronright" s={16} color={C.mistDim} />}</button>); })}</ListGroup>
    {crew.length === 1 && <p style={{ ...small, color: C.mist, marginTop: 12 }}>Text your crew the invite link to add drivers.</p>}
  </Sheet>;
}

function DriverSheet({ d, me, co, busy, onClose, act }) {
  const [share, setShare] = useState(d?.share ?? ""), [sure, setSure] = useState(false);
  if (!d) return null;
  const [w, col] = standing(d), tel = String(d.phone || "").replace(/\D/g, "").slice(-10), cut = share === "" ? null : Number(share);
  const line = (l, v) => <div style={{ display: "flex", justifyContent: "space-between", gap: 12, padding: "11px 0", borderTop: `1px solid ${C.lineSoft}`, font: `400 15px ${FB}`, color: C.mist }}><span>{l}</span><b style={{ color: C.ice, fontWeight: 600 }}>{v}</b></div>;
  return <Sheet onClose={onClose}>
    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 12, marginBottom: 14 }}><div style={{ minWidth: 0 }}><h3 style={{ ...H(24), color: C.ice, margin: "0 0 4px", overflowWrap: "anywhere" }}>{d.name}</h3><p style={{ ...small, color: C.mist }}>{d.truck || (d.tools || []).join(", ") || "Driver"}</p></div><Chip color={col}>{w}</Chip></div>
    {!me && tel.length === 10 && <div style={{ display: "flex", gap: 8, marginBottom: 14 }}>{[["sms", "Text", "chat"], ["tel", "Call", "phone"]].map(([p, l, ic]) => <a key={p} href={`${p}:+1${tel}`} style={{ ...miniBtn, flex: 1, minHeight: 48, display: "flex", alignItems: "center", justifyContent: "center", gap: 8, textDecoration: "none", font: `600 15px ${FB}` }}><Icon e={ic} s={17} />{l}</a>)}</div>}
    {line("This week", `${usd(d.week)} · ${plural(d.weekJobs, "job")}`)}{line("All time", `${usd(d.total)} · ${plural(d.totalJobs, "job")}`)}
    {!me && <div style={{ borderTop: `1px solid ${C.lineSoft}`, padding: "12px 0 0" }}>
      <label style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, font: `400 15px ${FB}`, color: C.mist }}>Their cut of each job
        <span style={{ display: "flex", alignItems: "center", gap: 6 }}><input value={share} inputMode="numeric" placeholder="–" aria-label="Their cut, percent" onChange={(e) => setShare(e.target.value.replace(/\D/g, "").slice(0, 3))} onBlur={() => { if (cut !== (d.share ?? null) && !(cut > 100)) act("share", "share", { memberId: d.id, share: cut }, "Saved"); }}
          style={{ width: 64, minHeight: 44, textAlign: "center", borderRadius: 12, border: `1px solid ${cut > 100 ? C.danger : C.line}`, background: C.slate, color: C.ice, font: `600 16px ${FB}` }} />%</span></label>
      <p style={{ ...small, color: C.mist, margin: "8px 0 14px" }}>{cut > 100 ? "That's more than 100%." : cut !== null ? <>You'd owe {firstName(d.name)} <b style={{ color: C.ice }}>{usd(d.week * cut / 100)}</b> for this week.</> : "Add it and we'll figure out what you owe them each week."} Only you see this. DRIFT doesn't pay them.</p>
      {sure ? <><p style={{ ...small, color: C.ice, marginBottom: 10 }}>{firstName(d.name)} can keep driving with DRIFT on their own. Jobs they did for {co} still pay you.</p><Btn full kind="danger" disabled={busy} onClick={async () => { if (await act("remove", "remove", { memberId: d.id }, `${firstName(d.name)} is out of the crew`)) onClose(); }}>Remove {firstName(d.name)}</Btn><div style={{ height: 8 }} /><Btn full kind="dark" onClick={() => setSure(false)}>Keep them</Btn></>
        : <Btn full kind="dark" onClick={() => setSure(true)}>Remove from crew</Btn>}</div>}
  </Sheet>;
}
function EditSheet({ company, busy, onClose, onSave }) {
  const [name, setName] = useState(company.name), [trucks, setTrucks] = useState(company.trucks), ok = name.trim().length >= 2;
  return <Sheet onClose={onClose}><h3 style={{ ...H(24), color: C.ice, margin: "0 0 14px" }}>Your company</h3>
    <div style={{ display: "grid", gap: 14, marginBottom: 16 }}><Field label="Company name" icon="building" value={name} onChange={setName} validate={(v) => (v.trim().length >= 2 ? true : "Add your company's name")} /><Trucks value={trucks} onChange={setTrucks} /></div>
    <Btn full kind="good" disabled={busy || !ok} onClick={() => onSave({ name, trucks })}>Save</Btn></Sheet>;
}
