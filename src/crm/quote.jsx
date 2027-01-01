// Quotes. The company outlines the driveway and sends one person a private link (QuoteBuilder).
// The customer sees their driveway, the price and the plans, and taps Accept or Decline (QuoteScreen).
// On purpose there is no public page where anyone can map a driveway or get a price. That stays with DRIFT.
import React, { Suspense, lazy, useState } from "react";
import Icon from "../Icon.jsx";
import { Btn, Card, Empty, Facts, Section, Sheet, copyText, money, useUi } from "../owner/core.jsx";
import { MAP_ENABLED } from "../mapConfig.js";
import { useCrm } from "./store.jsx";
import { Lot, areaSqft } from "./map.jsx";
import { grid } from "./geo.js";
import { HAZARD_WORDS } from "./words.js";
import { PLANS, planPrice, visitPrice } from "./logic.js";

const Designer = lazy(() => import("../PropertyMap.jsx"));
const TOWNS = ["Duluth", "Hermantown", "Superior", "Proctor", "Cloquet", "Esko"];
// "Sample Plow Co." at the end of a sentence shouldn't get two periods.
const co = (n) => n.replace(/\.$/, "");
const first = (n) => n.trim().split(/\s+/)[0];
const Check = ({ on, onChange, title, sub }) => <label className="o-check"><input type="checkbox" checked={on} onChange={(e) => onChange(e.target.checked)} /><span><b>{title}</b>{sub && <small>{sub}</small>}</span></label>;
const Picture = ({ c, label }) => (c.mapImg ? <img className="o-img" src={c.mapImg} alt={label} /> : <Lot shape={c.shape} outline={c.outline || true} hazards={c.hazards} label={label} />);

