import { escapeHtml } from "../lib/http.js";
import { sanitizeRelatedLinks } from "../lib/seo-package.js";

function normalizeSlug(value) {
  return String(value || "").normalize("NFKC").toLowerCase().trim()
    .replace(/[^\p{L}\p{N}-]+/gu, "-").replace(/-{2,}/g, "-").replace(/^-|-$/g, "").slice(0, 100);
}

function articleBody(text) {
  const lines = String(text || "").split(/\r?\n/);
  const blocks = [];
  let bullets = [];
  const flushBullets = () => {
    if (!bullets.length) return;
    blocks.push(`<ul>${bullets.map((item) => `<li>${escapeHtml(item)}</li>`).join("")}</ul>`);
    bullets = [];
  };
  for (const raw of lines) {
    const line = raw.trim();
    if (!line) { flushBullets(); continue; }
    if (line.startsWith("- ")) { bullets.push(line.slice(2)); continue; }
    flushBullets();
    if (line.startsWith("### ")) blocks.push(`<h3>${escapeHtml(line.slice(4))}</h3>`);
    else if (line.startsWith("## ")) blocks.push(`<h2>${escapeHtml(line.slice(3))}</h2>`);
    else blocks.push(`<p>${escapeHtml(line)}</p>`);
  }
  flushBullets();
  return blocks.join("");
}

const SERVICE_NAMES = {
  "/iphone-repair/": "บริการซ่อม iPhone",
  "/ipad-repair/": "บริการซ่อม iPad",
  "/macbook-repair/": "บริการซ่อม MacBook",
  "/apple-watch-airpods/": "บริการซ่อม Apple Watch และ AirPods",
  "/installment-lock-help/": "คำแนะนำเครื่องติดรายเดือน",
};

