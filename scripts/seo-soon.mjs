// Towns DRIFT isn't in yet. Each page has that town's own snow rules and a sign-up form, and says
// plainly that DRIFT isn't there. Never add a booking button or "live" here. When a town opens,
// move its entry to seo-content.mjs as a city().
// Rules only from the city's page, city code or local news (see sources). If it wasn't found, leave it out.
import { SIZES, estimateRange } from "../src/lib/estimate.js";
const R = (i) => estimateRange(SIZES[i].sqft).text;

export const soon = (o) => ({
  kind: "soon", cta: "Tell me when", crumbs: [["Home", "/"], ["New towns", "/bring-drift-to-my-town/"], [o.short, null]],
  description: `${o.desc} DRIFT isn't in ${o.place} yet.`,
  localTitle: `Snow rules in <em>${o.place}</em>`, ...o,
  faq: [
    [`Can I book a DRIFT plow in ${o.place} today?`, `No, not yet. DRIFT works in Duluth, Hermantown, Proctor, Esko, Cloquet and Superior right now. Sign up on this page and you'll hear from us if we open in ${o.place}.`],
    ...(o.faq || []),
    [`How do you decide where to open next?`, "Plow drivers first. A town needs enough local people with plows to show up in a storm, then enough neighbors who want them. If you have a plow, your sign-up counts the most."],
  ],
});

