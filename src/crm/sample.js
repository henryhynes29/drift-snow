// The made-up company the screens run on until the real database is connected.
// Every person, phone number and email here is invented (555-01xx numbers and example.com never reach anyone).
import { visitPrice } from "./logic.js";

export const SETTINGS = {
  company: "Sample Plow Co.", callout: 20, rate: 0.045, min: 45, seasonVisits: 12,
  plans: { visit: true, weekly: true, biweekly: true, seasonal: true }, useDepth: true, autoInvoice: true, driftJobs: true,
};
export const SHOP = { lat: 46.8172, lng: -92.1312 };
export const CREW = [
  { id: "sam", name: "Sam Rivers", role: "Employee", rate: 26, phone: "(218) 555-0181", truck: "F-250, V-plow" },
  { id: "dana", name: "Dana Kowal", role: "Employee", rate: 26, phone: "(218) 555-0182", truck: "Silverado, straight blade" },
  { id: "chris", name: "Chris Lund", role: "Contractor", rate: 34, phone: "(218) 555-0183", truck: "Own truck" },
];

const D = 864e5, ago = (n) => Date.now() - n * D;
// name, address, town, lat, lng, sq ft, plan, plow at (inches), last plowed (days ago), hazards, notes, status
const ROWS = [
  ["Marlene Voss", "118 Sample Hill Rd", "Duluth", 46.8236, -92.1098, 720, "visit", 2, 5, ["Curb / edge"], "Gate code is on the garage. Park on the street."],
  ["Pete Aldrin", "204 Sample Hill Rd", "Duluth", 46.8249, -92.1071, 640, "visit", 2, 5, [], ""],
  ["Joyce Tamminen", "31 Example Ct", "Duluth", 46.8301, -92.0962, 980, "seasonal", 2, 5, ["Well cap", "Garden / landscaping"], "Please don't pile on the east side."],
  ["Ray Costa", "77 Example Ct", "Duluth", 46.8313, -92.0931, 560, "weekly", null, 8, [], ""],
  ["Lindqvist family", "412 Test Pine Ln", "Duluth", 46.8412, -92.0815, 1240, "seasonal", 2, 5, ["Septic area"], "Long driveway. Watch the ditch on the left."],
  ["Nora Whitfield", "426 Test Pine Ln", "Duluth", 46.8421, -92.0798, 690, "visit", 4, 12, [], ""],
  ["Gus Halvorson", "530 Test Pine Ln", "Duluth", 46.8447, -92.0761, 810, "visit", 2, 5, ["Post / mailbox"], "Mailbox leans into the drive."],
  ["Tina Marsh", "15 Mockup Ave", "Duluth", 46.8356, -92.0688, 600, "biweekly", null, 15, [], ""],
  ["Owen Baptiste", "62 Mockup Ave", "Duluth", 46.8338, -92.0652, 730, "visit", 2, 5, ["Raised concrete / ledge"], "Ledge at the garage door is about 2 inches."],
  ["Helen Strand", "90 Mockup Ave", "Duluth", 46.8322, -92.0619, 520, "visit", 2, 5, [], "Text before you come. She works nights."],
  ["Dale Ferris", "1201 Demo Shore Dr", "Duluth", 46.8386, -92.0204, 1050, "seasonal", 2, 5, ["Drain / grate"], ""],
  ["Priya Raman", "1244 Demo Shore Dr", "Duluth", 46.8401, -92.0151, 660, "visit", 6, 12, [], ""],
  ["Bill Nyquist", "1310 Demo Shore Dr", "Duluth", 46.8419, -92.0098, 700, "weekly", null, 3, [], ""],
  ["Carol Eastman", "1366 Demo Shore Dr", "Duluth", 46.8431, -92.0057, 640, "visit", 2, 5, [], ""],
  ["Marcus Bell", "508 Placeholder St", "Duluth", 46.8217, -92.0526, 880, "visit", 2, 5, ["Curb / edge", "Garden / landscaping"], "Brick edge both sides."],
  ["Anne Sorvari", "544 Placeholder St", "Duluth", 46.8229, -92.0493, 610, "visit", 2, 5, [], ""],
  ["Jim Okafor", "3 Fictional Way", "Duluth", 46.7789, -92.1472, 750, "visit", 2, 5, [], "Two cars. Usually moved by 6."],
  ["Sheila Dunn", "19 Fictional Way", "Duluth", 46.7776, -92.1503, 680, "biweekly", null, 6, [], ""],
  ["Kurt Hansen", "48 Fictional Way", "Duluth", 46.7758, -92.1541, 930, "seasonal", 2, 5, ["Post / mailbox"], ""],
  ["Beth Laine", "2200 Pretend Rd", "Hermantown", 46.8079, -92.1836, 1480, "visit", 2, 5, ["Septic area", "Well cap"], "Septic is flagged with orange stakes."],
  ["Tom Rask", "2314 Pretend Rd", "Hermantown", 46.8094, -92.1897, 1320, "seasonal", 4, 5, [], ""],
  ["Denise Holm", "2390 Pretend Rd", "Hermantown", 46.8112, -92.1941, 1100, "visit", 2, 5, [], ""],
  ["Vic Moreau", "71 Made Up Ln", "Hermantown", 46.8201, -92.1712, 960, "visit", 2, 5, [], "Dog in the yard. Friendly."],
  ["Grace Pelto", "85 Made Up Ln", "Hermantown", 46.8214, -92.1688, 840, "weekly", null, 9, [], ""],
  ["Alan Reed", "9 Invented Cir", "Duluth", 46.8265, -92.1187, 700, "visit", 2, null, [], "", "quoted"],
  ["Rosa Medina", "27 Invented Cir", "Duluth", 46.8274, -92.1165, 820, "seasonal", 2, null, [], "", "quoted"],
  ["Frank Tully", "66 Invented Cir", "Duluth", 46.8283, -92.1141, 590, "visit", 2, 40, [], "Away until March.", "paused"],
];
export const CUSTOMERS = ROWS.map(([name, addr, town, lat, lng, sqft, plan, depth, last, hazards, notes, status = "active"], i) => ({
  id: `c${i + 1}`, name, addr, town, lat, lng, sqft, plan, depth, hazards, notes, status, last: last == null ? null : ago(last),
  phone: `(218) 555-01${String(i + 10).padStart(2, "0")}`, email: `${name.toLowerCase().replace(/ family/, "").replace(/[^a-z]+/g, ".")}@example.com`,
  price: visitPrice(sqft, SETTINGS), custom: false, shape: i % 3, since: ago(20 + i * 3), quotedAt: status === "quoted" ? ago(i === 24 ? 1 : 4) : null,
}));

