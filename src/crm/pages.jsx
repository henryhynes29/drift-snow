// The plow company owner's pages: home, storm route, map, invoices, crew hours, prices.
import React, { useState } from "react";
import Icon from "../Icon.jsx";
import { Btn, Card, Empty, Facts, Pill, Row, Section, Seg, Sheet, Stat, Stats, copyText, money, plural, useUi } from "../owner/core.jsx";
import { useCrm } from "./store.jsx";
import { PIN, RouteMap, TRUCK_LINES } from "./map.jsx";
import { PLANS, daysSince, hm, planPrice, routeMiles, shiftMins, visitPrice } from "./logic.js";

const time = (t) => new Date(t).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
const date = (t) => new Date(t).toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" });
const first = (p) => p.name.split(" ")[0];
const mi = (m) => `${m < 10 ? m.toFixed(1) : Math.round(m)} mi`;
export const STATUS = { todo: ["Up next", ""], here: ["Plowing now", "info"], done: ["Done", "good"], skipped: ["Skipped", "warn"] };

// ---------- the map, with everyone's stops and trucks ----------
export function StormMap({ height = 300, who, bare, onStop }) {
  const s = useCrm(), ui = useUi();
  const planned = s.routes.length ? null : s.plan();
  const list = (s.routes.length ? s.routes : planned.map((r) => ({ who: r.who, person: s.crewById[r.who], stops: r.stops.map((c) => ({ id: c.id, c, status: "todo" })) }))).filter((r) => !who || r.who === who);
  const color = (id) => TRUCK_LINES[s.crew.findIndex((c) => c.id === id) % TRUCK_LINES.length];
  const markers = [{ ...s.shop, kind: "shop" }, ...list.flatMap((r) => r.stops.map((x, i) => ({ lat: x.c.lat, lng: x.c.lng, label: x.status === "done" ? "✓" : x.c.drift ? "D" : String(i + 1), live: x.status === "here", color: x.status === "todo" && x.c.drift ? PIN.drift : PIN[x.status],
    about: `Stop ${i + 1}, ${x.c.addr}`, onClick: () => (x.c.drift ? ui.say(`DRIFT job, ${money(x.c.pay)} to ${s.settings.company}`) : onStop ? onStop(x.id) : s.openCustomer(x.id)) }))),
    ...(s.routes.length ? list.map((r) => ({ lat: r.at.lat, lng: r.at.lng, kind: "truck", name: first(r.person), color: color(r.who) })) : [])];
  const lines = list.map((r) => ({ color: color(r.who), pts: [s.shop, ...r.stops.map((x) => x.c)] }));
  const map = <RouteMap markers={markers} lines={lines} height={height} />;
  if (bare) return map;
  return <Card>{map}<div className="o-legend"><span><i style={{ background: PIN.done }} />Finished</span><span><i style={{ background: PIN.here, boxShadow: "0 0 0 2px var(--ink)" }} />There now</span><span><i style={{ background: PIN.todo }} />Coming up</span><span><i style={{ background: PIN.skipped }} />Skipped</span><span><i style={{ background: PIN.drift }} />DRIFT job</span></div></Card>;
}

