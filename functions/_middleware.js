import { escapeHtml } from "./lib/http.js";

const EDITABLE_PATHS = new Set(["/", "/iphone-repair/", "/ipad-repair/", "/macbook-repair/", "/apple-watch-airpods/", "/articles/"]);
const LEGACY_IPHONE_HERO = "/media/-iphone-repair-/1796956162324-e9001b43-f387-473a-a1fe-81594b714370.webp";

function heroImageForPage(path, image) {
  if (path !== "/iphone-repair/" || image?.url !== LEGACY_IPHONE_HERO) return image;
  return {
    ...image,
    url: "/images/iphone-service-hero-1200.webp",
    srcset: "/images/iphone-service-hero-672.webp 672w, /images/iphone-service-hero-1200.webp 1200w",
    sizes: "(max-width: 620px) calc(100vw - 28px), (max-width: 760px) calc(100vw - 40px), (max-width: 980px) 720px, (max-width: 1200px) calc(47.5vw - 45.6px), 525px",
  };
}

function pagePath(url) {
  const path = new URL(url).pathname;
  return path === "/" ? "/" : `/${path.replace(/^\/+|\/+$/g, "")}/`;
}

function xmlEscape(value) {
  return String(value || "").replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;").replaceAll("'", "&apos;");
}

async function sitemapResponse(context) {
  const { request, env } = context;
  const response = await context.next();
  if (!response.ok || !env.SITE_CONTENT) return response;
  const items = await env.SITE_CONTENT.get("articles:index", { type: "json" }) || [];
  if (!items.length) return response;
  const origin = new URL(request.url).origin;
  const urls = items.map((item) => `<url><loc>${xmlEscape(`${origin}/articles/${encodeURIComponent(item.slug)}/`)}</loc><lastmod>${xmlEscape(String(item.updatedAt || "").slice(0, 10))}</lastmod><changefreq>monthly</changefreq><priority>0.7</priority></url>`).join("");
  const xml = (await response.text()).replace("</urlset>", `${urls}</urlset>`);
  const headers = new Headers(response.headers);
  headers.set("content-type", "application/xml; charset=utf-8");
  headers.set("cache-control", "public, max-age=300, s-maxage=300");
  return new Response(xml, { status: response.status, headers });
}

function highlightedTitle(title, highlight) {
  const safeTitle = escapeHtml(title);
  const safeHighlight = escapeHtml(highlight);
  if (!safeHighlight || !safeTitle.includes(safeHighlight)) return safeTitle;
  return safeTitle.replace(safeHighlight, `<span class="hl">${safeHighlight}</span>`);
}

function serviceRowsHtml(rows) {
  return rows.map((row) => `<tr><td>${escapeHtml(row.service)}</td><td>${escapeHtml(row.price)}</td><td>${escapeHtml(row.time)}</td><td>${escapeHtml(row.warranty)}</td></tr>`).join("");
}

function articleCardsHtml(items) {
  return items.map((item) => {
    const image = item.heroImage?.url || "/images/iphone-board-repair-thakhunram-kamphaengphet.webp";
    const alt = item.heroImage?.alt || item.title;
    return `<a class="article-card cms-article" href="/articles/${encodeURIComponent(item.slug)}/"><img src="${escapeHtml(image)}" alt="${escapeHtml(alt)}" loading="lazy"><div class="copy"><span class="category">${escapeHtml(item.category || "บทความใหม่")}</span><h2>${escapeHtml(item.title)}</h2><p>${escapeHtml(item.excerpt)}</p></div></a>`;
  }).join("");
}

class TextHandler {
  constructor(value) { this.value = value; }
  element(element) { if (this.value) element.setInnerContent(this.value); }
}

class HtmlHandler {
  constructor(value) { this.value = value; }
  element(element) { if (this.value) element.setInnerContent(this.value, { html: true }); }
}

class PrependHtmlHandler {
  constructor(value) { this.value = value; }
  element(element) { if (this.value) element.prepend(this.value, { html: true }); }
}

class AttributeHandler {
  constructor(name, value) { this.name = name; this.value = value; }
  element(element) { if (this.value) element.setAttribute(this.name, this.value); }
}

class HeroImageHandler {
  constructor(image) { this.image = image; }
  element(element) {
    if (!this.image?.url) return;
    element.setAttribute("src", this.image.url);
    element.setAttribute("alt", this.image.alt || "ภาพบริการซ่อมของใหญ่ไอทีเซอร์วิส กำแพงเพชร");
    for (const attribute of ["srcset", "sizes"]) {
      if (this.image[attribute]) element.setAttribute(attribute, this.image[attribute]);
      else element.removeAttribute(attribute);
    }
  }
}

export async function onRequest(context) {
  const { request, env } = context;
  const path = pagePath(request.url);
  if (request.method === "GET" && new URL(request.url).pathname === "/sitemap.xml") return sitemapResponse(context);
  if (request.method !== "GET" || !EDITABLE_PATHS.has(path) || !env.SITE_CONTENT) return context.next();
  const [content, articleIndex] = await Promise.all([
    env.SITE_CONTENT.get(`page:${path}`, { type: "json" }),
    path === "/articles/" ? env.SITE_CONTENT.get("articles:index", { type: "json" }) : null,
  ]);
  if (!content && !articleIndex?.length) return context.next();
  const response = await context.next();
  if (!response.headers.get("content-type")?.includes("text/html")) return response;
  const origin = new URL(request.url).origin;
  const heroImage = heroImageForPage(path, content?.heroImage);
  const imageUrl = heroImage?.url ? new URL(heroImage.url, origin).href : "";
  let rewriter = new HTMLRewriter();
  if (content?.title) rewriter = rewriter.on("title", new TextHandler(content.title));
  if (content?.metaDescription) rewriter = rewriter.on('meta[name="description"]', new AttributeHandler("content", content.metaDescription));
  if (content?.kicker) {
    rewriter = rewriter.on(".hero .kicker", new TextHandler(content.kicker));
    rewriter = rewriter.on(".hero .eyebrow", new TextHandler(content.kicker));
    rewriter = rewriter.on(".hero .hero-badge", new TextHandler(content.kicker));
  }
  if (content?.heroTitle) rewriter = rewriter.on(".hero h1", new HtmlHandler(highlightedTitle(content.heroTitle, content.highlightText)));
  if (content?.lead) rewriter = rewriter.on(".hero .lead", new TextHandler(content.lead));
  if (heroImage?.url) {
    rewriter = rewriter.on(".hero .hero-photo", new HeroImageHandler(heroImage));
    rewriter = rewriter.on(".hero-slider .slide:first-child img", new HeroImageHandler(heroImage));
    rewriter = rewriter.on('meta[property="og:image"]', new AttributeHandler("content", imageUrl));
    rewriter = rewriter.on('meta[property="og:image:alt"]', new AttributeHandler("content", heroImage.alt));
  }
  if (Array.isArray(content?.serviceRows) && content.serviceRows.length) {
    rewriter = rewriter.on(".service-table tbody", new HtmlHandler(serviceRowsHtml(content.serviceRows)));
  }
  if (Array.isArray(articleIndex) && articleIndex.length) {
    rewriter = rewriter.on(".article-grid", new PrependHtmlHandler(articleCardsHtml(articleIndex)));
  }
  const transformed = rewriter.transform(response);
  const headers = new Headers(transformed.headers);
  headers.set("x-cms-updated", content?.updatedAt || articleIndex?.[0]?.updatedAt || "true");
  headers.set("cache-control", "public, max-age=60, s-maxage=60");
  return new Response(transformed.body, { status: transformed.status, statusText: transformed.statusText, headers });
}

