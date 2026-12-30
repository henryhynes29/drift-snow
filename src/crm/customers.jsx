// Customers: the searchable list, one customer's page, adding one, and importing a whole route.
import React, { useMemo, useRef, useState } from "react";
import Icon from "../Icon.jsx";
import { HAZARD_WORDS } from "./words.js";
import { Btn, Card, Empty, Facts, Pill, Search, Section, Seg, Sheet, money, plural, useUi } from "../owner/core.jsx";
import { useCrm } from "./store.jsx";
import { Lot } from "./map.jsx";
import { InvoiceRows, PhotoPair, date, first, time } from "./pages.jsx";
import { PLANS, matches, planPrice, readList, rowFlags, visitPrice } from "./logic.js";
import { SAMPLE_LIST, SHOP } from "./sample.js";

const STATE = { active: ["Active", "good"], quoted: ["Quote sent", "info"], draft: ["Not sent yet", "warn"], declined: ["Declined", ""], paused: ["Paused", ""] };
const Contact = ({ c, size = 19 }) => <span className="c-tap">
  {c.phone && <a className="o-round" href={`tel:${c.phone.replace(/[^\d+]/g, "")}`} aria-label={`Call ${c.name}`}><Icon name="phone" s={size} /></a>}
  {c.phone && <a className="o-round" href={`sms:${c.phone.replace(/[^\d+]/g, "")}`} aria-label={`Text ${c.name}`}><Icon name="chat" s={size} /></a>}</span>;

export function Customers() {
  const s = useCrm(), [q, setQ] = useState(""), [f, setF] = useState("all"), [sort, setSort] = useState("name"), [add, setAdd] = useState(false);
  const count = (k) => s.customers.filter((c) => c.status === k).length;
  const list = useMemo(() => s.customers.filter((c) => (f === "all" || (f === "owes" ? s.owes[c.id] : f === "quoted" ? ["quoted", "draft", "declined"].includes(c.status) : c.status === f)) && matches(c, q))
    .sort((a, b) => (sort === "owes" ? (s.owes[b.id] || 0) - (s.owes[a.id] || 0) : sort === "price" ? b.price - a.price : 0) || a.name.localeCompare(b.name)), [s.customers, s.owes, q, f, sort]);
  const Th = ({ k, children, num }) => <th className={num ? "num" : ""} aria-sort={sort === k ? (k === "name" ? "ascending" : "descending") : undefined}><button type="button" onClick={() => setSort(k)}>{children}{sort === k && <Icon name="chevrondown" s={13} />}</button></th>;
  return <div className="o-page" style={{ gap: 14 }}>
    <div className="c-bar"><Search value={q} onChange={setQ} placeholder="Name, phone, email, address or note" /><div className="c-two"><Btn icon="download" onClick={() => s.go("import")}>Import</Btn><Btn icon="plus" onClick={() => setAdd(true)}>Add</Btn><Btn kind="main" icon="doc" onClick={() => s.go("newquote")}>New quote</Btn></div></div>
    <Seg label="Show" value={f} onChange={setF} options={[["all", "Everyone", s.customers.length], ["active", "Active", count("active")], ["quoted", "Quotes", count("quoted") + count("draft") + count("declined")], ["owes", "Owes money", Object.keys(s.owes).length], ["paused", "Paused", count("paused")]]} />
    {!list.length ? <Card><Empty>{q ? `Nobody matches "${q}".` : "Nobody here yet."}</Empty></Card> : <>
      <div className="o-card c-tablebox"><table className="c-table"><thead><tr><Th k="name">Customer</Th><th>Phone</th><th>Email</th><th>Plan</th><Th k="price" num>Price</Th><Th k="owes" num>Owes</Th></tr></thead><tbody>{list.map((c) =>
        <tr key={c.id} onClick={(e) => { if (!e.target.closest("a")) s.openCustomer(c.id); }}><td><button type="button" className="c-name">{c.name}</button><small>{c.addr}, {c.town}</small></td><td>{c.phone ? <a href={`tel:${c.phone}`}>{c.phone}</a> : "—"}</td><td>{c.email ? <a href={`mailto:${c.email}`}>{c.email}</a> : "—"}</td>
          <td>{c.status === "active" ? PLANS[c.plan].label : <Pill v={STATE[c.status]} />}</td><td className="num">{money(planPrice(c.plan, c.price, s.settings))}</td><td className="num">{s.owes[c.id] ? <b>{money(s.owes[c.id])}</b> : <span className="c-dim">$0</span>}</td></tr>)}</tbody></table></div>
      <div className="o-card list c-people">{list.map((c) => <div className="o-person" key={c.id}><button type="button" className="c-who" onClick={() => s.openCustomer(c.id)}><b>{c.name}</b><small>{c.addr}, {c.town}</small><small>{c.phone || "No phone"}</small>{c.email && <small>{c.email}</small>}
        <span className="o-pills">{c.status !== "active" ? <Pill v={STATE[c.status]} /> : <Pill>{PLANS[c.plan].label}, {money(planPrice(c.plan, c.price, s.settings))}</Pill>}{s.owes[c.id] && <Pill v={[`Owes ${money(s.owes[c.id])}`, "warn"]} />}</span></button><Contact c={c} /></div>)}</div>
      <p className="c-dim">{plural(list.length, "customer")}{list.length < s.customers.length ? ` of ${s.customers.length}` : ""}</p></>}
    {add && <EditSheet onClose={() => setAdd(false)} />}
  </div>;
}

