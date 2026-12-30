// Plow company CRM. Opens from the owner dashboard (Plow companies) or by itself at /?crm=1.
// Everything on it is a made-up company for now: nothing is saved, sent or charged.
import React, { useEffect, useMemo, useRef, useState } from "react";
import { C, FB, FD } from "../theme.js";
import Icon from "../Icon.jsx";
import { Btn, Card, OwnerStyles, Row, Section, UiProvider, plural } from "../owner/core.jsx";
import { Grid4, PINE, RoomStyles } from "../owner/room.jsx";
import { CrmProvider, CrmScope, useCrm } from "./store.jsx";
import { Crew, Home, Invoices, MapPage, Prices, ReportSheet, RoutePage, useNeeds } from "./pages.jsx";
import { CustomerSheet, Customers, ImportPage } from "./customers.jsx";
import { DriverScreen } from "./driver.jsx";
import { QuoteScreen } from "./quote.jsx";

const PAGES = {
  home: ["Home", Home, "home"], customers: ["Customers", Customers, "user", "Search, call, text and edit"], route: ["Storm route", RoutePage, "truck", "Who's due and in what order"], map: ["Live map", MapPage, "map", "Every truck and stop"],
  import: ["Import a route", ImportPage, "download", "Bring your list over"], invoices: ["Invoices", Invoices, "receipt", "Who's paid and who hasn't"], crew: ["Crew hours", Crew, "timer", "Time cards and payroll export"], prices: ["Prices and plans", Prices, "cash", "What customers see"],
  driver: ["Driver's screen", null, "id", "What your drivers see"], quote: ["Customer's screen", null, "mobile", "The link you send out"],
};
const SIDE = [["Run the storm", ["route", "map", "crew"]], ["Customers", ["customers", "import", "invoices", "prices"]], ["See it as", ["driver", "quote"]]];
const DOCK = [["home", "Home"], ["customers", "Customers"], ["route", "Route"], ["invoices", "Invoices"], ["menu", "Menu"]];

function Menu({ go, onExit }) {
  return <div className="o-page">{[["Run the storm", ["map", "crew"]], ["Set up", ["import", "prices"]], ["See it as", ["driver", "quote"]]].map(([g, ks]) => <Section key={g} title={g}><div className="b-tiles">{ks.map((k) => <button type="button" key={k} className="b-tile" onClick={() => go(k)}><span><Icon name={PAGES[k][2]} s={21} /></span><b>{PAGES[k][0]}</b><small>{PAGES[k][3]}</small></button>)}</div></Section>)}
    {onExit && <Card className="list"><Row icon="undo" title="Back to DRIFT Owner" onClick={onExit} /></Card>}</div>;
}

