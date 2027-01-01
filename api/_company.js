// Plow companies with a crew. The owner signs up once, texts his drivers a link, and can hand
// jobs to any of them. A crew driver's jobs are paid to the company (jobs.payee_id, set by the
// database in supabase/companies.sql). Nothing here can see customers' names or numbers.
import { randomBytes } from "node:crypto";
import { admin, HttpError, PREVIEW, getJob, getProfile, ownerIds, pushTo, logServerError, crewsReady, crewOf, testMode } from "./_lib.js";
import { canDo, handCrewReady } from "./_crew.js";
import { askedFor } from "./_weather.js";

export const CREW_ACTIONS = ["crew-mine", "crew-start", "crew-save", "crew-join", "crew-leave", "crew-remove", "crew-share", "crew-give", "crew-nudge", "crew-newlink"];
const H = 3600e3, MAX_CREW = 40;
const n = (v) => Number(v || 0), r2 = (v) => Math.round(v * 100) / 100, iso = (t = Date.now()) => new Date(t).toISOString();
const first = (p) => String(p?.name || "").trim().split(/\s+/)[0] || "Your driver";
const code = () => [...randomBytes(10)].map((b) => "abcdefghjkmnpqrstuvwxyz23456789"[b % 31]).join("");
const cleanName = (v) => String(v || "").replace(/[<>]/g, "").replace(/\s+/g, " ").trim().slice(0, 60);
const cleanTrucks = (v) => Math.min(99, Math.max(1, Math.round(Number(v)) || 1));
const must = ({ data, error }) => { if (error) throw new HttpError(500, error.message); return data; };

// The name on an invite link, before anyone signs in. Never says who's in the crew.
export async function crewInvite(c) {
  const ready = await crewsReady();
  if (!c) return { ready: ready || PREVIEW };
  if (!ready) return { ready, name: null };
  const { data } = await admin.from("companies").select("name, status").eq("code", String(c).toLowerCase().slice(0, 20)).maybeSingle();
  return { ready, name: data && data.status !== "paused" ? data.name : null };
}

const docsOf = async (id) => must(await admin.from("driver_documents").select("kind, status, uploaded_at").eq("user_id", id).order("uploaded_at", { ascending: false })) || [];
// Already driving for DRIFT before the crew? Then nothing about them changes and they're never put on hold.
async function alreadyDriving(p) {
  if (n(p.jobs_count) > 0 || handCrewReady(await docsOf(p.id))) return true;
  const signed = must(await admin.from("legal_acceptances").select("recorded_at").eq("user_id", p.id).eq("role", "driver").order("recorded_at", { ascending: true }).limit(1));
  return !!signed?.length && Date.now() - new Date(signed[0].recorded_at).getTime() > H;
}
// Lets crew members start once both the company and their license are approved. Returns who was just let in.
export async function clearCrew(companyId, onlyUser) {
  const c = must(await admin.from("companies").select("status, name").eq("id", companyId).maybeSingle());
  if (c?.status !== "approved") return [];
  let q = admin.from("company_members").select("user_id").eq("company_id", companyId).eq("cleared", false);
  if (onlyUser) q = q.eq("user_id", onlyUser);
  const inNow = [];
  for (const { user_id } of must(await q) || []) {
    if ((await docsOf(user_id)).find((d) => d.kind === "license")?.status !== "approved") continue;
    must(await admin.from("company_members").update({ cleared: true }).eq("user_id", user_id));
    inNow.push(user_id);
  }
  if (inNow.length) await pushTo(inNow, { title: "You're approved", body: `You can take jobs with ${c.name}. Open DRIFT to start.`, tag: "crew-ok", url: "/?go=drive" }, { ttl: 24 * 3600 });
  return inNow;
}

