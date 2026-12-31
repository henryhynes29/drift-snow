// The owner's tax board: one calendar year, counted by when money actually moved (Duluth time).
// Money in, refunds and Stripe's fees come from Stripe itself, to the penny. Driver pay comes from
// the payouts the owner marked as sent, plus any Stripe transfers. Expenses are typed in by the owner.
import { admin, stripe, HttpError, crewsReady, payeeOf } from "./_lib.js";

const num = (v) => Number(v || 0), r2 = (v) => Math.round((v + Number.EPSILON) * 100) / 100;
const ymd = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Chicago", year: "numeric", month: "2-digit", day: "2-digit" });
const dayOf = (t) => ymd.format(new Date(t));
const FIRST_YEAR = 2026;                       // DRIFT's first season
export const CATEGORIES = ["Ads", "Software", "Insurance", "Fuel", "Equipment", "Legal and fees", "Other"];
const noTable = (e) => ["42P01", "PGRST205"].includes(e?.code);

async function rows(table, select, build) {
  const out = [];
  for (let from = 0; from < 100000; from += 1000) {
    const { data, error } = await build(admin.from(table).select(select)).order("id").range(from, from + 999);
    if (error) { const e = new HttpError(500, error.message); e.code = error.code; throw e; }
    out.push(...(data || []));
    if (!data || data.length < 1000) break;
  }
  return out;
}

// Everything that moved in the Stripe account that year.
async function fromStripe(start, end) {
  if (!stripe) return null;
  const list = [];
  for await (const t of stripe.balanceTransactions.list({ created: { gte: start / 1000, lt: end / 1000 }, limit: 100 })) {
    if (t.currency === "usd") list.push(t);
    if (list.length >= 20000) throw new Error("Too many Stripe transactions to add up");
  }
  return list;
}

