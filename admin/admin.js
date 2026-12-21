const $ = (selector) => document.querySelector(selector);
const loginPanel = $("#loginPanel");
const editorApp = $("#editorApp");
const statusBox = $("#status");
const rowTemplate = $("#rowTemplate");
let storedImage = null;
let storedArticleImage = null;
let currentArticle = null;
let importedHeroFile = null;
let importedGalleryFile = null;
let storedGallery = null;
let articleRelatedLinks = [];
let activeDraftSlug = null;
let previewUrls = [];

function previewFile(file) {
  const url = URL.createObjectURL(file);
  previewUrls.push(url);
  return url;
}
function releasePreviews() {
  previewUrls.forEach((url) => URL.revokeObjectURL(url));
  previewUrls = [];
}
let articleSlugTouched = false;

function setStatus(message, type = "") {
  statusBox.textContent = message;
  statusBox.className = `status ${type}`.trim();
}

async function api(url, options = {}) {
  const response = await fetch(url, { credentials: "same-origin", ...options });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || "เกิดข้อผิดพลาด กรุณาลองใหม่");
  return data;
}

function countField(input, output, max) {
  const update = () => { output.textContent = `${input.value.length}/${max}`; };
  input.addEventListener("input", update);
  update();
}

function addServiceRow(data = {}) {
  const node = rowTemplate.content.firstElementChild.cloneNode(true);
  for (const [key, value] of Object.entries(data)) {
    const input = node.querySelector(`[data-field="${key}"]`);
    if (input) input.value = value || "";
  }
  node.querySelector(".remove-row").addEventListener("click", () => node.remove());
  $("#serviceRows").append(node);
}

function rowsFromDocument(doc) {
  return [...doc.querySelectorAll(".service-table tbody tr")].map((row) => {
    const cells = [...row.querySelectorAll("td")].map((cell) => cell.textContent.trim());
    return { service: cells[0] || "", price: cells[1] || "", time: cells[2] || "", warranty: cells[3] || "" };
  }).filter((row) => row.service);
}

function guessHighlight(title) {
  return ["MacBook", "iPhone", "iPad", "Apple Watch", "Apple"].find((word) => title.includes(word)) || "";
}

function showImage(url) {
  const preview = $(".image-preview");
  if (!url) { preview.classList.remove("has-image"); return; }
  $("#imagePreview").src = url;
  preview.classList.add("has-image");
}

async function loadPage() {
  setStatus("กำลังอ่านข้อมูลหน้าเว็บ…");
  const path = $("#pageSelect").value;
  const [pageResponse, saved] = await Promise.all([
    fetch(`${path}?cms_edit=${Date.now()}`, { cache: "no-store" }),
    api(`/api/admin/content?path=${encodeURIComponent(path)}`),
  ]);
  if (!pageResponse.ok) throw new Error("ไม่สามารถอ่านหน้าเว็บไซต์ได้");
  const doc = new DOMParser().parseFromString(await pageResponse.text(), "text/html");
  const hero = doc.querySelector(".hero");
  $("#seoTitle").value = doc.title || "";
  $("#metaDescription").value = doc.querySelector('meta[name="description"]')?.content || "";
  $("#kicker").value = hero?.querySelector(".kicker,.eyebrow,.hero-badge")?.textContent.trim() || "";
  $("#heroTitle").value = hero?.querySelector("h1")?.textContent.replace(/\s+/g, " ").trim() || "";
  $("#highlightText").value = saved.content?.highlightText || guessHighlight($("#heroTitle").value);
  $("#lead").value = hero?.querySelector(".lead")?.textContent.replace(/\s+/g, " ").trim() || "";
  const image = hero?.querySelector(".hero-photo,.hero-slider .slide:first-child img");
  storedImage = saved.content?.heroImage || null;
  $("#imageAlt").value = image?.alt || storedImage?.alt || "";
  showImage(image?.src || storedImage?.url || "");
  $("#heroImageFile").value = "";
  $("#serviceRows").innerHTML = "";
  const rows = rowsFromDocument(doc);
  rows.forEach(addServiceRow);
  $("#servicesPanel").classList.toggle("hidden", rows.length === 0);
  $("#titleCount").textContent = `${$("#seoTitle").value.length}/180`;
  $("#metaCount").textContent = `${$("#metaDescription").value.length}/320`;
  setStatus(saved.content?.updatedAt ? `พร้อมแก้ไข • อัปเดตล่าสุด ${new Date(saved.content.updatedAt).toLocaleString("th-TH")}` : "พร้อมแก้ไข • ยังไม่เคยบันทึกผ่านหลังบ้าน", "success");
}