// ---------- the company's side ----------
export function QuoteBuilder({ arg }) {
  const s = useCrm(), ui = useUi(), x = s.settings, who = arg ? s.byId[arg] : null, only = who?.status === "active"; // already a customer: just save the outline
  const [step, setStep] = useState(who?.sqft && !only ? "price" : "map"), [lot, setLot] = useState(who?.sqft ? { addr: who.addr, town: who.town, lat: who.lat, lng: who.lng, approx: who.approx, sqft: who.sqft, mapImg: who.mapImg, outline: who.outline, shape: who.shape, hazards: who.hazards } : null), [id, setId] = useState(who?.id || null), [plans, setPlans] = useState(() => who?.quote?.plans || Object.keys(PLANS).filter((k) => x.plans[k]));
  const [v, setV] = useState({ name: who?.name || "", phone: who?.phone || "", email: who?.email || "", price: who?.custom ? String(who.price) : "" }), up = (n) => { setStep(n); window.scrollTo(0, 0); };
  const known = who ? { address: `${who.addr}, ${who.town}`, center: { lat: who.lat, lng: who.lng } } : null, set = (k) => (e) => setV({ ...v, [k]: e.target.value });
  const mapped = (l) => { if (only) { s.dispatch({ type: "customer", id: who.id, patch: { ...l, ...(who.custom || who.agreed ? {} : { price: visitPrice(l.sqft, x) }) } }); ui.say("Driveway saved."); s.go("customers"); return; } setLot(l); up("price"); };
  const auto = lot ? visitPrice(lot.sqft, x) : 0, price = v.price === "" ? auto : Number(v.price), digits = v.phone.replace(/\D/g, ""), reach = digits.length >= 10 || /\S+@\S+\.\S+/.test(v.email), ok = v.name.trim() && reach && price > 0 && plans.length;
  const save = () => {
    const made = id || `q${Date.now()}`, token = who?.quote?.token || Math.random().toString(36).slice(2, 8);
    const patch = { ...lot, name: v.name.trim(), phone: v.phone.trim(), email: v.email.trim(), price, custom: price !== auto, plan: plans.includes(who?.plan) ? who.plan : plans[0], status: "draft", answer: null, quote: { token, plans } };
    if (id) s.dispatch({ type: "customer", id, patch }); else s.dispatch({ type: "add", list: [{ shape: 0, ...patch, id: made, extras: [], notes: "", depth: 2, last: null }] });
    setId(made); up("send");
  };
  if (step === "map") return <div className="c-build">{MAP_ENABLED ? <div className="c-designer"><Suspense fallback={<div style={{ height: 420 }} />}><Designer crew autoStart existing={known} saveLabel={only ? "Save driveway" : "Next: price"} onQuote={(n) => visitPrice(n, x)}
        onDone={(d) => { const [addr, town] = (d.address || known?.address || "").split(",").map((t) => t.trim()); mapped({ addr: addr || who?.addr || "New address", town: TOWNS.includes(town) ? town : who?.town || "Duluth", lat: d.center.lat, lng: d.center.lng, approx: false, sqft: Math.round(d.sqft), mapImg: d.mapImg, hazards: [...new Set((d.hazards || []).map((h) => h.label))] }); }} /></Suspense></div>
      : <Outline who={who} price={(n) => visitPrice(n, x)} next={only ? "Save driveway" : "Next: price"} onDone={mapped} />}</div>;
  if (step === "price") return <div className="o-page c-build"><Section title={`${lot.addr}, ${lot.town}`} note={`${lot.sqft.toLocaleString()} sq ft`} right={<Btn small onClick={() => up("map")}>Redraw</Btn>}><Picture c={{ shape: 0, ...lot }} label={`Driveway at ${lot.addr}`} /></Section>
    <Section title="Who's it for?"><Card><label className="o-label" style={{ marginTop: 0 }}>Name<input className="o-in" value={v.name} onChange={set("name")} autoComplete="off" /></label><div className="o-dates"><label className="o-label">Cell phone<input className="o-in" type="tel" value={v.phone} onChange={set("phone")} autoComplete="off" /></label><label className="o-label">Email<input className="o-in" type="email" value={v.email} onChange={set("email")} autoComplete="off" /></label></div></Card></Section>
    <Section title="Your price"><Card><div className="c-price"><label>Price a visit<span className="c-num-in"><i>$</i><input className="o-in" aria-label="Price a visit" inputMode="decimal" value={v.price} placeholder={String(auto)} onChange={(e) => setV({ ...v, price: e.target.value.replace(/[^\d.]/g, "") })} /></span></label><strong>{money(price)}</strong></div><p className="c-dim" style={{ marginTop: 10 }}>{price !== auto ? `Your rates would make this ${money(auto)}.` : "From your rates. Type over it to change it."}</p></Card></Section>
    <Section title="Plans they can pick"><Card>{Object.entries(PLANS).map(([k, p]) => <Check key={k} on={plans.includes(k)} title={`${p.label}, ${money(planPrice(k, price, x))} ${p.per}`} onChange={(on) => setPlans(Object.keys(PLANS).filter((y) => (y === k ? on : plans.includes(y))))} />)}</Card></Section>
    <button type="button" className="c-go" disabled={!ok} onClick={save}>Next: send it</button>{!ok && <p className="c-dim" style={{ textAlign: "center", marginTop: -14 }}>{!v.name.trim() ? "Add their name." : !reach ? "Add a phone number or email." : !plans.length ? "Pick at least one plan." : "Set a price."}</p>}</div>;
  return s.byId[id] ? <SendQuote c={s.byId[id]} /> : null;
}

const linkFor = (c) => `driftplowing.com/q/${c.quote?.token || c.id}`;
function SendQuote({ c }) {
  const s = useCrm(), ui = useUi(), [msg, setMsg] = useState(`Hi ${first(c.name)}, this is ${co(s.settings.company)}. Your plowing price for ${c.addr} is ready: https://${linkFor(c)}. Tap it to accept or decline.`);
  const sent = () => s.dispatch({ type: "customer", id: c.id, patch: { status: "quoted", quotedAt: Date.now() } }), out = c.status === "quoted";
  return <div className="o-page c-build"><Section title={out ? "Sent" : "Ready to send"} note={out ? `You'll see ${first(c.name)}'s answer on Home.` : "Opens your own texting app with this filled in."}><Card>
      <textarea className="o-in" rows={5} aria-label="Message" value={msg} onChange={(e) => setMsg(e.target.value)} />
      {c.phone && <a className="c-go" href={`sms:${c.phone.replace(/[^\d+]/g, "")}?&body=${encodeURIComponent(msg)}`} onClick={sent}><Icon name="chat" s={20} />Text it to {first(c.name)}</a>}
      <div className="o-actions" style={{ marginTop: 10 }}>{c.email && <a className="o-btn" href={`mailto:${c.email}?subject=${encodeURIComponent(`Your plowing price from ${s.settings.company}`)}&body=${encodeURIComponent(msg)}`} onClick={sent}><Icon name="mail" s={18} />Email it</a>}<Btn icon="link" onClick={async () => { if (await copyText(msg)) { sent(); ui.say("Copied. Paste it anywhere."); } else ui.say("Your browser blocked copying.", true); }}>Copy</Btn></div>
      <p className="c-dim" style={{ marginTop: 12 }}>The link only opens this one quote. In this sample it doesn't work yet.</p></Card></Section>
    <Btn full icon="mobile" onClick={() => { if (!out) sent(); s.go("quote", c.id); }}>See what {first(c.name)} sees</Btn><Btn full onClick={() => s.go("customers")}>Back to customers</Btn></div>;
}