export async function onRequestGet({ request, params, env }) {
  const slug = normalizeSlug(params.slug);
  if (!slug || !env.SITE_CONTENT) return new Response("Not found", { status: 404 });
  const article = await env.SITE_CONTENT.get(`article:${slug}`, { type: "json" });
  if (!article) return new Response("Not found", { status: 404 });
  const origin = new URL(request.url).origin;
  const url = `${origin}/articles/${encodeURIComponent(article.slug)}/`;
  const image = article.heroImage?.url ? new URL(article.heroImage.url, origin).href : `${origin}/images/yai-it-storefront-thakhunram-kamphaengphet-social.jpg`;
  const imageAlt = article.heroImage?.alt || article.title;
  const servicePath = SERVICE_NAMES[article.servicePath] ? article.servicePath : "/iphone-repair/";
  const serviceName = SERVICE_NAMES[servicePath];
  const gallery = (Array.isArray(article.gallery) ? article.gallery : []).filter((item) => item?.url?.startsWith("/media/")).slice(0, 1);
  const related = sanitizeRelatedLinks(article.relatedLinks);
  const galleryHtml = gallery.map((item) => `<figure class="article-photo"><img src="${escapeHtml(item.url)}" alt="${escapeHtml(item.alt)}" loading="lazy" decoding="async"><figcaption>${escapeHtml(item.alt)}</figcaption></figure>`).join("");
  const relatedHtml = related.length ? `<section><h2>อ่านเพิ่มเติมและบริการที่เกี่ยวข้อง</h2><ul>${related.map((item) => `<li><a href="${escapeHtml(item.path)}">${escapeHtml(item.label)}</a></li>`).join("")}</ul></section>` : "";
  const date = new Intl.DateTimeFormat("th-TH", { dateStyle: "long", timeZone: "Asia/Bangkok" }).format(new Date(article.updatedAt));
  const schema = JSON.stringify({
    "@context": "https://schema.org",
    "@type": "Article",
    headline: article.title,
    description: article.metaDescription,
    image: [image, ...gallery.map((item) => new URL(item.url, origin).href)],
    datePublished: article.publishedAt,
    dateModified: article.updatedAt,
    inLanguage: "th-TH",
    author: { "@type": "Organization", name: "ใหญ่ไอทีเซอร์วิส" },
    publisher: { "@type": "Organization", name: "ใหญ่ไอทีเซอร์วิส", url: origin },
    mainEntityOfPage: url,
    about: { "@type": "Service", name: serviceName, areaServed: { "@type": "AdministrativeArea", name: "กำแพงเพชร" },
      provider: { "@type": "LocalBusiness", name: "ใหญ่ไอทีเซอร์วิส", telephone: "+66925417994", url: origin } },
  }).replaceAll("<", "\\u003c");
  const html = `<!doctype html><html lang="th"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${escapeHtml(article.title)} | ใหญ่ไอทีเซอร์วิส</title>
<meta name="description" content="${escapeHtml(article.metaDescription)}"><link rel="canonical" href="${escapeHtml(url)}">
<meta property="og:type" content="article"><meta property="og:locale" content="th_TH"><meta property="og:site_name" content="ใหญ่ไอทีเซอร์วิส"><meta property="og:title" content="${escapeHtml(article.title)}"><meta property="og:description" content="${escapeHtml(article.metaDescription)}"><meta property="og:url" content="${escapeHtml(url)}"><meta property="og:image" content="${escapeHtml(image)}"><meta property="og:image:alt" content="${escapeHtml(imageAlt)}"><meta name="twitter:card" content="summary_large_image">
<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin><link href="https://fonts.googleapis.com/css2?family=Kanit:wght@500;600;700;800&family=Prompt:wght@300;400;500;600&display=swap" rel="stylesheet"><link rel="stylesheet" href="/assets/service-pages.css?v=cms-articles-1">
<style>.article-main{max-width:900px;margin:auto}.article-head{padding:56px 0 28px}.article-head .category{display:inline-flex;padding:7px 12px;border-radius:999px;background:#fdecef;color:#c41432;font-weight:600}.article-head h1{font-family:Kanit;margin:16px 0 10px;font-size:clamp(2rem,6vw,3.6rem);line-height:1.12}.article-meta{color:#687386}.article-cover{width:100%;max-height:560px;object-fit:contain;background:#f4f6f8;border-radius:24px;box-shadow:0 18px 50px rgba(15,23,42,.12)}.article-content{padding:34px 0 60px;font-size:1.06rem;line-height:1.85}.article-photo{margin:24px 0}.article-photo img{max-width:100%;height:auto;border-radius:16px}.article-photo figcaption{font-size:.9rem;color:#687386;margin-top:8px}.article-content h2,.article-content h3{font-family:Kanit;line-height:1.3;margin:38px 0 12px}.article-content h2{font-size:1.7rem}.article-content h3{font-size:1.35rem}.article-content p{margin:0 0 18px}.article-content li{margin:8px 0}.article-cta{margin-top:38px;padding:24px;border-radius:20px;background:#fff1f3;border:1px solid #f5bbc5}.article-cta h2{margin-top:0}.article-cta .btn{display:inline-flex;margin:6px 8px 0 0}@media(max-width:640px){.article-head{padding-top:34px}.article-cover{border-radius:16px}.article-content{font-size:1rem}}</style>
<script type="application/ld+json">${schema}</script></head><body>
<header class="site-header"><div class="wrap topbar"><a class="brand" href="/"><span class="brand-mark">🔧</span>ใหญ่ไอทีเซอร์วิส</a><nav class="main-nav" aria-label="เมนูหลัก"><a href="/">หน้าแรก</a><a href="/iphone-repair/">iPhone</a><a href="/ipad-repair/">iPad</a><a href="/macbook-repair/">MacBook</a><a href="/articles/" aria-current="page">บทความ</a></nav></div></header>
<div class="crumb"><div class="wrap"><a href="/">หน้าแรก</a> › <a href="/articles/">บทความ</a> › ${escapeHtml(article.title)}</div></div>
<main class="wrap article-main"><article><header class="article-head"><span class="category">${escapeHtml(article.category)}</span><h1>${escapeHtml(article.title)}</h1><p class="lead">${escapeHtml(article.excerpt)}</p><p class="article-meta">อัปเดตล่าสุด ${escapeHtml(date)} · โดยทีมช่างใหญ่ไอทีเซอร์วิส</p></header>
<img class="article-cover" src="${escapeHtml(image)}" alt="${escapeHtml(imageAlt)}" width="1200" height="800">
<div class="article-content">${articleBody(article.body)}${galleryHtml}${relatedHtml}<section class="article-cta"><h2>ต้องการให้ช่างตรวจอาการ?</h2><p>ส่งรุ่นเครื่อง รูปอาการ และรายละเอียดมาคุยกับช่างก่อนเดินทางได้ครับ</p><a class="btn btn-primary" href="${escapeHtml(servicePath)}">ดู${escapeHtml(serviceName)}</a><a class="btn btn-line" href="https://line.me/ti/p/~0960892797">ถามช่างทาง LINE</a></section></div></article></main>
<footer class="site-footer"><div class="wrap footer-grid"><div><strong>ใหญ่ไอทีเซอร์วิส</strong>บทความจากประสบการณ์ตรวจซ่อมอุปกรณ์</div><div><strong>ติดต่อ</strong><a href="tel:0925417994">092-541-7994</a> · เปิดทุกวัน 07:30–19:00</div></div></footer>
<div class="floating"><a class="call" href="tel:0925417994" aria-label="โทรหาร้าน">☎</a><a class="line" href="https://line.me/ti/p/~0960892797" aria-label="ติดต่อทางไลน์">💬</a><a class="messenger" href="https://m.me/61564009258740" target="_blank" rel="noopener noreferrer" aria-label="แชท Messenger"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 0C5.373 0 0 4.974 0 11.111c0 3.497 1.745 6.616 4.472 8.652V24l4.086-2.242c1.09.301 2.246.464 3.442.464 6.627 0 12-4.974 12-11.111C24 4.974 18.627 0 12 0zm1.193 14.963-3.056-3.26-5.963 3.26 6.559-6.963 3.13 3.26L19.75 8l-6.557 6.963z"/></svg></a></div></body></html>`;
  return new Response(html, { headers: { "content-type": "text/html; charset=utf-8", "cache-control": "public, max-age=60, s-maxage=60", "x-content-type-options": "nosniff" } });
}

