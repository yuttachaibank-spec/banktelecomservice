import { isAuthenticated } from "../../lib/auth.js";
import { cleanText, json, sameOrigin } from "../../lib/http.js";

const ALLOWED_PATHS = new Set(["/", "/iphone-repair/", "/ipad-repair/", "/macbook-repair/", "/apple-watch-airpods/", "/articles/"]);

function normalizePath(value) {
  const path = String(value || "/").split("?")[0];
  return path === "/" ? "/" : `/${path.replace(/^\/+|\/+$/g, "")}/`;
}

function sanitizeContent(input) {
  const path = normalizePath(input.path);
  if (!ALLOWED_PATHS.has(path)) throw new Error("หน้านี้ยังไม่รองรับการแก้ไข");
  const rows = Array.isArray(input.serviceRows) ? input.serviceRows.slice(0, 20).map((row) => ({
    service: cleanText(row.service, 120),
    price: cleanText(row.price, 100),
    time: cleanText(row.time, 100),
    warranty: cleanText(row.warranty, 120),
  })).filter((row) => row.service) : [];
  const image = input.heroImage && typeof input.heroImage === "object" ? {
    key: cleanText(input.heroImage.key, 180),
    url: cleanText(input.heroImage.url, 240),
    alt: cleanText(input.heroImage.alt, 180),
  } : null;
  return {
    path,
    title: cleanText(input.title, 180),
    metaDescription: cleanText(input.metaDescription, 320),
    kicker: cleanText(input.kicker, 120),
    heroTitle: cleanText(input.heroTitle, 180),
    highlightText: cleanText(input.highlightText, 60),
    lead: cleanText(input.lead, 700),
    heroImage: image?.key ? image : null,
    serviceRows: rows,
    updatedAt: new Date().toISOString(),
  };
}

export async function onRequestGet({ request, env }) {
  if (!(await isAuthenticated(request, env))) return json({ error: "กรุณาเข้าสู่ระบบ" }, 401);
  const path = normalizePath(new URL(request.url).searchParams.get("path"));
  if (!ALLOWED_PATHS.has(path)) return json({ error: "หน้านี้ยังไม่รองรับ" }, 400);
  const content = await env.SITE_CONTENT.get(`page:${path}`, { type: "json" });
  return json({ content });
}

export async function onRequestPut({ request, env }) {
  if (!(await isAuthenticated(request, env))) return json({ error: "กรุณาเข้าสู่ระบบ" }, 401);
  if (!sameOrigin(request)) return json({ error: "คำขอไม่ถูกต้อง" }, 403);
  let body;
  try { body = await request.json(); } catch { return json({ error: "ข้อมูลไม่ถูกต้อง" }, 400); }
  try {
    const content = sanitizeContent(body);
    const key = `page:${content.path}`;
    const previous = await env.SITE_CONTENT.get(key);
    if (previous) {
      await env.SITE_CONTENT.put(`history:${content.path}:${Date.now()}`, previous, { expirationTtl: 60 * 60 * 24 * 30 });
    }
    await env.SITE_CONTENT.put(key, JSON.stringify(content));
    return json({ ok: true, content });
  } catch (error) {
    return json({ error: error.message || "บันทึกไม่สำเร็จ" }, 400);
  }
}