async function optimizeImage(file) {
  if (file.size > 8 * 1024 * 1024) throw new Error("รูปภาพต้องมีขนาดไม่เกิน 8 MB");
  const bitmap = await createImageBitmap(file);
  const maxSide = 1600;
  const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(bitmap.width * scale));
  canvas.height = Math.max(1, Math.round(bitmap.height * scale));
  canvas.getContext("2d", { alpha: false }).drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  const blob = await new Promise((resolve) => canvas.toBlob(resolve, "image/webp", .84));
  if (!blob) throw new Error("ไม่สามารถแปลงรูปภาพได้");
  return new File([blob], `${file.name.replace(/\.[^.]+$/, "")}.webp`, { type: "image/webp" });
}

async function uploadSelectedImage(path) {
  const selected = $("#heroImageFile").files[0];
  if (!selected) return storedImage;
  setStatus("กำลังย่อและอัปโหลดรูปภาพ…");
  const optimized = await optimizeImage(selected);
  const form = new FormData();
  form.append("file", optimized);
  form.append("page", path.replaceAll("/", "-") || "home");
  const result = await api("/api/admin/media", { method: "POST", body: form });
  return { key: result.key, url: result.url, alt: $("#imageAlt").value.trim() };
}

function showArticleImage(url) {
  const preview = $("#articleImagePreviewBox");
  if (!url) { preview.classList.remove("has-image"); return; }
  $("#articleImagePreview").src = url;
  preview.classList.add("has-image");
}

async function uploadArticleImage(slug) {
  const selected = $("#articleImageFile").files[0] || importedHeroFile;
  if (!selected) return storedArticleImage;
  setStatus("กำลังย่อและอัปโหลดรูปบทความ…");
  const optimized = selected.type === "image/webp" && importedHeroFile === selected ? selected : await optimizeImage(selected);
  const form = new FormData();
  form.append("file", optimized);
  form.append("page", `article-${slug}`);
  const result = await api("/api/admin/media", { method: "POST", body: form });
  return { key: result.key, url: result.url, alt: $("#articleImageAlt").value.trim() };
}

function showGalleryImage(url) {
  const box = $("#galleryPreviewBox");
  box.classList.toggle("has-image", Boolean(url));
  if (url) $("#galleryPreview").src = url;
  else $("#galleryPreview").removeAttribute("src");
}

async function uploadGalleryImage(slug) {
  const selected = $("#articleGalleryFile").files[0] || importedGalleryFile;
  if (!selected) return storedGallery;
  setStatus("กำลังอัปโหลดภาพประกอบ…");
  const file = selected === importedGalleryFile ? selected : await optimizeImage(selected);
  const form = new FormData();
  form.append("file", file);
  form.append("page", `article-${slug}`);
  const result = await api("/api/admin/media", { method: "POST", body: form });
  return { key: result.key, url: result.url, alt: $("#articleGalleryAlt").value.trim() };
}

function showRelatedLinks() {
  const list = $("#seoLinksList");
  list.replaceChildren();
  for (const item of articleRelatedLinks) {
    const p = document.createElement("p");
    p.textContent = `${item.label} — ${item.path}`;
    list.append(p);
  }
  $("#seoLinksPanel").classList.toggle("hidden", !articleRelatedLinks.length);
}

