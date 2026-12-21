import { isSeoAgent, saveSeoDraft } from "../../lib/seo-package.js";
import { json } from "../../lib/http.js";

// This endpoint can stage drafts only. It never publishes or edits live pages.
export async function onRequestPost({ request, env }) {
  if (!(await isSeoAgent(request, env))) return json({ error: "ไม่ได้รับอนุญาต" }, 401);
  return saveSeoDraft(request, env);
}
