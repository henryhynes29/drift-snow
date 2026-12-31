// Builds DRIFT's search pages (city, service and guide pages) as fast static HTML,
// plus robots.txt and sitemap.xml. Output goes in /public, so Vite copies it into
// the site as-is. Edit the content in scripts/seo-content.mjs, then run:
//
//   node scripts/seo-pages.mjs
//
// Every price on these pages comes from src/lib/estimate.js (same math as the app).
import { mkdirSync, writeFileSync, readFileSync, existsSync } from "node:fs";
import { createHash } from "node:crypto";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { PAGES as BASE_PAGES, SITE, UPDATED } from "./seo-content.mjs";
import { LEARN_PAGES } from "./seo-learn.mjs";
import { SOON, PRICE_LINE } from "./seo-soon.mjs";
import { CITY_PAGES, CITY_HUBS, CITY_POSTS } from "./seo-cities.mjs";
import { DOCS, LEGAL_UPDATED, EMAIL } from "../src/legal.js";
import { JOB_PHOTOS } from "./job-photos.mjs";
const PAGES = [...BASE_PAGES, ...LEARN_PAGES, ...CITY_HUBS, ...CITY_POSTS, ...[...CITY_PAGES, ...SOON].map((p) => ({ h1: `Snow plowing in <em>${p.place}</em>`, h1Plain: `Snow plowing in ${p.place}`, geoRegion: `US-${p.region}`, ...p }))];

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const PUB = join(ROOT, "public");

const esc = (s) => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const url = (slug) => `${SITE}/${slug ? slug + "/" : ""}`;
const APP = "/?go=book"; // opens the app straight to booking
// Pages about something other than a driveway open that step instead: [link, closing line, closing button].
const shovelStep = { href: "/?go=shovel", line: "Outline what needs shoveling in a minute or two. It's free until you book.", cta: "See my shoveling price" };
const NO_PLOW = {
  "sidewalk-snow-removal-duluth": shovelStep, "snow-shoveling-duluth-mn": shovelStep, "guides/duluth-sidewalk-snow-rules": shovelStep, "guides/proctor-sidewalk-snow-rules": shovelStep,
  "car-dig-out-duluth": { href: "/?go=digout", line: "Tell us where the car is and which one it is. You're charged only when it's done.", cta: "Dig my car out" },
  "jump-start-duluth": { href: "/?go=jumpstart", line: "Tell us where the car is and which one it is. You're charged only when it's done.", cta: "Get a jump-start" },
};

// Real "last updated" dates. A page's date only moves when the words on that page change,
// so Google and Bing can trust it. Saved in scripts/seo-dates.json (commit that file).
const DATES_FILE = join(ROOT, "scripts", "seo-dates.json");
const DATES = existsSync(DATES_FILE) ? JSON.parse(readFileSync(DATES_FILE, "utf8")) : {};
const TODAY = process.env.SEO_DATE || new Date().toLocaleDateString("en-CA", { timeZone: "America/Chicago" });
const ISO = "@@ISO@@", LABEL = "@@LABEL@@"; // swapped for the page's own date once we know it
function dateFor(key, text) {
  const hash = createHash("sha256").update(text).digest("hex").slice(0, 16);
  if (DATES[key]?.hash !== hash) DATES[key] = { hash, date: TODAY };
  return DATES[key].date;
}
const monthLabel = (iso) => new Date(iso + "T12:00:00Z").toLocaleDateString("en-US", { month: "long", year: "numeric", timeZone: "UTC" });
// Only the page's own words count: not the menu, footer, styles or the date itself.
const ownWords = (html) => (html.match(/<title>[\s\S]*?<meta name="description"[^>]*>/)?.[0] || "") + html.slice(html.indexOf("</nav>"), html.lastIndexOf("<footer>"));
function writePage(file, key, html) {
  const iso = dateFor(key, ownWords(html));
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, html.replaceAll(ISO, iso).replaceAll(LABEL, monthLabel(iso)));
}

const ICON = {
  snow: '<path d="M12 2v20M4.9 6l14.2 12M4.9 18L19.1 6M9 3.5l3 2.5 3-2.5M9 20.5l3-2.5 3 2.5"/>',
  check: '<path d="M5 12.5l4.2 4.2L19 7"/>',
  pin: '<path d="M12 21s-7-6.2-7-11.5A7 7 0 0 1 19 9.5C19 14.8 12 21 12 21z"/><circle cx="12" cy="9.5" r="2.5"/>',
  cash: '<rect x="2" y="6" width="20" height="12" rx="2"/><circle cx="12" cy="12" r="2.5"/>',
  truck: '<path d="M3 7h10v9H3zM13 10h4l3 3v3h-7"/><circle cx="7" cy="17.5" r="1.8"/><circle cx="17" cy="17.5" r="1.8"/>',
  camera: '<path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.5"/>',
  arrow: '<path d="M5 12h14M13 6l6 6-6 6"/>',
};
const svg = (k, s = 20) => `<svg width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICON[k]}</svg>`;

