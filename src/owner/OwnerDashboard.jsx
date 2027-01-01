// DRIFT owner dashboard ("Control room").
// Phone: a home screen that says what's going on, and a bar at the bottom for the rest.
// Computer: the same pages with everything listed down the side.
import React, { Suspense, lazy, useCallback, useEffect, useRef, useState } from "react";
import { C, FD } from "../theme.js";
import Icon from "../Icon.jsx";
import { api, OwnerProvider, OwnerStyles, UiProvider, useOwner, useUi, useLoad, Btn, Card, Row, Seg, Section, plural, money } from "./core.jsx";
import { SheetHost, useNav, NeedsList, JobsPanel, MapPanel, DriversNow, CustomersNow, TodayStats, DriversPanel, CustomersPanel, PayoutsPanel,
  MessagePanel, SnowPanel, LinksPanel, PatternsPanel, ErrorsPanel } from "./parts.jsx";
import { AnalyticsPanel, EarningsPanel } from "./analytics.jsx";
import { TaxPanel } from "./tax.jsx";
import { VersionsPanel, VersionsHome, useVersions } from "./versions.jsx";
import { PREVIEW } from "../lib/preview.js";
import { Glass, Grid4, RoomStyles } from "./room.jsx";


// ---------- pages ----------
function People({ start }) { const [w, setW] = useState(start || "drivers"); return <div className="o-page" style={{ gap: 14 }}><Seg label="Who" value={w} onChange={setW} options={[["drivers", "Drivers"], ["customers", "Customers"]]} />{w === "drivers" ? <DriversPanel /> : <CustomersPanel />}</div>; }
const Money = () => <div className="o-page"><Section title="Pay drivers"><PayoutsPanel /></Section><Section title="What came in"><EarningsPanel /></Section></div>;
const Messages = () => <div className="o-page"><Section title="Send a message" note="Shows up as a notification on their phone."><Card><MessagePanel /></Card></Section><Section title="Snow alerts"><Card><SnowPanel /></Card></Section></div>;
const LiveMapPage = () => <div className="o-page"><MapPanel height={400} /><Section title="Drivers"><DriversNow /></Section><Section title="Customers in the app now"><CustomersNow /></Section></div>;
// The plow company CRM is its own full screen, not a page inside this one (see Room below).
const CrmInOwner = lazy(() => import("../crm/CrmApp.jsx").then((m) => ({ default: m.CrmInOwner })));
const PAGES = {
  needs: ["Needs you", () => <NeedsList split />, "warning", "Problems, waiting jobs and driver pay"], jobs: ["Jobs", (p) => <JobsPanel board {...p} />, "receipt", "Every booking, open or done"], people: ["People", People, "user", "Drivers and customers"],
  money: ["Money", Money, "cash", "Pay drivers and see earnings"], map: ["Live map", LiveMapPage, "map", "Jobs and drivers right now"], messages: ["Messages", Messages, "bell", "Alerts to drivers or customers"],
  analytics: ["Analytics", AnalyticsPanel, "signal", "Any period, compared"], funnel: ["Booking steps", () => <AnalyticsPanel start="visitors" />, "target", "Where people stop before booking"], links: ["Share and track", LinksPanel, "share", "Post pictures, links and where sign-ups come from"],
  taxes: ["Taxes", TaxPanel, "receipt", "Driver pay, Stripe fees and profit"], patterns: ["Watch list", PatternsPanel, "shield", "Possible off-app deals"], errors: ["App errors", ErrorsPanel, "lifebuoy", "Crashes and failed charges"],
  crm: ["Plow company CRM", () => null, "plowtruck", "Sample screens, nothing saved"],
  versions: ["New versions", VersionsPanel, "mobile", "Try changes before they go live"],
};
const SIDE = [["Run the day", ["needs", "jobs", "map", "messages"]], ["People and pay", ["people", "money", "taxes", "patterns"]], ["Grow and fix", ["crm", "versions", "analytics", "funnel", "links", "errors"]]];
const MENU = [["Run the day", ["needs", "map", "messages", "taxes", "patterns"]], ["Grow and fix", ["crm", "versions", "analytics", "funnel", "links", "errors"]]];
const DOCK = [["home", "Home"], ["jobs", "Jobs"], ["people", "People"], ["money", "Money"], ["menu", "Menu"]];
const FIND = Object.entries(PAGES).map(([k, [l, , i, about]]) => [k, l, about, i]);
const isTab = (p) => DOCK.some(([k]) => k === p);
const known = (p) => p === "home" || p === "menu" || !!PAGES[p];