// ---------- the customer's side ----------
const WHY = ["Too expensive", "Going with someone else", "Doing it myself", "Just checking prices"];
export function QuoteScreen({ id }) {
  const s = useCrm(), x = s.settings, A = x.addons, c = s.byId[id] || s.customers.find((y) => y.status === "quoted"), plans = c?.quote?.plans || Object.keys(PLANS).filter((k) => x.plans[k]);
  const [plan, setPlan] = useState(plans.includes(c?.plan) ? c.plan : plans[0]), [ex, setEx] = useState(c?.extras || []), [haz, setHaz] = useState(c?.hazards || []), [more, setMore] = useState(""), [email, setEmail] = useState(c?.email || ""), [no, setNo] = useState(false), [last, setLast] = useState(false);
  const brand = <header className="c-brand"><span><Icon name="snowflake" s={18} /></span><b>{x.company}</b></header>;
  if (!c?.sqft) return <div className="c-phone c-cust">{brand}<section className="c-big"><h1>No quotes out.</h1><p>Make one from the owner's side to see what your customer gets.</p><Btn full kind="main" onClick={() => s.go("newquote")}>Make a quote</Btn></section></div>;
  const price = planPrice(plan, c.price, x), pick = (l, set, k) => set(l.includes(k) ? l.filter((y) => y !== k) : [...l, k]), label = `Driveway at ${c.addr}`;
  const answer = (yes, why) => { s.dispatch({ type: "answer", id: c.id, yes, why, plan, extras: ex, hazards: haz, more: more.trim(), email: email.trim() }); setNo(false); setLast(false); window.scrollTo(0, 0); };
  if (c.answer?.yes) return <div className="c-phone c-cust">{brand}<section className="c-big"><span className="c-tick"><Icon name="check" s={30} strokeWidth={2.6} /></span><h1>You're all set, {first(c.name)}.</h1><p>{x.company} will plow {c.addr}.</p><Card><Facts rows={[["Plan", PLANS[c.plan].label], ["Price", `${money(planPrice(c.plan, c.price, x))} ${PLANS[c.plan].per}`], c.extras.length > 0 && ["Each visit", c.extras.map((k) => `${A[k].label}, ${money(A[k].price)}`).join(" and ")]]} /></Card><p>Questions? Call or text {co(x.company)}.</p></section></div>;
  if (c.answer) return <div className="c-phone c-cust">{brand}<section className="c-big"><h1>No problem.</h1><p>Nothing was set up and you won't be charged. {x.company} knows you passed.</p></section></div>;
  if (c.status !== "quoted") return <div className="c-phone c-cust">{brand}<section className="c-big"><h1>This quote isn't open.</h1><p>Ask {x.company} for a new one.</p></section></div>;
  return <div className="c-phone c-cust">{brand}
    <section className="c-big left"><span className="c-eye">{first(c.name)}, here's your plowing price</span><h1>{money(price)} <em>{PLANS[plan].per}</em></h1><p>{c.addr}, {c.town}</p></section>
    <div><Picture c={c} label={label} /><p className="c-dim" style={{ marginTop: 8 }}>We'll plow the blue area, {c.sqft.toLocaleString()} sq ft.</p></div>
    {plans.length > 1 && <div className="c-plans" role="radiogroup" aria-label="Plan">{plans.map((k) => <button type="button" role="radio" aria-checked={plan === k} key={k} onClick={() => setPlan(k)}><i /><span><b>{PLANS[k].label}</b><small>{PLANS[k].about}</small></span><strong>{money(planPrice(k, c.price, x))}<small>{PLANS[k].per}</small></strong></button>)}</div>}
    {Object.keys(A).some((k) => A[k].on) && <Card><h2>Want these too?</h2>{Object.keys(A).filter((k) => A[k].on).map((k) => <Check key={k} on={ex.includes(k)} onChange={() => pick(ex, setEx, k)} title={A[k].label} sub={`Adds ${money(A[k].price)} each visit`} />)}</Card>}
    <div className="c-answer"><button type="button" className="c-go line" onClick={() => setNo(true)}>Decline</button><button type="button" className="c-go" onClick={() => setLast(true)}>Accept</button></div>
    {last && <Sheet title="Anything under the snow we could hit?" sub="Our drivers can't see it. Tap any that you have." onClose={() => setLast(false)}>
      <div className="o-seg c-wrap" role="group" aria-label="Hazards">{HAZARD_WORDS.map((h) => <button type="button" key={h} aria-pressed={haz.includes(h)} onClick={() => pick(haz, setHaz, h)}>{h}</button>)}</div>
      <label className="o-label">Where is it, or anything else we should know?<input className="o-in" value={more} maxLength={200} onChange={(e) => setMore(e.target.value)} placeholder="Well cap is left of the garage" /></label>
      {!c.email && <label className="o-label">Email for invoices<input className="o-in" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} /></label>}
      <button type="button" className="c-go" onClick={() => answer(true)}>{haz.length || more.trim() ? "Accept and finish" : "Nothing to hit, accept"}</button>
      <p className="c-dim" style={{ textAlign: "center", marginTop: 12 }}>By accepting you agree to {x.company}'s terms and to pay {money(price)} {PLANS[plan].per}{ex.length ? ", plus the extras you picked" : ""}.</p></Sheet>}
    {no && <Sheet small title="Mind saying why?" sub="You can skip this." onClose={() => setNo(false)}><div className="c-stack">{WHY.map((w) => <Btn key={w} full onClick={() => answer(false, w)}>{w}</Btn>)}<button type="button" className="c-skip" onClick={() => answer(false, "")}>Decline without a reason</button></div></Sheet>}
  </div>;
}

