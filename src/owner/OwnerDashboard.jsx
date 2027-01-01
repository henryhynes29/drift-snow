// DRIFT owner dashboard ("Control room").
// Phone: a home screen that says what's going on, and a bar at the bottom for the rest.
// Computer: the same pages with everything listed down the side.
import React, { useEffect, useRef, useState } from "react";
import { C, FD } from "../theme.js";
import Icon from "../Icon.jsx";
import { api, OwnerProvider, OwnerStyles, UiProvider, useOwner, useUi, useLoad, Btn, Card, Row, Seg, Section, plural, money } from "./core.jsx";
import { SheetHost, useNav, NeedsList, JobsPanel, MapPanel, DriversNow, CustomersNow, TodayStats, DriversPanel, CompaniesPanel, CustomersPanel, PayoutsPanel,
  MessagePanel, SnowPanel, LinksPanel, TownsPanel, PatternsPanel, ErrorsPanel } from "./parts.jsx";
import { AnalyticsPanel, EarningsPanel } from "./analytics.jsx";
import { TaxPanel } from "./tax.jsx";
import { VersionsPanel, VersionsHome, useVersions } from "./versions.jsx";
import { PREVIEW } from "../lib/preview.js";

const Glass = ({ s = 20 }) => <svg width={s} height={s} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><circle cx="11" cy="11" r="6.5" /><path d="m16 16 4.5 4.5" /></svg>;
const Grid4 = ({ s = 22 }) => <svg width={s} height={s} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" aria-hidden="true"><rect x="4" y="4" width="6.5" height="6.5" rx="1.6" /><rect x="13.5" y="4" width="6.5" height="6.5" rx="1.6" /><rect x="4" y="13.5" width="6.5" height="6.5" rx="1.6" /><rect x="13.5" y="13.5" width="6.5" height="6.5" rx="1.6" /></svg>;

// ---------- pages ----------
function People({ start }) { const [w, setW] = useState(start || "drivers"); return <div className="o-page" style={{ gap: 14 }}><Seg label="Who" value={w} onChange={setW} options={[["drivers", "Drivers"], ["companies", "Companies"], ["customers", "Customers"]]} />{w === "drivers" ? <DriversPanel /> : w === "companies" ? <CompaniesPanel /> : <CustomersPanel />}</div>; }
const Money = () => <div className="o-page"><Section title="Pay drivers"><PayoutsPanel /></Section><Section title="What came in"><EarningsPanel /></Section></div>;
const Messages = () => <div className="o-page"><Section title="Send a message" note="Shows up as a notification on their phone."><Card><MessagePanel /></Card></Section><Section title="Snow alerts"><Card><SnowPanel /></Card></Section></div>;
const LiveMapPage = () => <div className="o-page"><MapPanel height={400} /><Section title="Drivers"><DriversNow /></Section><Section title="Customers in the app now"><CustomersNow /></Section></div>;
const PAGES = {
  needs: ["Needs you", () => <NeedsList split />, "warning", "Problems, waiting jobs and driver pay"], jobs: ["Jobs", (p) => <JobsPanel board {...p} />, "receipt", "Every booking, open or done"], people: ["People", People, "user", "Drivers and customers"],
  money: ["Money", Money, "cash", "Pay drivers and see earnings"], map: ["Live map", LiveMapPage, "map", "Jobs and drivers right now"], messages: ["Messages", Messages, "bell", "Alerts to drivers or customers"],
  analytics: ["Analytics", AnalyticsPanel, "signal", "Any period, compared"], funnel: ["Booking steps", () => <AnalyticsPanel start="visitors" />, "target", "Where people stop before booking"], links: ["Share and track", LinksPanel, "share", "Post pictures, links and where sign-ups come from"],
  taxes: ["Taxes", TaxPanel, "receipt", "Driver pay, Stripe fees and profit"], patterns: ["Watch list", PatternsPanel, "shield", "Possible off-app deals"], errors: ["App errors", ErrorsPanel, "lifebuoy", "Crashes and failed charges"],
  towns: ["New towns", TownsPanel, "map", "Who wants DRIFT where they live"],
  versions: ["New versions", VersionsPanel, "mobile", "Try changes before they go live"],
};
const SIDE = [["Run the day", ["needs", "jobs", "map", "messages"]], ["People and pay", ["people", "money", "taxes", "patterns"]], ["Grow and fix", ["versions", "analytics", "funnel", "links", "towns", "errors"]]];
const MENU = [["Run the day", ["needs", "map", "messages", "taxes", "patterns"]], ["Grow and fix", ["versions", "analytics", "funnel", "links", "towns", "errors"]]];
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