// Same look as the homepage (src/Landing.jsx): paper, pine and gold. Change both together.
const CSS = `
:root{--bg:#F7F4ED;--bg2:#F1ECE1;--panel:#FFFFFF;--panel2:#FBF9F4;--line:rgba(22,32,27,.10);--lineHard:rgba(22,32,27,.18);
--ice:#16201B;--mist:#55605B;--dim:#6A746E;--amber:#2F6E57;--gold:#FFB020;--onGold:#1A1204;--good:#2F8E5E;--night:#15241C;--cream:#F4F1EA;
--fd:"Big Shoulders Display",Impact,"Arial Narrow Bold","Arial Narrow",sans-serif;--fb:"Instrument Sans",-apple-system,BlinkMacSystemFont,system-ui,"Segoe UI",sans-serif;--fm:"IBM Plex Mono",ui-monospace,Menlo,monospace}
*{box-sizing:border-box}html{scroll-behavior:smooth}
@view-transition{navigation:auto}
body{margin:0;background:var(--bg);color:var(--ice);font-family:var(--fb);-webkit-font-smoothing:antialiased;line-height:1.55}
a{color:inherit}.wrap{max-width:1120px;margin:0 auto;padding:0 22px}
:focus-visible{outline:2px solid var(--amber);outline-offset:3px}
.mono{font-weight:600;font-size:14px;color:var(--amber)}
nav{position:sticky;top:0;z-index:10;background:rgba(247,244,237,.86);backdrop-filter:saturate(160%) blur(18px);-webkit-backdrop-filter:saturate(160%) blur(18px);border-bottom:1px solid var(--line)}
nav .wrap{display:flex;align-items:center;justify-content:space-between;gap:16px;padding-top:12px;padding-bottom:12px}
.logo{display:flex;align-items:center;gap:10px;font:900 26px/1 var(--fd);letter-spacing:.06em;text-decoration:none}
.mark{width:32px;height:32px;border-radius:8px;background:#2F6E57;display:grid;place-items:center}
.navlinks{display:flex;gap:22px}.navlinks a,.signin{color:var(--mist);text-decoration:none;font-weight:500;font-size:14.5px;white-space:nowrap}.navlinks a:hover,.signin:hover{color:var(--ice)}.navlinks a.earn{color:var(--amber);font-weight:700}
.navend{display:flex;align-items:center;gap:14px}.signin{font-weight:600}
.navbtn{padding:10px 18px;border-radius:999px;background:var(--ice);color:var(--cream);font-weight:600;font-size:14px;text-decoration:none;white-space:nowrap}
.tabs{display:none}
.btn{display:inline-flex;align-items:center;justify-content:center;gap:10px;min-height:56px;padding:0 28px;border-radius:999px;background:var(--gold);color:var(--onGold);font-weight:600;font-size:17px;text-decoration:none;border:1.5px solid transparent;transition:background .15s}
.btn:hover{background:#FFC04D}.btn.sm{min-height:46px;padding:0 20px;font-size:15px}
.ghost{background:transparent;color:var(--ice);border-color:var(--lineHard)}.ghost:hover{background:rgba(22,32,27,.05)}
.hero{position:relative;overflow:hidden;padding:26px 0 56px;background:radial-gradient(60% 50% at 88% 12%,rgba(47,110,87,.08),transparent 60%)}
.topo{position:absolute;inset:0;width:100%;height:100%;opacity:.06;pointer-events:none}
.hgrid{position:relative;display:grid;grid-template-columns:minmax(0,1fr);gap:44px;align-items:center}.hgrid.two{grid-template-columns:minmax(0,1.25fr) minmax(0,.75fr)}
.crumbs{font-size:13.5px;color:var(--dim)}.crumbs a{color:var(--mist);text-decoration:none}.crumbs a:hover{color:var(--ice)}
h1{font:900 clamp(50px,7vw,88px)/.9 var(--fd);text-transform:uppercase;letter-spacing:-.003em;margin:22px 0 18px;max-width:11.5em;text-wrap:balance}
h1 em{font-style:normal;color:var(--amber)}h2 em{font-style:normal;color:var(--amber)}
.lead{font-size:clamp(17px,1.7vw,19px);line-height:1.5;color:var(--mist);max-width:560px;margin:0 0 26px}
.ctas{display:flex;gap:10px;flex-wrap:wrap}
.under{margin:16px 0 0;color:var(--mist);font-size:14.5px}
.road{position:relative;height:62px;margin-top:34px;border-bottom:3px solid var(--ice)}
.road svg{position:absolute;bottom:-2px;left:0;width:150px;height:66px;overflow:visible}.road i{position:absolute;left:158px;right:0;bottom:0;height:15px;border-radius:14px 3px 0 0;background:#fff;box-shadow:inset 0 -6px 9px rgba(85,110,130,.28),0 0 0 1px rgba(22,32,27,.10)}
.paper{position:relative;background:#fff;border:1px solid var(--line);border-bottom:0;border-radius:22px 22px 0 0;padding:28px 26px 22px;box-shadow:0 20px 50px rgba(22,32,27,.12);transform:rotate(-1deg)}
.paper:after{content:"";position:absolute;left:0;right:0;bottom:-9px;height:10px;background:linear-gradient(135deg,#fff 50%,transparent 50%) 0 0/14px 10px repeat-x,linear-gradient(225deg,#fff 50%,transparent 50%) 0 0/14px 10px repeat-x}
.paper .top{font-size:13px;font-weight:500;color:#566170}.paper .ttl{font-weight:600;font-size:28px;line-height:1.1;letter-spacing:-.03em;margin:8px 0 12px}
.pr{display:flex;justify-content:space-between;align-items:baseline;gap:14px;padding:12px 0;border-bottom:1px dashed #C9D2DD}.pr span{font-weight:500;font-size:16px}.pr small{display:block;font-size:13px;color:var(--mist);font-weight:400}.pr b{font:900 30px/1 var(--fd);white-space:nowrap}
.paper .end{margin:14px 0 0;font-size:13px;line-height:1.5;color:#4B5563}
.press{background:var(--bg2);border-top:1px solid var(--line);border-bottom:1px solid var(--line);padding:0}
.press .wrap{display:grid;grid-template-columns:auto 1fr 1fr;gap:34px;align-items:center;padding-top:26px;padding-bottom:26px}
.press .seen{font:900 28px/.95 var(--fd);text-transform:uppercase}.press a{display:block;text-decoration:none;border-left:1px solid var(--lineHard);padding-left:20px;font-size:14.5px;line-height:1.45;color:var(--mist)}.press a b{display:block;font:900 17px/1.2 var(--fd);letter-spacing:.03em;color:var(--ice);margin-top:6px}.press a:hover b{color:var(--amber)}
section{padding:68px 0}
h2{font-weight:600;font-size:clamp(32px,4.2vw,50px);line-height:1.05;letter-spacing:-.035em;margin:0 0 16px;text-wrap:balance}
h3{font-size:19px;letter-spacing:-.015em;margin:0 0 6px}
.sub{color:var(--mist);font-size:17px;max-width:600px;margin:0 0 28px}
.card{background:var(--panel);border:1px solid var(--line);border-radius:20px;padding:22px}
.money{background:linear-gradient(180deg,var(--bg),var(--bg2) 25%,var(--bg2) 75%,var(--bg))}.money .wrap{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:56px;align-items:center}
.fine{font-size:14.5px;color:var(--mist);margin:0;max-width:520px}
.steps{list-style:none;margin:26px 0 0;padding:0;display:grid;grid-template-columns:repeat(4,1fr);gap:0;border-top:3px solid var(--ice)}
.steps li{padding:20px 22px 0 0}.steps b.n{display:block;font:900 46px/1 var(--fd);color:var(--amber);margin-bottom:12px}
.steps p{margin:0;color:var(--mist);font-size:15px}
.local{display:grid;grid-template-columns:minmax(0,1.45fr) minmax(0,.75fr);gap:56px;align-items:start}
.prose p{font-size:17px;line-height:1.62;color:#39443E;margin:0 0 18px;max-width:66ch}.prose p b{color:var(--ice)}.prose ul,.prose ol{color:#39443E;font-size:17px;line-height:1.6;padding-left:22px;margin:0 0 18px;max-width:66ch}.prose li{margin:6px 0}.prose li b{color:var(--ice)}
.prose h2{margin-bottom:22px}.prose h3{font-size:21px;margin:30px 0 8px}
.prose a,details a{color:var(--amber);font-weight:600;text-decoration:underline;text-underline-offset:3px;text-decoration-thickness:1px}
.prose table{width:100%;border-collapse:collapse;margin:10px 0 22px;font-size:15.5px}.prose th,.prose td{text-align:left;vertical-align:top;padding:12px 12px 12px 0;border-bottom:1px solid var(--line);color:#39443E}.prose th{color:var(--mist);font-weight:600;font-size:13.5px;border-bottom:2px solid var(--ice)}.prose td b{color:var(--ice)}
.side{position:sticky;top:92px;display:grid;gap:26px}
.facts{background:radial-gradient(130% 90% at 12% 0%,#24493A 0%,var(--night) 70%);color:var(--cream);border-radius:22px;padding:8px 24px}
.fact{padding:20px 0;border-top:1px solid rgba(255,255,255,.12)}.fact:first-child{border-top:0}
.fact b{display:block;font:900 40px/1 var(--fd);color:var(--gold)}.fact span{display:block;font-size:14.5px;line-height:1.45;color:rgba(244,241,234,.78);margin-top:5px}
.areas h3{margin-bottom:12px}
.chips{display:flex;flex-wrap:wrap;gap:8px}
.chip{display:inline-flex;align-items:center;min-height:42px;padding:0 15px;border-radius:999px;border:1px solid var(--lineHard);background:var(--panel);font-size:14.5px;font-weight:500;color:var(--ice);text-decoration:none}span.chip{background:none;border-color:var(--line);color:var(--mist)}
a.chip:hover{border-color:var(--amber);color:var(--amber)}
.list{border-top:1px solid var(--lineHard);margin-top:26px}
.list a{display:grid;grid-template-columns:minmax(0,.8fr) minmax(0,1.2fr) 190px;gap:6px 28px;align-items:baseline;padding:20px 0;border-bottom:1px solid var(--lineHard);text-decoration:none}
.list .t{font-weight:600;font-size:21px;letter-spacing:-.02em;line-height:1.25}.list .d{color:var(--mist);font-size:15.5px}.list .p{text-align:right;color:var(--amber);font-weight:600;font-size:15px;white-space:nowrap}.list a:hover .t{color:var(--amber)}
.group{margin-bottom:64px}.group .list{margin-top:0}
details{border-bottom:1px solid var(--lineHard)}details:first-of-type{border-top:1px solid var(--lineHard)}
summary{cursor:pointer;list-style:none;padding:22px 52px 22px 0;font-weight:600;font-size:clamp(17px,2vw,20px);line-height:1.3;position:relative}
summary::-webkit-details-marker{display:none}
summary:after{content:"+";position:absolute;right:0;top:50%;width:34px;height:34px;margin-top:-17px;border:1px solid var(--lineHard);border-radius:50%;display:grid;place-items:center;font-size:20px;font-weight:300;color:var(--mist);transition:transform .2s}
details[open] summary:after{transform:rotate(45deg);color:var(--amber);border-color:var(--amber)}
details p{margin:0 0 24px;color:var(--mist);font-size:16px;line-height:1.6;max-width:700px}
.final{padding:12px 0 88px}
.room{position:relative;overflow:hidden;border-radius:28px;color:var(--cream);padding:60px 54px;display:grid;grid-template-columns:1.3fr .7fr;gap:40px;align-items:end;background:radial-gradient(80% 120% at 100% 0%,rgba(255,176,32,.13),transparent 55%),linear-gradient(165deg,#24493A,var(--night) 55%,#0F1C15)}
.room h2{font:900 clamp(40px,6vw,62px)/.92 var(--fd);letter-spacing:0;text-transform:uppercase;margin:0}.room h2 em{color:var(--gold);display:block}.room .sub{color:rgba(244,241,234,.78);margin:18px 0 0}.room .btn{width:100%}
footer{background:#0C0F0D;padding:46px 0 calc(48px + env(safe-area-inset-bottom));color:rgba(244,241,234,.6);font-size:14px}
.fgrid{display:grid;grid-template-columns:1.3fr 1fr 1fr 1fr;gap:28px}
footer .fh{color:var(--cream);font-weight:600;font-size:14px;margin:0 0 10px}
footer a{display:block;color:rgba(244,241,234,.74);text-decoration:none;margin:8px 0}footer a:hover{color:#fff}
.sources{font-size:13.5px;color:var(--dim);max-width:820px}.sources a{color:var(--mist)}
.updated{font-size:14px;color:var(--dim);margin-top:16px}
.article .prose h2{font-size:clamp(27px,3.2vw,36px);margin:44px 0 14px;scroll-margin-top:90px}.article .prose h2:first-child{margin-top:0}
.callout{border-left:3px solid var(--amber);background:var(--panel);border-radius:0 14px 14px 0;padding:16px 20px;margin:20px 0}.callout p{margin:0!important}
.toc{margin:0;padding:0;list-style:none}.toc li{margin:0;font-size:15px;border-top:1px solid var(--line)}.toc a{display:block;padding:10px 0;color:var(--mist);text-decoration:none}.toc a:hover{color:var(--amber)}
@media (max-width:980px){.navlinks{display:none}}
@media (max-width:860px){.hgrid.two,.money .wrap,.local,.room{grid-template-columns:minmax(0,1fr)}.money .wrap,.local{gap:36px}.side{position:static}.tocbox{display:none}.steps{grid-template-columns:1fr 1fr;row-gap:14px}.fgrid{grid-template-columns:minmax(0,1fr) minmax(0,1fr)}.fgrid a{overflow-wrap:anywhere}.press .wrap{grid-template-columns:1fr 1fr;gap:18px 22px}.press .seen{grid-column:1/-1;font-size:22px}.press .seen br{display:none}.room{padding:44px 28px;align-items:start;gap:28px}
.navbtn{display:none}nav .wrap{padding-bottom:8px}.tabs{display:grid;grid-template-columns:1fr 1fr;gap:4px;margin:0 16px 10px;padding:4px;border-radius:14px;background:#ECE6D9;border:1px solid var(--line)}.tabs a{display:grid;place-items:center;min-height:44px;border-radius:10px;font-weight:600;font-size:14.5px;text-decoration:none}.tabs a[aria-current]{background:#fff;box-shadow:0 1px 4px rgba(22,32,27,.14)}}
@media (max-width:560px){section{padding:50px 0}.hero{padding:18px 0 40px}.ctas .btn{width:100%}.steps{grid-template-columns:1fr;row-gap:22px}.steps li{display:grid;grid-template-columns:46px 1fr;padding:16px 0 0}.steps b.n{grid-row:1/3;margin:0;font-size:42px}.steps p{grid-column:2}.list a{grid-template-columns:minmax(0,1fr) auto}.list .d{grid-column:1/-1;grid-row:2}h1{font-size:clamp(46px,14vw,66px)}.press .wrap{grid-template-columns:1fr}.road{margin-top:26px}.final{padding-bottom:64px}.paper{padding:24px 20px 18px}.prose table{font-size:14.5px}}
.soon{padding:26px 24px;box-shadow:0 20px 50px rgba(22,32,27,.12);scroll-margin-top:90px}.soon h2{font-size:28px;margin:0 0 14px}.soon fieldset{border:0;padding:0;margin:0 0 14px;display:grid;grid-template-columns:1fr 1fr;gap:8px}.soon legend{font-size:14px;color:var(--mist);margin-bottom:8px;padding:0}.soon fieldset label{position:relative;display:block}.soon fieldset input{position:absolute;inset:0;width:100%;height:100%;opacity:0;margin:0;cursor:pointer}.soon fieldset span{display:grid;place-items:center;min-height:48px;padding:0 8px;text-align:center;border:1.5px solid var(--lineHard);border-radius:12px;font-weight:600;font-size:15px}.soon fieldset input:checked+span{border-color:var(--amber);background:rgba(47,110,87,.08);color:var(--amber)}.soon fieldset input:focus-visible+span{outline:2px solid var(--amber);outline-offset:3px}
.soon .f{display:block;font-size:14px;font-weight:600;margin:0 0 12px}.soon .f input{display:block;width:100%;min-height:48px;margin-top:6px;padding:0 13px;border:1px solid var(--lineHard);border-radius:12px;background:#fff;color:var(--ice);font:400 16px var(--fb)}.soon .btn{width:100%;font-family:var(--fb);cursor:pointer}.soon .btn:disabled{opacity:.6}.soon .hp{position:absolute;left:-9999px}.soon .msg{color:#A23A1E;font-weight:600;font-size:14.5px;margin:0 0 10px}.soon .msg:empty{display:none}.soon .note{font-size:13px;color:var(--mist);margin:12px 0 0}.soon .done{margin:0;color:var(--mist)}
.early{display:grid;grid-template-columns:1fr 1fr;gap:16px}.early p{margin:0;color:var(--mist);font-size:15.5px}.early a{color:var(--amber);font-weight:600}@media (max-width:700px){.early{grid-template-columns:1fr}}
@media (max-width:360px){.prose table{font-size:13.5px}.prose th,.prose td{padding-right:8px}}
.bar{display:none}@media (max-width:860px){.bar{position:fixed;left:0;right:0;bottom:0;z-index:20;display:block;padding:10px 16px calc(10px + env(safe-area-inset-bottom));background:rgba(247,244,237,.94);border-top:1px solid var(--line);transform:translateY(110%);visibility:hidden;transition:transform .2s,visibility .2s}.bar.on{transform:none;visibility:visible}.bar .btn{width:100%;min-height:50px}}
@media (prefers-reduced-motion:reduce){*{transition:none!important}html{scroll-behavior:auto}}
`;
const LOGO = `<span class="mark"><svg width="26" height="26" viewBox="0 0 52 52" fill="none" aria-hidden="true"><path d="M14 10 L28 10 Q42 10 42 26 Q42 42 28 42 L14 42 Z" fill="#F4F1EA"/><path d="M22 18 L27 18 Q33 18 33 26 Q33 34 27 34 L22 34 Z" fill="#2F6E57"/><path d="M21 31 L34 23" stroke="#FFB020" stroke-width="3.4" stroke-linecap="round"/><circle cx="34.5" cy="22.6" r="1.9" fill="#FFB020"/></svg></span>`;
const TOPO = `<svg class="topo" aria-hidden="true" viewBox="0 0 500 400" preserveAspectRatio="xMidYMid slice"><g fill="none" stroke="#1C3A2E" stroke-width="2"><path d="M0 150 Q120 95 240 140 T520 110"/><path d="M0 185 Q120 130 240 175 T520 145"/><path d="M0 115 Q120 60 240 105 T520 75"/><path d="M0 220 Q120 165 240 210 T520 180"/><path d="M0 255 Q120 200 240 245 T520 215"/></g></svg>`;
// The homepage's plow truck, parked against the snow it's pushing.
const ROAD = `<div class="road" aria-hidden="true"><svg viewBox="0 0 170 74"><defs><linearGradient id="tb" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#4A6284"/><stop offset="1" stop-color="#24324A"/></linearGradient><linearGradient id="bl" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#B8760A"/><stop offset=".55" stop-color="#FFB020"/><stop offset="1" stop-color="#FFD166"/></linearGradient></defs><rect x="8" y="30" width="72" height="22" rx="3" fill="url(#tb)"/><path d="M80 52 V20 Q80 12 88 12 H110 Q116 12 119 18 L126 30 H138 Q142 30 142 34 V52 Z" fill="url(#tb)"/><path d="M88 16 H108 Q112 16 114 20 L119 30 H88 Z" fill="#9CC3EA" opacity=".55"/><rect x="95" y="7" width="12" height="5" rx="2" fill="#FFB020"/><rect x="137" y="33" width="5" height="4" rx="1" fill="#FFF4D6"/><path d="M142 44 H152 M142 50 H150" stroke="#1B2433" stroke-width="3" stroke-linecap="round"/><path d="M150 24 Q168 40 158 66 L150 66 Q155 44 146 28 Z" fill="url(#bl)"/><circle cx="36" cy="56" r="11" fill="#0A0D13" stroke="#3A4658" stroke-width="2"/><circle cx="36" cy="56" r="4" fill="#5D6E86"/><circle cx="112" cy="56" r="11" fill="#0A0D13" stroke="#3A4658" stroke-width="2"/><circle cx="112" cy="56" r="4" fill="#5D6E86"/></svg><i></i></div>`;