// ---------- home ----------
export function useNeeds() {
  const s = useCrm(), out = [];
  for (const p of s.reports) out.push({ id: p.id, icon: "warning", tone: "bad", title: `${first(s.crewById[p.who])}: ${p.kind}`, sub: [p.stop, p.text, time(p.at)].filter(Boolean).join(". "), go: "Open", act: () => s.openReport(p.id) });
  for (const q of s.asks) out.push({ id: q.id, icon: "plus", tone: "warn", title: `${first(s.crewById[q.who])} did extra work at ${s.byId[q.customer].name}'s`, sub: `${q.what}. ${money(q.amount)} isn't on their plan.`, go: "Decide", act: () => s.openAsk(q.id) });
  for (const r of s.routes) for (const x of r.stops) if (x.away) out.push({ id: `w${x.id}`, icon: "pin", tone: "warn", title: `${first(r.person)} left ${x.c.addr}`, sub: "Hasn't marked it finished", go: "Open", act: () => s.go("map") });
  for (const t of s.trips) if (t.end && (t.odoStart == null || t.odoEnd == null)) out.push({ id: t.id, icon: "truck", tone: "warn", title: `${first(s.crewById[t.who])}'s mileage needs a reading`, sub: `${date(t.at)}, ${s.truckById[t.truck].name}`, go: "Fix", act: () => s.go("trucks") });
  for (const r of s.routes) for (const x of r.stops) if (x.status === "skipped") out.push({ id: `k${x.id}`, icon: "skipnext", tone: "warn", title: `${first(r.person)} skipped ${x.c.drift ? "a DRIFT job" : x.c.name}`, sub: `${x.reason}. Not billed.`, go: "Put back", act: () => s.dispatch({ type: "stop", who: r.who, id: x.id, patch: { status: "todo", reason: "", at: null } }) });
  for (const v of s.invoices) if (v.status === "sent" && daysSince(v.at) > 21) out.push({ id: v.id, icon: "receipt", tone: "bad", title: `${s.byId[v.customer].name} owes ${money(v.amount)}`, sub: `Invoice ${v.no}, sent ${daysSince(v.at)} days ago`, go: "Open", act: () => s.openCustomer(v.customer) });
  for (const h of s.shifts) if (h.flag && !h.ok) out.push({ id: h.id, icon: "timer", tone: "warn", title: `${first(s.crewById[h.who])} never clocked out`, sub: `${date(h.start)}, in at ${time(h.start)}`, go: "Fix", act: () => s.go("crew") });
  for (const c of s.customers) if (c.answer && !c.answer.seen) { const seen = () => s.dispatch({ type: "customer", id: c.id, patch: { answer: { ...c.answer, seen: true } } });
    out.unshift(c.answer.yes ? { id: `y${c.id}`, icon: "check", tone: "good", title: `${c.name} accepted`, sub: `${PLANS[c.plan].label}, ${money(planPrice(c.plan, c.price, s.settings))} ${PLANS[c.plan].per}`, go: "Open", act: () => { seen(); s.openCustomer(c.id); } }
      : { id: `y${c.id}`, icon: "close", title: `${c.name} declined`, sub: c.answer.why || "No reason given", go: "New price", act: () => { seen(); s.go("newquote", c.id); } }); }
  for (const c of s.customers) if (c.status === "quoted") out.push({ id: `q${c.id}`, icon: "doc", tone: "info", title: `${c.name} has a quote for ${money(planPrice(c.plan, c.price, s.settings))}`, sub: `Sent ${daysSince(c.quotedAt) || "less than a"} day${daysSince(c.quotedAt) > 1 ? "s" : ""} ago, no answer yet`, go: "Open", act: () => s.openCustomer(c.id) });
  return out;
}
export function Home() {
  const s = useCrm(), needs = useNeeds(), stops = s.routes.flatMap((r) => r.stops), done = stops.filter((x) => x.status === "done"), skipped = stops.filter((x) => x.status === "skipped"), left = stops.length - done.length - skipped.length;
  const on = s.crew.filter((c) => s.onNow(c.id)), owed = Object.values(s.owes).reduce((a, b) => a + b, 0), late = s.invoices.filter((v) => v.status === "sent" && daysSince(v.at) > 21).length;
  const head = !s.storm.on ? `${s.storm.inches}" on the way. ${plural(s.due.length, "driveway")} due.` : left ? `${done.length} plowed, ${left} to go.` : "Every stop is handled.";
  const line = !s.storm.on ? `${plural(s.storm.trucks.length, "truck")} on the plan. Check the route, then start the storm.` : left ? s.routes.filter((r) => r.next).map((r) => `${first(r.person)} ${r.next.status === "here" ? "is at" : "is headed to"} ${r.next.c.addr}`).join(". ") + "." : "End the storm when everyone is back at the shop.";
  const earned = done.reduce((m, x) => m + (x.c.drift ? x.c.pay : x.c.plan === "seasonal" ? 0 : x.c.price), 0);
  return <div className="o-page b-home">
    <section className="b-hero"><h1>{head}</h1><p>{line}</p>
      <button type="button" className="b-act" onClick={() => s.go("route")}><Icon name="plowtruck" s={20} />{s.storm.on ? "Open the route" : "Plan the storm"}</button>
      <div className="b-count">{[[s.storm.on ? left : s.due.length, "To plow", "route"], [done.length, "Done", "route"], [on.length, "Clocked in", "crew"], [needs.length, "Need you", "needs", needs.length > 0]].map(([n, l, k, hot]) =>
        <button type="button" key={l} className={hot ? "hot" : ""} onClick={() => (k === "needs" ? document.getElementById("c-needs")?.scrollIntoView({ behavior: "smooth", block: "start" }) : s.go(k))}><strong>{n}</strong>{l}</button>)}</div></section>
    <div className="b-two">
      <div id="c-needs" style={{ scrollMarginTop: 80, minWidth: 0 }}><Section title="Needs you">{needs.length ? <Card className="list">{needs.slice(0, 6).map((n) => <Row key={n.id} icon={n.icon} tone={n.tone} title={n.title} sub={n.sub} action={n.go} onClick={n.act} />)}</Card>
        : <Card className="o-allgood"><span className="o-ico good"><Icon name="check" s={19} /></span><b>Nothing waiting on you.</b></Card>}</Section></div>
      <Section title={s.storm.on ? "Live map" : "Tonight's plan"} right={<button type="button" className="b-more" onClick={() => s.go("map")}>Open map</button>}><StormMap height={290} bare /></Section></div>
    <Section title="Money"><Stats>
      <Stat label="This storm" value={money(earned)} sub={s.storm.on ? "Finished stops" : "Starts with the storm"} onClick={() => s.go("invoices")} />
      <Stat label="Owed to you" value={money(owed)} sub={late ? `${plural(late, "invoice")} over 3 weeks old` : "Nothing is late"} tone={late ? "warn" : ""} onClick={() => s.go("invoices")} />
      <Stat label="Active customers" value={s.active.length} sub={`${s.active.filter((c) => c.plan === "seasonal").length} on a season price`} onClick={() => s.go("customers")} />
    </Stats></Section></div>;
}

