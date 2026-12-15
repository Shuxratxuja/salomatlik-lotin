import crypto from "node:crypto";

// Storage: Upstash REST (KV_REST_API_* / UPSTASH_REDIS_REST_*, any prefix) or a plain REDIS_URL.
const env = process.env;
const findEnv = (suffixes) => {
  for (const sfx of suffixes) {
    if (env[sfx]) return env[sfx];
    const k = Object.keys(env).find((n) => n.endsWith("_" + sfx) && env[n]);
    if (k) return env[k];
  }
  return "";
};
const REST_URL = findEnv(["KV_REST_API_URL", "UPSTASH_REDIS_REST_URL"]);
const REST_TOKEN = findEnv(["KV_REST_API_TOKEN", "UPSTASH_REDIS_REST_TOKEN"]);
const TCP_URL = findEnv(["REDIS_URL", "KV_URL", "STORAGE_URL"]);

export function storageInfo() {
  return { rest: !!(REST_URL && REST_TOKEN), tcp: !!TCP_URL, admin: !!env.ADMIN_PASSWORD };
}

export async function redis(...cmd) {
  if (REST_URL && REST_TOKEN) {
    const r = await fetch(REST_URL, {
      method: "POST",
      headers: { Authorization: `Bearer ${REST_TOKEN}`, "Content-Type": "application/json" },
      body: JSON.stringify(cmd),
    });
    const j = await r.json().catch(() => ({}));
    if (!r.ok || j.error) throw new Error(j.error || `Redis xatosi ${r.status}`);
    return j.result;
  }
  if (TCP_URL) return tcpCommand(TCP_URL, cmd.map(String));
  throw new Error("Baza ulanmagan: Vercel'da Storage → Redis (Upstash) yarating, loyihaga ulang va Redeploy qiling");
}

// Minimal RESP client for redis:// and rediss:// URLs (no npm packages).
async function tcpCommand(url, cmd) {
  const { default: net } = await import("node:net");
  const { default: tls } = await import("node:tls");
  const u = new URL(url);
  const secure = u.protocol === "rediss:";
  const port = Number(u.port) || 6379;
  const enc = (a) => `*${a.length}\r\n` + a.map((x) => `$${Buffer.byteLength(x)}\r\n${x}\r\n`).join("");
  const pre = [];
  const pass = decodeURIComponent(u.password || ""), user = decodeURIComponent(u.username || "");
  if (pass) pre.push(user && user !== "default" ? ["AUTH", user, pass] : ["AUTH", pass]);
  const all = [...pre, cmd];
  return new Promise((resolve, reject) => {
    const sock = secure ? tls.connect({ host: u.hostname, port, servername: u.hostname }) : net.connect({ host: u.hostname, port });
    let buf = Buffer.alloc(0); const replies = [];
    const timer = setTimeout(() => { sock.destroy(); reject(new Error("Redis javob bermadi")); }, 8000);
    const done = (err, v) => { clearTimeout(timer); sock.end(); err ? reject(err) : resolve(v); };
    sock.on("error", (e) => done(new Error("Redis ulanish xatosi: " + e.message)));
    sock.on(secure ? "secureConnect" : "connect", () => sock.write(all.map(enc).join("")));
    sock.on("data", (d) => {
      buf = Buffer.concat([buf, d]);
      for (;;) {
        const r = parse(buf, 0);
        if (!r) break;
        buf = buf.subarray(r.end); replies.push(r.v);
        if (r.v instanceof Error) return done(r.v);
        if (replies.length === all.length) return done(null, replies[replies.length - 1]);
      }
    });
  });
}
function parse(b, i) {
  const nl = b.indexOf("\r\n", i); if (nl < 0) return null;
  const t = String.fromCharCode(b[i]), line = b.toString("utf8", i + 1, nl), next = nl + 2;
  if (t === "+") return { v: line, end: next };
  if (t === "-") return { v: new Error(line), end: next };
  if (t === ":") return { v: Number(line), end: next };
  if (t === "$") { const n = Number(line); if (n < 0) return { v: null, end: next }; if (b.length < next + n + 2) return null; return { v: b.toString("utf8", next, next + n), end: next + n + 2 }; }
  if (t === "*") { const n = Number(line); if (n < 0) return { v: null, end: next }; const out = []; let p = next; for (let k = 0; k < n; k++) { const r = parse(b, p); if (!r) return null; out.push(r.v); p = r.end; } return { v: out, end: p }; }
  if (t === "%") { const n = Number(line) * 2; const out = []; let p = next; for (let k = 0; k < n; k++) { const r = parse(b, p); if (!r) return null; out.push(r.v); p = r.end; } return { v: out, end: p }; }
  return { v: new Error("Noma'lum Redis javobi"), end: b.length };
}

// HGETALL returns a flat [field, value, field, value, ...] array
export function pairs(arr) {
  const out = [];
  for (let i = 0; arr && i < arr.length; i += 2) {
    try { out.push({ id: arr[i], ...JSON.parse(arr[i + 1]) }); } catch {}
  }
  return out;
}

export const RANGE = /^\d{1,3}-\d{1,3}$/;
export const ID = /^[A-Za-z0-9-]{8,64}$/;
export const str = (v, max) => String(v ?? "").slice(0, max);
export const int = (v, max) => Math.max(0, Math.min(max, Math.floor(Number(v) || 0)));

// ---- admin auth: signed token, no passwords stored in the browser ----
const secret = () => {
  const p = process.env.ADMIN_PASSWORD;
  if (!p) throw new Error("ADMIN_PASSWORD sozlanmagan");
  return crypto.createHash("sha256").update("quiz-admin:" + (process.env.ADMIN_LOGIN || "admin") + ":" + p).digest();
};
const sign = (data) => crypto.createHmac("sha256", secret()).update(data).digest("base64url");

const same = (a, b) => {
  const x = Buffer.from(String(a)), y = Buffer.from(String(b));
  return x.length === y.length && crypto.timingSafeEqual(x, y);
};

export function checkLogin(login, password) {
  const L = process.env.ADMIN_LOGIN || "admin", P = process.env.ADMIN_PASSWORD;
  if (!P) return false;
  return same(login, L) & same(password, P) ? true : false;
}

export function makeToken(hours = 12) {
  const exp = String(Date.now() + hours * 3600e3);
  return exp + "." + sign(exp);
}

export function isAdmin(req) {
  const h = req.headers.authorization || "";
  const t = h.startsWith("Bearer ") ? h.slice(7) : "";
  const [exp, sig] = t.split(".");
  if (!exp || !sig || Number(exp) < Date.now()) return false;
  try { return same(sig, sign(exp)); } catch { return false; }
}

export function fail(res, code, msg) {
  res.status(code).json({ error: msg });
}

export const LIVE_KEY = "lotin-tili:live";
export const RESULTS_PREFIX = "lotin-tili:res:";