const PINE = "#17392E";
const RoomStyles = () => <style>{`
.b-logo{width:32px;height:32px;border-radius:9px;background:#fff;color:${PINE};display:grid;place-items:center;flex:none}.b-brand{display:flex;align-items:center;gap:10px;font-weight:700;font-size:16.5px}
.o-board{display:none}.o-col{min-width:0}.o-col h2{margin-bottom:8px}.o-col h2 i{font-style:normal;color:var(--mid);font-weight:500}.o-card.gap{margin-top:14px}
.spin svg{animation:bsp 1s linear infinite}@keyframes bsp{to{transform:rotate(360deg)}}
.b-bar{position:sticky;top:0;z-index:30;display:flex;align-items:center;gap:8px;padding:calc(10px + env(safe-area-inset-top)) 16px 10px;background:var(--bg);border-bottom:1px solid var(--soft)}.b-bar h1{font-size:29px}.b-bar.home{background:${PINE};color:#fff;border-color:${PINE}}.b-bar.home .o-x{background:rgba(255,255,255,.14);color:#fff}.b-back{margin-left:-6px}
.b-main{padding:18px 16px calc(104px + env(safe-area-inset-bottom));max-width:1240px;margin:0 auto}
.b-home{margin-top:-18px}.b-hero{background:${PINE};color:#fff;margin:0 -16px;padding:14px 16px 20px;border-radius:0 0 26px 26px}.b-hero h1{font-size:37px;line-height:1.02;text-wrap:balance;max-width:15em}.b-hero p{color:#C4D8CF;margin-top:8px;font-size:15.5px;min-height:1.45em}
.b-act{display:inline-flex;align-items:center;justify-content:center;gap:9px;min-height:50px;width:100%;margin-top:16px;border:0;border-radius:14px;background:#fff;color:${PINE};font-weight:700;font-size:16px;cursor:pointer}
.b-count{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:8px;margin-top:16px}.b-count button{border:0;border-radius:14px;background:rgba(255,255,255,.1);color:#D3E3DB;font-size:12.5px;font-weight:500;line-height:1.2;padding:11px 3px 10px;cursor:pointer;min-width:0}.b-count strong{display:block;font:800 31px/1 ${FD};color:#fff;margin-bottom:4px}.b-count .hot{background:#F0B357;color:#33230A}.b-count .hot strong{color:#33230A}
.b-hero :focus-visible,.b-bar.home :focus-visible,.b-side :focus-visible{outline-color:#fff}
.b-more{min-height:44px;margin:-8px 0;padding:0 2px;border:0;background:none;color:var(--main);font-weight:600;font-size:14.5px;cursor:pointer}
.b-two{display:grid;grid-template-columns:minmax(0,1fr);gap:26px}.b-tiles{display:grid;grid-template-columns:repeat(auto-fill,minmax(150px,1fr));gap:10px}.b-tile{border:1px solid var(--line);border-radius:18px;background:var(--card);color:var(--main);padding:14px;text-align:left;cursor:pointer;min-height:132px;display:flex;flex-direction:column;align-items:flex-start;min-width:0}.b-tile span{width:38px;height:38px;border-radius:11px;display:grid;place-items:center;background:color-mix(in srgb,var(--main) 11%,transparent)}.b-tile b{color:var(--ink);font-size:16px;margin-top:11px}.b-tile small{color:var(--mid);font-size:13px;line-height:1.35;margin-top:2px}.b-tile.hot{color:var(--warn);border-color:color-mix(in srgb,var(--warn) 50%,var(--line))}.b-tile.hot span{background:color-mix(in srgb,var(--warn) 14%,transparent)}
.b-dock{position:fixed;z-index:30;left:0;right:0;bottom:0;display:flex;background:var(--card);border-top:1px solid var(--line);padding:6px 6px calc(6px + env(safe-area-inset-bottom))}.b-dock button{flex:1;min-width:0;min-height:54px;border:0;background:none;color:var(--mid);font-weight:600;font-size:12.5px;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:3px;cursor:pointer}.b-dock button>span{position:relative;display:grid;place-items:center;width:54px;height:29px;border-radius:99px}.b-dock button[aria-current]{color:var(--good)}.b-dock button[aria-current]>span{background:color-mix(in srgb,var(--good) 15%,transparent)}
.b-dock em{position:absolute;left:31px;top:-5px;font-style:normal;font-size:11.5px;line-height:18px;min-width:18px;padding:0 5px;border-radius:99px;background:${C.danger};color:#fff;text-align:center}
.b-side{display:none}
@media(min-width:600px) and (max-width:999px){.b-act{width:auto;padding:0 22px}}
@media(min-width:1000px){.b-shell{display:grid;grid-template-columns:244px minmax(0,1fr)}.b-dock{display:none}
.b-side{display:flex;flex-direction:column;position:sticky;top:0;height:100vh;overflow-y:auto;background:${PINE};color:#fff;padding:20px 12px}.b-side .b-brand{padding:0 10px 16px}.b-side>small{color:#A9C4B9;font-size:13px;padding:14px 12px 4px}.b-side>button:not(.b-find){display:flex;align-items:center;gap:12px;flex:none;min-height:41px;padding:0 12px;border:0;border-radius:11px;background:none;color:#E6F0EB;font-weight:500;font-size:15px;text-align:left;cursor:pointer}.b-side>button:not(.b-find):hover{background:rgba(255,255,255,.07)}.b-side>button[aria-current]{background:rgba(255,255,255,.16)!important;color:#fff;font-weight:600}.b-side em{margin-left:auto;font-style:normal;font-size:12.5px;font-weight:700;background:#F0B357;color:#33230A;border-radius:99px;padding:1px 8px}
.b-find{display:flex;align-items:center;gap:9px;flex:none;min-height:44px;margin-bottom:10px;padding:0 12px;border:1px solid rgba(255,255,255,.22);border-radius:12px;background:rgba(255,255,255,.08);color:#D3E3DB;font-size:13.5px;text-align:left;cursor:pointer}
.b-me{margin-top:auto;padding:18px 12px 0;font-size:13px;color:#A9C4B9;display:grid;gap:8px;overflow-wrap:anywhere}.b-me .o-btn{background:none;color:#fff;border-color:rgba(255,255,255,.35)}
.b-bar,.b-bar.home{background:var(--bg);color:var(--ink);border:0;padding:20px 32px 6px}.b-bar.home{display:none}.b-bar [aria-label="Find anything"]{display:none}.o-stats{grid-template-columns:repeat(auto-fit,minmax(205px,1fr))}.b-back{display:none}.b-bar h1{font-size:34px}
.b-main{width:100%;padding:14px 32px 60px}.b-home{margin-top:10px}.b-hero{margin:0;border-radius:22px;padding:26px 28px;display:grid;grid-template-columns:minmax(0,1fr) auto;column-gap:24px;align-items:center}.b-hero h1{font-size:44px}.b-hero h1,.b-hero p{grid-column:1}.b-act{grid-column:2;grid-row:1/3;width:auto;margin:0;padding:0 22px}.b-count{grid-column:1/-1;margin-top:22px;gap:12px}.b-count button{font-size:14.5px;padding:15px 8px 13px}.b-count strong{font-size:40px}
.b-two{grid-template-columns:minmax(0,1.08fr) minmax(0,1fr)}.o-board{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:14px}.o-boardlist{display:none}.o-toast{bottom:28px}}
`}</style>;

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
