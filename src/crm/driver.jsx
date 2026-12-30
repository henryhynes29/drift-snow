// What a plow company's driver uses all night: their route on a map, every stop one tap away,
// directions, before and after photos, and notes that stick for the next storm.
import React, { useEffect, useRef, useState } from "react";
import Icon from "../Icon.jsx";
import { Btn, Card, Facts, Pill, Sheet, money, plural, useUi } from "../owner/core.jsx";
import { useCrm } from "./store.jsx";
import { Lot, PIN, RouteMap, TRUCK_LINES } from "./map.jsx";
import { STATUS, date, first, mi, time } from "./pages.jsx";
import { samplePhoto } from "./photo.js";
import { useCamera } from "./camera.jsx";
import { TruckCheck, TruckEnd } from "./trucks.jsx";
import { daysSince, hm, miles, routeMiles, shiftMins } from "./logic.js";

const REASONS = ["Car in the driveway", "Already cleared", "Gate or chain is up", "Not safe to plow", "Customer said skip it"];
const PROBLEMS = ["I hit something", "I'm stuck", "Truck trouble", "Something else"];
const place = (c) => (c.drift ? `${c.lat},${c.lng}` : `${c.addr}, ${c.town}, MN`);
const directions = (c) => `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(place(c))}&travelmode=driving`;
// Google Maps on a phone takes three stops on the way plus the last one.
const directionsAll = (l) => `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(place(l[l.length - 1]))}&waypoints=${encodeURIComponent(l.slice(0, -1).map(place).join("|"))}&travelmode=driving`;
const dial = (p) => String(p || "").replace(/[^\d+]/g, "");

function Photos({ title, list, onAdd, onSample, onRemove, note }) {
  const [big, setBig] = useState(null);
  return <section className="c-shots"><div className="o-sechead"><h2>{title}</h2><span className="c-dim">{note}</span></div><div className="c-strip">
    {list.map((p) => <button type="button" key={p.url} onClick={() => setBig(p)} aria-label={`${title}, ${time(p.at)}`}><img src={p.url} alt="" /><small>{time(p.at)}</small></button>)}
    {onAdd && <button type="button" className="add" onClick={onAdd}><Icon name="camera" s={24} />{list.length ? "Add another" : "Take photo"}</button>}</div>
    {onSample && !list.length && <button type="button" className="o-link c-samplebtn" onClick={onSample}>Use a sample photo instead</button>}
    {big && <Sheet title={title} sub={time(big.at)} onClose={() => setBig(null)} z={70}><img className="o-img" src={big.url} alt={title} />{onRemove && <div className="o-actions"><Btn kind="danger" onClick={() => { onRemove(big.url); setBig(null); }}>Delete</Btn><Btn onClick={() => { setBig(null); onAdd(); }}>Take another</Btn></div>}</Sheet>}</section>;
}

