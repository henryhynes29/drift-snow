// Learning center, FAQ hub, neighborhood pages and the plow-jobs page.
// Same rules as seo-content.mjs: plain facts, and anything about laws, fees or
// rates links to its source.
import { SIZES, estimateRange, estimateTotal, sidewalkPrice, digoutPrice } from "../src/lib/estimate.js";

const driveways = SIZES.map((s) => ({ label: `${s.label} driveway`, hint: s.hint, text: estimateRange(s.sqft).text }));
const R = (i) => estimateRange(SIZES[i].sqft).text;
const EX = estimateTotal(650);
const DRV = Math.round(EX.offer * 0.8) + 10;
const L = (slug, text) => `<a href="/${slug}/">${text}</a>`;

const SRC = {
  duluthSnow: ["City of Duluth: snow removal requirements", "https://duluthmn.gov/snow/snow-removal-requirements/"],
  duluthParking: ["City of Duluth: winter parking rules", "https://duluthmn.gov/snow/winter-parking-rules"],
  duluthLicense: ["City of Duluth: business licensing", "https://duluthmn.gov/city-clerk/licenses-permits/business-licensing/"],
  nws: ["Duluth snowfall averages, 1991–2020 (airport station)", "https://www.currentresults.com/Weather/Minnesota/Places/duluth-snowfall-totals-snow-accumulation-averages.php"],
  records: ["National Weather Service Duluth: snowiest seasons", "https://www.weather.gov/dlh/seasonal-snowfall-records"],
  seasons: ["Duluth snowfall by winter (NOAA records)", "https://www.extremeweatherwatch.com/cities/duluth/snowiest-winter-season"],
  duluthFaq: ["City of Duluth: snow plowing FAQs", "https://duluthmn.gov/snow/snow-faqs/"],
  superior: ["B105: Superior's sidewalk snow rule (ordinance 106-10)", "https://b105country.com/city-of-superior-explains-sidewalk-snow-removal-service/"],
  mndot: ["MnDOT: don't put snow on roads", "https://www.dot.state.mn.us/news/2025/12/11-d3-snow-on-roads.html"],
  cloquet: ["Pine Knot News: Cloquet winter parking", "https://www.pineknotnews.com/story/2026/01/30/news/no-overnight-parking-in-winter/14317.html"],
  llc: ["Minnesota LLC filing fees (2026)", "https://businessanywhere.io/minnesota-llc-cost/"],
  ein: ["IRS: get an EIN (free)", "https://www.irs.gov/businesses/small-businesses-self-employed/get-an-employer-identification-number"],
  se: ["IRS: self-employment tax", "https://www.irs.gov/businesses/small-businesses-self-employed/self-employment-tax-social-security-and-medicare-taxes"],
  est: ["IRS: estimated taxes", "https://www.irs.gov/businesses/small-businesses-self-employed/estimated-taxes"],
  mileage: ["IRS: 2026 standard mileage rate", "https://www.irs.gov/newsroom/irs-sets-2026-business-standard-mileage-rate-at-725-cents-per-mile-up-25-cents"],
  mileageJuly: ["IFEBP: 2026 mid-year mileage rate increase", "https://www.ifebp.org/detail-pages/news/2026/07/14/irs-increases-2026-standard-mileage-rates"],
  mnSales: ["MN Revenue: snow plowing listed as non-taxable", "https://revenue.state.mn.us/revenue-notice/08-07-sales-and-use-tax-lawn-and-tree-services-revocation-revenue-notice-04-05"],
  wiSales: ["Wisconsin DOR: snow removal is not taxable", "https://WWW.REVENUE.WI.GOV/SalesUseTaxReport/13-3.pdf"],
  mnPass: ["Minnesota Statutes 169.18: passing and move-over rules", "https://www.revisor.mn.gov/statutes/cite/169.18"],
  cbsPlow: ["WCCO / CBS Minnesota: Can you pass a snow plow? (MnDOT)", "https://www.cbsnews.com/minnesota/news/can-you-pass-snow-plows/"],
  stribPlow: ["Star Tribune: plow drivers and passing (MnDOT)", "https://www.startribune.com/plow-drivers-can-t-run-red-lights/600011924"],
};

// ============================================================ FAQ hub
const FAQ = {
  kind: "faq", slug: "faq", short: "FAQ", place: "Duluth",
  title: "Snow Plowing FAQ: Duluth, Superior & Hermantown | DRIFT",
  description: "Answers on booking a snow plow with DRIFT in the Twin Ports: prices, fees, scheduling, payments, hazards, cancellations, local snow rules and driving.",
  h1: "Questions, <em>answered</em>", h1Plain: "DRIFT frequently asked questions",
  lead: "Everything about booking a plow in Duluth, Superior, Hermantown, Proctor, Esko and Cloquet, and about driving for DRIFT. Can't find it? Email driftplowing@gmail.com.",
  sections: [
    { id: "booking", title: "Booking a plow", qs: [
      ["How do I book a snow plow with DRIFT?", "Open driftplowing.com, map your driveway on the satellite map once (outline your driveway and mark any hazards), and you'll get a recommended price. When it snows, tap once to send your request to local drivers. You'll see when one accepts and can watch them head over."],
      ["Do I need to download an app?", "No app store needed. DRIFT runs in your phone's browser, and you can add it to your home screen so it opens like a regular app and can send you notifications."],
      ["How fast can a plow get to me?", "Your request goes to drivers nearby right away. How fast depends on how many drivers are out and how busy the storm is. Offering a bit more than the recommended price usually gets you picked up first."],
      ["Can I schedule a plow before a storm?", "Yes. Pick a day and a 2-hour window up to 6 days ahead. Drivers add scheduled jobs to their routes the night before, and they have to check in before the window starts."],
      ["Do I have to be home?", "No. Your map shows the driver exactly what to plow and what to avoid. You'll get before and after photos when it's done."],
      ["What happens if no driver takes my request?", "Your request stays open until a driver takes it or you cancel. If nobody takes it within 6 days, the hold on your card is released. You aren't charged."],
      ["Can I book for a parent or a second property?", "Yes. Add each address as its own property in the app and book whichever one needs plowing."],
    ] },
    { id: "pricing", title: "Prices and fees", qs: [
      ["How is my price set?", `When you outline your driveway, we measure the area and recommend a price based on its size, the slope and how much snow fell. You choose what to offer. Most two-car driveways in Duluth come in around ${R(1)} per storm. ${L("snow-plowing-cost-duluth", "See the full price guide")}.`],
      ["What fees are there?", "Your offer, plus a $10 call-out fee that goes straight to the driver and a $5 DRIFT booking fee. That's it. No subscription, no monthly fee."],
      ["Why does deeper snow cost more?", "It's a bigger, slower job. The recommended price goes up about 15% for 4–8 inches, 30% for 8–12 inches and 50% for a foot or more."],
      ["Can I offer less than the recommended price?", "Yes, down to $10. Lower offers can take longer to get picked up, especially in a big storm."],
      ["Are there surge prices?", "No. The price you offer is the price. You decide whether to offer more to get picked up faster."],
      ["Do I tip the driver?", "Tipping is optional and 100% of every tip goes to the driver."],
    ] },
    { id: "payments", title: "Payments and cancellations", qs: [
      ["When is my card charged?", "When you book, your card is held for the amount, not charged. It's charged only after the driver finishes the job."],
      ["How can I pay?", "Credit or debit card, Apple Pay and Google Pay. Payments are handled by Stripe and DRIFT never sees your full card number."],
      ["Can I cancel?", "Yes. You can cancel before a driver arrives at no charge. After a driver has arrived or started, you may be charged."],
      ["What if I'm not happy with the job?", "Report it in the app within 48 hours with photos. Every job also has before and after photos, which help sort things out quickly."],
    ] },
    { id: "property", title: "Your driveway, hazards and damage", qs: [
      ["Why do I have to mark hazards?", "Drivers can't see what's under the snow. Marking curbs, raised concrete, well caps, septic covers, landscaping and anything else a plow could hit is the best way to avoid damage. You only do it once."],
      ["Where does the snow go?", "Your driver piles it on your property. Want it in a certain spot? Add a note when you book. In Duluth it's against city rules to push snow into the street or alley, and Minnesota law doesn't allow snow on public roads."],
      ["What if something gets damaged?", "Report it in the app right away, within 48 hours, with photos. Drivers are independent businesses, and anything you didn't mark on your map is at your own risk, which is why marking hazards matters."],
      ["My driveway is steep. Is that okay?", "Yes. Mark how steep it is when you set up and the recommended price goes up a little so drivers want the job."],
      ["Do you plow gravel driveways?", "Yes. Mark the surface as gravel so drivers know before they accept."],
    ] },
    { id: "services", title: "Services", qs: [
      ["What can I book?", `Driveway plowing, ${L("sidewalk-snow-removal-duluth", "sidewalk clearing")}, ${L("snow-shoveling-duluth-mn", "shoveling and snowblowing")}, ${L("car-dig-out-duluth", "car dig-outs")} and ${L("jump-start-duluth", "jump-starts")}.`],
      ["Do you put down salt?", "On shoveled areas, yes, as an option. It adds 10% to the shoveling price, with a $10 minimum. DRIFT doesn't salt whole driveways."],
      ["Do you clear roofs?", "No. Roof snow removal isn't something DRIFT offers."],
      ["Do you plow parking lots or businesses?", "No. DRIFT is for homes: driveways, walks and the cars parked at them."],
    ] },
    { id: "areas", title: "Where we work", qs: [
      ["Where does DRIFT plow?", `${L("snow-plowing-duluth-mn", "Duluth")}, ${L("snow-removal-superior-wi", "Superior, WI")}, ${L("snow-plowing-hermantown-mn", "Hermantown")}, ${L("snow-plowing-proctor-mn", "Proctor")}, ${L("snow-plowing-esko-mn", "Esko")} and ${L("snow-plowing-cloquet-mn", "Cloquet")}.`],
      ["Do you cover my neighborhood in Duluth?", `Yes, every part of the city, from ${L("snow-plowing-duluth-mn/lakeside", "Lakeside")} to ${L("snow-plowing-duluth-mn/west-duluth", "West Duluth")}, ${L("snow-plowing-duluth-mn/park-point", "Park Point")} and ${L("snow-plowing-duluth-mn/duluth-heights", "Duluth Heights")}.`],
      ["I'm just outside your area. Can I still book?", "Type your address on the homepage and we'll tell you. If you're outside the area, check back. We add towns as more drivers join."],
    ] },
    { id: "drivers", title: "Your driver", qs: [
      ["Who does the plowing?", "Independent local plow operators who use DRIFT to find jobs. They're not DRIFT employees. DRIFT is the app that connects you, handles booking and payment, and gives you live tracking and photos."],
      ["What do drivers need to sign up?", "A photo of their driver's license, the gear they use and a signed independent contractor agreement. Plow drivers also add their vehicle registration. DRIFT doesn't provide insurance for drivers."],
      ["Can I get the same driver every time?", "Yes. Tap the heart on your receipt to save a driver as a favorite. When you book and they're online, they get your job first for 2 minutes."],
      ["Can I talk to my driver?", "Yes. You can message your driver in the app once they accept."],
    ] },
    { id: "rules", title: "Local snow rules", kicker: "Duluth & Superior", qs: [
      ["How long do I have to clear my sidewalk in Duluth?", `24 hours after the snow stops, across the full width of the walk. Corner lots also have to clear the curb cuts. ${L("guides/duluth-sidewalk-snow-rules", "Read the full rules")}.`],
      ["What's the sidewalk rule in Superior, WI?", "Superior's ordinance gives property owners 24 hours after a snowfall to clear the sidewalk in front of their property."],
      ["When is alternate side parking changeover in Duluth?", `Every Sunday between 4 and 8 p.m. ${L("guides/duluth-winter-parking", "Here's how winter parking and snow emergencies work")}.`],
      ["Can I push snow into the street?", "No. Duluth doesn't allow snow in the street or alley, and Minnesota law prohibits putting snow on public roads."],
      ["Is there overnight parking in Cloquet in winter?", "Not on city streets or in alleys from midnight to 6 a.m., November 1 through March 31, under city code. <a href=\"/guides/twin-ports-winter-parking-rules/\">Compare every town's rules</a>."],
      ["How long do I have to shovel my sidewalk in Proctor?", "12 hours. City code treats snow left on a public sidewalk longer than that as a public nuisance."],
      ["When will Duluth plow my street?", `The city's goals after the snow stops are 36 hours for main roads, 48 for residential streets and 56 for alleys. ${L("guides/when-will-duluth-plow-my-street", "See how it works")}.`],
    ] },
    { id: "driving", title: "Driving for DRIFT", kicker: "For plow operators", qs: [
      ["How do I start driving for DRIFT?", `Go to the ${L("plow-jobs-duluth-mn", "plow jobs page")} or tap "Earn with DRIFT." You can see open jobs and what they pay before you fill anything out.`],
      ["How much do drivers make?", `80% of every offer, plus the full $10 call-out fee and 100% of tips. On a typical two-car driveway that's around $${DRV} per job before tips. ${L("learn/how-much-do-snow-plow-drivers-make-duluth", "See the math")}.`],
      ["How do I get paid?", "DRIFT pays every week by Venmo, Cash App, Apple Cash or PayPal. Pick one and add your handle in the app."],
      ["Do I need my own insurance?", `To plow, yes. For shovel and snowblower jobs you don't need commercial insurance, but you're responsible for any damage or injury you cause. DRIFT doesn't insure drivers, and many personal auto policies exclude plowing for pay. ${L("learn/snow-plow-insurance-minnesota", "Read about plow insurance")}.`],
      ["Can I choose which jobs I take?", "Always. You see the pay, the distance, the size and the property map before you accept, and you can set a home zone so you only get alerts for jobs near you."],
      ["Can I drop a job I scheduled?", "Free until 3 hours before the window. After that it counts as a late cancel on your record. During a live job you can report a problem and give it back before you start plowing."],
      ["I run a plow company with several trucks. Can we join?", "Yes. Each driver gets their own login and picks their own jobs, and you can get paid as your business."],
    ] },
  ],
};

