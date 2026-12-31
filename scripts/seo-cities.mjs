// Full setups for the cities DRIFT is most likely to open next: a city page, a learning center and
// guides written for that city. Same rules as seo-soon.mjs: never a booking button, never "live now",
// and every rule comes from the city's own page or local news (see sources). If it wasn't found, leave it out.
// Read the rules again each fall. Last full check: December 31, 2026.
import { soon } from "./seo-soon.mjs";

const L = (slug, text) => `<a href="/${slug}/">${text}</a>`;
const FM = "learn/fargo-moorhead", SC = "learn/st-cloud";

const SRC = {
  fargoSnow: ["City of Fargo: snow removal", "https://fargond.gov/live/snow-removal"],
  fargoResident: ["City of Fargo: resident responsibilities", "https://fargond.gov/public-works/snow-removal/residents-responsibilities"],
  fargoParking: ["Valley News Live: Fargo seasonal parking, October 2026", "https://www.valleynewslive.com/2026/10/30/seasonal-parking-restrictions-begin-sunday-fargo/"],
  fargoKfgo: ["KFGO: Fargo seasonal parking 2026–27", "https://kfgo.com/?p=1370064"],
  fargoTickets: ["Valley News Live: winter parking tickets, November 2026", "https://www.valleynewslive.com/2026/11/25/31-winter-parking-tickets-issued-before-fargos-first-snowfall/"],
  fargoBilled: ["Valley News Live: Fargo homes billed for sidewalks, December 2025", "https://www.valleynewslive.com/2025/12/05/nine-fargo-homes-billed-sidewalk-snow-removal-so-far-this-winter/"],
  mhdSnow: ["City of Moorhead: snow removal", "https://www.moorheadmn.gov/streets-transit/snow-removal/"],
  mhdWalk: ["City of Moorhead: sidewalk snow removal", "https://moorheadmn.gov/residents/code-enforcement/sidewalk-snow-removal"],
  mhdPark: ["City of Moorhead: parking enforcement", "https://www.moorheadmn.gov/emergency-services/police/about-the-police-department/parking-enforcement/"],
  mhdDistrict: ["City of Moorhead: snow removal districts", "https://www.moorheadmn.gov/departments/public-works/streets/snow-removal-districts"],
  mhdManual: ["City of Moorhead: snow and ice control manual (2019)", "https://moorheadmn.gov/home/showdocument?id=5873"],
  wfFaq: ["City of West Fargo: snow operations FAQ", "https://www.westfargond.gov/DocumentCenter/View/11017/West-Fargo-Snow-Operations-FAQ"],
  wfPlan: ["City of West Fargo: winter weather plan", "https://westfargond.gov/475/Snow-Plows"],
  mnSnow: ["Minnesota snowfall averages, 1991–2020", "https://www.currentresults.com/Weather/Minnesota/annual-snowfall.php"],
  fargoRecord: ["Minnesota DNR: conditions before the 1997 flood", "https://dnr.state.mn.us/climate/floods/1997/conditions.html"],
  blizzards: ["National Weather Service Grand Forks: blizzard history", "https://www.weather.gov/fgf/BlizzardClimatology"],
  ground: ["National Weather Service: ground blizzard, December 31, 2018", "https://www.weather.gov/fgf/2018_12_31_Blizzard"],
  scPark: ["City of St. Cloud: winter parking regulations", "https://www.ci.stcloud.mn.us/1733/Winter-Parking-Regulations"],
  scWorks: ["City of St. Cloud: Public Works, snow emergencies and sidewalks", "https://www.ci.stcloud.mn.us/103/Public-Works"],
  scPolicy: ["City of St. Cloud: snow and ice policy", "https://www.ci.stcloud.mn.us/369/Policies-Procedures"],
  scDrive: ["City of St. Cloud: tips for shoveling driveways", "https://www.ci.stcloud.mn.us/2109/Shoveling-Driveways"],
  scKnsiPark: ["KNSI: St. Cloud winter parking, 2025", "https://knsiradio.com/?p=781103"],
  scKnsiArea: ["KNSI: winter parking by city, October 2024", "https://knsiradio.com/?p=684320"],
  scWjonArea: ["WJON: winter parking restrictions, October 2024", "https://wjon.com/november-marks-the-start-of-winter-parking-restrictions/"],
  scWalk: ["KNSI: St. Cloud sidewalk costs, March 2026", "https://knsiradio.com/?p=817149"],
  scFine: ["KVSC: fine for moving snow into the street, January 2024", "https://www.kvsc.org/?p=30672"],
  scRecord: ["MPR News: St. Cloud's snowiest season", "https://www.mprnews.org/story/2023/04/24/st-cloud-joins-duluth-and-brainerd-for-snowiest-season-on-record"],
  scLow: ["St. Cloud State University: winter 2023–24 summary", "https://www.stcloudstate.edu/weather/monthlysummaries/feb2024.aspx"],
  bemWalk: ["City of Bemidji: sidewalk rules", "https://www.ci.bemidji.mn.us/vertical/sites/%7BDC40720D-A823-4643-91CD-6456402D11F6%7D/uploads/%7B36101A15-4243-4D59-9586-79A5078AA808%7D.PDF"],
  bemPlow: ["City of Bemidji: snowplowing policy", "https://www.ci.bemidji.mn.us/vertical/sites/%7BDC40720D-A823-4643-91CD-6456402D11F6%7D/uploads/Snowplowing_Policy.pdf"],
  bemBsu: ["Bemidji State University: parking on city streets", "https://www.bemidjistate.edu/services/public-safety/parking-regulations/parking-enforcement/"],
};

