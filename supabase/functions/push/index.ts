// Blaps push: sends a notification when someone gets a DM, a group DM,
// an @mention or a reply. Called by the database for every new message.
import { createClient } from "npm:@supabase/supabase-js@2.49.4";
import webpush from "npm:web-push@3.6.7";

function serviceKey() {
  const k = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (k) return k;
  try { const j = JSON.parse(Deno.env.get("SUPABASE_SECRET_KEYS") || "{}"); return String(Object.values(j)[0] || ""); } catch { return ""; }
}
const db = createClient(Deno.env.get("SUPABASE_URL")!, serviceKey(), { auth: { persistSession: false } });
const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, apikey, content-type", "Access-Control-Allow-Methods": "GET, POST, OPTIONS" };
const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { ...cors, "Content-Type": "application/json" } });

// The function makes its own VAPID keys the first time and keeps them in a private table.
async function keys() {
  const { data } = await db.from("push_keys").select("pub,priv").eq("id", 1).maybeSingle();
  if (data) return data;
  const k = webpush.generateVAPIDKeys();
  await db.from("push_keys").upsert({ id: 1, pub: k.publicKey, priv: k.privateKey });
  const { data: again } = await db.from("push_keys").select("pub,priv").eq("id", 1).single();
  return again!;
}
const doc = async (coll: string, id: string) => (await db.from("docs").select("data").eq("coll", coll).eq("id", id).maybeSingle()).data?.data ?? null;
const first = (n: string) => String(n || "").split(" ")[0];
const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  try {
    if (req.method === "GET") return json({ pub: (await keys()).pub });
    const { coll, id } = await req.json();
    if (typeof coll !== "string" || typeof id !== "string" || !/\/msgs$/.test(coll)) return json({ skip: "not a message" });
    // only once per message
    const { error: dup } = await db.from("push_sent").insert({ mid: coll + "/" + id });
    if (dup) return json({ skip: "already sent" });
    const m = await doc(coll, id);
    if (!m || m.sys || !m.a || Date.now() - (+m.ts || 0) > 5 * 60e3) return json({ skip: "old or system" });
    const from = (await doc("profiles", m.a)) || {};
    const who = String(from.name || "Someone").slice(0, 40);
    const what = m.nsfw ? "🔞 Sensitive message" : String(m.t || (m.img ? "📷 Image" : m.stk ? "🗒 Sticker" : m.poll ? "📊 Poll: " + (m.poll.q || "") : "New message")).slice(0, 160);
    let to = new Set<string>(), title = who, tag = coll;
    let dm = /^dms\/([^/]+)\/msgs$/.exec(coll), ch = /^servers\/([^/]+)\/channels\/([^/]+)\/msgs$/.exec(coll);
    if (dm) {
      const pair = dm[1];
      if (pair.startsWith("g_")) { const g = await doc("dms", pair); (g?.users || []).forEach((u: string) => to.add(u)); title = `${who} in ${String(g?.name || "your group").slice(0, 40)}`; }
      else pair.split("~").forEach((u) => to.add(u));
    } else if (ch) {
      const [_, sid, cid] = ch;
      const [sv, c] = await Promise.all([doc("servers", sid), doc(`servers/${sid}/channels`, cid)]);
      title = `${who} in #${String(c?.name || "chat").slice(0, 30)}${sv?.name ? " · " + String(sv.name).slice(0, 30) : ""}`;
      const { data: mem } = await db.from("docs").select("id,data").eq("coll", "profiles").contains("data", { joined: [sid] });
      const t = String(m.t || "");
      for (const p of mem || []) {
        const n = first(p.data?.name);
        if (n && new RegExp("(^|\\s)@" + esc(n) + "(?![\\p{L}\\p{N}_])", "iu").test(t)) to.add(p.id);
      }
      if (m.reply?.a) to.add(String(m.reply.a));
    } else return json({ skip: "unknown" });
    to.delete(m.a);
    if (!to.size) return json({ sent: 0 });
    const ids = [...to].filter((u) => /^[0-9a-f-]{36}$/i.test(u));
    if (!ids.length) return json({ sent: 0 });
    const { data: subs } = await db.from("push_subs").select("endpoint,sub,uid").in("uid", ids);
    if (!subs?.length) return json({ sent: 0, reason: "nobody subscribed" });
    const k = await keys();
    webpush.setVapidDetails("mailto:blaps.support@gmail.com", k.pub, k.priv);
    const payload = JSON.stringify({ title, body: what, tag, url: "./", icon: "icon-192.png" });
    let sent = 0;
    await Promise.all(subs.map(async (s) => {
      try { await webpush.sendNotification(s.sub, payload, { TTL: 3600, urgency: "high" }); sent++; }
      catch (e) { const code = (e as { statusCode?: number }).statusCode; if (code === 404 || code === 410) await db.from("push_subs").delete().eq("endpoint", s.endpoint); }
    }));
    return json({ sent });
  } catch (e) { return json({ error: String(e) }, 500); }
});