function Refresh() {
  const o = useOwner(), ui = useUi(), [busy, setBusy] = useState(false), alive = useRef(true);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  return <button type="button" className={`o-x${busy ? " spin" : ""}`} aria-label="Refresh" disabled={busy} onClick={async () => { setBusy(true); await o.refresh(); if (alive.current) setBusy(false); ui.say("Up to date."); }}><Icon name="repeat" s={19} /></button>;
}
const FindBtn = ({ wide }) => { const nav = useNav(); return <button type="button" className={wide ? "b-find" : "o-x"} aria-label="Find anything" onClick={() => nav.open("find", { pages: FIND })}><Glass s={wide ? 18 : 20} />{wide && <span>Find anything</span>}</button>; };

// ---------- home: what's going on, in one sentence ----------
function headline(o) {
  const w = o.waiting.length, a = o.active.length, s = o.upcoming.length, on = o.online.length, free = o.online.filter((d) => !d.busy).length;
  if (!o.live.data) return o.live.error ? ["Can't reach DRIFT", "Check your signal, then try again.", "retry"] : ["Checking…", " "];
  if (w && !on) return [`${plural(w, "job")} waiting, no drivers online`, "Send an alert to get someone out there.", "drivers"];
  if (w) return [`${plural(w, "job")} waiting for a driver`, `${plural(on, "driver")} online, ${free ? `${free} free right now` : "all on a job"}.`, free ? "online_drivers" : "drivers"];
  if (a) return [`${plural(a, "job")} in progress`, "Nobody's waiting."];
  if (s) return ["All quiet right now", `${plural(s, "plow")} scheduled${on ? `, ${plural(on, "driver")} online` : ""}.`];
  return ["All quiet right now", on ? `${plural(on, "driver")} online, no open jobs.` : "No open jobs."];
}
function Hero({ go }) {
  const o = useOwner(), nav = useNav(), [title, sub, act] = headline(o), ready = !!o.live.data;
  const counts = [["Waiting", o.waiting.length, "jobs:waiting"], ["In progress", o.active.length, "jobs:active"], ["Scheduled", o.upcoming.length, "jobs:scheduled"], ["Online", o.online.length, "map"]];
  return <section className="b-hero" aria-label="Right now">
    <h1>{title}</h1><p>{sub}</p>
    {act && (act === "retry" ? <button type="button" className="b-act" onClick={() => o.refresh()}>Try again</button>
      : <button type="button" className="b-act" onClick={() => nav.open("message", act === "online_drivers" ? { audience: act, preset: 0 } : { audience: act, title: "Jobs waiting near you", body: "People need a plow right now. Go online in DRIFT to grab one." })}><Icon name="bell" s={18} />{act === "online_drivers" ? "Alert online drivers" : "Alert all drivers"}</button>)}
    <div className="b-count">{counts.map(([l, n, to]) => <button type="button" key={l} className={l === "Waiting" && n ? "hot" : ""} onClick={() => go(to)} aria-label={`${l}: ${ready ? n : "loading"}`}><strong>{ready ? n : "–"}</strong>{l}</button>)}</div>
  </section>;
}
// ---------- test mode: quiet everyone but the test accounts ----------
function TestMode({ t }) {
  const o = useOwner(), ui = useUi(), [q, setQ] = useState(""), [busy, setBusy] = useState(false), d = t.data;
  if (!d) return null;
  const users = d.users || [], on = !!d.on;
  const save = async (next, ids) => {
    setBusy(true);
    try {
      const r = await api("set-test-mode", { on: next, users: ids }); await t.reload(); setQ("");
      const n = r.missed ? r.missed.live + r.missed.scheduled : 0;
      if (next !== on) ui.say(next ? "Notifications are off for everyone but your test accounts." : `Notifications are back on.${n ? ` ${plural(n, "real booking")} just went out to drivers.` : ""}`);
    } catch (e) { ui.say(e.message); }
    setBusy(false);
  };
  if (!d.ready) return <Section title="Notifications"><Card><b>One setup step left</b><p style={{ margin: "6px 0 0", color: "var(--mid)" }}>Run supabase/test-mode.sql in Supabase to unlock the off switch.</p></Card></Section>;
  const people = [...(o.drivers.data?.drivers || []).map((p) => ({ ...p, driver: true })), ...(o.customers.data?.customers || [])];
  const have = new Set(users.map((u) => u.id)), found = q.trim().length < 2 ? [] : people.filter((p) => !have.has(p.id) && `${p.name} ${p.email}`.toLowerCase().includes(q.trim().toLowerCase())).slice(0, 6);
  const ids = users.map((u) => u.id);
  return <Section title="Notifications"><Card>
    <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
      <div style={{ flex: 1, minWidth: 0 }}><b style={{ fontSize: 17 }}>{on ? "Off while you test" : "On for everyone"}</b>
        <p style={{ margin: "3px 0 0", color: "var(--mid)" }}>{on ? "Only your test accounts get alerts. Jobs they book are hidden from real drivers." : "Turn off to test without bothering real customers and drivers."}</p></div>
      <button type="button" role="switch" aria-checked={!on} aria-label="Notifications for everyone" disabled={busy} onClick={() => save(!on, ids)} style={{ flex: "none", width: 62, height: 36, borderRadius: 99, border: 0, padding: 4, cursor: "pointer", background: on ? "var(--line)" : "var(--good)", opacity: busy ? .6 : 1 }}>
        <span style={{ display: "block", width: 28, height: 28, borderRadius: 99, background: "#fff", transform: on ? "none" : "translateX(26px)", transition: "transform .18s" }} /></button></div>
    <div style={{ borderTop: "1px solid var(--soft)", marginTop: 14, paddingTop: 12 }}><b>Test accounts</b>
      <p style={{ margin: "2px 0 8px", color: "var(--mid)" }}>Add the account you book with and the one you drive with.</p>
      {users.map((u) => <div key={u.id} style={{ display: "flex", alignItems: "center", gap: 10, minHeight: 48 }}><span style={{ flex: 1, minWidth: 0, overflowWrap: "anywhere" }}><b>{u.name}</b> <span style={{ color: "var(--mid)" }}>{u.driver ? "Driver" : "Customer"}{u.email ? ` · ${u.email}` : ""}</span></span>
        <Btn small disabled={busy || (on && users.length === 1)} onClick={() => save(on, ids.filter((x) => x !== u.id))}>Remove</Btn></div>)}
      <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Add someone by name or email" aria-label="Add a test account" style={{ width: "100%", minHeight: 46, marginTop: 6, padding: "0 13px", borderRadius: 12, border: "1px solid var(--line)", background: "var(--bg)", color: "var(--ink)", font: "inherit", fontSize: 16 }} />
      {found.map((p) => <button type="button" key={p.id} disabled={busy} onClick={() => save(on, [...ids, p.id])} style={{ display: "flex", width: "100%", alignItems: "center", gap: 10, minHeight: 48, padding: "0 4px", border: 0, borderBottom: "1px solid var(--soft)", background: "none", color: "var(--ink)", font: "inherit", textAlign: "left", cursor: "pointer" }}>
        <span style={{ flex: 1, minWidth: 0, overflowWrap: "anywhere" }}><b>{p.name || "No name"}</b> <span style={{ color: "var(--mid)" }}>{p.driver ? "Driver" : "Customer"}{p.email ? ` · ${p.email}` : ""}</span></span><b style={{ color: "var(--main)" }}>Add</b></button>)}
      {q.trim().length > 1 && !found.length && <p style={{ margin: "8px 0 0", color: "var(--mid)" }}>Nobody matches that.</p>}
    </div></Card></Section>;
}
// Who said they're plowing, the evening before snow.
const SAID = [["yes", "In"], ["maybe", "Maybe"], ["out", "Out"], [null, "No answer"]];
function StormCheckin() {
  const r = useLoad("storm-checkins", null, 180000), nav = useNav(), [pick, setPick] = useState("yes"), d = r.data;
  if (!d?.asked) return null;
  const said = (k) => d.drivers.filter((x) => x.answer === k), list = said(pick);
  return <Section title="Who's plowing tomorrow" note={`Drivers were asked about the ${Math.round(d.inches)}" on the way.`}><Card>
    <Seg label="Answer" value={pick} onChange={setPick} options={SAID.map(([k, l]) => [k, l, said(k).length])} />
    {list.length ? list.map((x) => <Row key={x.id} title={x.name} sub={x.answer && x.alertsOn === false ? "Alerts are off on their phone" : undefined} onClick={() => nav.open("driver", { id: x.id, name: x.name })} />) : <p className="o-empty">Nobody here.</p>}
  </Card></Section>;
}
function Home({ go, test }) {
  const o = useOwner(), versions = useVersions();
  return <div className="o-page b-home"><Hero go={go} /><VersionsHome v={versions} /><StormCheckin /><TestMode t={test} />
    <div className="b-two"><Section title="Needs you" right={o.needs.length > 0 && <button type="button" className="b-more" onClick={() => go("needs")}>See all {o.needs.length}</button>}><NeedsList limit={4} onMore={() => go("needs")} /></Section>
      <Section title="Live map" right={<button type="button" className="b-more" onClick={() => go("map")}>Open map</button>}><MapPanel height={270} bare /></Section></div>
    <Section title="Today"><TodayStats go={go} /></Section></div>;
}
function Menu({ go, email, onSignOut }) {
  const o = useOwner();
  const line = (k) => k === "needs" ? (!o.needsReady ? "Checking…" : o.needs.length ? `${plural(o.needs.length, "thing")} to handle` : o.failed.length ? "Couldn't check everything" : "All clear") : PAGES[k][3];
  return <div className="o-page">{MENU.map(([g, ks]) => <Section key={g} title={g}><div className="b-tiles">{ks.map((k) => <button type="button" key={k} className={`b-tile${k === "needs" && o.needs.length ? " hot" : ""}`} onClick={() => go(k)}><span><Icon name={PAGES[k][2]} s={21} /></span><b>{PAGES[k][0]}</b><small>{line(k)}</small></button>)}</div></Section>)}
    <Card className="list"><Row icon="user" title={email || "Signed in"} sub="Owner account" right={<Btn small onClick={onSignOut}>Sign out</Btn>} /></Card></div>;
}

