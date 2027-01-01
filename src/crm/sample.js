// The made-up company the screens run on until the real database is connected.
// Every person, phone number and email here is invented (555-01xx numbers and example.com never reach anyone).
import { visitPrice } from "./logic.js";
import { grid } from "./geo.js";

export const SETTINGS = {
  company: "Sample Plow Co.", callout: 20, rate: 0.045, min: 45, seasonVisits: 12,
  plans: { visit: true, weekly: true, biweekly: true, seasonal: true }, useDepth: true, autoInvoice: true, driftJobs: true, photos: { before: "must", after: "must" }, driverContact: true, autoCheck: true, truckCheck: "must",
  addons: { salt: { on: true, label: "Salt", price: 15 }, shovel: { on: true, label: "Shoveling", price: 25 } },
};
export const SHOP = { lat: 46.8060, lng: -92.1290 };
export const CREW = [
  { id: "sam", name: "Sam Rivers", role: "Employee", rate: 26, phone: "(218) 555-0181", truck: "t1" },
  { id: "dana", name: "Dana Kowal", role: "Employee", rate: 26, phone: "(218) 555-0182", truck: "t2" },
  { id: "chris", name: "Chris Lund", role: "Contractor", rate: 34, phone: "(218) 555-0183", truck: "t3" },
];

export const TRUCKS = [
  { id: "t1", name: "2017 F-250", plow: "8 ft V-plow", whose: "company", jan1: 84210 },
  { id: "t2", name: "2015 Silverado 2500", plow: "7.5 ft straight blade", whose: "company", jan1: 121640 },
  { id: "t3", name: "2012 Ram 2500", plow: "8 ft straight blade", whose: "Chris Lund", jan1: 158900 },
];
const D = 864e5, ago = (n) => Date.now() - n * D;
// Round block numbers on real streets, so nobody's actual house is on the list.
// name, address, town, spot, sq ft, plan, plow at (inches), last plowed (days ago), hazards, notes, status
const ROWS = [
  ["Marlene Voss", "2100 E 4th St", "Duluth", grid(21, 4), 720, "visit", 2, 5, ["Curb / edge"], "Park on the street. Garage code is with the office."],
  ["Pete Aldrin", "2400 E 5th St", "Duluth", grid(24, 5), 640, "visit", 2, 5, [], ""],
  ["Joyce Tamminen", "2900 E 1st St", "Duluth", grid(29, 1), 980, "seasonal", 2, 5, ["Well cap", "Garden / landscaping"], "Please don't pile on the east side."],
  ["Ray Costa", "3200 E Superior St", "Duluth", grid(32, 0), 560, "weekly", null, 8, [], "Steep apron. Start from the top."],
  ["Lindqvist family", "3700 E 3rd St", "Duluth", grid(37, 3), 1240, "seasonal", 2, 5, ["Curb / edge"], "Long driveway. Basketball hoop on the left."],
  ["Nora Whitfield", "4000 Gladstone St", "Duluth", grid(40, 5), 690, "visit", 4, 12, [], ""],
  ["Gus Halvorson", "4300 Robinson St", "Duluth", grid(43, 2), 810, "visit", 2, 5, ["Post / mailbox"], "Mailbox leans into the drive."],
  ["Tina Marsh", "4500 Dodge St", "Duluth", grid(45, 6), 600, "biweekly", null, 15, [], ""],
  ["Owen Baptiste", "4700 Pitt St", "Duluth", grid(47, 7), 730, "visit", 2, 5, ["Raised concrete / ledge"], "Ledge at the garage door is about 2 inches."],
  ["Helen Strand", "5100 Oneida St", "Duluth", grid(51, 8), 520, "visit", 2, 5, [], "She works nights. Go easy on the backup alarm."],
  ["Dale Ferris", "5400 Juniata St", "Duluth", grid(54, 9), 1050, "seasonal", 2, 5, ["Drain / grate"], "Drain is dead center, ten feet from the garage."],
  ["Carol Eastman", "2200 Woodland Ave", "Duluth", { lat: 46.8285, lng: -92.0800 }, 640, "visit", 2, 5, [], "Backs onto Woodland. Watch for traffic."],
  ["Priya Raman", "300 W Arrowhead Rd", "Duluth", { lat: 46.8262, lng: -92.0905 }, 660, "visit", 6, 12, [], ""],
  ["Marcus Bell", "1600 Kenwood Ave", "Duluth", { lat: 46.8190, lng: -92.1070 }, 880, "visit", 2, 5, ["Curb / edge", "Garden / landscaping"], "Brick edge both sides."],
  ["Anne Sorvari", "2500 Rice Lake Rd", "Duluth", { lat: 46.8340, lng: -92.1350 }, 610, "visit", 2, 5, [], ""],
  ["Jim Okafor", "2100 Piedmont Ave", "Duluth", { lat: 46.7770, lng: -92.1320 }, 750, "visit", 2, 5, [], "Two cars. Usually moved by 6."],
  ["Kurt Hansen", "2700 Piedmont Ave", "Duluth", { lat: 46.7785, lng: -92.1480 }, 930, "seasonal", 2, 5, ["Post / mailbox"], ""],
  ["Sheila Dunn", "1200 Haines Rd", "Duluth", { lat: 46.7900, lng: -92.1710 }, 680, "biweekly", null, 6, [], ""],
  ["Beth Laine", "4100 Maple Grove Rd", "Hermantown", { lat: 46.8010, lng: -92.1800 }, 1480, "visit", 2, 5, ["Septic area", "Well cap"], "Septic is flagged with orange stakes."],
  ["Tom Rask", "4600 Maple Grove Rd", "Hermantown", { lat: 46.8010, lng: -92.2050 }, 1320, "seasonal", 4, 5, [], ""],
  ["Denise Holm", "3900 Stebner Rd", "Hermantown", { lat: 46.8090, lng: -92.1920 }, 1100, "visit", 2, 5, [], ""],
  ["Vic Moreau", "4000 Haines Rd", "Hermantown", { lat: 46.8140, lng: -92.1710 }, 960, "visit", 2, 5, [], "Dog in the yard. Friendly."],
  ["Grace Pelto", "4300 W Arrowhead Rd", "Hermantown", { lat: 46.8262, lng: -92.1840 }, 840, "weekly", null, 9, [], ""],
  ["Bill Nyquist", "5700 London Rd", "Duluth", grid(57, -1.6), 700, "weekly", null, 3, [], ""],
  ["Alan Reed", "1900 Kenwood Ave", "Duluth", { lat: 46.8240, lng: -92.1078 }, 700, "visit", 2, null, [], "", "quoted"],
  ["Rosa Medina", "3300 E 2nd St", "Duluth", grid(33, 2), 820, "seasonal", 2, null, [], "", "quoted"],
  ["Frank Tully", "1000 E 7th St", "Duluth", grid(10, 7), 590, "visit", 2, 40, [], "Away until March.", "paused"],
];
export const CUSTOMERS = ROWS.map(([name, addr, town, at, sqft, plan, depth, last, hazards, notes, status = "active"], i) => ({
  id: `c${i + 1}`, name, addr, town, ...at, approx: true, sqft, plan, depth, hazards, notes, status, last: last == null ? null : ago(last),
  phone: `(218) 555-01${String(i + 10).padStart(2, "0")}`, email: `${name.toLowerCase().replace(/ family/, "").replace(/[^a-z]+/g, ".")}@example.com`,
  price: visitPrice(sqft, SETTINGS), custom: false, shape: i % 3, since: ago(20 + i * 3), extras: [2, 6, 13].includes(i) ? ["salt"] : i === 8 ? ["salt", "shovel"] : [], quotedAt: status === "quoted" ? ago(i === 24 ? 1 : 4) : null,
}));