const isDriver = (p) => p.audience === "driver";
const DRIVE = "/drive.html";
// ?crew=hand opens the snowblower / shovel tab; ?ref= shows in the owner dashboard which posting they came from.
const driveFor = (p) => { const q = [p.crew === "hand" && "crew=hand", p.ref && `ref=${p.ref}`].filter(Boolean); return DRIVE + (q.length ? "?" + q.join("&amp;") : ""); };
const by = (all, kind) => all.filter((p) => p.kind === kind);
const toc = (html) => [...html.matchAll(/<h2 id="([^"]+)">([^<]+)<\/h2>/g)].map((m) => [m[1], m[2]]);
const words = (html) => html.replace(/<[^>]+>/g, " ").split(/\s+/).filter(Boolean).length;
const row = (slug, t, d, p) => `<a href="/${slug}/"><span class="t">${esc(t)}</span><span class="d">${esc(d)}</span><span class="p">${esc(p || "Read →")}</span></a>`;
const card = (p) => row(p.slug, ["city", "hood"].includes(p.kind) ? `Snow plowing in ${p.short}` : p.short, p.cardText || p.description, p.kind === "service" || p.kind === "city" || p.kind === "hood" ? "See it →" : "");

function jsonLd(page, crumbs, all) {
  const ld = [{
    "@context": "https://schema.org", "@type": "BreadcrumbList",
    itemListElement: crumbs.map(([name, href], i) => ({ "@type": "ListItem", position: i + 1, name, item: href ? SITE + href : url(page.slug) })),
  }];
  if (["guide", "article", "citypost"].includes(page.kind)) ld.push({
    "@context": "https://schema.org", "@type": "Article", headline: page.h1Plain || page.title, description: page.description,
    datePublished: page.published || UPDATED.iso, dateModified: ISO, author: { "@type": "Organization", name: "DRIFT", url: SITE + "/" },
    publisher: { "@type": "Organization", name: "DRIFT", logo: { "@type": "ImageObject", url: SITE + "/icon-512.png" } },
    mainEntityOfPage: url(page.slug), image: SITE + "/og-image.png", inLanguage: "en-US",
    ...(page.body ? { wordCount: words(page.body) } : {}),
  });
  else if (page.kind === "cityhub") ld.push({
    "@context": "https://schema.org", "@type": "CollectionPage", name: page.h1Plain, description: page.description, url: url(page.slug),
    hasPart: all.filter((p) => p.hub === page.slug).map((p) => ({ "@type": "Article", headline: p.h1Plain, url: url(p.slug) })),
  });
  else if (page.kind === "hub") ld.push({
    "@context": "https://schema.org", "@type": "CollectionPage", name: page.h1Plain, description: page.description, url: url(page.slug),
    hasPart: all.filter((p) => ["article", "guide"].includes(p.kind)).map((p) => ({ "@type": "Article", headline: p.h1Plain, url: url(p.slug) })),
  });
  else if (page.kind === "jobs") {
    ld.push({ "@context": "https://schema.org", "@type": "WebPage", name: page.h1Plain, description: page.description, url: url(page.slug) });
    // Google for Jobs: lists the page in job search ("snow plow jobs duluth").
    // Independent-contractor work, so employmentType is CONTRACTOR. Pay varies per job, so no salary claim.
    if (page.jobPosting) ld.push({
      "@context": "https://schema.org", "@type": "JobPosting",
      title: page.jobPosting.title, description: page.jobPosting.description,
      datePosted: page.jobPosting.datePosted, validThrough: page.jobPosting.validThrough,
      employmentType: "CONTRACTOR", url: url(page.slug),
      identifier: { "@type": "PropertyValue", name: "DRIFT", value: page.jobPosting.id },
      hiringOrganization: { "@type": "Organization", name: "DRIFT", sameAs: SITE + "/", logo: SITE + "/icon-512.png" },
      jobLocation: page.jobPosting.towns.map(([town, region]) => ({ "@type": "Place", address: { "@type": "PostalAddress", addressLocality: town, addressRegion: region, addressCountry: "US" } })),
    });
  }
  // Not open there, so never marked up as a service in that town.
  else if (page.kind === "soon") ld.push({ "@context": "https://schema.org", "@type": "WebPage", name: page.h1Plain, description: page.description, url: url(page.slug), dateModified: ISO });
  else if (page.kind !== "faq") ld.push({
    "@context": "https://schema.org", "@type": "Service", name: page.serviceName || page.h1Plain, serviceType: page.serviceType || "Snow removal",
    description: page.description, url: url(page.slug),
    provider: { "@type": "Organization", "@id": SITE + "/#org", name: "DRIFT", url: SITE + "/", logo: SITE + "/icon-512.png" },
    areaServed: (page.areaServed || [["Duluth", "MN"]]).map(([name, region]) => ({ "@type": region === "hood" ? "Place" : "City", name, ...(region === "hood" ? { containedInPlace: { "@type": "City", name: "Duluth" } } : { containedInPlace: { "@type": "State", name: region === "WI" ? "Wisconsin" : "Minnesota" } }) })),
    ...(page.priceFrom ? { offers: { "@type": "Offer", priceCurrency: "USD", price: String(page.priceFrom), description: "Suggested starting total, including fees. Customers set their own price." } } : {}),
  });
  const faqs = page.kind === "faq" ? page.sections.flatMap((x) => x.qs) : page.faq || [];
  if (faqs.length) ld.push({
    "@context": "https://schema.org", "@type": "FAQPage",
    mainEntity: faqs.map(([q, a]) => ({ "@type": "Question", name: q, acceptedAnswer: { "@type": "Answer", text: a.replace(/<[^>]+>/g, "") } })),
  });
  return ld;
}