// ---------- storm route ----------
export function RoutePage() { const s = useCrm(); return s.storm.on ? <Running /> : <Planning />; }
function Planning() {
  const s = useCrm(), ui = useUi(), [who, setWho] = useState(false), { inches, trucks, mine } = s.storm, set = (patch) => s.dispatch({ type: "storm", patch });
  const plan = s.plan(), total = plan.reduce((m, r) => m + routeMiles(s.shop, r.stops), 0);
  const list = s.due.map((x) => x.c), size = Math.ceil(list.length / (trucks.length || 1));
  const own = trucks.reduce((m, _, i) => m + routeMiles(s.shop, list.slice(i * size, (i + 1) * size)), 0), saved = own - total;
  const waiting = s.checked.filter((x) => !x.due || s.storm.skip[x.c.id]);
  return <div className="o-page">
    <Section title="How much snow?"><Card><div className="c-snow"><strong>{inches}"</strong><input type="range" min="1" max="14" value={inches} aria-label="Inches of snow" onChange={(e) => set({ inches: Number(e.target.value) })} /></div>
      <p className="o-note" style={{ margin: "8px 0 0" }}>{s.settings.useDepth ? `${plural(s.due.length, "customer")} due at ${inches} inches. ${waiting.length} can wait.` : "Snow depth is off in Prices, so everyone on a per visit or season price is due every storm."}</p></Card></Section>
    <Section title="Who's plowing?"><div className="o-choices" style={{ gridTemplateColumns: "repeat(auto-fit,minmax(150px,1fr))" }}>{s.crew.map((c) => <button type="button" key={c.id} aria-pressed={trucks.includes(c.id)} onClick={() => set({ trucks: trucks.includes(c.id) ? trucks.filter((x) => x !== c.id) : [...trucks, c.id] })}>{c.name}</button>)}</div></Section>
    {trucks.length === 0 ? <Card><Empty>Pick at least one driver to build a route.</Empty></Card> : <>
      <Section title="The route" right={<Seg label="Route order" value={mine ? "mine" : "best"} onChange={(k) => set({ mine: k === "mine" })} options={[["best", "Shortest"], ["mine", "My order"]]} />}
        note={mine ? `About ${mi(total)} in your customer list order.` : saved > 0.5 ? `About ${mi(total)} of driving. Your list order would be about ${mi(own)}.` : `About ${mi(total)} of driving.`}>
        <div className="b-two" style={{ gap: 14 }}><StormMap height={360} /><div className="c-stack">{plan.map((r) => <Card key={r.who}><div className="o-sechead" style={{ marginBottom: 6 }}><h2>{s.crewById[r.who].name}</h2><span className="c-dim">{plural(r.stops.length, "stop")}, {mi(routeMiles(s.shop, r.stops))}</span></div>
          <ol className="c-short">{r.stops.slice(0, 5).map((c) => <li key={c.id}>{c.addr}<small>{c.name}</small></li>)}</ol>{r.stops.length > 5 && <p className="c-dim">and {r.stops.length - 5} more</p>}</Card>)}</div></div></Section>
      <button type="button" className="o-pick" onClick={() => setWho(true)}><Icon name="user" s={20} /><span><b>{plural(s.due.length, "customer")} on tonight's list</b><small>See why each one is due, or leave someone off</small></span><Icon name="chevronright" s={17} /></button>
      <Btn kind="main" full icon="plowtruck" disabled={!s.due.length} onClick={() => { s.dispatch({ type: "start", plan }); ui.say("Storm started. Drivers can see their routes."); window.scrollTo(0, 0); }}>Start storm</Btn></>}
    {who && <Sheet title="Tonight's list" sub={`${inches} inches of snow`} onClose={() => setWho(false)}>
      <Card className="list">{s.checked.map(({ c, due, why }) => { const off = !!s.storm.skip[c.id]; return <div className="o-person" key={c.id}><div><b>{c.name}</b><small>{why}</small></div>
        {due ? <Btn small kind={off ? "" : "main"} aria-pressed={!off} onClick={() => set({ skip: { ...s.storm.skip, [c.id]: !off } })}>{off ? "Add back" : "On the list"}</Btn> : <Pill>Not tonight</Pill>}</div>; })}</Card></Sheet>}
  </div>;
}
function Running() {
  const s = useCrm(), ui = useUi(), [who, setWho] = useState(s.routes[0]?.who), [open, setOpen] = useState(null);
  const r = s.routes.find((x) => x.who === who) || s.routes[0], x = open && r.stops.find((y) => y.id === open);
  if (!r) return null;
  const end = async () => { const left = s.routes.reduce((m, y) => m + y.left.length, 0); if (await ui.confirm({ title: "End this storm?", body: left ? `${plural(left, "stop")} won't be plowed or billed.` : "Every stop is handled.", yes: "End storm", danger: left > 0 })) { s.dispatch({ type: "end" }); ui.say("Storm ended."); } };
  return <div className="o-page">
    <Section title="Trucks"><div className="o-grid">{s.routes.map((y) => <button type="button" key={y.who} className={`c-truckcard${y.who === r.who ? " on" : ""}`} aria-pressed={y.who === r.who} onClick={() => setWho(y.who)}>
      <span><b>{y.person.name}</b><small>{y.next ? `${y.next.status === "here" ? "At" : "Next"}: ${y.next.c.addr}` : "Route finished"}</small></span><strong>{y.done}<i>/{y.stops.length}</i></strong><span className="o-meter"><i style={{ width: `${(y.done / (y.stops.length || 1)) * 100}%` }} /></span></button>)}</div></Section>
    <div className="b-two" style={{ gap: 14 }}><StormMap height={380} who={r.who} onStop={setOpen} />
      <Section title={`${first(r.person)}'s stops`} right={<Btn small icon="play" onClick={() => s.go("driver", r.who)}>See {first(r.person)}'s screen</Btn>}><Card className="list">{r.stops.map((y, i) => <button type="button" key={y.id} className="o-row tap" onClick={() => setOpen(y.id)}>
        <span className={`c-num ${y.status}${y.c.drift ? " drift" : ""}`}>{y.status === "done" ? <Icon name="check" s={16} strokeWidth={2.4} /> : i + 1}</span>
        <span className="o-main"><b>{y.c.addr}</b><small>{y.c.drift ? `DRIFT job, ${money(y.c.pay)}` : y.c.name}{y.at ? `, ${time(y.at)}` : ""}{y.reason ? `, ${y.reason.toLowerCase()}` : ""}</small></span>{y.status !== "todo" && <Pill v={STATUS[y.status]} />}</button>)}</Card></Section></div>
    <Btn full kind="danger" onClick={end}>End storm</Btn>
    {x && <StopInfo r={r} x={x} onClose={() => setOpen(null)} />}
  </div>;
}