async function loadSeoDrafts() {
  const result = await api("/api/admin/seo-drafts");
  const list = $("#seoDraftList");
  list.replaceChildren();
  if (!result.drafts?.length) {
    const text = document.createElement("p");
    text.className = "hint";
    text.textContent = "ยังไม่มีฉบับร่างจาก SEO Agent";
    list.append(text);
  }
  for (const item of result.drafts || []) {
    const row = document.createElement("div");
    row.className = "article-list-item";
    const label = document.createElement("span");
    label.textContent = "ฉบับร่าง";
    const title = document.createElement("strong");
    title.textContent = item.title;
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = "ตรวจสอบฉบับร่าง";
    button.addEventListener("click", () => openSeoDraft(item.slug).catch((error) => setStatus(error.message, "error")));
    row.append(label, title, button);
    list.append(row);
  }
}
function packageFile(image) {
  return new File([Uint8Array.from(atob(image.dataBase64), (ch) => ch.charCodeAt(0))], image.filename, { type: "image/webp" });
}
async function openSeoDraft(slug) {
  const { draft } = await api(`/api/admin/seo-drafts?slug=${encodeURIComponent(slug)}`);
  fillArticleForm();
  activeDraftSlug = draft.slug;
  articleSlugTouched = true;
  $("#articleTitle").value = draft.title;
  $("#articleSlug").value = draft.slug;
  $("#articleSlug").readOnly = true;
  $("#articleCategory").value = draft.category;
  $("#articleExcerpt").value = draft.excerpt;
  $("#articleMeta").value = draft.metaDescription;
  $("#articleBody").value = draft.body;
  $("#articleServicePath").value = draft.servicePath;
  articleRelatedLinks = draft.relatedLinks || [];
  importedHeroFile = packageFile(draft.images[0]);
  $("#articleImageAlt").value = draft.images[0].alt;
  showArticleImage(previewFile(importedHeroFile));
  if (draft.images[1]) {
    importedGalleryFile = packageFile(draft.images[1]);
    $("#articleGalleryAlt").value = draft.images[1].alt;
    showGalleryImage(previewFile(importedGalleryFile));
  }
  showRelatedLinks();
  setStatus("โหลดฉบับร่างแล้ว • ตรวจสอบข้อความและรูปภาพก่อนกดบันทึกและเผยแพร่", "success");
}
async function importSeoPackage(event) {
  const file = event.target.files[0];
  if (!file) return;
  try {
    if (file.size > 3 * 1024 * 1024) throw new Error("แพ็ก SEO ต้องมีขนาดไม่เกิน 3 MB");
    setStatus("กำลังตรวจสอบและนำเข้าแพ็ก SEO…");
    const result = await api("/api/admin/seo-drafts", { method: "POST", headers: { "content-type": "application/json" }, body: await file.text() });
    await loadSeoDrafts();
    await openSeoDraft(result.slug);
  } catch (error) { setStatus(error.message, "error"); }
  finally { event.target.value = ""; }
}

function collectRows() {
  return [...document.querySelectorAll(".service-row")].map((row) => ({
    service: row.querySelector('[data-field="service"]').value.trim(),
    price: row.querySelector('[data-field="price"]').value.trim(),
    time: row.querySelector('[data-field="time"]').value.trim(),
    warranty: row.querySelector('[data-field="warranty"]').value.trim(),
  })).filter((row) => row.service);
}

async function saveContent(event) {
  event.preventDefault();
  const button = $("#saveButton");
  button.disabled = true;
  try {
    const path = $("#pageSelect").value;
    const heroImage = await uploadSelectedImage(path);
    if (heroImage) heroImage.alt = $("#imageAlt").value.trim();
    setStatus("กำลังบันทึกและเผยแพร่…");
    await api("/api/admin/content", {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        path,
        title: $("#seoTitle").value,
        metaDescription: $("#metaDescription").value,
        kicker: $("#kicker").value,
        heroTitle: $("#heroTitle").value,
        highlightText: $("#highlightText").value,
        lead: $("#lead").value,
        heroImage,
        serviceRows: collectRows(),
      }),
    });
    storedImage = heroImage;
    setStatus("บันทึกสำเร็จแล้ว หน้าเว็บจะอัปเดตภายในประมาณ 1 นาที", "success");
  } catch (error) {
    setStatus(error.message, "error");
  } finally {
    button.disabled = false;
  }
}

async function checkSession() {
  const session = await api("/api/admin/session");
  $("#setupWarning").classList.toggle("hidden", session.configured);
  if (session.authenticated) {
    loginPanel.classList.add("hidden");
    editorApp.classList.remove("hidden");
    await loadPage();
  }
}

function slugify(value) {
  return value.normalize("NFKC").toLowerCase().trim()
    .replace(/[^\p{L}\p{N}-]+/gu, "-").replace(/-{2,}/g, "-").replace(/^-|-$/g, "").slice(0, 100);
}

function switchMode(mode) {
  const articles = mode === "articles";
  $("#pageModeButton").classList.toggle("active", !articles);
  $("#articleModeButton").classList.toggle("active", articles);
  $("#contentForm").classList.toggle("hidden", articles);
  $("#articleEditor").classList.toggle("hidden", !articles);
  $("#pagePickerLabel").classList.toggle("hidden", articles);
  if (articles) Promise.all([loadArticleList(), loadSeoDrafts()]).catch((error) => setStatus(error.message, "error"));
  else loadPage().catch((error) => setStatus(error.message, "error"));
}