// ============================================================ city pages
export const CITY_PAGES = [
  soon({
    slug: "snow-plowing-fargo-moorhead", short: "Fargo-Moorhead", place: "Fargo-Moorhead", region: "ND", learn: FM,
    title: "Snow Plowing in Fargo-Moorhead: Local Rules | DRIFT",
    desc: "Fargo, Moorhead and West Fargo each have their own snow deadlines and parking rules.",
    localTitle: "One metro, <em>three rulebooks</em>",
    local: `
<p><b>Cross the river and the rules change.</b> The sidewalk you have a day to clear in Fargo is due by 9 tonight in Moorhead. In West Fargo you'd have two days.</p>
<table><thead><tr><th></th><th>Fargo</th><th>Moorhead</th><th>West Fargo</th></tr></thead><tbody>
<tr><td><b>Sidewalk due</b></td><td>24 hours</td><td>9 p.m. after it stops</td><td>48 hours</td></tr>
<tr><td><b>Streets plowed</b></td><td>Goal: 24 hours</td><td>Goal: 24 hours</td><td>Passable in 12–18 hours</td></tr>
<tr><td><b>Snow emergency</b></td><td>Any street, until it's cleared</td><td>Marked routes</td><td>Marked routes, 3 hours to move</td></tr></tbody></table>
<p>The full versions: ${L(FM + "/sidewalk-snow-rules", "sidewalks")}, ${L(FM + "/snow-emergency", "snow emergencies")} and ${L(FM + "/winter-parking", "winter parking")}.</p>
<p><b>Here, the wind plows too. Just not where you want.</b> Flat, open ground lets old snow get up and move on a blue-sky day. A driveway you cleared Tuesday can be drifted shut by Wednesday without another flake falling. ${L(FM + "/when-to-clear-your-driveway", "How to time it around the wind and the city plow")}.</p>
<p><b>An average winter tells you very little.</b> Normal is about <b>53 inches</b> in Moorhead. In 1996–97, Fargo-Moorhead got <b>117</b>. A season-long contract is a guess at which one you'll get. Paying per plow isn't.</p>`,
    facts: [["53\"", "Normal snowfall per winter in Moorhead, 1991–2020"], ["117\"", "What fell in 1996–97"], ["9 pm", "Moorhead's sidewalk deadline after snow stops"]],
    areasLabel: "Where we'd start", areas: ["Fargo", "Moorhead", "West Fargo", "Dilworth", "Horace"],
    faq: [
      ["Would DRIFT cover both sides of the river?", "That's the idea. Fargo, Moorhead and West Fargo are one drive for a plow, so we'd open them together. Nothing is decided until enough local drivers sign up."],
      ["Can I push my driveway snow into the street in Fargo?", "No. Fargo can fine you up to $500 for it. Moorhead and West Fargo don't allow it either. Pile it in your yard or on your own boulevard."],
    ],
    sources: [SRC.fargoSnow, SRC.fargoResident, SRC.mhdSnow, SRC.mhdWalk, SRC.wfFaq, SRC.mnSnow, SRC.fargoRecord],
    also: ["snow-plowing-st-cloud-mn", "snow-plowing-bemidji-mn"],
  }),
  soon({
    slug: "snow-plowing-st-cloud-mn", short: "St. Cloud, MN", place: "St. Cloud", region: "MN", learn: SC,
    title: "Snow Plowing in St. Cloud, MN: Parking and Snow Rules | DRIFT",
    desc: "St. Cloud's odd-even parking runs 1 to 7 a.m. all winter, and moving snow into the street can cost $250.",
    localTitle: "Winter in <em>St. Cloud</em>",
    local: `
<p><b>In much of St. Cloud, your car has a side.</b> From November 1 to April 1, between 1 and 7 a.m., odd dates mean the even side and even dates mean the odd side. It doesn't matter whether it snowed. ${L(SC + "/odd-even-parking", "See which side is right tonight")}.</p>
<p><b>In the rest, it can't be on the street at all.</b> West of Highway 15, north and west of the Sauk River, and in several other parts of town, overnight street parking is banned all winter. If that's you, the driveway is the only place left to park, so it has to be clear.</p>
<p><b>Live just outside the city?</b> Sartell, Sauk Rapids, Waite Park, St. Joseph and St. Augusta ban overnight street parking everywhere, on two different schedules. ${L(SC + "/winter-parking-by-town", "Compare them")}.</p>
<p><b>Your alley may be waiting on you, or the other way around.</b> Outside downtown, St. Cloud gets to alleys after the snow stops or once it's 4 inches deep. If your garage opens onto one, plan around that. ${L(SC + "/when-will-my-street-be-plowed", "See the plowing order")}.</p>
<p><b>Two winters, back to back.</b> St. Cloud set its record in 2022–23 with more than <b>88 inches</b>. The next winter had just <b>13.6 inches</b> by the end of February. Pay for a season up front and you'd have paid for both the same way.</p>`,
    facts: [["1–7 am", "Odd-even parking hours, Nov 1 – Apr 1"], ["48\"", "Normal snowfall per winter, 1991–2020"], ["$250", "Fine for pushing snow into a street or alley"]],
    areasLabel: "Where we'd start", areas: ["St. Cloud", "Sartell", "Sauk Rapids", "Waite Park", "St. Joseph", "St. Augusta"],
    faq: [
      ["Which side of the street do I park on in St. Cloud tonight?", `Go by the date after midnight. Odd date, even side. Even date, odd side. <a href="/${SC}/odd-even-parking/">This page works it out for you</a>.`],
      ["Can I push snow into the alley in St. Cloud?", "No. It's against city ordinance, and local news has reported the fine as $250 each time. Pile it in your yard or boulevard."],
    ],
    sources: [SRC.scPark, SRC.scPolicy, SRC.scWorks, SRC.scFine, SRC.scKnsiArea, SRC.mnSnow, SRC.scRecord, SRC.scLow],
    also: ["snow-plowing-fargo-moorhead", "twin-cities-suburbs-winter-parking"],
  }),
  soon({
    slug: "snow-plowing-bemidji-mn", short: "Bemidji, MN", place: "Bemidji", region: "MN",
    title: "Snow Plowing in Bemidji, MN: Parking and Snow Rules | DRIFT",
    desc: "Bemidji's seasonal parking signs mean no parking midnight to 7 a.m., November through April.",
    local: `
<p><b>Look for the words "seasonal parking."</b> On Bemidji streets with those signs, you can't park from <b>midnight to 7 a.m., November 1 through April 30</b>. Other blocks use calendar parking, which goes by the day of the week. Two streets over from yours may work differently, so read the sign on your own block.</p>
<p><b>Under 2 inches, don't wait for a plow.</b> The city's policy is that it generally doesn't plow for less than that, unless there's drifting or ice. Above it, crews go in this order: snow plow routes, business streets, quiet residential streets, then alleys and city lots.</p>
<p><b>That puts a lot of homes near the back of the line.</b> If you're on a side street with a garage off the alley, both your street and your alley come late. Clearing your own driveway may be the easy part.</p>
<p><b>Sidewalks: 24 hours, down to bare pavement.</b> Do the full width on every side of your lot. On a corner, clear the curb cuts and crosswalks out to the gutter too. The city checks when someone reports a walk, gives you a notice first, and can cite you or bill you if it's still not done.</p>
<p><b>Keep it out of the street and the alley.</b> Bemidji says shoveling snow into either one is against the law. Whoever plows you needs a spot in the yard to push to.</p>`,
    facts: [["12–7 am", "No parking on \"seasonal parking\" streets, Nov 1 – Apr 30"], ["2\"", "When the city generally starts plowing"], ["24 hrs", "To clear your sidewalk"]],
    faq: [
      ["When does Bemidji plow side streets?", "After the main snow plow routes and business streets. Alleys and city parking lots come last. The city generally starts at 2 inches."],
      ["How do I report a sidewalk that isn't shoveled in Bemidji?", "The city's sidewalk flyer lists (218) 759-3570. An inspector looks at it and gives the owner a chance to clear it first."],
    ],
    sources: [SRC.bemBsu, SRC.bemPlow, SRC.bemWalk],
    also: ["snow-plowing-grand-rapids-mn", "snow-plowing-fargo-moorhead"],
  }),
];

