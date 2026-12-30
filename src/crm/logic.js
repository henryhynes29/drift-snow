// Plow company CRM: prices, who's due, route order and list import. Plain functions, no screens.

// ---------- plans and prices ----------
export const PLANS = {
  visit: { label: "Per visit", about: "Pay only when we plow", per: "a visit" },
  weekly: { label: "Weekly", about: "Plowed once a week", per: "a visit" },
  biweekly: { label: "Bi-weekly", about: "Plowed every two weeks", per: "a visit" },
  seasonal: { label: "Seasonal", about: "One price for the whole winter", per: "a season" },
};
export const visitPrice = (sqft, s) => Math.max(s.min, Math.round(s.callout + sqft * s.rate));
export const planPrice = (plan, visit, s) => (plan === "seasonal" ? visit * s.seasonVisits : visit);

// ---------- who's due ----------
const DAY = 864e5;
export const daysSince = (t) => (t ? Math.floor((Date.now() - t) / DAY) : 999);
// Why a customer is (or isn't) on tonight's route.
export function dueFor(c, inches, s) {
  if (c.status !== "active") return { due: false, why: "Not active" };
  if (c.plan === "weekly" || c.plan === "biweekly") {
    const every = c.plan === "weekly" ? 7 : 14, d = daysSince(c.last);
    return d >= every ? { due: true, why: c.last ? `${PLANS[c.plan].label}, last plowed ${d} days ago` : `${PLANS[c.plan].label}, first visit` }
      : { due: false, why: `Plowed ${d} day${d === 1 ? "" : "s"} ago` };
  }
  if (!s.useDepth || c.depth == null) return { due: true, why: "Every storm" };
  return inches >= c.depth ? { due: true, why: `Plow at ${c.depth}"` } : { due: false, why: `Waits for ${c.depth}"` };
}

// ---------- routes ----------
// Road miles are estimated as straight-line distance plus 30%. Real drive times come with the server.
export function miles(a, b) {
  const r = Math.PI / 180, x = (b.lng - a.lng) * r * Math.cos(((a.lat + b.lat) / 2) * r), y = (b.lat - a.lat) * r;
  return Math.sqrt(x * x + y * y) * 3959 * 1.3;
}
export const routeMiles = (shop, stops) => stops.reduce((m, s, i) => m + miles(i ? stops[i - 1] : shop, s), 0);
// Start with the closest next stop each time, then keep undoing crossed paths until nothing improves.
export function optimize(shop, stops) {
  const left = [...stops], out = [];
  let at = shop;
  while (left.length) {
    let best = 0;
    for (let i = 1; i < left.length; i++) if (miles(at, left[i]) < miles(at, left[best])) best = i;
    at = left.splice(best, 1)[0]; out.push(at);
  }
  for (let pass = 0, better = true; better && pass < 40; pass++) {
    better = false;
    for (let i = 0; i < out.length - 1; i++) for (let j = i + 1; j < out.length; j++) {
      const a = i ? out[i - 1] : shop, b = out[i], c = out[j], d = out[j + 1];
      const now = miles(a, b) + (d ? miles(c, d) : 0), then = miles(a, c) + (d ? miles(b, d) : 0);
      if (then < now - 1e-6) { out.splice(i, j - i + 1, ...out.slice(i, j + 1).reverse()); better = true; }
    }
  }
  return out;
}
// One sweep around the shop, cut into even pieces, then each truck's piece is put in its best order.
export function splitTrucks(shop, stops, n) {
  if (n < 2) return [optimize(shop, stops)];
  const angle = (s) => Math.atan2(s.lat - shop.lat, (s.lng - shop.lng) * 0.68);
  const around = [...stops].sort((a, b) => angle(a) - angle(b)), size = Math.ceil(around.length / n);
  let best = null;
  for (let turn = 0; turn < size; turn++) {   // where the first cut falls changes the total, so try them all
    const t = [...around.slice(turn), ...around.slice(0, turn)];
    const sets = Array.from({ length: n }, (_, i) => optimize(shop, t.slice(i * size, (i + 1) * size)));
    const total = sets.reduce((m, r) => m + routeMiles(shop, r), 0);
    if (!best || total < best.total) best = { total, sets };
  }
  return best?.sets || Array.from({ length: n }, () => []);
}
export const extraMiles = (from, stop, next) => Math.max(0, miles(from, stop) + (next ? miles(stop, next) - miles(from, next) : 0));

