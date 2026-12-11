const encoder = new TextEncoder();
const SESSION_TTL = 60 * 60 * 12;

function bytesToBase64Url(bytes) {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replaceAll("+", "-").replaceAll("/", "_").replaceAll("=", "");
}

function base64UrlToBytes(value) {
  const normalized = value.replaceAll("-", "+").replaceAll("_", "/");
  const padded = normalized + "=".repeat((4 - (normalized.length % 4)) % 4);
  return Uint8Array.from(atob(padded), (char) => char.charCodeAt(0));
}

async function hmac(secret, message) {
  const key = await crypto.subtle.importKey(
    "raw",
    encoder.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign", "verify"],
  );
  return new Uint8Array(await crypto.subtle.sign("HMAC", key, encoder.encode(message)));
}

async function secureEqual(left, right) {
  const [a, b] = await Promise.all([
    crypto.subtle.digest("SHA-256", encoder.encode(String(left))),
    crypto.subtle.digest("SHA-256", encoder.encode(String(right))),
  ]);
  const av = new Uint8Array(a);
  const bv = new Uint8Array(b);
  let different = 0;
  for (let index = 0; index < av.length; index += 1) different |= av[index] ^ bv[index];
  return different === 0;
}

function readCookie(request, name) {
  const cookies = request.headers.get("cookie") || "";
  const item = cookies.split(";").map((part) => part.trim()).find((part) => part.startsWith(`${name}=`));
  return item ? item.slice(name.length + 1) : "";
}

export async function createSessionCookie(env, password) {
  if (!env.ADMIN_PASSWORD || !env.SESSION_SECRET) throw new Error("Admin secrets are not configured");
  if (!(await secureEqual(password, env.ADMIN_PASSWORD))) return null;
  const payload = bytesToBase64Url(encoder.encode(JSON.stringify({ exp: Math.floor(Date.now() / 1000) + SESSION_TTL })));
  const signature = bytesToBase64Url(await hmac(env.SESSION_SECRET, payload));
  return `cms_session=${payload}.${signature}; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=${SESSION_TTL}`;
}

export async function isAuthenticated(request, env) {
  if (!env.SESSION_SECRET) return false;
  const token = readCookie(request, "cms_session");
  const [payload, signature] = token.split(".");
  if (!payload || !signature) return false;
  try {
    const expected = await hmac(env.SESSION_SECRET, payload);
    const provided = base64UrlToBytes(signature);
    if (provided.length !== expected.length) return false;
    let different = 0;
    for (let index = 0; index < expected.length; index += 1) different |= expected[index] ^ provided[index];
    if (different !== 0) return false;
    const data = JSON.parse(new TextDecoder().decode(base64UrlToBytes(payload)));
    return Number(data.exp) > Math.floor(Date.now() / 1000);
  } catch {
    return false;
  }
}

export function clearSessionCookie() {
  return "cms_session=; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=0";
}