// ============================================================ learning centers
const hub = (o) => ({ kind: "cityhub", geoRegion: `US-${o.region}`, crumbs: [["Home", "/"], ["Learn", "/learn/"], [o.place, null]], ...o });
export const CITY_HUBS = [
  hub({
    slug: FM, city: "snow-plowing-fargo-moorhead", short: "Fargo-Moorhead snow guide", place: "Fargo-Moorhead", region: "ND",
    cardText: "Parking, sidewalks, snow emergencies and drifting in Fargo, Moorhead and West Fargo.",
    title: "Fargo-Moorhead Snow Guide: Parking, Sidewalks, Plowing",
    description: "Winter rules for Fargo, Moorhead and West Fargo side by side: where to park, when sidewalks are due, what a snow emergency means and when streets get plowed.",
    h1: "The Fargo-Moorhead <em>snow guide</em>", h1Plain: "The Fargo-Moorhead snow guide",
    lead: "Three cities, two states and three sets of snow rules inside one short drive. Find yours here.",
    askTitle: "What do you need to know?",
    asks: [
      ["I just got a parking ticket. Why?", "winter-parking", "Fargo tickets for the one-side rule even when the street is bare."],
      ["They called a snow emergency. Do I have to move?", "snow-emergency", "In Fargo, any street counts. In the other two, only marked routes."],
      ["How long do I have to shovel?", "sidewalk-snow-rules", "A day, two days, or until 9 tonight."],
      ["I cleared it and it drifted shut. Now what?", "when-to-clear-your-driveway", "Work with the wind and the city plow, and do it once."],
    ],
  }),
  hub({
    slug: SC, city: "snow-plowing-st-cloud-mn", short: "St. Cloud snow guide", place: "St. Cloud", region: "MN",
    cardText: "Tonight's parking side, sidewalk costs and the plowing order in St. Cloud and nearby towns.",
    title: "St. Cloud Snow Guide: Odd-Even Parking, Sidewalks, Plowing",
    description: "St. Cloud winter rules in plain English: which side to park on tonight, what an unshoveled sidewalk costs, when your street and alley get plowed, and the rules next door.",
    h1: "The St. Cloud <em>snow guide</em>", h1Plain: "The St. Cloud snow guide",
    lead: "Which side to park on tonight, when the plow gets to you, and what it costs if you skip the sidewalk.",
    askTitle: "What do you need to know?",
    asks: [
      ["Which side do I park on tonight?", "odd-even-parking", "It goes by tomorrow's date, and a few nights a winter it doesn't switch."],
      ["What are the rules in Sartell or Waite Park?", "winter-parking-by-town", "No overnight street parking, but the start time depends on the town."],
      ["When will my street or alley get plowed?", "when-will-my-street-be-plowed", "Main streets, then homes, then alleys. Plus a trick for the driveway ridge."],
      ["What happens if I don't shovel?", "sidewalk-snow-rules", "The bill starts around $160."],
    ],
  }),
];

// ============================================================ guides
const post = (hubSlug, o) => {
  const h = CITY_HUBS.find((x) => x.slug === hubSlug);
  return { kind: "citypost", published: "2026-12-31", hub: hubSlug, city: h.city, place: h.place, geoRegion: h.geoRegion,
    crumbs: [["Home", "/"], ["Learn", "/learn/"], [h.place, `/${hubSlug}/`], [o.short, null]], ...o, slug: `${hubSlug}/${o.slug}` };
};

// St. Cloud: finds the next 1–7 a.m. window (Minnesota time) and says which side it calls for.
const ODD_EVEN = `<script>(function(){var n=new Date(new Date().toLocaleString("en-US",{timeZone:"America/Chicago"})),h=n.getHours(),d=new Date(n);if(h>=7)d.setDate(d.getDate()+1);var m=d.getMonth()+1,day=d.getDate(),on=m>=11||m<=3||(m===4&&day===1),el=document.getElementById("asp-now");if(!el)return;if(!on){el.innerHTML="<b>Odd-even parking is off right now.</b> It starts again November 1.";return}var side=day%2?"EVEN":"ODD",name=d.toLocaleDateString("en-US",{weekday:"long",month:"long",day:"numeric"});el.innerHTML=(h>=1&&h<7?"<b>Right now, until 7 a.m.: ":"<b>Tonight: ")+"park on the "+side+" side.</b> That covers 1 to 7 a.m. on "+name+", in odd-even areas."})();</script>`;

