import { escapeHtml } from "./lib/http.js";

const EDITABLE_PATHS = new Set(["/", "/iphone-repair/", "/ipad-repair/", "/macbook-repair/", "/apple-watch-airpods/"]);

function pagePath(url) {
  const path = new URL(url).pathname;
  return path === "/" ? "/" : `/${path.replace(/^\/+|\/+$/g, "")}/`;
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

class TextHandler {
  constructor(value) { this.value = value; }
  element(element) { if (this.value) element.setInnerContent(this.value); }
}

class HtmlHandler {
  constructor(value) { this.value = value; }
  element(element) { if (this.value) element.setInnerContent(this.value, { html: true }); }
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
    element.removeAttribute("srcset");
    element.removeAttribute("sizes");
  }
}

export async function onRequest(context) {
  const { request, env } = context;
  const path = pagePath(request.url);
  if (request.method !== "GET" || !EDITABLE_PATHS.has(path) || !env.SITE_CONTENT) return context.next();
  const content = await env.SITE_CONTENT.get(`page:${path}`, { type: "json" });
  if (!content) return context.next();
  const response = await context.next();
  if (!response.headers.get("content-type")?.includes("text/html")) return response;
  const origin = new URL(request.url).origin;
  const imageUrl = content.heroImage?.url ? new URL(content.heroImage.url, origin).href : "";
  let rewriter = new HTMLRewriter();
  if (content.title) rewriter = rewriter.on("title", new TextHandler(content.title));
  if (content.metaDescription) rewriter = rewriter.on('meta[name="description"]', new AttributeHandler("content", content.metaDescription));
  if (content.kicker) {
    rewriter = rewriter.on(".hero .kicker", new TextHandler(content.kicker));
    rewriter = rewriter.on(".hero .eyebrow", new TextHandler(content.kicker));
    rewriter = rewriter.on(".hero .hero-badge", new TextHandler(content.kicker));
  }
  if (content.heroTitle) rewriter = rewriter.on(".hero h1", new HtmlHandler(highlightedTitle(content.heroTitle, content.highlightText)));
  if (content.lead) rewriter = rewriter.on(".hero .lead", new TextHandler(content.lead));
  if (content.heroImage?.url) {
    rewriter = rewriter.on(".hero .hero-photo", new HeroImageHandler(content.heroImage));
    rewriter = rewriter.on(".hero-slider .slide:first-child img", new HeroImageHandler(content.heroImage));
    rewriter = rewriter.on('meta[property="og:image"]', new AttributeHandler("content", imageUrl));
    rewriter = rewriter.on('meta[property="og:image:alt"]', new AttributeHandler("content", content.heroImage.alt));
  }
  if (Array.isArray(content.serviceRows) && content.serviceRows.length) {
    rewriter = rewriter.on(".service-table tbody", new HtmlHandler(serviceRowsHtml(content.serviceRows)));
  }
  const transformed = rewriter.transform(response);
  const headers = new Headers(transformed.headers);
  headers.set("x-cms-updated", content.updatedAt || "true");
  headers.set("cache-control", "public, max-age=60, s-maxage=60");
  return new Response(transformed.body, { status: transformed.status, statusText: transformed.statusText, headers });
}

