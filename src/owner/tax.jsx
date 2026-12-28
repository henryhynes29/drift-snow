// Tax board: what came in, what went out and what's left, for one calendar year.
import React, { useState } from "react";
import { api, money, plural, useLoad, useUi, Btn, Seg, Section, Card, Facts, Pill, Empty, Loaded } from "./core.jsx";
import { todayCT } from "./analytics.jsx";

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const cash = (v) => `${v < 0 ? "-" : ""}$${Math.abs(Number(v || 0)).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const less = (v) => (v ? cash(-v) : cash(0));
const shortDay = (d) => new Date(`${d}T12:00:00`).toLocaleDateString("en-US", { month: "short", day: "numeric" });
const FORM_AT = 2000;   // 1099-NEC starts here for 2026 payments; it moves with inflation from 2027
const RATE_KEY = "drift.owner.taxrate";
const savedRate = () => { try { const r = localStorage.getItem(RATE_KEY); return ["20", "25", "30", "35"].includes(r) ? r : "30"; } catch { return "30"; } };

// ---------- one file for the accountant ----------
function toCsv(d) {
  // A leading = + - @ in typed text could run as a formula in Excel, so it gets a quote mark in front.
  const cell = (v) => { let s = String(v ?? ""); if (typeof v === "string" && /^[=+\-@\t\r]/.test(s) && !/^-?\d+(\.\d+)?$/.test(s)) s = `'${s}`; return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  const t = d.total, n = (v) => Number(v).toFixed(2), L = [];
  L.push([`DRIFT ${d.year} money summary`], [`Made ${todayCT()}`, d.source === "stripe" ? "Money in, refunds and fees are from Stripe" : "Stripe fees are ESTIMATED"], []);
  L.push(["Customers paid (tips included)", n(t.collected)], ["Refunds and disputes", n(t.refunds)], ["Paid to drivers", n(t.driverPaid)], ["Stripe fees", n(t.stripeFees)], ["Other expenses", n(t.expenses)], ["Profit", n(t.profit)]);
  if (d.current) L.push(["Owed to drivers, not sent yet", n(d.owedNow)]);
  L.push([], ["Month", "Customers paid", "Refunds", "Paid to drivers", "Stripe fees", "Expenses", "Profit"], ...d.months.map((m) => [MONTHS[m.month - 1], n(m.collected), n(m.refunds), n(m.driverPaid), n(m.stripeFees), n(m.expenses), n(m.profit)]));
  L.push([], ["Driver", "Total paid", "Payments"], ...d.drivers.map((x) => [x.name, n(x.total), x.payments]));
  L.push([], ["Payout date", "Driver", "Amount", "Sent by"], ...d.payouts.map((p) => [p.at, p.driver, n(p.amount), p.method || ""]));
  L.push([], ["Expense date", "Type", "Amount", "Note"], ...d.expenses.map((e) => [e.spent_on, e.category, n(e.amount), e.note || ""]));
  return "\uFEFF" + L.map((r) => r.map(cell).join(",")).join("\r\n");
}
async function download(d, ui) {
  const file = new File([toCsv(d)], `DRIFT-taxes-${d.year}.csv`, { type: "text/csv" });
  // Home Screen apps on iPhone can't save a download, but they can share a file.
  if (window.matchMedia?.("(display-mode: standalone)").matches && navigator.canShare?.({ files: [file] })) {
    try { await navigator.share({ files: [file] }); } catch (e) { if (e.name !== "AbortError") ui.say("Couldn't share the file. Try again.", true); }
    return;
  }
  const url = URL.createObjectURL(file), a = document.createElement("a");
  a.href = url; a.download = file.name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 5000);
}

function Expenses({ d, reload }) {
  const ui = useUi(), today = todayCT(), blank = { spentOn: d.current ? today : `${d.year}-12-31`, amount: "", category: d.categories[0], note: "" };
  const [f, setF] = useState(blank), [busy, setBusy] = useState(false), set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  if (!d.expensesReady) return <Card><b>One setup step left</b><p style={{ marginTop: 6, color: "var(--mid)" }}>Run supabase/tax-board.sql in Supabase to add expenses here. Everything else on this page already works.</p></Card>;
  const add = async () => {
    setBusy(true);
    try { await api("add-expense", { ...f, amount: String(f.amount).replace(/[$,\s]/g, "") }); setF({ ...blank, category: f.category }); ui.say("Expense added."); await reload(); }
    catch (e) { ui.say(e.message, true); }
    setBusy(false);
  };
  const remove = async (e) => {
    if (!(await ui.confirm({ title: "Remove this expense?", body: `${e.category}, ${cash(e.amount)} on ${shortDay(e.spent_on)}`, yes: "Remove", danger: true }))) return;
    try { await api("remove-expense", { id: e.id }); await reload(); } catch (x) { ui.say(x.message, true); }
  };
  return <>
    <Card><div className="o-dates">
      <label className="o-label" style={{ marginTop: 0 }}>Amount<input className="o-in" inputMode="decimal" placeholder="$0.00" value={f.amount} onChange={set("amount")} /></label>
      <label className="o-label" style={{ marginTop: 0 }}>Date<input className="o-in" type="date" min={`${d.year}-01-01`} max={d.current ? today : `${d.year}-12-31`} value={f.spentOn} onChange={set("spentOn")} /></label></div>
      <label className="o-label">Type<select className="o-in" value={f.category} onChange={set("category")}>{d.categories.map((c) => <option key={c}>{c}</option>)}</select></label>
      <label className="o-label">What was it for?<input className="o-in" maxLength={200} placeholder="Facebook ads, December storm" value={f.note} onChange={set("note")} /></label>
      <div className="o-actions"><Btn kind="main" busy={busy} disabled={!String(f.amount).trim()} onClick={add}>Add expense</Btn></div></Card>
    <Card className="list gap">{d.expenses.length ? d.expenses.map((e) => <div className="o-row" key={e.id}><span className="o-main"><b>{e.category}</b><small>{shortDay(e.spent_on)}{e.note ? ` · ${e.note}` : ""}</small></span>
      <span className="o-right">{cash(e.amount)}</span><Btn small onClick={() => remove(e)} aria-label={`Remove ${e.category} ${cash(e.amount)}`}>Remove</Btn></div>) : <Empty>No expenses added for {d.year}.</Empty>}</Card>
  </>;
}

