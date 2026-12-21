import { isSeoAgent, saveSeoDraft } from "../../lib/seo-package.js";
import { json } from "../../lib/http.js";

// This endpoint can stage drafts only. It never publishes or edits live pages.
export async function onRequestPost({ request, env }) {
  if (!(await isSeoAgent(request, env))) return json({ error: "ไม่ได้รับอนุญาต" }, 401);
  return saveSeoDraft(request, env);
}

// Read-only scope verification for a connected client; returns no article data.
export async function onRequestGet({ request, env }) {
  if (!(await isSeoAgent(request, env))) return json({ error: "ไม่ได้รับอนุญาต" }, 401);
  if (!env.SITE_CONTENT) return json({ error: "ระบบจัดเก็บยังไม่ได้ตั้งค่า" }, 503);
  return json({ ok: true, scope: "draft-only", version: 1 });
}
