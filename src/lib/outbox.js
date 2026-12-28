// Job photos and "Done" taps are saved on the phone first, then sent. If the signal drops,
// nothing is lost: they wait here (even if the app is closed) and go out when it's back.
//
//   addPhoto()     save a photo right away -> { path, phase, ts }, then upload in the background
//   queueArrival() the check-in didn't get through: send it later
//   sendFinish()   finish a job -> { done } if it went through, { waiting } if there's no signal.
//                  Throws only when DRIFT's server says no (the message is safe to show).
//   startOutbox()  retries everything while the app is open, and tells the app what happened.
import { supabase, supabaseEnabled } from "./supabase.js";
import { arriveAtJob, completeJobPaid } from "./payments.js";
import { compressImage } from "./photos.js";

// ---------- storage: IndexedDB, or memory when the browser won't allow it ----------
const mem = new Map();
let dbp = null;
function openDb() {
  if (dbp) return dbp;
  dbp = new Promise((ok) => {
    try {
      const r = indexedDB.open("drift-outbox", 1);
      r.onupgradeneeded = () => r.result.createObjectStore("items", { keyPath: "id" });
      r.onsuccess = () => ok(r.result);
      r.onerror = () => ok(null);
      r.onblocked = () => ok(null);
    } catch { ok(null); }
  });
  return dbp;
}
async function inDb(mode, run) {
  const db = await openDb();
  if (!db) return undefined;
  return new Promise((ok) => {
    try {
      const tx = db.transaction("items", mode), req = run(tx.objectStore("items"));
      tx.oncomplete = () => ok(req?.result ?? true);
      tx.onerror = tx.onabort = () => ok(undefined);
    } catch { ok(undefined); }
  });
}
let loaded = null;
// Each saved item belongs to the driver who made it, so signing in as someone else on this phone can't send it.
let me = null;
const load = () => (loaded ||= inDb("readonly", (s) => s.getAll()).then((rows) => { if (Array.isArray(rows)) rows.forEach((r) => { if (!mem.has(r.id)) mem.set(r.id, r); }); changed(); }));
const put = async (it) => { it.user = me; mem.set(it.id, it); changed(); await inDb("readwrite", (s) => s.put(it)); };
const del = async (id) => { mem.delete(id); changed(); await inDb("readwrite", (s) => s.delete(id)); };
const items = (kind, jobId) => [...mem.values()].filter((x) => x.kind === kind && x.user === me && (!jobId || x.jobId === jobId)).sort((a, b) => a.at - b.at);

// ---------- what the screens ask ----------
const listeners = new Set();
let version = 0;
function changed() { version += 1; listeners.forEach((f) => f(version)); }
export const onOutbox = (f) => { listeners.add(f); return () => listeners.delete(f); };
// Whose phone this is right now. Answers with what was still waiting from last time.
export async function setOutboxUser(userId) {
  me = userId;
  await load();
  return { photos: items("photo").map(({ path, phase, at, jobId }) => ({ path, phase, ts: at, jobId })), finishes: items("finish").map((x) => x.jobId) };
}
export const photoPending = (path) => mem.has(`photo:${path}`);
export const finishPending = (jobId) => mem.has(`finish:${jobId}`);
export const pendingPhotos = (jobId) => items("photo", jobId).map(({ path, phase, at }) => ({ path, phase, ts: at }));
const urls = new Map();
// A picture taken on this phone shows straight from the phone, uploaded or not.
export function localPhotoUrl(path) {
  if (urls.has(path)) return urls.get(path);
  const it = mem.get(`photo:${path}`);
  if (!it) return null;
  const u = URL.createObjectURL(new Blob([it.data], { type: it.type }));
  urls.set(path, u);
  return u;
}

// ---------- sending ----------
const within = (p, ms) => Promise.race([p, new Promise((_, no) => setTimeout(() => no(new Error("timed out")), ms))]);
// No answer, a timeout or a server hiccup: try again later. A clear "no" from the server: don't.
const isFinal = (e) => { const s = Number(e?.status || e?.statusCode || 0); return s >= 400 && s < 500 && ![401, 408, 425, 429].includes(s); };