// ============================================================ Learning center hub
const HUB = {
  kind: "hub", slug: "learn", short: "Learning center", place: "Duluth",
  title: "Snow Plowing Learning Center: Duluth & Twin Ports | DRIFT",
  description: "Guides for Twin Ports homeowners and plow operators: plowing prices, contracts vs per storm, snow rules, starting a plow business, insurance and taxes.",
  h1: "Learning <em>center</em>", h1Plain: "DRIFT learning center",
  lead: "Straight answers about snow removal in Duluth and the Twin Ports, for homeowners and for anyone with a plow on their truck.",
  groups: [
    { kicker: "For homeowners", title: "Getting plowed", lead: "Prices, contracts and how to get your driveway ready.", match: (p) => p.kind === "article" && p.cat === "For homeowners" || p.slug.startsWith("snow-plowing-cost-") },
    { kicker: "Local rules", title: "Twin Ports snow rules", lead: "Sidewalk deadlines, winter parking and snow emergencies.", match: (p) => p.kind === "guide" && p.slug.startsWith("guides/") },
    { kicker: "Next towns", title: "Snow guides for other cities", lead: "DRIFT isn't open in these yet, but the local rules are worth knowing now.", match: (p) => p.kind === "cityhub" },
    { kicker: "For plow operators", title: "Plowing for pay", lead: "Starting a plow business in Minnesota, what it pays, insurance and taxes.", match: (p) => p.kind === "article" && p.cat === "For plow operators" },
  ],
};

// ============================================================ articles
const art = (o) => ({ kind: "article", place: "Duluth", crumbs: [["Home", "/"], ["Learn", "/learn/"], [o.short, null]], ...o });

