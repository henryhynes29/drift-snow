// After `vite build`: write dist/owner/index.html, the owner dashboard's own page.
// iPhone reads the Home Screen name, icon and start page from the HTML it's sent, so these are
// built in here, not swapped by a script. Runs before prerender.mjs so it has no homepage in it.
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { join, dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const DIST = resolve(join(dirname(fileURLToPath(import.meta.url)), ".."), process.env.PRERENDER_DIST || "dist");
let page = readFileSync(join(DIST, "index.html"), "utf8");
const swap = (from, to) => {
  if (page.split(from).length !== 2) throw new Error(`owner page: expected exactly one "${from}" in index.html`);
  page = page.replace(from, to);
};
swap('href="/manifest.webmanifest"', 'href="/owner.webmanifest"');
swap('href="/apple-touch-icon.png"', 'href="/owner-icon-180.png"');
swap('<meta name="apple-mobile-web-app-title" content="DRIFT" />', '<meta name="apple-mobile-web-app-title" content="DRIFT Owner" />');
swap("<title>DRIFT | Snow Plowing in Duluth, Superior &amp; Hermantown</title>", "<title>DRIFT Owner</title>");
swap('<link rel="canonical" href="https://www.driftplowing.com/" />', "");
swap('<meta name="robots" content="index, follow, max-image-preview:large" />', '<meta name="robots" content="noindex" />');
swap("<!--app-html-->", "");
mkdirSync(join(DIST, "owner"), { recursive: true });
writeFileSync(join(DIST, "owner", "index.html"), page);
console.log("owner page: written to /owner");