export function DriverScreen({ who }) {
  const s = useCrm(), ui = useUi(), me = s.crewById[who] || s.crew[0], [tab, setTab] = useState("map"), [pick, setPick] = useState(null), [open, setOpen] = useState(null), [n, setN] = useState(0), [help, setHelp] = useState(false), [ending, setEnding] = useState(false), [skipped, setSkipped] = useState(false), [, tick] = useState(0);
  useEffect(() => { const iv = setInterval(() => tick((x) => x + 1), 15000); return () => clearInterval(iv); }, []);
  const shift = s.onNow(me.id), r = s.routes.find((x) => x.who === me.id), next = r?.next, act = (type, more) => s.dispatch({ type, who: me.id, ...more });
  const resting = shift?.breaks.some((b) => !b.end), look = r?.stops.find((x) => x.id === pick) || next, opened = open && r?.stops.find((x) => x.id === open), offer = shift && s.offerFor(me.id);
  const gps = useGps(me.id, !!shift && s.settings.autoCheck && !resting), trip = s.tripNow(me.id), checking = !!shift && s.settings.truckCheck !== "off" && !trip && !skipped;
  // Checked in without touching the phone: say so, buzz, and open the stop.
  const auto = next?.status === "here" && next.auto ? next.id : null, was = useRef(auto);
  useEffect(() => { if (auto && auto !== was.current) { ui.say(`Checked in at ${next.c.addr}.`); try { navigator.vibrate?.(200); } catch { /* not on this phone */ } setTab("map"); setPick(null); if (s.play[me.id] !== "all") setOpen(auto); } was.current = auto; }, [auto]);
  const leave = () => { setEnding(false); act("clockout"); ui.say("You're clocked out."); };
  const out = async () => { if (trip) { const left = r?.left.length || 0; if (!left || await ui.confirm({ title: "Clock out?", body: `You still have ${plural(left, "stop")} on your route.`, yes: "Keep going", danger: true })) setEnding(true); return; } const left = r?.left.length || 0; if (await ui.confirm({ title: "Clock out?", body: left ? `You still have ${plural(left, "stop")} on your route.` : `${hm(shiftMins(shift))} today.`, yes: "Clock out", danger: left > 0 })) { act("clockout"); ui.say("You're clocked out."); } };
  const show = (id) => { setPick(id); setN((x) => x + 1); };
  const finished = (last) => { setOpen(null); setPick(null); setN(0); ui.say(last ? "That was the last one." : "Done. Here's your next stop."); };

  let body;
  if (!shift) body = <div className="c-dscroll"><section className="c-big"><h1>{r ? `${plural(r.left.length, "stop")} on your route.` : "Ready when you are."}</h1><p>{r?.next ? `First up is ${r.next.c.addr}.` : r ? "Your route is finished." : "Your route shows up here when the owner starts the storm."}</p><button type="button" className="c-go" onClick={() => { act("clockin"); setTab("map"); setSkipped(false); }}><Icon name="timer" s={22} />Clock in</button></section></div>;
  else if (tab === "me") body = <Me me={me} shift={shift} r={r} resting={resting} act={act} out={out} onHelp={() => setHelp(true)} />;
  else if (!r) body = <div className="c-dscroll"><section className="c-big"><h1>No route yet.</h1><p>You're on the clock. Your stops show up here when the owner starts the storm.</p></section></div>;
  else if (tab === "list") body = <StopList r={r} onOpen={setOpen} />;
  else if (tab === "crew") body = <CrewMap me={me} />;
  else body = <RouteView r={r} me={me} look={look} browsing={!!pick && pick !== next?.id} offer={offer} n={n} show={show} reset={() => { setPick(null); setN(0); }} onOpen={setOpen} act={act} out={out} gps={gps} />;

  return <div className="c-drive"><header className="c-dtop"><div><b>{me.name}</b><small>{shift ? `${resting ? "On a break" : "On the clock"}, ${hm(shiftMins(shift))}` : "Off the clock"}</small></div>
      {shift && <button type="button" onClick={() => setHelp(true)}><Icon name="warning" s={17} />Report</button>}</header>
    {body}
    {shift && <nav className="c-ddock" aria-label="Driver">{[["map", "Route", "map"], ["list", "Stops", "receipt"], ["crew", "Crew", "truck"], ["me", "My shift", "timer"]].map(([k, l, i]) => <button type="button" key={k} aria-current={tab === k ? "page" : undefined} onClick={() => setTab(k)}><Icon name={i} s={22} />{l}</button>)}</nav>}
    {opened && <StopSheet key={opened.id} x={opened} r={r} me={me} act={act} onClose={() => setOpen(null)} onDone={finished} />}
    {checking && <TruckCheck me={me} onClose={() => (s.settings.truckCheck === "must" ? ui.say("Do the truck check to start your shift.", true) : setSkipped(true))} onSkip={() => setSkipped(true)} />}
    {ending && trip && <TruckEnd me={me} trip={trip} onClose={() => setEnding(false)} onDone={leave} />}
    {help && <Report me={me} stop={next?.status === "here" ? next : null} onClose={() => setHelp(false)} />}
  </div>;
}