export async function taxYear({ year } = {}) {
  const thisYear = Number(dayOf(Date.now()).slice(0, 4)), y = Number(year) || thisYear;
  if (!Number.isInteger(y) || y < FIRST_YEAR || y > thisYear) throw new HttpError(400, "Pick a different year");
  const start = Date.UTC(y, 0, 1, 6), end = Date.UTC(y + 1, 0, 1, 6);   // midnight Jan 1 in Duluth is always 6:00 UTC
  const inYear = (t) => { const x = t ? new Date(t).getTime() : NaN; return x >= start && x < end; };
  const isoStart = new Date(start).toISOString(), isoEnd = new Date(end).toISOString();

  const crews = await crewsReady();   // crew jobs count as paid to the company
  let expensesReady = true, stripeError = null;
  const [jobs, payouts, people, expenses, txns] = await Promise.all([
    rows("jobs", "id, driver_id, status, price, tip, driver_pay, refunded_amount, refunded_at, payment_status, payout_status, payout_hold_reason, completed_at, created_at, transfer_id, tip_transfer_id" + (crews ? ", payee_id" : ""), (q) => q),
    rows("manual_payouts", "*", (q) => q.gte("marked_paid_at", isoStart).lt("marked_paid_at", isoEnd)),
    rows("profiles", "id, name, email", (q) => q.eq("is_driver", true)),
    rows("business_expenses", "id, spent_on, amount, category, note", (q) => q.gte("spent_on", `${y}-01-01`).lte("spent_on", `${y}-12-31`))
      .catch((e) => { if (!noTable(e)) throw e; expensesReady = false; return []; }),
    fromStripe(start, end).catch((e) => { stripeError = e.message; return null; }),
  ]);

  const blank = () => ({ collected: 0, refunds: 0, stripeFees: 0, driverPaid: 0, expenses: 0 });
  const months = Array.from({ length: 12 }, blank), put = (t, k, v) => { months[Number(dayOf(t).slice(5, 7)) - 1][k] += v; };
  const drivers = {}, name = (id) => { const p = people.find((x) => x.id === id); return p ? p.name || p.email : null; };
  const payDriver = (id, label, amount, at) => {
    const d = (drivers[id || label] ||= { id: id || null, name: label, total: 0, payments: 0, lastAt: null });
    d.total += amount; if (amount > 0) d.payments += 1; if (!d.lastAt || at > d.lastAt) d.lastAt = at;
    put(at, "driverPaid", amount);
  };

  // What the job records say customers paid. Used if Stripe can't be reached, and to double-check it if it can.
  const paid = jobs.filter((j) => ["captured", "refunded"].includes(j.payment_status) && inYear(j.completed_at || j.created_at));
  const recorded = paid.reduce((s, j) => s + num(j.price) + num(j.tip), 0);
  let other = 0;
  if (txns) {
    for (const t of txns) {
      const at = new Date(t.created * 1000).toISOString(), amt = t.amount / 100, kind = t.reporting_category;
      if (t.fee) put(at, "stripeFees", t.fee / 100);
      if (kind === "charge") put(at, "collected", amt);
      else if (["refund", "partial_capture_reversal", "charge_failure", "refund_failure", "dispute", "dispute_reversal"].includes(kind)) put(at, "refunds", -amt);
      else if (["fee", "network_cost", "tax"].includes(kind)) put(at, "stripeFees", -amt);
      else if (["transfer", "transfer_reversal"].includes(kind)) {
        const src = typeof t.source === "string" ? t.source : t.source?.id;
        const j = jobs.find((x) => src && (x.transfer_id === src || x.tip_transfer_id === src));
        payDriver(payeeOf(j), name(payeeOf(j)) || "Sent through Stripe", -amt, at);
      } else if (!["payout", "payout_reversal"].includes(kind)) other += amt;   // money moving to your bank isn't income or a cost
    }
  } else {
    const fee = (d) => (d > 0 ? d * 0.029 + 0.3 : 0);
    for (const j of paid) { const at = j.completed_at || j.created_at; put(at, "collected", num(j.price) + num(j.tip)); put(at, "stripeFees", fee(num(j.price)) + fee(num(j.tip))); }
    for (const j of jobs) {
      if (num(j.refunded_amount) > 0) { const at = j.refunded_at || j.completed_at || j.created_at; if (inYear(at)) put(at, "refunds", num(j.refunded_amount)); }
      if (j.transfer_id && inYear(j.completed_at)) payDriver(payeeOf(j), name(payeeOf(j)) || "Sent through Stripe", num(j.driver_pay) + (j.tip_transfer_id ? num(j.tip) : 0), j.completed_at);
    }
  }
  for (const p of payouts) payDriver(p.driver_id, name(p.driver_id) || p.driver_name || "Deleted driver", num(p.amount), new Date(p.marked_paid_at).toISOString());
  for (const e of expenses) months[Number(String(e.spent_on).slice(5, 7)) - 1].expenses += num(e.amount);

  const profit = (m) => m.collected - m.refunds - m.stripeFees - m.driverPaid - m.expenses;
  const clean = (m) => Object.fromEntries([...Object.entries(m), ["profit", profit(m)]].map(([k, v]) => [k, r2(v)]));
  const total = months.reduce((s, m) => { for (const k of Object.keys(s)) s[k] += m[k]; return s; }, blank());
  // Earned by drivers but not sent yet (same rule as the Money page, tips that came in late included).
  const owed = jobs.filter((j) => j.status === "completed" && payeeOf(j)).reduce((s, j) => s + (["owed", "held"].includes(j.payout_status) ? num(j.driver_pay) + num(j.tip)
    : j.payout_status === "paid" && j.payout_hold_reason === "late tip" ? num(j.tip) : 0), 0);

  return {
    year: y, years: Array.from({ length: thisYear - FIRST_YEAR + 1 }, (_, i) => thisYear - i), current: y === thisYear,
    source: txns ? "stripe" : "estimate", stripeError, total: clean(total), other: r2(other),
    recorded: r2(recorded), owedNow: r2(owed),
    months: months.map((m, i) => ({ month: i + 1, ...clean(m) })),
    drivers: Object.values(drivers).map((d) => ({ ...d, total: r2(d.total) })).filter((d) => d.total).sort((a, b) => b.total - a.total),
    payouts: payouts.map((p) => ({ at: dayOf(p.marked_paid_at), driver: name(p.driver_id) || p.driver_name || "Deleted driver", amount: num(p.amount), method: p.method })),
    expensesReady, categories: CATEGORIES,
    expenses: expenses.map((e) => ({ ...e, amount: num(e.amount) })).sort((a, b) => (a.spent_on < b.spent_on ? 1 : -1)),
  };
}

export async function addExpense({ spentOn, amount, category, note } = {}, user) {
  const a = r2(Number(amount)), d = String(spentOn || "");
  if (!(a > 0) || a > 1e6) throw new HttpError(400, "Type the amount you spent");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(d) || Number.isNaN(Date.parse(d)) || new Date(d).toISOString().slice(0, 10) !== d) throw new HttpError(400, "Pick a real date");
  if (d > dayOf(Date.now())) throw new HttpError(400, "That date hasn't happened yet");
  if (Number(d.slice(0, 4)) < FIRST_YEAR) throw new HttpError(400, `The board starts in ${FIRST_YEAR}`);
  if (!CATEGORIES.includes(category)) throw new HttpError(400, "Pick a type");
  const { error } = await admin.from("business_expenses").insert({ spent_on: d, amount: a, category, note: String(note || "").trim().slice(0, 200) || null, created_by: user?.id || null });
  if (error) throw noTable(error) ? new HttpError(409, "Run supabase/tax-board.sql in Supabase first") : new HttpError(500, error.message);
  return { ok: true };
}
export async function removeExpense({ id } = {}) {
  if (!/^[0-9a-f-]{36}$/i.test(String(id || ""))) throw new HttpError(400, "Missing expense");
  const { error } = await admin.from("business_expenses").delete().eq("id", id);
  if (error) throw new HttpError(500, error.message);
  return { ok: true };
}
