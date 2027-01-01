// Truck checks and the mileage log. The log is built on odometer readings, not GPS: the IRS wants the date, the
// miles, where you went and why, written down at the time, and it doesn't take estimates (Pub. 463, Table 5-1).
import React, { useState } from "react";
import Icon from "../Icon.jsx";
import { Btn, Card, Empty, Facts, Pill, Row, Section, Seg, Sheet, Stat, Stats, copyText, money, plural, useUi } from "../owner/core.jsx";
import { mileageRate } from "../lib/levels.js";
import { useCrm } from "./store.jsx";
import { tripMiles, tripOdd } from "./logic.js";
import { useCamera } from "./camera.jsx";

const CHECKS = ["Plow and hydraulics", "Lights and strobe", "Tires and chains", "Fluids and fuel", "Shovel, stakes and tow strap"];
const time = (t) => new Date(t).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" }), day = (t) => new Date(t).toLocaleDateString(undefined, { month: "short", day: "numeric" }), first = (p) => p.name.split(" ")[0];
const n0 = (n) => Number(n).toLocaleString();
const lastOdo = (trips, truck) => trips.filter((t) => t.truck === truck).reduce((m, t) => Math.max(m, t.odoStart || 0, t.odoEnd || 0), 0) || null;

function Odo({ label, value, onChange, pics, onShoot }) {
  return <><label className="o-label">{label}<input className="o-in c-odo" inputMode="numeric" autoComplete="off" value={value} placeholder="Odometer" onChange={(e) => onChange(e.target.value.replace(/\D/g, "").slice(0, 7))} /></label>
    <div className="c-odopic"><Btn small icon="camera" onClick={onShoot}>{pics.length ? "Retake photo" : "Photo of the odometer"}</Btn>{pics.map((p) => <img key={p.url} src={p.url} alt="Odometer" />)}</div></>;
}