function head(page, ld) {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
<title>${esc(page.title)}</title>
<meta name="description" content="${esc(page.description)}" />
<link rel="canonical" href="${url(page.slug)}" />
<meta name="robots" content="index, follow, max-image-preview:large, max-snippet:-1" />
<meta name="theme-color" content="#F7F4ED" />
<link rel="icon" type="image/png" href="/favicon-64.png" />
<link rel="apple-touch-icon" href="/apple-touch-icon.png" />
<meta property="og:type" content="${["guide", "article", "citypost"].includes(page.kind) ? "article" : "website"}" />
<meta property="og:site_name" content="DRIFT" />
<meta property="og:locale" content="en_US" />
<meta property="og:title" content="${esc(page.ogTitle || page.title)}" />
<meta property="og:description" content="${esc(page.description)}" />
<meta property="og:url" content="${url(page.slug)}" />
<meta property="og:image" content="${SITE}/${page.crew === "hand" ? "og-image" : page.kind === "jobs" ? "share-driver" : "share-customer"}.png" />
<meta property="og:image:width" content="1200" /><meta property="og:image:height" content="630" />
<meta name="twitter:card" content="summary_large_image" />
${["guide", "article", "citypost"].includes(page.kind) ? `<meta property="article:modified_time" content="${ISO}" />\n` : ""}<meta name="geo.region" content="${page.geoRegion || "US-MN"}" />
<meta name="geo.placename" content="${esc(page.place || "Duluth")}" />
<link rel="preload" href="/fonts/big-shoulders-display-latin-900-normal.woff2" as="font" type="font/woff2" crossorigin />
<link rel="preload" href="/fonts/instrument-sans-latin-400-normal.woff2" as="font" type="font/woff2" crossorigin />
<link rel="stylesheet" href="/fonts/fonts.css" />
<style>${CSS.replace(/\n/g, "")}</style>
${ld.map((x) => `<script type="application/ld+json">${JSON.stringify(x)}</script>`).join("\n")}
</head>
<body>
<nav aria-label="Main"><div class="wrap">
  <a class="logo" href="/">${LOGO}DRIFT</a>
  <div class="navlinks"><a href="/#how">How it works</a><a href="/snow-plowing-cost-duluth/">Pricing</a><a href="/#area">Service area</a><a href="/faq/">FAQ</a><a href="/learn/">Learn</a><a class="earn" href="${DRIVE}">Earn with DRIFT</a></div>
  <div class="navend"><a class="signin" href="/?signin=1">Sign in</a>${isDriver(page) ? `<a class="navbtn" href="${driveFor(page)}">${page.crew === "hand" ? "Sign up" : "Start driving"}</a>` : ["soon", "cityhub", "citypost"].includes(page.kind) ? `<a class="navbtn" href="#signup">Tell me when</a>` : `<a class="navbtn" href="${APP}">See my price</a>`}</div>
</div><div class="tabs"><a href="/"${isDriver(page) ? "" : ' aria-current="true"'}>Get a plow</a><a href="${DRIVE}"${isDriver(page) ? ' aria-current="true"' : ""}>Earn with DRIFT</a></div></nav>`;
}

function hero(page, crumbs) {
  const driver = isDriver(page), longform = ["guide", "article"].includes(page.kind);
  const ctaHref = driver ? driveFor(page) : NO_PLOW[page.slug]?.href || APP;
  const guideCta = longform && !driver ? "See my plowing price" : null; // on a parking or rules page, "my price" alone doesn't say for what
  const plain = ["faq", "hub", "legal", "notfound"].includes(page.kind), receipt = !!page.prices;
  const under = page.under ? page.under : driver ? "80% of every offer, plus $10 a job and all your tips. Free to join." : "No contract. You're charged only when it's done.";
  return `<header class="hero">${TOPO}<div class="wrap hgrid${receipt ? " two" : ""}">
  <div>
  <div class="crumbs">${crumbs.map(([n, h]) => (h ? `<a href="${h}">${esc(n)}</a>` : `<span>${esc(n)}</span>`)).join(" &nbsp;/&nbsp; ")}</div>
  <h1>${page.h1}</h1>
  <p class="lead">${page.lead}</p>
  ${page.sideNow ? `<div class="callout" style="max-width:560px;margin:0 0 22px;font-size:18px"><p id="asp-now">${page.sideNow}</p></div>` : ""}
  ${plain ? "" : `<div class="ctas"><a class="btn" href="${ctaHref}">${esc(page.cta || guideCta || (driver ? "Start driving" : "See my price"))}</a></div>
  <p class="under">${under}</p>`}
  ${longform ? `<div class="updated">Updated ${LABEL}${page.body ? ` · ${Math.max(2, Math.round(words(page.body) / 230))} min read` : ""}</div>` : ""}
  ${receipt ? ROAD : ""}
  </div>
  ${receipt ? priceSlip(page) : ""}
</div></header>`;
}
// ---- towns DRIFT isn't in yet: the sign-up form (saved by api/driver-signup.js) ----
const soonForm = (page) => `<form class="card soon" id="signup" novalidate>
  <p class="mono" style="margin:0 0 6px">Early list for winter 2027–28</p>
  <h2>${page.askTown ? "Where should we go?" : `Want it in ${esc(page.place)}?`}</h2>
  <fieldset><legend>I'm signing up because</legend>
    <label><input type="radio" name="who" value="customer" checked /><span>I need plowing</span></label>
    <label><input type="radio" name="who" value="plow" /><span>I have a plow</span></label></fieldset>
  ${page.askTown ? `<label class="f">Your town and state<input name="town" autocomplete="address-level2" maxlength="60" required /></label>` : ""}
  <label class="f">Your name<input name="name" autocomplete="name" maxlength="80" required /></label>
  <label class="f">Email<input name="email" type="email" inputmode="email" autocomplete="email" maxlength="120" /></label>
  <label class="f">Cell phone<input name="phone" type="tel" inputmode="tel" autocomplete="tel" maxlength="24" /></label>
  <p class="hp" aria-hidden="true"><label>Website<input name="website" tabindex="-1" autocomplete="off" /></label></p>
  <p class="msg" role="alert"></p>
  <button class="btn" type="submit">Put me on the list</button>
  <p class="note">Email or phone, whichever you like. We'll only contact you about DRIFT coming to your area. <a href="/privacy/">Privacy</a></p>
</form>`;
const soonScript = (page) => `<script>(function(){var f=document.getElementById("signup"),m=f.querySelector(".msg"),b=f.querySelector("button"),v=function(n){return f.elements[n]?f.elements[n].value.trim():""};
function no(t,n){m.textContent=t;if(n&&f.elements[n])f.elements[n].focus()}
f.addEventListener("submit",function(e){e.preventDefault();m.textContent="";var town=${page.askTown ? 'v("town")' : JSON.stringify(page.short)},em=v("email"),ph=v("phone");
if(!town)return no("Add your town and state.","town");if(!v("name"))return no("Add your name.","name");if(!em&&!ph)return no("Add an email or a phone number so we can reach you.","email");
if(em&&!/^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$/.test(em))return no("That email doesn't look right.","email");if(ph&&ph.replace(/\\D/g,"").length<10)return no("That phone number looks short.","phone");
var src="";try{src=localStorage.getItem("drift.ref")||""}catch(x){}
b.disabled=true;b.textContent="Sending\\u2026";
fetch("/api/driver-signup",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({kind:"town",town:town,who:f.elements.who.value,name:v("name"),email:em,phone:ph,website:v("website"),source:src})}).then(function(r){return r.json().catch(function(){return{}}).then(function(d){if(!r.ok)throw new Error(d.error||"")})}).then(function(){
var plow=f.elements.who.value==="plow";f.innerHTML='<h2 tabindex="-1">You\\u2019re on the list.</h2><p class="done"></p>';f.querySelector(".done").textContent=plow?"Drivers with plows are what gets a town opened. We'll reach out if we're coming your way.":"We'll let you know if DRIFT opens near you. Know someone with a plow? Send them this page.";f.firstChild.focus()
}).catch(function(x){b.disabled=false;b.textContent="Put me on the list";no(x.message||"That didn't go through. Check your signal and try again, or email driftplowing@gmail.com.")})})})()</script>`;
const soonHero = (page, crumbs) => `<header class="hero">${TOPO}<div class="wrap hgrid two"><div>
  <div class="crumbs">${crumbs.map(([n, h]) => (h ? `<a href="${h}">${esc(n)}</a>` : `<span>${esc(n)}</span>`)).join(" &nbsp;/&nbsp; ")}</div>
  <h1>${page.h1}</h1>
  <div class="callout" style="max-width:560px;margin:0 0 20px"><p><b>${page.hub ? "DRIFT is only around Duluth and Superior today." : `DRIFT isn't in ${esc(page.place)} yet.`}</b> ${page.hub ? "Tell us where you want it next." : "Sign up and you'll help decide if we come."}</p></div>
  <p class="lead">DRIFT is an app that connects you with local people who have plows. You outline your driveway, name your price, and pay only after it's cleared. No contract.</p>
  </div>${soonForm(page)}</div></header>`;
// What the early list is, for both sides. Promise nothing beyond hearing from us.
const earlySection = (page) => `<section style="padding-top:12px"><div class="wrap"><h2>The winter <span style="white-space:nowrap">2027–28</span> <em>early list</em></h2>
  <p class="sub">We're not promising a launch. We'll pick the next ${page.askTown ? "towns" : "cities"} from who signs up, and people on the list hear first.</p>
  <div class="early"><div class="card"><h3>If you need plowing</h3><p>Your name shows there's work ${page.askTown ? "in your town" : `in ${esc(page.place)}`}. That's what gets local plow owners to say yes. No card, no contract, and nothing to cancel.</p></div>
  <div class="card"><h3>If you have a plow</h3><p>You count the most. We only open where enough drivers are ready. You'd see each job and its pay before you take it, and keep 80% of the offer, the $10 call-out and all of your tips. <a href="/drive.html">How it works</a></p></div></div>