const inv = (n, c, days, amount, status, what) => ({ id: `v${n}`, no: 1000 + n, customer: c, at: ago(days), amount, status, what });
const P = (id) => CUSTOMERS.find((c) => c.id === id).price;
export const INVOICES = [
  inv(1, "c3", 28, P("c3") * 12, "paid", "Season, 2026-27"), inv(2, "c5", 28, P("c5") * 12, "paid", "Season, 2026-27"), inv(3, "c11", 26, P("c11") * 12, "sent", "Season, 2026-27"),
  inv(4, "c1", 5, P("c1"), "paid", "Plowed Dec 25"), inv(5, "c2", 5, P("c2"), "sent", "Plowed Dec 25"), inv(6, "c7", 5, P("c7"), "paid", "Plowed Dec 25"),
  inv(7, "c9", 5, P("c9"), "sent", "Plowed Dec 25"), inv(8, "c14", 5, P("c14"), "paid", "Plowed Dec 25"), inv(9, "c19", 34, P("c19"), "sent", "Plowed Nov 26"),
  inv(10, "c21", 5, P("c21"), "paid", "Plowed Dec 25"), inv(11, "c4", 8, P("c4"), "paid", "Weekly visit"), inv(12, "c16", 5, P("c16"), "sent", "Plowed Dec 25"),
].map((v) => (/^Plowed/.test(v.what) ? { ...v, what: `Plowed ${new Date(v.at).toLocaleDateString("en-US", { month: "short", day: "numeric" })}` } : v));

