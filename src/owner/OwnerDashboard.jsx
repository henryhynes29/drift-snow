// Owner dashboard, two layouts over the same features.
//   A "Simple"        five tabs, opens on what needs you.
//   B "Control room"  one home screen with the live map and a tile for everything.
import React, { useEffect, useState } from "react";
import { C, FD } from "../theme.js";
import Icon from "../Icon.jsx";
import { OwnerProvider, OwnerStyles, UiProvider, useOwner, useUi, useLoad, Btn, Card, Row, Seg, Section, Empty, Loaded, plural, money } from "./core.jsx";
import { SheetHost, useNav, NeedsList, JobRow, JobsPanel, MapPanel, DriversNow, CustomersNow, TodayStats, DriversPanel, CustomersPanel, MoneyPanel, PayoutsPanel,
  MessagePanel, SnowPanel, TrafficPanel, GrowthPanel, TotalsPanel, FunnelPanel, LinksPanel, PatternsPanel, ErrorsPanel } from "./parts.jsx";

function Refresh() {
  const o = useOwner(), ui = useUi(), [busy, setBusy] = useState(false);
  return <button type="button" className="o-x" aria-label="Refresh" disabled={busy} style={{ opacity: busy ? .5 : 1 }} onClick={async () => { setBusy(true); await o.refresh(); setBusy(false); ui.say("Refreshed."); }}><Icon name="repeat" s={19} /></button>;
}
// ---------- pages both layouts use ----------
function People() { const [w, setW] = useState("drivers"); return <div className="o-page" style={{ gap: 14 }}><Seg label="Who" value={w} onChange={setW} options={[["drivers", "Drivers"], ["customers", "Customers"]]} />{w === "drivers" ? <DriversPanel /> : <CustomersPanel />}</div>; }
const Money = () => <div className="o-page"><Section title="Pay drivers"><PayoutsPanel /></Section><Section title="What came in"><MoneyPanel /></Section></div>;
const Messages = () => <div className="o-page"><Section title="Send a message"><Card><MessagePanel /></Card></Section><Section title="Snow alerts"><SnowPanel /></Section></div>;
const Reports = () => <div className="o-page"><Section title="Today"><TrafficPanel /></Section><Section title="Over time"><GrowthPanel /></Section><Section title="Totals"><TotalsPanel /></Section></div>;
const LiveMapPage = () => <div className="o-page"><MapPanel height={380} /><Section title="Drivers"><DriversNow /></Section><Section title="Customers in the app now"><CustomersNow /></Section></div>;
const Needs = () => <NeedsList />;
const PAGES = {
  needs: ["Needs you", Needs, "warning"], jobs: ["Jobs", JobsPanel, "receipt"], people: ["People", People, "user"], money: ["Money", Money, "cash"], map: ["Live map", LiveMapPage, "map"],
  messages: ["Messages", Messages, "bell"], reports: ["Reports", Reports, "signal"], funnel: ["Booking steps", FunnelPanel, "target"], links: ["Tracking links", LinksPanel, "link"],
  patterns: ["Watch list", PatternsPanel, "shield"], errors: ["App errors", ErrorsPanel, "lifebuoy"],
};
const ABOUT = { messages: "Notifications and snow alerts", reports: "Visitors, sign-ups and totals", funnel: "Where people stop before booking", links: "See which posts bring people in", patterns: "Off-app deals and quiet regulars", errors: "Crashes and failed charges", map: "Jobs, drivers and customers right now" };
const remember = (k, v) => { try { if (v === undefined) return sessionStorage.getItem(k); sessionStorage.setItem(k, v); } catch { return null; } };

