// Words for DRIFT's search pages. One entry per page. Plain facts only:
// anything about city rules links to the city's own page in `sources`.
import { SIZES, estimateRange, sidewalkPrice, digoutPrice, jumpstartPrice } from "../src/lib/estimate.js";

// Vercel sends driftplowing.com to www, so www is the address search engines should store.
export const SITE = "https://www.driftplowing.com";
// First-published date for the original pages. "Last updated" dates are automatic now: see scripts/seo-dates.json.
export const UPDATED = { iso: "2026-11-08", label: "November 2026" };

const driveways = SIZES.map((s) => ({ label: `${s.label} driveway`, hint: s.hint, text: estimateRange(s.sqft).text }));
const from = (r) => `$${r.standardTotal}`;
const DRIVEWAY_FROM = `From ${estimateRange(SIZES[0].sqft).text.split("–")[0]}`;
const SIDEWALK = sidewalkPrice(60), DIGOUT = digoutPrice(), JUMP = jumpstartPrice();

const SRC = {
  duluthSnow: ["City of Duluth: snow removal requirements", "https://duluthmn.gov/snow/snow-removal-requirements/"],
  duluthParking: ["City of Duluth: winter parking rules", "https://duluthmn.gov/snow/winter-parking-rules"],
  duluthCalendar: ["City of Duluth: alternate side parking calendar", "https://duluthmn.gov/parking/alternate-side-parking/"],
  duluthEmergency: ["City of Duluth: snow emergencies", "https://duluthmn.gov/snow/"],
  duluthFines: ["City of Duluth: parking fines", "https://duluthmn.gov/parking/parking-tickets/fines/"],
  nws: ["National Weather Service Duluth: winter climate", "https://www.weather.gov/dlh/duluthwinterclimate"],
  superior: ["B105: Superior's sidewalk snow rule (ordinance 106-10)", "https://b105country.com/city-of-superior-explains-sidewalk-snow-removal-service/"],
  mndot: ["MnDOT: don't put snow on roads", "https://www.dot.state.mn.us/news/2025/12/11-d3-snow-on-roads.html"],
  cloquet: ["Pine Knot News: Cloquet winter parking", "https://www.pineknotnews.com/story/2026/01/30/news/no-overnight-parking-in-winter/14317.html"],
  normals: ["Duluth snowfall averages, 1991–2020 (airport station)", "https://www.currentresults.com/Weather/Minnesota/Places/duluth-snowfall-totals-snow-accumulation-averages.php"],
  records: ["National Weather Service Duluth: snowiest seasons", "https://www.weather.gov/dlh/seasonal-snowfall-records"],
  seasons: ["Duluth snowfall by winter (NOAA records)", "https://www.extremeweatherwatch.com/cities/duluth/snowiest-winter-season"],
  cloquetSnow: ["Cloquet snowfall averages, 1991–2020 (NOAA station)", "https://www.weatherwithattitude.com/town-winter/cloquet-mn"],
  duluthFaq: ["City of Duluth: snow plowing FAQs", "https://duluthmn.gov/snow/snow-faqs/"],
  hermantownCode: ["City of Hermantown: traffic code, winter parking (830.09)", "https://hermantownmn.com/wp-content/uploads/2025/01/CHAPTER-8-TRAFFIC-REGULATIONS.pdf"],
  proctorParking: ["City of Proctor: winter parking", "https://proctormn.gov/public-safety/"],
  proctorCode: ["City of Proctor: sidewalk and snow rules (Title 9)", "https://proctormn.gov/wp-lib/wp-content/uploads/2023/12/Title-9-2023-updated-corrections-website.pdf"],
  cloquetFaq: ["City of Cloquet: snow and parking FAQ", "https://www.cloquetmn.gov/departments/faq"],
  superiorWinter: ["City of Superior: winter road maintenance", "https://www.superiorwi.gov/1129/Winter-Road-Maintenance"],
  superiorShovel: ["City of Superior: shoveling your sidewalk", "https://superiorwi.gov/DocumentCenter/View/10712/2018-SHOVELING-YOUR-SIDEWALK?bidId="],
  superiorPrivate: ["Superior BID: city policy on private-property snow", "https://www.superiorbid.com/snow-removal-reminder-2/"],
  thomson: ["Pine Knot News: Thomson Township snow reminder", "https://www.pineknotnews.com/story/2025/01/03/news/terms-end-in-thomson-township-road-and-bridge-policy-updated/12338.html"],
};

const COMMON_FAQ = {
  contract: ["Do I need a seasonal contract?", "No. You book a plow when you want one and pay per storm. No contract, no monthly fee, and you're only charged after the job is done."],
  who: ["Who actually does the plowing?", "Independent local plow operators who use the DRIFT app to find work. DRIFT isn't the plow company. It's the app that connects you, handles booking and payment, and shows you the truck live with before and after photos."],
  price: ["How is the price set?", "You name it. DRIFT suggests a fair price from the size of the area you outline on the map, the slope and the snow depth. Offer more in a big storm and drivers pick you up faster. Total = your offer + a $10 call-out that goes to the driver + a $5 booking fee."],
};

// Duluth's 2026–27 alternate side calendar: weeks run Mon–Sun and alternate, starting EVEN on Nov 2, 2026.
const ASP_WEEKS = Array.from({ length: 26 }, (_, i) => {
  const s = new Date(Date.UTC(2026, 10, 2 + i * 7)), e = new Date(Math.min(Date.UTC(2026, 10, 8 + i * 7), Date.UTC(2027, 3, 30)));
  const f = (d) => d.toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
  return { s: s.toISOString().slice(0, 10), e: e.toISOString().slice(0, 10), label: `${f(s)} – ${f(e)}`, side: i % 2 ? "ODD" : "EVEN" };
});

const city = (o) => ({ kind: "city", prices: driveways, drivewayFrom: DRIVEWAY_FROM, ...o });