</div></section>`;
// Learning center rows for a city.
const cityRows = (all, hub, skip) => all.filter((p) => p.hub === hub && p.slug !== skip).map((p) => row(p.slug, p.short, p.cardText)).join("");
const citySection = (page, all) => page.learn ? `<section style="padding-top:20px"><div class="wrap"><h2>${esc(page.place)} <em>snow guide</em></h2><p class="sub">Local rules, worked out so you don't have to dig through city pages.</p><div class="list">${cityRows(all, page.learn)}</div></div></section>` : "";
const sourcesLine = (page) => page.sources?.length ? `<p class="sources">Sources: ${page.sources.map(([n, h]) => `<a href="${h}" rel="nofollow noopener" target="_blank">${esc(n)}</a>`).join(" · ")}. Checked December 31, 2026. Rules change, so check with your city.</p>` : "";
const cityHero = (page, crumbs) => `<header class="hero">${TOPO}<div class="wrap hgrid"><div>
  <div class="crumbs">${crumbs.map(([n, h]) => (h ? `<a href="${h}">${esc(n)}</a>` : `<span>${esc(n)}</span>`)).join(" &nbsp;/&nbsp; ")}</div>
  <h1>${page.h1}</h1>
  <p class="lead">${page.lead}</p>
  ${page.sideNow ? `<div class="callout" style="max-width:600px;margin:0 0 22px;font-size:18px"><p id="asp-now">${page.sideNow}</p></div>` : ""}
  ${page.body ? `<div class="updated">Updated ${LABEL} · ${Math.max(2, Math.round(words(page.body) / 230))} min read</div>` : ""}
  </div></div></header>`;
const cityArticle = (page) => { const t = toc(page.body); return `<section style="padding-top:44px"><div class="wrap local article">
  <div class="prose">${page.body}</div>
  <aside class="side">
    ${t.length > 2 ? `<div class="tocbox"><h3 style="margin-bottom:10px">In this guide</h3><ul class="toc">${t.map(([id, l]) => `<li><a href="#${id}">${esc(l)}</a></li>`).join("")}</ul></div>` : ""}
    <div class="facts">${page.facts.map(([b, s]) => `<div class="fact"><b>${esc(b)}</b><span>${s}</span></div>`).join("")}</div>
  </aside>
</div></section>`; };
const cityAsks = (page) => `<section style="padding-top:44px"><div class="wrap"><h2>${page.askTitle}</h2><div class="list">${page.asks.map(([q, s, a]) => row(`${page.slug}/${s}`, q, a)).join("")}</div></div></section>`;
// Guides and learning centers end with the city's own sign-up form.
const citySignup = (page, city) => `<section class="final"><div class="wrap hgrid two"><div><h2>Rather not do it <em>yourself?</em></h2>
  <p class="sub">DRIFT is an app that connects you with local people who have plows. You name the price and pay after it's cleared, with no contract. <b style="color:var(--ice)">It isn't in ${esc(city.place)} yet.</b> We're picking cities for winter 2027–28 from the early list.</p>
  <p><a class="chip" href="/${city.slug}/">${esc(city.short)} and DRIFT →</a></p></div>${soonForm(city)}</div></section>`;