export function CustomerSheet({ id, onClose }) {
  const s = useCrm(), ui = useUi(), c = s.byId[id], [edit, setEdit] = useState(false);
  if (!c) return null;
  const visits = s.visits.filter((t) => t.customer === id), bills = s.invoices.filter((v) => v.customer === id), upd = (patch, msg) => { s.dispatch({ type: "customer", id, patch }); if (msg) ui.say(msg); };
  if (edit) return <EditSheet c={c} onClose={() => setEdit(false)} />;
  return <Sheet title={c.name} sub={`${c.addr}, ${c.town}`} onClose={onClose}>
    <div className="c-acts">{[["phone", "Call", c.phone && `tel:${c.phone}`], ["chat", "Text", c.phone && `sms:${c.phone}`], ["mail", "Email", c.email && `mailto:${c.email}`], ["map", "Directions", `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(`${c.addr}, ${c.town}`)}&travelmode=driving`]].map(([i, l, h]) =>
      h ? <a key={l} href={h} target={i === "map" ? "_blank" : undefined} rel="noopener noreferrer"><Icon name={i} s={20} />{l}</a> : <span key={l} aria-disabled="true"><Icon name={i} s={20} />{l}</span>)}</div>
    {c.status === "quoted" && <div className="c-quote"><b>Waiting on their answer</b><p>{money(planPrice(c.plan, c.price, s.settings))} {PLANS[c.plan].per}, {PLANS[c.plan].label.toLowerCase()}.</p><div className="o-actions"><Btn icon="mobile" onClick={() => s.go("quote", id)}>What they see</Btn><Btn icon="edit" onClick={() => s.go("newquote", id)}>Change it</Btn></div><p style={{ marginTop: 14 }}>Did they answer you in person?</p><div className="o-actions" style={{ marginTop: 8 }}><Btn onClick={() => upd({ status: "declined" }, "Marked as declined.")}>They said no</Btn><Btn onClick={() => upd({ status: "active", agreed: Date.now() }, `${c.name} is on the customer list.`)}>They said yes</Btn></div></div>}
    {(c.status === "draft" || c.status === "declined") && <div className="c-quote"><b>{c.status === "draft" ? "This quote hasn't been sent" : "They declined"}</b>{c.answer?.why && <p>{c.answer.why}</p>}<div className="o-actions"><Btn kind="main" icon="doc" onClick={() => s.go("newquote", id)}>{c.status === "draft" ? "Finish it" : "Send a new price"}</Btn></div></div>}
    <Card className="c-gap"><Facts rows={[["Phone", c.phone || "—"], ["Email", c.email || "—"], ["Plan", PLANS[c.plan].label], ["Price", `${money(planPrice(c.plan, c.price, s.settings))} ${PLANS[c.plan].per}${c.agreed ? ` (agreed ${date(c.agreed)})` : c.custom ? " (set by you)" : ""}`], ["Plow at", c.plan === "weekly" || c.plan === "biweekly" ? "On schedule" : s.settings.useDepth && c.depth != null ? `${c.depth} inches` : "Every storm"], c.extras?.length > 0 && ["Every visit", c.extras.map((k) => s.settings.addons[k].label).join(", ")], ["Last plowed", c.last ? date(c.last) : "Not yet"], ["Owes", money(s.owes[id])]]} /></Card>
    <h3>Driveway{c.sqft ? `, ${c.sqft.toLocaleString()} sq ft` : ""}</h3>{!c.sqft ? <Card><Empty>Not outlined yet. They can still go on a route at the price you set.</Empty><Btn icon="edit" onClick={() => s.go("newquote", id)}>Outline the driveway</Btn></Card> : c.mapImg ? <img className="o-img" src={c.mapImg} alt={`Driveway at ${c.addr}`} /> : <Lot shape={c.shape} outline={c.outline || true} hazards={c.hazards} label={`Driveway at ${c.addr}`} />}
    {c.hazards.length > 0 && <ol className="c-haz">{c.hazards.map((h) => <li key={h}>{h}</li>)}</ol>}
    {c.notes && <><h3>Notes for the driver</h3><Card>{c.notes}</Card></>}
    {c.driverNotes?.length > 0 && <><h3>From your drivers</h3><Card className="list">{c.driverNotes.map((o) => <div className="o-person" key={o.id}><div><b>{o.text}</b><small>{first(s.crewById[o.who])}, {date(o.at)}</small></div></div>)}</Card></>}
    {visits.length > 0 && <><h3>Visits this season</h3>{visits.map((t) => <Card key={t.id} className="c-visit"><b>{date(t.at)}, {time(t.at)}</b><p className="c-dim">{s.crewById[t.who].name}, {t.mins} min{t.extras?.length ? `, ${t.extras.map((k) => s.settings.addons[k].label.toLowerCase()).join(" and ")}` : ""}</p><PhotoPair photos={t.photos} /></Card>)}</>}
    <h3>Invoices</h3><Card className="list">{bills.length ? <InvoiceRows list={bills} showName={false} /> : <Empty>None yet.</Empty>}</Card>
    <div className="o-actions"><Btn icon="edit" onClick={() => setEdit(true)}>Edit</Btn>{c.status === "active" ? <Btn onClick={() => upd({ status: "paused" }, "Paused. They won't go on a route.")}>Pause</Btn> : c.status === "paused" && <Btn onClick={() => upd({ status: "active" }, "Active again.")}>Make active</Btn>}</div>
  </Sheet>;
}

