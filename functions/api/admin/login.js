import { createSessionCookie } from "../../lib/auth.js";
import { json, sameOrigin } from "../../lib/http.js";

export async function onRequestPost({ request, env }) {
  if (!sameOrigin(request)) return json({ error: "คำขอไม่ถูกต้อง" }, 403);
  if (!env.SITE_CONTENT) return json({ error: "ยังไม่ได้เชื่อมพื้นที่เก็บข้อมูล Cloudflare" }, 503);
  const ip = request.headers.get("cf-connecting-ip") || "unknown";
  const attemptKey = `login-attempt:${ip}`;
  const attempts = Number(await env.SITE_CONTENT.get(attemptKey)) || 0;
  if (attempts >= 5) return json({ error: "ลองเข้าสู่ระบบหลายครั้งเกินไป กรุณารอ 15 นาที" }, 429);
  let body;
  try { body = await request.json(); } catch { return json({ error: "ข้อมูลไม่ถูกต้อง" }, 400); }
  try {
    const cookie = await createSessionCookie(env, String(body.password || ""));
    if (!cookie) {
      await env.SITE_CONTENT.put(attemptKey, String(attempts + 1), { expirationTtl: 900 });
      return json({ error: "รหัสผ่านไม่ถูกต้อง" }, 401);
    }
    await env.SITE_CONTENT.delete(attemptKey);
    return json({ ok: true }, 200, { "set-cookie": cookie });
  } catch (error) {
    return json({ error: error.message || "ระบบยังตั้งค่าไม่ครบ" }, 503);
  }
}