function Board({ d, reload }) {
  const ui = useUi(), [rate, setRate] = useState(savedRate), t = d.total, owed = d.current ? d.owedNow : 0;
  const pickRate = (r) => { setRate(r); try { localStorage.setItem(RATE_KEY, r); } catch { /* private mode */ } };
  const off = d.source === "stripe" ? Math.round((t.collected - d.recorded) * 100) / 100 : 0;
  const busyMonths = d.months.filter((m) => m.collected || m.refunds || m.driverPaid || m.stripeFees || m.expenses).reverse();
  return <>
    {d.source !== "stripe" && <p className="o-warn" role="alert">Couldn't reach Stripe, so money in comes from your job records and the fees are estimated.</p>}
    <Card><span className="o-statl">{d.current ? `Profit so far in ${d.year}` : `Profit in ${d.year}`}</span>
      <strong className="o-big" style={{ fontSize: 46, color: t.profit < 0 ? "var(--bad)" : "var(--good)" }}>{cash(t.profit)}</strong>
      <div style={{ marginTop: 12 }}><Facts rows={[["Customers paid you", cash(t.collected)], t.refunds !== 0 && ["Refunds and disputes", less(t.refunds)], ["Paid to drivers", less(t.driverPaid)],
        [d.source === "stripe" ? "Stripe fees" : "Stripe fees (estimated)", less(t.stripeFees)], ["Your expenses", less(t.expenses)], d.other !== 0 && ["Other Stripe activity, not counted", cash(d.other)]]} /></div>
      {owed > 0 && <p style={{ marginTop: 12, paddingTop: 12, borderTop: "1px solid var(--soft)", color: "var(--warn)", fontWeight: 500 }}>You still owe drivers {cash(owed)}. Once that's sent, profit is {cash(t.profit - owed)}.</p>}</Card>
    {Math.abs(off) >= 1 && <p className="o-note" style={{ marginTop: -14 }}>Stripe shows {cash(t.collected)} from customers, and your job records add up to {cash(d.recorded)}. The board uses Stripe's number.</p>}
    <Section title="Set aside for taxes"><Card><strong className="o-big" style={{ marginTop: 0 }}>{cash(Math.max(0, t.profit) * Number(rate) / 100)}</strong>
      <p style={{ margin: "4px 0 12px", color: "var(--mid)" }}>{rate}% of your profit. A rough savings target, not your tax bill.</p>
      <Seg label="Percent to set aside" value={rate} onChange={pickRate} options={["20", "25", "30", "35"].map((r) => [r, `${r}%`])} /></Card></Section>
    <Section title="Paid to drivers" note={`At ${money(FORM_AT)} in a year you usually need the driver's W-9 and send them a 1099.`}><Card className="list">{d.drivers.length ? d.drivers.map((x) => <div className="o-row" key={x.id || x.name}><span className="o-main"><b>{x.name}</b><small>{plural(x.payments, "payment")}</small></span>
      <span className="o-right">{cash(x.total)}{x.total >= FORM_AT && <Pill v={["1099 likely", "warn"]} />}</span></div>) : <Empty>No driver pay marked as sent in {d.year}.</Empty>}</Card></Section>
    <Section title="Month by month"><Card className="list">{busyMonths.length ? busyMonths.map((m) => <div className="o-row" key={m.month}><span className="o-main"><b>{MONTHS[m.month - 1]}</b>
      <small>{cash(m.collected - m.refunds)} in · {cash(m.driverPaid)} to drivers · {cash(m.stripeFees)} fees{m.expenses ? ` · ${cash(m.expenses)} expenses` : ""}</small></span><span className="o-right" style={{ color: m.profit < 0 ? "var(--bad)" : undefined }}>{cash(m.profit)}</span></div>) : <Empty>Nothing yet in {d.year}.</Empty>}</Card></Section>
    <Section title="Your expenses" note="Ads, software, insurance and anything else you spend on DRIFT."><Expenses key={d.year} d={d} reload={reload} /></Section>
    <Section title="For your accountant" note="A spreadsheet with the totals, every month, every payout and every expense."><Btn full onClick={() => download(d, ui)}>Download {d.year} spreadsheet</Btn></Section>
    <p className="o-note">Money counts on the day it moved, so driver pay sent in January lands in the next year. This keeps your numbers together. It isn't tax advice.</p>
  </>;
}

export function TaxPanel() {
  const [year, setYear] = useState(null), r = useLoad("taxes", year ? { year: Number(year) } : null), years = r.data?.years || [];
  const stale = year && r.data && String(r.data.year) !== year;
  return <div className="o-page">{years.length > 1 && <Seg label="Year" value={year || String(r.data.year)} onChange={setYear} options={years.map((y) => [String(y), String(y)])} />}
    {stale && !r.error ? <Loaded r={{ data: null }} what="your tax board" /> : <Loaded r={r} what="your tax board">{(d) => <Board d={d} reload={r.reload} />}</Loaded>}</div>;
}