const ARTICLES = [
  art({
    slug: "about", short: "About DRIFT", cat: "Company",
    crumbs: [["Home", "/"], ["About", null]],
    title: "About DRIFT | On-Demand Snow Plowing for the Twin Ports",
    description: "DRIFT is a Duluth-built app that connects Twin Ports homeowners with independent local plow operators. Founded by a Minnesota National Guardsman. Pay per storm, no contract.",
    h1: "About <em>DRIFT</em>", h1Plain: "About DRIFT",
    lead: "DRIFT is a Duluth-built app that connects neighbors who need a plow with the local operators who have one. No contracts, no waiting days — pay per storm, only when it's done.",
    body: `
<h2 id="why">Why DRIFT exists</h2>
<p>Every winter in the Twin Ports, the same thing happens: a storm rolls in off the lake, and people spend the morning calling around for a plow. Their usual guy is sick, out of town, or already buried in work, and the big companies are booked. Meanwhile there are plenty of locals with a plow on the front of their truck who'd happily clear a few driveways for cash.</p>
<p>DRIFT connects those two groups. You map your driveway once, name a price, and your request goes out to nearby plow operators. One accepts, you watch them come to you on the map, and you're charged only after the job's done — with before-and-after photos on the receipt. No seasonal contract, no monthly fee, no commitment.</p>
<h2 id="founder">Built by a local</h2>
<p>DRIFT was founded in Duluth by a Minnesota Army National Guardsman who also runs a local exterior-cleaning business. It's built by someone who lives here, plows here, and got tired of watching neighbors get stuck every storm. This is a local operation, not a national app parachuting into the Northland.</p>
<p>You may also see us called DRIFT Plowing. The company behind the app is Drift Plowing LLC.</p>
<h2 id="how">How it works</h2>
<p>For homeowners: open the app, outline your driveway on a satellite map, mark any hazards, and book. For drivers: it's a flexible way to earn with a truck you already own — you keep 80% of every offer, the full call-out fee, and 100% of tips, and you work your own schedule.</p>
<h2 id="where">Where we serve</h2>
<p>DRIFT covers Duluth, Superior, Hermantown, Cloquet, Proctor and Esko — the greater Twin Ports and Northland. ${L("snow-plowing-duluth-mn", "See snow plowing in Duluth")} or ${L("plow-jobs-duluth-mn", "sign up to drive")}.</p>`,
    faq: [
      ["Is DRIFT a plowing company?", "No. DRIFT is the app that connects you with independent local plow operators. The drivers aren't DRIFT employees — DRIFT handles booking, payment, live tracking and photos, and the local operator does the plowing."],
      ["Who started DRIFT?", "DRIFT was founded in Duluth by a Minnesota Army National Guardsman who also runs a local exterior-cleaning business in the Twin Ports."],
    ],
    related: ["snow-plowing-duluth-mn", "plow-jobs-duluth-mn"],
  }),
  art({
    slug: "contact", short: "Contact DRIFT", cat: "Company",
    crumbs: [["Home", "/"], ["Contact", null]],
    title: "Contact DRIFT | Twin Ports Snow Plowing",
    description: "Get in touch with DRIFT, the on-demand snow plowing app for Duluth, Superior and the Twin Ports. Phone, email and service area.",
    h1: "Contact <em>DRIFT</em>", h1Plain: "Contact DRIFT",
    lead: "Questions about a plow, a payout, or driving with DRIFT? Here's how to reach us.",
    body: `
<h2 id="reach">Get in touch</h2>
<p><b>Phone:</b> <a href="tel:+12188009932">(218) 800-9932</a><br>
<b>Email:</b> <a href="mailto:driftplowing@gmail.com">driftplowing@gmail.com</a></p>
<p>We're based in Duluth, MN and serve the greater Twin Ports. For the fastest help booking a plow or getting cleared during a storm, use the app — your request goes straight to nearby drivers.</p>
<h2 id="drivers">For drivers</h2>
<p>Own a plow and want to pick up jobs? ${L("plow-jobs-duluth-mn", "Learn about driving with DRIFT")} — you keep 80% of every offer plus the call-out fee and all tips, and you set your own schedule.</p>
<h2 id="area">Service area</h2>
<p>Duluth, Superior (WI), Hermantown, Cloquet, Proctor and Esko. ${L("snow-plowing-duluth-mn", "See where we plow")}.</p>`,
    faq: [
      ["How do I contact DRIFT?", "Call (218) 800-9932 or email driftplowing@gmail.com. For booking a plow, the fastest route is the app, which sends your request straight to nearby drivers."],
      ["What areas does DRIFT serve?", "Duluth, Superior WI, Hermantown, Cloquet, Proctor and Esko — the greater Twin Ports and Northland."],
    ],
    related: ["about", "snow-plowing-duluth-mn"],
  }),
  art({
    slug: "learn/how-to-start-a-snow-plow-business-duluth-mn", cat: "For plow operators", audience: "driver",
    short: "Start a plow business in Duluth", cardText: "Truck, plow, LLC, insurance, taxes and finding customers, step by step.",
    title: "How to Start a Snow Plow Business in Duluth, MN (2026 Guide)",
    description: "Step-by-step: how to start a snow plowing business in Duluth, Minnesota. Equipment, forming an LLC ($155 online), insurance, taxes, pricing and finding customers.",
    h1: "How to start a snow plow business in <em>Duluth, MN</em>", h1Plain: "How to start a snow plow business in Duluth, MN",
    lead: "Got a truck that can take a plow? Here's how to turn it into a real side business in Duluth: the gear, the paperwork, insurance, taxes and where the customers come from.",
    facts: [["$155", "To form a Minnesota LLC online ($135 by mail)"], ["$0", "Minnesota LLC annual renewal fee (still required)"], ["90\"", "Normal Duluth snowfall per winter, 1991–2020"]],
    body: `
<h2 id="equipment">1. The truck and the plow</h2>
<p>Most people start with a half-ton or three-quarter-ton pickup and a straight or V-plow sized for that truck. Before you buy, check your truck's owner's manual or the plow maker's fit guide: plows are rated for specific trucks, and an overloaded front end is hard on steering and suspension.</p>
<p>Duluth adds two things to think about: <b>hills</b> and <b>tight spaces</b>. Good winter tires, ballast in the bed, and a plow you can angle into narrow driveways matter more here than raw blade width.</p>
<h2 id="llc">2. Set up the business</h2>
<p>You can plow as a sole proprietor under your own name, but many people form an LLC to keep business and personal money separate. In Minnesota an LLC costs <b>$155 to file online or in person, or $135 by mail</b>, and the annual renewal is free but has to be filed every year or the LLC is dissolved.</p>
<p>An EIN (employer identification number) from the IRS is free and lets you open a business bank account without using your Social Security number on everything.</p>
<p>The City of Duluth's business licensing page lists specific licensed trades (tree service, wrecker services and others) and doesn't list snow plowing. Call the City Clerk at (218) 730-5500 to confirm for your situation.</p>
<h2 id="insurance">3. Get the right insurance</h2>
<p>This is the step people skip and regret. Many personal auto policies exclude plowing and other business use, which can leave you personally on the hook for an accident or damage. Talk to an agent about <b>commercial auto</b> and <b>general liability</b> coverage. ${L("learn/snow-plow-insurance-minnesota", "More on plow insurance")}.</p>
<h2 id="pricing">4. Price your jobs</h2>
<p>Price by the work, not a flat guess: area, slope, snow depth and drive time all matter. ${L("learn/how-to-price-snow-plowing-jobs", "Here's how to price snow plowing jobs")}. On DRIFT, customers see a recommended price from their mapped driveway and you see the pay before you accept.</p>
<h2 id="customers">5. Find customers</h2>
<p>The hard part of a plow business isn't plowing, it's filling the route. You can knock doors, post in neighborhood groups and sign seasonal contracts, or you can pick up on-demand jobs. With DRIFT you go online when it snows, see open jobs near you with the pay, distance and a map of the driveway, and take the ones that fit. Customers can save you as a favorite, so good work turns into regulars.</p>
<h2 id="taxes">6. Taxes</h2>
<p>Plowing income is taxable income. Snow plowing isn't subject to sales tax in Minnesota or Wisconsin, but you'll owe income tax and self-employment tax on your profit, and you can deduct business miles. ${L("learn/snow-plowing-taxes-minnesota-wisconsin", "Read the tax guide")}.</p>
<h2 id="safety">7. Safety and good habits</h2>
<ul><li>Walk new properties in daylight before the first storm if you can, or study the customer's map and hazard pins.</li><li>Keep the blade up a little on gravel.</li><li>Never push snow into the street. Duluth doesn't allow it and Minnesota law prohibits snow on public roads.</li><li>Take before and after photos on every job.</li></ul>
<div class="callout"><p><b>Not legal or tax advice.</b> Rules change. Check with the Minnesota Secretary of State, the City of Duluth, an insurance agent and a tax pro for your situation.</p></div>`,
    faq: [
      ["Do I need a license to plow snow in Duluth?", "The City of Duluth's business licensing page doesn't list snow plowing among its licensed businesses. Confirm with the City Clerk at (218) 730-5500."],
      ["How much does it cost to form an LLC in Minnesota?", "$155 online or in person, or $135 by mail. The annual renewal is free but required."],
      ["Do I charge sales tax on snow plowing in Minnesota?", "Minnesota lists snow plowing as a non-taxable service. Check with the Department of Revenue or a tax pro if you sell other services too."],
    ],
    related: ["learn/how-much-do-snow-plow-drivers-make-duluth", "learn/snow-plow-insurance-minnesota", "learn/snow-plowing-taxes-minnesota-wisconsin", "plow-jobs-duluth-mn"],
    sources: [SRC.llc, SRC.ein, SRC.duluthLicense, SRC.mnSales, SRC.mndot, SRC.nws],
  }),
  art({
    slug: "learn/how-much-do-snow-plow-drivers-make-duluth", cat: "For plow operators", audience: "driver",
    short: "What plow drivers make", cardText: "The real per-job math on DRIFT, and the costs to subtract.",
    title: "How Much Do Snow Plow Drivers Make in Duluth? (Per-Job Math)",
    description: "What a snow plow driver can make per job and per storm in Duluth with DRIFT: 80% of the offer plus a $10 call-out and all tips, with real examples and costs.",
    h1: "How much do snow plow drivers <em>make in Duluth?</em>", h1Plain: "How much do snow plow drivers make in Duluth?",
    lead: "No hype: here's exactly how DRIFT pay works, what a typical driveway pays, and what to subtract for fuel and costs.",
    facts: [["80%", "Of every offer goes to the driver"], ["+$10", "Call-out fee on every job"], ["100%", "Of tips go to the driver"]],
    body: `
<h2 id="split">How pay works</h2>
<p>Customers name their price. On every job, the driver gets <b>80% of the offer</b>, the full <b>$10 call-out fee</b>, and <b>every dollar of tips</b>. You see your exact pay before you accept.</p>
<table><tr><th>Typical two-car driveway</th><th></th></tr>
<tr><td>Customer's offer (recommended)</td><td>$${EX.offer}</td></tr>
<tr><td>Your 80%</td><td>$${Math.round(EX.offer * 0.8)}</td></tr>
<tr><td>Call-out fee</td><td>$10</td></tr>
<tr><td><b>You make, before tips</b></td><td><b>$${DRV}</b></td></tr></table>
<h2 id="storm">What a storm night can look like</h2>
<p>Pay per storm depends on how many jobs you do per hour, which mostly comes down to drive time between jobs. Jobs close together go fast. Here's the math at an average of about $${DRV} per job:</p>
<table><tr><th>Hours out</th><th>Jobs per hour</th><th>Jobs</th><th>Before costs</th></tr>
${[[4, 2], [6, 2], [6, 3], [8, 2.5]].map(([h, r]) => `<tr><td>${h}</td><td>${r}</td><td>${Math.round(h * r)}</td><td>$${(Math.round(h * r) * DRV).toLocaleString()}</td></tr>`).join("")}</table>
<p>These are examples, not promises. Real pay depends on how many customers book in your area and which jobs you take. Use the calculator on the <a href="/drive.html">Drive page</a> to try your own numbers.</p>
<h2 id="costs">What to subtract</h2>
<ul><li><b>Fuel</b>, and more of it than normal driving.</li><li><b>Wear</b>: plowing is hard on transmissions, front ends and the blade's cutting edge.</li><li><b>Insurance</b> that actually covers plowing for pay.</li><li><b>Taxes</b>: plan to set aside part of every payout. The DRIFT app logs your miles on jobs, which can lower your tax bill.</li></ul>
<h2 id="more">How to make more</h2>
<ul><li><b>Set a tight home zone</b> so you're not driving across town between jobs.</li><li><b>Build a scheduled route</b> the night before a storm.</li><li><b>Earn regulars</b>: customers who favorite you get you first for 2 minutes.</li><li><b>Level up</b>: Elite drivers get a head start on new jobs in their zone.</li></ul>`,
    faq: [["Do drivers set their own prices?", "Customers make an offer based on a recommended price. You decide which offers to take."], ["When do I get paid?", "Every week. DRIFT sends your pay by Venmo, Cash App, Apple Cash or PayPal."]],
    related: ["learn/how-to-start-a-snow-plow-business-duluth-mn", "learn/snow-plowing-taxes-minnesota-wisconsin", "plow-jobs-duluth-mn"],
  }),
  art({
    slug: "learn/snow-plow-insurance-minnesota", cat: "For plow operators", audience: "driver",
    short: "Snow plow insurance in Minnesota", cardText: "Why personal auto often won't cover plowing for pay, and what to ask an agent.",
    title: "Snow Plow Insurance in Minnesota: What Side-Gig Plowers Need",
    description: "Plowing for pay in Minnesota? Many personal auto policies exclude it. What commercial auto and general liability cover, and what to ask your insurance agent.",
    h1: "Snow plow insurance <em>in Minnesota</em>", h1Plain: "Snow plow insurance in Minnesota",
    lead: "If you plow for money, your personal policy may not cover you. Here's what to know before your first paid job.",
    body: `
<h2 id="gap">The gap most people miss</h2>
<p>Many personal auto policies exclude business use, and plowing often gets called out specifically. If you hit a garage door, a car or a person while plowing for pay, you could find out after the fact that you're not covered.</p>
<h2 id="types">The coverage to ask about</h2>
<h3>Commercial auto</h3>
<p>Covers the truck while you're using it for business, including accidents on the road between jobs. Ask whether the plow attachment itself is covered.</p>
<h3>General liability</h3>
<p>Covers damage you cause to someone else's property or injuries on the job site, like a clipped mailbox, a cracked curb or a gouged lawn. This is the one that matters most when the blade is down.</p>
<h3>Equipment</h3>
<p>Some policies cover the plow and other gear against damage or theft.</p>
<h2 id="ask">Questions to ask your agent</h2>
<ul><li>Does my policy cover plowing snow for pay, through an app?</li><li>Am I covered driving between jobs, not just while plowing?</li><li>What are the limits for property damage and injury?</li><li>Is the plow covered?</li><li>Does it matter if I'm an LLC or a sole proprietor?</li></ul>
<h2 id="drift">What DRIFT does and doesn't do</h2>
<p>DRIFT doesn't provide insurance for drivers. Drivers are independent businesses and are responsible for their own coverage. You can compare snow-plowing business coverage online at <a href="https://www.nextinsurance.com/" target="_blank" rel="noopener noreferrer">NEXT Insurance</a> or ask a local agent.</p>
<div class="callout"><p><b>Not insurance advice.</b> Talk to a licensed insurance agent about your truck, your work and your state.</p></div>`,
    related: ["learn/how-to-start-a-snow-plow-business-duluth-mn", "learn/how-much-do-snow-plow-drivers-make-duluth"],
  }),
  art({
    slug: "learn/how-to-price-snow-plowing-jobs", cat: "For plow operators", audience: "driver",
    short: "How to price plowing jobs", cardText: "Area, slope, depth and drive time: pricing that's fair and profitable.",
    title: "How to Price Snow Plowing Jobs (Area, Slope, Depth & Drive Time)",
    description: "How to price residential snow plowing jobs fairly: square footage, slope, snow depth, drive time and minimums, with DRIFT's pricing model as a worked example.",
    h1: "How to price <em>snow plowing jobs</em>", h1Plain: "How to price snow plowing jobs",
    lead: "Guessing loses money on big driveways and loses customers on small ones. Here's how to price by the work.",
    body: `
<h2 id="area">Start with the area</h2>
<p>The plowed area drives the time on site. DRIFT measures it from the customer's outline on a satellite map and recommends a price from a base plus a per-square-foot rate. Past a point, the rate per square foot drops by half so big driveways don't get priced out.</p>
<table><tr><th>Driveway</th><th>Typical recommended total per storm</th></tr>${driveways.map((d) => `<tr><td>${d.label}</td><td>${d.text}</td></tr>`).join("")}</table>
<p>Totals include the $10 call-out fee (which goes to the driver) and DRIFT's $5 booking fee.</p>
<h2 id="slope">Add for slope</h2>
<p>Steep driveways take longer and need more care on the way down. In the app, a moderate or steep slope raises the recommended price.</p>
<h2 id="depth">Add for snow depth</h2>
<p>Deep snow is heavier and slower. A simple rule: about +15% for 4–8 inches, +30% for 8–12 inches and +50% for a foot or more.</p>
<h2 id="drive">Count the drive</h2>
<p>A $50 job 15 minutes away can pay worse per hour than a $40 job next door. Group jobs by area, and on DRIFT set a home zone so you mostly see jobs near you.</p>
<h2 id="minimum">Have a minimum</h2>
<p>Every stop costs you time to get there, set up and leave. A call-out fee or minimum covers it. On DRIFT, every job includes a $10 call-out that goes entirely to the driver.</p>`,
    related: ["learn/how-much-do-snow-plow-drivers-make-duluth", "snow-plowing-cost-duluth"],
  }),
  art({
    slug: "learn/snow-plowing-taxes-minnesota-wisconsin", cat: "For plow operators", audience: "driver",
    short: "Snow plowing taxes (MN & WI)", cardText: "Sales tax vs income tax, self-employment tax, 1099s and the mileage deduction.",
    title: "Is Snow Removal Taxable in MN? Sales Tax, 1099s & Mileage",
    description: "No. Snow plowing and snow removal aren't subject to sales tax in Minnesota or Wisconsin. Here's what you do owe: income tax, self-employment tax, 1099s and the 2026 mileage rate.",
    h1: "Is snow removal <em>taxable in MN?</em>", h1Plain: "Is snow removal taxable in Minnesota?",
    lead: "Short answer: there's no sales tax on snow plowing or snow removal in Minnesota or Wisconsin. But if you're the one doing the plowing, what you earn is taxable income. Here's the difference.",
    facts: [["$0", "Sales tax on snow plowing in MN and WI"], ["15.3%", "Self-employment tax rate (Social Security + Medicare)"], ["76¢", "IRS mileage rate per business mile from July 1, 2026"]],
    body: `
<div class="callout"><p><b>Is snow removal taxable in Minnesota?</b> No sales tax. Minnesota Revenue lists snow plowing and shoveling as non-taxable services, so homeowners shouldn't see sales tax on a plowing bill. Wisconsin is the same. Plow operators still owe income tax and self-employment tax on their profit.</p></div>
<h2 id="sales">Sales tax: plowing isn't taxable</h2>
<p>Minnesota lists snow shoveling and plowing as non-taxable services, and Wisconsin's Department of Revenue says the sale of snow removal services is not taxable. Supplies you buy for the business, like fuel and blades, still get sales tax at the store.</p>
<h2 id="income">Income tax: yes, it's income</h2>
<p>What you earn plowing is business income. You report it on your federal return and your Minnesota or Wisconsin return, and you only pay tax on your <b>profit</b>: what you earned minus your business expenses.</p>
<h2 id="se">Self-employment tax</h2>
<p>As an independent contractor, no one is withholding Social Security and Medicare for you, so you pay self-employment tax on your profit. The rate is <b>15.3%</b> (12.4% Social Security plus 2.9% Medicare).</p>
<h2 id="1099">1099s and quarterly payments</h2>
<p>Your DRIFT pay is contractor income, so you may get a 1099 for it. You owe tax on your profit either way. If you expect to owe a meaningful amount, the IRS expects estimated tax payments during the year rather than all at once in April.</p>
<h2 id="mileage">The mileage deduction</h2>
<p>Business miles are deductible. The IRS standard mileage rate for 2026 was <b>72.5¢ a mile</b> from January 1, raised to <b>76¢ a mile from July 1, 2026</b>. The DRIFT driver app logs miles on each job and lets you download the year as a spreadsheet.</p>
<div class="callout"><p><b>Not tax advice.</b> Talk to a tax pro about your situation, especially if you sell other services too.</p></div>`,
    faq: [
      ["Is snow removal taxable in Minnesota?", "No. Minnesota Revenue lists snow plowing and shoveling as non-taxable services, so there's no sales tax on a snow removal bill. Supplies a plow business buys, like fuel and blades, are still taxed at the store."],
      ["Is snow removal taxable in Wisconsin?", "No. Wisconsin's Department of Revenue says the sale of snow removal services is not taxable."],
      ["Do I pay taxes on snow plowing income?", "Yes. Plowing income is business income. You pay income tax and 15.3% self-employment tax on your profit, after expenses like fuel, repairs and business miles."],
      ["Will I get a 1099 for plowing with DRIFT?", "Your DRIFT pay is contractor income, so you may get a 1099 for it. You owe tax on your profit either way."],
    ],
    related: ["learn/how-much-do-snow-plow-drivers-make-duluth", "learn/how-to-start-a-snow-plow-business-duluth-mn"],
    sources: [SRC.mnSales, SRC.wiSales, SRC.se, SRC.est, SRC.mileage, SRC.mileageJuly],
  }),
  art({
    slug: "learn/can-you-pass-a-snow-plow-minnesota", cat: "For homeowners",
    short: "Can you pass a snow plow?", cardText: "What Minnesota law says, when it's OK, and why MnDOT says to stay back.",
    title: "Can You Pass a Snow Plow in Minnesota? What the Law Says",
    description: "Is it legal to pass a snow plow in Minnesota? No law bans it, but the normal passing rules apply and MnDOT says to stay back. When it's OK, when it isn't, and the move-over law.",
    h1: "Can you pass a <em>snow plow?</em>", h1Plain: "Can you pass a snow plow in Minnesota?",
    lead: "Stuck behind a plow on Skyline or Highway 53? Here's what Minnesota law actually says, when passing is OK, and why it's usually better to wait.",
    facts: [["No law", "Specifically bans passing a plow in Minnesota"], ["~100", "MnDOT plow crashes a season, most while passing (reported)"], ["10 ft", "How far a plow's blade can stick out"]],
    body: `
<div class="callout"><p><b>Short answer:</b> yes, it can be legal. No Minnesota law specifically bans passing a snow plow. But the normal passing rules still apply, and MnDOT's advice is that most of the time it's safer to stay back.</p></div>
<h2 id="law">What the law says</h2>
<p>Snow plows aren't emergency vehicles, and Minnesota's statutes don't have a rule just for passing them. When you pass one, the same rules apply as for any vehicle (Minnesota Statutes 169.18):</p>
<ul>
<li>Pass on the <b>left</b> at a safe distance.</li>
<li>Don't cross the center line when you can't see clearly for 700 feet ahead, within 100 feet of an intersection in town, or in a no-passing zone.</li>
<li>Passing on the <b>right</b> is only allowed in limited cases, like on a road with two or more clear lanes going your way, and <b>never on the shoulder</b>, paved or not.</li>
</ul>
<h2 id="stopped">Plow stopped with its lights on? Move over</h2>
<p>Minnesota's move-over law covers road maintenance vehicles that are stopped with their flashing or warning lights on. Move over a lane if you safely can. If you can't, slow down until you're past.</p>
<h2 id="risky">Why passing is risky</h2>
<p>MnDOT has told reporters its plows are in about 100 crashes a season, and that most happen when drivers try to pass. A few reasons:</p>
<ul>
<li><b>The blade is wider than it looks.</b> Front and wing blades can stick out up to about 10 feet, and they can be hidden in the snow cloud.</li>
<li><b>You can't see.</b> A working plow throws up a cloud of snow. Driving into it means driving blind.</li>
<li><b>The road ahead is worse.</b> Behind the plow is the cleared, salted lane. In front of it is the snow it hasn't gotten to yet.</li>
<li><b>They're huge.</b> A fully loaded plow truck can weigh tens of thousands of pounds and needs a lot of room to stop.</li>
</ul>
<h2 id="tips">How to drive around plows</h2>
<ul>
<li><b>Stay back.</b> MnDOT's rule of thumb, as reported by the Star Tribune, is at least 10 car lengths.</li>
<li><b>Only pass when it's clearly safe:</b> dry pavement, good visibility, the plow over to one side and plenty of room. MnDOT has said that's an OK time to pass.</li>
<li><b>Give them room at intersections.</b> Plows turn wide and sometimes back up.</li>
<li><b>Be patient.</b> A plow usually pulls over or turns off within a few miles.</li>
</ul>
<h2 id="driveway">The city plow won't do your driveway</h2>
<p>City and county plows clear the street, and they often leave a heavy ridge of snow across the end of your driveway. On DRIFT you can book a ${L("snow-plowing-duluth-mn", "local plow in Duluth")} or a nearby town to clear your driveway and that end-of-driveway ridge, or a ${L("car-dig-out-duluth", "car dig-out")} if your car got buried. Parking on the street? Check ${L("guides/duluth-winter-parking", "Duluth's alternate side parking schedule")}.</p>
<div class="callout"><p><b>Not legal advice.</b> Traffic laws change. Check the statute or ask local law enforcement if you're unsure.</p></div>`,
    faq: [
      ["Is it illegal to pass a snow plow in Minnesota?", "No law specifically bans it. The normal passing rules apply: pass on the left, only where passing is allowed and you can see far enough ahead, and never on the shoulder. MnDOT says it's usually safer to stay back."],
      ["Can you pass a snow plow on the right?", "Only where Minnesota allows passing on the right, like a road with two or more clear lanes going your way. Never on the shoulder. Plow blades can stick out about 10 feet, so it's risky either way."],
      ["How far should you stay behind a snow plow?", "MnDOT's rule of thumb, as reported by the Star Tribune, is at least 10 car lengths. That keeps you out of the snow cloud and gives you room to stop."],
      ["Do you have to move over for a snow plow?", "If it's stopped with its flashing or warning lights on, yes. Minnesota's move-over law covers road maintenance vehicles. Move over a lane if you safely can, or slow down until you're past."],
    ],
    related: ["guides/duluth-winter-parking", "learn/when-to-plow-during-a-snowstorm", "car-dig-out-duluth"],
    sources: [SRC.mnPass, SRC.cbsPlow, SRC.stribPlow],
  }),
  art({
    slug: "learn/per-storm-vs-seasonal-snow-plowing-contract", cat: "For homeowners",
    short: "Per storm vs seasonal contract", cardText: "Which costs less in a Duluth winter, and when a contract makes sense.",
    title: "Per-Storm vs Seasonal Snow Plowing Contract in Duluth",
    description: "Seasonal snow plowing contract or pay per storm? How to compare them in Duluth, where snowfall swings from light winters to 100+ inches.",
    h1: "Per storm vs <em>seasonal contract</em>", h1Plain: "Per-storm vs seasonal snow plowing contract",
    lead: "A seasonal contract is a bet on how much it'll snow. Here's how to figure out which way to go in Duluth.",
    facts: [["90\"", "Normal Duluth snowfall per winter, 1991–2020"], ["140\"", "Duluth's snowiest winter, 2022–23"]],
    body: `
<h2 id="how">How each one works</h2>
<p><b>Seasonal contract:</b> one price for the winter, usually paid up front or in installments, and the company plows when snow passes a trigger depth. <b>Per storm:</b> you pay only when you book a plow.</p>
<h2 id="math">The math</h2>
<p>Divide a contract price by the number of times you'd realistically need plowing. Duluth averages about 90 inches of snow a season, but it swings a lot: a record 140.1 inches in 2022–23, then 38.7 the next winter. In a light winter, a contract can work out to a lot per plow. In a huge winter it can be a good deal.</p>
<p>Per storm, most two-car driveways come in around ${R(1)} with DRIFT, and you decide each time whether it's worth it or whether you'll grab the shovel. ${L("snow-plowing-cost-duluth", "See prices by driveway size")}.</p>
<h2 id="contract">When a contract makes sense</h2>
<ul><li>You want zero decisions all winter.</li><li>You need plowing on every snowfall, even small ones, no matter what.</li><li>You found a contract with a fair per-visit price and a low trigger depth.</li></ul>
<h2 id="perstorm">When per storm makes sense</h2>
<ul><li>You clear small snows yourself and want help with the big ones.</li><li>You don't want to pay for snow that doesn't fall.</li><li>You want to see the driver coming, get photos, and never sign anything.</li></ul>
<p>With DRIFT you can also ${L("faq", "schedule a plow before a storm")}, so you get some of the "it just happens" feeling of a contract without paying for a whole season. See how it works for ${L("snow-plowing-duluth-mn", "snow plowing in Duluth")} or ${L("snow-removal-superior-wi", "snow removal in Superior")}.</p>`,
    related: ["snow-plowing-cost-duluth", "learn/get-your-driveway-ready-for-winter"],
    sources: [SRC.nws, SRC.records, SRC.seasons],
  }),
  art({
    slug: "learn/get-your-driveway-ready-for-winter", cat: "For homeowners",
    short: "Get your driveway ready for winter", cardText: "Stakes, hazards, where the snow goes: prep that prevents damage.",
    title: "Get Your Driveway Ready for Snow Plowing (Duluth Checklist)",
    description: "A pre-winter checklist for Duluth homeowners: mark driveway edges, flag hazards, plan where the snow goes and avoid plow damage to curbs, lawns and landscaping.",
    h1: "Get your driveway <em>ready for winter</em>", h1Plain: "How to get your driveway ready for snow plowing",
    lead: "Ten minutes in the fall saves a cracked curb, a torn-up lawn or a buried well cap in January.",
    body: `
<h2 id="edges">Mark the edges</h2>
<p>Once the snow is down, nobody can see where the driveway ends and the lawn begins. Driveway stakes or reflective markers along the edges (and at any sharp turns) keep the blade on the pavement.</p>
<h2 id="hazards">Flag anything a plow could hit</h2>
<ul><li>Curbs and raised or broken concrete</li><li>Well caps, septic and valve covers</li><li>Landscape edging, rocks and lighting</li><li>Sprinkler heads and anything left outside</li></ul>
<p>On DRIFT you mark these once on your property map with pins, lines and areas, and every driver sees them before they accept.</p>
<h2 id="pile">Decide where the snow goes</h2>
<p>Pick a spot on your own property with room for a whole winter of piles, away from where melt will run back across the driveway and refreeze. In Duluth, snow can't go into the street or alley.</p>
<h2 id="clear">Clear the way before a storm</h2>
<ul><li>Move cars to one side of the driveway or off it if you can.</li><li>Bring in trash cans, hoses and decorations.</li><li>Don't forget the sidewalk: Duluth gives you 24 hours after the snow stops. ${L("guides/duluth-sidewalk-snow-rules", "See the rules")}.</li></ul>
<h2 id="map">Map it once</h2>
<p><a href="/?go=book">Map your driveway on DRIFT</a> before the first storm. When it snows, booking a ${L("snow-plowing-duluth-mn", "Duluth plow")} is one tap. Long or gravel drive? See ${L("snow-plowing-hermantown-mn", "Hermantown")} and ${L("snow-plowing-esko-mn", "Esko")}.</p>`,
    related: ["learn/when-to-plow-during-a-snowstorm", "guides/duluth-sidewalk-snow-rules"],
    sources: [SRC.duluthSnow],
  }),
  art({
    slug: "learn/when-to-plow-during-a-snowstorm", cat: "For homeowners",
    short: "When to plow in a snowstorm", cardText: "During the storm or after? Timing for Duluth's long lake-effect storms.",
    title: "When Should You Plow Your Driveway During a Snowstorm?",
    description: "Should you plow during a snowstorm or wait until it's over? Timing tips for Duluth's long lake-effect storms, deep snow, city plow berms and sidewalks.",
    h1: "When to plow <em>during a snowstorm</em>", h1Plain: "When should you plow your driveway during a snowstorm?",
    lead: "Plow too early and you'll do it twice. Wait too long and it's heavy, packed and harder to clear. Here's how to time it.",
    body: `
<h2 id="depth">Watch the depth</h2>
<p>A few inches is easy to clear any time. Past about 8 inches, snow gets heavy and slow to move, and the cost goes up with it. If a long storm is going to drop a foot or more, one clearing partway through and another at the end can be easier on everyone than one giant job.</p>
<h2 id="leave">Plow before you need to leave</h2>
<p>If you have to get out in the morning, book or schedule a plow for the early window rather than waiting for the storm to fully end. With DRIFT you can ${L("snow-plowing-duluth-mn", "schedule a Duluth plow")} for a 2-hour window up to 6 days ahead.</p>
<h2 id="berm">Wait for the city plow, if you can</h2>
<p>City plows push a ridge of snow across the end of driveways. If the street hasn't been plowed yet, clearing the end of your driveway now means doing it again later. Here's ${L("guides/when-will-duluth-plow-my-street", "when Duluth plows each street")} and ${L("guides/who-plows-my-road-hermantown", "who plows Hermantown roads")}.</p>
<h2 id="refreeze">Don't let it sit and pack down</h2>
<p>Snow that gets driven on or sits through a thaw and refreeze turns into ice that a plow can't scrape off. Clearing within a day keeps it from turning into a skating rink.</p>
<h2 id="sidewalk">Remember the sidewalk clock</h2>
<p>In Duluth and Superior you have 24 hours after the snow stops to clear the sidewalk. In Proctor it's ${L("guides/proctor-sidewalk-snow-rules", "only 12")}. ${L("snow-shoveling-duluth-mn", "Add shoveling")} to the same booking.</p>`,
    related: ["learn/get-your-driveway-ready-for-winter", "car-dig-out-duluth"],
    sources: [SRC.duluthSnow, SRC.superior],
  }),
  art({
    slug: "learn/snowblower-vs-plow-service", cat: "For homeowners",
    short: "Snowblower or plow service?", cardText: "Time, hills, storage and upkeep: how to decide.",
    title: "Snowblower vs Plow Service in Duluth: How to Decide",
    description: "Buy a snowblower or pay for a plow service? Compare time, effort, hills, storage, upkeep and cost for a Duluth driveway.",
    h1: "Snowblower <em>or plow service?</em>", h1Plain: "Snowblower vs plow service",
    lead: "Both work. The right one depends on your driveway, your schedule and how many winters you plan to spend at the end of a handle.",
    body: `
<h2 id="time">Time</h2>
<p>A snowblower on a two-car driveway can mean an hour or more in a deep storm, plus the end-of-driveway berm the city plow leaves behind. A plow truck clears the same driveway in a fraction of that.</p>
<h2 id="hills">Hills</h2>
<p>Duluth's steep driveways are hard work with a snowblower, especially going uphill in heavy snow. A plow pushes it downhill to wherever you've marked.</p>
<h2 id="cost">Cost</h2>
<p>A snowblower is an up-front purchase plus gas, oil, shear pins, belts and storage. A plow service is pay as you go. With DRIFT, most two-car driveways come in around ${R(1)} per storm, and you only book the storms you don't want to handle. ${L("snow-plowing-cost-duluth", "See prices by size")}.</p>
<h2 id="both">The best answer is often both</h2>
<p>Lots of people blow out the small snows themselves and book a plow for the big ones, the heavy wet ones, or when they're out of town. That's exactly what per-storm ${L("snow-plowing-duluth-mn", "snow plowing in Duluth")} is for. No plow needed for the walks? Someone can ${L("snow-shoveling-duluth-mn", "shovel or snowblow")} just those.</p>`,
    related: ["learn/per-storm-vs-seasonal-snow-plowing-contract", "snow-plowing-cost-duluth"],
  }),
  art({
    slug: "learn/my-plow-guy-didnt-show-up", cat: "For homeowners",
    short: "Plow guy didn't show up?", cardText: "Snowed in and your usual plow is a no-show? How to get cleared today.",
    title: "Your Plow Guy Didn't Show Up? How to Get Plowed Today",
    description: "Snowed in and your regular plow driver is a no-show, out of town or not answering? Here's how to get your Duluth driveway cleared today, no contract.",
    h1: "Plow guy <em>didn't show?</em>", h1Plain: "Your plow guy didn't show up?",
    lead: "It happens every storm: your usual plow is sick, out of town, overbooked or just not answering. Here's how to get cleared without waiting on them.",
    body: `
<h2 id="why">Why it happens</h2>
<p>Most driveway plowing in the Northland is one person with one truck. When a big storm hits, they're slammed, and if they're sick, broken down or out of town, everyone on their list waits. A seasonal contract doesn't help if the person holding it can't get to you.</p>
<h2 id="now">How to get plowed now</h2>
<p>DRIFT is built for exactly this. You don't need a contract or a relationship with a driver. Map your driveway, name a price, and your request goes out to every local plow operator nearby. Whoever's free and close accepts it, and you watch the truck come to you on the map.</p>
<p>You can book ${L("snow-plowing-duluth-mn", "snow plowing in Duluth")}, ${L("snow-removal-superior-wi", "Superior")}, ${L("snow-plowing-hermantown-mn", "Hermantown")}, ${L("snow-plowing-proctor-mn", "Proctor")}, ${L("snow-plowing-cloquet-mn", "Cloquet")} and ${L("snow-plowing-esko-mn", "Esko")}.</p>
<h2 id="faster">Getting picked up faster in a storm</h2>
<p>On a busy storm night, offering a little more gets you accepted first. You can also schedule a 2-hour window ahead of the next storm so you're not scrambling. Either way, you're charged only after the job is done, with before-and-after photos.</p>
<h2 id="backup">Keep it as your backup</h2>
<p>Plenty of people keep their regular plow and use DRIFT only when that person can't make it. Set your property up once now, while it's calm, and it's ready the next time you're snowed in and nobody's answering.</p>`,
    related: ["snow-plowing-duluth-mn", "car-dig-out-duluth"],
    sources: [SRC.duluthSnow],
  }),
  art({
    slug: "learn/how-much-snow-before-you-plow", cat: "For homeowners",
    short: "How much snow before you plow?", cardText: "When it's worth plowing vs. shoveling, and the depth where it pays off.",
    title: "How Much Snow Before You Should Plow Your Driveway?",
    description: "How many inches of snow is worth plowing vs. shoveling? Depth guidance for Duluth driveways, wet vs. dry snow, and when to book a plow.",
    h1: "How much snow <em>before you plow?</em>", h1Plain: "How much snow before you should plow?",
    lead: "A dusting you can sweep. A foot you shouldn't be shoveling by hand. Here's where the line is, and why the kind of snow matters as much as the depth.",
    body: `
<h2 id="rule">The rough rule</h2>
<p>For most people, 2 inches or less is easy to shovel or sweep, 2 to 6 inches is the judgment zone, and once you're past about 6 inches — especially wet, heavy snow — a ${L("snow-plowing-duluth-mn", "Duluth snow plow")} or ${L("learn/snowblower-vs-plow-service", "snowblower")} saves your back and your morning. In a storm forecast to drop a foot or more, booking a plow is usually the easy call.</p>
<h2 id="wet">Wet snow vs. dry snow</h2>
<p>Depth isn't the whole story. Four inches of wet, slushy lake-effect snow weighs far more than four inches of light, dry snow and is much harder to move by hand. When the temperature's near freezing and the snow is heavy, plow sooner than the inches alone would suggest.</p>
<h2 id="pack">Don't let it pack down</h2>
<p>Snow that gets driven over or sits through a thaw and refreeze turns to ice a plow can't fully scrape. Clearing within about a day keeps the driveway from turning into a rink.</p>
<h2 id="book">Booking by depth on DRIFT</h2>
<p>DRIFT's suggested price already scales with depth — up about 15% for 4–8 inches, 30% for 8–12 inches and 50% for a foot or more — so a deep storm costs more because it's more work, and a light one costs less. You decide each storm whether it's worth booking. ${L("snow-plowing-cost-duluth", "See how pricing works")}.</p>`,
    related: ["learn/when-to-plow-during-a-snowstorm", "snow-plowing-cost-duluth"],
    sources: [SRC.duluthSnow],
  }),
];