const soonPrice = () => `<section class="money"><div class="wrap"><div><h2>What would it <em>cost?</em></h2></div><div><p class="sub" style="margin-bottom:0">${esc(PRICE_LINE)} <a href="/snow-plowing-cost-duluth/" style="color:var(--amber);font-weight:600">See Duluth prices</a>.</p></div></div></section>`;
const soonNear = (page, all) => `<section style="padding-top:20px"><div class="wrap">
  <h3 style="margin-bottom:14px">${page.hub ? "Towns asking for DRIFT" : "Other towns we're looking at"}</h3>
  <div class="chips">${by(all, "soon").filter((p) => p.slug !== page.slug).sort((a, b) => (page.also || []).includes(b.slug) - (page.also || []).includes(a.slug)).map((p) => `<a class="chip" href="/${p.slug}/">${esc(p.short)}</a>`).join("")}</div>
  <h3 style="margin:28px 0 14px">Open now</h3>
  <div class="chips">${by(all, "city").map((c) => `<a class="chip" href="/${c.slug}/">${esc(c.short)}</a>`).join("")}</div>
  ${page.sources?.length ? `<p class="sources" style="margin-top:22px">Sources: ${page.sources.map(([n, h]) => `<a href="${h}" rel="nofollow noopener" target="_blank">${esc(n)}</a>`).join(" · ")}. Checked December 31, 2026. Rules change, so check with your city.</p>` : ""}
</div></section>`;

// The homepage receipt, used as the price list.
const priceSlip = (page) => `<div class="paper" id="prices">
    <div class="top">${esc(page.pricesKicker || "Typical price per storm, fees included")}</div>
    <div class="ttl">${page.pricesTitle || "What it costs"}</div>
    ${page.prices.map((p) => `<div class="pr"><span>${esc(p.label)}<small>${esc(p.hint)}</small></span><b>${esc(p.text)}</b></div>`).join("")}
    <p class="end">${page.kind === "city" || page.kind === "hood" ? "Your exact price comes from the driveway you outline." : "Your exact price comes from what you outline on the map."}</p>
  </div>`;

// Local press coverage — social proof + outbound links to local-news domains.
const PRESS = [
  ["FOX 21", "A new on-demand snow removal service that connects customers with nearby snowplow drivers.", "https://www.fox21online.com/news/local/new-on-demand-snow-removal-service-available-in-twin-ports/article_92824b57-b220-483b-905f-5f2e606a4cd8.html"],
  ["Northern News Now", "A Duluth man launches an on-demand service connecting Northland property owners with independent plowers.", "https://www.northernnewsnow.com/2026/12/02/duluth-man-launches-on-demand-snow-removal-service/"],
];
const pressStrip = () => `<section class="press" aria-label="In the news"><div class="wrap"><div class="seen">As seen<br /> on</div>
  ${PRESS.map(([name, quote, href]) => `<a href="${href}" target="_blank" rel="noopener">“${esc(quote)}”<b>${esc(name)}</b></a>`).join("")}
</div></section>`;

// How the price works, in words. The numbers are on the slip at the top.
const pricesSection = (page) => page.prices ? `<section class="money"><div class="wrap">
  <div><h2>You set the price. <em>Your driver keeps most of it.</em></h2></div>
  <div><p class="sub" style="margin-bottom:14px">${page.pricesLead || "Those are typical recommended prices per storm, with the $10 driver call-out and $5 booking fee already in them. You can always offer more or less."}</p>
  <p class="fine">${page.pricesFine || "Steep driveways and deep snow (4\"+) cost a bit more. Drivers keep 80% of your offer, the call-out fee and every dollar you tip."}</p></div>
</div></section>` : "";

const STEPS = [["Map your driveway", "Outline it on a satellite map once. No measuring, no phone tag."], ["Name your price", "Offer what the job's worth. We suggest a fair number from the size and the snow."],
  ["A local plow rolls out", "Someone nearby accepts. Watch the truck on the map and message them."], ["Pay when it's done", "Your card is charged after it's cleared, with before and after photos."]];
const stepsSection = () => `<section><div class="wrap">
  <h2>Flurry to <em>cleared</em> in four taps.</h2>
  <ol class="steps">${STEPS.map(([t, d], i) => `<li><b class="n" aria-hidden="true">${i + 1}</b><h3>${t}</h3><p>${d}</p></li>`).join("")}</ol>
</div></section>`;

function localSection(page, all) {
  const hoodLinks = Object.fromEntries(by(all, "hood").map((h) => [h.short, h.slug]));
  return `<section><div class="wrap local">
  <div class="prose">
    <h2>${page.localTitle}</h2>
    ${page.local}
  </div>
  <aside class="side">
    ${page.facts?.length ? `<div class="facts">${page.facts.map(([b, s]) => `<div class="fact"><b>${esc(b)}</b><span>${s}</span></div>`).join("")}</div>` : ""}
    ${page.areas?.length ? `<div class="areas"><h3>${esc(page.areasLabel || "Neighborhoods we cover")}</h3><div class="chips">${page.areas.map((a) => hoodLinks[a] ? `<a class="chip" href="/${hoodLinks[a]}/">${esc(a)} →</a>` : `<span class="chip">${esc(a)}</span>`).join("")}</div></div>` : ""}
  </aside>
</div></section>`;
}

function articleSection(page) {
  const t = toc(page.body);
  return `<section><div class="wrap local article">
  <div class="prose">${page.body}</div>
  <aside class="side">
    ${t.length > 2 ? `<div class="tocbox"><h3 style="margin-bottom:10px">In this guide</h3><ul class="toc">${t.map(([id, l]) => `<li><a href="#${id}">${esc(l)}</a></li>`).join("")}</ul></div>` : ""}
    ${page.facts?.length ? `<div class="facts">${page.facts.map(([b, s]) => `<div class="fact"><b>${esc(b)}</b><span>${s}</span></div>`).join("")}</div>` : ""}
    <div class="card">${isDriver(page)
      ? `<div style="font-weight:700;font-size:17px">${page.ref === "job-snowblower" ? "Have a snowblower?" : page.crew === "hand" ? "Have a shovel?" : "Have a plow?"}</div><p style="color:var(--mist);font-size:14.5px;margin:6px 0 14px">See open jobs and what they pay before you sign anything.</p><a class="btn sm" style="width:100%" href="${driveFor(page)}">Earn with DRIFT</a>`
      : `<div style="font-weight:700;font-size:17px">Need a plow?</div><p style="color:var(--mist);font-size:14.5px;margin:6px 0 14px">Map your driveway once and book every storm in a tap. No contract.</p><a class="btn sm" style="width:100%" href="${APP}">Map my driveway</a>`}</div>
  </aside>
</div></section>`;
}

function servicesSection(page, all) {
  const services = by(all, "service").filter((s) => !s.footerOnly); // four cards, one row
  return `<section><div class="wrap">
  <h2>Built for the whole storm.</h2>
  <div class="list">
    ${[{ slug: page.costPage || "snow-plowing-duluth-mn", t: "Driveway plowing", d: "Cleared edge to edge, exactly how you outlined it.", p: "Priced from your map" }, ...services.map((s) => ({ slug: s.slug, t: s.cardTitle, d: s.cardText, p: s.cardPrice }))]
      .map((s) => row(s.slug, s.t, s.d, s.p)).join("")}
  </div>
</div></section>`;
}

// Real job photos (scripts/job-photos.mjs). Shows nothing until a page has some.
function photosSection(page) {
  const jobs = JOB_PHOTOS.filter((j) => j.page === page.slug);
  return jobs.length ? `<section><div class="wrap">
  <h2>Before and after</h2>
  ${jobs.map((j) => `<div class="card" style="margin-bottom:12px"><div style="display:grid;grid-template-columns:1fr 1fr;gap:10px">${[["Before", j.before], ["After", j.after]].map(([l, src]) => `<img src="/jobs/${esc(src)}" alt="${esc(`${l} snow plowing: ${j.what} in ${j.where}`)}" width="800" height="600" loading="lazy" style="width:100%;height:auto;aspect-ratio:4/3;object-fit:cover;border-radius:12px;display:block" />`).join("")}</div>
  <p style="margin:14px 0 0;color:var(--mist);font-size:15px"><b style="color:var(--ice)">${esc(j.what)}, ${esc(j.where)}.</b> ${esc(j.note)}</p></div>`).join("")}
</div></section>` : "";
}

const faqSection = (page) => page.faq?.length ? `<section><div class="wrap">
  <h2>Questions, answered.</h2>
  <div style="max-width:820px">${page.faq.map(([q, a]) => `<details><summary>${esc(q)}</summary><p>${a}</p></details>`).join("")}</div>
  <p style="margin-top:18px"><a class="chip" href="/faq/">See all questions →</a></p>
</div></section>` : "";

function faqHub(page) {
  return `<section style="padding-top:52px"><div class="wrap">
  <div class="chips" style="margin-bottom:34px">${page.sections.map((x) => `<a class="chip" href="#${x.id}">${esc(x.title)}</a>`).join("")}</div>
  ${page.sections.map((x) => `<div id="${x.id}" style="max-width:860px;margin-bottom:46px;scroll-margin-top:80px">
    <h2>${esc(x.title)}</h2>
    ${x.qs.map(([q, a], i) => `<details id="${x.id}-${i + 1}"><summary>${esc(q)}</summary><p>${a}</p></details>`).join("")}
  </div>`).join("")}
</div></section>`;
}

