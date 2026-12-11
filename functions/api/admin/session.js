import { isAuthenticated } from "../../lib/auth.js";
import { json } from "../../lib/http.js";

export async function onRequestGet({ request, env }) {
  const configured = Boolean(env.ADMIN_PASSWORD && env.SESSION_SECRET && env.SITE_CONTENT && env.SITE_MEDIA);
  return json({ authenticated: await isAuthenticated(request, env), configured });
}