// ============================================================ A: Simple
const A_TABS = [["now", "Now", "bolt"], ["jobs", "Jobs", "receipt"], ["people", "People", "user"], ["money", "Money", "cash"], ["more", "More", "plus"]];
const A_MORE = ["messages", "map", "reports", "funnel", "links", "patterns", "errors"];
function Now({ go }) {
  const o = useOwner(), nav = useNav(), rows = [...o.waiting, ...o.active, ...o.upcoming];
  return <div className="o-page">
    <Section title={o.needs.length ? `Needs you · ${o.needs.length}` : "Needs you"}><NeedsList limit={5} onMore={() => go("needs")} /></Section>
    <Section title="Today"><TodayStats go={go} /></Section>
    <Section title="Open jobs" right={<Btn small icon="map" onClick={() => go("map")}>Live map</Btn>}><Loaded r={o.live} what="open jobs">{() => <Card className="list">{rows.length ? rows.slice(0, 6).map((j) => <JobRow key={j.id} j={j} />) : <Empty>No open jobs right now.</Empty>}{rows.length > 6 && <Row icon="receipt" title={`See all ${rows.length}`} onClick={() => go("jobs")} />}</Card>}</Loaded></Section>
    <Section title="Drivers online" right={<Btn small icon="bell" onClick={() => nav.open("message", { audience: "drivers" })}>Message drivers</Btn>}><DriversNow /></Section>
  </div>;
}
function Simple({ email, onSignOut }) {
  const o = useOwner(), [page, setPage] = useState(() => { const p = remember("drift.owner.a"); return p && (PAGES[p] || ["now", "more"].includes(p)) ? p : "now"; });
  const go = (p) => { setPage(p); remember("drift.owner.a", p); window.scrollTo(0, 0); };
  const tab = A_TABS.some(([k]) => k === page) ? page : ["needs", "map"].includes(page) ? "now" : "more";
  const P = PAGES[page]?.[1], title = page === "now" ? "Now" : page === "more" ? "More" : PAGES[page][0], sub = A_TABS.some(([k]) => k === page) ? null : tab;
  return <SheetHost go={go}><div className="a-shell">
    <nav className="a-nav" aria-label="Dashboard"><div className="a-brand"><span className="o-logo"><Icon name="snowflake" s={17} /></span><b>DRIFT Owner</b></div>
      {A_TABS.map(([k, l, i]) => <button type="button" key={k} aria-current={tab === k ? "page" : undefined} onClick={() => go(k)}><span><Icon name={i} s={22} />{k === "now" && o.needs.length > 0 && <em aria-label={`${o.needs.length} need you`}>{o.needs.length}</em>}</span>{l}</button>)}</nav>
    <main className="a-main"><header className="o-top">{sub && <button type="button" className="o-x" aria-label="Back" onClick={() => go(sub)}><Icon name="chevronright" s={20} style={{ transform: "rotate(180deg)" }} /></button>}
      <div style={{ flex: 1, minWidth: 0 }}><h1>{title}</h1>{page === "now" && o.live.data && <p>{plural(o.online.length, "driver")} online · {plural(o.waiting.length, "job")} waiting</p>}</div><Refresh /></header>
      {page === "now" ? <Now go={go} /> : page === "more" ? <div className="o-page"><Card className="list">{A_MORE.map((k) => <Row key={k} icon={PAGES[k][2]} title={PAGES[k][0]} sub={ABOUT[k]} onClick={() => go(k)} />)}</Card><Card className="list"><Row title={email || "Signed in"} sub="Owner account" right={<Btn small onClick={onSignOut}>Sign out</Btn>} /></Card></div> : <P />}
    </main></div></SheetHost>;
}