function StopInfo({ r, x, onClose }) {
  const s = useCrm(), ui = useUi(), at = r.stops.indexOf(x), A = s.settings.addons;
  return <Sheet small title={x.c.addr} sub={x.c.drift ? "DRIFT job" : x.c.name} onClose={onClose}>
    <Card><Facts rows={[["Status", <Pill v={STATUS[x.status]} />], ["Driver", r.person.name], x.status === "todo" && r.eta[x.id] && ["Should get there", `About ${time(r.eta[x.id])}`], x.began && ["Got there", `${time(x.began)}${x.auto ? ", by GPS" : ""}`], x.at && [x.status === "done" ? "Finished" : "Time", time(x.at)], x.began && x.at && ["Took", `${Math.max(1, Math.round((x.at - x.began) / 6e4))} min`], x.extras.length > 0 && ["Extra work", x.extras.map((k) => A[k].label).join(", ")], x.reason && ["Reason", x.reason], ["Billing", x.c.drift ? `${money(x.c.pay)} to ${s.settings.company}, through DRIFT` : x.c.plan === "seasonal" ? "Included in the season price" : x.status === "skipped" ? "Not billed" : money(x.c.price)]]} /></Card>
    <PhotoPair photos={x.photos} />
    {x.status === "todo" && <div className="o-actions"><Btn onClick={() => s.dispatch({ type: "move", who: r.who, id: x.id, by: -1 })} disabled={r.stops[at - 1]?.status !== "todo"}>Move up</Btn><Btn onClick={() => s.dispatch({ type: "move", who: r.who, id: x.id, by: 1 })} disabled={r.stops[at + 1]?.status !== "todo"}>Move down</Btn></div>}
    {x.status === "todo" && !x.c.drift && s.routes.filter((y) => y.who !== r.who).map((y) => <Btn key={y.who} full style={{ marginTop: 10 }} onClick={() => { onClose(); s.dispatch({ type: "give", from: r.who, to: y.who, id: x.id }); ui.say(`Moved to ${first(y.person)}'s route.`); }}>Give to {first(y.person)}</Btn>)}
    {!x.c.drift && <Btn full icon="user" style={{ marginTop: 10 }} onClick={() => { onClose(); s.openCustomer(x.id); }}>Open customer</Btn>}
  </Sheet>;
}

