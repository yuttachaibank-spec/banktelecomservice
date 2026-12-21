import { cleanText, json } from "./http.js";

const MAX_IMAGE_BYTES = 1024 * 1024;
const MAX_REQUEST_BYTES = 3 * 1024 * 1024;
const DRAFT_PREFIX = "seo-draft:";
export const SERVICE_PATHS = new Set([
  "/iphone-repair/", "/ipad-repair/", "/macbook-repair/",
  "/apple-watch-airpods/", "/installment-lock-help/",
]);
const LINK_PATHS = new Set([...SERVICE_PATHS, "/", "/articles/",
  "/iphone-13-14-pro-white-green-screen-repair/",
  "/phone-water-damage-first-aid/", "/macbook-wont-turn-on-kamphaeng-phet/",
  "/ipad-screen-repair-kamphaeng-phet/",
]);

export function sanitizeRelatedLinks(value) {
  if (!Array.isArray(value)) return [];
  const used = new Set();
  return value.slice(0, 5).flatMap((item) => {
    const path = typeof item?.path === "string" ? item.path : "";
    const label = cleanText(item?.label, 100);
    if (!LINK_PATHS.has(path) || !label || used.has(path)) return [];
    used.add(path);
    return [{ path, label }];
  });
}

export function validateSlug(value) {
  return typeof value === "string" && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(value) && value.length <= 100;
}

function requiredText(value, name, max, min = 1) {
  if (typeof value !== "string" || value.trim().length < min || value.trim().length > max || value.includes("\0")) {
    throw new Error(`กรุณาระบุ ${name} ให้ถูกต้อง (สูงสุด ${max} ตัวอักษร)`);
  }
  return value.trim();
}

function validateImage(item) {
  const filename = requiredText(item?.filename, "ชื่อไฟล์", 120);
  if (!/^[a-z0-9][a-z0-9-]*\.webp$/.test(filename)) throw new Error("ชื่อไฟล์ภาพต้องเป็นภาษาอังกฤษและลงท้าย .webp");
  const alt = requiredText(item?.alt, "Alt Text", 180);
  const dataBase64 = requiredText(item?.dataBase64, "ข้อมูลภาพ", Math.ceil(MAX_IMAGE_BYTES / 3) * 4);
  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(dataBase64) || dataBase64.length % 4) throw new Error("ข้อมูลภาพ Base64 ไม่ถูกต้อง");
  let bytes;
  try { bytes = atob(dataBase64); } catch { throw new Error("ข้อมูลภาพ Base64 ไม่ถูกต้อง"); }
  if (bytes.length > MAX_IMAGE_BYTES || bytes.length < 16 || bytes.slice(0, 4) !== "RIFF" ||
      bytes.slice(8, 12) !== "WEBP" || !["VP8 ", "VP8L", "VP8X"].includes(bytes.slice(12, 16))) {
    throw new Error("ภาพต้องเป็นไฟล์ WebP จริงและมีขนาดไม่เกิน 1 MB ต่อภาพ");
  }
  return { filename, alt, dataBase64 };
}