const shift = (id, who, daysBack, h1, m1, hours, extra) => {
  const s = new Date(Date.now() - daysBack * D); s.setHours(h1, m1, 0, 0);
  return { id, who, start: s.getTime(), end: s.getTime() + hours * 36e5, breaks: [], ok: false, ...extra };
};
export const SHIFTS = [
  shift("s1", "sam", 5, 3, 40, 9.25), shift("s2", "sam", 4, 5, 5, 6.5), shift("s3", "sam", 3, 6, 0, 7.75), shift("s4", "sam", 2, 4, 30, 10), shift("s5", "sam", 1, 5, 0, 8.5),
  shift("s6", "dana", 5, 3, 55, 8.5), shift("s7", "dana", 4, 5, 10, 6), shift("s8", "dana", 1, 5, 0, 13, { flag: "Never clocked out. Check the hours." }), shift("s9", "chris", 5, 4, 0, 7),
];
// Mileage log so far. Odometer readings run on from each other, the way a real truck's would.
const trip = (id, who, truck, daysBack, odoStart, odoEnd, stops, est, extra) => { const h = SHIFTS.find((x) => x.who === who && Math.round((Date.now() - x.start) / D) === daysBack) || {}; const at = h.start || Date.now() - daysBack * D;
  return { id, who, truck, at, end: h.end || null, odoStart, odoEnd, personal: 0, purpose: "Snow plowing for customers", places: stops, est, photos: [], fixes: [], ...extra }; };
export const TRIPS = [
  trip("m1", "sam", "t1", 5, 91402, 91437, ["2100 E 4th St", "2900 E 1st St", "4300 Robinson St", "5400 Juniata St", "and 7 more"], 31), trip("m2", "sam", "t1", 4, 91437, 91461, ["3200 E Superior St", "4500 Dodge St", "5700 London Rd", "and 3 more"], 22),
  trip("m3", "sam", "t1", 3, 91461, 91489, ["2400 E 5th St", "4700 Pitt St", "and 6 more"], 26), trip("m4", "sam", "t1", 2, 91489, 91531, ["2100 E 4th St", "3700 E 3rd St", "5100 Oneida St", "and 9 more"], 34), trip("m5", "sam", "t1", 1, 91531, 91559, ["4000 Gladstone St", "5400 Juniata St", "and 5 more"], 25),
  trip("m6", "dana", "t2", 5, 129870, 129921, ["1600 Kenwood Ave", "4100 Maple Grove Rd", "2700 Piedmont Ave", "and 7 more"], 44), trip("m7", "dana", "t2", 4, 129921, 129958, ["4600 Maple Grove Rd", "3900 Stebner Rd", "and 4 more"], 33),
  trip("m8", "dana", "t2", 1, 129958, null, ["2500 Rice Lake Rd", "4000 Haines Rd", "and 5 more"], 38), trip("m9", "chris", "t3", 5, 161220, 161249, ["1200 Haines Rd", "2100 Piedmont Ave", "and 3 more"], 27),
];
// Open jobs on DRIFT close to the route. Pay is what DRIFT pays out: 80% of the offer plus the $10 call-out.
export const DRIFT_JOBS = [
  { id: "d1", addr: "Near 44th Ave E and Regent St", town: "Duluth", ...grid(44.3, 3.4), sqft: 650, pay: 58 },
  { id: "d2", addr: "Near 26th Ave E and 3rd St", town: "Duluth", ...grid(26.4, 3), sqft: 700, pay: 62 },
  { id: "d3", addr: "Near Stebner and Maple Grove", town: "Hermantown", lat: 46.8035, lng: -92.1905, sqft: 900, pay: 70 },
  { id: "d4", addr: "Near Kenwood and Arrowhead", town: "Duluth", lat: 46.8255, lng: -92.1040, sqft: 640, pay: 58 },
].map((j) => ({ ...j, drift: true, name: "DRIFT job", hazards: [], notes: "", shape: 1 }));

export const SAMPLE_LIST = `Route sheet, Tuesday
1. Ed Marlow 3500 E 4th St $55 218-555-0191 watch the hydrant
2. Kim Sato, 4900 Cooke St, Duluth, kim.sato@example.com, 218-555-0192, $60
3. Marlene Voss 2100 E 4th Street $52
4. The Bergs - 300 5th St Proctor - $75 - long driveway
5. Lou (blue house by the church) $50`;
