// The link a plow company sends out: outline the driveway, see the price, pick a plan, say yes or no.
import React, { Suspense, lazy, useState } from "react";
import Icon from "../Icon.jsx";
import { Btn, Card, Facts, money } from "../owner/core.jsx";
import { MAP_ENABLED } from "../mapConfig.js";
import { useCrm } from "./store.jsx";
import { Lot, areaSqft } from "./map.jsx";
import { grid } from "./geo.js";
import { HAZARD_WORDS } from "./words.js";
import { PLANS, planPrice, visitPrice } from "./logic.js";

const Designer = lazy(() => import("../PropertyMap.jsx"));

export function QuoteScreen() {
  const s = useCrm(), x = s.settings, [step, setStep] = useState("map"), [lot, setLot] = useState(null), [plan, setPlan] = useState(() => Object.keys(PLANS).find((k) => x.plans[k]));
  const [me, setMe] = useState({ name: "", phone: "", email: "", ok: false }), [ex, setEx] = useState([]), A = x.addons, up = (n) => { setStep(n); window.scrollTo(0, 0); };
  const visit = lot ? visitPrice(lot.sqft, x) : 0, ready = me.name.trim() && me.phone.replace(/\D/g, "").length >= 10 && /\S+@\S+\.\S+/.test(me.email) && me.ok;
  const yes = () => { s.dispatch({ type: "add", list: [{ id: `q${Date.now()}`, name: me.name.trim(), phone: me.phone.trim(), email: me.email.trim(), addr: lot.addr, town: lot.town, lat: lot.lat, lng: lot.lng, sqft: lot.sqft, outline: lot.outline, mapImg: lot.mapImg, hazards: lot.hazards, extras: ex, notes: "", plan, depth: 2, price: visit, custom: false, status: "active", last: null, shape: 0 }] }); up("yes"); };
  return <div className="c-phone c-cust"><header className="c-brand"><span><Icon name="snowflake" s={18} /></span><b>{x.company}</b></header>
    {step === "map" && (MAP_ENABLED ? <div className="c-designer"><Suspense fallback={<div style={{ height: 420 }} />}><Designer autoStart saveLabel="See my plans" note="from the area you outlined" onQuote={(n) => visitPrice(n, x)}
        onDone={(d) => { const [addr, town] = (d.address || "New address").split(","); setLot({ addr: addr.trim(), town: (town || "Duluth").trim(), lat: d.center.lat, lng: d.center.lng, sqft: Math.round(d.sqft), mapImg: d.mapImg, hazards: [...new Set((d.hazards || []).map((h) => h.label))] }); up("price"); }} /></Suspense></div>
      : <Outline price={(n) => visitPrice(n, x)} onDone={(l) => { setLot(l); up("price"); }} />)}
    {step === "price" && <><section className="c-big left"><span className="c-eye">{lot.addr}, {lot.sqft.toLocaleString()} sq ft</span><h1>{money(planPrice(plan, visit, x))} <em>{PLANS[plan].per}</em></h1></section>
      <div className="c-plans" role="radiogroup" aria-label="Plan">{Object.entries(PLANS).filter(([k]) => x.plans[k]).map(([k, p]) => <button type="button" role="radio" aria-checked={plan === k} key={k} onClick={() => setPlan(k)}><i /><span><b>{p.label}</b><small>{p.about}</small></span><strong>{money(planPrice(k, visit, x))}<small>{p.per}</small></strong></button>)}</div>
      {Object.keys(A).some((k) => A[k].on) && <Card><h2>Want these too?</h2>{Object.keys(A).filter((k) => A[k].on).map((k) => <label className="o-check" key={k}><input type="checkbox" checked={ex.includes(k)} onChange={() => setEx(ex.includes(k) ? ex.filter((y) => y !== k) : [...ex, k])} /><span><b>{A[k].label}</b><small>Adds {money(A[k].price)} each visit</small></span></label>)}</Card>}
      <button type="button" className="c-go" onClick={() => up("you")}>Accept this price</button><button type="button" className="c-skip" onClick={() => up("no")}>No thanks</button></>}
    {step === "you" && <><section className="c-big left"><h1>Where do we reach you?</h1><p>{PLANS[plan].label}, {money(planPrice(plan, visit, x))} {PLANS[plan].per}.</p></section><Card>
      {[["name", "Name", { autoComplete: "name" }], ["phone", "Phone", { type: "tel", autoComplete: "tel" }], ["email", "Email", { type: "email", autoComplete: "email" }]].map(([k, l, p]) => <label className="o-label" key={k}>{l}<input className="o-in" value={me[k]} onChange={(e) => setMe({ ...me, [k]: e.target.value })} {...p} /></label>)}
      <label className="o-check"><input type="checkbox" checked={me.ok} onChange={(e) => setMe({ ...me, ok: e.target.checked })} /><span>I agree to {x.company}'s terms and to pay for the plan I picked.</span></label></Card>
      <button type="button" className="c-go" disabled={!ready} onClick={yes}>Sign me up</button><button type="button" className="c-skip" onClick={() => up("price")}>Back</button></>}
    {step === "yes" && <section className="c-big"><span className="c-tick"><Icon name="check" s={30} strokeWidth={2.6} /></span><h1>You're on the route.</h1><p>{x.company} will plow {lot.addr}. Invoices go to {me.email}.</p><Card><Facts rows={[["Plan", PLANS[plan].label], ["Price", `${money(planPrice(plan, visit, x))} ${PLANS[plan].per}`], ex.length > 0 && ["Each visit", ex.map((k) => `${A[k].label}, ${money(A[k].price)}`).join(" and ")]]} /></Card><Btn full onClick={() => s.go("customers")}>See it on the owner's side</Btn></section>}
    {step === "no" && <section className="c-big"><h1>No problem.</h1><p>Nothing was set up and you won't be charged.</p><Btn full onClick={() => up("price")}>See the price again</Btn></section>}
  </div>;
}

// Stand-in for the satellite map when there's no map key: same steps, on a drawing.
function Outline({ price, onDone }) {
  const [pts, setPts] = useState([]), [closed, setClosed] = useState(false), [ask, setAsk] = useState(null), [haz, setHaz] = useState([]);
  const done = closed && (ask === false || haz.length > 0), sqft = areaSqft(pts), title = !closed ? "Tap the corners of your driveway" : ask === null ? "Could a plow hit anything here?" : ask ? "What could a plow hit?" : "You're all set";
  return <><section className="c-big left"><h1 className="q">{title}</h1><p>{!closed ? "The driveway is the light strip from the garage to the road." : done ? "Here's what it costs to plow." : "It's hard to see what's under the snow, so mark it now."}</p></section>
    <Lot shape={0} outline={closed ? pts : null} draft={closed ? null : pts} hazards={haz} label="Your property from above" onTap={closed ? undefined : (p) => setPts([...pts, p])} />
    {closed && <div className="c-price"><span><b>Your price</b><small>{sqft.toLocaleString()} sq ft</small></span><strong>{money(price(sqft))}</strong></div>}
    {!closed ? <><button type="button" className="c-go" disabled={pts.length < 3 || sqft < 60} onClick={() => setClosed(true)}>{pts.length < 3 ? `Tap ${3 - pts.length} more corner${pts.length === 2 ? "" : "s"}` : "That's my driveway"}</button>{pts.length > 0 && <button type="button" className="c-skip" onClick={() => setPts(pts.slice(0, -1))}>Undo last tap</button>}</>
      : ask === null ? <div className="o-actions"><Btn icon="cone" onClick={() => setAsk(true)}>Yes, mark it</Btn><Btn icon="check" onClick={() => setAsk(false)}>No, all clear</Btn></div>
      : ask && <div className="o-seg c-wrap" role="group" aria-label="Hazards">{HAZARD_WORDS.map((h) => <button type="button" key={h} aria-pressed={haz.includes(h)} onClick={() => setHaz(haz.includes(h) ? haz.filter((y) => y !== h) : [...haz, h])}>{h}</button>)}</div>}
    {done && <button type="button" className="c-go" onClick={() => onDone({ addr: "2300 E 4th St", town: "Duluth", ...grid(23, 4), sqft, outline: pts, hazards: haz })}>See my plans</button>}
    {closed && <button type="button" className="c-skip" onClick={() => { setPts([]); setClosed(false); setAsk(null); setHaz([]); }}>Redraw</button>}</>;
}