// ============================================================ Duluth neighborhoods
const hood = (o) => ({
  kind: "hood", prices: driveways, place: "Duluth", geoRegion: "US-MN",
  crumbs: [["Home", "/"], ["Duluth, MN", "/snow-plowing-duluth-mn/"], [o.short, null]],
  areaServed: [[o.short, "hood"]], priceFrom: estimateRange(SIZES[0].sqft).lo,
  serviceName: `Snow plowing in ${o.short}, Duluth`, related: ["snow-plowing-duluth-mn", "guides/duluth-sidewalk-snow-rules"],
  sources: [SRC.duluthSnow, SRC.duluthFaq, SRC.duluthParking],
  costPage: "snow-plowing-cost-duluth",
  ...o,
});
const HOOD_FAQ = (n) => [
  [`Do you plow in ${n}?`, `Yes. Map your driveway once and book a local plow any time it snows in ${n}.`],
  [`How much does plowing cost in ${n}?`, `Most single-car driveways come in around ${R(0)} and two-car driveways around ${R(1)} per storm, including fees. Steep drives and deep snow cost a bit more.`],
];
const HOODS = [
  hood({
    slug: "snow-plowing-duluth-mn/park-point", short: "Park Point",
    title: "Snow Plowing on Park Point, Duluth | DRIFT",
    description: "On-demand driveway plowing on Park Point (Minnesota Point) in Duluth. Map your driveway once, book any storm, track your plow over the bridge.",
    h1: "Snow plowing on <em>Park Point</em>", h1Plain: "Snow plowing on Park Point",
    lead: "Out past the Aerial Lift Bridge, driveways are close to the lake and the wind. Map yours once and book a plow any storm.",
    localTitle: "Plowing <em>past the bridge</em>",
    local: `<p><b>One road, one bridge.</b> Park Point is a long, narrow sandbar, and every plow coming from the mainland crosses the Aerial Lift Bridge. In shipping season the bridge lifts for boats, which can hold a driver up for a few minutes. The live map shows you exactly where yours is.</p>
<p><b>Out here it's drifting as much as snowfall.</b> With open water on both sides, wind can fill a driveway back in after it's been cleared. If it's still blowing, it's often worth waiting for the wind to drop, or scheduling a 2-hour window for the next morning.</p>
<p><b>Sand and soft edges.</b> Pin the edges of your driveway, any dune grass or landscaping, and anything low to the ground so the blade stays on the surface. Add a note if there's a spot where piled snow will just blow back.</p>
<p><b>Flat is cheaper.</b> Most lots here are flat, so there's no slope added to the suggested price.</p>`,
    faq: [["Should I wait for the wind to stop before booking on Park Point?", "If you can, yes. Drifting can refill a cleared driveway. You can schedule a 2-hour window up to 6 days ahead instead of booking right away."],
    ["Can the lift bridge delay my plow?", "During shipping season it can, by a few minutes. You can watch your driver on the live map the whole way."],
    ...HOOD_FAQ("Park Point")],
    related: ["snow-plowing-cost-duluth", "snow-shoveling-duluth-mn", "snow-plowing-duluth-mn/lakeside", "snow-plowing-duluth-mn/hillside"],
  }),
  hood({
    slug: "snow-plowing-duluth-mn/hillside", short: "Hillside",
    title: "Snow Plowing Hillside, Duluth | Steep Driveways | DRIFT",
    description: "Driveway and sidewalk snow plowing in Duluth's Central and East Hillside, built for steep driveways, alleys and the 24-hour sidewalk rule.",
    h1: "Snow plowing in the <em>Hillside</em>", h1Plain: "Snow plowing in the Hillside",
    lead: "Steep streets, tight alley garages and stairs to the sidewalk. Mark it once and book a plow that knows what it's getting into.",
    localTitle: "Built for <em>steep</em>",
    local: `<p><b>Steep changes the job.</b> The Central and East Hillside climb straight up from the lake, and plenty of driveways and aprons are steep. When you set up, mark how steep yours is. The suggested price goes up a little so drivers want the job, and they see the slope before they accept.</p>
<p><b>Alleys get plowed last.</b> A lot of Hillside garages open onto an alley, and alleys are the city's lowest priority: the goal is passable within <b>56 hours</b> after the snow stops, compared with 48 for residential streets. Outline your apron and parking pad so your part is done, and don't push it into the alley. That's against city rules. <a href="/guides/when-will-duluth-plow-my-street/">See the city's plowing order</a>.</p>
<p><b>Stairs count too.</b> Many homes here sit above the sidewalk. You can map the steps and front walk and <a href="/snow-shoveling-duluth-mn/">add shoveling</a>, with optional ice melt, to the same booking.</p>
<p><b>Tight lots.</b> When there isn't much yard, tell your driver where the pile can go before they start. A quick note does it.</p>`,
    faq: [["Can a plow handle a steep Hillside driveway?", "Usually. Mark the slope when you set up and drivers see it before they accept, so the one who takes it knows what it is."],
    ["When does the city plow Hillside alleys?", "After main roads and residential streets. Duluth's goal is to have alleys passable within 56 hours after the snow stops."],
    ...HOOD_FAQ("the Hillside")],
    related: ["snow-plowing-cost-duluth", "snow-shoveling-duluth-mn", "snow-plowing-duluth-mn/lincoln-park", "snow-plowing-duluth-mn/kenwood"],
  }),
  hood({
    slug: "snow-plowing-duluth-mn/duluth-heights", short: "Duluth Heights",
    title: "Snow Plowing Duluth Heights | On-Demand | DRIFT",
    description: "On-demand driveway plowing in Duluth Heights and over the hill. Map your driveway once, name your price, track your plow live.",
    h1: "Snow plowing in <em>Duluth Heights</em>", h1Plain: "Snow plowing in Duluth Heights",
    lead: "Up over the hill it's often colder, and wider driveways mean bigger jobs. Map yours and get a fair recommended price every storm.",
    localTitle: "Plowing <em>over the hill</em>",
    local: `<p><b>More snow than the lakeshore.</b> Duluth's official snowfall is measured nearby at the airport, where the normal is <b>90.2 inches a winter</b>. The top of the hill gets roughly 20 to 30 inches more in a season than the lakefront, so what looks like a light storm downtown can be a real one up here.</p>
<p><b>It also sticks around.</b> It's usually colder over the hill, so snow that turns to slush by the lake stays snow in the Heights.</p>
<p><b>Wider driveways, fair price.</b> The suggested price comes from the area you outline, and the rate per square foot drops on big driveways so a two- or three-car pad doesn't get priced out. <a href="/snow-plowing-cost-duluth/">See prices by size</a>.</p>
<p><b>Need out early?</b> Schedule a 2-hour window the night before. If you're near the city line, the <a href="/snow-plowing-hermantown-mn/">Hermantown page</a> covers its different parking rules.</p>`,
    sources: [SRC.nws, ["Duluth snowfall by elevation", "https://snincr.net/winter_profiles/DuluthMN.html"], SRC.duluthSnow],
    faq: [["Does Duluth Heights get more snow than downtown?", "Often, yes. The official station up at the airport averages 90.2 inches a winter, and that's higher than most of the city usually gets. Totals vary storm by storm."],
    ["Can I get plowed before work?", "Schedule a 2-hour window up to 6 days ahead. Your card is held when you book and only charged when it's done."],
    ...HOOD_FAQ("Duluth Heights")],
    related: ["snow-plowing-cost-duluth", "snow-shoveling-duluth-mn", "snow-plowing-duluth-mn/kenwood", "snow-plowing-duluth-mn/woodland"],
  }),
  hood({
    slug: "snow-plowing-duluth-mn/lakeside", short: "Lakeside",
    title: "Snow Plowing in Lakeside & Lester Park, Duluth | DRIFT",
    description: "On-demand driveway and sidewalk plowing in Lakeside and Lester Park in Duluth's east end. Map it once, book any storm, pay when it's done.",
    h1: "Snow plowing in <em>Lakeside</em>", h1Plain: "Snow plowing in Lakeside and Lester Park",
    lead: "Driveways, alley garages and sidewalks in Duluth's east end, cleared by local plow operators when you need it.",
    localTitle: "Plowing the <em>east end</em>",
    local: `<p><b>Two clocks start when it snows.</b> Lakeside and Lester Park are mostly homes with a driveway or alley garage and a sidewalk out front. You need the car out, and Duluth gives you <b>24 hours</b> after the snow stops to clear the walk.</p>
<p><b>One booking covers both.</b> Outline the driveway, then add the sidewalk, front walk or steps. It goes out as one job, and you only pay the call-out and booking fee once. <a href="/snow-shoveling-duluth-mn/">See shoveling prices</a>.</p>
<p><b>Corner lot?</b> You're responsible for the full width of the walk on every side with a sidewalk, plus the curb cuts at the corner, down to the gutter. Map both sides.</p>
<p><b>Lake snow can be heavy.</b> Near the water, storms that hover around freezing drop wet snow that's hard to move by hand. Four inches of that is a different morning than four inches of powder. <a href="/learn/how-much-snow-before-you-plow/">When is it worth plowing?</a></p>`,
    faq: [["Can I add my sidewalk to a driveway plow in Lakeside?", "Yes. Outline both and book them together. You pay the call-out and booking fee once."],
    ["I'm on a corner lot. What do I have to clear?", "The full width of the sidewalk on every side of your property, plus the curb cuts and crosswalk down to the gutter, within 24 hours after the snow stops."],
    ...HOOD_FAQ("Lakeside and Lester Park")],
    related: ["snow-plowing-cost-duluth", "snow-shoveling-duluth-mn", "snow-plowing-duluth-mn/congdon", "snow-plowing-duluth-mn/woodland"],
  }),
  hood({
    slug: "snow-plowing-duluth-mn/west-duluth", short: "West Duluth",
    title: "Snow Plowing West Duluth | Spirit Valley & Denfeld | DRIFT",
    description: "On-demand driveway plowing in West Duluth, Spirit Valley, Denfeld and nearby. Map your driveway, name your price, pay only when it's done.",
    h1: "Snow plowing in <em>West Duluth</em>", h1Plain: "Snow plowing in West Duluth",
    lead: "Spirit Valley, Denfeld and the neighborhoods around them. Book a local plow any storm, no contract.",
    localTitle: "Plowing <em>West Duluth</em>",
    local: `<p><b>Garage off the alley?</b> West Duluth's grid of streets and alleys means a lot of garages and parking pads out back. Outline exactly what you want cleared, including the apron, and drivers see it before they accept. The city plows alleys last, with a goal of <b>56 hours</b> after the snow stops.</p>
<p><b>Street parking switches weekly.</b> Duluth's alternate side parking changes over every Sunday from 4 to 8 p.m., and in a ${L("guides/duluth-snow-emergency", "snow emergency")} you have to move again. A cleared pad out back takes you out of that game. ${L("guides/duluth-winter-parking", "See this week's side")}.</p>
<p><b>Spirit Valley, Denfeld, Morgan Park and beyond.</b> Requests from the west end also reach operators working ${L("snow-plowing-proctor-mn", "Proctor")}, right up the hill.</p>
<p><b>Buried at the curb?</b> If the plow beat you to it, book a ${L("car-dig-out-duluth", "car dig-out")} on its own or with your driveway.</p>`,
    faq: [["Do you cover Morgan Park, Gary and Fond du Lac?", "Yes. DRIFT covers the whole city of Duluth. Type in your address and your map opens on your house."],
    ["Can you clear a parking pad off the alley?", "Yes. Outline the pad and the apron on your map. The snow gets piled on your property, not in the alley."],
    ...HOOD_FAQ("West Duluth")],
    related: ["snow-plowing-cost-duluth", "snow-shoveling-duluth-mn", "snow-plowing-duluth-mn/lincoln-park"],
  }),
  hood({
    slug: "snow-plowing-duluth-mn/woodland", short: "Woodland",
    title: "Snow Plowing in Woodland & Hunters Park, Duluth | DRIFT",
    description: "On-demand driveway plowing in Woodland and Hunters Park in Duluth. Steep and long driveways welcome. Map it once, book any storm.",
    h1: "Snow plowing in <em>Woodland</em>", h1Plain: "Snow plowing in Woodland and Hunters Park",
    lead: "Longer, steeper driveways up the hill. Mark the slope and the hazards once and every storm is one tap.",
    localTitle: "Plowing <em>up the hill</em>",
    local: `<p><b>Longer driveways, more turns.</b> Woodland and Hunters Park have plenty of driveways that are longer or steeper than in town. Both are built into the suggested price: the area comes from your outline and the slope from what you mark.</p>
<p><b>Trees and turnarounds.</b> Wooded lots leave fewer places to put snow by February. Include your turnaround when you outline the drive, and leave a note about which side to stack on so you don't lose it by midwinter.</p>
<p><b>Mark what's under the snow.</b> Retaining walls, boulders, landscaping and the edges of the driveway get pinned on your map once. A few reflective stakes help at night, too. <a href="/learn/get-your-driveway-ready-for-winter/">Driveway prep checklist</a>.</p>
<p><b>Sharing a driveway?</b> One of you can map it and book it. There's no contract for the neighbors to agree on.</p>`,
    faq: [["Do you plow long driveways in Woodland and Hunters Park?", "Yes. The price comes from the area you outline, and the rate per square foot drops on bigger driveways."],
    ["Where will the snow go if my lot is wooded?", "On your property, wherever there's room. Add a note with the side you'd like it stacked on."],
    ...HOOD_FAQ("Woodland and Hunters Park")],
    related: ["snow-plowing-cost-duluth", "snow-shoveling-duluth-mn", "snow-plowing-duluth-mn/kenwood", "snow-plowing-duluth-mn/congdon"],
  }),
  hood({
    slug: "snow-plowing-duluth-mn/congdon", short: "Congdon",
    title: "Snow Plowing in Congdon Park, Duluth | DRIFT",
    description: "On-demand driveway plowing in Congdon Park, Duluth's historic east-end neighborhood. Long and curved driveways, retaining walls and mature landscaping, handled.",
    h1: "Snow plowing in <em>Congdon Park</em>", h1Plain: "Snow plowing in Congdon Park",
    lead: "Big lots, long curved driveways and stone walls along the east end's historic streets. Map yours once and book a plow that knows the terrain.",
    localTitle: "Plowing the <em>historic east end</em>",
    local: `<p><b>Stone walls and curved drives.</b> Congdon is one of Duluth's older, grander neighborhoods, and the driveways show it: long, often curved, bordered by retaining walls, mature trees and landscaping that's easy to catch under snow. That's what the map is for.</p>
<p><b>Mark the walls and edges.</b> Pin the retaining walls, garden borders and the exact edge of the driveway so the blade stays off them. Drivers see every pin before they accept.</p>
<p><b>Brick, pavers or stone?</b> Say so in your note. A driver who knows the surface ahead of time can keep the blade up a little.</p>
<p><b>Bigger driveway, fair price.</b> The rate per square foot drops on larger driveways, so a long Congdon drive doesn't get priced out. Sidewalks, front steps and a long front walk can go on the same booking. <a href="/snow-shoveling-duluth-mn/">See shoveling prices</a>.</p>`,
    faq: [["Can I ask the driver to go easy on pavers or brick?", "Yes. Add a note when you book. Drivers see your notes, map and hazard pins before they accept."],
    ["Can you do the driveway and the front steps?", "Yes. Outline both. It goes out as one job, and you pay the call-out and booking fee once."],
    ...HOOD_FAQ("Congdon Park")],
    related: ["snow-plowing-cost-duluth", "snow-shoveling-duluth-mn", "snow-plowing-duluth-mn/lakeside", "snow-plowing-duluth-mn/woodland"],
  }),
  hood({
    slug: "snow-plowing-duluth-mn/kenwood", short: "Kenwood",
    title: "Snow Plowing in Kenwood, Duluth | Near UMD | DRIFT",
    description: "On-demand driveway and sidewalk plowing in Kenwood near UMD and St. Scholastica in Duluth. Book a local plow any storm, no contract.",
    h1: "Snow plowing in <em>Kenwood</em>", h1Plain: "Snow plowing in Kenwood",
    lead: "Up near UMD and St. Scholastica, a mix of family homes and student rentals. Map your driveway once and book a plow any storm.",
    localTitle: "Plowing <em>near the colleges</em>",
    local: `<p><b>Landlords: do it from your phone.</b> Kenwood sits near UMD and the College of St. Scholastica, with long-time family homes next to student rentals. Set up each address once, book when it snows, and get before and after photos without driving over.</p>
<p><b>Who's on the hook for the sidewalk?</b> Duluth holds the <b>property owner</b> responsible, not the tenant. If a walk isn't cleared after a complaint and a compliance letter, the city can hire it out and charge the property. Add the walk to your plow and it's handled inside the 24 hours. <a href="/guides/duluth-sidewalk-snow-rules/">Full sidewalk rules</a>.</p>
<p><b>Renting?</b> You can book too. There's no contract to sign, so it ends when your lease does. Housemates can split one plow and skip the shoveling argument.</p>
<p><b>Lots of cars?</b> Move them before your driver shows up, or tell them in a note which side to clear first.</p>`,
    faq: [["I own a rental in Kenwood. Can I book without being there?", "Yes. Add the address as its own property and book from your phone. You get before and after photos when it's done."],
    ["Is the tenant or the landlord responsible for shoveling in Duluth?", "The city holds the property owner responsible for the sidewalk. Your lease may assign the work to the tenant, but the city's bill goes to the property."],
    ...HOOD_FAQ("Kenwood")],
    related: ["snow-plowing-cost-duluth", "snow-shoveling-duluth-mn", "snow-plowing-duluth-mn/woodland", "snow-plowing-duluth-mn/duluth-heights"],
  }),
  hood({
    slug: "snow-plowing-duluth-mn/lincoln-park", short: "Lincoln Park",
    title: "Snow Plowing in Lincoln Park, Duluth | West Hillside | DRIFT",
    description: "On-demand driveway and alley plowing in Lincoln Park (the West Hillside) in Duluth. Steep streets, alley garages and sidewalks, cleared on demand.",
    h1: "Snow plowing in <em>Lincoln Park</em>", h1Plain: "Snow plowing in Lincoln Park",
    lead: "The West Hillside's steep streets and alley garages, cleared by a local plow that sees the slope before it accepts.",
    localTitle: "Plowing the <em>West Hillside</em>",
    local: `<p><b>Steep up top, busy down below.</b> Lincoln Park climbs the hill west of downtown, from the shops along Superior Street up to steep residential blocks. Mark your slope and what you want cleared, and drivers see it all before they accept.</p>
<p><b>Small pad? Small price.</b> Plenty of homes here have a one-car pad instead of a full driveway. The suggested price comes from the area you outline, so you're not paying for a suburban driveway you don't have. <a href="/snow-plowing-cost-duluth/">See prices by size</a>.</p>
<p><b>Parking pad in back?</b> Alleys are the last thing the city plows. Clear your pad and apron, and keep the snow out of the alley. Your driver piles it on your lot.</p>
<p><b>On the street instead?</b> Alternate side parking switches Sundays from 4 to 8 p.m. If the plow already buried you, a <a href="/car-dig-out-duluth/">car dig-out</a> is a flat suggested price.</p>`,
    faq: [["Is it worth booking a plow for a one-car pad?", "If the snow is deep or wet, usually. The price is based on the area you outline, so a small pad costs less than a full driveway."],
    ["Can I just get my car dug out in Lincoln Park?", "Yes. Book a car dig-out on its own. It's a flat suggested price, and you can offer more after a big storm."],
    ...HOOD_FAQ("Lincoln Park")],
    related: ["snow-plowing-cost-duluth", "snow-shoveling-duluth-mn", "snow-plowing-duluth-mn/hillside", "snow-plowing-duluth-mn/west-duluth"],
  }),
];