// ============================================================ B: Control room
const B_GROUPS = [["Run the day", ["needs", "jobs", "map", "messages"]], ["People and pay", ["people", "money", "patterns"]], ["Grow and fix", ["reports", "funnel", "links", "errors"]]];
function Tile({ k, go }) {
  const o = useOwner(), owed = o.payouts.data?.totalOwed, dr = o.drivers.data?.drivers;
  const line = { needs: !o.needsReady ? "Checking…" : o.needs.length ? `${plural(o.needs.length, "thing")} to handle` : o.failed.length ? "Couldn't check everything" : "All clear", jobs: `${o.waiting.length + o.active.length + o.upcoming.length} open`, people: dr ? `${dr.length} drivers, ${o.online.length} online` : "Drivers and customers", money: owed > 0 ? `${money(owed)} owed to drivers` : "Payouts and earnings" }[k] || ABOUT[k];
  return <button type="button" className={`b-tile${k === "needs" && o.needs.length ? " hot" : ""}`} onClick={() => go(k)}><Icon name={PAGES[k][2]} s={23} /><b>{PAGES[k][0]}</b><small>{line}</small></button>;
}
function Home({ go }) {
  const o = useOwner(), ready = !!o.live.data;
  return <div className="o-page">
    <div className="b-count">{[["Waiting", o.waiting.length, "jobs:waiting", o.waiting.length ? "warn" : ""], ["In progress", o.active.length, "jobs:active"], ["Scheduled", o.upcoming.length, "jobs:scheduled"], ["Drivers online", o.online.length, "map"]].map(([l, n, to, t]) => <button type="button" key={l} className={t || ""} onClick={() => go(to)}><strong>{ready ? n : "–"}</strong>{l}</button>)}</div>
    {o.live.error && !ready && <Card><p className="o-err">Couldn't load live jobs: {o.live.error}</p><Btn onClick={o.live.reload}>Try again</Btn></Card>}
    <div className="b-two"><Section title="Needs you"><NeedsList limit={4} onMore={() => go("needs")} /></Section><Section title="Live map" right={<Btn small onClick={() => go("map")}>Open map</Btn>}><MapPanel height={250} bare /></Section></div>
    <div className="b-tiles-wrap">{B_GROUPS.map(([g, ks]) => <Section key={g} title={g}><div className="b-tiles">{ks.map((k) => <Tile key={k} k={k} go={go} />)}</div></Section>)}</div>
    <Section title="Today"><TodayStats go={go} /></Section>
  </div>;
}
function ControlRoom({ email, onSignOut }) {
  const o = useOwner(), [page, setPage] = useState(() => { const p = remember("drift.owner.b"); return p && PAGES[p] ? p : "home"; }), [start, setStart] = useState({ f: null, n: 0 });
  const go = (to) => { const [p, f] = to.split(":"); setPage(p); setStart((s) => ({ f: f || null, n: s.n + 1 })); remember("drift.owner.b", p); window.scrollTo(0, 0); };
  const P = PAGES[page]?.[1];
  const item = (k, l, i) => <button type="button" key={k} aria-current={page === k ? "page" : undefined} onClick={() => go(k)}><Icon name={i} s={19} />{l}{k === "needs" && o.needs.length > 0 && <em>{o.needs.length}</em>}</button>;
  return <SheetHost go={go}><div className="b-shell">
    <header className="b-bar">{page !== "home" ? <button type="button" className="b-back" onClick={() => go("home")}><Icon name="chevronright" s={19} style={{ transform: "rotate(180deg)" }} />Home</button> : <div className="a-brand"><span className="o-logo"><Icon name="snowflake" s={17} /></span><b>DRIFT Owner</b></div>}<span style={{ flex: 1 }} /><Refresh />{page === "home" && <Btn small onClick={onSignOut}>Sign out</Btn>}</header>
    <nav className="b-side" aria-label="Dashboard"><div className="a-brand"><span className="o-logo"><Icon name="snowflake" s={17} /></span><b>DRIFT Owner</b></div>{item("home", "Home", "home")}{B_GROUPS.map(([g, ks]) => <React.Fragment key={g}><small>{g}</small>{ks.map((k) => item(k, PAGES[k][0], PAGES[k][2]))}</React.Fragment>)}<div className="b-me"><span>{email}</span><Btn small onClick={onSignOut}>Sign out</Btn></div></nav>
    <main className="b-main"><header className="o-top"><h1 style={{ flex: 1 }}>{page === "home" ? "Control room" : PAGES[page][0]}</h1><span className="b-desk"><Refresh /></span></header>{page === "home" ? <Home go={go} /> : page === "jobs" ? <JobsPanel key={start.n} board start={start.f} /> : <P />}</main></div></SheetHost>;
}

const LayoutStyles = () => <style>{`
.o-logo{width:32px;height:32px;border-radius:9px;background:var(--main);color:var(--onmain);display:grid;place-items:center;flex:none}.a-brand{display:flex;align-items:center;gap:10px;font-weight:700;font-size:16px}
.o-top{display:flex;align-items:center;gap:12px;margin-bottom:18px;min-height:44px}.o-top p{color:var(--mid);margin-top:3px}
.o-board{display:none}.o-col{min-width:0}.o-col h2{margin-bottom:8px}.o-col h2 i{font-style:normal;color:var(--mid);font-weight:500}.o-card.gap{margin-top:14px}
.a-main{padding:18px 16px calc(100px + env(safe-area-inset-bottom));max-width:1080px;margin:0 auto}
.a-nav{position:fixed;z-index:30;left:0;right:0;bottom:0;display:flex;background:var(--card);border-top:1px solid var(--line);padding:6px 6px calc(6px + env(safe-area-inset-bottom))}.a-nav .a-brand{display:none}.a-nav button{flex:1;min-height:52px;border:0;background:none;color:var(--mid);font-weight:600;font-size:12.5px;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:3px;cursor:pointer}.a-nav button[aria-current]{color:var(--main)}.a-nav button>span{position:relative;display:flex}
.a-nav em{position:absolute;left:14px;top:-6px;font-style:normal;font-size:11.5px;line-height:18px;min-width:18px;padding:0 5px;border-radius:99px;background:${C.danger};color:#fff;text-align:center}
@media(min-width:900px){.a-shell{display:grid;grid-template-columns:218px minmax(0,1fr)}.a-nav{position:sticky;top:0;height:100vh;flex-direction:column;border-top:0;border-right:1px solid var(--line);padding:22px 12px;gap:4px;z-index:1}.a-nav .a-brand{display:flex;padding:0 10px 18px}.a-nav button{flex:none;flex-direction:row;justify-content:flex-start;gap:13px;font-size:15.5px;min-height:46px;padding:0 12px;border-radius:12px}.a-nav button[aria-current]{background:color-mix(in srgb,var(--main) 11%,transparent)}.a-main{width:100%;padding:28px 32px 60px}}
.b-bar{position:sticky;top:0;z-index:30;display:flex;align-items:center;gap:8px;padding:10px 16px;min-height:64px;background:#17392E;color:#fff}.b-bar .o-x{background:rgba(255,255,255,.13);color:#fff}.b-bar .o-btn{background:none;color:#fff;border-color:rgba(255,255,255,.35)}.b-bar .o-logo{background:#fff;color:#17392E}.b-back{display:inline-flex;align-items:center;gap:6px;min-height:44px;border:0;background:none;color:#fff;font-weight:600;font-size:16px;padding:0 10px 0 0;cursor:pointer}
.b-side{display:none}.b-main{padding:18px 16px calc(50px + env(safe-area-inset-bottom));max-width:1240px;margin:0 auto}.b-desk{display:none}
.b-count{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));background:var(--card);border:1px solid var(--line);border-radius:16px;overflow:hidden}.b-count button{border:0;border-left:1px solid var(--soft);background:none;color:var(--mid);font-size:12.5px;font-weight:500;line-height:1.25;padding:13px 4px;cursor:pointer;min-width:0}.b-count button:first-child{border-left:0}.b-count strong{display:block;font:800 34px/1 ${FD};color:var(--ink);margin-bottom:5px}.b-count .warn strong{color:var(--warn)}
.b-two{display:grid;grid-template-columns:minmax(0,1fr);gap:26px}.b-tiles-wrap{display:grid;gap:22px}.b-tiles{display:grid;grid-template-columns:repeat(auto-fill,minmax(150px,1fr));gap:10px}.b-tile{border:1px solid var(--line);border-radius:16px;background:var(--card);color:var(--main);padding:15px;text-align:left;cursor:pointer;min-height:112px;display:flex;flex-direction:column;align-items:flex-start;min-width:0}.b-tile b{color:var(--ink);font-size:16px;margin-top:11px}.b-tile small{color:var(--mid);font-size:13px;line-height:1.35;margin-top:2px}.b-tile.hot{color:var(--warn);border-color:color-mix(in srgb,var(--warn) 50%,var(--line))}
@media(min-width:1000px){.b-shell{display:grid;grid-template-columns:236px minmax(0,1fr)}.b-bar{display:none}.b-desk{display:block}.b-side{display:flex;flex-direction:column;position:sticky;top:0;height:100vh;overflow-y:auto;background:#17392E;color:#fff;padding:22px 12px}.b-side .a-brand{padding:0 10px 14px}.b-side .o-logo{background:#fff;color:#17392E}.b-side>small{color:#A9C4B9;font-size:13px;padding:16px 12px 4px}.b-side>button{display:flex;align-items:center;gap:12px;flex:none;min-height:42px;padding:0 12px;border:0;border-radius:11px;background:none;color:#E6F0EB;font-weight:500;font-size:15px;text-align:left;cursor:pointer}.b-side>button[aria-current]{background:rgba(255,255,255,.15);color:#fff;font-weight:600}.b-side em{margin-left:auto;font-style:normal;font-size:12.5px;font-weight:700;background:#F0B357;color:#2A1C05;border-radius:99px;padding:1px 8px}.b-me{margin-top:auto;padding:18px 12px 0;font-size:13px;color:#A9C4B9;display:grid;gap:8px;overflow-wrap:anywhere}.b-me .o-btn{background:none;color:#fff;border-color:rgba(255,255,255,.35)}
.b-main{width:100%;padding:28px 32px 60px}.b-tiles-wrap{display:none}.b-two{grid-template-columns:minmax(0,1.05fr) minmax(0,1fr)}.o-board{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:14px}.o-boardlist{display:none}}
`}</style>;

export default function OwnerDashboard({ email, onSignOut, layout = "a" }) {
  const gate = useLoad("summary"), [denied, setDenied] = useState(false);
  useEffect(() => { if (gate.error === "Owners only") setDenied(true); }, [gate.error]);
  useEffect(() => { document.documentElement.style.background = C.night; }, []);
  return <div className="o-root"><OwnerStyles /><LayoutStyles />
    {denied ? <div style={{ padding: 24, maxWidth: 480 }}><Card><h2>Owners only</h2><p style={{ margin: "8px 0 14px", color: "var(--mid)" }}>{email} isn't on the owner list. Sign in with the owner account, or add this email to OWNER_EMAILS in Vercel.</p><Btn onClick={onSignOut}>Sign out</Btn></Card></div>
      : !gate.data && !gate.error ? <p style={{ padding: 24 }} aria-busy="true">Opening your dashboard…</p>
      : <OwnerProvider><UiProvider>{layout === "b" ? <ControlRoom email={email} onSignOut={onSignOut} /> : <Simple email={email} onSignOut={onSignOut} />}</UiProvider></OwnerProvider>}
  </div>;
}