// ---------- automatic check-in ----------
export const meters = (a, b) => (miles(a, b) / 1.3) * 1609.34;
const NEXT_M = 90, OTHER_M = 60, GONE_M = 250, WAIT_MS = 45e3, NEXT_WAIT_MS = 20e3;
// Looks at one GPS reading and says what changed: arrived somewhere, or drove off without finishing.
// The next stop counts once the truck slows down there. Any other stop has to be sat at for a bit, so
// driving past a customer's house doesn't check anyone in.
export function readGps(route, p, near) {
  const here = route.stops.find((x) => x.status === "here");
  if (here) return { away: meters(p, here.c) > GONE_M ? here.id : null, near: null };
  if (p.acc > 100) return { near };
  const todo = route.stops.filter((x) => x.status === "todo"), slow = p.speed != null && p.speed < 3;
  const hit = todo.map((x, i) => ({ x, i, d: meters(p, x.c) })).filter((h) => h.d <= (h.i ? OTHER_M : NEXT_M)).sort((a, b) => a.d - b.d)[0];
  if (!hit) return { near: null };
  const now = near?.id === hit.x.id ? near : { id: hit.x.id, since: p.at }, still = slow || p.speed == null; // some phones never report speed
  if (hit.i === 0 ? slow || (still && p.at - now.since >= NEXT_WAIT_MS) : still && p.at - now.since >= WAIT_MS) return { arrived: hit.x.id, near: null };
  return { near: now };
}

// ---------- mileage ----------
export const tripMiles = (t) => (t.odoStart != null && t.odoEnd != null ? Math.max(0, t.odoEnd - t.odoStart - (t.personal || 0)) : null);
// Odometer and route disagree by a lot: worth a look before it goes in a tax log.
export const tripOdd = (t) => { const m = tripMiles(t); return m != null && t.est != null && Math.abs(m - t.est) > Math.max(12, t.est * 0.6); };

// ---------- hours ----------
export const shiftMins = (s, now = Date.now()) => {
  const off = (s.breaks || []).reduce((m, b) => m + ((b.end || now) - b.start), 0);
  return Math.max(0, Math.round(((s.end || now) - s.start - off) / 60000));
};
export const hm = (m) => `${Math.floor(m / 60)}h ${String(m % 60).padStart(2, "0")}m`;

// ---------- search ----------
const plain = (s) => String(s || "").toLowerCase();
export function matches(c, q) {
  const words = plain(q).trim().split(/\s+/).filter(Boolean);
  if (!words.length) return true;
  const digits = String(q).replace(/\D/g, ""), phone = String(c.phone || "").replace(/\D/g, "");
  if (digits.length >= 3 && /^[\d\s().+-]+$/.test(q.trim()) && phone.includes(digits)) return true;
  const hay = [c.name, c.addr, c.town, c.email, c.phone, c.notes, PLANS[c.plan]?.label, ...(c.hazards || [])].map(plain).join(" ");
  return words.every((w) => hay.includes(w));
}