async function sendPhoto(it) {
  const { error } = await within(supabase.storage.from("job-photos").upload(it.path, new Blob([it.data], { type: it.type }), { contentType: it.type, upsert: false }), 45000);
  // "Already exists" = an earlier try got through and only the reply was lost.
  if (error && !(String(error.statusCode || error.status) === "409" || /already exists|duplicate/i.test(error.message || ""))) throw error;
  await del(it.id);
}

// One sender at a time, so a tap and the background retry can't send the same thing twice.
let chain = Promise.resolve();
const inTurn = (fn) => { const run = chain.then(fn, fn); chain = run.catch(() => {}); return run; };

async function flushPhotos(jobId) {
  for (const it of items("photo", jobId)) await sendPhoto(it);
}
async function flushFinish(it) {
  await flushPhotos(it.jobId);
  const r = await within(completeJobPaid(it.jobId, it.photos, it.where), 30000);
  await del(it.id);
  return r;
}

const extFor = (type) => (type === "image/png" ? "png" : /hei[cf]/.test(type) ? "heic" : "jpg");
export async function addPhoto(jobId, phase, file) {
  if (!supabaseEnabled) throw new Error("Photo upload isn't set up");
  await load();
  const blob = await compressImage(file), at = Date.now(), type = blob.type || "image/jpeg";
  const path = `${jobId}/${phase}-${at}.${extFor(type)}`;
  await put({ id: `photo:${path}`, kind: "photo", jobId, phase, path, type, at, data: await blob.arrayBuffer() });
  localPhotoUrl(path);   // keep showing the phone's own copy after it uploads
  inTurn(() => flushPhotos(jobId)).catch(() => {});   // the retry loop picks up anything that fails
  return { path, phase, ts: at };
}
export async function queueArrival(jobId, where) {
  await load();
  await put({ id: `arrive:${jobId}`, kind: "arrive", jobId, at: Date.now(), where });
}
export async function sendFinish(jobId, photos, where) {
  await load();
  const it = { id: `finish:${jobId}`, kind: "finish", jobId, at: Date.now(), photos, where: where ? { lat: where.lat, lng: where.lng } : null };
  await put(it);
  try { return { done: true, ...(await inTurn(() => (mem.has(it.id) ? flushFinish(it) : null))) }; }
  catch (e) {
    if (!isFinal(e)) return { waiting: true };
    await del(it.id);
    throw e;
  }
}
// The job is over some other way (cancelled, given back, handed to DRIFT): stop trying to finish it.
export async function dropFinish(jobId) { await load(); await del(`finish:${jobId}`); await del(`arrive:${jobId}`); }

// on = { finished(jobId, result), refused(jobId, message) }
const OLD_MS = 3 * 864e5;
export function startOutbox(userId, on) {
  me = userId;
  let stopped = false, busy = false;
  const run = async () => {
    if (stopped || busy || !supabaseEnabled) return;
    busy = true;
    try {
      await load();
      if (!mem.size) return;
      for (const it of items("arrive")) await inTurn(async () => {
        try { await within(arriveAtJob(it.jobId, it.where), 20000); await del(it.id); }
        catch (e) { if (isFinal(e)) await del(it.id); }   // finishing records the arrival too
      });
      for (const it of items("finish")) await inTurn(async () => {
        if (!mem.has(it.id)) return;
        try { const r = await flushFinish(it); if (!stopped) on.finished(it.jobId, r); }
        catch (e) { if (isFinal(e)) { await del(it.id); if (!stopped) on.refused(it.jobId, e.message); } }
      });
      for (const it of items("photo")) await inTurn(async () => {
        if (!mem.has(it.id)) return;
        try { await sendPhoto(it); }
        catch (e) { if (isFinal(e) && Date.now() - it.at > OLD_MS) await del(it.id); }
      });
    } finally { busy = false; }
  };
  run();
  const iv = setInterval(run, 15000), back = () => { if (document.visibilityState === "visible") run(); };
  window.addEventListener("online", run);
  document.addEventListener("visibilitychange", back);
  return () => { stopped = true; clearInterval(iv); window.removeEventListener("online", run); document.removeEventListener("visibilitychange", back); };
}
