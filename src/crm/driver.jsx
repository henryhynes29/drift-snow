// What a plow company's driver sees: clock in, then one stop at a time until the route is done.
import React, { useEffect, useState } from "react";
import Icon from "../Icon.jsx";
import { Btn, Card, Facts, Pill, Sheet, money, plural, useUi } from "../owner/core.jsx";
import { useCrm } from "./store.jsx";
import { Lot } from "./map.jsx";
import { StormMap, STATUS, first, mi, time } from "./pages.jsx";
import { hm, miles, shiftMins } from "./logic.js";

const REASONS = ["Car in the driveway", "Already cleared", "Gate or chain is up", "Not safe to plow", "Customer said skip it"];

export function DriverScreen({ who }) {
  const s = useCrm(), ui = useUi(), [tab, setTab] = useState("stop"), [skip, setSkip] = useState(false), [, tick] = useState(0);
  useEffect(() => { const iv = setInterval(() => tick((n) => n + 1), 20000); return () => clearInterval(iv); }, []);
  const me = s.crewById[who] || s.crew[0], shift = s.onNow(me.id), r = s.routes.find((x) => x.who === me.id), x = r?.next, offer = shift && s.offerFor(me.id);
  const resting = shift?.breaks.some((b) => !b.end), act = (type, more) => s.dispatch({ type, who: me.id, ...more });
  const out = async () => { const left = r?.left.length || 0; if (await ui.confirm({ title: "Clock out?", body: left ? `You still have ${plural(left, "stop")} on your route.` : `${hm(shiftMins(shift))} today.`, yes: "Clock out", danger: left > 0 })) { act("clockout"); ui.say("You're clocked out."); } };
  const arrive = () => act("stop", { id: x.id, patch: { status: "here", before: Date.now() } });
  const finish = () => { act("finish", { id: x.id, drift: x.c.drift }); ui.say(r.left.length > 1 ? "Done. Here's your next stop." : "That was the last one."); window.scrollTo(0, 0); };

  return <div className="c-phone">
    <header className="c-dtop"><div><b>{first(me)}</b><small>{shift ? `${resting ? "On a break" : "On the clock"}, ${hm(shiftMins(shift))}` : "Off the clock"}</small></div>
      {shift && <><button type="button" onClick={() => act("break")}>{resting ? "End break" : "Break"}</button><button type="button" onClick={out}>Clock out</button></>}</header>
    {shift && r && <nav className="c-tabs" aria-label="Route">{[["stop", "Now"], ["list", "My route"], ["crew", "Crew"]].map(([k, l]) => <button type="button" key={k} aria-pressed={tab === k} onClick={() => setTab(k)}>{l}</button>)}</nav>}

    {!shift ? <section className="c-big"><h1>{r ? `${plural(r.stops.length, "stop")} tonight.` : "Ready when you are."}</h1><p>{r ? `About ${mi(r.miles)} of driving. First up is ${r.next ? r.next.c.addr : "back to the shop"}.` : "Your route shows up here when the owner starts the storm."}</p>
        <button type="button" className="c-go" onClick={() => act("clockin")}><Icon name="timer" s={22} />Clock in</button><p className="c-dim">Saves the time and where you are.</p></section>
      : !r ? <section className="c-big"><h1>No route yet.</h1><p>You're on the clock. Your stops show up here when the owner starts the storm.</p>
        <Btn full icon="plowtruck" onClick={() => { const plan = s.plan(); s.dispatch({ type: "start", plan: plan.some((y) => y.who === me.id) ? plan : [...plan, { who: me.id, stops: [] }] }); }}>Start the sample storm</Btn></section>
      : tab === "list" ? <Card className="list">{r.stops.map((y, i) => <div className="o-row" key={y.id}><span className={`c-num ${y.status}${y.c.drift ? " drift" : ""}`}>{y.status === "done" ? <Icon name="check" s={16} strokeWidth={2.4} /> : i + 1}</span><span className="o-main"><b>{y.c.addr}</b><small>{y.reason || (y.at ? time(y.at) : y.c.town)}</small></span>{y.status !== "todo" && <Pill v={STATUS[y.status]} />}</div>)}</Card>
      : tab === "crew" ? <div className="c-stack"><StormMap height={360} bare /><Card className="list">{s.crew.filter((c) => s.routes.some((y) => y.who === c.id) || s.onNow(c.id)).map((c) => { const y = s.routes.find((z) => z.who === c.id); return <div className="o-person" key={c.id}><div><b>{c.id === me.id ? "You" : c.name}</b><small>{y?.next ? `${y.next.status === "here" ? "Plowing" : "Headed to"} ${y.next.c.addr}` : "No stops left"}</small></div>{c.id !== me.id && <a className="o-round" href={`tel:${c.phone}`} aria-label={`Call ${c.name}`}><Icon name="phone" s={19} /></a>}</div>; })}</Card></div>
      : !x ? <section className="c-big"><h1>Route's done.</h1><p>{r.done} plowed{r.stops.length - r.done ? `, ${r.stops.length - r.done} skipped` : ""}. You've worked {hm(shiftMins(shift))}.</p><button type="button" className="c-go" onClick={out}><Icon name="timer" s={22} />Clock out</button></section>
      : <>
        {offer && x.status === "todo" && <section className="c-offer"><div><small>DRIFT job on your way</small><b>{offer.d.addr}</b><p>{offer.extra < 0.15 ? "Right on your route." : `Adds about ${mi(offer.extra)} of driving.`} {offer.d.sqft} sq ft.</p></div><strong>{money(offer.d.pay)}<small>to {s.settings.company}</small></strong>
          <div className="o-actions"><Btn onClick={() => act("drift", { id: offer.d.id, yes: false })}>Pass</Btn><Btn kind="main" onClick={() => { act("drift", { id: offer.d.id, yes: true }); ui.say("Added. It's your next stop."); }}>Take it</Btn></div></section>}
        <section className="c-stop"><span className="c-eye">Stop {r.stops.indexOf(x) + 1} of {r.stops.length}{x.c.drift ? ", DRIFT job" : ""}</span><h1>{x.c.addr}</h1><p>{x.c.drift ? x.c.town : `${x.c.name}, ${x.c.town}`}{x.status === "todo" ? `. About ${mi(miles(r.at, x.c))} away.` : ""}</p>
          {x.status === "todo" ? <>
            <a className="c-go" href={`https://www.google.com/maps/dir/?api=1&destination=${x.c.lat},${x.c.lng}&travelmode=driving`} target="_blank" rel="noopener noreferrer"><Icon name="send" s={21} />Directions</a>
            <button type="button" className="c-go line" onClick={arrive}><Icon name="camera" s={21} />I'm here, take before photo</button></>
            : <button type="button" className="c-go" onClick={finish}><Icon name="camera" s={21} />Done, take after photo</button>}
          <button type="button" className="c-skip" onClick={() => setSkip(true)}>Can't plow this one</button></section>
        {(x.c.hazards.length > 0 || x.c.notes) && <Card className="c-watch">{x.c.hazards.length > 0 && <><h2><Icon name="warning" s={18} />Watch for</h2><ol className="c-haz">{x.c.hazards.map((h) => <li key={h}>{h}</li>)}</ol></>}{x.c.notes && <p>{x.c.notes}</p>}</Card>}
        <div><Lot shape={x.c.shape} outline={x.c.outline || (x.c.sqft ? true : null)} hazards={x.c.hazards} label={`Driveway at ${x.c.addr}`} /><p className="c-dim" style={{ marginTop: 8 }}>{x.c.sqft ? `${x.c.sqft.toLocaleString()} sq ft. Plow the blue area.` : "No outline yet. Plow the whole driveway."}</p></div>
        {r.left[1] && <Card><Facts rows={[["After this", r.left[1].c.addr]]} /></Card>}</>}
    {skip && x && <Sheet small title="What's wrong?" sub={`${x.c.addr}. The owner sees this and the stop isn't billed.`} onClose={() => setSkip(false)}><div className="c-stack">{REASONS.map((t) => <Btn key={t} full onClick={() => { act("skip", { id: x.id, reason: t }); setSkip(false); ui.say("Skipped. The owner can see why."); }}>{t}</Btn>)}</div></Sheet>}
  </div>;
}