// ============================================================ plow jobs (driver recruiting)
const take = (offer) => Math.round(offer * 0.8) + 10; // driver's 80% + the $10 call-out, when a job is booked on its own
const DIG = digoutPrice(), WALK = sidewalkPrice(60);
const LONG = sidewalkPrice(120);
const TOWNS = [["Duluth", "MN"], ["Hermantown", "MN"], ["Proctor", "MN"], ["Cloquet", "MN"], ["Esko", "MN"], ["Superior", "WI"]];
// Google wants one job per page and no copies: each posting below is a different job or a different place.
const HAND_JOBS = {
  kind: "jobs", audience: "driver", crew: "hand", ref: "job-shovel", slug: "snow-shoveling-jobs-duluth-mn", short: "Snow shoveling jobs in Duluth", place: "Duluth",
  title: "Snow Shoveling Jobs in Duluth, MN | Pick Your Jobs | DRIFT",
  description: "Have a shovel? Get paid to clear sidewalks and steps and dig out cars in Duluth and Superior. See the pay before you accept. No plow truck needed. 18+.",
  h1: "Snow shoveling jobs in <em>Duluth, MN</em>", h1Plain: "Snow shoveling jobs in Duluth, MN",
  lead: "Got a shovel? Pick up paid sidewalk and car dig-out jobs around Duluth and Superior when it snows. You see the job and your pay before you take it.",
  cta: "Sign up to shovel", under: "80% of every offer and all your tips. Free to join.",
  jobPosting: {
    title: "Snow Shoveler (Independent Contractor)", id: "drift-shoveler",
    datePosted: "2026-12-30", validThrough: "2027-04-30T23:59",
    towns: TOWNS,
    description: "<p>Have a shovel? Pick up paid sidewalk shoveling and car dig-out jobs around Duluth, Hermantown, Superior, Cloquet, Proctor and Esko through the DRIFT app. This is independent contractor work: you choose when you work and which jobs you take. Work depends on snow, so hours aren't guaranteed.</p><p><b>Pay:</b> 80% of the customer's offer and 100% of tips, plus a $10 call-out on jobs booked on their own. Pay varies by job and is sent weekly.</p><p><b>What you need:</b> a snow shovel, a driver's license, a smartphone and a way to get to the job. You must be 18 or older. No plow truck or commercial insurance needed. DRIFT doesn't insure your work.</p>",
  },
  facts: [["80%", "Of every offer"], ["100%", "Of tips go to you"], ["18+", "With a driver's license"]],
  body: `
<h2 id="what">What the work is</h2>
<p>Clearing sidewalks, steps, walkways and patios, and digging out cars the city plow buried. You see a map of what to clear and your pay before you accept. Do the job, take before and after photos, and move on.</p>
<h2 id="pay">What it pays</h2>
<p>You keep 80% of the customer's offer and every tip. Jobs booked on their own also pay you a $10 call-out. At DRIFT's suggested prices, before tips:</p>
<ul><li><b>Car dig-out:</b> about $${take(DIG.standardOffer)}–$${take(DIG.offer)}</li><li><b>60 feet of city sidewalk:</b> about $${take(WALK.standardOffer)}–$${take(WALK.offer)}</li></ul>
<p>Customers set the final offer, so real jobs can pay more or less. If shoveling was booked with a driveway plow and you take just the shoveling, the $10 call-out stays with the plow driver.</p>
<h2 id="need">What you need</h2>
<ul><li>A snow shovel</li><li>A driver's license, and a way to get to the job</li><li>A smartphone</li><li>To be 18 or older</li></ul>
<p>Have a snowblower too? ${L("snowblower-jobs-duluth-mn", "See snowblower jobs")}. You don't need a plow truck or commercial insurance. DRIFT doesn't insure you, though, so if you cause damage or hurt someone, you're responsible.</p>
<h2 id="start">How to start</h2>
<ol><li>Create an account and pick <b>Snowblower / shovel</b>.</li><li>Add a photo of your license, how you want to be paid, and sign the agreement. It takes about 2 minutes.</li><li>DRIFT checks your license, then you can start taking jobs.</li></ol>
<h2 id="when">When you'd work</h2>
<p>When it snows and you feel like it. There are no shifts and no minimums. Sidewalk deadlines help: Duluth and Superior give owners 24 hours after a snowfall, and ${L("guides/proctor-sidewalk-snow-rules", "Proctor gives them 12")}.</p>`,
  faq: [
    ["Do I need a plow truck?", `No. A shovel is enough. Have a plow? See ${L("plow-jobs-duluth-mn", "plow jobs in Duluth")}.`],
    ["Do I need insurance to shovel snow for DRIFT?", "You don't need commercial insurance for shovel and snowblower jobs. DRIFT doesn't insure you, so you're responsible for any damage or injury you cause."],
    ["How old do I have to be?", "18 or older, with a driver's license."],
    ["How do I get paid?", "Every week by Venmo, Cash App, Apple Cash or PayPal."],
    ["Is this a good job for college students?", "It can fit around classes, since you pick your own jobs and there are no shifts. It depends on snow, so don't count on set hours."],
  ],
  related: ["snowblower-jobs-duluth-mn", "plow-jobs-duluth-mn", "guides/duluth-sidewalk-snow-rules"],
};
const BLOWER_JOBS = {
  kind: "jobs", audience: "driver", crew: "hand", ref: "job-snowblower", slug: "snowblower-jobs-duluth-mn", short: "Snowblower jobs in Duluth", place: "Duluth",
  title: "Snowblower Jobs in Duluth, MN | Pick Your Jobs | DRIFT",
  description: "Have a walk-behind snowblower? Get paid to clear sidewalks, corner lots and patios in Duluth and Superior. See the pay before you accept. 18+.",
  h1: "Snowblower jobs in <em>Duluth, MN</em>", h1Plain: "Snowblower jobs in Duluth, MN",
  lead: "Already blowing out your own sidewalk? Get paid for the ones down the street. You see the job, the map and your pay before you take it.",
  cta: "Sign up with a snowblower", under: "80% of every offer and all your tips. Free to join.",
  final: ["Your snowblower.", "Your call.", "See open jobs and what they pay first. Sign-up takes about 2 minutes.", "Sign up with a snowblower"],
  jobPosting: {
    title: "Snowblower Operator (Independent Contractor)", id: "drift-snowblower",
    datePosted: "2026-12-30", validThrough: "2027-04-30T23:59",
    towns: TOWNS,
    description: "<p>Have a walk-behind snowblower? Pick up paid jobs clearing sidewalks, corner lots, walkways and patios around Duluth, Hermantown, Superior, Cloquet, Proctor and Esko through the DRIFT app. This is independent contractor work: you choose when you work and which jobs you take. Work depends on snow, so hours aren't guaranteed.</p><p><b>How it works:</b> customers outline the area on a map. You see the size, the location and your pay before you accept. Clear it, take before and after photos, and get paid weekly.</p><p><b>Pay:</b> 80% of the customer's offer and 100% of tips, plus a $10 call-out on jobs booked on their own. Pay varies by job.</p><p><b>What you need:</b> your own walk-behind snowblower and a way to haul it, a shovel for steps and edges, a driver's license and a smartphone. You must be 18 or older. You cover your own fuel. No plow truck or commercial insurance needed. DRIFT doesn't insure your work.</p>",
  },
  facts: [["80%", "Of every offer"], ["100%", "Of tips go to you"], ["18+", "With a driver's license"]],
  body: `
<h2 id="what">What the work is</h2>
<p>Sidewalks, corner lots, long walkways and patios: the jobs that take forever by hand and go fast with a snowblower. Customers outline what they want cleared, so you see the size and your pay before you accept. You can take car dig-outs too, but bring a shovel.</p>
<p>Driveways go to plow trucks for now, so you won't see those.</p>
<h2 id="pay">What it pays</h2>
<p>You keep 80% of the customer's offer and every tip. Jobs booked on their own also pay you a $10 call-out. At DRIFT's suggested prices, before tips:</p>
<ul><li><b>60 feet of city sidewalk:</b> about $${take(WALK.standardOffer)}–$${take(WALK.offer)}</li><li><b>120 feet, like a corner lot:</b> about $${take(LONG.standardOffer)}–$${take(LONG.offer)}</li></ul>
<p>Customers set the final offer, so real jobs can pay more or less. If the walk was booked with a driveway plow and you take just the walk, the $10 call-out stays with the plow driver. Fuel is yours to cover.</p>
<h2 id="need">What you need</h2>
<ul><li>A walk-behind snowblower, and a way to haul it</li><li>A shovel for steps and edges</li><li>A driver's license and a smartphone</li><li>To be 18 or older</li></ul>
<p>You don't need a plow truck or commercial insurance. DRIFT doesn't insure you, though, so if you cause damage or hurt someone, you're responsible. Watch where the chute points: cars, windows and people.</p>
<h2 id="start">How to start</h2>
<ol><li>Create an account and pick <b>Snowblower / shovel</b>.</li><li>Add a photo of your license, how you want to be paid, and sign the agreement. It takes about 2 minutes.</li><li>DRIFT checks your license, then you can start taking jobs.</li></ol>
<h2 id="close">Stay close to home</h2>
<p>Pick the towns you want alerts for, then take the jobs you can reach. Two or three walks on the same few blocks beats hauling the machine across town.</p>`,
  faq: [
    ["Can I clear driveways with a snowblower on DRIFT?", "Not right now. Driveway jobs go to plow trucks. Snowblower jobs are sidewalks, walkways, patios and car dig-outs."],
    ["Do I need a truck or trailer?", "You need some way to get the snowblower to the job. If it's a few doors down, walking it over works."],
    ["Do I need insurance?", "You don't need commercial insurance for snowblower jobs. DRIFT doesn't insure you, so you're responsible for any damage or injury you cause."],
    ["Who pays for gas?", "You do. You're an independent contractor using your own machine, so weigh that against the pay you see before you accept."],
    ["How do I get paid?", "Every week by Venmo, Cash App, Apple Cash or PayPal."],
  ],
  related: ["snow-shoveling-jobs-duluth-mn", "plow-jobs-duluth-mn", "guides/duluth-sidewalk-snow-rules"],
};
const SUPERIOR_JOBS = {
  kind: "jobs", audience: "driver", ref: "job-plow-superior", slug: "plow-jobs-superior-wi", short: "Plow jobs in Superior", place: "Superior", geoRegion: "US-WI",
  title: "Snow Plow Jobs in Superior, WI | Plow on Your Schedule | DRIFT",
  description: "Have a plow in Superior, WI? Pick up paid driveway jobs on your side of the bridge. See the pay before you accept. 80% of the offer + $10 call-out + tips.",
  h1: "Snow plow jobs in <em>Superior, WI</em>", h1Plain: "Snow plow jobs in Superior, WI",
  lead: "Have a truck with a plow on the Superior side? Pick up paid driveway jobs close to home when it snows, and only the ones worth it to you.",
  cta: "See open jobs",
  jobPosting: {
    title: "Snow Plow Driver, Superior WI (Independent Contractor)", id: "drift-plow-superior",
    datePosted: "2026-12-30", validThrough: "2027-04-30T23:59",
    towns: [["Superior", "WI"]],
    description: "<p>Have a truck with a plow in Superior, Wisconsin? Pick up paid residential driveway jobs in Superior through the DRIFT app. This is independent contractor work: you choose when you go online and which jobs you take. Work depends on snow, so hours aren't guaranteed.</p><p><b>How it works:</b> homeowners map their driveway, mark hazards, and post a job. You see the pay, the distance, the size and the property map before you accept. Plow it, take before and after photos, and get paid weekly. Set your area to Superior only, or add Duluth and nearby towns if you want more jobs.</p><p><b>Pay:</b> 80% of the customer's offer, plus the full $10 call-out fee and 100% of tips. Pay varies by job.</p><p><b>What you need:</b> a truck with a plow, a driver's license and vehicle registration, your own insurance that covers plowing for pay, and a smartphone. You must be 18 or older.</p><p>Free to sign up. You can see open jobs before you fill anything out.</p>",
  },
  facts: [["80%", "Of every offer, plus a $10 call-out"], ["100%", "Of tips go to you"], ["$0", "To sign up"]],
  body: `
<h2 id="what">What the work is</h2>
<p>Superior homeowners map their driveway, mark hazards, and post a job when it snows. You see the pay, the distance, the size and the property map before you accept. Plow it, snap before and after photos, and you're paid weekly.</p>
<h2 id="side">Stay on your side of the bridge</h2>
<p>Set your area to Superior and you'll only get alerts for jobs there. Want more on a big storm? Add Duluth or the other towns whenever you like.</p>
<h2 id="pay">What it pays</h2>
<p>You get 80% of the customer's offer, the full $10 call-out fee and every tip. On a typical two-car driveway that's around $${DRV} before tips. Customers set the final offer, so real jobs can pay more or less.</p>
<h2 id="need">What you need</h2>
<ul><li>A truck with a plow</li><li>A driver's license and vehicle registration</li><li>Your own insurance that covers plowing for pay. Ask your agent, since many personal auto policies leave it out</li><li>A smartphone</li><li>To be 18 or older</li></ul>
<p>No plow? ${L("snowblower-jobs-duluth-mn", "Snowblower")} and ${L("snow-shoveling-jobs-duluth-mn", "shoveling")} jobs are open in Superior too.</p>
<h2 id="park">Good to know in Superior</h2>
<p>Cars parked on the street change sides through the winter, which can change how you get into a driveway. ${L("guides/superior-wi-calendar-parking", "See which side is open this week")}.</p>`,
  faq: [
    ["Is DRIFT hiring snow plow drivers in Superior, WI?", "DRIFT works with independent plow operators, not employees. Sign up, see open jobs, and take the ones you want."],
    ["Do I have to cross into Duluth?", "No. Pick Superior as your area and skip the rest. You can add Duluth any time."],
    ["Are there enough jobs in Superior?", "It depends on the storm. DRIFT is new, so some days will be slow. You can look at open jobs before you sign up."],
  ],
  related: ["plow-jobs-duluth-mn", "snowblower-jobs-duluth-mn", "snow-removal-superior-wi"],
};
const JOBS = {
  kind: "jobs", audience: "driver", ref: "job-plow-duluth", slug: "plow-jobs-duluth-mn", short: "Plow jobs in Duluth", place: "Duluth",
  title: "Snow Plow Jobs in Duluth, MN | Plow on Your Schedule | DRIFT",
  description: "Have a plow? Pick up paid driveway plowing jobs in Duluth, Hermantown and nearby with DRIFT. See the pay before you accept. 80% of the offer + $10 call-out + tips.",
  h1: "Snow plow jobs in <em>Duluth, MN</em>", h1Plain: "Snow plow jobs in Duluth, MN",
  lead: "Have a truck with a plow? Pick up paid driveway jobs around Duluth, Hermantown, Proctor, Cloquet and Esko when it snows, and only the ones worth it to you.",
  cta: "See open jobs",
  jobPosting: {
    title: "Snow Plow Driver (Independent Contractor)", id: "drift-plow-duluth",
    datePosted: "2026-10-21", validThrough: "2027-04-30T23:59",
    towns: TOWNS.filter(([, st]) => st === "MN"), // Superior has its own posting
    description: "<p>Have a truck with a plow? Pick up paid residential driveway and sidewalk snow removal jobs around Duluth, Hermantown, Cloquet, Proctor and Esko through the DRIFT app. This is independent contractor work: you choose when you go online and which jobs you take.</p><p><b>How it works:</b> homeowners map their driveway, mark hazards, and post a job. You see the pay, the distance, the size and the property map before you accept. Plow it, take before and after photos, and get paid weekly.</p><p><b>Pay:</b> 80% of the customer's offer, plus the full $10 call-out fee and 100% of tips. Pay varies by job.</p><p><b>What you need:</b> a truck with a plow, a driver's license and vehicle registration, your own insurance that covers plowing for pay, and a smartphone.</p><p>Free to sign up. You can see open jobs before you fill anything out.</p>",
  },
  facts: [["80%", "Of every offer, plus a $10 call-out"], ["100%", "Of tips go to you"], ["$0", "To sign up"]],
  body: `
<h2 id="what">What the work is</h2>
<p>Homeowners map their driveway, mark hazards, and post a job when it snows. You see the pay, the distance, the size and the property map before you accept. Plow it, snap before and after photos, and you're paid weekly.</p>
<h2 id="pay">What it pays</h2>
<p>You get 80% of the customer's offer, the full $10 call-out fee and every tip. On a typical two-car driveway that's around $${DRV} before tips. ${L("learn/how-much-do-snow-plow-drivers-make-duluth", "See the per-storm math")}.</p>
<h2 id="need">What you need</h2>
<ul><li>A truck with a plow</li><li>A driver's license and vehicle registration</li><li>Your own insurance that covers plowing for pay. ${L("learn/snow-plow-insurance-minnesota", "Read about plow insurance")}</li><li>A smartphone</li></ul>
<p>In Superior? ${L("plow-jobs-superior-wi", "See plow jobs in Superior, WI")}. No plow? You can still earn with a ${L("snowblower-jobs-duluth-mn", "snowblower")} or a ${L("snow-shoveling-jobs-duluth-mn", "shovel")}. Neither needs commercial insurance.</p>
<h2 id="how">How it works for drivers</h2>
<ul><li><b>Look first:</b> see open jobs and pay before any paperwork.</li><li><b>Home zone:</b> only get alerts for jobs near you.</li><li><b>Storm mode:</b> build a route the night before a storm.</li><li><b>Regulars:</b> customers who favorite you get you first.</li><li><b>Problems:</b> car in the driveway? Report it and give the job back with no penalty before you start.</li><li><b>Taxes:</b> miles on every job are logged for you.</li></ul>
<h2 id="companies">Running a plow company?</h2>
<p>Fill the gaps between contract stops. Each driver gets their own login, and you can get paid as your business.</p>`,
  faq: [
    ["Is DRIFT hiring snow plow drivers in Duluth?", "DRIFT works with independent plow operators, not employees. Sign up, see open jobs, and take the ones you want."],
    ["Do I need my own plow?", `Yes, for driveway jobs. With a ${L("snowblower-jobs-duluth-mn", "snowblower")} or ${L("snow-shoveling-jobs-duluth-mn", "shovel")}, you can take sidewalk and car dig-out jobs instead.`],
    ["Can I plow for DRIFT as a side job?", "Yes. Go online when it snows and you're free, and offline whenever you want."],
  ],
  related: ["plow-jobs-superior-wi", "snowblower-jobs-duluth-mn", "snow-shoveling-jobs-duluth-mn", "learn/how-much-do-snow-plow-drivers-make-duluth", "learn/snow-plow-insurance-minnesota"],
};

export const LEARN_PAGES = [FAQ, HUB, ...ARTICLES, ...HOODS, JOBS, SUPERIOR_JOBS, BLOWER_JOBS, HAND_JOBS];