async function activeDriver(user) {
  const me = await getProfile(user.id);
  if (!me?.is_driver || me.suspended) throw new HttpError(403, "Finish driver sign-up first");
  if (!(await crewsReady())) throw new HttpError(503, PREVIEW ? "This is a sample. Nothing is saved in a test version." : "Crews aren't turned on yet");
  return me;
}
async function myCompany(user) {
  if (!(await crewsReady())) throw new HttpError(503, PREVIEW ? "This is a sample. Nothing is saved in a test version." : "Crews aren't turned on yet");
  const m = await crewOf(user.id);
  if (m?.role !== "owner") throw new HttpError(403, "Only the company owner can do that");
  return m.company;
}
const CREW_JOB = "id, status, job_type, address, driver_pay, tip, driver_id, scheduled_for, window_end, checked_in_at, accepted_at, arrived_at, completed_at, payment_status, payout_status, payout_hold_reason";

export const crewActions = ({ tellAccepted, touchDriver, photosAside, fmtWindow, thing, ACTIVE, MAX_ROUTE }) => ({
  // Everything the crew screen shows. The owner gets the whole crew; a driver only gets the company's name.
  async "crew-mine"(user) {
    if (!(await crewsReady())) return PREVIEW ? sample(fmtWindow) : { ready: false, company: null };
    const m = await crewOf(user.id);
    if (!m) return { ready: true, company: null };
    const c = m.company, me = { role: m.role, cleared: m.cleared }, brief = { name: c.name, status: c.status, selfTake: c.self_take };
    if (m.role !== "owner") return { ready: true, company: brief, me };
    const [members, jobs, storm] = await Promise.all([
      admin.from("company_members").select("user_id, role, cleared, share, joined_at").eq("company_id", c.id).order("joined_at").then(must),
      admin.from("jobs").select(CREW_JOB).eq("company_id", c.id).in("status", ["scheduled", ...ACTIVE, "completed"]).order("created_at", { ascending: false }).limit(2000).then(must),
      askedFor().catch(() => null),
    ]);
    const ids = members.map((x) => x.user_id);
    const [people, docs, says, open] = await Promise.all([
      admin.from("profiles").select("id, name, phone, truck, tools, is_online, suspended").in("id", ids).then(must),
      admin.from("driver_documents").select("user_id, kind, status, uploaded_at").in("user_id", ids).order("uploaded_at", { ascending: false }).then(must),
      storm ? admin.from("storm_checkins").select("driver_id, answer").eq("day", storm.day).in("driver_id", ids).then(must) : [],
      c.status === "approved" ? openJobs(fmtWindow) : [],
    ]);
    // Monday 00:00 in Duluth, the same week everyone is paid by.
    const ct = new Date(new Date().toLocaleString("en-US", { timeZone: "America/Chicago" })), skew = Date.now() - ct.getTime();
    ct.setHours(0, 0, 0, 0); ct.setDate(ct.getDate() - ((ct.getDay() + 6) % 7));
    const week = ct.getTime() + skew;
    const pay = (j) => n(j.driver_pay) + n(j.tip), done = jobs.filter((j) => j.status === "completed");
    const sum = (l) => r2(l.reduce((s, j) => s + pay(j), 0)), inWeek = (l) => l.filter((j) => new Date(j.completed_at).getTime() >= week);
    const waiting = r2(done.reduce((s, j) => s + (["owed", "held"].includes(j.payout_status) ? pay(j) : j.payout_status === "paid" && j.payout_hold_reason === "late tip" ? n(j.tip) : 0), 0));
    return {
      ready: true, me, company: { ...brief, code: c.code, trucks: c.trucks },
      crew: members.map((x) => {
        const p = people.find((y) => y.id === x.user_id) || {}, mine = done.filter((j) => j.driver_id === x.user_id);
        return { id: x.user_id, name: p.name || "Driver", phone: p.phone || null, truck: p.truck || null, tools: p.tools || [], role: x.role, cleared: x.cleared, share: x.share,
          online: !!p.is_online, suspended: !!p.suspended, license: docs.find((d) => d.user_id === x.user_id && d.kind === "license")?.status || "missing",
          storm: says.find((y) => y.driver_id === x.user_id)?.answer || null, busy: jobs.filter((j) => j.driver_id === x.user_id && ACTIVE.includes(j.status)).length,
          week: sum(inWeek(mine)), weekJobs: inWeek(mine).length, total: sum(mine), totalJobs: mine.length };
      }),
      jobs: jobs.filter((j) => j.status !== "completed" && !(j.status === "scheduled" && new Date(j.window_end).getTime() < Date.now()))
        .sort((a, b) => new Date(a.scheduled_for || 0) - new Date(b.scheduled_for || 0)).map((j) => jobCard(j, fmtWindow)),
      open, storm: storm ? { inches: storm.inches } : null,
      money: { week: sum(inWeek(done)), weekJobs: inWeek(done).length, total: sum(done), totalJobs: done.length, waiting },
    };
  },

  // Start a company. They're already signed up as a driver by now, so payouts and agreements are in place.
  async "crew-start"(user, { name, trucks, agree }) {
    const me = await activeDriver(user), nm = cleanName(name);
    if (nm.length < 2) throw new HttpError(400, "Add your company's name");
    if (agree !== true) throw new HttpError(400, "Agree to pay your own crew first");
    const had = await crewOf(user.id);
    if (had?.role === "owner") return { ok: true, already: true };
    if (had) throw new HttpError(409, `You're in ${had.company.name}'s crew. Leave it first.`);
    const cleared = await alreadyDriving(me);
    const c = must(await admin.from("companies").insert({ owner_id: me.id, name: nm, trucks: cleanTrucks(trucks), code: code(), terms_at: iso() }).select().single());
    const { error } = await admin.from("company_members").insert({ user_id: me.id, company_id: c.id, role: "owner", cleared });
    if (error) { await admin.from("companies").delete().eq("id", c.id); throw new HttpError(500, error.message); }
    await pushTo(await ownerIds(), { title: "Plow company to approve", body: `${nm} signed up with ${c.trucks} truck${c.trucks === 1 ? "" : "s"}.`, tag: `company-${c.id}`, url: "/?admin=1" }, { ttl: 24 * 3600 });
    return { ok: true };
  },

  async "crew-save"(user, { name, trucks, selfTake }) {
    const c = await myCompany(user), patch = {};
    if (name !== undefined) { patch.name = cleanName(name); if (patch.name.length < 2) throw new HttpError(400, "Add your company's name"); }
    if (trucks !== undefined) patch.trucks = cleanTrucks(trucks);
    if (typeof selfTake === "boolean") patch.self_take = selfTake;
    if (Object.keys(patch).length) must(await admin.from("companies").update(patch).eq("id", c.id));
    return { ok: true };
  },

  async "crew-join"(user, { code: link }) {
    const me = await activeDriver(user);
    const c = must(await admin.from("companies").select("*").eq("code", String(link || "").toLowerCase().slice(0, 20)).maybeSingle());
    if (!c || c.status === "paused") throw new HttpError(404, "This invite link doesn't work anymore. Ask for a new one.");
    const had = await crewOf(me.id);
    if (had?.company_id === c.id) return { ok: true, already: true, name: c.name };
    if (had) throw new HttpError(409, had.role === "owner" ? "You run your own company on DRIFT, so you can't join another crew." : `You're already in ${had.company.name}'s crew. Leave it first.`);
    const { count } = await admin.from("company_members").select("user_id", { count: "exact", head: true }).eq("company_id", c.id);
    if (n(count) >= MAX_CREW) throw new HttpError(409, "This crew is full. Contact DRIFT.");
    must(await admin.from("company_members").insert({ user_id: me.id, company_id: c.id, role: "driver", cleared: await alreadyDriving(me) }));
    const cleared = (await clearCrew(c.id, me.id)).length > 0 || (await crewOf(me.id))?.cleared;
    await pushTo([c.owner_id], { title: `${first(me)} joined your crew`, body: cleared ? "They're ready for jobs." : "DRIFT is checking their license.", tag: `crew-in-${me.id}`, url: "/?go=crew" }, { ttl: 24 * 3600 });
    if (!cleared) await pushTo(await ownerIds(), { title: "License to approve", body: `${me.name || "A driver"} joined ${c.name}'s crew.`, tag: `crew-${me.id}`, url: "/?admin=1" }, { ttl: 24 * 3600 });
    return { ok: true, name: c.name, cleared: !!cleared };
  },

  async "crew-leave"(user) {
    const m = await crewOf(user.id);
    if (!m) return { ok: true };
    if (m.role === "owner") throw new HttpError(409, "You own this company. Contact DRIFT to close it.");
    await outOfCrew(m, "You still have");
    const me = await getProfile(user.id);
    await pushTo([m.company.owner_id], { title: `${first(me)} left your crew`, body: "Jobs they already did are still paid to you.", tag: `crew-out-${user.id}`, url: "/?go=crew" }, { ttl: 24 * 3600 });
    return { ok: true };
  },
  async "crew-remove"(user, { memberId }) {
    const m = await member(await myCompany(user), memberId);
    if (m.role === "owner") throw new HttpError(409, "You can't remove yourself");
    await outOfCrew(m, "They still have");
    await pushTo([m.user_id], { title: `You're no longer in ${m.company.name}'s crew`, body: "You can still drive with DRIFT on your own. Add how you want to get paid in the app.", tag: "crew-out", url: "/?go=drive" }, { ttl: 24 * 3600 });
    return { ok: true };
  },
  // What the driver keeps of each job, only so the owner can see what he owes his people.
  async "crew-share"(user, { memberId, share }) {
    const m = await member(await myCompany(user), memberId), v = share === null || share === "" ? null : Math.round(Number(share));
    if (v !== null && !(v >= 0 && v <= 100)) throw new HttpError(400, "Pick a number from 0 to 100");
    must(await admin.from("company_members").update({ share: v }).eq("user_id", m.user_id));
    return { ok: true };
  },
  async "crew-newlink"(user) {
    const c = await myCompany(user), next = code();
    must(await admin.from("companies").update({ code: next }).eq("id", c.id));
    return { code: next };
  },
  // "Snow's coming, are you in?" to everyone who hasn't answered.
  async "crew-nudge"(user) {
    const c = await myCompany(user), s = await askedFor();
    if (!s) throw new HttpError(409, "No storm to ask about right now");
    const ids = must(await admin.from("company_members").select("user_id").eq("company_id", c.id).neq("user_id", user.id)).map((x) => x.user_id);
    const said = ids.length ? must(await admin.from("storm_checkins").select("driver_id").eq("day", s.day).in("driver_id", ids)).map((x) => x.driver_id) : [];
    const to = ids.filter((x) => !said.includes(x));
    return { asked: to.length, sent: to.length ? await pushTo(to, { title: `${c.name}: are you in?`, body: `About ${s.inches}" is coming. Tap to say yes, maybe or out.`, tag: `storm-${s.day}`, url: "/?checkin=1" }, { ttl: 12 * 3600 }) : 0 };
  },

  // Hand a job to someone: an open one nobody has, or one already with the crew (truck broke down).
  // from = who the owner saw on it, so an old screen can't move it off somebody else.
  async "crew-give"(user, { jobId, memberId, from }) {
    const c = await myCompany(user);
    if (c.status !== "approved") throw new HttpError(403, c.status === "paused" ? "Your company is paused. Contact DRIFT." : "You can hand out jobs once DRIFT approves your company.");
    const m = await member(c, memberId), to = await getProfile(m.user_id), job = await getJob(jobId), now = Date.now();
    if (!m.cleared) throw new HttpError(403, `DRIFT hasn't approved ${first(to)}'s license yet`);
    if (!to?.is_driver || to.suspended) throw new HttpError(403, `${first(to)} can't take jobs right now`);
    if (!canDo(to.tools, job.job_type, job.tool)) throw new HttpError(409, `${first(to)} doesn't have the gear for this one`);
    if (job.customer_id === to.id || job.customer_id === user.id) throw new HttpError(409, "That's your own booking");
    if (job.is_test && !(await testMode()).users.includes(user.id)) throw new HttpError(404, "Job not found");
    if (!["authorized", "not_required"].includes(job.payment_status)) throw new HttpError(409, "This job isn't open anymore");
    const sched = job.status === "scheduled", live = ACTIVE.includes(job.status), was = job.driver_id, self = to.id === user.id;
    if (!was ? !(sched || job.status === "requested") : !(sched || live)) throw new HttpError(409, "This job is already closed");
    if (sched ? new Date(job.window_end).getTime() <= now : !was && new Date(job.expires_at).getTime() <= now) throw new HttpError(409, "This job isn't open anymore");
    if (was) {
      if (job.company_id !== c.id) throw new HttpError(409, "Another driver already took this one");
      if (was === to.id) return { ok: true, already: true };
      if (from && from !== was) throw new HttpError(409, "Someone else has this job now. Refresh and look again.");
      if (job.completed_by || job.quote?.handoff?.done) throw new HttpError(409, "This job is being finished right now");
      if (job.disputed_at) throw new HttpError(409, "The customer reported this job, so DRIFT has to settle it first");
    } else if (from) throw new HttpError(409, "This job just changed. Refresh and look again.");
    else if (job.exclusive_until && new Date(job.exclusive_until).getTime() > now && !(job.preferred_driver_ids || []).includes(to.id)) throw new HttpError(409, "This job isn't open yet. Try again in a minute.");
    const { count } = await admin.from("jobs").select("id", { count: "exact", head: true }).eq("driver_id", to.id).in("status", sched ? ["scheduled"] : ACTIVE);
    if (n(count) >= (sched ? MAX_ROUTE : 3)) throw new HttpError(409, sched ? `${first(to)}'s route is full` : `${first(to)} already has 3 jobs going`);

    const { handoff, ...quote } = job.quote || {};
    const patch = sched
      ? { driver_id: to.id, claimed_at: iso(now), reminders_sent: 0, checked_in_at: now >= new Date(job.scheduled_for).getTime() - 2 * H ? iso(now) : null }
      : { driver_id: to.id, status: "accepted", accepted_at: iso(now), expires_at: iso(Math.max(new Date(job.expires_at).getTime(), now + 2 * H)),
        ...(was ? { arrived_at: null, arrived_lat: null, arrived_lng: null, confirm_asked_at: null, photos: { before: [], after: [] }, quote } : {}) };
    let q = admin.from("jobs").update(patch).eq("id", job.id).eq("status", job.status).eq("offer", job.offer).is("completed_by", null).is("disputed_at", null);
    q = was ? q.eq("driver_id", was) : q.is("driver_id", null);
    const { data: got, error } = await q.select().maybeSingle();
    if (error) throw new HttpError(/^P0001$/.test(error.code || "") ? 409 : 500, error.message);
    if (!got) throw new HttpError(409, was ? "This job just changed. Refresh and look again." : "Another driver just took this one");

    // It's theirs now. Everything below is best effort and can't undo that.
    const quietly = async (what, fn) => { try { await fn(); } catch (e) { await logServerError(`crew-give: ${what}`, e, { jobId: job.id, userId: user.id }); } };
    if (was && live) await quietly("set photos aside", () => photosAside(job.id));
    await touchDriver(to.id);
    const where = job.address ? job.address.split(",")[0] : "a job", time = sched ? fmtWindow(job.scheduled_for, job.window_end) : "";
    if (!self) await pushTo([to.id], { title: `${c.name} gave you a job`, body: `${where}${time ? ` · ${time}` : " · go now"}. Open DRIFT for the map.`, tag: `job-${job.id}`, url: sched ? "/?route=1" : "/?go=drive" }, { ttl: 6 * H / 1000 });
    if (was && was !== user.id) await pushTo([was], { title: "You're off this job", body: `${c.name} moved ${where} to ${first(to)}. You don't need to finish it.`, tag: `job-${job.id}`, url: "/?go=drive" });
    if (sched) await pushTo([job.customer_id], { title: `${first(to)} will ${job.job_type === "driveway" ? "plow" : "come"} ${time}`, body: was ? "Your driver changed. Same time, same price." : `Your scheduled ${thing(job)} has a driver.`, tag: `job-${job.id}`, url: `/?job=${job.id}` });
    else if (was) await pushTo([job.customer_id], { title: `${first(to)} is your new driver`, body: "Same company, same price. Tap to see where they are.", tag: `job-${job.id}`, url: `/?job=${job.id}` });
    else await quietly("tell customer", () => tellAccepted(got, to));
    return { ok: true, name: first(to) };
  },
});

