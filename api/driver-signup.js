// POST /api/driver-signup
// Captures a driver-recruiting lead from the public /drive.html page and stores
// it in Supabase (driver_applications). Uses the service role key so the public
// page never needs database credentials. Safe no-op response if unconfigured, so
// the page's success state still works while you're setting things up.
import { createClient } from "@supabase/supabase-js";

const URL = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL;
const KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;

export default async function handler(req, res) {
  if (req.method !== "POST") return res.status(405).json({ error: "Method not allowed" });
  try {
    const b = req.body || {};
    if (b.kind === "town") return await townSignup(b, res);
    const name = (b.name || "").toString().trim();
    const phone = (b.phone || "").toString().trim();
    if (!name || !phone) return res.status(400).json({ error: "Name and phone are required" });

    const row = {
      name,
      phone,
      email: (b.email || "").toString().trim() || null,
      area: (b.area || "").toString().trim() || null,
      equipment: Array.isArray(b.equipment) ? b.equipment.join(", ") : (b.equipment || null),
      experience: (b.experience || "").toString().trim() || null,
      status: "new",
    };

    // No DB yet? Still return success so the lead isn't lost to a broken form.
    if (!URL || !KEY) {
      console.log("[driver-signup] (no DB configured) lead:", row);
      return res.status(200).json({ ok: true, stored: false });
    }

    const supabase = createClient(URL, KEY, { auth: { persistSession: false } });
    const { error } = await supabase.from("driver_applications").insert(row);
    if (error) throw error;

    res.status(200).json({ ok: true, stored: true });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
}

// "Bring DRIFT to my town" sign-ups from the town pages (scripts/seo-soon.mjs). Kept in the same
// table as driver leads, marked "town-waitlist" in experience. The owner sees them under New towns.
async function townSignup(b, res) {
  const t = (v, n) => String(v ?? "").replace(/[\u0000-\u001f<>]/g, " ").replace(/\s+/g, " ").trim().slice(0, n);
  if (t(b.website, 10)) return res.status(200).json({ ok: true });   // hidden box: only bots fill it in
  const town = t(b.town, 60), name = t(b.name, 80), email = t(b.email, 120).toLowerCase(), phone = t(b.phone, 24), plow = b.who === "plow";
  if (!town || !name) return res.status(400).json({ error: "Add your name and town." });
  if (!email && !phone) return res.status(400).json({ error: "Add an email or a phone number so we can reach you." });
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return res.status(400).json({ error: "That email doesn't look right." });
  if (phone && phone.replace(/\D/g, "").length < 10) return res.status(400).json({ error: "That phone number looks short." });
  const sorry = "We couldn't save that. Try again, or email driftplowing@gmail.com.";
  if (!URL || !KEY) return res.status(503).json({ error: sorry });
  try {
    const db = createClient(URL, KEY, { auth: { persistSession: false } }), mark = "town-waitlist";
    const { count } = await db.from("driver_applications").select("id", { count: "exact", head: true })
      .like("experience", `${mark}%`).gte("created_at", new Date(Date.now() - 10 * 60000).toISOString());
    if ((count || 0) >= 60) return res.status(429).json({ error: "Lots of sign-ups right now. Try again in a few minutes." });
    // Same person, same town: update who they are instead of counting them twice.
    const same = db.from("driver_applications").select("id").like("experience", `${mark}%`).eq("area", town);
    const { data: had, error: e0 } = await (email ? same.eq("email", email) : same.eq("phone", phone)).limit(1);
    if (e0) throw e0;
    const row = { name, phone, email: email || null, area: town, equipment: plow ? "Has a plow" : "Wants plowing", experience: [mark, t(b.source, 40)].filter(Boolean).join(" · ") };
    const { error } = had?.length ? await db.from("driver_applications").update(row).eq("id", had[0].id) : await db.from("driver_applications").insert({ ...row, status: "new" });
    if (error) throw error;
    return res.status(200).json({ ok: true });
  } catch (e) {
    console.error("[town-signup]", e.message);
    return res.status(500).json({ error: sorry });
  }
}