// Reads the phone's GPS while they're on the clock. It pauses whenever another app is on screen,
// so it also asks for a fresh spot the moment they come back.
function useGps(who, want) {
  const s = useCrm(), [on, setOn] = useState(() => { try { return localStorage.getItem("drift.crm.gps") === "1"; } catch { return false; } }), [state, setState] = useState("off"), send = useRef(null);
  send.current = (p) => { if (s.play[who]) return; setState("on"); s.dispatch({ type: "pos", who, lat: p.coords.latitude, lng: p.coords.longitude, acc: p.coords.accuracy, speed: p.coords.speed }); };
  useEffect(() => {
    if (!on || !want || !navigator.geolocation) return;
    const bad = (e) => { if (e.code === 1) { setState("blocked"); setOn(false); } }, opt = { enableHighAccuracy: true, maximumAge: 5000, timeout: 30000 };
    // GPS goes quiet when the truck is parked, so no news means it hasn't moved. That only holds while this
    // screen is up. After another app was in front, the old spot is thrown out and a new one is asked for.
    let last = null, got = 0;
    const take = (p) => { last = p; got = Date.now(); send.current(p); };
    const id = navigator.geolocation.watchPosition(take, bad, opt);
    const back = () => { last = null; if (!document.hidden) navigator.geolocation.getCurrentPosition(take, bad, { ...opt, maximumAge: 0 }); };
    const iv = setInterval(() => { if (!document.hidden && last && Date.now() - got > 6000) send.current({ coords: { latitude: last.coords.latitude, longitude: last.coords.longitude, accuracy: last.coords.accuracy, speed: 0 } }); }, 7000);
    document.addEventListener("visibilitychange", back); return () => { clearInterval(iv); navigator.geolocation.clearWatch(id); document.removeEventListener("visibilitychange", back); };
  }, [on, want]);
  return { on, state, turnOn: () => { setOn(true); try { localStorage.setItem("drift.crm.gps", "1"); } catch { /* private mode */ } }, turnOff: () => { setOn(false); setState("off"); try { localStorage.removeItem("drift.crm.gps"); } catch { /* private mode */ } } };
}

