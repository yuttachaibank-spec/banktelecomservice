import { clearSessionCookie } from "../../lib/auth.js";
import { json, sameOrigin } from "../../lib/http.js";

export async function onRequestPost({ request }) {
  if (!sameOrigin(request)) return json({ error: "คำขอไม่ถูกต้อง" }, 403);
  return json({ ok: true }, 200, { "set-cookie": clearSessionCookie() });
}