function hubSection(page, all) {
  return `<section style="padding-top:52px"><div class="wrap">
  ${page.groups.map((g) => {
    const items = all.filter((p) => g.match(p));
    return `<div class="group"><h2>${esc(g.title)}</h2><p class="sub">${g.lead}</p><div class="list">${items.map(card).join("")}</div></div>`;
  }).join("")}
</div></section>`;
}

function relatedSection(page, all) {
  const rel = (page.related || []).map((slug) => all.find((p) => p.slug === slug)).filter(Boolean);
  return rel.length ? `<section style="padding-top:20px"><div class="wrap">
  <h2>Good to know.</h2>
  <div class="list">${rel.map(card).join("")}</div>
</div></section>` : "";
}

function nearSection(page, all) {
  const cities = by(all, "city");
  return `<section style="padding-top:20px"><div class="wrap">
  <h3 style="margin-bottom:14px">Snow removal near you</h3>
  <div class="chips">${cities.map((c) => `<a class="chip" href="/${c.slug}/">${esc(c.short)}</a>`).join("")}</div>
  ${page.sources?.length ? `<p class="sources" style="margin-top:22px">Sources: ${page.sources.map(([n, h]) => `<a href="${h}" rel="nofollow noopener" target="_blank">${esc(n)}</a>`).join(" · ")}. Rules and prices can change, so check the source for the latest.</p>` : ""}
</div></section>`;
}

function finalSection(page) {
  const [a, b, p, cta, href] = page.kind === "soon" ? ["Want it here?", "Say so.", "It takes about 20 seconds. If you have a plow, you count the most.", "Sign up", "#signup"]
    : page.final ? [...page.final, driveFor(page)]
    : page.crew === "hand"
    ? ["Your shovel.", "Your call.", "See open jobs and what they pay first. Sign-up takes about 2 minutes.", "Sign up to shovel", driveFor(page)]
    : isDriver(page)
    ? ["Your plow.", "Your call.", "See open jobs and what they pay before any paperwork. Set up when you're ready.", "Start driving", driveFor(page)]
    : NO_PLOW[page.slug] ? [page.slug === "jump-start-duluth" ? "Dead battery?" : "Snow's here.", page.slug === "jump-start-duluth" ? "Get going." : "Get it cleared.", NO_PLOW[page.slug].line, NO_PLOW[page.slug].cta, NO_PLOW[page.slug].href]
    : ["Snow's coming.", "Beat the rush.", "Map your driveway in two minutes. It's free until you book your first plow.", "See my price", APP];
  return `<section class="final"><div class="wrap"><div class="room"><div><h2>${a} <em>${b}</em></h2><p class="sub">${p}</p></div><a class="btn" href="${href}">${cta}</a></div></div></section>`;
}

function footer(all) {
  const cities = by(all, "city"), services = by(all, "service"), learn = all.filter((p) => ["guide", "article"].includes(p.kind) && !["about", "contact"].includes(p.slug));
  return `<footer><div class="wrap">
  <div class="fgrid">
    <div><div style="font-family:var(--fd);font-weight:900;font-size:30px;line-height:1;letter-spacing:.06em;color:var(--cream)">DRIFT</div>
      <p style="margin:8px 0 0;max-width:300px">The app that connects you with independent local plow operators in the Twin Ports. <a href="mailto:driftplowing@gmail.com" style="display:inline;text-decoration:underline">driftplowing@gmail.com</a></p>
      <p style="margin:14px 0 0"><a href="/about/" style="display:inline;margin-right:14px">About</a><a href="/contact/" style="display:inline;margin-right:14px">Contact</a><a href="/faq/" style="display:inline;margin-right:14px">FAQ</a><a href="/learn/" style="display:inline">Learning center</a></p>
      <p style="margin:10px 0 0;font-size:13px"><a href="/terms/" style="display:inline;margin-right:14px">Terms</a><a href="/privacy/" style="display:inline">Privacy</a></p></div>
    <div><p class="fh">Areas</p>${cities.map((c) => `<a href="/${c.slug}/">${esc(c.short)}</a>`).join("")}<a href="/bring-drift-to-my-town/">Bring DRIFT to my town</a></div>
    <div><p class="fh">Services</p><a href="/snow-plowing-duluth-mn/">Driveway plowing</a>${services.map((s) => `<a href="/${s.slug}/">${esc(s.cardTitle)}</a>`).join("")}<a href="/plow-jobs-duluth-mn/">Plow jobs</a><a href="/plow-jobs-superior-wi/">Plow jobs in Superior</a><a href="/snowblower-jobs-duluth-mn/">Snowblower jobs</a><a href="/snow-shoveling-jobs-duluth-mn/">Shoveling jobs</a><a href="/drive.html">Earn with DRIFT</a></div>
    <div><p class="fh">Learn</p>${learn.slice(0, 16).map((g) => `<a href="/${g.slug}/">${esc(g.short)}</a>`).join("")}<a href="/learn/">All guides →</a></div>
  </div>
</div></footer>
</body>
</html>
`;
}

// Phones: the page's main button follows you once the top one scrolls away, and steps aside for the closing panel.
function stickyBar(page) {
  if (["faq", "hub", "legal", "notfound"].includes(page.kind)) return "";
  return `<div class="bar" aria-hidden="true"><a class="btn" tabindex="-1" href=""></a></div>
<script>(function(){var b=document.querySelector(".bar"),m=document.querySelector(".hero .btn"),f=document.querySelector(".final"),a=b.firstChild;if(!m||!f||!window.IntersectionObserver)return;a.href=m.getAttribute("href");a.textContent=m.textContent;var top=true,end=false;function set(){b.classList.toggle("on",!top&&!end)}new IntersectionObserver(function(e){top=e[0].isIntersecting||e[0].boundingClientRect.top>0;set()}).observe(m);new IntersectionObserver(function(e){end=e[0].isIntersecting||e[0].boundingClientRect.top<0;set()}).observe(f)})()</script>`;
}
// Remembers which page (or ?ref= link) first brought someone in, so sign-ups show it on the owner dashboard.
// Same key and clean-up as src/main.jsx. Skipped when they came from another DRIFT page.
const sourceScript = (page) => `<script>(function(){try{var r=(new URLSearchParams(location.search).get("ref")||"").toLowerCase().replace(/[^a-z0-9-]/g,"").slice(0,40);if(!r&&document.referrer.indexOf(location.origin)!==0)r="${page.ref || ("page-" + page.slug.split("/").pop()).slice(0, 40)}";if(r&&!localStorage.getItem("drift.ref"))localStorage.setItem("drift.ref",r)}catch(e){}})()</script>`;

function layout(page, all) {
  const crumbs = page.crumbs || [["Home", "/"], [page.short || page.h1Plain, null]];
  if (["cityhub", "citypost"].includes(page.kind)) {
    const city = all.find((p) => p.slug === page.city), post = page.kind === "citypost";
    return [head(page, jsonLd(page, crumbs, all)), cityHero(page, crumbs), ...(post
      ? [cityArticle(page), faqSection(page), `<section style="padding-top:20px"><div class="wrap"><h2>More for ${esc(page.place)}</h2><div class="list">${cityRows(all, page.hub, page.slug)}</div></div></section>`]
      : [cityAsks(page)]), citySignup(page, city), page.sources ? `<section style="padding:0 0 48px"><div class="wrap">${sourcesLine(page)}</div></section>` : "",
      footer(all).replace("</body>", `${page.script || ""}\n${soonScript(city)}\n${sourceScript(page)}\n</body>`)].join("\n\n");
  }
  if (page.kind === "soon") return [head(page, jsonLd(page, crumbs, all)), soonHero(page, crumbs), pressStrip(), localSection(page, all), citySection(page, all), earlySection(page), soonPrice(), faqSection(page), soonNear(page, all), finalSection(page),
    footer(all).replace("</body>", `${soonScript(page)}\n${sourceScript(page)}\n</body>`)].join("\n\n");
  const parts = [head(page, jsonLd(page, crumbs, all)), hero(page, crumbs), pressStrip()];
  if (page.kind === "faq") parts.push(faqHub(page));
  else if (page.kind === "hub") parts.push(hubSection(page, all));
  else if (page.kind === "article" || page.kind === "jobs") parts.push(articleSection(page), faqSection(page), relatedSection(page, all));
  else {
    parts.push(localSection(page, all), photosSection(page), pricesSection(page));
    if (page.kind !== "guide") parts.push(stepsSection());
    if (page.kind !== "guide") parts.push(servicesSection(page, all));
    parts.push(faqSection(page), relatedSection(page, all));
  }
  parts.push(nearSection(page, all), finalSection(page), footer(all).replace("</body>", `${stickyBar(page)}\n${sourceScript(page)}\n</body>`));
  return parts.join("\n\n");
}

