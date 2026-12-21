import { isAuthenticated } from "../../lib/auth.js";
import { cleanText, json, sameOrigin } from "../../lib/http.js";

const MIME_EXTENSIONS = new Map([
  ["image/jpeg", "jpg"],
  ["image/png", "png"],
  ["image/webp", "webp"],
  ["image/avif", "avif"],
]);

export async function onRequestPost({ request, env }) {
  if (!(await isAuthenticated(request, env))) return json({ error: "กรุณาเข้าสู่ระบบ" }, 401);
  if (!sameOrigin(request)) return json({ error: "คำขอไม่ถูกต้อง" }, 403);
  const form = await request.formData();
  const file = form.get("file");
  if (!(file instanceof File)) return json({ error: "กรุณาเลือกรูปภาพ" }, 400);
  const extension = MIME_EXTENSIONS.get(file.type);
  if (!extension) return json({ error: "รองรับเฉพาะ JPG, PNG, WebP และ AVIF" }, 400);
  if (file.size > 8 * 1024 * 1024) return json({ error: "รูปภาพต้องมีขนาดไม่เกิน 8 MB" }, 400);
  const page = cleanText(form.get("page"), 80).replace(/[^a-z0-9-]/gi, "-") || "page";
  const filename = cleanText(file.name, 100).replace(/\.[^.]+$/, "").toLowerCase()
    .replace(/[^a-z0-9-]+/g, "-").replace(/^-|-$/g, "").slice(0, 55) || "repair-photo";
  const key = `${page}/${filename}-${crypto.randomUUID().slice(0, 8)}.${extension}`;
  await env.SITE_MEDIA.put(key, await file.arrayBuffer(), {
    metadata: {
      contentType: file.type,
      originalName: cleanText(file.name, 180),
    },
  });
  return json({ ok: true, key, url: `/media/${key}` });
}