function EditSheet({ c, onClose }) {
  const s = useCrm(), ui = useUi();
  const [v, setV] = useState(() => (c ? { extras: [], ...c, depth: c.depth ?? "" } : { name: "", addr: "", town: "Duluth", phone: "", email: "", sqft: "", price: "", plan: "visit", depth: 2, notes: "", hazards: [], extras: [] }));
  const set = (k) => (e) => setV({ ...v, [k]: e.target.value }), auto = visitPrice(Number(v.sqft) || 0, s.settings);
  const typed = v.price !== "" && Number(v.price) !== auto, ok = v.name.trim() && v.addr.trim();
  const save = () => {
    const out = { name: v.name.trim(), addr: v.addr.trim(), town: v.town, phone: v.phone.trim(), email: v.email.trim(), sqft: Number(v.sqft) || 0, price: v.price === "" ? auto : Number(v.price), custom: typed, plan: v.plan, depth: v.depth === "" ? null : Number(v.depth), notes: v.notes.trim(), hazards: v.hazards, extras: v.extras };
    if (c) s.dispatch({ type: "customer", id: c.id, patch: out });
    else s.dispatch({ type: "add", list: [{ ...out, id: `n${Date.now()}`, status: "active", last: null, shape: 0, ...spot(s.customers.length) }] });
    ui.say(c ? "Saved." : `${out.name} is on your list.`); onClose();
  };
  const F = (k, label, p = {}) => <label className="o-label">{label}<input className="o-in" value={v[k]} onChange={set(k)} {...p} /></label>;
  return <Sheet title={c ? "Edit customer" : "Add a customer"} onClose={onClose}>
    {F("name", "Name", { autoComplete: "off" })}{F("addr", "Address", { autoComplete: "off" })}
    <label className="o-label">Town<select className="o-in" value={v.town} onChange={set("town")}>{["Duluth", "Hermantown", "Superior", "Proctor", "Cloquet", "Esko"].map((t) => <option key={t}>{t}</option>)}</select></label>
    <div className="o-dates">{F("phone", "Phone", { type: "tel" })}{F("email", "Email", { type: "email" })}</div>
    <span className="o-label" id="c-plan">Plan</span><div className="o-choices" role="group" aria-labelledby="c-plan" style={{ marginTop: 5 }}>{Object.entries(PLANS).map(([k, p]) => <button type="button" key={k} aria-pressed={v.plan === k} onClick={() => setV({ ...v, plan: k })}>{p.label}</button>)}</div>
    <div className="o-dates">{F("sqft", "Driveway, sq ft", { type: "number", inputMode: "numeric" })}{F("price", "Price a visit", { type: "number", inputMode: "decimal", placeholder: String(auto) })}</div>
    {typed && <p className="c-dim" style={{ marginTop: 8 }}>Your prices would make this {money(auto)}. Yours is kept.</p>}
    {s.settings.useDepth && F("depth", "Plow at how many inches? Leave empty for every storm", { type: "number", inputMode: "numeric" })}
    <span className="o-label" id="c-ex">Do every visit</span><div className="o-seg c-wrap" role="group" aria-labelledby="c-ex" style={{ marginTop: 5 }}>{Object.entries(s.settings.addons).filter(([, a]) => a.on).map(([k, a]) => <button type="button" key={k} aria-pressed={v.extras.includes(k)} onClick={() => setV({ ...v, extras: v.extras.includes(k) ? v.extras.filter((y) => y !== k) : [...v.extras, k] })}>{a.label}, {money(a.price)}</button>)}</div>
    <span className="o-label" id="c-hz">Hazards</span><div className="o-seg c-wrap" role="group" aria-labelledby="c-hz" style={{ marginTop: 5 }}>{HAZARD_WORDS.map((h) => <button type="button" key={h} aria-pressed={v.hazards.includes(h)} onClick={() => setV({ ...v, hazards: v.hazards.includes(h) ? v.hazards.filter((x) => x !== h) : [...v.hazards, h] })}>{h}</button>)}</div>
    <label className="o-label">Notes for the driver<textarea className="o-in" rows={3} value={v.notes} onChange={set("notes")} /></label>
    <div className="o-actions"><Btn onClick={onClose}>Cancel</Btn><Btn kind="main" disabled={!ok} onClick={save}>{c ? "Save" : "Add customer"}</Btn></div></Sheet>;
}
// A rough spot near the shop until the map looks up the address (see locate in store.jsx).
const spot = (n) => ({ approx: true, lat: SHOP.lat + 0.004 * Math.sin(n * 2.4) + 0.006, lng: SHOP.lng + 0.012 * Math.cos(n * 2.4) + 0.012 });

