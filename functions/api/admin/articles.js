import { isAuthenticated } from "../../lib/auth.js";
import { cleanText, json, sameOrigin } from "../../lib/http.js";
import { sanitizeRelatedLinks, SERVICE_PATHS, markSeoDraftPublished } from "../../lib/seo-package.js";

function normalizeSlug(value) {
  return String(value || "").normalize("NFKC").toLowerCase().trim()
    .replace(/[^\p{L}\p{N}-]+/gu, "-").replace(/-{2,}/g, "-").replace(/^-|-$/g, "").slice(0, 100);
}

function longText(value, maxLength = 50000) {
  return String(value || "").replaceAll("\0", "").trim().slice(0, maxLength);
}

function sanitizeMedia(value) {
  if (!value || typeof value !== "object") return null;
  const key = cleanText(value.key, 180);
  const alt = cleanText(value.alt, 180);
  if (!key || !/^[a-zA-Z0-9/-]+\.[a-z0-9]+$/.test(key) || key.includes("//")) return null;
  return { key, url: `/media/${key}`, alt };
}

function sanitizeArticle(input) {
  const slug = normalizeSlug(input.slug);
  const title = cleanText(input.title, 180);
  const body = longText(input.body);
  if (!slug) throw new Error("กรุณากำหนด URL บทความ");
  if (!title) throw new Error("กรุณาใส่ชื่อบทความ");
  if (body.length < 80) throw new Error("เนื้อหาบทความควรมีอย่างน้อย 80 ตัวอักษร");
  const image = sanitizeMedia(input.heroImage);
  const gallery = Array.isArray(input.gallery) ? input.gallery.slice(0, 1).map(sanitizeMedia).filter(Boolean) : [];
  const now = new Date().toISOString();
  return {
    slug,
    title,
    category: cleanText(input.category, 80) || "คำแนะนำการซ่อม",
    excerpt: cleanText(input.excerpt, 320),
    metaDescription: cleanText(input.metaDescription, 320) || cleanText(input.excerpt, 320),
    body,
    heroImage: image,
    gallery,
    relatedLinks: sanitizeRelatedLinks(input.relatedLinks),
    servicePath: SERVICE_PATHS.has(input.servicePath) ? input.servicePath : "/iphone-repair/",
    publishedAt: cleanText(input.publishedAt, 40) || now,
    updatedAt: now,
  };
}

function summary(article) {
  return {
    slug: article.slug,
    title: article.title,
    category: article.category,
    excerpt: article.excerpt,
    heroImage: article.heroImage,
    updatedAt: article.updatedAt,
  };
}

export async function onRequestGet({ request, env }) {
  if (!(await isAuthenticated(request, env))) return json({ error: "กรุณาเข้าสู่ระบบ" }, 401);
  const slug = normalizeSlug(new URL(request.url).searchParams.get("slug"));
  if (slug) return json({ article: await env.SITE_CONTENT.get(`article:${slug}`, { type: "json" }) });
  return json({ articles: await env.SITE_CONTENT.get("articles:index", { type: "json" }) || [] });
}

export async function onRequestPut({ request, env }) {
  if (!(await isAuthenticated(request, env))) return json({ error: "กรุณาเข้าสู่ระบบ" }, 401);
  if (!sameOrigin(request)) return json({ error: "คำขอไม่ถูกต้อง" }, 403);
  let body;
  try { body = await request.json(); } catch { return json({ error: "ข้อมูลไม่ถูกต้อง" }, 400); }
  try {
    const article = sanitizeArticle(body);
    const key = `article:${article.slug}`;
    const previous = await env.SITE_CONTENT.get(key);
    if (previous && body.createOnly === true) return json({ error: "มีบทความ URL นี้อยู่แล้ว กรุณาเปิดแก้ไขบทความเดิม" }, 409);
    if (previous) await env.SITE_CONTENT.put(`history:${key}:${Date.now()}`, previous, { expirationTtl: 60 * 60 * 24 * 30 });
    await env.SITE_CONTENT.put(key, JSON.stringify(article));
    const index = await env.SITE_CONTENT.get("articles:index", { type: "json" }) || [];
    const next = [summary(article), ...index.filter((item) => item.slug !== article.slug)].slice(0, 100);
    await env.SITE_CONTENT.put("articles:index", JSON.stringify(next));
    if (body.draftSlug === article.slug) {
      try { await markSeoDraftPublished(env, article.slug); } catch { /* published article already saved */ }
    }
    return json({ ok: true, article });
  } catch (error) {
    return json({ error: error.message || "บันทึกบทความไม่สำเร็จ" }, 400);
  }
}