async function member(c, id) {
  const { data } = await admin.from("company_members").select("*").eq("company_id", c.id).eq("user_id", String(id || "")).maybeSingle();
  if (!data) throw new HttpError(404, "They're not in your crew anymore");
  return { ...data, company: c };
}
async function outOfCrew(m, who) {
  const { count } = await admin.from("jobs").select("id", { count: "exact", head: true }).eq("driver_id", m.user_id).eq("company_id", m.company_id).in("status", ["scheduled", "accepted", "enroute", "plowing"]);
  if (count) throw new HttpError(409, `${who} ${count} job${count === 1 ? "" : "s"} going. Move or finish ${count === 1 ? "it" : "them"} first.`);
  must(await admin.from("company_members").delete().eq("user_id", m.user_id).eq("company_id", m.company_id));
}
const jobCard = (j, fmtWindow) => ({ id: j.id, kind: j.job_type || "driveway", address: j.address || null, pay: Math.round(n(j.driver_pay)), status: j.status, driverId: j.driver_id,
  when: j.status === "scheduled" ? fmtWindow(j.scheduled_for, j.window_end) : null, started: j.status === "plowing" });
// Jobs nobody has yet: the same ones any driver could take.
async function openJobs(fmtWindow) {
  const now = Date.now(), at = (t) => new Date(t || 0).getTime(), tm = await testMode();
  if (tm.on) return [];
  const rows = must(await admin.from("jobs").select("*").in("status", ["requested", "scheduled"]).is("driver_id", null).in("payment_status", ["authorized", "not_required"]).order("created_at").limit(100)) || [];
  return rows.filter((j) => !j.is_test && (j.status === "requested" ? at(j.expires_at) > now && at(j.exclusive_until) <= now : at(j.window_end) > now)).slice(0, 30).map((j) => jobCard(j, fmtWindow));
}