function renderArticleList(items) {
  const list = $("#articleList");
  list.innerHTML = "";
  if (!items.length) {
    const empty = document.createElement("div");
    empty.className = "article-empty";
    empty.textContent = "ยังไม่มีบทความที่เพิ่มผ่านหลังบ้าน กด “บทความใหม่” เพื่อเริ่มเขียน";
    list.append(empty);
    return;
  }
  for (const item of items) {
    const row = document.createElement("article");
    row.className = "article-list-item";
    const image = document.createElement("img");
    image.src = item.heroImage?.url || "/images/iphone-board-repair-thakhunram-kamphaengphet.webp";
    image.alt = "";
    const copy = document.createElement("div");
    const title = document.createElement("strong");
    title.textContent = item.title;
    const meta = document.createElement("span");
    meta.textContent = `${item.category || "บทความ"} • /articles/${item.slug}/`;
    copy.append(title, meta);
    const edit = document.createElement("button");
    edit.type = "button";
    edit.textContent = "แก้ไข";
    edit.addEventListener("click", () => loadArticle(item.slug).catch((error) => setStatus(error.message, "error")));
    row.append(image, copy, edit);
    list.append(row);
  }
}

async function loadArticleList() {
  setStatus("กำลังอ่านรายการบทความ…");
  const result = await api("/api/admin/articles");
  renderArticleList(result.articles || []);
  setStatus("พร้อมเพิ่มหรือแก้ไขบทความ", "success");
}

function fillArticleForm(article = null) {
  releasePreviews();
  currentArticle = article;
  activeDraftSlug = null;
  importedHeroFile = null;
  importedGalleryFile = null;
  storedGallery = article?.gallery?.[0] || null;
  articleRelatedLinks = article?.relatedLinks || [];
  $("#articleGalleryFile").value = "";
  $("#articleGalleryAlt").value = storedGallery?.alt || "";
  showGalleryImage(storedGallery?.url || "");
  showRelatedLinks();
  storedArticleImage = article?.heroImage || null;
  articleSlugTouched = Boolean(article);
  $("#articleTitle").value = article?.title || "";
  $("#articleSlug").value = article?.slug || "";
  $("#articleSlug").readOnly = Boolean(article);
  $("#articleCategory").value = article?.category || "คำแนะนำการซ่อม";
  $("#articleExcerpt").value = article?.excerpt || "";
  $("#articleMeta").value = article?.metaDescription || "";
  $("#articleBody").value = article?.body || "";
  $("#articleServicePath").value = article?.servicePath || "/iphone-repair/";
  $("#articleImageAlt").value = article?.heroImage?.alt || "";
  $("#articleImageFile").value = "";
  showArticleImage(article?.heroImage?.url || "");
  $("#articleForm").classList.remove("hidden");
  $("#articleTitle").focus();
  $("#articleForm").scrollIntoView({ behavior: "smooth", block: "start" });
}

async function loadArticle(slug) {
  setStatus("กำลังเปิดบทความ…");
  const result = await api(`/api/admin/articles?slug=${encodeURIComponent(slug)}`);
  if (!result.article) throw new Error("ไม่พบบทความนี้");
  fillArticleForm(result.article);
  setStatus("พร้อมแก้ไขบทความ", "success");
}