// Stand-in for the satellite map when there's no map key: same steps, on a drawing.
function Outline({ who, price, next, onDone }) {
  const [addr, setAddr] = useState(who?.addr || ""), [town, setTown] = useState(who?.town || "Duluth"), [pts, setPts] = useState([]), [closed, setClosed] = useState(false), [haz, setHaz] = useState(who?.hazards || []), sqft = areaSqft(pts);
  return <div className="o-page"><Section title={closed ? "Mark anything you know about" : "Outline the driveway"} note={closed ? "The customer gets asked too." : "Tap the corners. The driveway is the light strip from the garage to the road."}>
    {!who && !closed && <div className="c-addr"><input className="o-in" aria-label="Their address" value={addr} placeholder="Their address" autoComplete="off" onChange={(e) => setAddr(e.target.value)} /><select className="o-in" aria-label="Town" value={town} onChange={(e) => setTown(e.target.value)}>{TOWNS.map((t) => <option key={t}>{t}</option>)}</select></div>}
    <Lot shape={0} outline={closed ? pts : null} draft={closed ? null : pts} hazards={haz} label="The property from above" onTap={closed ? undefined : (p) => setPts((l) => [...l, p])} />
    {closed && <><div className="o-seg c-wrap" role="group" aria-label="Hazards" style={{ marginTop: 14 }}>{HAZARD_WORDS.map((h) => <button type="button" key={h} aria-pressed={haz.includes(h)} onClick={() => setHaz(haz.includes(h) ? haz.filter((y) => y !== h) : [...haz, h])}>{h}</button>)}</div><div className="c-price" style={{ marginTop: 14 }}><span><b>Price a visit</b><small>{sqft.toLocaleString()} sq ft, you can change it next</small></span><strong>{money(price(sqft))}</strong></div></>}
    {!closed ? <><button type="button" className="c-go" disabled={pts.length < 3 || sqft < 60 || !addr.trim()} onClick={() => setClosed(true)}>{pts.length < 3 ? `Tap ${3 - pts.length} more corner${pts.length === 2 ? "" : "s"}` : !addr.trim() ? "Add their address" : "That's the driveway"}</button>{pts.length > 0 && <button type="button" className="c-skip" onClick={() => setPts(pts.slice(0, -1))}>Undo last tap</button>}</>
      : <><button type="button" className="c-go" onClick={() => onDone({ addr: addr.trim(), town, ...(who ? { lat: who.lat, lng: who.lng } : { ...grid(23, 4), approx: true }), sqft, outline: pts, hazards: haz })}>{next}</button><button type="button" className="c-skip" onClick={() => { setPts([]); setClosed(false); }}>Redraw</button></>}</Section></div>;
}
