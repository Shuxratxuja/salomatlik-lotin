import { redis, RESULTS_PREFIX, pairs, RANGE, fail } from "./_lib.js";

// Public leaderboard for one range, e.g. /api/results?range=11-20
export default async function handler(req, res) {
  const range = String(req.query.range || "");
  if (!RANGE.test(range)) return fail(res, 400, "range kerak, masalan 1-10");
  try {
    const items = pairs(await redis("HGETALL", RESULTS_PREFIX + range));
    res.setHeader("Cache-Control", "no-store");
    res.status(200).json({ items });
  } catch (e) {
    fail(res, 500, e.message);
  }
}