// ---------- import ----------
export function ImportPage() {
  const s = useCrm(), ui = useUi(), file = useRef(null), [text, setText] = useState(""), [rows, setRows] = useState(null), [err, setErr] = useState("");
  const read = (t) => { const r = readList(t, s.customers); setErr(r.length ? "" : "We couldn't find anyone in that."); setRows(r.length ? r : null); if (r.length) window.scrollTo(0, 0); };
  const pick = async (e) => {
    const f = e.target.files?.[0]; e.target.value = ""; if (!f) return;
    if (/\.(csv|tsv|txt|vcf)$/i.test(f.name) || /^text\//.test(f.type)) { const t = await f.text(); setText(t); read(t); }
    else setErr(/^image\//.test(f.type) ? "Reading photos comes with the server step. On an iPhone you can press and hold the words in a photo, copy them, and paste them here today." : "Excel, Word and PDF files come with the server step. For now, copy the rows and paste them here.");
  };
  const edit = (k, patch) => setRows(rows.map((r) => (r.key === k ? { ...r, ...patch } : r)));
  const going = (rows || []).filter((r) => r.on && r.addr);
  const save = () => {
    s.dispatch({ type: "add", list: going.map((r, i) => ({ id: `m${Date.now()}${i}`, name: r.name || r.addr, addr: r.addr, town: r.town || "Duluth", phone: r.phone, email: r.email, sqft: 0, price: r.price || s.settings.min, custom: !!r.price, plan: "visit", depth: 2, notes: r.notes, hazards: [], status: "active", last: null, shape: i % 3, ...spot(s.customers.length + i) })) });
    ui.say(`${plural(going.length, "customer")} added.`); s.go("customers");
  };
  if (rows) return <div className="o-page"><Section title={`We found ${rows.length}`} note="Check these before anything is added. Nobody gets an email or text from this." right={<span className="c-two"><Btn small onClick={() => setRows(null)}>Start over</Btn><Btn small kind="main" disabled={!going.length} onClick={save}>Add {going.length}</Btn></span>}>
    <div className="c-stack">{rows.map((r) => { const flags = rowFlags(r); return <Card key={r.key} className={`c-found${r.on && r.addr ? "" : " off"}`}>
      <div className="c-foundtop"><label className="o-check" style={{ margin: 0 }}><input type="checkbox" checked={r.on && !!r.addr} disabled={!r.addr} onChange={(e) => edit(r.key, { on: e.target.checked })} aria-label={`Import ${r.name || r.addr || "this row"}`} /></label><span className="o-pills">{flags.length ? flags.map((x) => <Pill key={x[0]} v={x} />) : <Pill v={["Ready", "good"]} />}</span></div>
      <div className="c-fields">{[["name", "Name"], ["addr", "Address"], ["town", "Town", "Duluth"], ["phone", "Phone"], ["email", "Email"], ["price", "Price a visit", String(s.settings.min)], ["notes", "Notes"]].map(([k, l, p]) => <label key={k} className={`c-f-${k}`}>{l}<input className="o-in" value={r[k]} placeholder={p} inputMode={k === "price" ? "decimal" : undefined} onChange={(e) => edit(r.key, k === "addr" && !r.addr ? { addr: e.target.value, on: true } : { [k]: k === "price" ? e.target.value.replace(/[^\d.]/g, "") && Number(e.target.value.replace(/[^\d.]/g, "")) : e.target.value })} /></label>)}</div></Card>; })}</div></Section>
    <Btn full kind="main" disabled={!going.length} onClick={save}>Add {plural(going.length, "customer")}</Btn></div>;
  return <div className="o-page"><Section title="Bring your route over" note="Paste it however you have it: a spreadsheet, a text message, notes from your phone. We'll sort out the names, addresses, phones and prices."><Card>
    <textarea className="o-in" rows={9} aria-label="Paste your route" value={text} onChange={(e) => setText(e.target.value)} placeholder={"Marlene 2100 E 4th St $52 218-555-0110\nPete, 2400 E 5th St, Duluth, $49"} />
    {err && <p className="o-warn" role="alert" style={{ margin: "10px 0 0" }}>{err}</p>}
    <div className="o-actions"><Btn kind="main" disabled={!text.trim()} onClick={() => read(text)}>Read my list</Btn><Btn icon="doc" onClick={() => file.current.click()}>Choose a file</Btn></div>
    <input ref={file} type="file" hidden accept=".csv,.tsv,.txt,.vcf,.xlsx,.xls,.pdf,.docx,image/*" onChange={pick} /></Card></Section>
    <button type="button" className="o-pick" onClick={() => { setText(SAMPLE_LIST); read(SAMPLE_LIST); }}><Icon name="receipt" s={20} /><span><b>Try a messy sample list</b><small>Five customers typed five different ways</small></span><Icon name="chevronright" s={17} /></button></div>;
}
