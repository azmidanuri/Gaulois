// Private Gaulois image cache.
// Every request is re-authorised by the Supabase Edge Function BEFORE cache lookup.
// Cache keys contain only the asset ID; signed user tokens are never used as cache keys.
const IMAGE_TTL_SECONDS = 60;
const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "no-referrer",
};

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: corsHeaders });
    }
    if (request.method !== "GET" || url.pathname !== "/image") {
      return new Response("Not found.", { status: 404, headers: corsHeaders });
    }
    const token = url.searchParams.get("token") || "";
    if (!token || token.length > 4096) {
      return new Response("Image link is invalid.", { status: 401, headers: corsHeaders });
    }
    if (!env.SUPABASE_URL || !env.SUPABASE_ANON_KEY) {
      return new Response("Media cache is not configured.", { status: 503, headers: corsHeaders });
    }

    const functionUrl = env.SUPABASE_URL.replace(/\/$/, "") + "/functions/v1/u12-drive-media";
    let authResponse;
    try {
      authResponse = await fetch(functionUrl, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "apikey": env.SUPABASE_ANON_KEY,
          "Authorization": "Bearer " + env.SUPABASE_ANON_KEY,
        },
        body: JSON.stringify({ action: "authorize-image", token }),
      });
    } catch {
      return new Response("Unable to verify image access.", { status: 502, headers: corsHeaders });
    }
    if (!authResponse.ok) {
      const message = await authResponse.text();
      return new Response(message || "Not authorised.", {
        status: authResponse.status,
        headers: { ...corsHeaders, "Cache-Control": "private, no-store", "Content-Type": "text/plain" },
      });
    }
    let authData;
    try { authData = await authResponse.json(); } catch {
      return new Response("Invalid authorisation response.", { status: 502, headers: corsHeaders });
    }
    const assetId = String(authData.asset_id || "");
    if (!/^[0-9a-f-]{36}$/i.test(assetId)) {
      return new Response("Invalid authorisation response.", { status: 502, headers: corsHeaders });
    }

    // Authorisation has succeeded for this exact request. Only now may cached bytes be read.
    const cacheKey = new Request("https://gaulois-media-cache.internal/" + assetId, { method: "GET" });
    const cache = caches.default;
    let cached = await cache.match(cacheKey);
    if (cached) {
      const headers = new Headers(cached.headers);
      headers.set("Cache-Control", "private, no-store");
      headers.set("X-Gaulois-Image-Cache", "HIT");
      return new Response(cached.body, { status: cached.status, headers });
    }

    const originUrl = functionUrl + "?action=image&token=" + encodeURIComponent(token);
    let origin;
    try {
      origin = await fetch(originUrl, { method: "GET" });
    } catch {
      return new Response("Unable to retrieve image.", { status: 502, headers: corsHeaders });
    }
    if (!origin.ok || !(origin.headers.get("Content-Type") || "").toLowerCase().startsWith("image/")) {
      return new Response(origin.body, {
        status: origin.status,
        headers: { ...corsHeaders, "Cache-Control": "private, no-store",
          "Content-Type": origin.headers.get("Content-Type") || "text/plain" },
      });
    }

    const cacheHeaders = new Headers(origin.headers);
    cacheHeaders.set("Cache-Control", "public, max-age=" + IMAGE_TTL_SECONDS);
    cacheHeaders.set("X-Content-Type-Options", "nosniff");
    cacheHeaders.set("Access-Control-Allow-Origin", "*");
    const cacheable = new Response(origin.body, { status: origin.status, headers: cacheHeaders });
    ctx.waitUntil(cache.put(cacheKey, cacheable.clone()));

    const clientHeaders = new Headers(cacheHeaders);
    clientHeaders.set("Cache-Control", "private, no-store");
    clientHeaders.set("X-Gaulois-Image-Cache", "MISS");
    return new Response(cacheable.body, { status: cacheable.status, headers: clientHeaders });
  },
};