// Where every truck is: what's finished, where they are now, and what's coming up.
export function MapPage() {
  const s = useCrm(), [who, setWho] = useState("all"), [open, setOpen] = useState(null), playing = s.routes.some((r) => s.play[r.who] === "all"), shown = s.routes.filter((r) => who === "all" || r.who === who);
  const r = open && s.routes.find((y) => y.stops.some((z) => z.id === open)), x = r && r.stops.find((z) => z.id === open);
  if (!s.routes.length) return <div className="o-page"><StormMap height={460} /><Card><Empty>No storm running. Drivers show up here once you start one.</Empty></Card></div>;
  return <div className="o-page" style={{ gap: 16 }}><div className="c-mapbar"><Seg label="Driver" value={who} onChange={setWho} options={[["all", "Everyone"], ...s.routes.map((y) => [y.who, first(y.person)])]} />
      <Btn small icon={playing ? "pause" : "play"} onClick={() => s.dispatch({ type: "play", play: playing ? {} : Object.fromEntries(s.routes.map((y) => [y.who, "all"])) })}>{playing ? "Pause the sample" : "Watch a sample storm"}</Btn></div>
    <StormMap height={440} who={who === "all" ? undefined : who} onStop={setOpen} />
    <div className="o-grid c-live">{shown.map((y) => { const done = y.stops.filter((z) => z.status === "done"), last = [...done].sort((a, b) => b.at - a.at).slice(0, 2).reverse(), now = y.next?.status === "here" ? y.next : null, soon = y.left.filter((z) => z !== now), few = who === "all" ? 3 : 99;
      const line = (z, tone, a, b) => <button type="button" key={z.id} className={`c-tl ${tone}`} onClick={() => setOpen(z.id)}><i /><span><b>{z.c.addr}</b><small>{a}</small></span><em>{b}</em></button>;
      return <Card key={y.who}><div className="o-sechead" style={{ marginBottom: 4 }}><h2>{y.person.name}</h2><span className="c-dim">{done.length} of {y.stops.length}, done about {time(y.ends)}</span></div>
        <div className="c-tls">{(who === "all" ? last : done).map((z) => line(z, "done", `Finished, ${Math.max(1, Math.round((z.at - z.began) / 6e4))} min`, time(z.at)))}
          {now && line(now, "now", now.away ? "Drove off, not marked finished" : `There now${now.auto ? ", checked in by GPS" : ""}`, time(now.began))}
          {soon.slice(0, few).map((z, i) => line(z, "soon", !now && !i ? "On the way" : z.c.drift ? "DRIFT job" : "Coming up", `~${time(y.eta[z.id])}`))}</div>
        {soon.length > few && <button type="button" className="b-more" onClick={() => setWho(y.who)}>{soon.length - few} more after that</button>}{!y.left.length && <p className="c-dim">Route finished.</p>}</Card>; })}</div>
    {x && <StopInfo r={r} x={x} onClose={() => setOpen(null)} />}</div>;
}
// Before and after, side by side.
export function AskSheet({ id, onClose }) {
  const s = useCrm(), ui = useUi(), q = s.asks.find((x) => x.id === id); if (!q) return null;
  const c = s.byId[q.customer], done = (bill, always) => { if (always) s.dispatch({ type: "customer", id: c.id, patch: { extras: [...new Set([...(c.extras || []), ...q.extras])] } }); s.dispatch({ type: "ask", id, bill }); onClose(); ui.say(bill ? "Invoice made." : "Not billed."); };
  return <Sheet small title={`Bill ${c.name} ${money(q.amount)}?`} sub={q.what} onClose={onClose}><p className="o-body">{first(s.crewById[q.who])} did this, but it isn't on their plan. Check with them if you're not sure.</p>{c.phone && <a className="o-btn full" style={{ marginTop: 14 }} href={`tel:${c.phone.replace(/[^\d]/g, "")}`}><Icon name="phone" s={18} />Call {c.name}</a>}<div className="o-actions"><Btn onClick={() => done(false)}>Don't bill</Btn><Btn kind="main" onClick={() => done(true)}>Bill it</Btn></div><button type="button" className="c-skip" onClick={() => done(true, true)}>Bill it, and do it every time</button></Sheet>;
}
export function PhotoPair({ photos }) {
  const [big, setBig] = useState(null), l = [["before", "Before"], ["after", "After"]].flatMap(([k, t]) => photos[k].map((p) => ({ ...p, t })));
  if (!l.length) return null;
  return <div className="c-pair">{l.map((p) => <button type="button" key={p.url + p.t} onClick={() => setBig(p)}><img src={p.url} alt={`${p.t}, ${time(p.at)}`} /><small>{p.t}, {time(p.at)}</small></button>)}{big && <Sheet title={big.t} sub={`${date(big.at)}, ${time(big.at)}`} onClose={() => setBig(null)} z={70}><img className="o-img" src={big.url} alt={big.t} /></Sheet>}</div>;
}
export function ReportSheet({ id, onClose }) {
  const s = useCrm(), p = s.reports.find((x) => x.id === id); if (!p) return null;
  const w = s.crewById[p.who];
  return <Sheet title={p.kind} sub={`${w.name}, ${time(p.at)}${p.stop ? `, at ${p.stop}` : ""}`} onClose={onClose}>{p.text && <Card>{p.text}</Card>}{p.photos.length > 0 && <div className="c-pair">{p.photos.map((x) => <img key={x.url} src={x.url} alt="From the driver" />)}</div>}<div className="o-actions"><a className="o-btn" href={`tel:${w.phone.replace(/[^\d]/g, "")}`}><Icon name="phone" s={18} />Call {first(w)}</a><Btn kind="main" onClick={() => { s.dispatch({ type: "reportdone", id }); onClose(); }}>Handled</Btn></div></Sheet>;
}

