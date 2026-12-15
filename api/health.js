import { redis, storageInfo } from "./_lib.js";

// Diagnostics: /api/health — shows what is configured (no secrets).
export default async function handler(req, res) {
  const info = storageInfo();
  let db = "ulanmagan";
  try { if (info.rest || info.tcp) db = (await redis("PING")) === "PONG" ? "ishlayapti" : "javob g'alati"; }
  catch (e) { db = "xato: " + e.message; }
  res.setHeader("Cache-Control", "no-store");
  res.status(200).json({
    baza: db,
    baza_turi: info.rest ? "Upstash REST" : info.tcp ? "REDIS_URL" : "yo'q",
    admin_parol: info.admin ? "o'rnatilgan" : "ADMIN_PASSWORD yo'q",
  });
}
