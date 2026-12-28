// "New versions": try a change on its own private copy of the site, then put it live.
// The list is the repo's open pull requests on GitHub. Vercel builds a private copy of each
// one and tells GitHub where it is. Putting one live is GitHub's own Merge button, so this
// page never holds a key that could change the site.
import React, { useCallback, useEffect, useRef, useState } from "react";
import { PREVIEW } from "../lib/preview.js";
import { Card, Empty, Pill, Section, ago } from "./core.jsx";
import Icon from "../Icon.jsx";

const REPO = "https://api.github.com/repos/henryhynes29/drift-snow";
const KEEP_MS = 60e3;   // GitHub allows 60 lookups an hour per phone, so don't ask on every tap
let kept = null;

async function gh(path) {
  const r = await fetch(`${REPO}${path}`, { headers: { Accept: "application/vnd.github+json" } });
  if (r.status === 403 || r.status === 429) throw new Error("GitHub is asking us to slow down. Try again in a few minutes.");
  if (!r.ok) throw new Error(`GitHub didn't answer (${r.status}).`);
  return r.json();
}
const okUrl = (u) => (/^https:\/\/[a-z0-9-]+\.vercel\.app\/?$/i.test(u || "") ? u.replace(/\/$/, "") : null);

// The bullet points at the top of the pull request are the "what's new" list.
export const whatsNew = (body) => String(body || "").split(/^---/m)[0].split("\n").map((l) => /^[-*] +(.+)$/.exec(l.trim())?.[1]).filter(Boolean)
  .map((l) => l.replace(/[*`_]/g, "")).slice(0, 12);

async function loadVersions() {
  if (kept && Date.now() - kept.at < KEEP_MS) return kept.list;
  const prs = (await gh("/pulls?state=open&sort=updated&direction=desc&per_page=6")).filter((p) => p.base?.ref === "main" && !p.draft && p.head?.repo?.full_name === p.base?.repo?.full_name);
  const list = await Promise.all(prs.map(async (p) => {
    let state = "building", url = null;
    try {
      const [d] = await gh(`/deployments?sha=${p.head.sha}&environment=Preview&per_page=1`);
      const [s] = d ? await gh(`/deployments/${d.id}/statuses?per_page=1`) : [];
      if (s?.state === "success") { url = okUrl(s.environment_url); state = url ? "ready" : "unknown"; }
      else if (["failure", "error"].includes(s?.state)) state = "failed";
    } catch { state = "unknown"; }
    return { id: p.number, title: p.title, news: whatsNew(p.body), updated: p.updated_at, merge: p.html_url, state, url };
  }));
  kept = { at: Date.now(), list };
  return list;
}

export function useVersions() {
  const [s, setS] = useState({ data: null, error: null, busy: true }), alive = useRef(true);
  const reload = useCallback(async (fresh) => {
    if (fresh) kept = null;
    setS((x) => ({ ...x, busy: true }));
    try { const data = await loadVersions(); if (alive.current) setS({ data, error: null, busy: false }); }
    catch (e) { if (alive.current) setS((x) => ({ ...x, error: e.message, busy: false })); }
  }, []);
  useEffect(() => { alive.current = true; reload(); return () => { alive.current = false; }; }, [reload]);
  // While Vercel is still building one, check again every 90 seconds.
  const building = (s.data || []).some((v) => v.state === "building");
  useEffect(() => { if (!building) return; const iv = setInterval(() => { if (!document.hidden) reload(true); }, 90e3); return () => clearInterval(iv); }, [building, reload]);
  return { ...s, reload };
}

const STATE = { ready: ["Ready to try", "good"], building: ["Building", "info"], failed: ["Didn't build", "bad"], unknown: ["Can't check", "warn"] };
const HELP = { building: "Vercel is putting it together. That usually takes a minute or two.", failed: "Don't put this one live. Ask Claude to fix the build.", unknown: "GitHub didn't say where this version is. Tap Refresh to check again." };
function VersionCard({ v }) {
  return <Card>
    <div style={{ display: "flex", gap: 10, alignItems: "flex-start", justifyContent: "space-between" }}><b style={{ fontSize: 17, overflowWrap: "anywhere" }}>{v.title}</b><Pill v={STATE[v.state]} /></div>
    <p style={{ margin: "3px 0 0", color: "var(--mid)", fontSize: 13.5 }}>Updated {ago(v.updated)} ago</p>
    {v.news.length > 0 && <ul style={{ margin: "12px 0 0", paddingLeft: 20, display: "grid", gap: 5 }}>{v.news.map((n, i) => <li key={i}>{n}</li>)}</ul>}
    {v.state !== "ready" && <p style={{ marginTop: 12, color: "var(--mid)" }}>{HELP[v.state]}</p>}
    {v.state === "ready" && <div className="o-actions">
      <a className="o-btn main" href={`${v.url}/`} target="_blank" rel="noopener noreferrer"><Icon name="play" s={18} />Try it</a>
      <a className="o-btn" href={v.merge} target="_blank" rel="noopener noreferrer"><Icon name="send" s={18} />Put it live</a>
    </div>}
  </Card>;
}
export function VersionsHome({ v }) {
  if (PREVIEW || !v.data?.length) return null;
  return <Section title={v.data.length === 1 ? "New version to try" : "New versions to try"}><div style={{ display: "grid", gap: 12 }}>{v.data.map((x) => <VersionCard key={x.id} v={x} />)}</div></Section>;
}
export function VersionsPanel() {
  const v = useVersions();
  return <div className="o-page">
    <Section title="Waiting on you" right={<button type="button" className="b-more" disabled={v.busy} onClick={() => v.reload(true)}>{v.busy ? "Checking…" : "Refresh"}</button>}>
      {v.error && <p className="o-warn" role="alert">{v.error}</p>}
      {v.data ? v.data.length ? <div style={{ display: "grid", gap: 12 }}>{v.data.map((x) => <VersionCard key={x.id} v={x} />)}</div> : <Card><Empty>Nothing new to try. What's live is the latest.</Empty></Card>
        : !v.error && <Card><Empty>Checking…</Empty></Card>}
    </Section>
    <Section title="How it works"><Card><ol style={{ margin: 0, paddingLeft: 20, display: "grid", gap: 8 }}>
      <li><b>Try it</b> opens a private copy of DRIFT. Log in to Vercel if it asks, then sign in to DRIFT.</li>
      <li>To book a practice job, turn <b>Notifications</b> off on Home here first and add the account you book with and the one you drive with. Real people get no alerts until you turn it back on.</li>
      <li>Cards are real, even on a test version. Cancel the practice job and the hold is released.</li>
      <li><b>Put it live</b> opens GitHub. Tap <b>Merge pull request</b>, then <b>Confirm merge</b>. Everyone has it a few minutes later.</li>
    </ol></Card></Section>
  </div>;
}