// ---------- the map ----------
const LIFT = 228;
function RouteView({ r, me, look, browsing, offer, n, show, reset, onOpen, act, out, gps }) {
  const s = useCrm(), ui = useUi(), color = TRUCK_LINES[s.crew.indexOf(me) % 3], at = look ? r.stops.indexOf(look) : -1, left = r.left, togo = routeMiles(r.at, left.map((x) => x.c)), done = r.stops.length - left.length, eta = r.ends, driving = s.play[me.id];
  const markers = [...r.stops.map((x, i) => ({ lat: x.c.lat, lng: x.c.lng, label: x.status === "done" ? "✓" : x.c.drift ? "D" : String(i + 1), color: x.status === "todo" && x.c.drift ? PIN.drift : PIN[x.status], on: x === look, live: x.status === "here", dim: x.status === "done", about: `Stop ${i + 1}, ${x.c.addr}, ${STATUS[x.status][0]}`, onClick: () => show(x.id) })),
    ...(offer ? [{ lat: offer.d.lat, lng: offer.d.lng, label: money(offer.d.pay), color: PIN.drift, about: "DRIFT job", onClick: reset }] : []), { lat: r.at.lat, lng: r.at.lng, kind: "truck", name: "You", color }];
  const focus = n && look ? { lat: look.c.lat, lng: look.c.lng, n, lift: LIFT } : null;
  return <div className="c-dmap"><RouteMap fill markers={markers} lines={[{ color, pts: [r.from, ...left.map((x) => x.c)] }]} focus={focus} pad={{ top: 74, bottom: LIFT + 26, left: 34, right: 62 }} onMe={(k) => (k === "all" ? reset() : ui.say("Turn on location for this site to see yourself on the map.", true))} />
    <div className="c-prog"><b>{done} of {r.stops.length}</b>{left.length > 0 && <span>{mi(togo)} left, done about {time(eta)}</span>}</div>
    {s.settings.autoCheck && look && <div className="c-auto">{driving ? <button type="button" className="on" onClick={() => { const { [me.id]: _, ...play } = s.play; s.dispatch({ type: "play", play }); }}><i />Driving there. Stop</button> : <>
      <button type="button" className={gps.on ? "on" : ""} aria-pressed={gps.on} onClick={gps.on ? gps.turnOff : gps.turnOn}><i />{gps.on ? gps.state === "on" ? "Auto check-in is on" : "Finding you…" : gps.state === "blocked" ? "Location is blocked" : "Turn on auto check-in"}</button>
      {left[0]?.status === "todo" && <button type="button" onClick={() => { reset(); s.dispatch({ type: "play", play: { ...s.play, [me.id]: "drive" } }); }}><Icon name="play" s={14} />Sample drive</button>}</>}</div>}
    {offer && !browsing && look?.status === "todo" ? <section className="c-card c-offer"><div><small>DRIFT job on your way</small><b>{offer.d.addr}</b><p>{offer.extra < 0.15 ? "Right on your route." : `Adds about ${mi(offer.extra)}.`} {offer.d.sqft} sq ft, just before {offer.before.addr}.</p></div><strong>{money(offer.d.pay)}<small>to {s.settings.company}</small></strong>
        <div className="o-actions"><Btn onClick={() => act("drift", { id: offer.d.id, yes: false })}>Pass</Btn><Btn kind="main" onClick={() => { act("drift", { id: offer.d.id, yes: true, before: offer.before.id }); ui.say(offer.before.id === r.next.id ? "Added. It's your next stop." : `Added right before ${offer.before.addr}.`); }}>Take it</Btn></div></section>
      : left[0]?.away ? <section className="c-card"><span className="c-eye">You drove off</span><h1>{left[0].c.addr}</h1><p>Is this one finished?</p><div className="c-cardacts"><button type="button" className="c-go" onClick={() => onOpen(left[0].id)}>Finish it</button><button type="button" className="c-go line" onClick={() => act("stop", { id: left[0].id, patch: { away: false } })}>Not yet</button></div></section>
      : !look ? <section className="c-card"><h1>Route's done.</h1><p>{plural(r.done, "driveway")} plowed. Nice work.</p><button type="button" className="c-go" onClick={out}><Icon name="timer" s={21} />Clock out</button></section>
      : <section className="c-card" aria-live="polite"><div className="c-cardtop"><button type="button" className="c-arrow" aria-label="Stop before" disabled={at <= 0} onClick={() => show(r.stops[at - 1].id)}><Icon name="chevronright" s={20} style={{ transform: "rotate(180deg)" }} /></button>
          <button type="button" className="c-cardmain" onClick={() => onOpen(look.id)}><span className="c-eye">{look.status === "here" ? "You're here" : look === r.next ? "Next stop" : look.status === "todo" ? "Coming up" : STATUS[look.status][0]}, {at + 1} of {r.stops.length}</span><h1>{look.c.addr}</h1>
            <p>{look.status === "done" ? `Finished ${time(look.at)}` : look.status === "skipped" ? look.reason : `${look.c.drift ? "DRIFT job" : look.c.name}, ${look.status === "here" ? `here since ${time(look.began)}` : `about ${time(r.eta[look.id])}`}`}{look.c.hazards.length > 0 && look.status !== "done" && <em><Icon name="warning" s={14} />{plural(look.c.hazards.length, "hazard")}</em>}</p></button>
          <button type="button" className="c-arrow" aria-label="Stop after" disabled={at >= r.stops.length - 1} onClick={() => show(r.stops[at + 1].id)}><Icon name="chevronright" s={20} /></button></div>
        <div className="c-cardacts">{look.status === "todo" ? <><a className="c-go" href={directions(look.c)} target="_blank" rel="noopener noreferrer"><Icon name="send" s={19} />Directions</a><button type="button" className="c-go line" onClick={() => onOpen(look.id)}>{look === r.next ? "I'm here" : "Open stop"}</button></>
          : <button type="button" className="c-go" onClick={() => onOpen(look.id)}>{look.status === "here" ? "Finish this stop" : "See photos and details"}</button>}</div></section>}
  </div>;
}