export const CITY_POSTS = [
  // ---------------- Fargo-Moorhead ----------------
  post(FM, {
    slug: "winter-parking", short: "Winter parking rules",
    cardText: "One side of the street in Fargo, one day a week in Moorhead, and signed routes in West Fargo.",
    title: "Fargo Winter Parking Rules 2026–27, Plus Moorhead",
    description: "Fargo's overnight winter parking ban is gone in most neighborhoods, but the one-side rule isn't. Current rules for Fargo, Moorhead and West Fargo, with ticket costs.",
    h1: "Fargo-Moorhead <em>winter parking</em>", h1Plain: "Winter parking in Fargo, Moorhead and West Fargo",
    lead: "Fargo changed its rules, and a lot of what's online hasn't caught up. Here's what applies this winter.",
    facts: [["Nov 1 – Apr 15", "Fargo's one-side parking season"], ["$20–$25", "Typical Fargo winter parking ticket"], ["24 hrs", "Longest you can sit in one spot in Moorhead"]],
    body: `
<h2 id="changed">What changed in Fargo</h2>
<p>For years, Fargo banned parking from 1 to 7 a.m. on avenues some nights and streets on the others. <b>That rule is no longer enforced</b> between 19th Avenue North and 13th Avenue South, from the Red River to 25th Street. The change took effect in November 2025 and the signs came down.</p>
<div class="callout"><p><b>Still seeing the old rule?</b> You're not misreading it. When we checked on December 31, 2026, a page on the city's own website still listed the overnight ban. The city's October 2026 announcement says it's gone.</p></div>
<h2 id="fargo">Fargo: pick the right side</h2>
<p>What's left is simpler. From <b>November 1 through April 15</b>, you can park on only <b>one side</b> of posted streets. The area runs from 12th Avenue North to I-94, and from the river to 25th Street, including the Madison neighborhood.</p>
<ul><li><b>Which side?</b> The sign on your block tells you. There's no odd-even pattern to work out.</li><li><b>Does it have to snow?</b> No. Police wrote 31 tickets this season before the first snowfall on November 24.</li><li><b>What does it cost?</b> Usually $20 to $25. In a declared snow emergency it can be $100.</li><li><b>Downtown</b> has its own overnight rules all year. Those didn't change.</li></ul>
<h2 id="moorhead">Moorhead: know your day</h2>
<p>Moorhead gives each block one day a week when you can't park there in the daytime, all year, for garbage pickup and street work. In winter that matters more: it's also when plows come back for a second, wider pass. A car left there is in the way.</p>
<p>Two more to know. Nothing can sit on the street longer than <b>24 hours</b> without moving at least a block. And in posted Snow Removal Districts, breaking the no-parking schedule during a Snow Removal Declaration gets you <b>towed</b>, not just ticketed.</p>
<h2 id="west-fargo">West Fargo: watch the signed routes</h2>
<p>West Fargo's big rule only kicks in when it calls a snow emergency. Then cars have to come off marked snow emergency routes within three hours. The exception is downtown: on Sheyenne Street from Main Avenue to 7th Avenue, there's no parking from 2 to 6 a.m. on Tuesdays and Thursdays.</p>
<h2 id="easy">The easy way out</h2>
<p>None of this applies to a car in your driveway. The catch is keeping it clear enough to use. ${L(FM + "/when-to-clear-your-driveway", "Here's when to clear it so you only do it once")}.</p>`,
    faq: [
      ["Can I park on the street overnight in Fargo in winter?", "In most neighborhoods, yes, if you're on the side your sign allows. The old 1 to 7 a.m. ban is no longer enforced from 19th Avenue North to 13th Avenue South between the river and 25th Street. Downtown still has overnight rules all year."],
      ["When does winter parking end in Fargo?", "April 15. The one-side rule runs from November 1 through April 15."],
      ["How do I find my no-parking day in Moorhead?", "Check the sign on your block. There may be only one per block. You can also call Moorhead Public Works at (218) 299-5422."],
    ],
    sources: [SRC.fargoParking, SRC.fargoKfgo, SRC.fargoTickets, SRC.mhdPark, SRC.mhdDistrict, SRC.mhdSnow, SRC.wfFaq],
  }),
  post(FM, {
    slug: "snow-emergency", short: "Snow emergency rules",
    cardText: "Who has to move, how fast, and what it costs in each city.",
    title: "Fargo Snow Emergency Rules (and Moorhead, West Fargo)",
    description: "What a snow emergency means in Fargo, Moorhead and West Fargo: which streets it covers, how long you have to move your car, the fines, and when you can park again.",
    h1: "Snow emergency: <em>do I have to move?</em>", h1Plain: "Fargo, Moorhead and West Fargo snow emergency rules",
    lead: "It depends which city you're parked in. In Fargo it can be any street. Across the river, it's marked routes.",
    facts: [["4\"", "Forecast that lets Fargo's mayor declare one"], ["$100", "Fine for staying on the street in Fargo"], ["3 hrs", "To move your car in West Fargo"]],
    body: `
<h2 id="compare">The three cities, side by side</h2>
<table><thead><tr><th></th><th>Fargo</th><th>Moorhead</th><th>West Fargo</th></tr></thead><tbody>
<tr><td><b>Who has to move</b></td><td>Anyone parked on a street</td><td>Cars on primary routes, sometimes secondary</td><td>Cars on marked routes</td></tr>
<tr><td><b>What sets it off</b></td><td>4 inches or more in the forecast</td><td>The city's call</td><td>3 inches or more of buildup</td></tr>
<tr><td><b>Time to move</b></td><td>The city doesn't give one</td><td>At least 3 hours after it's announced</td><td>3 hours</td></tr>
<tr><td><b>If you don't</b></td><td>$100 fine</td><td>Can be towed</td><td>Ticket, possible tow</td></tr></tbody></table>
<h2 id="fargo">Fargo goes by the forecast</h2>
<p>This is the one that surprises people. Fargo doesn't need snow on the ground. The mayor can declare an emergency when the National Weather Service is <b>calling for 4 inches or more</b>, so it can start before the storm does.</p>
<p>You can park again once your block has been plowed <b>curb to curb for its whole length</b>, or when the mayor lifts it. One clear lane down the middle doesn't count. Fargo says it won't impound your car over this unless police decide it's a hazard.</p>
<h2 id="moorhead">Moorhead works in layers</h2>
<p>Primary snow emergency routes come first: no parking while the emergency is on. If the city adds secondary routes, those are off limits from <b>midnight to 8 p.m.</b> Live on neither? Keep an eye on your weekly no-parking day instead. ${L(FM + "/winter-parking", "More on that here")}.</p>
<h2 id="west-fargo">West Fargo starts a clock</h2>
<p>From the moment it's declared, you have <b>three hours</b> to get off a marked route. The city can call one at 3 inches, though it says it usually waits for 4. Not sure if you're on a route? They're signed, and the city has a map you can search by address.</p>
<h2 id="now">Is there one right now?</h2>
<p>This page can't tell you. Sign up for <b>Cass Clay Alerts</b>, the system Fargo uses to announce them, and check your own city's website or local news before you go to bed on a storm night.</p>
<h2 id="plan">Before the next one</h2>
<p>Decide tonight where the car goes. If the answer is the driveway, it has to be open <b>before</b> the emergency starts, not the morning after.</p>`,
    faq: [
      ["What happens if I leave my car on the street in a Fargo snow emergency?", "You can be fined $100. The city says it won't impound the car unless police find it's creating a hazard."],
      ["When can I park on the street again in Fargo?", "When your whole block has been cleared from curb to curb, or when the mayor lifts the emergency."],
      ["How many inches is a snow emergency in West Fargo?", "The city can declare one at 3 inches or more of snow and ice on the roads. It says its usual practice is 4."],
    ],
    sources: [SRC.fargoSnow, SRC.mhdSnow, SRC.mhdManual, SRC.wfFaq],
  }),
  post(FM, {
    slug: "sidewalk-snow-rules", short: "Sidewalk shoveling deadlines",
    cardText: "24 hours, 48 hours or 9 p.m. tonight, and what happens if you miss it.",
    title: "Fargo Sidewalk Snow Removal: Deadlines and Costs",
    description: "How long you have to shovel in Fargo, Moorhead and West Fargo, how a complaint turns into a bill, what it costs, and where the snow is allowed to go.",
    h1: "How long do I have <em>to shovel?</em>", h1Plain: "Sidewalk snow rules in Fargo, Moorhead and West Fargo",
    lead: "Same storm, three deadlines. Moorhead's is the one that sneaks up on you.",
    facts: [["24 hrs", "Fargo"], ["9 pm", "Moorhead, after the snow stops"], ["48 hrs", "West Fargo"]],
    body: `
<h2 id="deadlines">The deadlines</h2>
<table><thead><tr><th>City</th><th>Clear it by</th><th>If you don't</th></tr></thead><tbody>
<tr><td><b>Fargo</b></td><td>24 hours after snow stops</td><td>$75 or more, after a warning</td></tr>
<tr><td><b>Moorhead</b></td><td>9 p.m. after snow stops</td><td>Cost of the work plus $100</td></tr>
<tr><td><b>West Fargo</b></td><td>48 hours after snow stops</td><td>Billed for the work, after a notice</td></tr></tbody></table>
<p><b>Why Moorhead is the tricky one:</b> if the snow quits at 3 in the afternoon, you have until 9 that night. The same storm gives your friends in Fargo until 3 the next day.</p>
<h2 id="fargo">How a Fargo complaint becomes a bill</h2>
<ol><li>Someone reports your sidewalk, often through the Fargo One app.</li><li>An inspector comes by, usually the next day, takes photos and leaves a notice on your door.</li><li>You get <b>another 24 hours</b>.</li><li>Still not done? A contractor clears it and you get the bill, <b>$75 at the least</b>.</li></ol>
<p>This does happen. By early December 2025, Fargo had taken 100 complaints that winter and sent contractors to nine homes.</p>
<h2 id="repeat">Moorhead's second-offense rule</h2>
<p>The first time, an inspector leaves a card with a date to finish by. Get caught again <b>within a year</b> and there's no grace period: the penalty applies as soon as the complaint checks out.</p>
<h2 id="corner">On a corner? You have more to do.</h2>
<p>You owe every sidewalk that touches your lot. Moorhead includes the approaches to the crosswalk. West Fargo includes the crosswalk section on corner lots. Fargo includes the stretch that runs through your driveway.</p>
<h2 id="where">Where the snow can go</h2>
<p>Your yard or your own boulevard. Not the street, in any of the three. Fargo's fine goes up to <b>$500</b>, and Moorhead points out it's against Minnesota law as well as city code.</p>
<h2 id="old">Heard that Fargo's deadline is 9 p.m. too?</h2>
<p>Older news stories say so. Fargo's website now gives you 24 hours, and the city's public works manager said the same in December 2025.</p>
<h2 id="away">Leaving for the winter?</h2>
<p>The deadline doesn't wait for snowbirds. Line up a neighbor or a service before you go, and make sure they know <i>your</i> city's deadline, not theirs.</p>`,
    faq: [
      ["How long do I have to shovel my sidewalk in Fargo?", "24 hours after the snow stops. If someone reports it, the city inspects and gives you another 24 hours before a contractor does it and bills you."],
      ["What time do sidewalks have to be shoveled in Moorhead?", "By 9 p.m. after the snow stops falling."],
      ["Can I blow snow into the street in Fargo?", "No. The city can fine residents and businesses up to $500 for putting snow in the street or a cul-de-sac."],
    ],
    sources: [SRC.fargoResident, SRC.fargoBilled, SRC.mhdWalk, SRC.mhdSnow, SRC.wfPlan, SRC.wfFaq],
  }),
  post(FM, {
    slug: "when-to-clear-your-driveway", short: "When to clear your driveway",
    cardText: "Timing it around the wind and the city plow, so you only do it once.",
    title: "Driveway Drifted Shut in Fargo-Moorhead? When to Clear It",
    description: "Why Fargo-Moorhead driveways fill back in after the snow stops, when each city plows residential streets, who clears the ridge, and how to clear it just once.",
    h1: "When to clear it <em>so it stays clear</em>", h1Plain: "When to clear your driveway in Fargo-Moorhead",
    lead: "Two things undo your work here: the wind and the city plow. Plan around both and you'll do the job once.",
    facts: [["2.6", "Blizzards a year in the Red River Valley, on average"], ["12", "In 2021–22, the most on record"], ["12–24 hrs", "When cities aim to have streets plowed"]],
    body: `
<h2 id="wind">It stopped snowing. Why is my driveway full?</h2>
<p>Because around here, snow doesn't have to fall to move. On New Year's Eve 2018, the valley had blizzard conditions <b>with no snow falling at all</b>. The wind picked up what was already on the ground. The weather service calls it a ground blizzard.</p>
<p>In town, houses and trees break some of that wind. On the edges, next to open field or a new development with no trees yet, you get more of it. Drifts form where wind slows down, and the gap between a garage and a snowbank is a perfect spot.</p>
<h2 id="tricks">Three ways to get drifted in less</h2>
<ul><li><b>Pile downwind.</b> Look at which side drifted last time. Snow stacked on the windy side acts like a wall and drops more in your driveway.</li><li><b>Spread it out.</b> One tall pile next to the driveway catches more snow than a low, wide one.</li><li><b>Check the wind, not just the snow.</b> If the forecast has strong wind tomorrow and you can wait, wait.</li></ul>
<h2 id="plow">When the city plow comes</h2>
<table><thead><tr><th>City</th><th>Side streets</th><th>City's goal</th></tr></thead><tbody>
<tr><td><b>Fargo</b></td><td>After main routes, at the same time as alleys</td><td>Everything within 24 hours after snow stops</td></tr>
<tr><td><b>Moorhead</b></td><td>Usually starts between midnight and 4 a.m.</td><td>First pass within 24 hours after snow stops</td></tr>
<tr><td><b>West Fargo</b></td><td>At 3 inches or more</td><td>Passable 12 to 18 hours after snow stops</td></tr></tbody></table>
<p>Goals slip when it's blowing, for the same reason your driveway does.</p>
<p><b>Moorhead comes back.</b> The first pass may not reach the curb. A second one follows on your block's weekly no-parking day, and it can leave a fresh ridge. If you've ever wondered why there's a new one two days later, that's why.</p>
<h2 id="ridge">Who clears the ridge?</h2>
<p>You do. Moorhead's policy says so directly. West Fargo looked at snow gates, the attachment that holds snow back at each driveway, and put the cost at about <b>$3 million a year</b>. Fargo's snow page doesn't mention clearing driveways, so plan on doing it yourself there too.</p>
<div class="callout"><p><b>Dig a snow pocket.</b> West Fargo's tip: stand in your driveway facing the street and clear a space along the curb to your <b>left</b>. The plow comes from that side, so it drops its load there before it reaches you.</p></div>
<h2 id="order">Put it together</h2>
<ol><li><b>Need to leave?</b> Clear one car width and go.</li><li><b>Can wait?</b> Let the city plow pass, then do the whole thing.</li><li><b>Windy tomorrow?</b> Open what you need and save the full job for when it settles down.</li></ol>`,
    faq: [
      ["When does Fargo plow residential streets?", "After snow emergency and priority 2 routes. The city's goal is to have all streets plowed within 24 hours after the snow stops, though wind and more snow can push that back."],
      ["Does Moorhead clear the snow its plows leave in my driveway?", "No. City policy says removing it is the property owner's job, and it can't go back in the street."],
      ["What is a ground blizzard?", "Blizzard conditions caused by wind lifting snow that's already on the ground, with little or no new snow falling."],
    ],
    sources: [SRC.ground, SRC.blizzards, SRC.fargoSnow, SRC.mhdSnow, SRC.mhdManual, SRC.wfFaq],
  }),

  // ---------------- St. Cloud ----------------
  post(SC, {
    slug: "odd-even-parking", short: "Odd-even parking: tonight's side",
    cardText: "Which side to park on tonight, and who can't park on the street at all.",
    title: "St. Cloud Odd-Even Parking: Which Side Tonight?",
    description: "See which side of the street to park on tonight in St. Cloud, MN. Odd-even hours, the areas with a full overnight ban, rules near SCSU, and snow emergency towing.",
    h1: "St. Cloud odd-even: <em>which side tonight?</em>", h1Plain: "St. Cloud odd-even parking: which side tonight?",
    lead: "The rule runs 1 to 7 a.m., from November 1 to April 1, whether it snows or not.",
    sideNow: "<b>Odd date: park on the even side. Even date: park on the odd side.</b> Go by the date after midnight.",
    script: ODD_EVEN,
    facts: [["1–7 am", "When the side matters"], ["Nov 1 – Apr 1", "Every night, snow or no snow"], ["(320) 255-7209", "City parking questions"]],
    body: `
<h2 id="rule">The rule in one line</h2>
<p><b>Odd date, even side. Even date, odd side.</b> The side is set by the house numbers on it.</p>
<h2 id="midnight">The part that gets people ticketed</h2>
<p>You park at 6 p.m. on the 14th. By the time the rule starts at 1 a.m., it's the 15th. So <b>use tomorrow's date</b> when you park in the evening. The 15th is odd, so you want the even side.</p>
<table><thead><tr><th>You park on the evening of</th><th>Date at 1 a.m.</th><th>Park on the</th></tr></thead><tbody>
<tr><td>January 14</td><td>January 15</td><td><b>Even</b> side</td></tr>
<tr><td>January 15</td><td>January 16</td><td><b>Odd</b> side</td></tr>
<tr><td>January 30</td><td>January 31</td><td><b>Even</b> side</td></tr>
<tr><td>January 31</td><td>February 1</td><td><b>Even</b> side again</td></tr></tbody></table>
<div class="callout"><p><b>Two odd days in a row.</b> When a month has 31 days, the 31st and the 1st are both odd, so the side <b>doesn't switch</b>. In winter that's New Year's Eve into New Year's Day, and January 31 into February 1. Move out of habit and you'll be on the wrong side.</p></div>
<h2 id="ban">Where you can't park overnight at all</h2>
<p>Odd-even covers the older core of the city. In these areas, there's <b>no street parking from 1 to 7 a.m.</b> all season:</p>
<ul><li>North and west of the Sauk River</li><li>West of Highway 15</li><li>West of the Mississippi and south of 22nd Street South</li><li>North and east of Highway 10</li><li>East of the Mississippi and south of Highway 301 and Minnesota Boulevard</li></ul>
<p>On a paved street in those areas that's <b>less than 32 feet wide</b>, you can't park at any hour.</p>
<h2 id="scsu">Near St. Cloud State</h2>
<p>Read the sign, not the calendar. Streets around campus post either Monday-Wednesday-Friday or Tuesday-Thursday-Saturday, 1 to 7 a.m. Those apply <b>all year</b>, not just in winter.</p>
<h2 id="downtown">Downtown</h2>
<p>Local news lists the downtown hours as 2 to 6 a.m., with no street parking.</p>
<h2 id="emergency">In a snow emergency, a mistake costs more</h2>
<p>On a normal night, the wrong side is a ticket. In a declared snow emergency, the city says violators are ticketed and <b>towed immediately</b>, and you pay for the tow and the impound lot. An emergency lasts 72 hours unless the city ends it early. You can sign up for alerts on the city's website.</p>
<h2 id="skip">Skip the whole thing</h2>
<p>A car in your driveway doesn't have a side. If yours is buried, ${L(SC + "/when-will-my-street-be-plowed", "see when the city plow is due")} so you can clear it once.</p>`,
    faq: [
      ["Which side do I park on in St. Cloud on an odd day?", "The even side, between 1 and 7 a.m. On even dates, park on the odd side."],
      ["Does odd-even parking apply if it hasn't snowed?", "Yes. It's in effect from November 1 to April 1 regardless of snowfall."],
      ["What if I park before midnight?", "Go by tomorrow's date. The rule starts at 1 a.m., after the date has changed."],
      ["How long does a snow emergency last in St. Cloud?", "72 hours, though the city can end it sooner."],
    ],
    sources: [SRC.scPark, SRC.scWorks, SRC.scKnsiPark, SRC.scKnsiArea],
  }),
  post(SC, {
    slug: "winter-parking-by-town", short: "Winter parking by town",
    cardText: "Sartell, Sauk Rapids, Waite Park, St. Joseph and St. Augusta compared.",
    title: "Sartell, Sauk Rapids & Waite Park Winter Parking Rules",
    description: "Overnight winter parking hours for Sartell, Sauk Rapids, Waite Park, St. Joseph and St. Augusta, how they differ from St. Cloud, and what to do with guests and extra cars.",
    h1: "Winter parking, <em>town by town</em>", h1Plain: "Winter parking rules around St. Cloud, town by town",
    lead: "Leave St. Cloud and odd-even goes away. So does overnight parking on the street.",
    facts: [["1 am", "Ban starts in Sartell and St. Augusta"], ["2 am", "In Sauk Rapids, Waite Park and St. Joseph"], ["7 am", "Ends in all five"]],
    body: `
<h2 id="table">The hours</h2>
<table><thead><tr><th>Town</th><th>No street parking</th></tr></thead><tbody>
<tr><td><b>Sartell</b></td><td>1–7 a.m., streets and alleys</td></tr>
<tr><td><b>St. Augusta</b></td><td>1–7 a.m.</td></tr>
<tr><td><b>Sauk Rapids</b></td><td>2–7 a.m.</td></tr>
<tr><td><b>Waite Park</b></td><td>2–7 a.m.</td></tr>
<tr><td><b>St. Joseph</b></td><td>2–7 a.m.</td></tr>
<tr><td><b>St. Cloud</b></td><td>${L(SC + "/odd-even-parking", "Odd-even or a full ban, depending on where you live")}</td></tr></tbody></table>
<p>These run from November through March, snow or no snow. The hours come from local news coverage in fall 2024, so check with your town if you're cutting it close.</p>
<h2 id="mistake">The mistake people make when they move</h2>
<p>If you've lived in St. Cloud's core, you're used to picking a side. In these five towns <b>there is no right side</b>. Both are off limits overnight, every night.</p>
<h2 id="late">Works a late shift? Mind the hour.</h2>
<p>Get home to Waite Park at 1:30 a.m. and you have half an hour to sort out the cars. In Sartell, you're already late.</p>
<h2 id="full">More cars than driveway</h2>
<ul><li><b>Clear the full width.</b> A two-car driveway plowed one car wide is a one-car driveway, and the second car has nowhere legal to go.</li><li><b>Don't lose it to the pile.</b> Decide in November where the snow goes. By February, piles along the edges can cost you a parking spot.</li><li><b>Having people over?</b> Tell guests early, so nobody has to move a car at 1 a.m.</li><li><b>Don't block the sidewalk.</b> It has to stay open for people walking.</li></ul>
<h2 id="emergency">When there's a snow emergency</h2>
<p>In Sauk Rapids, cars parked illegally during a snow emergency can be ticketed or impounded. In St. Cloud they're towed right away. If one's been called, treat the street as closed until your block is plowed.</p>`,
    faq: [
      ["Can I park on the street overnight in Sartell in the winter?", "No. Parking isn't allowed on any street or alley from 1 to 7 a.m., November through March."],
      ["What are winter parking hours in Sauk Rapids?", "No street parking from 2 to 7 a.m. Waite Park and St. Joseph use the same hours."],
      ["Do these towns use odd-even parking?", "No. That's St. Cloud. In Sartell, Sauk Rapids, Waite Park, St. Joseph and St. Augusta, both sides of the street are off limits overnight."],
    ],
    sources: [SRC.scKnsiArea, SRC.scWjonArea, SRC.scPark],
  }),
  post(SC, {
    slug: "when-will-my-street-be-plowed", short: "When will my street be plowed?",
    cardText: "The city's order, the 4-inch alley rule, and how to beat the driveway ridge.",
    title: "When Will St. Cloud Plow My Street or Alley?",
    description: "St. Cloud's plowing order for main streets, residential streets and alleys, when crews start, and the 10-foot trick the city suggests to keep the plow ridge out of your driveway.",
    h1: "When will St. Cloud <em>plow my street?</em>", h1Plain: "When will St. Cloud plow my street or alley?",
    lead: "Main streets, then neighborhoods, then alleys. The city doesn't promise a finish time, but you can plan around the order.",
    facts: [["2\"", "When the city generally plows"], ["12–1 am", "When crews are normally called in"], ["10 ft", "To clear beside your driveway before the plow comes"]],
    body: `
<h2 id="order">The order</h2>
<ol><li><b>Main streets and downtown,</b> including downtown alleys</li><li><b>Residential streets</b> and city parking lots</li><li><b>All other alleys</b></li><li><b>City sidewalks,</b> bridges and steps</li></ol>
<p>Crews are normally called in at <b>midnight or 1 a.m.</b>, for snowfalls of about 2 inches or more. That's the reason the parking rules start at 1.</p>
<h2 id="alley">Garage on an alley? Read this one.</h2>
<p>Outside downtown, alleys wait until <b>the snow has stopped, or it's 4 inches deep</b>. So in a slow, all-day snowfall of 3 inches, your street can be plowed while your alley isn't.</p>
<p>If you need to get out early, keep one car on the street side when you can, on the ${L(SC + "/odd-even-parking", "right side for the date")}. And don't push your apron snow into the alley to get moving. That's a $250 fine, and it's in your own way.</p>
<h2 id="ridge">Beat the ridge: 10 feet to the left</h2>
<p>The city plows more than 350 miles of road and can't lift the blade at each driveway. But it does share a way to get less of it:</p>
<div class="callout"><p>Stand in your driveway <b>facing the street</b>. Clear about <b>10 feet along the curb to your left</b>. The plow comes from that direction, so it empties into that gap before it gets to your driveway.</p></div>
<p>It's a few minutes of extra shoveling. Chipping out a frozen ridge the next morning takes a lot longer.</p>
<h2 id="time">Before or after the plow?</h2>
<p><b>After, if you can wait.</b> You'll clear the end of the driveway once. If you have to be out by 6, open one car width and do the rest later.</p>
<h2 id="mailbox">The plow took out my mailbox</h2>
<p>If the snow coming off the plow knocked it down, the city says that's not its responsibility. The same goes for sprinklers, lighting and landscaping in the strip the city owns by the street. Mark them with stakes in the fall, before the ground freezes.</p>`,
    faq: [
      ["When does St. Cloud plow alleys?", "Downtown alleys are done with the main streets. All others wait until the snow stops or reaches 4 inches."],
      ["How much snow before St. Cloud plows?", "Generally 2 inches or more. Crews are normally called in at midnight or 1 a.m."],
      ["Who clears the snow the plow leaves in my driveway?", "You do. The city suggests clearing about 10 feet to the left of your driveway, facing the street, so the plow drops most of it before it reaches you."],
    ],
    sources: [SRC.scPolicy, SRC.scDrive, SRC.scPark, SRC.scFine],
  }),
  post(SC, {
    slug: "sidewalk-snow-rules", short: "Sidewalk rules and costs",
    cardText: "24 hours, down to bare concrete. Skip it and the bill starts around $160.",
    title: "St. Cloud Sidewalk Snow Removal: Deadline and Costs",
    description: "St. Cloud gives you 24 hours to clear the sidewalk. What counts as cleared, what corner lots owe, how the $160 bill adds up, and where you can't put the snow.",
    h1: "St. Cloud sidewalks: <em>what it costs to skip it</em>", h1Plain: "St. Cloud sidewalk snow rules and costs",
    lead: "You have 24 hours after the snow stops. After that, the city can do it for you, and it isn't cheap.",
    facts: [["24 hrs", "To clear it after snow stops"], ["~$160", "Where the city's bill starts"], ["$250", "Fine for putting snow in the street or alley"]],
    body: `
<h2 id="bill">How it gets to $160</h2>
<table><thead><tr><th>What</th><th>Cost</th></tr></thead><tbody>
<tr><td>Administrative fee</td><td><b>$75</b></td></tr>
<tr><td>Clearing it, per hour</td><td><b>$85</b></td></tr>
<tr><td>One-hour job</td><td><b>$160</b></td></tr></tbody></table>
<p>Those rates were reported in March 2026. Don't pay and it goes on your <b>property tax statement</b>.</p>
<h2 id="cleared">What "cleared" means</h2>
<ul><li><b>The full width.</b> One shovel's path down the middle doesn't pass.</li><li><b>Every side of your lot</b> that has a sidewalk.</li><li><b>Down to bare pavement.</b> If ice won't come up, put down salt or sand.</li></ul>
<h2 id="corner">Corner lots: go all the way to the gutter</h2>
<p>If you're on a corner, you also clear the ramps and the crosswalk openings, <b>right out to the street gutter</b>. City plows fill those in, so you may have to do them twice. It's what lets someone with a wheelchair or a stroller get through.</p>
<h2 id="where">The $250 mistake</h2>
<p>Pushing snow into a street, an alley or onto a sidewalk is its own violation, separate from the 24 hours. Local news has put the fine at <b>$250 each time</b>. That goes for whoever clears your driveway too, so tell them where the pile should go.</p>
<h2 id="freeze">Do it while it's snow</h2>
<p>Once people walk on it, it packs down, and after a cold night you're chipping ice. Same sidewalk, twice the work. If you can only get out once, go soon after it stops.</p>
<h2 id="help">Away, or can't do it?</h2>
<p>The city expects you to have someone lined up. Set that up in October, not during the first storm. To ask about your own sidewalk or report another, call Public Works at (320) 650-2900.</p>`,
    faq: [
      ["How long do I have to shovel my sidewalk in St. Cloud, MN?", "24 hours after the snow stops falling."],
      ["What happens if I don't shovel in St. Cloud?", "The city can clear it and bill you. In March 2026 that was reported as a $75 fee plus $85 an hour. Unpaid bills are added to your property taxes."],
      ["Can I shovel snow into the street in St. Cloud?", "No. Put it in your yard or on your boulevard. The fine has been reported as $250 per incident."],
    ],
    sources: [SRC.scWorks, SRC.scWalk, SRC.scFine],
  }),
];