function Shell({ page, arg, go, onExit, backRef }) {
  const s = useCrm(), [cust, setCust] = useState(null), [rep, setRep] = useState(null), needs = useNeeds().length;
  const crm = useMemo(() => ({ ...s, go, openCustomer: setCust, openReport: setRep }), [s, go]);
  if (backRef) backRef.current = () => { if (!cust && !rep) return false; setCust(null); setRep(null); return true; };
  useEffect(() => { setCust(null); setRep(null); }, [page]);
  const p = PAGES[page] || page === "menu" ? page : "home", Page = PAGES[p]?.[1], title = p === "menu" ? "Menu" : PAGES[p][0], tab = DOCK.some(([k]) => k === p) ? p : "menu", solo = p === "driver" || p === "quote";
  const side = (k) => <button type="button" key={k} aria-current={p === k ? "page" : undefined} onClick={() => go(k)}><Icon name={PAGES[k][2]} s={19} />{PAGES[k][0]}{k === "home" && needs > 0 && <em>{needs}</em>}</button>;
  const brand = <div className="b-brand"><span className="b-logo"><Icon name="truck" s={18} /></span><b>{s.settings.company}</b></div>;
  const note = <div className="c-sample" role="note">Sample company. Nothing here is saved, sent or charged.</div>;
  if (solo) return <CrmScope value={crm}><div className={`c-solo${p === "driver" ? " drv" : ""}`}>{note}<div className="c-back"><button type="button" onClick={() => go("home")}><Icon name="chevronright" s={17} style={{ transform: "rotate(180deg)" }} />Owner's side</button>
    {p === "driver" && <span role="group" aria-label="Driver">{s.crew.map((c) => <button type="button" key={c.id} aria-pressed={(arg || "sam") === c.id} onClick={() => go("driver", c.id)}>{c.name.split(" ")[0]}</button>)}</span>}</div>
    {p === "driver" ? <DriverScreen key={arg || "sam"} who={arg || "sam"} /> : <QuoteScreen />}</div></CrmScope>;
  return <CrmScope value={crm}><div className="b-shell">
    <nav className="b-side" aria-label="All pages">{brand}{side("home")}{SIDE.map(([g, ks]) => <React.Fragment key={g}><small>{g}</small>{ks.map(side)}</React.Fragment>)}{onExit && <div className="b-me"><Btn small onClick={onExit}>Back to DRIFT Owner</Btn></div>}</nav>
    <div className="b-col">{note}<header className={`b-bar${p === "home" ? " home" : ""}`}>{p === "home" ? brand : <>{!DOCK.some(([k]) => k === p) && <button type="button" className="o-x b-back" aria-label="Back to Menu" onClick={() => go("menu")}><Icon name="chevronright" s={20} style={{ transform: "rotate(180deg)" }} /></button>}<h1>{title}</h1></>}</header>
      <main className="b-main">{p === "menu" ? <Menu go={go} onExit={onExit} /> : <Page key={p} />}</main></div>
    <nav className="b-dock" aria-label="Main">{DOCK.map(([k, l]) => <button type="button" key={k} aria-current={tab === k ? "page" : undefined} onClick={() => go(k)}><span>{k === "menu" ? <Grid4 /> : <Icon name={PAGES[k][2]} s={22} />}{k === "home" && needs > 0 && <em aria-label={plural(needs, "thing needs you", "things need you")}>{needs}</em>}</span>{l}</button>)}</nav>
    {cust && <CustomerSheet key={cust} id={cust} onClose={() => setCust(null)} />}
    {rep && <ReportSheet id={rep} onClose={() => setRep(null)} />}
  </div></CrmScope>;
}

// Inside the owner dashboard: it owns the styles, pop-ups and back button.
export function CrmInOwner(props) { return <CrmProvider><CrmStyles /><Shell {...props} /></CrmProvider>; }

// By itself: keeps its own place in the browser's history so the back button works.
export default function CrmApp() {
  const [at, setAt] = useState({ page: "home" }), ask = useRef(null), sheet = useRef(null), now = useRef(at); now.current = at;
  const push = (v, how = "pushState") => { try { window.history[how]({ crm: v }, ""); } catch { /* some previews block this */ } };
  const go = useMemo(() => (page, arg) => { if (page !== now.current.page || arg !== now.current.arg) push({ page, arg }); setAt({ page, arg }); window.scrollTo(0, 0); }, []);
  useEffect(() => {
    push({ page: "home" }, "replaceState"); document.documentElement.style.background = C.night;
    const back = (e) => { if (ask.current?.() || sheet.current?.()) { push(now.current); return; } if (e.state?.crm) { setAt(e.state.crm); window.scrollTo(0, 0); } };
    window.addEventListener("popstate", back); return () => window.removeEventListener("popstate", back);
  }, []);
  return <div className="o-root"><OwnerStyles /><RoomStyles /><UiProvider backRef={ask}><CrmInOwner page={at.page} arg={at.arg} go={go} backRef={sheet} /></UiProvider></div>;
}