export const SOON = [
  soon({
    slug: "snow-plowing-two-harbors-mn", short: "Two Harbors, MN", place: "Two Harbors", region: "MN",
    title: "Snow Plowing in Two Harbors, MN: Rules and Cost | DRIFT",
    desc: "Two Harbors bans street parking 2 to 6 a.m. all winter and gives you 12 hours to clear the sidewalk.",
    local: `
<p><b>No street parking from 2 to 6 a.m., all winter.</b> That runs <b>November 1 through April 30</b> on every street in Two Harbors, snow or no snow. If it has snowed, the ban starts at 2 a.m. and lasts until your street is plowed curb to curb, even if that's the middle of the afternoon.</p>
<p><b>So the driveway matters.</b> With nowhere to leave a car overnight, a buried driveway means a ticket or a very early morning. Parking on a curbed boulevard isn't allowed either.</p>
<p><b>Sidewalks: 12 hours.</b> City code says the owner or occupant has to clear ice and snow from the sidewalk within 12 hours after it stops. That's half the time Duluth gives.</p>
<p><b>How much snow?</b> A normal winter is about <b>61 inches</b> in town, next to the lake. Duluth's airport, up on the hill, averages about 90.</p>`,
    facts: [["2–6 am", "No street parking, Nov 1 – Apr 30"], ["12 hrs", "To clear your sidewalk"], ["61\"", "Normal snowfall per winter"]],
    faq: [["Can I park on the street overnight in Two Harbors in winter?", "No. Parking is banned on every street from 2 to 6 a.m., November 1 through April 30. After snow, it's banned from 2 a.m. until the street is plowed curb to curb."]],
    sources: [["City of Two Harbors: winter parking", "https://twoharborsmn.gov/government/newsletter_other_miscellaneous_news/winter_parking.php"], ["Two Harbors city code 9.20", "https://codelibrary.amlegal.com/codes/twoharborsmn/latest/twoharbors_mn/0-0-0-15203"], ["Two Harbors city code 2.71 (sidewalks)", "https://codelibrary.amlegal.com/codes/twoharborsmn/latest/twoharbors_mn/0-0-0-453"], ["Minnesota snowfall averages, 1991–2020", "https://www.currentresults.com/Weather/Minnesota/annual-snowfall.php"]],
  }),
  soon({
    slug: "snow-plowing-virginia-eveleth-mn", short: "Virginia and Eveleth, MN", place: "Virginia and Eveleth", region: "MN",
    title: "Snow Plowing in Virginia and Eveleth, MN: Local Rules | DRIFT",
    desc: "Virginia gives you 12 hours to clear the sidewalk. Eveleth switches parking sides every day at 6 p.m.",
    local: `
<p><b>Neighbors with different rules.</b> If you live in one and park in the other, it's worth knowing both.</p>
<p><b>Virginia: 12 hours for the sidewalk.</b> City code calls leftover snow and ice on a public sidewalk a nuisance, and the owner or tenant has 12 hours after it stops to clear it. Starting at 24 hours, the city can clear it and add the cost to the property as a special assessment.</p>
<p><b>Virginia: keep your snow on your property.</b> The city says moving snow from private property onto a sidewalk or street is a misdemeanor. A driver has to pile it in the yard.</p>
<p><b>Eveleth: switch sides every day at 6 p.m.</b> Calendar parking runs <b>October 1 through April 30</b>. Odd dates, park on the odd side. Even dates, the even side. The changeover is 6 p.m. and police enforce it around the clock.</p>
<p><b>A clear driveway skips all of that.</b> Get the cars off the street and there's no side to remember.</p>`,
    facts: [["12 hrs", "To clear your sidewalk in Virginia"], ["6 pm", "Daily side switch in Eveleth, Oct 1 – Apr 30"]],
    faq: [["Which side do I park on in Eveleth today?", "Odd dates, the odd-numbered side. Even dates, the even side. It switches at 6 p.m., so in the evening use tomorrow's date."],
      ["What happens if I don't shovel in Virginia, MN?", "After 24 hours the city can clear the sidewalk itself and bill the cost to the property as a special assessment."]],
    sources: [["Virginia city code 7.05 (sidewalks)", "https://codelibrary.amlegal.com/codes/virginia/latest/virginia_mn/0-0-0-2235"], ["City of Virginia: snow removal policy", "https://www.virginiamn.us/department/public_works_department/snow.php"], ["Eveleth Police: calendar parking", "https://www.evelethpd.gov/parking"]],
  }),
  soon({
    slug: "snow-plowing-hibbing-mn", short: "Hibbing, MN", place: "Hibbing", region: "MN",
    title: "Snow Plowing in Hibbing, MN: Parking and Sidewalk Rules | DRIFT",
    desc: "Hibbing's calendar parking runs all year, 6 p.m. to 6 p.m., and sidewalks are due in 12 hours.",
    local: `
<p><b>Calendar parking never takes a season off.</b> On select Hibbing avenues you park on the even side on even dates and the odd side on odd dates, all year long. The day runs <b>6 p.m. to 6 p.m.</b>, so after 6 in the evening you go by tomorrow's date.</p>
<p><b>There's a separate rule when plows are out.</b> Hibbing has its own ordinance for parking during a snow plowing event, with a list of priority streets that get plowed to the curb first. The city has rewritten it in the last couple of years, so check the city's current version before a storm.</p>
<p><b>Nothing sits for more than 24 hours.</b> Cars, trailers, campers and ATVs can't stay in one spot on the street longer than a day.</p>
<p><b>Sidewalks: 12 hours.</b> City code gives the owner or tenant 12 hours after the snow stops. The city can start clearing at 24 hours and charge the property for it.</p>`,
    facts: [["6 pm", "When calendar parking switches sides"], ["12 hrs", "To clear your sidewalk"], ["24 hrs", "Longest a vehicle can sit on the street"]],
    faq: [["Is calendar parking in Hibbing only for winter?", "No. The city enforces it all year on select avenues, from 6 p.m. to 6 p.m."]],
    sources: [["City of Hibbing: parking enforcement", "https://www.hibbingmn.gov/255/Parking-Enforcement"], ["City of Hibbing: parking FAQ", "https://hibbingmn.gov/m/faq?cat=40"], ["Hibbing city code, chapter 7 (sidewalks)", "https://hibbingmn.gov/DocumentCenter/View/329/Chapter-7---Streets-and-Sidewalks-Generally-pages-279-300-PDF"], ["Hibbing snow plowing ordinance, December 2024 draft", "https://hibbingmn.gov/DocumentCenter/View/2537/Snow-Plowing-Ordinance-AMENDED-2024-12-16"]],
  }),
  soon({
    slug: "snow-plowing-grand-rapids-mn", short: "Grand Rapids, MN", place: "Grand Rapids", region: "MN",
    title: "Snow Plowing in Grand Rapids, MN: Winter Parking Rules | DRIFT",
    desc: "In Grand Rapids, Minnesota, cars have to be off the street whenever plows are working, Nov. 1 to May 1.",
    local: `
<p><b>This is Grand Rapids, Minnesota.</b> Search results love to hand you Michigan's rules. They're different.</p>
<p><b>Off the street whenever plows are working.</b> From <b>November 1 to May 1</b>, you can't leave a vehicle on any city street while plowing or snow removal is going on. There's no set hour to remember, which is the hard part: it depends on the storm.</p>
<p><b>Plan on it at 2 inches.</b> The city tells residents to expect plowing when snow reaches 2 inches or more. Once your street is cleared curb to curb, you can park on it again.</p>
<p><b>Get the heads-up.</b> Public Works sends an email the evening before when it expects to plow. Sign up through the community alert system on the city's website.</p>
<p><b>How much snow?</b> About <b>60 inches</b> in a normal winter, spread over about 51 days with snow. That's a lot of small storms, which is where paying per plow instead of per season can make sense.</p>`,
    facts: [["2\"", "When to expect plows and move your car"], ["Nov 1 – May 1", "Winter parking rule in effect"], ["60\"", "Normal snowfall per winter"]],
    faq: [["When do I have to move my car in Grand Rapids, MN?", "Any time plows are clearing streets between November 1 and May 1. Expect that at 2 inches of snow or more."]],
    sources: [["Herald-Review: winter parking reminder, December 2026", "https://www.newsbreak.com/grand-rapids-herald-review-1593305/5084904512569-winter-parking-ordinance-reminder-issued-in-grand-rapids"], ["Herald-Review: winter parking ordinance", "https://www.grandrapidsmn.com/news/grand-rapids-winter-parking-ordinance-begins-nov-1/article_ef7eedec-6f7f-11ee-8161-c3b69041a0e1.html"], ["Minnesota snowfall averages, 1991–2020", "https://www.currentresults.com/Weather/Minnesota/annual-snowfall.php"]],
  }),
  soon({
    slug: "snow-plowing-ashland-wi", short: "Ashland, WI", place: "Ashland", region: "WI",
    title: "Snow Plowing in Ashland, WI: Parking and Snow Rules | DRIFT",
    desc: "Ashland clears cars off residential streets from midnight to 6 a.m. in winter, and all day in a snow emergency.",
    local: `
<p><b>Midnight to 6 a.m., off the residential streets.</b> When Ashland turns on its winter parking ordinance, cars come off residential streets and avenues overnight. On Main and 3rd Streets, from Stuntz to 14th Avenue, it's 2 to 6 a.m. Last season the city switched it on in late November and started ticketing December 1.</p>
<p><b>Snow emergency: no street parking at all.</b> Ashland called one on December 23, 2026. Every city street was off limits until it was cleared, though alleys were allowed. After that the city goes to odd-even parking: even side on even dates, odd side on odd dates.</p>
<p><b>Watch where the pile goes.</b> City rules say snow can't be pushed into the public right-of-way, or onto a neighbor's property without written permission. The first time in a season you get a written notice. After that the city can fix it and bill you.</p>
<p><b>Why that matters for plowing:</b> whoever clears your driveway needs to know where your snow can go before they drop the blade.</p>`,
    facts: [["12–6 am", "No parking on residential streets in winter"], ["0", "Street parking in a snow emergency"], ["1", "Written notice before the city can bill you for misplaced snow"]],
    faq: [["Where can I park during a snow emergency in Ashland, WI?", "Not on any city street until it's cleared. In the December 2026 emergency the city allowed parking in alleys. Your own driveway is the safe bet."],
      ["Can I push snow into the street in Ashland?", "No. The city's property rules say snow can't be pushed onto the public right-of-way."]],
    sources: [["City of Ashland: news and winter parking", "https://www.coawi.org/m/newsflash"], ["Northern News Now: Ashland snow emergency, December 2026", "https://www.northernnewsnow.com/2026/12/23/ashland-declares-snow-emergency-bans-parking-city-streets/"], ["City of Ashland: property maintenance rules", "https://coawi.org/DocumentCenter/View/3035/Property-Maintenance-Pamphlet---Updated-2025?bidId="]],
  }),
  soon({
    slug: "snow-plowing-minneapolis-mn", short: "Minneapolis, MN", place: "Minneapolis", region: "MN",
    title: "Snow Plowing in Minneapolis: Snow Emergency and Sidewalk Rules",
    desc: "Minneapolis snow emergencies take three days and flip sides of the street. Sidewalks are due in 24 hours.",
    local: `
<p><b>A snow emergency is three days, three rules.</b></p>
<table><thead><tr><th>Day</th><th>Don't park here until it's fully plowed</th></tr></thead><tbody>
<tr><td><b>Day 1</b><br />9 p.m. – 8 a.m.</td><td>Either side of a snow emergency route</td></tr>
<tr><td><b>Day 2</b><br />8 a.m. – 8 p.m.</td><td>The even side of other streets, and both sides of parkways</td></tr>
<tr><td><b>Day 3</b><br />8 a.m. – 8 p.m.</td><td>The odd side of other streets</td></tr></tbody></table>
<p>Get it wrong and you're looking at a ticket and a tow. The city can also call winter parking restrictions in a snowy year, which limit parking to the odd side on streets that aren't snow emergency routes.</p>
<p><b>Sidewalks: 24 hours for houses.</b> Single-family homes and duplexes have 24 hours after the snow stops. Everyone else gets 4 daytime hours, counted from 8 a.m. to 5 p.m. That means the full width, down to bare pavement. On a corner lot, you also clear the curb cutouts to the gutter.</p>
<p><b>How much snow?</b> About <b>51 inches</b> in a normal winter.</p>`,
    facts: [["3 days", "How long a snow emergency lasts"], ["24 hrs", "To clear a sidewalk at a house or duplex"], ["51\"", "Normal snowfall per winter"]],
    faq: [["How long do I have to shovel my sidewalk in Minneapolis?", "24 hours after the snow stops for a single-family home or duplex. Other properties have 4 daytime hours, from 8 a.m. to 5 p.m."]],
    sources: [["City of Minneapolis: snow emergency parking rules", "https://www.minneapolismn.gov/getting-around/snow/snow-emergencies/snow-parking-rules/"], ["City of Minneapolis: sidewalk rules", "https://www.minneapolismn.gov/getting-around/snow/snow-clearing/sidewalk-snow-clearing/"], ["City of Minneapolis: winter parking restrictions", "https://www.minneapolismn.gov/getting-around/snow/winter-parking-restrictions/"], ["Minnesota snowfall averages, 1991–2020", "https://www.currentresults.com/Weather/Minnesota/annual-snowfall.php"]],
    also: ["snow-plowing-st-paul-mn", "twin-cities-suburbs-winter-parking"],
  }),
  soon({
    slug: "snow-plowing-st-paul-mn", short: "St. Paul, MN", place: "St. Paul", region: "MN",
    title: "Snow Plowing in St. Paul, MN: Night Plow, Day Plow and Alleys",
    desc: "St. Paul plows night routes at 9 p.m. and day routes at 8 a.m., and the city doesn't plow alleys.",
    local: `
<p><b>The city doesn't plow alleys.</b> If your garage opens onto one, that snow is on you and your neighbors. Many St. Paul blocks chip in and hire someone.</p>
<p><b>Night plow, then day plow.</b> When St. Paul declares a snow emergency, it does it by 3 p.m., usually after about 3 inches.</p>
<ul><li><b>9 p.m.:</b> no parking on Night Plow Routes. That's downtown and any street, or side of a street, with a Night Plow sign.</li><li><b>8 a.m. the next day:</b> no parking on Day Plow Routes. Those have <b>no sign at all</b>, which is what catches people.</li></ul>
<p>You can park again once the street is plowed to the curb. Cars can be ticketed and towed for up to <b>96 hours</b> after the emergency starts.</p>
<p><b>Sidewalks: 24 hours, full width.</b> Corner lots also clear the curbs, walkways and crosswalks out to the street.</p>`,
    facts: [["9 pm / 8 am", "Night and day plow routes start"], ["0", "Alleys plowed by the city"], ["24 hrs", "To clear your sidewalk"]],
    faq: [["Does St. Paul plow alleys?", "No. The city says it doesn't plow alleys, and many residents go in with neighbors to hire a private contractor."],
      ["How do I know if I'm on a Day Plow Route in St. Paul?", "If there's no Night Plow sign, it's a Day Plow Route. Day routes aren't marked."]],
    sources: [["City of St. Paul: snow emergency parking rules", "https://www.stpaul.gov/departments/public-works/street-maintenance/snow-emergency/saint-paul-snow-emergency-parking-rules"], ["City of St. Paul: snow FAQs", "https://www.stpaul.gov/departments/public-works/street-maintenance/snow-emergency/snow-related-faqs"], ["City of St. Paul: alleys and winter tips", "https://www.stpaul.gov/news/saint-paul-reminds-residents-and-visitors-about-snow-emergency-parking-rules-and-helpful"]],
    also: ["snow-plowing-minneapolis-mn", "twin-cities-suburbs-winter-parking"],
  }),
  soon({
    slug: "twin-cities-suburbs-winter-parking", short: "Twin Cities suburbs", place: "the Twin Cities suburbs", region: "MN", askTown: true,
    title: "Twin Cities Suburbs Winter Parking Rules, City by City | DRIFT",
    desc: "Overnight and after-snow street parking rules for Bloomington, Eagan, Edina, Maple Grove, Plymouth and more.",
    h1: "Twin Cities suburbs: <em>winter parking rules</em>", h1Plain: "Twin Cities suburbs winter parking rules, city by city",
    localTitle: "Seven suburbs, <em>side by side</em>",
    local: `
<p>Most suburbs want cars off the street overnight and after about 2 inches of snow. The hours and dates are where they differ.</p>
<table><thead><tr><th>City</th><th>Overnight</th><th>After snow</th></tr></thead><tbody>
<tr><td><b>Bloomington</b></td><td>Check with the city</td><td>Snow emergency: until your street is plowed full width</td></tr>
<tr><td><b>Eagan</b></td><td>Both sides OK, 6 p.m. – 6 a.m.</td><td>Daytime odd-even sides, Nov 15 – Apr 15</td></tr>
<tr><td><b>Edina</b></td><td>1–6 a.m., Nov 1 – Mar 31</td><td>1.5 inches, until plowed full width</td></tr>
<tr><td><b>Golden Valley</b></td><td>2–6 a.m., Nov 1 – Mar 31</td><td>2 inches, until plowed curb to curb</td></tr>
<tr><td><b>Maple Grove</b></td><td>2–6 a.m., all year</td><td>2 inches, until plowed curb to curb</td></tr>
<tr><td><b>Plymouth</b></td><td>2–5 a.m., all year</td><td>2 inches, until plowed curb to curb</td></tr>
<tr><td><b>Woodbury</b></td><td>2–6 a.m., Nov 1 – Apr 1</td><td>2 inches, until fully plowed</td></tr></tbody></table>
<p><b>Read it as a driveway problem.</b> In these cities the car has to be off the street right when the driveway is buried. Plymouth aims to have its streets done within nine hours after snow stops, so you may be waiting a while to park out front.</p>
<p><b>Sidewalk out front?</b> Maple Grove gives you 12 hours after the snow stops. Other cities set their own deadline, so check yours.</p>
<p><b>In the city instead?</b> See <a href="/snow-plowing-minneapolis-mn/">Minneapolis</a> and <a href="/snow-plowing-st-paul-mn/">St. Paul</a>. They work completely differently.</p>`,
    facts: [["2\"", "When most of these cities clear the streets of cars"], ["1.5\"", "Edina, the strictest here"], ["12 hrs", "To clear a sidewalk in Maple Grove"]],
    faq: [["Can I park on the street overnight in Plymouth or Maple Grove?", "No, not at any time of year. Plymouth's ban is 2 to 5 a.m. and Maple Grove's is 2 to 6 a.m."]],
    sources: [["Maple Grove", "https://www.maplegrovemn.gov/262/Snowplowing"], ["Plymouth", "https://www.plymouthmn.gov/departments/public-works/streets/snow-removal"], ["Woodbury", "https://www.woodburymn.gov/266/Snow-Ice-Control"], ["Edina", "https://edinamn.gov/Faq.aspx?QID=96"], ["Golden Valley", "https://goldenvalleymnnewsarchive.wordpress.com/2021/12/07/heed-these-annual-winter-reminders/"], ["Dakota County roundup (Eagan)", "https://www.limitless-news.com/local/dakota-county-winter-parking-rules"], ["Patch: December 2026 snow emergencies (Bloomington)", "https://patch.com/minnesota/minneapolis/snow-emergency-list-see-if-you-have-move-your-car-tonight-twin-cities"]],
    also: ["snow-plowing-minneapolis-mn", "snow-plowing-st-paul-mn"],
  }),
  {
    kind: "soon", slug: "bring-drift-to-my-town", short: "Bring DRIFT to my town", place: "your town", region: "MN", askTown: true, hub: true,
    title: "Bring DRIFT to My Town: On-Demand Snow Plowing | DRIFT",
    description: "Want on-demand snow plowing where you live? Tell us your town. DRIFT opens where local plow drivers and neighbors ask for it.",
    h1: "Bring DRIFT to <em>your town</em>", h1Plain: "Bring DRIFT to your town",
    localTitle: "How we pick the <em>next town</em>",
    local: `
<p><b>Drivers come first.</b> There's no point taking bookings in a town with nobody to plow them. So we open once enough local people with plows have raised their hand, and enough neighbors want them.</p>
<p><b>You're not signing up for anything.</b> No card, no contract. We'll contact you if DRIFT opens near you, and that's it.</p>
<p><b>Have a plow?</b> You'd set your own hours, see each job and what it pays before you take it, and keep 80% of the offer, the full $10 call-out and all of your tips. <a href="/drive.html">See how driving works</a>.</p>`,
    facts: [["6", "Towns open now, all around Duluth and Superior"], ["$0", "To sign up"]],
    faq: [["Where does DRIFT work today?", "Duluth, Hermantown, Proctor, Esko and Cloquet in Minnesota, and Superior, Wisconsin."]],
    sources: [],
  },
];
export const PRICE_LINE = `In Duluth, DRIFT suggests about ${R(0)} for a small driveway and ${R(1)} for a two-car driveway, fees included, for up to 4 inches of snow. The customer picks the final offer. Prices in a new town could be different.`;