async function saveArticle(event) {
  event.preventDefault();
  const button = $("#saveArticleButton");
  button.disabled = true;
  try {
    const slug = slugify($("#articleSlug").value);
    if (!slug) throw new Error("กรุณากำหนด URL บทความ");
    $("#articleSlug").value = slug;
    if (!currentArticle) {
      const existing = await api(`/api/admin/articles?slug=${encodeURIComponent(slug)}`);
      if (existing.article) throw new Error("มีบทความ URL นี้อยู่แล้ว กรุณาเปิดแก้ไขบทความเดิม");
    }
    const heroImage = await uploadArticleImage(slug);
    const galleryImage = await uploadGalleryImage(slug);
    if (galleryImage) galleryImage.alt = $("#articleGalleryAlt").value.trim();
    if (heroImage) heroImage.alt = $("#articleImageAlt").value.trim();
    setStatus("กำลังบันทึกและเผยแพร่บทความ…");
    const result = await api("/api/admin/articles", {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        slug,
        title: $("#articleTitle").value,
        category: $("#articleCategory").value,
        excerpt: $("#articleExcerpt").value,
        metaDescription: $("#articleMeta").value,
        body: $("#articleBody").value,
        servicePath: $("#articleServicePath").value,
        heroImage,
        gallery: galleryImage ? [galleryImage] : [],
        relatedLinks: articleRelatedLinks,
        createOnly: !currentArticle,
        draftSlug: activeDraftSlug,
        publishedAt: currentArticle?.publishedAt,
      }),
    });
    currentArticle = result.article;
    storedArticleImage = result.article.heroImage;
    storedGallery = result.article.gallery?.[0] || null;
    importedHeroFile = null;
    importedGalleryFile = null;
    activeDraftSlug = null;
    $("#articleImageFile").value = "";
    $("#articleGalleryFile").value = "";
    showArticleImage(storedArticleImage?.url || "");
    showGalleryImage(storedGallery?.url || "");
    releasePreviews();
    $("#articleSlug").readOnly = true;
    await Promise.all([loadArticleList(), loadSeoDrafts()]);
    setStatus("เผยแพร่บทความสำเร็จแล้ว", "success");
  } catch (error) {
    setStatus(error.message, "error");
  } finally {
    button.disabled = false;
  }
}

$("#loginForm").addEventListener("submit", async (event) => {
  event.preventDefault();
  const button = event.submitter;
  button.disabled = true;
  try {
    await api("/api/admin/login", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ password: $("#password").value }) });
    $("#password").value = "";
    loginPanel.classList.add("hidden");
    editorApp.classList.remove("hidden");
    await loadPage();
  } catch (error) {
    $("#setupWarning").textContent = error.message;
    $("#setupWarning").classList.remove("hidden");
  } finally { button.disabled = false; }
});

$("#logoutButton").addEventListener("click", async () => {
  await api("/api/admin/logout", { method: "POST" });
  location.reload();
});
$("#pageSelect").addEventListener("change", () => loadPage().catch((error) => setStatus(error.message, "error")));
$("#pageModeButton").addEventListener("click", () => switchMode("pages"));
$("#articleModeButton").addEventListener("click", () => switchMode("articles"));
$("#newArticleButton").addEventListener("click", () => { fillArticleForm(); setStatus("กำลังเขียนบทความใหม่"); });
$("#articleForm").addEventListener("submit", saveArticle);
$("#articleTitle").addEventListener("input", () => {
  if (!articleSlugTouched && !currentArticle) $("#articleSlug").value = slugify($("#articleTitle").value);
});
$("#articleSlug").addEventListener("input", () => { articleSlugTouched = true; });
$("#articleExcerpt").addEventListener("input", () => {
  if (!$("#articleMeta").value.trim()) $("#articleMeta").value = $("#articleExcerpt").value;
});
$("#articlePreviewButton").addEventListener("click", () => {
  const slug = slugify($("#articleSlug").value);
  if (!slug || !currentArticle) return setStatus("กรุณาบันทึกบทความก่อนเปิดดู", "error");
  window.open(`/articles/${encodeURIComponent(slug)}/?preview=${Date.now()}`, "_blank", "noopener");
});
$("#articleImageFile").addEventListener("change", (event) => {
  const file = event.target.files[0];
  if (file) { importedHeroFile = null; showArticleImage(previewFile(file)); }
});
$("#seoPackageFile").addEventListener("change", importSeoPackage);
$("#articleGalleryFile").addEventListener("change", (event) => {
  const file = event.target.files[0];
  if (file) { importedGalleryFile = null; showGalleryImage(previewFile(file)); }
});
$("#removeGalleryButton").addEventListener("click", () => {
  importedGalleryFile = null; storedGallery = null;
  $("#articleGalleryFile").value = "";
  $("#articleGalleryAlt").value = "";
  showGalleryImage("");
});
$("#addRowButton").addEventListener("click", () => addServiceRow());
$("#contentForm").addEventListener("submit", saveContent);
$("#previewButton").addEventListener("click", () => window.open(`${$("#pageSelect").value}?preview=${Date.now()}`, "_blank", "noopener"));
$("#heroImageFile").addEventListener("change", (event) => {
  const file = event.target.files[0];
  if (file) showImage(URL.createObjectURL(file));
});
countField($("#seoTitle"), $("#titleCount"), 180);
countField($("#metaDescription"), $("#metaCount"), 320);
checkSession().catch((error) => {
  $("#setupWarning").textContent = error.message;
  $("#setupWarning").classList.remove("hidden");
});