// ---------- invoices ----------
const INV = { sent: ["Waiting", "info"], paid: ["Paid", "good"], late: ["Late", "bad"] };
const invState = (v) => (v.status === "sent" && daysSince(v.at) > 21 ? "late" : v.status);
export function InvoiceRows({ list, showName = true }) {
  const s = useCrm(), ui = useUi();
  const paid = async (v) => { if (await ui.confirm({ title: `Mark ${money(v.amount)} paid?`, body: `Invoice ${v.no}, ${s.byId[v.customer].name}.`, yes: "Mark paid" })) { s.dispatch({ type: "invoice", id: v.id, patch: { status: "paid", paidAt: Date.now() } }); ui.say("Marked paid."); } };
  return list.map((v) => { const st = invState(v); return <Row key={v.id} title={showName ? s.byId[v.customer].name : v.what} sub={`${showName ? `${v.what}. ` : ""}Invoice ${v.no}`} right={<>{money(v.amount)}<Pill v={INV[st]} /></>} onClick={v.status === "paid" ? undefined : () => paid(v)} action={v.status === "paid" ? undefined : "Paid?"} />; });
}
export function Invoices() {
  const s = useCrm(), [f, setF] = useState("open"), sum = (l) => l.reduce((m, v) => m + v.amount, 0), by = (k) => s.invoices.filter((v) => (k === "all" ? true : k === "open" ? v.status === "sent" : v.status === "paid"));
  const late = s.invoices.filter((v) => invState(v) === "late");
  return <div className="o-page"><Stats><Stat label="Waiting on payment" value={money(sum(by("open")))} sub={plural(by("open").length, "invoice")} /><Stat label="Late" value={money(sum(late))} sub="Over 3 weeks" tone={late.length ? "bad" : ""} /><Stat label="Paid" value={money(sum(by("paid")))} sub="This season" /></Stats>
    <Section title="Invoices" note={s.settings.autoInvoice ? "Each finished stop makes its own invoice. Season customers are billed once." : "Automatic invoices are off in Prices."}><Seg label="Show" value={f} onChange={setF} options={[["open", "Waiting", by("open").length], ["paid", "Paid", by("paid").length], ["all", "All"]]} />
      <Card className="list c-gap">{by(f).length ? <InvoiceRows list={by(f)} /> : <Empty>Nothing here.</Empty>}</Card></Section></div>;
}