for (const page of PAGES) {
  writePage(join(PUB, page.slug, "index.html"), page.slug, layout(page, PAGES));
}

// Legal pages: the same text as the app's Terms / Privacy screens (src/legal.js), at public URLs
// for Google, Stripe and anyone who asks. Re-run this script when src/legal.js changes.
const LEGAL = [["privacy", "privacy"], ["terms", "customerTerms"], ["release", "customerRelease"], ["driver-agreement", "driverAgreement"]];
for (const [slug, id] of LEGAL) {
  const d = DOCS[id];
  const pg = { kind: "legal", slug, short: d.title, title: `${d.title} | DRIFT`,
    description: {
      privacy: "What information DRIFT collects, how it's used and shared, and your choices, including deleting your account.",
      customerTerms: "The terms for booking snow plowing, sidewalk clearing and other help through the DRIFT app in the Twin Ports: pricing, payments, cancellations and disputes.",
      customerRelease: "The release, waiver of liability and assumption of risk customers agree to when booking independent snow removal operators through DRIFT.",
      driverAgreement: "The independent contractor agreement, release and waiver for plow operators who find jobs through the DRIFT app.",
    }[id],
    h1: esc(d.title), h1Plain: d.title, lead: `Last updated ${d.updated || LEGAL_UPDATED}` };
  const crumbs = [["Home", "/"], [d.title, null]];
  const body = `<section><div class="wrap"><div class="prose" style="max-width:780px">
<p><b>${esc(d.intro)}</b></p>
${d.sections.map((s) => `<h2 style="font-size:22px;margin:28px 0 10px">${esc(s.h)}</h2>\n${s.p.map((t) => `<p${s.loud ? ' style="font-weight:600;color:var(--ice)"' : ""}>${esc(t)}</p>`).join("\n")}`).join("\n")}
<p style="margin-top:28px;font-size:14px">Questions: <a href="mailto:${EMAIL}" style="display:inline;text-decoration:underline">${EMAIL}</a></p>
</div></div></section>`;
  const ld = [{ "@context": "https://schema.org", "@type": "BreadcrumbList", itemListElement: crumbs.map(([name, href], i) => ({ "@type": "ListItem", position: i + 1, name, item: href ? SITE + href : url(slug) })) }];
  writePage(join(PUB, slug, "index.html"), slug, [head(pg, ld), hero(pg, crumbs), body, footer(PAGES)].join("\n\n"));
}

// 404 page (Vercel serves /404.html for any unknown URL). Not indexed, but every link works.
{
  const nf = { kind: "notfound", slug: "", short: "Page not found", title: "Page Not Found | DRIFT",
    description: "That page doesn't exist. Find snow plowing in Duluth, prices, the FAQ or plow jobs.",
    h1: "That page <em>got plowed.</em>", h1Plain: "Page not found",
    lead: "The link you followed doesn't go anywhere. Here are the pages most people are looking for." };
  const picks = [
    ["snow-plowing-duluth-mn", "Duluth", "Snow plowing in Duluth"], ["snow-plowing-cost-duluth", "Prices", "What plowing costs"],
    ["faq", "FAQ", "Every question, answered"], ["learn", "Learn", "Guides and local rules"],
    ["sidewalk-snow-removal-duluth", "Service", "Sidewalk clearing"], ["car-dig-out-duluth", "Service", "Car dig-outs"],
    ["jump-start-duluth", "Service", "Jump-starts"], ["plow-jobs-duluth-mn", "Drivers", "Plow jobs in Duluth"],
  ];
  const grid = `<section><div class="wrap"><div class="list" style="margin-top:0">${picks.map(([slug, , t]) => { const pg = PAGES.find((x) => x.slug === slug); return row(slug, t, pg?.cardText || pg?.description || "", "Open →"); }).join("")}</div></div></section>`;
  const html = [head(nf, []), hero(nf, [["Home", "/"], ["Page not found", null]]), grid, footer(PAGES)].join("\n\n")
    .replace(/<link rel="canonical"[^>]*>\n/, "")
    .replace(/<meta name="robots" content="[^"]*" \/>/, '<meta name="robots" content="noindex, follow" />')
    .replace(/<meta property="og:url"[^>]*>\n/, "");
  writeFileSync(join(PUB, "404.html"), html);
}

// llms.txt: a plain summary for AI search tools (ChatGPT, Perplexity, Claude). No user counts, ever.
{
  const line = (p) => `- [${p.h1Plain || p.short}](${url(p.slug)}): ${p.description}`;
  const grp = (k) => PAGES.filter((p) => k.includes(p.kind));
  writeFileSync(join(PUB, "llms.txt"), `# DRIFT

> DRIFT is an on-demand snow plowing app for homes in the Twin Ports: Duluth, Hermantown, Proctor, Cloquet and Esko in Minnesota, and Superior, Wisconsin. Homeowners map their driveway on a satellite view, get a recommended price, name their offer, track a local plow live and pay per storm. No seasonal contract.

Key facts:
- Services: residential driveway plowing, sidewalk, patio and step shoveling or snowblowing (with optional salt), car dig-outs and jump-starts. DRIFT does not offer driveway salting, roof snow removal, or commercial lots.
- Pricing: the customer's price comes from mapping their driveway. They pay their offer plus a $10 call-out fee (goes to the driver) and a $5 booking fee. The card is held, then charged only when the job is done.
- Drivers are independent local plow operators, not DRIFT employees. They keep 80% of the offer, the full $10 call-out and 100% of tips, and are paid weekly.
- Customers can book now or schedule a day and 2-hour window up to 6 days ahead.
- No app store download needed: customers book in their phone's browser and can add DRIFT to their Home Screen.
- Also known as DRIFT Plowing. Operated by Drift Plowing LLC, Duluth, Minnesota.
- Website: ${SITE}/ · Phone: (218) 800-9932 · Support: driftplowing@gmail.com

## Service areas
${grp(["city", "hood"]).map(line).join("\n")}

## Services
${grp(["service"]).map(line).join("\n")}

## Not available yet (interest list only, no bookings)
${grp(["soon"]).map(line).join("\n")}

## Snow guides for cities DRIFT isn't in yet
${grp(["cityhub", "citypost"]).map(line).join("\n")}

## Guides and local rules
${grp(["guide", "article"]).map(line).join("\n")}

## Help
${grp(["faq", "hub"]).map(line).join("\n")}

## For plow operators
${grp(["jobs"]).map(line).join("\n")}
- [Earn with DRIFT](${SITE}/drive.html): Sign up to plow, see open jobs and pay first.
`);
}

// robots + sitemap
writeFileSync(join(PUB, "robots.txt"), `User-agent: *\nAllow: /\nDisallow: /api/\n\nSitemap: ${SITE}/sitemap.xml\n`);
const urls = [
  { loc: `${SITE}/`, pri: "1.0", mod: dateFor("home", readFileSync(join(ROOT, "src/Landing.jsx"), "utf8") + readFileSync(join(ROOT, "index.html"), "utf8")) },
  ...PAGES.map((p) => ({ loc: url(p.slug), mod: DATES[p.slug].date, pri: p.kind === "city" ? (p.slug.includes("duluth") ? "0.9" : "0.8") : ["service", "faq", "hub", "jobs"].includes(p.kind) ? "0.7" : "0.6" })),
  { loc: `${SITE}/drive.html`, pri: "0.6", mod: dateFor("drive.html", readFileSync(join(PUB, "drive.html"), "utf8")) },
  ...LEGAL.map(([slug]) => ({ loc: url(slug), pri: "0.3", mod: DATES[slug].date })),
];
writeFileSync(join(PUB, "sitemap.xml"), `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls.map((u) => `  <url><loc>${u.loc}</loc><lastmod>${u.mod}</lastmod><priority>${u.pri}</priority></url>`).join("\n")}
</urlset>
`);
writeFileSync(DATES_FILE, JSON.stringify(DATES, null, 1) + "\n");
// vercel.json: long cache for the self-hosted fonts.
// NEVER add a www <-> non-www redirect here. Vercel's domain settings already send
// driftplowing.com to www.driftplowing.com, so one here loops and takes the pages down.
const vpath = join(ROOT, "vercel.json");
const vercel = JSON.parse(readFileSync(vpath, "utf8"));
// Only the owner-dashboard redirects (old ?admin=1 links -> /owner) are allowed.
vercel.redirects = (vercel.redirects || []).filter((r) => r.destination === "/owner");
if (!vercel.redirects.length) delete vercel.redirects;
vercel.headers = (vercel.headers || []).filter((h) => h.source !== "/fonts/(.*)");
vercel.headers.push({ source: "/fonts/(.*)", headers: [{ key: "Cache-Control", value: "public, max-age=31536000, immutable" }] });
writeFileSync(vpath, JSON.stringify(vercel, null, 2) + "\n");
console.log(`Wrote ${PAGES.length} pages + ${LEGAL.length} legal pages + 404.html + llms.txt + robots.txt + sitemap.xml + vercel.json`);
