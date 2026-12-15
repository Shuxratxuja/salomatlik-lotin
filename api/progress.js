import { redis, LIVE_KEY, RESULTS_PREFIX, RANGE, ID, str, int, fail } from "./_lib.js";

// Participant saves progress after every answer.
export default async function handler(req, res) {
  if (req.method !== "POST") return fail(res, 405, "POST kerak");
  const b = req.body || {};
  const id = str(b.id, 64), range = str(b.range, 7);
  if (!ID.test(id) || !RANGE.test(range)) return fail(res, 400, "Noto'g'ri ma'lumot");

  const total = int(b.total, 60);
  const a = (Array.isArray(b.a) ? b.a : []).slice(0, 60).map((x) => ({
    n: int(x?.n, 60), y: str(x?.y, 300), ok: !!x?.ok,
  }));
  const rec = {
    name: str(b.name, 30).trim() || "Ishtirokchi",
    range, total,
    i: Math.min(a.length, total),
    score: a.filter((x) => x.ok).length, // computed here, not trusted from the client
    done: !!b.done,
    start: int(b.start, 9e15),
    at: Date.now(),
    a,
  };

  try {
    await redis("HSET", LIVE_KEY, id, JSON.stringify(rec));
    if (rec.done) {
      await redis("HSET", RESULTS_PREFIX + range, id, JSON.stringify({ name: rec.name, s: rec.score, n: rec.total, at: rec.at }));
    }
    res.status(200).json({ ok: true });
  } catch (e) {
    fail(res, 500, e.message);
  }
}