const CrmStyles = () => <style>{`
.c-sample{background:#DDE6DF;color:#234236;font-size:13px;font-weight:600;text-align:center;padding:calc(6px + env(safe-area-inset-top)) 14px 6px}.c-sample+.b-bar{padding-top:10px}
.c-dim{color:var(--mid);font-size:13.5px;font-weight:400}.c-stack{display:grid;gap:12px;grid-template-columns:minmax(0,1fr)}.c-gap{margin-top:12px}
.c-bar{display:grid;gap:10px}.c-two{display:flex;gap:10px}.c-two .o-btn{flex:1}.c-wrap{flex-wrap:wrap}
.c-tablebox{display:none;padding:0;overflow:hidden}.c-table{width:100%;border-collapse:collapse;font-size:14.5px}.c-table th{text-align:left;font-weight:600;font-size:13px;color:var(--mid);padding:11px 12px;border-bottom:1px solid var(--line);white-space:nowrap}.c-table th button{border:0;background:none;padding:0;font:inherit;font-weight:600;color:inherit;cursor:pointer;display:inline-flex;gap:4px;align-items:center}.c-table th[aria-sort] button{color:var(--ink)}
.c-table td{padding:10px 12px;border-top:1px solid var(--soft);vertical-align:middle}.c-table tbody tr:first-child td{border-top:0}.c-table tbody tr{cursor:pointer}.c-table tbody tr:hover{background:color-mix(in srgb,var(--main) 5%,transparent)}.c-table small{display:block;color:var(--mid);font-size:13px}.c-table a{color:inherit;text-decoration:none;white-space:nowrap}.c-table a:hover{text-decoration:underline}.c-table .num{text-align:right;font-variant-numeric:tabular-nums}.c-table th:first-child,.c-table td:first-child{padding-left:18px}.c-table th:last-child,.c-table td:last-child{padding-right:18px}.c-name{border:0;background:none;padding:0;color:var(--ink);font:600 15px/1.3 ${FB};text-align:left;cursor:pointer}
.c-who{flex:1;min-width:0;border:0;background:none;padding:2px 0;color:inherit;text-align:left;cursor:pointer;font-size:15.5px;line-height:1.35}.c-who small{overflow-wrap:anywhere}.c-who .o-pills{margin-top:7px}.c-tap{display:flex;gap:8px}.c-tap a,.o-round{text-decoration:none}
.c-acts{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:8px}.c-acts>*{display:grid;justify-items:center;gap:5px;padding:12px 4px 10px;border-radius:14px;border:1px solid var(--line);background:var(--card);color:var(--main);font-weight:600;font-size:13.5px;text-decoration:none}.c-acts [aria-disabled]{opacity:.4}
.c-quote{margin-top:12px;padding:16px;border-radius:16px;background:color-mix(in srgb,var(--info) 12%,var(--card))}
.c-haz{margin:10px 0 0;padding:0;list-style:none;counter-reset:h;display:flex;flex-wrap:wrap;gap:8px 16px;font-weight:600;font-size:15px}.c-haz li{counter-increment:h;display:flex;align-items:center;gap:7px}.c-haz li:before{content:counter(h);width:21px;height:21px;border-radius:99px;background:${C.danger};color:#fff;font:700 12px/21px ${FB};text-align:center}
.c-found.off .c-fields{opacity:.55}.c-foundtop{display:flex;align-items:center;gap:12px;margin-bottom:10px}.c-fields{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px}.c-fields label{font-size:13px;color:var(--mid);font-weight:500;min-width:0}.c-fields .o-in{margin-top:4px;min-height:44px;padding:9px 11px}.c-f-name,.c-f-addr,.c-f-email,.c-f-notes{grid-column:1/-1}
.c-snow{display:flex;align-items:center;gap:18px}.c-snow strong{font:800 46px/1 ${FD};min-width:1.5em}.c-snow input{flex:1;min-width:0;height:44px;accent-color:var(--main)}
.c-short{margin:0;padding-left:22px;display:grid;gap:7px}.c-short li{font-weight:600}.c-short small{display:block;color:var(--mid);font-weight:400;font-size:13.5px}
.c-truckcard{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:2px 12px;align-items:center;text-align:left;padding:15px 16px;border:1px solid var(--line);border-radius:16px;background:var(--card);color:var(--ink);cursor:pointer}.c-truckcard.on{border-color:var(--main);box-shadow:inset 0 0 0 1px var(--main)}.c-truckcard small{display:block;color:var(--mid);font-size:13.5px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.c-truckcard strong{font:800 30px/1 ${FD}}.c-truckcard strong i{font-style:normal;color:var(--dim);font-size:21px}.c-truckcard .o-meter{grid-column:1/-1;display:block}
.c-num{width:32px;height:32px;border-radius:99px;flex:none;display:grid;place-items:center;font:700 14px/1 ${FB};background:color-mix(in srgb,var(--mid) 13%,transparent)}.c-num.done{background:color-mix(in srgb,var(--good) 16%,transparent);color:var(--good)}.c-num.skipped{background:color-mix(in srgb,var(--warn) 16%,transparent);color:var(--warn)}.c-num.here{background:var(--main);color:var(--onmain)}.c-num.drift{box-shadow:0 0 0 2px var(--info)}
.c-num-in{display:flex;align-items:center;gap:8px;margin-top:5px}.c-num-in i,.c-num-in em{font-style:normal;color:var(--mid);font-size:16px}.c-num-in .o-in{margin:0!important;max-width:150px}
.c-pin{min-width:26px;height:26px;padding:0 6px;border:2px solid #fff;border-radius:99px;font:700 12.5px/1 ${FB};color:#1F2A24;box-shadow:0 1px 5px rgba(0,0,0,.28);cursor:pointer}.c-pin:hover{z-index:2}.c-truck{display:flex;align-items:center;gap:6px;background:#1F2A24;color:#fff;font:600 12.5px/1 ${FB};padding:6px 10px 6px 7px;border-radius:99px;box-shadow:0 2px 8px rgba(0,0,0,.3);pointer-events:none;white-space:nowrap}.c-truck i{width:10px;height:10px;border-radius:99px;border:2px solid #fff}.c-shop{font:700 11.5px/1 ${FB};background:#fff;color:#1F2A24;border:1.5px solid #1F2A24;border-radius:6px;padding:4px 6px;pointer-events:none}
.c-solo{min-height:100vh;min-height:100dvh}.c-back{display:flex;justify-content:space-between;align-items:center;gap:10px;max-width:480px;margin:0 auto;padding:6px 16px;flex-wrap:wrap}.c-back button{border:0;background:none;color:var(--mid);font-weight:600;font-size:14px;min-height:44px;padding:0 6px;cursor:pointer;display:inline-flex;align-items:center;gap:4px}.c-back [aria-pressed=true]{color:var(--ink);box-shadow:inset 0 -2px 0 var(--main)}.c-back span{display:flex;gap:4px}
.c-solo.drv{height:100vh;height:100dvh;display:flex;flex-direction:column;overflow:hidden}.c-solo.drv .c-back{width:100%;padding:0 12px;flex:none}.c-solo.drv .c-sample{flex:none}
.c-drive{flex:1;min-height:0;display:flex;flex-direction:column;width:100%;max-width:480px;margin:0 auto;background:var(--bg)}.c-drive .c-dtop{margin:0;padding:10px 16px;flex:none}.c-drive .c-dtop button{display:inline-flex;align-items:center;gap:7px}
.c-dscroll{flex:1;min-height:0;overflow-y:auto;padding:16px 16px 28px;display:grid;gap:14px;align-content:start;grid-template-columns:minmax(0,1fr)}.c-dmap{flex:1;min-height:0;position:relative}
.c-ddock{flex:none;display:grid;grid-template-columns:repeat(4,1fr);background:var(--card);border-top:1px solid var(--line);padding:5px 6px calc(5px + env(safe-area-inset-bottom))}.c-ddock button{border:0;background:none;min-height:54px;display:grid;justify-items:center;align-content:center;gap:3px;color:var(--mid);font-weight:600;font-size:12.5px;cursor:pointer}.c-ddock [aria-current]{color:var(--main)}
.c-map{position:relative}.c-map.fill{position:absolute;inset:0;border-radius:0}.c-mapbtns{position:absolute;z-index:6;right:10px;top:10px;display:grid;gap:8px}.c-mapbtns button{width:44px;height:44px;border:0;border-radius:12px;background:var(--card);color:var(--ink);display:grid;place-items:center;box-shadow:0 2px 8px rgba(0,0,0,.22);cursor:pointer}.c-wide.c-wide{display:none}
.c-drawn{position:relative;overflow:hidden;touch-action:none;cursor:grab;user-select:none}.c-drawn:active{cursor:grabbing}.c-drawn svg{display:block;position:absolute;inset:0}.c-drawn .c-pin,.c-drawn .c-shop{position:absolute;transform:translate(-50%,-50%)}.c-drawn .c-truck{position:absolute;transform:translate(-50%,-150%)}
.c-prog{position:absolute;z-index:5;left:10px;top:10px;background:var(--card);border-radius:12px;padding:8px 13px;box-shadow:0 2px 8px rgba(0,0,0,.22);font-size:14px;line-height:1.3;max-width:calc(100% - 78px)}.c-prog b{display:block;font-size:16px}.c-prog span{color:var(--mid)}
.c-card{position:absolute;z-index:7;left:10px;right:10px;bottom:10px;background:var(--card);border-radius:20px;padding:14px;box-shadow:0 6px 28px rgba(0,0,0,.26)}.c-card h1{font-size:31px;line-height:1.02;margin:2px 0 3px;overflow-wrap:anywhere}.c-card p{color:var(--mid);font-size:15px}.c-card p em{font-style:normal;color:var(--bad);font-weight:600;margin-left:10px;white-space:nowrap}.c-card p em svg{margin:-2px 4px 0 0}
.c-cardtop{display:flex;align-items:center;gap:6px}.c-cardmain{flex:1;min-width:0;border:0;background:none;color:inherit;text-align:center;padding:2px 0;cursor:pointer;font:inherit}.c-arrow{flex:none;width:44px;height:56px;border:0;border-radius:12px;background:color-mix(in srgb,var(--mid) 11%,transparent);color:var(--ink);display:grid;place-items:center;cursor:pointer}.c-arrow:disabled{opacity:.35}.c-cardacts{display:flex;gap:10px;margin-top:12px}.c-cardacts .c-go.c-go{margin:0;min-height:56px;font-size:17px}
.c-card.c-offer{background:${PINE}}.c-card.c-offer p{color:#D3E3DB}
.c-acts.three{grid-template-columns:repeat(3,minmax(0,1fr))}.c-shots{margin-top:18px}.c-strip{display:flex;gap:10px;overflow-x:auto;padding-bottom:2px}.c-strip>*{flex:none;width:132px;height:112px;border-radius:14px;overflow:hidden;border:1px solid var(--line);background:var(--card);padding:0;position:relative;cursor:pointer;color:var(--ink)}.c-strip img{width:100%;height:100%;object-fit:cover;display:block}.c-strip small{position:absolute;left:6px;bottom:6px;background:rgba(17,24,32,.78);color:#fff;font-size:12px;font-weight:600;padding:2px 7px;border-radius:7px}.c-strip .add{display:grid;place-items:center;align-content:center;gap:7px;border:1.5px dashed var(--dim);color:var(--main);font-weight:600;font-size:14px}.c-samplebtn{margin-top:6px;min-height:36px;font-size:14px}
.c-pair{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px;margin-top:12px}.c-pair button{border:0;background:none;padding:0;text-align:left;color:var(--mid);cursor:zoom-in}.c-pair img{width:100%;aspect-ratio:4/3;object-fit:cover;border-radius:12px;display:block}.c-pair small{font-size:13px;display:block;margin-top:4px}.c-visit{margin-bottom:10px}.c-thumb{width:52px;height:40px;object-fit:cover;border-radius:8px;flex:none}.c-hz{color:var(--bad)}
.c-note{display:flex;gap:8px}.c-note .o-in{flex:1;min-width:0}.c-clock{background:${PINE};color:#fff;border-radius:20px;padding:18px;text-align:center}.c-clock small{color:#C4D8CF;font-size:15px}.c-clock strong{display:block;font:800 60px/1.05 ${FD}}.c-clock .o-btn{background:rgba(255,255,255,.13);border-color:transparent;color:#fff;min-height:52px}
.c-set{display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;padding:8px 0}
.o-root:has(.c-solo.drv) .o-toast{bottom:auto;top:calc(150px + env(safe-area-inset-top))}
.c-dmap .mapboxgl-ctrl-bottom-left{bottom:auto;top:66px}.mapboxgl-marker.c-truck{z-index:4}
.c-pin.on.on{min-width:40px;height:40px;font-size:18px;border:3px solid #1F2A24;z-index:3}.c-me{width:20px;height:20px;border-radius:99px;background:#2F7DE1;border:3px solid #fff;box-shadow:0 0 0 7px rgba(47,125,225,.25)}
.c-phone{max-width:480px;margin:0 auto;padding:0 16px calc(40px + env(safe-area-inset-bottom));display:grid;gap:16px;grid-template-columns:minmax(0,1fr)}
.c-dtop{display:flex;align-items:center;gap:8px;background:${PINE};color:#fff;margin:0 -16px;padding:13px 16px}.c-dtop div{flex:1;min-width:0}.c-dtop b{display:block;font-size:17px}.c-dtop small{color:#C4D8CF;font-size:14px;font-variant-numeric:tabular-nums}.c-dtop button{min-height:44px;padding:0 14px;border:0;border-radius:12px;background:rgba(255,255,255,.14);color:#fff;font-weight:600;font-size:14.5px;cursor:pointer}
.c-tabs{display:grid;grid-template-columns:repeat(3,1fr);border-bottom:1px solid var(--line);margin:-16px -16px 0;padding:0 16px}.c-tabs button{min-height:48px;border:0;background:none;color:var(--mid);font-weight:600;font-size:15px;cursor:pointer}.c-tabs [aria-pressed=true]{color:var(--ink);box-shadow:inset 0 -3px 0 var(--main)}
.c-big{text-align:center;padding:34px 0 0;display:grid;gap:12px;justify-items:center}.c-big>*{width:100%}.c-big h1{font-size:44px;line-height:1;text-wrap:balance}.c-big p{color:var(--mid);font-size:16px}.c-big.left{text-align:left;padding-top:6px;gap:6px}.c-big h1 em{font:600 18px/1 ${FB};color:var(--mid)}.c-big h1.q{font:700 23px/1.2 ${FB}}
.c-stop h1{font-size:42px;line-height:1;margin:5px 0 6px;text-wrap:balance}.c-stop>p{color:var(--mid);font-size:16px}.c-eye{font-weight:600;font-size:14.5px;color:var(--main)}
.c-go{display:flex;align-items:center;justify-content:center;gap:10px;width:100%;min-height:62px;margin-top:14px;padding:10px 16px;border:0;border-radius:17px;background:var(--main);color:var(--onmain);font:600 18px/1.2 ${FB};text-decoration:none;cursor:pointer}.c-go.line{background:var(--card);color:var(--ink);box-shadow:inset 0 0 0 1.5px var(--line);margin-top:10px}.c-go:disabled{opacity:.45;cursor:default}.c-phone>.c-go{margin-top:0}.c-skip{display:block;width:100%;min-height:48px;margin-top:4px;border:0;background:none;color:var(--mid);font-weight:600;font-size:15px;cursor:pointer}.c-phone>.c-skip{margin-top:-10px}
.c-watch h2{display:flex;align-items:center;gap:8px;color:var(--bad)}.c-watch p{margin-top:10px;font-size:16px}.c-watch>p:first-child{margin-top:0}
.c-offer{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:0 14px;padding:16px;border-radius:18px;background:${PINE};color:#fff}.c-offer small{color:#C4D8CF;font-size:13.5px;font-weight:500}.c-offer b{display:block;font-size:18px;margin-top:2px}.c-offer p{color:#D3E3DB;font-size:14.5px;margin-top:3px}.c-offer strong{font:800 38px/1 ${FD};text-align:right}.c-offer strong small{display:block;font:500 12.5px/1.3 ${FB};margin-top:4px;max-width:92px}.c-offer .o-actions{grid-column:1/-1;margin-top:14px}.c-offer .o-btn{background:rgba(255,255,255,.12);border-color:transparent;color:#fff;min-height:50px}.c-offer .o-btn.main{background:#fff;color:${PINE}}
.c-brand{display:flex;align-items:center;gap:10px;padding:10px 0 0;font-size:18px}.c-brand span{width:36px;height:36px;border-radius:10px;background:${PINE};color:#fff;display:grid;place-items:center}
.c-designer{padding:0 4px}.c-price{display:flex;justify-content:space-between;align-items:center}.c-price b{display:block;font-size:16px}.c-price small{color:var(--mid);font-size:14px}.c-price strong{font:800 44px/1 ${FD};color:var(--main)}
.c-plans{display:grid;gap:9px}.c-plans button{display:flex;align-items:center;gap:13px;min-height:68px;padding:12px 16px;border:1.5px solid var(--line);border-radius:16px;background:var(--card);color:var(--ink);text-align:left;cursor:pointer}.c-plans i{width:21px;height:21px;border-radius:99px;border:2px solid var(--dim);flex:none}.c-plans span{flex:1;min-width:0}.c-plans b{display:block;font-size:16px}.c-plans small{color:var(--mid);font-size:14px}.c-plans strong{font:800 25px/1 ${FD};text-align:right}.c-plans strong small{display:block;font:400 12.5px/1.2 ${FB};margin-top:3px}.c-plans [aria-checked=true]{border-color:var(--main)}.c-plans [aria-checked=true] i{border:7px solid var(--main)}
.c-big .c-tick{width:68px;height:68px;border-radius:99px;background:var(--main);color:var(--onmain);display:grid;place-items:center}
@media(max-width:380px){.c-tap{flex-direction:column}}
@media(min-width:640px){.c-bar{grid-template-columns:minmax(0,1fr) auto}.c-fields{grid-template-columns:repeat(6,minmax(0,1fr))}.c-fields label{grid-column:span 2}.c-f-addr.c-f-addr,.c-f-name.c-f-name{grid-column:span 2}.c-f-email.c-f-email{grid-column:span 2}.c-f-notes.c-f-notes{grid-column:1/-1}}
@media(min-width:1000px){.c-wide.c-wide{display:grid}.c-tablebox{display:block}.c-people{display:none}.b-hero{margin-top:6px}}
`}</style>;