export const PAGES = [
  // ---------------- cities ----------------
  city({
    slug: "snow-plowing-duluth-mn", short: "Duluth, MN", place: "Duluth", geoRegion: "US-MN", areaServed: [["Duluth", "MN"]],
    title: "Snow Plowing & Snow Removal Duluth MN | No Contract | DRIFT",
    description: "Snow plowing and snow removal in Duluth, MN on demand. Local plow trucks for your driveway, sidewalk clearing and car dig-outs. Name your price, pay when it's done.",
    h1: "Snow plowing &amp; snow removal in <em>Duluth, MN</em>", h1Plain: "Snow plowing and snow removal in Duluth, MN", serviceName: "Snow plowing and snow removal in Duluth, MN",
    lead: "Local plow trucks for your driveway, booked in about a minute any time it snows. Add the sidewalk or a car dig-out to the same trip. Name your price, watch the truck come up the hill, and pay only when it's cleared. No seasonal contract.",
    priceFrom: estimateRange(SIZES[0].sqft).lo,
    localTitle: "Snow removal built for <em>Duluth</em>",
    local: `
<p><b>Looking for a snow plow in Duluth?</b> DRIFT connects you with independent local operators who have plow trucks and snowblowers. They see your request on their phones, accept it, and head over. You don't have to call around or sign a contract.</p>
<p>Duluth gets about <b>90 inches of snow</b> in a normal winter, and it swings hard: a record 140.1 inches in 2022–23, then 38.7 the very next winter. A seasonal contract charges the same either way. With DRIFT you pay for the storms that actually happen.</p>
<p><b>Hills are part of the price, not a surprise.</b> When you set up, you mark how steep your driveway is. Steeper drives get a slightly higher suggested price so drivers want the job. Mark retaining walls, curbs, wells and spots that ice over too. The driver sees all of it before they accept.</p>
<p><b>Snow stays on your property.</b> It's against city rules to push snow into the street or alley, so the pile goes in your yard. Want it in a certain spot? Add a note for your driver when you book.</p>
<p><b>The ridge the city plow leaves is yours to clear.</b> Duluth says the snow at the bottom of the driveway is the owner's job, and the city's goal for residential streets is one lane open within 48 hours after the snow stops. If the plow hasn't come by yet, you may want to time your booking after it does. <a href="/guides/when-will-duluth-plow-my-street/">See when Duluth plows your street</a>.</p>
<p><b>Don't forget the sidewalk.</b> Duluth requires sidewalks to be cleared within 24 hours after it stops snowing. Add sidewalk clearing to the same booking. <a href="/guides/duluth-sidewalk-snow-rules/">Read Duluth's sidewalk rules</a>.</p>
<p><b>Parked on the street?</b> During a snow emergency your car has to move. <a href="/guides/duluth-winter-parking/">Here's how winter parking works</a>, and a clear driveway gives you somewhere to put it.</p>`,
    facts: [["90\"", "Normal Duluth snowfall per winter, 1991–2020"], ["24 hrs", "To clear your sidewalk after snow stops"], ["$0", "Contract or monthly fee"]],
    areas: ["Lakeside", "Lester Park", "Congdon", "Woodland", "Hunters Park", "Kenwood", "Chester Park", "Endion", "Hillside", "Park Point", "Duluth Heights", "Piedmont", "Lincoln Park", "West Duluth", "Denfeld", "Spirit Valley", "Morgan Park", "Fond du Lac", "Gary–New Duluth"],
    faq: [
      ["How much does it cost to plow a driveway in Duluth?", `Most single-car driveways come in around ${driveways[0].text} and most two-car driveways around ${driveways[1].text} per storm, including fees. Steep drives and deep snow cost a bit more. You can offer whatever you want. <a href="/snow-plowing-cost-duluth/">See the full price guide</a>.`],
      ["How fast can a plow get to me?", "Your request goes to drivers nearby right away and you see when one accepts and how far away they are. On a big storm night it depends on how many drivers are out. Offering a little more gets you picked up first, and you can also schedule a plow ahead of time for a 2-hour window."],
      ["Where can I find a snow plow in Duluth, MN?", "Book one on DRIFT. Independent local operators with plow trucks get your request right away, and you see when one accepts and where the truck is. No phone calls and no seasonal contract."],
      ["Do you do snow removal or just plowing?", `Both. Plow trucks clear driveways and garage aprons, and drivers with snowblowers and shovels clear sidewalks, steps and walkways. You can also book a <a href="/car-dig-out-duluth/">car dig-out</a> or a <a href="/sidewalk-snow-removal-duluth/">sidewalk clearing</a> on its own.`],
      COMMON_FAQ.contract, COMMON_FAQ.who,
      ["Can I schedule plowing before a storm?", "Yes. Pick a day and a 2-hour window up to 6 days ahead. Your card is held when you book and charged only when the job is done."],
      ["The city plow blocked my driveway. Who clears it?", `The property owner. Duluth says snow at the bottom of the driveway is the owner's responsibility, even when the city plow put it there. Outline the end of your driveway on your map and it gets cleared with the rest. If your car is stuck behind the ridge, book a <a href="/car-dig-out-duluth/">car dig-out</a>.`],
    ],
    sources: [SRC.normals, SRC.records, SRC.seasons, SRC.duluthSnow, SRC.duluthFaq, SRC.duluthParking],
    costPage: "snow-plowing-cost-duluth",
    related: ["snow-plowing-cost-duluth", "snow-shoveling-duluth-mn", "guides/when-will-duluth-plow-my-street", "guides/duluth-winter-parking"],
  }),
  city({
    slug: "snow-removal-superior-wi", short: "Superior, WI", place: "Superior", geoRegion: "US-WI", areaServed: [["Superior", "WI"]],
    title: "Snow Removal & Snow Plowing Superior WI | No Contract | DRIFT",
    description: "On-demand snow removal in Superior, WI. Book a local plow for your driveway, garage apron or sidewalk, name your price, and pay only when it's done. No contract.",
    h1: "Snow removal in <em>Superior, WI</em>", h1Plain: "Snow removal in Superior, WI", serviceName: "Snow removal in Superior, WI",
    lead: "Driveways, garage aprons and sidewalks cleared by local plow operators. Book in a minute, track the truck, and pay only when it's done.",
    priceFrom: estimateRange(SIZES[0].sqft).lo,
    localTitle: "Clearing snow in <em>Superior</em>",
    local: `
<p><b>Need a driveway cleared in Superior?</b> DRIFT sends your request to independent local operators with plows, snowblowers and shovels. You see who accepts, watch them on the map, and pay when the job is done.</p>
<p><b>Garage off the alley?</b> Outline the apron in front of your garage along with any parking pad. The snow has to stay on your property: Superior doesn't allow snow from private property to go into the street, the alley or anywhere else in the city right-of-way, and the city can cite you or bill you for removing it. Add a note if there's a spot in the yard you want it piled.</p>
<p><b>Sidewalks have a deadline.</b> Superior's ordinance gives property owners <b>24 hours</b> after a snowfall to clear the public sidewalk next to their property, across the full width and including the ramps at crosswalks. If it isn't done, the city can clear it and charge the owner the cost plus an administrative fee. The city only clears a short priority route itself. <a href="/sidewalk-snow-removal-duluth/">More on sidewalk clearing</a>.</p>
<p><b>Parking on the street?</b> Superior uses calendar parking: cars switch sides of the street every week, and the changeover is <b>Sunday from 4 to 8 p.m.</b> Moving on time is what lets the city plow your block. When a snow emergency is called, there's no parking on the snow emergency route at all. <a href="/guides/twin-ports-winter-parking-rules/">Compare winter parking rules by town</a>.</p>
<p><b>Pay per storm.</b> Light winter? You pay less. Big one? Book as many times as you need. There's never a contract.</p>`,
    facts: [["24 hrs", "To clear your sidewalk after a snowfall (Superior ordinance 106-10)"], ["Sun 4–8 pm", "Weekly changeover for calendar parking"], ["$0", "Contract or monthly fee"]],
    areas: ["Billings Park", "North End", "East End", "South End", "Allouez", "Itasca", "Central Superior"],
    faq: [
      ["Do you plow in Superior, Wisconsin?", "Yes. DRIFT covers Superior along with Duluth, Hermantown, Proctor, Esko and Cloquet. Drivers on both sides of the bridge get your request."],
      ["How much does snow removal cost in Superior?", `Most single-car driveways are around ${driveways[0].text} and two-car driveways around ${driveways[1].text} per storm, including fees. Sidewalks are priced by the area you outline. You choose what to offer. <a href="/snow-plowing-cost-superior-wi/">See the Superior price guide</a>.`],
      ["When do I have to shovel my sidewalk in Superior?", "Superior's ordinance requires property owners to clear the sidewalk within 24 hours of a snowfall. Check with the city for the latest rules."],
      ["Can I push snow into the alley or street in Superior?", "No. City policy says snow from private property can't be placed in the street, alley or sidewalk at any time. Pile it on your own property."],
      ["When do I switch sides for calendar parking in Superior?", "Sunday between 4 and 8 p.m., every week. The city sets which side is odd and even each year, so check the city's calendar for the current week."],
      COMMON_FAQ.contract, COMMON_FAQ.who,
    ],
    sources: [SRC.superior, SRC.superiorShovel, SRC.superiorPrivate, SRC.superiorWinter],
    costPage: "snow-plowing-cost-superior-wi",
    related: ["snow-plowing-cost-superior-wi", "snow-shoveling-duluth-mn", "guides/twin-ports-winter-parking-rules", "learn/per-storm-vs-seasonal-snow-plowing-contract"],
  }),
  city({
    slug: "snow-plowing-hermantown-mn", short: "Hermantown, MN", place: "Hermantown", geoRegion: "US-MN", areaServed: [["Hermantown", "MN"]],
    title: "Snow Plowing & Snow Removal Hermantown MN | DRIFT",
    description: "Driveway snow plowing and snow removal in Hermantown, MN on demand. Long driveway? Outline it once, name your price each storm, track your plow live, pay only when it's done.",
    h1: "Snow plowing &amp; snow removal in <em>Hermantown, MN</em>", h1Plain: "Snow plowing and snow removal in Hermantown, MN",
    lead: "Bigger lots and longer driveways, plowed by local operators when you need it. Outline it once and book every storm in a tap.",
    priceFrom: estimateRange(SIZES[0].sqft).lo,
    localTitle: "Long driveways, <em>fair prices</em>",
    local: `
<p><b>Hermantown gets airport snow, not lakeshore snow.</b> Duluth's official snowfall is measured up on the hill at the airport, right next to Hermantown. The normal there is <b>90.2 inches a winter</b>. A seasonal contract charges the same in a light year as a heavy one. With DRIFT you pay per storm.</p>
<p><b>Long driveway? You're not priced out.</b> Many Hermantown driveways run longer and wider than the ones in town. You outline yours on a satellite map and the suggested price comes from the actual square footage, with a lower rate per square foot on big driveways. <a href="/snow-plowing-cost-hermantown-mn/">See Hermantown prices by size</a>.</p>
<p><b>You need somewhere to put the cars.</b> From <b>November 1 through April 15</b>, Hermantown doesn't allow parking on any city street from <b>2 to 10 a.m.</b>, whether it snowed or not. Cars left out can be towed when the city is plowing. A cleared driveway is the fix, and you can schedule a 2-hour window ahead of a storm. <a href="/guides/twin-ports-winter-parking-rules/">Compare winter parking rules by town</a>.</p>
<p><b>Keep snow off the road and out of the ditch.</b> Minnesota law prohibits putting snow on public roads, ditches and rights-of-way, and that includes pushing it across the road. Your driver piles it on your property. Add a note if you want it in a certain spot.</p>
<p><b>Gravel, culverts, mailboxes.</b> Mark them once when you set up. Drivers see every pin before they accept, so nobody finds your culvert end with a blade.</p>
<p><b>All of Hermantown.</b> Off Miller Trunk Highway, Maple Grove Road, Arrowhead Road, Lavaque Road or anywhere in between, enter your address and your map opens right on the house.</p>`,
    facts: [["90\"", "Normal snowfall at the airport, next door"], ["2–10 am", "No street parking, Nov 1 – Apr 15"], ["½ rate", "Per sq ft once a big driveway's price passes $50"]],
    faq: [
      ["How much does it cost to plow a long driveway in Hermantown?", `Long or extra-wide driveways usually come in around ${driveways[2].text} and very large ones around ${driveways[3].text} per storm, including fees. The rate per square foot drops on big driveways.`],
      ["How much snow does Hermantown get?", "Hermantown doesn't have its own long-term average, but the official Duluth station is at the airport right next door, where the normal is 90.2 inches a winter. Single winters swing a lot: that station recorded 140.1 inches in 2022–23 and 38.7 in 2023–24."],
      ["Where should the snow go?", "On your property. State law doesn't allow plowing snow onto the road or into the ditch. If you want it in a certain spot, add a note when you book."],
      ["Can I park on the street overnight in Hermantown in winter?", "No. City code bans parking on city streets from 2 a.m. to 10 a.m., November 1 through April 15. Cars can be towed when plowing is underway."],
      ["Can I book a plow before the storm hits?", "Yes. Pick a day and a 2-hour window up to 6 days ahead. Your card is held when you book and charged only when the job is done."],
      COMMON_FAQ.contract, COMMON_FAQ.who,
    ],
    sources: [SRC.normals, SRC.seasons, SRC.hermantownCode, SRC.mndot],
    costPage: "snow-plowing-cost-hermantown-mn",
    related: ["snow-plowing-cost-hermantown-mn", "snow-shoveling-duluth-mn", "guides/twin-ports-winter-parking-rules", "learn/get-your-driveway-ready-for-winter"],
  }),
  city({
    slug: "snow-plowing-cloquet-mn", short: "Cloquet, MN", place: "Cloquet", geoRegion: "US-MN", areaServed: [["Cloquet", "MN"], ["Scanlon", "MN"]],
    title: "Snow Plowing & Snow Removal Cloquet MN | No Contract | DRIFT",
    description: "On-demand driveway snow plowing and snow removal in Cloquet, MN. Name your price, track your local plow live and pay only when it's done. No contract.",
    h1: "Snow plowing &amp; snow removal in <em>Cloquet, MN</em>", h1Plain: "Snow plowing and snow removal in Cloquet, MN",
    lead: "Local plow operators for your driveway when the snow piles up. Book in a minute, pay per storm.",
    priceFrom: estimateRange(SIZES[0].sqft).lo,
    localTitle: "Plowing in <em>Cloquet</em>",
    local: `
<p>Cloquet gets about <b>71 inches of snow</b> in a normal winter. That's less than Duluth's hilltop, but plenty to need plowing, and a seasonal contract still charges the same in a quiet year. With DRIFT you pay for the storms that actually land.</p>
<p><b>Overnight parking is off-limits all winter.</b> From November 1 through March 31, Cloquet doesn't allow parking on city streets or in alleys between midnight and 6 a.m. Cars left out are tagged and towed. That makes a cleared driveway a must. Book a plow before the evening and you've got room for every car. <a href="/guides/twin-ports-winter-parking-rules/">Compare winter parking rules by town</a>.</p>
<p><b>Work around the city plow.</b> Cloquet usually plows after 3 or more inches, and major plowing starts between 3 and 4 a.m. If you'd rather not clear the end of the driveway twice, schedule your 2-hour window for after the plow has been through.</p>
<p><b>Sidewalks.</b> The city clears certain priority routes and encourages homeowners to clear the walks that aren't on that list. You can add yours to a driveway booking or <a href="/snow-shoveling-duluth-mn/">book shoveling on its own</a>.</p>
<p><b>Mailbox check.</b> If a plow hits your mailbox, the city repairs or replaces it. If the weight of the snow knocks it over, that's on you, so check the post before the next storm.</p>
<p><b>Mark the hazards once.</b> Curbs, mailboxes, landscaping edges and soft spots get pinned on your map, so every driver knows where they are, storm after storm.</p>
<p><b>Scanlon too.</b> DRIFT drivers cover Scanlon and the rest of the Cloquet area, not just the city limits.</p>`,
    facts: [["71\"", "Cloquet snowfall in a normal winter"], ["Nov 1 – Mar 31", "No overnight street parking, midnight to 6 a.m."], ["$0", "Contract or monthly fee"]],
    faq: [
      ["Can I park on the street overnight in Cloquet in winter?", "Not from November 1 through March 31 between midnight and 6 a.m. City code covers streets, alleys and boulevards, and cars can be tagged and towed."],
      ["How much does driveway plowing cost in Cloquet?", `Most driveways come in between ${driveways[0].text} and ${driveways[1].text} per storm, including fees. You choose your offer. <a href="/snow-plowing-cost-cloquet-mn/">See the Cloquet price guide</a>.`],
      ["When does Cloquet plow the streets?", "The city usually plows after 3 or more inches, with major plowing starting between 3 and 4 a.m. Smaller snowfalls are typically sanded and salted."],
      ["How much snow does Cloquet get?", "About 71 inches in a normal winter. Enough to need regular plowing, and a good reason to pay per storm instead of locking into a flat seasonal contract."],
      COMMON_FAQ.contract, COMMON_FAQ.who,
    ],
    sources: [SRC.cloquetFaq, SRC.cloquet, SRC.cloquetSnow],
    costPage: "snow-plowing-cost-cloquet-mn",
    related: ["snow-plowing-cost-cloquet-mn", "snow-shoveling-duluth-mn", "guides/twin-ports-winter-parking-rules", "learn/when-to-plow-during-a-snowstorm"],
  }),
  city({
    slug: "snow-plowing-proctor-mn", short: "Proctor, MN", place: "Proctor", geoRegion: "US-MN", areaServed: [["Proctor", "MN"]],
    title: "Snow Plowing & Snow Removal Proctor MN | No Contract | DRIFT",
    description: "On-demand driveway snow plowing and snow removal in Proctor, MN. Local plow operators, your price, live tracking, pay only when it's done. No contract.",
    h1: "Snow plowing &amp; snow removal in <em>Proctor, MN</em>", h1Plain: "Snow plowing and snow removal in Proctor, MN",
    lead: "Driveway plowing from local operators, booked in a minute. Name your price, track the truck, pay when it's clear.",
    priceFrom: estimateRange(SIZES[0].sqft).lo,
    localTitle: "Plowing in <em>Proctor</em>",
    local: `
<p><b>Looking for a plow in Proctor?</b> Proctor sits up the hill right next to West Duluth, so your request goes to operators working Proctor, Hermantown and Duluth's west end. You see when one accepts and how far out they are.</p>
<p><b>Your sidewalk clock is shorter here.</b> Duluth and Superior give you 24 hours. Proctor's code calls snow and ice left on a public sidewalk a nuisance after <b>12 hours</b>, and letting it sit is a petty misdemeanor. If you've got a public walk out front, add it to your plow booking or <a href="/snow-shoveling-duluth-mn/">book shoveling on its own</a>.</p>
<p><b>No overnight street parking.</b> The city lists winter parking as <b>November 15 to April 1</b>: no parking on any street or alley from <b>2 to 7 a.m.</b> The police chief can suspend it when the weather allows. A car that's in the way of plowing can be towed at your cost. <a href="/guides/twin-ports-winter-parking-rules/">Compare winter parking rules by town</a>.</p>
<p><b>Snow can't go in the street or alley.</b> Proctor bans moving snow from your lot onto public sidewalks, streets and alleys, and the rule covers whoever you have do the work. DRIFT drivers pile it on your property. Add a note if you want it in a certain spot.</p>
<p><b>Hills and hazards.</b> When you set up, mark how steep your driveway is, plus curbs, walls and anything hiding under the snow. Steeper drives get a slightly higher suggested price so drivers want the job.</p>`,
    facts: [["12 hrs", "Before snow on a public sidewalk is a violation"], ["2–7 am", "No street or alley parking, Nov 15 – Apr 1"], ["$0", "Contract or monthly fee"]],
    faq: [
      ["How much does driveway plowing cost in Proctor?", `Most single-car driveways are around ${driveways[0].text} and two-car driveways around ${driveways[1].text} per storm, including fees.`],
      ["How fast can a plow reach Proctor?", "It depends on how many drivers are out. Proctor is right next to Duluth's west end, so drivers working Spirit Valley, Denfeld and West Duluth are close by. You see when a driver accepts and how far out they are, and offering a little more gets you picked up first on a busy storm night."],
      ["Where can I find a plow in Proctor, MN?", "Book one on DRIFT. Local operators with plow trucks get your request right away, you see when one accepts and watch the truck on the map, and there's no seasonal contract."],
      ["How long do I have to shovel my sidewalk in Proctor?", "12 hours. City code treats snow and ice left on a public sidewalk longer than that as a public nuisance, and it's the job of the owner or occupant next to the walk."],
      ["Can I park on the street overnight in Proctor in winter?", "The city lists no parking on streets or alleys from 2 to 7 a.m., November 15 to April 1. The ordinance was amended in 2024, so check with the city for the latest hours."],
      COMMON_FAQ.contract, COMMON_FAQ.who, COMMON_FAQ.price,
    ],
    sources: [SRC.proctorCode, SRC.proctorParking, SRC.mndot],
    related: ["snow-shoveling-duluth-mn", "guides/twin-ports-winter-parking-rules", "snow-plowing-cost-duluth", "snow-plowing-duluth-mn/west-duluth"],
  }),
  city({
    slug: "snow-plowing-esko-mn", short: "Esko, MN", place: "Esko", geoRegion: "US-MN", areaServed: [["Esko", "MN"], ["Thomson Township", "MN"]],
    title: "Snow Plowing & Snow Removal Esko MN | Rural Driveways | DRIFT",
    description: "On-demand snow plowing and snow removal for Esko, MN driveways, including long, rural and gravel drives. Name your price, track your plow, pay only when it's done. No contract.",
    h1: "Snow plowing &amp; snow removal in <em>Esko, MN</em>", h1Plain: "Snow plowing and snow removal in Esko, MN",
    lead: "Long, rural and gravel driveways plowed by local operators. Outline it once, book every storm in a tap.",
    priceFrom: estimateRange(SIZES[0].sqft).lo,
    localTitle: "Rural driveways, <em>handled</em>",
    local: `
<p><b>Built for longer driveways.</b> Esko and Thomson Township have a lot of homes set back from the road. You outline the whole drive on a satellite map, turnaround included, and the suggested price comes from the real square footage. The rate per square foot drops on big driveways, so a long country drive doesn't get priced out.</p>
<p><b>Gravel driveway?</b> Tap gravel when you set up. Drivers see it before they accept, so they know to keep the blade up a little, and the suggested price accounts for it.</p>
<p><b>Don't push it across the road.</b> Thomson Township has reminded residents that plowing a driveway out onto or across a public road is against state law, and that includes the ditch and the empty lot on the other side. Push it to the side and keep it on your own land. That's how DRIFT drivers handle it too, and you can leave a note about where you want the pile.</p>
<p><b>How much snow?</b> The nearest long-term station, next door in Cloquet, averages about <b>71 inches a winter</b>. Paying per storm means a light year costs you less.</p>
<p><b>Mark it once.</b> Culvert ends, well caps, septic covers, mailbox posts and the edges of the drive. Pin them on your map and every driver sees them, storm after storm.</p>`,
    facts: [["71\"", "Normal snowfall next door in Cloquet"], ["½ rate", "Per sq ft once a big driveway's price passes $50"], ["$0", "Contract or monthly fee"]],
    faq: [
      ["Do you plow gravel driveways?", "Yes. Mark the surface as gravel when you set up your property so drivers know before they accept."],
      ["How much does it cost to plow a long driveway in Esko?", `Long driveways usually run about ${driveways[2].text} and very large ones about ${driveways[3].text} per storm, including fees.`],
      ["Do you cover Thomson Township and rural addresses?", "Yes. DRIFT drivers cover Esko and Thomson Township, including longer rural and gravel driveways outside the village center. Outline your drive on the map and you're set."],
      ["Can I plow snow across the road in Esko?", "No. Minnesota law prohibits putting snow on or across public roads, and that includes the ditch and right-of-way. Thomson Township has reminded residents to keep it on their own property."],
      COMMON_FAQ.contract, COMMON_FAQ.who,
    ],
    sources: [SRC.thomson, SRC.cloquetSnow, SRC.mndot],
    related: ["snow-plowing-cost-duluth", "snow-plowing-cloquet-mn", "learn/get-your-driveway-ready-for-winter", "learn/how-much-snow-before-you-plow"],
  }),

  // ---------------- services ----------------
  {
    kind: "service", slug: "sidewalk-snow-removal-duluth", short: "Sidewalk snow removal", cardTitle: "Sidewalks", cardText: "Walks and steps cleared by shovel or snowblower.", cardPrice: `Around $${SIDEWALK.standardTotal}–$${SIDEWALK.total} for 60 ft`,
    place: "Duluth", areaServed: [["Duluth", "MN"], ["Superior", "WI"], ["Hermantown", "MN"]], serviceType: "Sidewalk snow removal",
    title: "Sidewalk Snow Removal Duluth MN | Beat the 24-Hour Rule | DRIFT",
    description: "Sidewalk snow shoveling and blowing in Duluth and Superior. Clear your walk before the 24-hour deadline. Book in a minute, pay only when it's done.",
    h1: "Sidewalk snow removal in <em>Duluth</em>", h1Plain: "Sidewalk snow removal in Duluth", cta: "Get my sidewalk cleared",
    lead: "Duluth gives you 24 hours after it stops snowing to clear your sidewalk. A local operator with a snowblower or shovel can have it done in one trip.",
    prices: [60, 120, 200, 300].map((ft, i) => ({ label: `${ft} ft of sidewalk`, hint: ["Typical city lot", "Corner lot", "Long frontage", "Large or commercial-size"][i], text: `$${sidewalkPrice(ft).standardTotal}–$${sidewalkPrice(ft).total}` })),
    pricesFine: "Prices shown are for a standard 5-foot-wide walk. Yours comes from the area you outline on the map. Add it to a driveway plow and you only pay the call-out and booking fee once.",
    drivewayFrom: DRIVEWAY_FROM,
    localTitle: "The <em>24-hour</em> rule",
    local: `
<p>In Duluth, property owners have to clear snow and ice from the sidewalk <b>within 24 hours of the end of a snowfall</b>, across the full width of the walk on every side of the property. Corner lots also have to clear the curb cuts down to the street.</p>
<p>If a walk isn't cleared, the city can send a compliance letter, then have a contractor clear it and bill the property owner. You also can't shovel or blow the snow into the street or alley.</p>
<p>Superior has a similar rule: clear the sidewalk in front of your property within 24 hours of a snowfall. Proctor is stricter, at <b>12 hours</b>.</p>
<p>Need a patio, porch or steps done too? See <a href="/snow-shoveling-duluth-mn/">snow shoveling and snowblowing</a>.</p>
<p><a href="/guides/duluth-sidewalk-snow-rules/">Read the full guide to Duluth's sidewalk rules</a>.</p>`,
    facts: [["24 hrs", "After snow stops, in Duluth and Superior"], ["Full width", "Every side of the property, plus corner curb cuts"]],
    faq: [
      ["How long do I have to clear my sidewalk in Duluth?", "24 hours after the snowfall ends. If more snow falls, the city pushes re-checks back to 24 hours after the latest snowfall ends."],
      ["What happens if I don't clear it?", "The city can send a compliance letter. If it still isn't cleared, a contractor can clear it and the cost is charged to the property owner."],
      ["Can someone clear my sidewalk and driveway in one trip?", "Yes. Add the sidewalk when you book and it goes out as one job. If a plow driver only wants the driveway, a second local operator can take the shoveling. Your total doesn't change."],
    ],
    sources: [SRC.duluthSnow, SRC.superior, SRC.proctorCode],
    related: ["snow-shoveling-duluth-mn", "guides/duluth-sidewalk-snow-rules"],
  },
  {
    kind: "service", slug: "car-dig-out-duluth", short: "Car dig-outs", cardTitle: "Car dig-outs", cardText: "Freed from the berm the city plow left behind.", cardPrice: `Around $${DIGOUT.standardTotal}–$${DIGOUT.total}`,
    place: "Duluth", areaServed: [["Duluth", "MN"], ["Superior", "WI"]], serviceType: "Vehicle snow dig-out",
    title: "Car Dig-Out Duluth MN | Snowed-In Car Help | DRIFT",
    description: "Snowed in on a Duluth street? Book a local driver to dig out your car and clear the plow berm. Flat price, pay when you're free.",
    h1: "Car dig-outs in <em>Duluth</em>", h1Plain: "Car dig-outs in Duluth", cta: "Dig my car out",
    lead: "The city plow came through and buried your car in a wall of snow. Book a local driver with a snowblower or shovel and get out.",
    prices: [{ label: "One car", hint: "Street or lot", text: `$${DIGOUT.standardTotal}–$${DIGOUT.total}` }, { label: "Plus driveway", hint: "Add a plow", text: "Book both" }, { label: "Deep berm", hint: "12\"+ snow", text: "Offer more" }, { label: "Flat price", hint: "Not by the hour", text: "No surprises" }],
    pricesFine: "Dig-outs are a flat suggested price. You can offer more after a big storm to get picked up first.",
    drivewayFrom: DRIVEWAY_FROM,
    localTitle: "Snowed in <em>after the plow?</em>",
    local: `
<p>After a big storm the city plows push a hard ridge of snow along the curb, right where cars are parked. On a hill that ridge can be impossible to drive through.</p>
<p>Book a dig-out and a local driver clears around the car and breaks through the berm so you can get out. If you need to move the car for a snow emergency, <a href="/guides/duluth-winter-parking/">here's how Duluth's winter parking works</a>.</p>`,
    facts: [["Flat", "Suggested price, set before you book"], ["Live", "See your driver on the map"]],
    faq: [["How much does a car dig-out cost?", `About $${DIGOUT.standardTotal}–$${DIGOUT.total} suggested, including fees. You can offer more after a big storm.`], COMMON_FAQ.who],
    sources: [SRC.duluthParking],
  },
  {
    kind: "service", slug: "jump-start-duluth", short: "Jump-starts", cardTitle: "Jump-starts", cardText: "Dead battery at -20°? Someone nearby can help.", cardPrice: `Around $${JUMP.standardTotal}–$${JUMP.total}`,
    place: "Duluth", areaServed: [["Duluth", "MN"], ["Superior", "WI"], ["Hermantown", "MN"]], serviceType: "Roadside jump-start",
    title: "Jump-Start Service Duluth MN | Dead Battery Help | DRIFT",
    description: "Dead battery in the cold? Book a local driver with jumper cables or a jump pack in Duluth, Superior and Hermantown. Flat price, track them live.",
    h1: "Jump-starts in <em>Duluth</em>", h1Plain: "Jump-starts in Duluth", cta: "Get a jump-start",
    lead: "Car won't start on a below-zero morning? A local driver with a jump pack can come to you. Flat price, live tracking.",
    prices: [{ label: "Jump-start", hint: "At your home or work", text: `$${JUMP.standardTotal}–$${JUMP.total}` }, { label: "Flat price", hint: "Set before you book", text: "No surprises" }, { label: "Live", hint: "Track them in the app", text: "On the way" }, { label: "Tip", hint: "100% goes to the driver", text: "Optional" }],
    pricesFine: "If the battery is done for good, a jump only gets you to the shop. If someone's hurt or you're stuck on a highway, call 911.",
    drivewayFrom: DRIVEWAY_FROM,
    localTitle: "Cold-weather <em>battery help</em>",
    local: `
<p>Car batteries lose a lot of their power in deep cold, so the first sub-zero mornings of the season are when they quit. DRIFT drivers with a roadside kit can take jump-start jobs between plowing runs.</p>
<p>Book it like a plow: tell us where the car is, see the flat price, and watch the driver come to you.</p>`,
    facts: [["Flat", "Suggested price, set before you book"], ["Live", "See your driver on the map"]],
    faq: [["How much is a jump-start?", `About $${JUMP.standardTotal}–$${JUMP.total} suggested, including fees.`], COMMON_FAQ.who],
  },

  {
    kind: "service", footerOnly: true, published: "2026-12-27", slug: "snow-shoveling-duluth-mn", short: "Snow shoveling & snowblowing", cardTitle: "Shoveling & snowblowing", cardText: "Steps, walkways, patios and porches, by the job.",
    place: "Duluth", areaServed: [["Duluth", "MN"], ["Superior", "WI"], ["Hermantown", "MN"], ["Proctor", "MN"], ["Cloquet", "MN"], ["Esko", "MN"]], serviceType: "Snow shoveling and snowblowing",
    title: "Snow Shoveling & Snowblowing Service Duluth MN | DRIFT",
    description: "Hire someone to shovel or snowblow in Duluth, Superior and Hermantown: walkways, steps, patios and porches. Outline the area, see a price, pay when it's done.",
    h1: "Snow shoveling &amp; snowblowing in <em>Duluth, MN</em>", h1Plain: "Snow shoveling and snowblowing in Duluth, MN", cta: "Get it shoveled",
    lead: "Steps, walkways, patios, porches and sidewalks, cleared by a local operator with a shovel or snowblower. Outline what you want done, see a price, and pay only when it's finished.",
    prices: [["Steps + front walk", "About 100 sq ft", 100], ["City sidewalk", "60 ft long, 5 ft wide", 300], ["Walk + patio", "About 500 sq ft", 500], ["Corner lot", "About 1,000 sq ft", 1000]].map(([label, hint, sqft]) => { const p = sidewalkPrice(sqft / 5); return { label, hint, text: `$${p.standardTotal}–$${p.total}` }; }),
    pricesLead: "Typical suggested prices per visit, including the $10 call-out and $5 booking fee. Your price comes from the area you outline, and you can offer more or less.",
    pricesFine: "Adding shoveling to a driveway plow? You only pay the call-out and booking fee once. Deep snow costs a bit more. You're charged only after the job is done.",
    localTitle: "Shovel, blower <em>or plow?</em>",
    local: `
<p><b>What you can book.</b> Public sidewalks, front walks, steps, porches, patios and the path to the garage or the trash cans. Outline each area on a satellite map and add a note for anything that needs care.</p>
<p><b>Want ice melt too?</b> Check the salt box when you book shoveling. It adds 10% to the shoveling price, with a $10 minimum. Salting is only offered on shoveled areas, not whole driveways.</p>
<p><b>Have a driveway?</b> A <a href="/snow-plowing-duluth-mn/">plow</a> is the right tool, and you can add shoveling to the same booking. It goes to plow drivers first as one job. If one only wants the driveway, a shoveler can take the rest, and your total stays the same.</p>
<p><b>Car buried by the city plow?</b> That's a <a href="/car-dig-out-duluth/">car dig-out</a>, and it's a flat suggested price.</p>
<h3>Know your deadline</h3>
<ul><li><b>Duluth:</b> 24 hours after the snow stops, full width, every side of the property. <a href="/guides/duluth-sidewalk-snow-rules/">Full rules</a>.</li><li><b>Superior:</b> 24 hours after a snowfall.</li><li><b>Proctor:</b> 12 hours.</li></ul>
<p><b>For a parent or neighbor.</b> Add their address as its own property and book it from your phone. You'll get before and after photos when it's done.</p>`,
    facts: [["1 fee", "Add it to a plow and the call-out and booking fee are charged once"], ["Photos", "Before and after, on every job"], ["$0", "Contract or monthly fee"]],
    faq: [
      ["How much does snow shoveling cost in Duluth?", `On DRIFT, steps and a front walk are suggested at about $${sidewalkPrice(20).standardTotal}–$${sidewalkPrice(20).total}, and 60 feet of city sidewalk at about $${SIDEWALK.standardTotal}–$${SIDEWALK.total}, including fees. You choose what to offer.`],
      ["Can I hire someone to shovel just once?", "Yes. Every booking is one visit. There's no contract, no minimum number of visits and no monthly fee."],
      ["Will they use a shovel or a snowblower?", "It depends on the operator and the area. Steps and porches get shoveled. Longer walks are often faster with a snowblower. If it matters to you, add a note when you book."],
      ["Do you put down salt or ice melt?", "Yes, as an option on shoveling. It adds 10% to the shoveling price, with a $10 minimum."],
      ["Do I have to be home?", "No. Your map shows exactly what to clear, and you get before and after photos when it's done."],
      ["I have a snowblower. Can I earn money with it?", `Yes. DRIFT has shoveling, snowblowing and dig-out jobs for people without a plow truck. <a href="/drive.html">Earn with DRIFT</a>.`],
    ],
    sources: [SRC.duluthSnow, SRC.superior, SRC.proctorCode],
    related: ["sidewalk-snow-removal-duluth", "snow-plowing-duluth-mn", "learn/snowblower-vs-plow-service", "learn/how-much-snow-before-you-plow"],
  },

  // ---------------- guides ----------------
  {
    kind: "guide", slug: "guides/duluth-sidewalk-snow-rules", short: "Duluth sidewalk snow rules",
    crumbs: [["Home", "/"], ["Guides", null], ["Sidewalk snow rules", null]],
    place: "Duluth", title: "Duluth Sidewalk Snow Rules (2026): The 24-Hour Rule",
    description: "How Duluth's sidewalk snow removal rule works: 24 hours after snow ends, full width, corner curb cuts, what happens if you don't, and Superior's rule too.",
    h1: "Duluth sidewalk <em>snow rules</em>", h1Plain: "Duluth sidewalk snow rules", cta: "Get my sidewalk cleared",
    lead: "Duluth gives property owners 24 hours after it stops snowing to clear the sidewalk. Here's exactly what that means, and what happens if you miss it.",
    localKicker: "The rules", localTitle: "What Duluth <em>requires</em>",
    local: `
<h3>The deadline: 24 hours after the snow stops</h3>
<p>Property owners have to clear snow and ice from the sidewalk <b>within 24 hours of the end of a snowfall</b>. If another snowfall comes in, the city pushes re-checks back to 24 hours after the latest snow ends.</p>
<h3>How much you have to clear</h3>
<ul><li>The <b>full width</b> of the sidewalk</li><li>On <b>every side</b> of your property that has a sidewalk</li><li>On corner lots, the <b>curb cuts</b> at the corner and crosswalks, down to the street gutter</li></ul>
<h3>Where the snow can go</h3>
<p>Not in the street or the alley. That's against city rules. Pile it on your yard.</p>
<h3>If you don't clear it</h3>
<p>The city can send a compliance letter. If the walk still isn't cleared when an inspector comes back, a contractor clears it and <b>the cost is charged to the property owner</b>, and unpaid charges can end up on your property taxes.</p>
<h3>Superior, WI</h3>
<p>Superior's ordinance (106-10) also gives owners <b>24 hours</b> after a snowfall to clear the sidewalk in front of their property.</p>
<h3>Proctor, MN</h3>
<p>Proctor's city code is tighter. Snow and ice left on a public sidewalk for more than <b>12 hours</b> is a public nuisance and a petty misdemeanor.</p>
<h3>Can't do it yourself?</h3>
<p>Book a sidewalk clearing on DRIFT. A local driver with a snowblower handles it, and you can add your driveway to the same trip. <a href="/sidewalk-snow-removal-duluth/">See sidewalk prices</a>.</p>`,
    facts: [["24 hrs", "After snow stops"], ["Full width", "All sides + corner curb cuts"], ["No", "Snow in the street or alley"]],
    drivewayFrom: DRIVEWAY_FROM,
    faq: [
      ["How long do I have to shovel my sidewalk in Duluth?", "24 hours after the snowfall ends."],
      ["Do I have to clear the curb cut on a corner lot?", "Yes. Corner lots have to clear the curb cuts at the corner and crosswalks down to the street gutter."],
      ["Can I blow snow into the street in Duluth?", "No. It's against city rules to put snow in the street or alley."],
    ],
    sources: [SRC.duluthSnow, SRC.superior],
  },
  {
    kind: "guide", slug: "guides/duluth-winter-parking", short: "Duluth alternate side parking",
    crumbs: [["Home", "/"], ["Guides", null], ["Alternate side parking", null]],
    place: "Duluth", title: "Duluth Alternate Side Parking Schedule 2026–27 + Snow Rules",
    description: "Which side to park on this week in Duluth, the full 2026–27 odd/even alternate side parking schedule, the Sunday 4–8 pm changeover, snow emergency rules and fines.",
    h1: "Duluth alternate side parking <em>schedule</em>", h1Plain: "Duluth alternate side parking schedule",
    lead: "Which side of the street to park on this week, the full 2026–27 odd/even calendar, and what to do in a snow emergency so your car doesn't get ticketed or towed.",
    localKicker: "2026–27 season", localTitle: "Which side <em>this week</em>",
    local: `
<div class="callout"><p id="asp-now"><b>The rule:</b> park on the side the calendar shows for that week (odd or even house numbers). Weeks run Monday to Sunday, and you switch sides on <b>Sunday between 4 and 8 p.m.</b>, the only time both sides are allowed.</p></div>
<table><thead><tr><th>Week (Mon–Sun)</th><th>Park on the</th></tr></thead><tbody>
${ASP_WEEKS.map((w) => `<tr data-s="${w.s}" data-e="${w.e}"><td>${w.label}</td><td><b>${w.side}</b> side</td></tr>`).join("\n")}
</tbody></table>
<p class="fine">From the City of Duluth's 2026–27 calendar. Posted street signs override the calendar, so always check the sign on your block.</p>
<script>(function(){var d=new Date(),t=d.getFullYear()+"-"+String(d.getMonth()+1).padStart(2,"0")+"-"+String(d.getDate()).padStart(2,"0");document.querySelectorAll("tr[data-s]").forEach(function(r){if(t>=r.dataset.s&&t<=r.dataset.e){r.style.background="rgba(255,176,32,.14)";var c=r.children;for(var i=0;i<c.length;i++){c[i].style.color="#FFB020";c[i].style.fontWeight="600"}document.getElementById("asp-now").innerHTML="<b>This week ("+c[0].textContent+"): park on the "+c[1].textContent.replace(/ side$/,"")+" side.</b> Switch sides Sunday between 4 and 8 p.m."}})})();</script>
<h3>Snow emergencies</h3>
<p>The city can declare a snow emergency by <b>4 p.m.</b> on any day except Sunday, and it takes effect at <b>8 p.m.</b> that day. Move your car to the plowed side of the street between 4 and 8 p.m. When the emergency ends, move it back to the scheduled side by 8 p.m. The city says residents no longer need to move cars to amnesty lots. To get alerts, sign up for <a href="https://duluthmn.gov/northlandalert/" rel="nofollow">Northland Alert</a>.</p>
<h3>Tickets and towing</h3>
<p>An alternate side ticket is <b>$36</b> and a snow emergency ticket is <b>$42</b>, and your car can also be towed. If it was towed, call the city at (218) 730-5400.</p>
<h3>The easy fix: a clear driveway</h3>
<p>The simplest way to skip all of it is to park off the street. If your driveway is buried, <a href="/snow-plowing-duluth-mn/">book a plow on DRIFT</a> before the emergency starts. Already buried by the city plow? <a href="/car-dig-out-duluth/">Book a car dig-out</a>. And if you're stuck behind a plow on the way home, here's <a href="/learn/can-you-pass-a-snow-plow-minnesota/">when you can pass one</a>.</p>`,
    facts: [["Sun 4–8 pm", "Switch to the other side of the street"], ["$36", "Alternate side ticket ($42 in a snow emergency)"], ["(218) 730-5400", "Towed vehicle line"]],
    drivewayFrom: DRIVEWAY_FROM,
    faq: [
      ["What is the alternate side parking schedule in Duluth?", "Duluth uses an odd/even calendar. Each week (Monday to Sunday) you park on either the odd-numbered or even-numbered side of the street, and the sides switch every week. The full 2026–27 schedule is in the table on this page. Posted street signs take priority."],
      ["When is alternate side parking changeover in Duluth?", "Every Sunday between 4 p.m. and 8 p.m. Both sides are allowed only during that window."],
      ["What do I do in a Duluth snow emergency?", "Move your car to the plowed side of the street between 4 and 8 p.m. on the day it's declared, then back to the scheduled side by 8 p.m. after it ends. Sign up for Northland Alert to get notified."],
      ["How much is an alternate side parking ticket in Duluth?", "$36. A snow emergency ticket is $42, and your car can be towed."],
      ["What number do I call if my car was towed in Duluth?", "The city lists (218) 730-5400."],
    ],
    related: ["car-dig-out-duluth", "learn/can-you-pass-a-snow-plow-minnesota", "snow-plowing-duluth-mn"],
    sources: [SRC.duluthCalendar, SRC.duluthEmergency, SRC.duluthParking, SRC.duluthFines],
  },
  {
    kind: "guide", slug: "snow-plowing-cost-duluth", short: "How much snow plowing costs",
    crumbs: [["Home", "/"], ["Guides", null], ["Snow plowing cost", null]],
    place: "Duluth", title: "How Much Does Snow Plowing Cost in Duluth? (2026 Prices)",
    description: "Real per-storm snow plowing prices in Duluth, MN by driveway size, plus what makes it cost more, and per-storm vs. seasonal contracts.",
    h1: "What snow plowing <em>costs in Duluth</em>", h1Plain: "What snow plowing costs in Duluth",
    lead: "Per-storm prices for driveway plowing in Duluth by size, what pushes the price up, and how it compares to a seasonal contract.",
    prices: driveways, pricesKicker: "2026 prices", pricesTitle: "Per storm, by driveway size",
    localKicker: "What changes the price", localTitle: "Why prices <em>vary</em>",
    local: `
<h3>Size</h3>
<p>The biggest factor is how much area gets plowed. On DRIFT you outline it on a satellite map and the suggested price comes from the real square footage. The rate per square foot drops by half once a big driveway's price passes $50.</p>
<h3>Slope</h3>
<p>This is Duluth: steep driveways take longer and need more care, so the suggested price goes up a bit when you mark a moderate or steep slope.</p>
<h3>Snow depth</h3>
<p>Deeper snow is a bigger job. The suggested price goes up about 15% for 4–8 inches, 30% for 8–12 inches and 50% for a foot or more.</p>
<h3>Per storm vs. a seasonal contract</h3>
<p>Duluth averages about 90 inches of snow a winter, but it swings a lot. The 2022–23 winter set the record at 140.1 inches. The next one brought 38.7. A seasonal contract charges the same no matter what. Paying per storm means a light winter costs you less, and you're never locked in.</p>
<h3>What's included in the price</h3>
<p>Your offer, a <b>$10 call-out fee</b> that goes to the driver, and a <b>$5 booking fee</b>. Drivers keep 80% of your offer plus the call-out and every tip. You're charged only after the job is done.</p>`,
    facts: [["90\"", "Normal Duluth snowfall per winter, 1991–2020"], ["140\"", "Duluth's snowiest winter, 2022–23"], ["+15–50%", "For deep snow (4\"+)"]],
    drivewayFrom: DRIVEWAY_FROM,
    faq: [
      ["How much does it cost to plow a driveway in Duluth?", `Most single-car driveways come in around ${driveways[0].text} and two-car driveways around ${driveways[1].text} per storm, including fees.`],
      ["Is a seasonal snow plowing contract worth it in Duluth?", "It depends on the winter. A contract costs the same whether it's a light or heavy year. Paying per storm means you only pay for the snow that actually falls and you're never locked in."],
      COMMON_FAQ.price,
    ],
    sources: [SRC.normals, SRC.records, SRC.seasons],
    related: ["snow-plowing-duluth-mn", "learn/per-storm-vs-seasonal-snow-plowing-contract", "snow-shoveling-duluth-mn", "learn/how-much-snow-before-you-plow"],
  },
  {
    kind: "guide", slug: "snow-plowing-cost-superior-wi", short: "Snow plowing cost in Superior",
    crumbs: [["Home", "/"], ["Guides", null], ["Snow plowing cost in Superior", null]],
    place: "Superior", geoRegion: "US-WI", areaServed: [["Superior", "WI"]],
    title: "How Much Does Snow Removal Cost in Superior, WI? (2026 Prices)",
    description: "Real per-storm snow removal and plowing prices in Superior, WI by driveway size, what makes it cost more, and per-storm vs. seasonal contracts.",
    h1: "What snow removal <em>costs in Superior</em>", h1Plain: "What snow removal costs in Superior, WI",
    lead: "Per-storm prices for driveway plowing and snow removal in Superior, WI by size, what pushes the price up, and how it beats a seasonal contract.",
    prices: driveways, pricesKicker: "2026 prices", pricesTitle: "Per storm, by driveway size",
    localKicker: "What changes the price", localTitle: "Why prices <em>vary</em>",
    local: `
<h3>Size</h3>
<p>The biggest factor is how much area gets plowed. You outline it on a satellite map and the price comes from the real square footage, with the rate per square foot dropping by half once a big driveway's price passes $50.</p>
<h3>Slope and alley garages</h3>
<p>Steeper drives take more care, and many Superior garages sit off the alley. Outline the apron along with the driveway and mark the slope, and the price reflects the real job.</p>
<h3>Snow depth</h3>
<p>Superior gets the same lake-effect storms as Duluth across the bridge. The suggested price goes up about 15% for 4–8 inches, 30% for 8–12 inches and 50% for a foot or more.</p>
<h3>Per storm vs. a seasonal contract</h3>
<p>A seasonal contract charges the same in a light winter as a heavy one. Paying per storm means you only pay for the snow that falls, and you're never locked in.</p>
<h3>What's included</h3>
<p>Your offer, a <b>$10 call-out fee</b> to the driver, and a <b>$5 booking fee</b>. You're charged only after the job is done, and the sidewalk can go on the same trip to beat Superior's 24-hour rule.</p>`,
    facts: [["24 hrs", "To clear your sidewalk (Superior ordinance 106-10)"], ["+15–50%", "For deep snow (4\"+)"], ["$0", "Contract or monthly fee"]],
    drivewayFrom: DRIVEWAY_FROM,
    faq: [
      ["How much does snow removal cost in Superior, WI?", `Most single-car driveways come in around ${driveways[0].text} and two-car driveways around ${driveways[1].text} per storm, including fees. You choose your offer.`],
      ["Is a seasonal contract worth it in Superior?", "Only in a heavy winter. A contract costs the same either way; paying per storm means a light winter costs you less and you're never locked in."],
      COMMON_FAQ.price, COMMON_FAQ.who,
    ],
    sources: [SRC.superior],
    related: ["snow-removal-superior-wi", "snow-plowing-cost-duluth"],
  },
  {
    kind: "guide", slug: "snow-plowing-cost-hermantown-mn", short: "Snow plowing cost in Hermantown",
    crumbs: [["Home", "/"], ["Guides", null], ["Snow plowing cost in Hermantown", null]],
    place: "Hermantown", geoRegion: "US-MN", areaServed: [["Hermantown", "MN"]],
    title: "How Much Does Snow Plowing Cost in Hermantown, MN? (2026)",
    description: "Real per-storm snow plowing prices in Hermantown, MN by driveway size, including long and wide drives, plus per-storm vs. seasonal contracts.",
    h1: "What snow plowing <em>costs in Hermantown</em>", h1Plain: "What snow plowing costs in Hermantown, MN",
    lead: "Per-storm prices for driveway plowing in Hermantown by size, why long and wide drives are priced fairly, and how it beats a seasonal contract.",
    prices: driveways, pricesKicker: "2026 prices", pricesTitle: "Per storm, by driveway size",
    localKicker: "What changes the price", localTitle: "Why prices <em>vary</em>",
    local: `
<h3>Size — and why big drives aren't overpriced</h3>
<p>A lot of Hermantown driveways are longer and wider than in town. The price comes from the area you outline on a satellite map, and the rate per square foot drops by half once a big driveway's price passes $50, so long drives don't get priced out.</p>
<h3>Snow depth</h3>
<p>The official station at the airport next door averages 90.2 inches a winter. The suggested price goes up about 15% for 4–8 inches, 30% for 8–12 inches and 50% for a foot or more.</p>
<h3>Gravel and hazards</h3>
<p>Mark gravel, culverts, mailboxes and anything under the snow. Drivers plowing gravel keep the blade up a little, and the price accounts for it.</p>
<h3>Per storm vs. a seasonal contract</h3>
<p>With about 90 inches in a normal year it's tempting to lock in a contract, but a contract charges the same in a light winter too. Paying per storm means you only pay for the snow that falls.</p>
<h3>What's included</h3>
<p>Your offer, a <b>$10 call-out fee</b> to the driver, and a <b>$5 booking fee</b>. You're charged only after the job is done.</p>`,
    facts: [["90\"", "Normal snowfall at the airport, next door"], ["½ rate", "Per sq ft once a big driveway passes $50"], ["+15–50%", "For deep snow (4\"+)"]],
    drivewayFrom: DRIVEWAY_FROM,
    faq: [
      ["How much does it cost to plow a driveway in Hermantown?", `Most single-car driveways come in around ${driveways[0].text} and two-car around ${driveways[1].text}; long or extra-wide drives run about ${driveways[2].text} per storm, including fees.`],
      ["Why doesn't a big Hermantown driveway cost a fortune?", "Because the rate per square foot drops by half once a big driveway's price passes $50, so long and wide drives are priced fairly instead of by a flat per-foot rate."],
      COMMON_FAQ.price, COMMON_FAQ.who,
    ],
    sources: [SRC.normals],
    related: ["snow-plowing-hermantown-mn", "snow-plowing-cost-duluth"],
  },
  {
    kind: "guide", slug: "snow-plowing-cost-cloquet-mn", short: "Snow plowing cost in Cloquet",
    crumbs: [["Home", "/"], ["Guides", null], ["Snow plowing cost in Cloquet", null]],
    place: "Cloquet", geoRegion: "US-MN", areaServed: [["Cloquet", "MN"], ["Scanlon", "MN"]],
    title: "How Much Does Snow Plowing Cost in Cloquet, MN? (2026 Prices)",
    description: "Real per-storm snow plowing prices in Cloquet and Scanlon, MN by driveway size, what changes the price, and per-storm vs. seasonal contracts.",
    h1: "What snow plowing <em>costs in Cloquet</em>", h1Plain: "What snow plowing costs in Cloquet, MN",
    lead: "Per-storm prices for driveway plowing in Cloquet and Scanlon by size, what pushes the price up, and how it compares to a seasonal contract.",
    prices: driveways, pricesKicker: "2026 prices", pricesTitle: "Per storm, by driveway size",
    localKicker: "What changes the price", localTitle: "Why prices <em>vary</em>",
    local: `
<h3>Size</h3>
<p>The price comes from the area you outline on a satellite map, with the rate per square foot dropping by half once a big driveway's price passes $50.</p>
<h3>Snow depth</h3>
<p>Cloquet averages about 71 inches of snow a winter. The suggested price goes up about 15% for 4–8 inches, 30% for 8–12 inches and 50% for a foot or more.</p>
<h3>Overnight parking matters here</h3>
<p>From November 1 through March 31, Cloquet bans street and alley parking between midnight and 6 a.m., so a cleared driveway isn't optional. Booking before evening keeps every car off the street.</p>
<h3>Per storm vs. a seasonal contract</h3>
<p>A contract charges the same in a light winter as a heavy one. Paying per storm means you only pay for the snow that falls, and there's no commitment.</p>
<h3>What's included</h3>
<p>Your offer, a <b>$10 call-out fee</b> to the driver, and a <b>$5 booking fee</b>. You're charged only after the job is done.</p>`,
    facts: [["71\"", "Cloquet snowfall in a normal winter"], ["Nov 1 – Mar 31", "No overnight street parking"], ["+15–50%", "For deep snow (4\"+)"]],
    drivewayFrom: DRIVEWAY_FROM,
    faq: [
      ["How much does it cost to plow a driveway in Cloquet?", `Most driveways come in between ${driveways[0].text} and ${driveways[1].text} per storm, including fees. You choose your offer.`],
      ["Does Cloquet's overnight parking ban affect me?", "If you park on the street, yes — from November 1 through March 31 there's no parking midnight to 6 a.m., so a cleared driveway gives every car somewhere to go."],
      COMMON_FAQ.price, COMMON_FAQ.who,
    ],
    sources: [SRC.cloquetFaq, SRC.cloquetSnow],
    related: ["snow-plowing-cloquet-mn", "snow-plowing-cost-duluth"],
  },
  {
    kind: "guide", published: "2026-12-27", slug: "guides/when-will-duluth-plow-my-street", short: "When will Duluth plow my street?",
    crumbs: [["Home", "/"], ["Guides", null], ["When Duluth plows your street", null]],
    place: "Duluth", title: "When Will Duluth Plow My Street or Alley? (2026–27)",
    description: "Duluth's plowing order and time goals for main roads, residential streets and alleys, who clears the ridge at the end of your driveway, and what to do while you wait.",
    h1: "When will Duluth <em>plow my street?</em>", h1Plain: "When will Duluth plow my street or alley?",
    lead: "The city plows main roads first, then neighborhoods, then alleys. Here are the goals it sets for each, and how to time clearing your own driveway around them.",
    localKicker: "City plowing", localTitle: "The order and <em>the goals</em>",
    local: `
<table><thead><tr><th>Priority</th><th>What it covers</th><th>City's goal after snow stops</th></tr></thead><tbody>
<tr><td><b>1. Main arterials</b></td><td>Busy roads, bus routes, emergency access</td><td>Two lanes open within 36 hours</td></tr>
<tr><td><b>2. Residential</b></td><td>Neighborhood streets</td><td>One lane open within 48 hours</td></tr>
<tr><td><b>3. Alleys</b></td><td>Alleys, after everything else</td><td>Passable within 56 hours</td></tr></tbody></table>
<p>These are goals, not guarantees. Drifting or heavy snow can push them back, and in a storm that lasts two or three days, residential streets may not be plowed until it stops.</p>
<h3>Why is there a wall of snow at the end of my driveway?</h3>
<p>Plows push snow to the curb, and some of it lands across driveways. The city says clearing it is the <b>property owner's job</b>. It also suggests clearing the boulevard on the side the plow comes from, so the blade can drop its snow there before it reaches your driveway.</p>
<h3>Should I clear my driveway before or after the plow?</h3>
<p>If you can wait, after. You clear the ridge once instead of twice. If you need out sooner, clear a car's width now and the ridge later. On DRIFT you can <a href="/snow-plowing-duluth-mn/">book a plow now or schedule a 2-hour window</a> up to 6 days ahead.</p>
<h3>Garage off the alley?</h3>
<p>Alleys are last in line, so your apron may be clear before the alley is. Don't push the snow into the alley. That's against city rules.</p>
<h3>Car stuck at the curb?</h3>
<p>Move it before the plow comes if you can. <a href="/guides/duluth-winter-parking/">Alternate side parking and snow emergency rules</a> decide which side to be on. If it's already buried, book a <a href="/car-dig-out-duluth/">car dig-out</a>.</p>`,
    facts: [["36 hrs", "Goal for main roads"], ["48 hrs", "Goal for residential streets"], ["56 hrs", "Goal for alleys"]],
    faq: [
      ["How long does it take Duluth to plow residential streets?", "The city's goal is one lane open within 48 hours after the snow stops. Heavy or drifting snow can take longer."],
      ["When does Duluth plow alleys?", "Last. Alleys are priority 3, and the goal is to have them passable within 56 hours after the snow stops."],
      ["Does Duluth clear the snow the plow leaves in my driveway?", "No. The city says the property owner is responsible for the snow at the bottom of the driveway."],
      ["Can I push my driveway snow into the street before the plow comes?", "No. City ordinance prohibits it, and the city says violators will be fined. Pile it in your yard."],
    ],
    sources: [SRC.duluthFaq, SRC.duluthSnow, SRC.duluthParking],
    related: ["snow-plowing-duluth-mn", "guides/duluth-winter-parking", "guides/duluth-sidewalk-snow-rules", "learn/when-to-plow-during-a-snowstorm"],
  },
  {
    kind: "guide", published: "2026-12-27", slug: "guides/twin-ports-winter-parking-rules", short: "Winter parking rules by town",
    crumbs: [["Home", "/"], ["Guides", null], ["Winter parking rules by town", null]],
    place: "Duluth", title: "Winter Parking Rules: Hermantown, Proctor, Cloquet & Superior",
    description: "Winter street parking rules side by side for Hermantown, Proctor, Cloquet, Superior and Duluth: dates, overnight hours, changeover times and what gets you towed.",
    h1: "Winter parking rules <em>by town</em>", h1Plain: "Winter parking rules by town in the Twin Ports",
    lead: "Every town around Duluth handles winter street parking differently. Here are the dates and hours side by side, so you don't get towed ten minutes from home.",
    localKicker: "Side by side", localTitle: "Dates and <em>hours</em>",
    local: `
<table><thead><tr><th>Town</th><th>When</th><th>The rule</th></tr></thead><tbody>
<tr><td><b>Hermantown</b></td><td>Nov 1 – Apr 15</td><td>No parking on city streets, 2–10 a.m.</td></tr>
<tr><td><b>Proctor</b></td><td>Nov 15 – Apr 1</td><td>No parking on streets or alleys, 2–7 a.m.</td></tr>
<tr><td><b>Cloquet</b></td><td>Nov 1 – Mar 31</td><td>No parking on streets or alleys, midnight–6 a.m.</td></tr>
<tr><td><b>Superior, WI</b></td><td>Weekly</td><td>Switch sides Sunday, 4–8 p.m.</td></tr>
<tr><td><b>Duluth</b></td><td>Weekly</td><td>Switch sides Sunday, 4–8 p.m.</td></tr></tbody></table>
<h3>Hermantown</h3>
<p>The ban runs every night of the season, snow or no snow. When the city is plowing, police can have the car towed, and you pay the towing and storage before you get it back.</p>
<h3>Proctor</h3>
<p>The police chief can suspend the rule for a stretch when the weather allows street parking. If your car is in the way of snow removal it can be towed at your cost, on top of the fine. Proctor amended this ordinance in 2024, so if you're cutting it close, confirm the hours with the city.</p>
<h3>Cloquet</h3>
<p>The rule covers streets, alleys, boulevards, sidewalks and public grounds. Cars parked during those hours are tagged and towed. There's an exception for cars at a business that's open between midnight and 2 a.m.</p>
<h3>Superior</h3>
<p>Superior calls it calendar parking. Cars park on the odd or even side by the week, and Sunday from 4 to 8 p.m. is the window to switch. In a declared snow emergency there's no parking anywhere on the snow emergency route.</p>
<h3>Duluth</h3>
<p>Duluth alternates sides by the week too, with its own calendar and snow emergency rules. <a href="/guides/duluth-winter-parking/">See this week's side and the full 2026–27 schedule</a>.</p>
<h3>The easy way out</h3>
<p>Park in the driveway. If it's full of snow, book a plow in <a href="/snow-plowing-hermantown-mn/">Hermantown</a>, <a href="/snow-plowing-proctor-mn/">Proctor</a>, <a href="/snow-plowing-cloquet-mn/">Cloquet</a>, <a href="/snow-removal-superior-wi/">Superior</a> or <a href="/snow-plowing-duluth-mn/">Duluth</a> and pay only when it's done.</p>`,
    facts: [["2–10 am", "Hermantown, Nov 1 – Apr 15"], ["2–7 am", "Proctor, Nov 15 – Apr 1"], ["12–6 am", "Cloquet, Nov 1 – Mar 31"]],
    faq: [
      ["Can you park on the street overnight in Hermantown?", "Not from November 1 through April 15. City code bans parking on city streets from 2 to 10 a.m."],
      ["What are Proctor's winter parking hours?", "The city lists no parking on streets or alleys from 2 to 7 a.m., November 15 to April 1. The ordinance was amended in 2024, so check with the city for the latest."],
      ["When does Cloquet's winter parking ban end?", "March 31. It runs from November 1, midnight to 6 a.m. every night."],
      ["What time do you switch sides in Superior, WI?", "Sunday between 4 and 8 p.m."],
    ],
    sources: [SRC.hermantownCode, SRC.proctorParking, SRC.cloquetFaq, SRC.cloquet, SRC.superiorWinter, SRC.duluthParking],
    related: ["guides/duluth-winter-parking", "guides/when-will-duluth-plow-my-street", "snow-plowing-hermantown-mn", "snow-removal-superior-wi"],
  },
];