export function validatePackage(input) {
  if (!input || input.version !== 1 || !validateSlug(input.slug)) throw new Error("แพ็ก SEO ต้องเป็น version 1 และมี URL slug ภาษาอังกฤษที่ถูกต้อง");
  if (!SERVICE_PATHS.has(input.servicePath)) throw new Error("หน้าบริการไม่ถูกต้อง");
  if (!Array.isArray(input.images) || input.images.length < 1 || input.images.length > 2) throw new Error("ต้องมีภาพ WebP 1–2 ภาพ");
  const images = input.images.map(validateImage);
  if (new Set(images.map((i) => i.filename)).size !== images.length) throw new Error("ชื่อไฟล์ภาพต้องไม่ซ้ำกัน");
  const body = requiredText(input.body, "เนื้อหา", 50000, 80);
  if (body.split(/\r?\n/).some((line) => /^#\s/.test(line.trim()))) throw new Error("ไม่ต้องใส่ H1 ซ้ำในเนื้อหา ใช้ ## สำหรับหัวข้อ");
  return {
    version: 1, slug: input.slug,
    title: requiredText(input.title, "ชื่อบทความ", 180),
    category: requiredText(input.category, "หมวดหมู่", 80),
    excerpt: requiredText(input.excerpt, "คำโปรย", 320),
    metaDescription: requiredText(input.metaDescription, "คำอธิบาย Google", 320),
    body, servicePath: input.servicePath, images,
    relatedLinks: sanitizeRelatedLinks(input.relatedLinks),
  };
}

export async function readPackage(request) {
  const len = Number(request.headers.get("content-length") || 0);
  if (len > MAX_REQUEST_BYTES) throw new Error("แพ็ก SEO ต้องมีขนาดไม่เกิน 3 MB");
  const reader = request.body?.getReader();
  if (!reader) throw new Error("ไม่พบข้อมูลแพ็ก SEO");
  const chunks = [];
  let size = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > MAX_REQUEST_BYTES) { await reader.cancel(); throw new Error("แพ็ก SEO ต้องมีขนาดไม่เกิน 3 MB"); }
      chunks.push(value);
    }
  } finally { reader.releaseLock(); }
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
  let input;
  try { input = JSON.parse(new TextDecoder().decode(bytes)); } catch { throw new Error("ไฟล์ JSON ไม่ถูกต้อง"); }
  return validatePackage(input);
}

export async function isSeoAgent(request, env) {
  // Store only the SHA-256 verifier on Pages; the bearer secret stays in the private client.
  const verifier = env.SEO_AGENT_TOKEN_SHA256;
  if (typeof verifier !== "string" || !/^[a-f0-9]{64}$/.test(verifier)) return false;
  const supplied = request.headers.get("authorization") || "";
  if (!/^Bearer [a-f0-9]{64}$/.test(supplied)) return false;
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(supplied.slice(7))));
  const expected = Uint8Array.from(verifier.match(/../g), (pair) => parseInt(pair, 16));
  let different = 0;
  for (let i = 0; i < digest.length; i++) different |= digest[i] ^ expected[i];
  return different === 0;
}

export async function saveSeoDraft(request, env) {
  if (!env.SITE_CONTENT) return json({ error: "ระบบจัดเก็บยังไม่ได้ตั้งค่า" }, 503);
  let draft;
  try { draft = await readPackage(request); } catch (error) { return json({ error: error.message }, 400); }
  const key = DRAFT_PREFIX + draft.slug;
  const [published, existing] = await Promise.all([env.SITE_CONTENT.get("article:" + draft.slug), env.SITE_CONTENT.get(key)]);
  if (published) return json({ error: "มีบทความเผยแพร่ด้วย URL นี้แล้ว" }, 409);
  if (existing) return json({ error: "มีฉบับร่าง URL นี้แล้ว กรุณาเปิดฉบับร่างเดิม" }, 409);
  const createdAt = new Date().toISOString();
  await env.SITE_CONTENT.put(key, JSON.stringify({ ...draft, createdAt }), { metadata: { title: draft.title, slug: draft.slug, createdAt, status: "draft" } });
  return json({ ok: true, slug: draft.slug, status: "draft" }, 201);
}

export async function listSeoDrafts(env) {
  const result = await env.SITE_CONTENT.list({ prefix: DRAFT_PREFIX, limit: 100 });
  return result.keys.map((key) => key.metadata).filter((m) => m?.status === "draft").sort((a,b) => b.createdAt.localeCompare(a.createdAt));
}

export async function getSeoDraft(env, slug) {
  if (!validateSlug(slug)) return null;
  const result = await env.SITE_CONTENT.getWithMetadata(DRAFT_PREFIX + slug, { type: "json" });
  return result.metadata?.status === "draft" ? result.value : null;
}

export async function markSeoDraftPublished(env, slug) {
  if (!validateSlug(slug)) return;
  const key = DRAFT_PREFIX + slug;
  const result = await env.SITE_CONTENT.getWithMetadata(key);
  if (result.value && result.metadata?.status === "draft") {
    await env.SITE_CONTENT.put(key, result.value, { metadata: { ...result.metadata, status: "published" }, expirationTtl: 60 * 60 * 24 * 30 });
  }
}