// Start of a shift: is the truck okay, and what does the odometer say?
export function TruckCheck({ me, onClose, onSkip }) {
  const s = useCrm(), ui = useUi(), [truck, setTruck] = useState(me.truck), last = lastOdo(s.trips, truck), [bad, setBad] = useState([]), [note, setNote] = useState(""), [odo, setOdo] = useState(""), [pics, setPics] = useState([]), [cam, shoot] = useCamera((l) => setPics(l.slice(-1)));
  const n = Number(odo), low = odo && last && n < last, high = odo && last && n > last + 400;
  const go = async () => {
    if (high && !(await ui.confirm({ title: "Is that reading right?", body: `The last one for this truck was ${n0(last)}. That's ${n0(n - last)} miles ago.`, yes: "It's right" }))) return;
    s.dispatch({ type: "truckcheck", who: me.id, truck, odo: n, bad, note: note.trim(), photos: pics }); ui.say(bad.length ? "Saved. The owner was told what's wrong." : "Truck's good. Drive safe.");
  };
  return <Sheet title="Truck check" sub="Takes a minute. Starts your mileage log too." onClose={onClose}>{cam}
    <label className="o-label" style={{ marginTop: 0 }}>Truck<select className="o-in" value={truck} onChange={(e) => setTruck(e.target.value)}>{s.trucks.map((t) => <option key={t.id} value={t.id}>{t.name}, {t.plow}</option>)}</select></label>
    <h3>Tap anything that's wrong</h3><div className="c-checks">{CHECKS.map((c) => <button type="button" key={c} aria-pressed={bad.includes(c)} onClick={() => setBad(bad.includes(c) ? bad.filter((x) => x !== c) : [...bad, c])}><Icon name={bad.includes(c) ? "warning" : "check"} s={19} strokeWidth={2.3} /><span>{c}</span><em>{bad.includes(c) ? "Problem" : "Good"}</em></button>)}</div>
    {bad.length > 0 && <label className="o-label">What's wrong?<input className="o-in" value={note} onChange={(e) => setNote(e.target.value)} placeholder="Left headlight is out" /></label>}
    <Odo label={last ? `Odometer now (last was ${n0(last)})` : "Odometer now"} value={odo} onChange={setOdo} pics={pics} onShoot={() => shoot()} />
    {low && <p className="o-warn" role="alert" style={{ margin: "8px 0 0" }}>That's lower than the last reading, {n0(last)}.</p>}
    <button type="button" className="c-go" disabled={!odo || low} onClick={go}>{bad.length ? `Save with ${plural(bad.length, "problem")}` : "All good, start my shift"}</button>
    {s.settings.truckCheck !== "must" && <button type="button" className="c-skip" onClick={onSkip}>Skip for now</button>}</Sheet>;
}

// End of a shift: the closing reading.
export function TruckEnd({ me, trip, onClose, onDone }) {
  const s = useCrm(), ui = useUi(), [odo, setOdo] = useState(""), [own, setOwn] = useState(""), [pics, setPics] = useState([]), [cam, shoot] = useCamera((l) => setPics(l.slice(-1)));
  const n = Number(odo), all = trip.odoStart != null ? n - trip.odoStart : null, low = odo && all < 0, over = odo && !low && Number(own) > all;
  const go = async () => {
    if (all > 400 && !(await ui.confirm({ title: `${n0(all)} miles this shift?`, body: `You started at ${n0(trip.odoStart)}.`, yes: "It's right" }))) return;
    s.dispatch({ type: "tripend", who: me.id, odo: n, personal: Number(own) || 0, photos: pics }); onDone();
  };
  return <Sheet title="Before you clock out" sub={`${s.truckById[trip.truck].name}, started at ${trip.odoStart != null ? n0(trip.odoStart) : "no reading"}`} onClose={onClose}>{cam}
    <Odo label="Odometer now" value={odo} onChange={setOdo} pics={pics} onShoot={() => shoot()} />
    <label className="o-label">Any personal miles? Leave empty if none<input className="o-in" inputMode="numeric" value={own} onChange={(e) => setOwn(e.target.value.replace(/\D/g, "").slice(0, 4))} /></label>
    {low ? <p className="o-warn" role="alert" style={{ margin: "10px 0 0" }}>That's lower than your starting reading.</p> : over ? <p className="o-warn" role="alert" style={{ margin: "10px 0 0" }}>That's more than the whole shift.</p> : odo && all != null && <p className="c-dim" style={{ marginTop: 10 }}>{plural(all - (Number(own) || 0), "work mile")} this shift.</p>}
    <button type="button" className="c-go" disabled={!odo || low || over} onClick={go}><Icon name="timer" s={21} />Clock out</button>
    <button type="button" className="c-skip" onClick={onDone}>Clock out without a reading</button></Sheet>;
}

// ---------- owner's page ----------
const yearOf = (t) => new Date(t.at).getFullYear();
export function Trucks() {
  const s = useCrm(), ui = useUi(), years = [...new Set(s.trips.map(yearOf))].sort((a, b) => b - a), [year, setYear] = useState(years[0]), [truck, setTruck] = useState("all"), [open, setOpen] = useState(null);
  const inYear = s.trips.filter((t) => yearOf(t) === year), list = inYear.filter((t) => truck === "all" || t.truck === truck), whole = (l) => l.filter((t) => tripMiles(t) != null), sum = (l) => whole(l).reduce((m, t) => m + tripMiles(t), 0);
  const worth = (l) => whole(l).reduce((m, t) => m + tripMiles(t) * mileageRate(t.at), 0), gaps = inYear.filter((t) => t.end && tripMiles(t) == null), fleet = s.trucks.filter((t) => t.whose === "company").length;
  const rows = () => [["Date", "Start", "End", "Driver", "Truck", "Truck owner", "Business purpose", "Destinations", "Odometer start", "Odometer end", "Personal miles", "Business miles", "Corrections"], ...[...list].reverse().map((t) => [new Date(t.at).toLocaleDateString("en-US"), time(t.at), t.end ? time(t.end) : "", s.crewById[t.who].name, s.truckById[t.truck].name, s.truckById[t.truck].whose === "company" ? s.settings.company : s.truckById[t.truck].whose, t.purpose, t.places.join("; "), t.odoStart ?? "", t.odoEnd ?? "", t.personal || 0, tripMiles(t) ?? "Missing reading", t.fixes.map((f) => `${new Date(f.at).toLocaleDateString("en-US")}: was ${f.was}, ${f.why}`).join("; ")])];
  const copy = async () => ui.say((await copyText(rows().map((r) => r.map((c) => String(c).replace(/[\t\n]/g, " ")).join("\t")).join("\n"))) ? "Copied. Paste it into a spreadsheet." : "Your browser blocked copying.");
  const save = () => { const csv = rows().map((r) => r.map((c) => { const t = String(c); return `"${(/^[=+@-]/.test(t) ? `'${t}` : t).replace(/"/g, '""')}"`; }).join(",")).join("\r\n"), a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv" })); a.download = `mileage-log-${year}.csv`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); };
  const state = (t) => (!t.end ? ["On the road", "info"] : tripMiles(t) == null ? ["Missing reading", "warn"] : tripOdd(t) ? ["Check this", "warn"] : null);
  return <div className="o-page"><Section title="Trucks"><div className="o-grid">{s.trucks.map((t) => { const mine = inYear.filter((x) => x.truck === t.id), last = lastOdo(s.trips, t.id), chk = s.checks.find((k) => k.truck === t.id);
      return <Card key={t.id}><h2>{t.name}</h2><p className="c-dim">{t.plow}. {t.whose === "company" ? "Company truck" : `${t.whose}'s own truck`}</p><Facts rows={[["Work miles logged", n0(sum(mine))], last && ["All miles this year", n0(last - t.jan1)], last && ["Last reading", n0(last)], ["Last check", !chk ? "Not yet" : chk.bad.length ? <Pill v={[plural(chk.bad.length, "problem"), "bad"]} /> : `Good, ${day(chk.at)}`]]} /></Card>; })}</div></Section>
    <Section title="Mileage log" note="Every row is a real odometer reading taken that day. Rows with a missing reading don't count until you fix them." right={<span className="c-two">{years.length > 1 && <select className="o-in" style={{ width: "auto", minHeight: 40, padding: "6px 10px" }} aria-label="Year" value={year} onChange={(e) => setYear(Number(e.target.value))}>{years.map((y) => <option key={y}>{y}</option>)}</select>}<Btn small icon="download" onClick={copy}>Copy log</Btn>{window.self === window.top && <Btn small onClick={save}>Save CSV</Btn>}</span>}>
      <Stats><Stat label="Work miles" value={n0(sum(list))} sub={plural(whole(list).length, "shift")} /><Stat label="At the IRS rate" value={money(Math.round(worth(list)))} sub="About, if your trucks qualify" /><Stat label="Need a reading" value={gaps.length} sub={gaps.length ? "Not counted yet" : "Log is complete"} tone={gaps.length ? "warn" : ""} /></Stats>
      <div style={{ marginTop: 14 }}><Seg label="Truck" value={truck} onChange={setTruck} options={[["all", "All trucks"], ...s.trucks.map((t) => [t.id, t.name])]} /></div>
      <Card className="list c-gap">{list.length ? list.map((t) => { const m = tripMiles(t), st = state(t); return <Row key={t.id} title={`${day(t.at)}, ${s.crewById[t.who].name}`} sub={`${s.truckById[t.truck].name}. ${t.places.length ? t.places.slice(0, 3).join(", ") : "Route still going"}`} right={<>{m != null ? `${m} mi` : ""}{st && <Pill v={st} />}</>} onClick={() => setOpen(t.id)} />; }) : <Empty>No trips yet.</Empty>}</Card></Section>
    <Section title="Before you write it off"><Card><ul className="c-rules"><li>The per-mile rate is {(mileageRate(Date.now()) * 100).toFixed(1).replace(".0", "")}¢ now and 76.5¢ from January 1, 2027.</li><li>You can't use the per-mile rate if you run five or more vehicles at once, or took a Section 179 deduction on the truck.{fleet >= 5 ? " You have five or more company trucks." : ""} Then you deduct actual costs, and this log shows how much of the truck was for work.</li><li>Whoever owns the truck takes the deduction. Employees can't write off their own miles, but contractors can.</li><li>Driving from home to the shop is commuting, so take the first reading at the shop.</li></ul><p className="c-dim" style={{ marginTop: 10 }}>From IRS Publication 463 and Notice 2027-02. Have your accountant pick the method.</p></Card></Section>
    {open && <TripSheet key={open} t={s.trips.find((x) => x.id === open)} onClose={() => setOpen(null)} />}</div>;
}
function TripSheet({ t, onClose }) {
  const s = useCrm(), ui = useUi(), [fix, setFix] = useState(false), [a, setA] = useState(String(t.odoStart ?? "")), [b, setB] = useState(String(t.odoEnd ?? "")), [p, setP] = useState(String(t.personal || "")), [why, setWhy] = useState(""), m = tripMiles(t), ok = a && b && Number(b) >= Number(a) && Number(p || 0) <= Number(b) - Number(a) && why.trim();
  const In = (l, v, set) => <label className="o-label">{l}<input className="o-in" inputMode="numeric" value={v} onChange={(e) => set(e.target.value.replace(/\D/g, "").slice(0, 7))} /></label>;
  return <Sheet title={`${day(t.at)}, ${first(s.crewById[t.who])}`} sub={s.truckById[t.truck].name} onClose={onClose}>
    {tripOdd(t) && <p className="o-warn">The odometer says {m} miles, but the route was about {t.est}. Make sure the readings are right.</p>}
    <Card><Facts rows={[["Time", `${time(t.at)} to ${t.end ? time(t.end) : "now"}`], ["Purpose", t.purpose], ["Went to", t.places.join(", ") || "Route still going"], ["Odometer", `${t.odoStart != null ? n0(t.odoStart) : "missing"} to ${t.odoEnd != null ? n0(t.odoEnd) : t.end ? "missing" : "not yet"}`], t.personal > 0 && ["Personal", `${t.personal} mi`], ["Work miles", m != null ? m : "Not counted yet"]]} /></Card>
    {t.photos.length > 0 && <div className="c-pair">{t.photos.map((x) => <img key={x.url} src={x.url} alt="Odometer" />)}</div>}
    {t.fixes.map((f) => <p className="c-dim" key={f.at} style={{ marginTop: 10 }}>Changed {day(f.at)}. Was {f.was}. {f.why}</p>)}
    {t.end && !fix && <div className="o-actions"><Btn icon="edit" onClick={() => setFix(true)}>Fix the readings</Btn></div>}
    {fix && <><div className="o-dates">{In("Start", a, setA)}{In("End", b, setB)}</div>{In("Personal miles", p, setP)}<label className="o-label">Why are you changing it?<input className="o-in" value={why} onChange={(e) => setWhy(e.target.value)} placeholder="Read it off the dash the next morning" /></label><p className="c-dim" style={{ marginTop: 8 }}>The old reading stays on the log.</p><div className="o-actions"><Btn kind="main" disabled={!ok} onClick={() => { s.dispatch({ type: "tripfix", id: t.id, patch: { odoStart: Number(a), odoEnd: Number(b), personal: Number(p) || 0 }, why: why.trim() }); setFix(false); ui.say("Saved."); }}>Save</Btn></div></>}</Sheet>;
}