// ---------- crew hours ----------
export function Crew() {
  const s = useCrm(), ui = useUi(), [who, setWho] = useState(null), [edit, setEdit] = useState(null);
  const week = (id) => s.shifts.filter((x) => x.who === id && daysSince(x.start) < 7), mins = (l) => l.reduce((m, x) => m + shiftMins(x), 0);
  const all = s.shifts.filter((x) => daysSince(x.start) < 7), open = all.filter((x) => !x.ok && x.end), p = who && s.crewById[who];
  const copy = async () => { const t = ["Name\tType\tHours\tRate\tEstimated pay", ...s.crew.map((c) => { const h = mins(week(c.id).filter((x) => x.ok)) / 60; return [c.name, c.role, h.toFixed(2), c.rate, (h * c.rate).toFixed(2)].join("\t"); })].join("\n"); ui.say((await copyText(t)) ? "Copied. Paste it into a spreadsheet." : "Your browser blocked copying."); };
  return <div className="o-page"><Section title="Right now"><Card className="list">{s.crew.map((c) => { const on = s.onNow(c.id), m = mins(week(c.id)), over = m > 2400 && c.role === "Employee";
    return <Row key={c.id} icon="user" tone={on ? "good" : ""} title={c.name} sub={on ? `${on.breaks.some((b) => !b.end) ? "On a break" : "Clocked in"} since ${time(on.start)}` : `Off the clock. ${c.role}.`} right={<>{hm(m)}{over ? <Pill v={["Over 40 hours", "warn"]} /> : <small className="c-dim">last 7 days</small>}</>} onClick={() => setWho(c.id)} />; })}</Card></Section>
    <Section title="Hours to approve" right={open.some((x) => !x.flag) && <Btn small onClick={() => { open.filter((x) => !x.flag).forEach((x) => s.dispatch({ type: "shift", id: x.id, patch: { ok: true } })); ui.say("Approved. Flagged shifts still need a look."); }}>Approve all</Btn>}>
      <Card className="list">{open.length ? open.map((x) => <Row key={x.id} icon={x.flag ? "warning" : "timer"} tone={x.flag ? "warn" : ""} title={`${s.crewById[x.who].name}, ${date(x.start)}`} sub={x.flag || `${time(x.start)} to ${time(x.end)}`} right={hm(shiftMins(x))} onClick={() => setEdit(x)} action={x.flag ? "Fix" : "Check"} />) : <Empty>All hours are approved.</Empty>}</Card></Section>
    <Section title="For payroll" note="Approved hours only, before taxes. This doesn't run payroll or file taxes."><Card><Facts rows={s.crew.map((c) => { const h = mins(week(c.id).filter((x) => x.ok)) / 60; return [`${c.name} (${c.role.toLowerCase()})`, `${h.toFixed(1)} h, about ${money(Math.round(h * c.rate))}`]; })} /><div className="o-actions"><Btn icon="download" onClick={copy}>Copy for a spreadsheet</Btn></div></Card></Section>
    {p && <Sheet title={p.name} sub={`${p.role}, $${p.rate} an hour`} onClose={() => setWho(null)}><div className="o-actions" style={{ marginTop: 0 }}><a className="o-btn" href={`tel:${p.phone}`}><Icon name="phone" s={18} />Call</a><Btn icon="play" onClick={() => { setWho(null); s.go("driver", p.id); }}>Driver screen</Btn></div>
      <h3>Last 7 days</h3><Card className="list">{week(p.id).length ? week(p.id).map((x) => <Row key={x.id} title={date(x.start)} sub={x.end ? `${time(x.start)} to ${time(x.end)}` : `In at ${time(x.start)}, still working`} right={<>{hm(shiftMins(x))}{x.ok && <Pill v={["Approved", "good"]} />}</>} />) : <Empty>No hours yet.</Empty>}</Card></Sheet>}
    {edit && <ShiftSheet x={edit} onClose={() => setEdit(null)} />}</div>;
}
function ShiftSheet({ x, onClose }) {
  const s = useCrm(), ui = useUi(), clock = (t) => { const d = new Date(t); return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`; };
  const [a, setA] = useState(clock(x.start)), [b, setB] = useState(clock(x.end));
  const at = (v) => { const [h, m] = v.split(":").map(Number), d = new Date(x.start); d.setHours(h, m, 0, 0); return d.getTime(); };
  const good = /^\d\d:\d\d$/.test(a) && /^\d\d:\d\d$/.test(b); let from = good ? at(a) : x.start, to = good ? at(b) : x.end; if (to <= from) to += 864e5;
  return <Sheet small title={s.crewById[x.who].name} sub={date(x.start)} onClose={onClose}>{x.flag && <p className="o-warn">{x.flag}</p>}
    <div className="o-dates"><label className="o-label">In<input className="o-in" type="time" value={a} onChange={(e) => setA(e.target.value)} /></label><label className="o-label">Out<input className="o-in" type="time" value={b} onChange={(e) => setB(e.target.value)} /></label></div>
    <p className="c-dim" style={{ marginTop: 12 }}>{hm(shiftMins({ ...x, start: from, end: to }))} for this shift.</p>
    <div className="o-actions"><Btn kind="main" disabled={!good} onClick={() => { s.dispatch({ type: "shift", id: x.id, patch: { start: from, end: to, ok: true, flag: null } }); onClose(); ui.say("Hours approved."); }}>Approve hours</Btn></div></Sheet>;
}

// ---------- prices ----------
const Num = ({ label, value, onChange, step = 1, pre = "$", post }) => { const [t, setT] = useState(String(value));
  return <label className="o-label">{label}<span className="c-num-in">{pre && <i>{pre}</i>}<input className="o-in" type="number" inputMode="decimal" min="0" step={step} value={t} onChange={(e) => { setT(e.target.value); const n = Number(e.target.value); if (e.target.value !== "" && n >= 0) onChange(n); }} />{post && <em>{post}</em>}</span></label>; };
const Check = ({ on, onChange, title, sub }) => <label className="o-check"><input type="checkbox" checked={on} onChange={(e) => onChange(e.target.checked)} /><span><b>{title}</b><small>{sub}</small></span></label>;
export function Prices() {
  const s = useCrm(), x = s.settings, set = (patch) => s.dispatch({ type: "settings", patch });
  return <div className="o-page"><div className="b-two"><Section title="Your prices" note="Outline a driveway and the price fills in from these. You can change any quote before you send it."><Card>
      <Num label="Call-out fee" value={x.callout} onChange={(callout) => set({ callout })} /><Num label="Per square foot" value={x.rate} step={0.005} onChange={(rate) => set({ rate })} /><Num label="Lowest price for a visit" value={x.min} onChange={(min) => set({ min })} /><Num label="A season costs the same as" pre="" post="visits" value={x.seasonVisits} onChange={(seasonVisits) => set({ seasonVisits })} /></Card></Section>
    <Section title="What that comes to" note="Prices you set by hand on a customer don't change."><Card><Facts rows={[["Small, 400 sq ft", 400], ["Two cars, 650 sq ft", 650], ["Long, 1,000 sq ft", 1000], ["Rural, 1,600 sq ft", 1600]].map(([l, n]) => { const p = visitPrice(n, x); return [l, `${money(p)} a visit, ${money(planPrice("seasonal", p, x))} a season`]; })} /></Card></Section></div>
    <Section title="Plans customers can pick"><Card>{Object.entries(PLANS).map(([k, p]) => <Check key={k} on={x.plans[k]} title={p.label} sub={p.about} onChange={(v) => { const plans = { ...x.plans, [k]: v }; if (Object.values(plans).some(Boolean)) set({ plans }); }} />)}</Card></Section>
    <Section title="For your drivers" note="Photos save with the time on each visit, so you can prove the work."><Card>{[["before", "Before photo"], ["after", "After photo"]].map(([k, l]) => <div className="c-set" key={k}><b>{l}</b><Seg label={l} value={x.photos[k]} onChange={(v) => set({ photos: { ...x.photos, [k]: v } })} options={[["must", "Required"], ["ok", "Optional"], ["off", "Off"]]} /></div>)}
      <Check on={x.driverContact} onChange={(driverContact) => set({ driverContact })} title="Drivers can call and text customers" sub="Adds Call and an On my way text to each stop." />
      <Check on={x.autoCheck} onChange={(autoCheck) => set({ autoCheck })} title="Check in automatically" sub="Uses the driver's GPS while they're on the clock. They can still tap I'm here." />
      <div className="c-set" style={{ marginTop: 10 }}><b>Truck check and odometer</b><Seg label="Truck check" value={x.truckCheck} onChange={(truckCheck) => set({ truckCheck })} options={[["must", "Required"], ["ok", "Optional"], ["off", "Off"]]} /></div></Card></Section>
    <Section title="Extra work" note="Billed with the visit when it's on the customer's plan. Anything else waits for your okay."><Card>{Object.entries(x.addons).map(([k, a]) => <div className="c-set" key={k}><Check on={a.on} onChange={(on) => set({ addons: { ...x.addons, [k]: { ...a, on } } })} title={a.label} sub="Drivers can add it at a stop" /><Num label="Price" value={a.price} onChange={(price) => set({ addons: { ...x.addons, [k]: { ...a, price } } })} /></div>)}</Card></Section>
    <Section title="How it runs"><Card><Check on={x.useDepth} onChange={(useDepth) => set({ useDepth })} title="Use snow depth per customer" sub="Each customer only goes on the route once there's enough snow for them." /><Check on={x.autoInvoice} onChange={(autoInvoice) => set({ autoInvoice })} title="Invoice when a stop is finished" sub="Skipped stops are never billed." /><Check on={x.driftJobs} onChange={(driftJobs) => set({ driftJobs })} title="Offer DRIFT jobs along the route" sub={`Drivers can take or pass on each one. The pay goes to ${x.company}.`} /></Card></Section></div>;
}
export { time, date, first, mi };
