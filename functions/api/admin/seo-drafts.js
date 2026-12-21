import { isAuthenticated } from "../../lib/auth.js";
import { json, sameOrigin } from "../../lib/http.js";
import { getSeoDraft, listSeoDrafts, saveSeoDraft } from "../../lib/seo-package.js";

export async function onRequestGet({ request, env }) {
  if (!(await isAuthenticated(request, env))) return json({ error: "กรุณาเข้าสู่ระบบ" }, 401);
  if (!env.SITE_CONTENT) return json({ error: "ระบบจัดเก็บยังไม่ได้ตั้งค่า" }, 503);
  const slug = new URL(request.url).searchParams.get("slug");
  if (slug) {
    const draft = await getSeoDraft(env, slug);
    return draft ? json({ draft }) : json({ error: "ไม่พบฉบับร่าง" }, 404);
  }
  return json({ drafts: await listSeoDrafts(env) });
}

export async function onRequestPost({ request, env }) {
  if (!(await isAuthenticated(request, env))) return json({ error: "กรุณาเข้าสู่ระบบ" }, 401);
  if (!sameOrigin(request)) return json({ error: "คำขอไม่ถูกต้อง" }, 403);
  return saveSeoDraft(request, env);
}