const inv = (n, c, days, amount, status, what) => ({ id: `v${n}`, no: 1000 + n, customer: c, at: ago(days), amount, status, what });
const P = (id) => CUSTOMERS.find((c) => c.id === id).price;
export const INVOICES = [
  inv(1, "c3", 28, P("c3") * 12, "paid", "Season, 2026-27"), inv(2, "c5", 28, P("c5") * 12, "paid", "Season, 2026-27"), inv(3, "c11", 26, P("c11") * 12, "sent", "Season, 2026-27"),
  inv(4, "c1", 5, P("c1"), "paid", "Plowed Dec 25"), inv(5, "c2", 5, P("c2"), "sent", "Plowed Dec 25"), inv(6, "c7", 5, P("c7"), "paid", "Plowed Dec 25"),
  inv(7, "c9", 5, P("c9"), "sent", "Plowed Dec 25"), inv(8, "c15", 5, P("c15"), "paid", "Plowed Dec 25"), inv(9, "c20", 34, P("c20"), "sent", "Plowed Nov 26"),
  inv(10, "c22", 5, P("c22"), "paid", "Plowed Dec 25"), inv(11, "c4", 8, P("c4"), "paid", "Weekly visit"), inv(12, "c17", 5, P("c17"), "sent", "Plowed Dec 25"),
].map((v) => (/^Plowed/.test(v.what) ? { ...v, what: `Plowed ${new Date(v.at).toLocaleDateString("en-US", { month: "short", day: "numeric" })}` } : v));

const shift = (id, who, daysBack, h1, m1, hours, extra) => {
  const s = new Date(Date.now() - daysBack * D); s.setHours(h1, m1, 0, 0);
  return { id, who, start: s.getTime(), end: s.getTime() + hours * 36e5, breaks: [], ok: false, ...extra };
};
export const SHIFTS = [
  shift("s1", "sam", 5, 3, 40, 9.25), shift("s2", "sam", 4, 5, 5, 6.5), shift("s3", "sam", 3, 6, 0, 7.75), shift("s4", "sam", 2, 4, 30, 10), shift("s5", "sam", 1, 5, 0, 8.5),
  shift("s6", "dana", 5, 3, 55, 8.5), shift("s7", "dana", 4, 5, 10, 6), shift("s8", "dana", 1, 5, 0, 13, { flag: "Never clocked out. Check the hours." }), shift("s9", "chris", 5, 4, 0, 7),
];
// Open jobs on DRIFT close to the route. Pay is what DRIFT pays out: 80% of the offer plus the $10 call-out.
export const DRIFT_JOBS = [
  { id: "d1", addr: "Near Sample Hill Rd", town: "Duluth", lat: 46.8262, lng: -92.1031, sqft: 650, pay: 58 },
  { id: "d2", addr: "Near Mockup Ave", town: "Duluth", lat: 46.8331, lng: -92.0711, sqft: 700, pay: 62 },
  { id: "d3", addr: "Near Pretend Rd", town: "Hermantown", lat: 46.8103, lng: -92.1789, sqft: 900, pay: 70 },
  { id: "d4", addr: "Near Demo Shore Dr", town: "Duluth", lat: 46.8372, lng: -92.0255, sqft: 640, pay: 58 },
].map((j) => ({ ...j, drift: true, name: "DRIFT job", hazards: [], notes: "", shape: 1 }));

export const SAMPLE_LIST = `Route sheet, Tuesday
1. Ed Marlow 14 Notreal St $55 218-555-0191 watch the hydrant
2. Kim Sato, 29 Notreal St, Duluth, kim.sato@example.com, 218-555-0192, $60
3. Marlene Voss 118 Sample Hill Road $52
4. The Bergs - 300 Imaginary Ave Proctor - $75 - long driveway
5. Lou (blue house by the church) $50`;