// ---------- import: read a list in whatever form it's in ----------
const EMAIL = /[\w.+-]+@[\w-]+\.[\w.-]+/;
const PHONE = /(?:\+?1[\s.-]?)?\(?\d{3}\)?[\s.-]?\d{3}[\s.-]?\d{4}\b/;
const PRICE = /\$\s?(\d+(?:\.\d{1,2})?)/;
const STREET = /\b\d{1,6}\s+(?:[NSEW]\.?\s+|North\s+|South\s+|East\s+|West\s+)?(?:[\w'.-]+\s+){1,4}?(?:street|st|avenue|ave|road|rd|drive|dr|lane|ln|boulevard|blvd|way|court|ct|place|pl|terrace|ter|circle|cir|parkway|pkwy|highway|hwy|trail|trl)\b\.?(?:\s+(?:[NSEW]|East|West|North|South)\b)?/i;
const TOWNS = ["Duluth", "Hermantown", "Superior", "Proctor", "Cloquet", "Esko"];
const HEADS = {
  first: /^first/i, last: /^last/i, name: /^(full )?(customer|client|contact)?\s*name$|^customer$|^client$/i, addr: /address|street|property|location/i,
  town: /^(city|town)$/i, phone: /phone|mobile|cell|tel/i, email: /e-?mail/i, price: /price|rate|amount|charge|cost/i, notes: /note|comment|instruction/i,
};
const tidyPhone = (p) => { const d = String(p || "").replace(/\D/g, "").replace(/^1(?=\d{10}$)/, ""); return d.length === 10 ? `(${d.slice(0, 3)}) ${d.slice(3, 6)}-${d.slice(6)}` : String(p || "").trim(); };
const tidy = (s) => String(s || "").replace(/\s+/g, " ").replace(/^[\s,;:|.–—-]+|[\s,;:|–—-]+$/g, "").trim();

export function parseTable(text, sep) {
  const rows = []; let row = [], cell = "", quoted = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quoted) { if (ch === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else quoted = false; } else cell += ch; }
    else if (ch === '"' && !cell) quoted = true;
    else if (ch === sep) { row.push(cell); cell = ""; }
    else if (ch === "\n" || ch === "\r") { if (ch === "\r" && text[i + 1] === "\n") i++; row.push(cell); rows.push(row); row = []; cell = ""; }
    else cell += ch;
  }
  row.push(cell); rows.push(row);
  return rows.map((r) => r.map((c) => c.trim())).filter((r) => r.some(Boolean));
}
function fromLine(line) {
  let rest = line.replace(/^\s*(?:[-*•]|\d{1,3}[.)])\s+/, "");
  const grab = (re) => { const m = re.exec(rest); if (!m) return ""; rest = `${rest.slice(0, m.index)} | ${rest.slice(m.index + m[0].length)}`; return m[1] || m[0]; };
  const email = grab(EMAIL), price = grab(PRICE), phone = grab(PHONE), addr = grab(STREET);
  let town = "";
  for (const t of TOWNS) { const re = new RegExp(`\\b${t}\\b(?:,?\\s*(?:MN|WI|Minnesota|Wisconsin))?(?:\\s+\\d{5})?`, "i"); if (re.test(rest)) { town = t; rest = rest.replace(re, " | "); break; } }
  const bits = rest.split(/[|,;\t]| [–—-] /).map(tidy).filter(Boolean);
  return { name: bits[0] || "", addr: tidy(addr), town, phone, email, price, notes: bits.slice(1).join(", ") };
}
function fromCards(text) {
  return text.split(/BEGIN:VCARD/i).slice(1).map((v) => {
    const get = (k) => (new RegExp(`^(?:item\\d+\\.)?${k}[^:\\n]*:(.*)$`, "im").exec(v)?.[1] || "").trim();
    const a = get("ADR").split(";");
    return { name: get("FN"), addr: tidy(a[2]), town: tidy(a[3]), phone: get("TEL").replace(/^tel:/i, ""), email: get("EMAIL"), price: "", notes: get("NOTE") };
  });
}
export function readList(text, known = []) {
  const src = String(text || "").trim();
  if (!src) return [];
  let list;
  if (/BEGIN:VCARD/i.test(src)) list = fromCards(src);
  else {
    const first = src.split(/\r?\n/)[0], sep = first.includes("\t") ? "\t" : first.includes(";") && !first.includes(",") ? ";" : ",";
    const head = parseTable(first, sep)[0] || [];
    const cols = {};
    head.forEach((h, i) => { const k = Object.keys(HEADS).find((x) => cols[x] == null && HEADS[x].test(h)); if (k) cols[k] = i; });
    if (cols.addr != null && head.length > 1 && !STREET.test(first)) {
      list = parseTable(src, sep).slice(1).map((r) => {
        const at = (k) => (cols[k] == null ? "" : tidy(r[cols[k]]));
        return { name: at("name") || tidy(`${at("first")} ${at("last")}`), addr: at("addr"), town: at("town"), phone: at("phone"), email: at("email"), price: at("price").replace(/[^\d.]/g, ""), notes: at("notes") };
      });
    } else {
      list = src.split(/\r?\n/).filter((l) => l.trim()).map(fromLine);
      const [t] = list; // a title on the first line isn't a customer
      if (list.length > 1 && !t.addr && !t.phone && !t.email && !t.price) list.shift();
    }
  }
  const seen = new Set(known.map((c) => addrKey(c.addr)));
  return list.map((r, i) => {
    let { addr, town } = r;
    const m = TOWNS.find((t) => new RegExp(`,\\s*${t}\\b`, "i").test(addr));
    if (m) { town = town || m; addr = tidy(addr.replace(new RegExp(`,\\s*${m}\\b.*$`, "i"), "")); }
    const out = { ...r, key: `i${i}`, addr, town, phone: tidyPhone(r.phone), price: r.price ? Number(r.price) : "" }, k = addrKey(addr);
    out.dup = !!addr && seen.has(k); out.on = !out.dup;
    if (addr) seen.add(k);
    return out;
  });
}
export const addrKey = (a) => String(a || "").toLowerCase().replace(/[.,]/g, "").replace(/\bstreet\b/g, "st").replace(/\bavenue\b/g, "ave").replace(/\broad\b/g, "rd").replace(/\bdrive\b/g, "dr")
  .replace(/\b(north|south|east|west)\b/g, (w) => w[0]).replace(/\s+/g, " ").trim();
// What still needs a person to look at it.
export const rowFlags = (r) => [!r.addr && ["No address", "bad"], r.dup && ["Already a customer", "warn"], r.addr && !r.town && ["No town, using Duluth", "warn"]].filter(Boolean);
