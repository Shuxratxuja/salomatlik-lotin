import { checkLogin, makeToken, fail } from "./_lib.js";

export default async function handler(req, res) {
  if (req.method !== "POST") return fail(res, 405, "POST kerak");
  const { login, password } = req.body || {};
  if (!process.env.ADMIN_PASSWORD) return fail(res, 500, "Vercel'da ADMIN_PASSWORD sozlanmagan");
  // small delay makes password guessing slower
  await new Promise((r) => setTimeout(r, 400));
  if (!checkLogin(login, password)) return fail(res, 401, "Login yoki parol noto'g'ri");
  res.status(200).json({ token: makeToken() });
}
