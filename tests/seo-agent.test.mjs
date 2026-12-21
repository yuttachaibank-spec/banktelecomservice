import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { validatePackage, sanitizeRelatedLinks, getSeoDraft, listSeoDrafts } from "../functions/lib/seo-package.js";
import { onRequestPost, onRequestGet } from "../functions/api/seo-agent/drafts.js";
import { onRequestGet as adminGet, onRequestPost as adminPost } from "../functions/api/admin/seo-drafts.js";
import { onRequestPut } from "../functions/api/admin/articles.js";
import { createSessionCookie } from "../functions/lib/auth.js";
import { onRequestGet as publicGet } from "../functions/articles/[slug].js";

class KV {
  values = new Map();
  async get(key, options) {
    const item = this.values.get(key);
    return item ? options?.type === "json" ? JSON.parse(item.value) : item.value : null;
  }
  async getWithMetadata(key, options) {
    return { value: await this.get(key, options), metadata: this.values.get(key)?.metadata ?? null };
  }
  async put(key, value, options = {}) { this.values.set(key, { value, metadata: options.metadata }); }
  async list({ prefix }) {
    return { keys: [...this.values].filter(([key]) => key.startsWith(prefix)).map(([name, value]) => ({ name, metadata: value.metadata })) };
  }
}
const origin = "https://iphoneservicekpp.com";
const token = "a".repeat(64); // unit test fixture only
const verifier = createHash("sha256").update(token).digest("hex");
const env = () => ({ SITE_CONTENT: new KV(), SEO_AGENT_TOKEN_SHA256: verifier, ADMIN_PASSWORD: "unit-test-password", SESSION_SECRET: "unit-test-secret" });
const pack = () => ({
  version: 1, slug: "iphone-ios-issue", title: "iPhone หลังอัปเดต iOS", category: "ซ่อม iPhone",
  excerpt: "ตรวจสอบอาการก่อนซ่อม", metaDescription: "ตรวจวิเคราะห์ก่อนล้างเครื่อง",
  body: "ข้อมูลการซ่อมจริง ".repeat(9), servicePath: "/iphone-repair/",
  relatedLinks: [{ path: "/articles/", label: "อ่านบทความ" }, { path: "https://malicious.example", label: "bad" }],
  images: [{ filename: "iphone-repair.webp", alt: "ภาพงานซ่อม", dataBase64: btoa("RIFF0000WEBPVP8 1234567890") }],
});
const req = (body, auth = token) => new Request(origin + "/api/seo-agent/drafts", { method: "POST", headers: { "authorization": "Bearer " + auth, "content-type": "application/json" }, body: JSON.stringify(body) });
test("validates draft, drops arbitrary external links and rejects fake image", () => {
  const article = validatePackage(pack());
  assert.deepEqual(article.relatedLinks, [{ path: "/articles/", label: "อ่านบทความ" }]);
  assert.throws(() => validatePackage({ ...pack(), slug: "../bad" }));
  assert.throws(() => validatePackage({ ...pack(), images: [{ ...pack().images[0], dataBase64: btoa("not-webp-file") }] }));
  assert.throws(() => validatePackage({ ...pack(), body: "# heading\n" + pack().body }));
  assert.deepEqual(sanitizeRelatedLinks([{ path: "/ipad-repair/", label: "iPad" }, { path: "/ipad-repair/", label: "Duplicate" }]), [{ path: "/ipad-repair/", label: "iPad" }]);
});
test("bearer API creates a draft only and rejects unauthorized and duplicate", async () => {
  const e = env();
  assert.equal((await onRequestPost({ request: req(pack(), "wrong"), env: e })).status, 401);
  assert.equal((await onRequestPost({ request: req(pack()), env: { ...e, SEO_AGENT_TOKEN_SHA256: "" } })).status, 401);
  assert.equal((await onRequestPost({ request: req(pack(), verifier), env: e })).status, 401);
  assert.equal((await onRequestGet({ request: new Request(origin + "/api/seo-agent/drafts", {headers: {authorization: "Bearer " + token}}), env: e })).status, 200);
  assert.equal((await onRequestGet({ request: new Request(origin + "/api/seo-agent/drafts"), env: e })).status, 401);
  assert.equal((await onRequestPost({ request: req(pack()), env: e })).status, 201);
  assert.equal((await onRequestPost({ request: req(pack()), env: e })).status, 409);
  assert.equal(await e.SITE_CONTENT.get("article:iphone-ios-issue"), null);
  assert.equal(await e.SITE_CONTENT.get("articles:index"), null);
  assert.equal((await listSeoDrafts(e)).length, 1);
  assert.equal((await getSeoDraft(e, "iphone-ios-issue")).images.length, 1);
  assert.equal((await publicGet({ request: new Request(origin + "/articles/iphone-ios-issue/"), params: { slug: "iphone-ios-issue" }, env: e })).status, 404);
  assert.equal((await adminGet({ request: new Request(origin + "/api/admin/seo-drafts"), env: e })).status, 401);
});
test("admin import requires session and same-origin; publish shows gallery, SEO schema and links", async () => {
  const e = env();
  const cookie = (await createSessionCookie(e, e.ADMIN_PASSWORD)).split(";")[0];
  const adminRequest = (path, method, body, from = origin) => new Request(origin + path, { method, headers: { cookie, origin: from, "content-type": "application/json" }, ...(body ? { body: JSON.stringify(body) } : {}) });
  assert.equal((await adminPost({ request: adminRequest("/api/admin/seo-drafts", "POST", pack(), "https://bad.example"), env: e })).status, 403);
  assert.equal((await adminPost({ request: adminRequest("/api/admin/seo-drafts", "POST", pack()), env: e })).status, 201);
  const loaded = await adminGet({ request: adminRequest("/api/admin/seo-drafts?slug=iphone-ios-issue", "GET"), env: e });
  assert.equal((await loaded.json()).draft.slug, pack().slug);
  const data = { ...pack(), heroImage: { key: "article-iphone/real-repair.webp", alt: "ภาพหลัก" },
    gallery: [{ key: "article-iphone/repair-photo.webp", alt: "ภาพประกอบ" }],
    draftSlug: pack().slug, createOnly: true };
  const response = await onRequestPut({ request: adminRequest("/api/admin/articles", "PUT", data), env: e });
  assert.equal(response.status, 200);
  assert.equal((await onRequestPut({ request: adminRequest("/api/admin/articles", "PUT", data), env: e })).status, 409);
  assert.equal((await listSeoDrafts(e)).length, 0);
  const actual = await publicGet({ request: new Request(origin + "/articles/iphone-ios-issue/"), params: { slug: "iphone-ios-issue" }, env: e });
  assert.equal(actual.status, 200);
  const html = await actual.text();
  assert.match(html, /repair-photo\.webp/);
  assert.match(html, /"@type":"Service"/);
  assert.match(html, /href="\/articles\/"/);
  assert.doesNotMatch(html, /malicious.example/);
});
