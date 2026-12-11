export async function onRequestGet({ params, env }) {
  if (!env.SITE_MEDIA) return new Response("Media storage is not configured", { status: 503 });
  const raw = Array.isArray(params.key) ? params.key.join("/") : String(params.key || "");
  const key = raw.replace(/^\/+/, "");
  if (!key || key.includes("..")) return new Response("Not found", { status: 404 });
  const { value, metadata } = await env.SITE_MEDIA.getWithMetadata(key, { type: "arrayBuffer" });
  if (!value) return new Response("Not found", { status: 404 });
  const headers = new Headers({ "content-type": metadata?.contentType || "application/octet-stream" });
  headers.set("cache-control", "public, max-age=31536000, immutable");
  headers.set("x-content-type-options", "nosniff");
  return new Response(value, { headers });
}