const KEY = "drift.owner.page";
const saved = () => { try { const p = sessionStorage.getItem(KEY); return p && known(p) ? p : "home"; } catch { return "home"; } };
function Room({ email, onSignOut, askBack }) {
  const o = useOwner(), sheetBack = useRef(null), [at, setAt] = useState(() => ({ p: saved(), f: null, n: 0, up: "menu" })), cur = useRef(at); cur.current = at;
  const show = (p, f) => { setAt((s) => ({ p, f: f || null, n: s.n + 1, up: isTab(s.p) ? s.p : s.up })); try { sessionStorage.setItem(KEY, p); } catch { /* private mode */ } window.scrollTo(0, 0); };
  const go = (to) => { const [p, f] = to.split(":"); const same = cur.current.p === p && !f; if (!same) window.history.pushState({ ...window.history.state, owner: p, f }, ""); show(p, f); };
  const goRef = useRef(go); goRef.current = go;
  // The phone's back swipe closes what's on top first, then goes back a page.
  useEffect(() => {
    // One spare step under the first page, so backing out of a pop-up there doesn't leave the dashboard.
    if (!window.history.state?.owner) { window.history.replaceState({ ...window.history.state, ownerRoot: true }, ""); window.history.pushState({ owner: cur.current.p }, ""); }
    const back = (e) => {
      if (askBack.current?.() || sheetBack.current?.()) { window.history.pushState({ owner: cur.current.p, f: cur.current.f }, ""); return; }
      if (e.state?.ownerRoot) { if (cur.current.p === "home") window.history.back(); else { window.history.pushState({ owner: "home" }, ""); show("home"); } return; }
      const p = e.state?.owner; if (p && known(p)) show(p, e.state.f);
    };
    window.addEventListener("popstate", back); return () => window.removeEventListener("popstate", back);
  }, []);
  const test = useLoad("test-mode", null, 60000);
  const { p, f, n } = at, P = PAGES[p]?.[1], title = p === "home" ? "Home" : p === "menu" ? "Menu" : PAGES[p][0];
  const tab = isTab(p) ? p : at.up, needN = o.needs.length;
  const crmGo = useCallback((page, arg) => goRef.current(`crm:${page}${arg ? `/${arg}` : ""}`), []);
  if (p === "crm") { const [page, arg] = (f || "home").split("/"); return <Suspense fallback={<p style={{ padding: 24 }} aria-busy="true">Opening the CRM…</p>}><CrmInOwner page={page} arg={arg} go={crmGo} onExit={() => go("home")} backRef={sheetBack} /></Suspense>; }
  const side = (k, l, i) => <button type="button" key={k} aria-current={p === k ? "page" : undefined} onClick={() => go(k)}><Icon name={i} s={19} />{l}{k === "needs" && needN > 0 && <em>{needN}</em>}</button>;
  return <SheetHost go={go} backRef={sheetBack}><div className="b-shell">
    <nav className="b-side" aria-label="All pages"><div className="b-brand"><span className="b-logo"><Icon name="snowflake" s={17} /></span><b>DRIFT Owner</b></div><FindBtn wide />{side("home", "Home", "home")}{SIDE.map(([g, ks]) => <React.Fragment key={g}><small>{g}</small>{ks.map((k) => side(k, PAGES[k][0], PAGES[k][2]))}</React.Fragment>)}<div className="b-me"><span>{email}</span><Btn small onClick={onSignOut}>Sign out</Btn></div></nav>
    <div className="b-col"><header className={`b-bar${p === "home" ? " home" : ""}`}>
      {p === "home" ? <div className="b-brand"><span className="b-logo"><Icon name="snowflake" s={17} /></span><b>DRIFT Owner</b></div> : <>{!isTab(p) && <button type="button" className="o-x b-back" aria-label={`Back to ${DOCK.find(([k]) => k === at.up)[1]}`} onClick={() => go(at.up)}><Icon name="chevronright" s={20} style={{ transform: "rotate(180deg)" }} /></button>}<h1>{title}</h1></>}
      <span style={{ flex: 1 }} /><FindBtn /><Refresh /></header>
      {PREVIEW && <div role="note" style={{ padding: "10px 16px", background: "var(--info)", color: "var(--bg)", fontWeight: 600, fontSize: 14.5 }}>You're on a test version. The numbers and people here are real.</div>}
      {test.data?.on && <button type="button" onClick={() => go("home")} style={{ display: "block", width: "100%", minHeight: 44, padding: "10px 16px", border: 0, background: C.danger, color: "#fff", font: "inherit", fontWeight: 600, fontSize: 14.5, cursor: "pointer" }}>Notifications are OFF for real customers and drivers{p === "home" ? "" : " · tap to turn on"}</button>}
      <main className="b-main">{p === "home" ? <Home go={go} test={test} /> : p === "menu" ? <Menu go={go} email={email} onSignOut={onSignOut} /> : <P key={n} start={f || undefined} />}</main></div>
    <nav className="b-dock" aria-label="Main">{DOCK.map(([k, l]) => <button type="button" key={k} aria-current={tab === k ? "page" : undefined} onClick={() => go(k)}><span>{k === "menu" ? <Grid4 /> : <Icon name={k === "home" ? "home" : PAGES[k][2]} s={22} />}{k === "home" && needN > 0 && <em aria-label={`${needN} need you`}>{needN > 99 ? "99+" : needN}</em>}</span>{l}</button>)}</nav>
  </div></SheetHost>;
}

export default function OwnerDashboard({ email, onSignOut }) {
  const gate = useLoad("summary"), askBack = useRef(null), [denied, setDenied] = useState(false);
  useEffect(() => { if (gate.error === "Owners only") setDenied(true); }, [gate.error]);
  useEffect(() => { document.documentElement.style.background = C.night; }, []);
  return <div className="o-root"><OwnerStyles /><RoomStyles />
    {denied ? <div style={{ padding: 24, maxWidth: 480 }}><Card><h2>Owners only</h2><p style={{ margin: "8px 0 14px", color: "var(--mid)" }}>{email} isn't on the owner list. Sign in with the owner account, or add this email to OWNER_EMAILS in Vercel.</p><Btn onClick={onSignOut}>Sign out</Btn></Card></div>
      : !gate.data && !gate.error ? <p style={{ padding: 24 }} aria-busy="true">Opening your dashboard…</p>
      : <OwnerProvider><UiProvider backRef={askBack}><Room email={email} onSignOut={onSignOut} askBack={askBack} /></UiProvider></OwnerProvider>}
  </div>;
}