// ---------- one stop, start to finish ----------
function StopSheet({ x, r, me, act, onClose, onDone }) {
  const s = useCrm(), ui = useUi(), c = x.c, rule = s.settings.photos, A = s.settings.addons, i = r.stops.indexOf(x), isNext = r.next === x, busy = r.next?.status === "here" && !isNext, [skip, setSkip] = useState(false), [note, setNote] = useState("");
  const add = (phase, list) => act("photo", { id: x.id, phase, list }), arrive = () => { act("arrive", { id: x.id }); };
  const finish = () => { act("finish", { id: x.id, drift: c.drift }); onDone(r.left.length <= 1); };
  const [cam, shoot] = useCamera((list, tag) => { const [phase, then] = tag; if (then === "start") arrive(); add(phase, list); if (then === "finish") finish(); });
  const must = (p) => c.drift || rule[p] === "must", need = (p) => must(p) && !x.photos[p].length, on = (p) => c.drift || rule[p] !== "off";
  const text = c.phone && s.settings.driverContact, eta = Math.max(3, Math.round((miles(r.at, c) / 22) * 60) + 2);
  const Shots = ({ p, title, live }) => on(p) && (live || x.photos[p].length > 0) ? <Photos title={title} list={x.photos[p]} note={live ? (must(p) ? "Needed" : "Optional") : ""} onAdd={live ? () => shoot([p]) : null} onSample={live ? () => add(p, [{ url: samplePhoto(p, c.shape), at: Date.now() }]) : null} onRemove={live ? (url) => act("unphoto", { id: x.id, phase: p, url }) : null} /> : null;
  const mins = x.began ? Math.max(0, Math.round(((x.at || Date.now()) - x.began) / 6e4)) : 0;
  return <Sheet title={c.addr} sub={c.drift ? `DRIFT job, ${money(c.pay)} to ${s.settings.company}` : `${c.name}, ${c.town}`} onClose={onClose}>{cam}
    <div className="o-pills" style={{ marginBottom: 12 }}><Pill>Stop {i + 1} of {r.stops.length}</Pill>{x.status !== "todo" && <Pill v={STATUS[x.status]} />}{x.auto && x.began && <Pill>Checked in {time(x.began)}</Pill>}{x.began && <Pill>{x.status === "here" ? `Here ${mins} min` : `Took ${Math.max(1, mins)} min`}</Pill>}</div>
    {x.status !== "done" && <div className="c-acts three">{[["send", "Directions", directions(c)], ["phone", "Call", text && `tel:${dial(c.phone)}`], ["chat", "On my way", text && `sms:${dial(c.phone)}?&body=${encodeURIComponent(`Hi, it's ${first(me)} with ${s.settings.company}. I'm about ${eta} minutes away to plow ${c.addr}. Please move any cars if you can.`)}`]].map(([ic, l, h]) => h ? <a key={l} href={h} target={ic === "send" ? "_blank" : undefined} rel="noopener noreferrer"><Icon name={ic} s={21} />{l}</a> : <span key={l} aria-disabled="true"><Icon name={ic} s={21} />{l}</span>)}</div>}
    {(c.hazards.length > 0 || c.notes || c.driverNotes?.length > 0) && x.status !== "done" && <Card className="c-watch c-gap">{c.hazards.length > 0 && <><h2><Icon name="warning" s={18} />Watch for</h2><ol className="c-haz">{c.hazards.map((h) => <li key={h}>{h}</li>)}</ol></>}{c.notes && <p>{c.notes}</p>}{(c.driverNotes || []).map((o) => <p key={o.id}>{o.text} <span className="c-dim">{first(s.crewById[o.who])}, {date(o.at)}</span></p>)}</Card>}
    <Shots p="before" title="Before" live={x.status === "here"} /><Shots p="after" title="After" live={x.status === "here" && !need("before")} />
    {!c.drift && Object.keys(A).some((k) => A[k].on) && (x.status === "here" || x.extras.length > 0) && <section className="c-shots"><div className="o-sechead"><h2>Extra work</h2></div><div className="c-checks">{Object.keys(A).filter((k) => A[k].on || x.extras.includes(k)).map((k) => <button type="button" key={k} disabled={x.status !== "here"} className="add" aria-pressed={x.extras.includes(k)} onClick={() => act("extra", { id: x.id, k })}><Icon name={x.extras.includes(k) ? "check" : "plus"} s={19} strokeWidth={2.3} /><span>{A[k].label}<small>{c.extras?.includes(k) ? "They want this every time" : "Not on their plan. The owner okays it first."}</small></span><em>{x.extras.includes(k) ? "Did it" : "Add"}</em></button>)}</div></section>}
    {x.status === "here" && <button type="button" className="c-go" onClick={() => (need("before") ? shoot(["before"]) : need("after") ? shoot(["after", "finish"]) : finish())}>{(need("before") || need("after")) && <Icon name="camera" s={21} />}{need("before") ? "Take the before photo" : need("after") ? "Take after photo and finish" : "Finish stop"}</button>}
    {x.status === "todo" && <button type="button" className="c-go" disabled={busy} onClick={() => (must("before") ? shoot(["before", "start"]) : arrive())}>{must("before") && !busy && <Icon name="camera" s={21} />}{busy ? "Finish your current stop first" : must("before") ? "I'm here, take before photo" : "I'm here, start"}</button>}
    {x.status === "todo" && !busy && must("before") && <button type="button" className="c-skip" onClick={arrive}>I'm here, photo in a second</button>}
    {x.status === "todo" && !isNext && !busy && <Btn full icon="pin" onClick={() => { act("next", { id: x.id }); onClose(); ui.say(`${c.addr} is your next stop.`); }}>Make this my next stop</Btn>}
    {(x.status === "todo" || x.status === "here") && <button type="button" className="c-skip" onClick={() => setSkip(true)}>Can't plow this one</button>}
    {x.status === "skipped" && <><Card className="c-gap">{x.reason}. This stop isn't billed.</Card><Btn full style={{ marginTop: 12 }} onClick={() => { act("next", { id: x.id }); onClose(); ui.say("Back on your route."); }}>Try it again</Btn></>}
    <h3>Driveway</h3>{c.mapImg ? <img className="o-img" src={c.mapImg} alt={`Driveway at ${c.addr}`} /> : <Lot shape={c.shape} outline={c.outline || (c.sqft ? true : null)} hazards={c.hazards} label={`Driveway at ${c.addr}`} />}<p className="c-dim" style={{ marginTop: 8 }}>{c.sqft ? `${c.sqft.toLocaleString()} sq ft. Plow the blue area.` : "No outline yet. Plow the whole driveway."}</p>
    {!c.drift && <><h3>Leave a note for next time</h3><div className="c-note"><input className="o-in" aria-label="Note for next time" value={note} maxLength={160} placeholder="Pile on the left, soft spot by the garage" onChange={(e) => setNote(e.target.value)} /><Btn disabled={!note.trim()} onClick={() => { act("note", { id: c.id, text: note.trim() }); setNote(""); ui.say("Saved. Whoever plows here next will see it."); }}>Save</Btn></div></>}
    {x.status === "todo" && !c.drift && s.routes.filter((y) => y.who !== me.id).map((y) => <Btn key={y.who} full icon="handshake" style={{ marginTop: 14 }} onClick={async () => { if (await ui.confirm({ title: `Give this stop to ${first(y.person)}?`, body: `${c.addr} moves to the end of ${first(y.person)}'s route.`, yes: "Give it" })) { onClose(); act("give", { from: me.id, to: y.who, id: x.id }); ui.say(`${first(y.person)} has it now.`); } }}>Give this stop to {first(y.person)}</Btn>)}
    {skip && <Sheet small z={60} title="What's wrong?" sub="The owner sees this and the stop isn't billed." onClose={() => setSkip(false)}><div className="c-stack">{REASONS.map((t) => <Btn key={t} full onClick={() => { act("skip", { id: x.id, reason: t }); setSkip(false); onClose(); ui.say("Skipped. The owner can see why."); }}>{t}</Btn>)}</div></Sheet>}
  </Sheet>;
}

function StopList({ r, onOpen }) {
  const ahead = r.left.slice(0, 4).map((x) => x.c);
  return <div className="c-dscroll">{ahead.length > 1 && <a className="o-btn full" href={directionsAll(ahead)} target="_blank" rel="noopener noreferrer"><Icon name="send" s={18} />Next {ahead.length} stops in Google Maps</a>}
    <Card className="list">{r.stops.map((y, i) => <button type="button" className="o-row tap" key={y.id} onClick={() => onOpen(y.id)}><span className={`c-num ${y.status}${y.c.drift ? " drift" : ""}`}>{y.status === "done" ? <Icon name="check" s={16} strokeWidth={2.4} /> : i + 1}</span>
      <span className="o-main"><b>{y.c.addr}</b><small>{y.reason || (y.status === "done" ? `${time(y.at)}, took ${Math.max(1, Math.round((y.at - y.began) / 6e4))} min` : y.c.drift ? `DRIFT job, ${money(y.c.pay)}` : y.c.name)}</small></span>
      {y.photos.after[0] ? <img className="c-thumb" src={y.photos.after[0].url} alt="" /> : y.status !== "todo" ? <Pill v={STATUS[y.status]} /> : y.c.hazards.length > 0 && <span className="c-hz"><Icon name="warning" s={17} /></span>}</button>)}</Card></div>;
}

function CrewMap({ me }) {
  const s = useCrm(), on = s.routes.filter((y) => s.onNow(y.who)), color = (id) => TRUCK_LINES[s.crew.findIndex((c) => c.id === id) % 3];
  return <div className="c-dscroll"><RouteMap height={340} markers={[...on.flatMap((y) => y.left.map((x) => ({ lat: x.c.lat, lng: x.c.lng, label: "", color: color(y.who), about: `${first(y.person)}, ${x.c.addr}` }))), ...on.map((y) => ({ lat: y.at.lat, lng: y.at.lng, kind: "truck", name: y.who === me.id ? "You" : first(y.person), color: color(y.who) }))]} lines={on.map((y) => ({ color: color(y.who), pts: [y.at, ...y.left.map((x) => x.c)] }))} />
    <Card className="list">{on.map((y) => <div className="o-person" key={y.who}><div><b>{y.who === me.id ? "You" : y.person.name}</b><small>{y.next ? `${y.next.status === "here" ? "Plowing" : "Headed to"} ${y.next.c.addr}` : "Route finished"}</small><small>{y.left.length} to go</small></div>{y.who !== me.id && <a className="o-round" href={`tel:${dial(y.person.phone)}`} aria-label={`Call ${y.person.name}`}><Icon name="phone" s={19} /></a>}</div>)}</Card></div>;
}

function Me({ me, shift, r, resting, act, out, onHelp }) {
  const s = useCrm(), week = s.shifts.filter((x) => x.who === me.id && daysSince(x.start) < 7).reduce((m, x) => m + shiftMins(x), 0), did = (r?.stops || []).filter((x) => x.status === "done"), avg = did.length ? Math.round(did.reduce((m, x) => m + (x.at - x.began), 0) / did.length / 6e4) : 0;
  return <div className="c-dscroll"><section className="c-clock"><small>{resting ? "On a break" : `Clocked in at ${time(shift.start)}`}</small><strong>{hm(shiftMins(shift))}</strong><div className="o-actions"><Btn onClick={() => act("break")}>{resting ? "End break" : "Take a break"}</Btn><Btn onClick={out}>Clock out</Btn></div></section>
    <Card><Facts rows={[["Plowed this storm", did.length], ["Average stop", avg ? `${avg} min` : "—"], ["Photos taken", did.reduce((m, x) => m + x.photos.before.length + x.photos.after.length, 0)], ["Last 7 days", hm(week)], ["Truck", s.truckById[s.tripNow(me.id)?.truck || me.truck].name], s.tripNow(me.id)?.odoStart != null && ["Odometer at start", s.tripNow(me.id).odoStart.toLocaleString()]]} /></Card>
    <Btn full icon="warning" onClick={onHelp}>Report a problem</Btn></div>;
}

function Report({ me, stop, onClose }) {
  const s = useCrm(), ui = useUi(), [kind, setKind] = useState(null), [text, setText] = useState(""), [pics, setPics] = useState([]), [cam, shoot] = useCamera((l) => setPics((p) => [...p, ...l]));
  return <Sheet title="What happened?" sub="This goes to the top of the owner's screen." onClose={onClose} z={60}>{cam}
    <div className="o-choices">{PROBLEMS.map((k) => <button type="button" key={k} aria-pressed={kind === k} onClick={() => setKind(k)}>{k}</button>)}</div>
    <label className="o-label">What should they know?<textarea className="o-in" rows={3} value={text} onChange={(e) => setText(e.target.value)} placeholder={kind === "I hit something" ? "Clipped the mailbox. Post is cracked." : ""} /></label>
    <div className="c-strip" style={{ marginTop: 12 }}>{pics.map((p) => <span key={p.url}><img src={p.url} alt="" /></span>)}<button type="button" className="add" onClick={() => shoot()}><Icon name="camera" s={24} />Add photo</button></div>
    <div className="o-actions"><a className="o-btn" href="tel:2185550180"><Icon name="phone" s={18} />Call the shop</a><Btn kind="main" disabled={!kind} onClick={() => { s.dispatch({ type: "report", who: me.id, stop: stop?.c.addr, kind, text: text.trim(), photos: pics }); onClose(); ui.say("Sent to the owner."); }}>Send</Btn></div></Sheet>;
}