// A made-up crew to look at in a test version before the database update is run.
function sample(fmtWindow) {
  const t = Date.now(), p = (id, name, o) => ({ id, name, phone: null, truck: "F-250 · 8ft plow", tools: ["Plow truck"], role: "driver", cleared: true, share: 60, online: true, suspended: false, license: "approved", storm: "yes", busy: 0, week: 0, weekJobs: 0, total: 0, totalJobs: 0, ...o });
  return { ready: true, sample: true, me: { role: "owner", cleared: true }, company: { name: "Sample Plowing", status: "approved", selfTake: true, code: "sample", trucks: 3 },
    crew: [p("a", "You", { role: "owner", share: null, online: false, week: 118, weekJobs: 2, total: 118, totalJobs: 2 }), p("b", "Mike Olson", { busy: 1, week: 236, weekJobs: 4, total: 412, totalJobs: 7 }),
      p("c", "Tara Berg", { online: false, storm: null, week: 162, weekJobs: 3, total: 162, totalJobs: 3 }), p("d", "Cody Lund", { cleared: false, license: "pending", online: false, storm: null, share: null })],
    jobs: [{ id: "1", kind: "driveway", address: "118 Sample St, Duluth", pay: 62, status: "plowing", driverId: "b", when: null, started: true }, { id: "2", kind: "driveway", address: "42 Example Ave, Duluth", pay: 54, status: "scheduled", driverId: "c", when: fmtWindow(iso(t + 20 * H), iso(t + 22 * H)), started: false }],
    open: [{ id: "3", kind: "driveway", address: "9 Pretend Rd, Hermantown", pay: 71, status: "requested", driverId: null, when: null }], storm: { inches: 5 },
    money: { week: 516, weekJobs: 9, total: 692, totalJobs: 12, waiting: 516 } };
}
