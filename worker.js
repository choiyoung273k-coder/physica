const APP_ORIGIN = "https://choiyoung273k-coder.github.io";
const GEMINI_ENDPOINT = "https://generativelanguage.googleapis.com/v1beta/models/";
const ALLOWED_MODEL = "gemini-flash-latest";
const MAX_BODY_BYTES = 512 * 1024;

function response(body, status, origin = APP_ORIGIN, extra = {}) {
  return new Response(body, {
    status,
    headers: {
      "Access-Control-Allow-Origin": origin,
      "Access-Control-Allow-Methods": "POST, OPTIONS, GET",
      "Access-Control-Allow-Headers": "Content-Type",
      "Cache-Control": "no-store",
      "Vary": "Origin",
      ...extra
    }
  });
}

export default {
  async fetch(request, env) {
    const origin = request.headers.get("Origin") || "";
    if (origin && origin !== APP_ORIGIN) {
      return new Response("Origin not allowed", { status: 403 });
    }

    const url = new URL(request.url);
    if (url.pathname === "/health" && request.method === "GET") {
      return response(JSON.stringify({ ok: true, service: "PHYSICA AI proxy" }), 200);
    }
    if (url.pathname !== "/api/gemini") {
      return response(JSON.stringify({ error: "Not found" }), 404);
    }
    if (request.method === "OPTIONS") {
      return response(null, 204);
    }
    if (request.method !== "POST") {
      return response(JSON.stringify({ error: "Method not allowed" }), 405, APP_ORIGIN, { "Allow": "POST, OPTIONS" });
    }
    if (!env.GEMINI_API_KEY) {
      return response(JSON.stringify({ error: "Server API key is not configured" }), 503);
    }

    const contentLength = Number(request.headers.get("Content-Length") || 0);
    if (contentLength > MAX_BODY_BYTES) {
      return response(JSON.stringify({ error: "Request too large" }), 413);
    }

    const clientKey = request.headers.get("CF-Connecting-IP") || "unknown";
    const limit = await env.AI_RATE_LIMITER.limit({ key: clientKey });
    if (!limit.success) {
      return response(JSON.stringify({ error: { message: "Shared AI request limit reached. Please wait a minute and try again." } }), 429);
    }

    let input;
    try {
      const raw = await request.text();
      if (new TextEncoder().encode(raw).byteLength > MAX_BODY_BYTES) {
        return response(JSON.stringify({ error: "Request too large" }), 413);
      }
      input = JSON.parse(raw);
    } catch {
      return response(JSON.stringify({ error: "Invalid JSON request" }), 400);
    }

    if (!input || input.model !== ALLOWED_MODEL || !input.payload ||
        typeof input.payload !== "object" || !Array.isArray(input.payload.contents) ||
        !input.payload.systemInstruction || typeof input.payload.systemInstruction !== "object") {
      return response(JSON.stringify({ error: "Invalid request or unsupported model" }), 400);
    }

    let upstream;
    try {
      upstream = await fetch(
        GEMINI_ENDPOINT + encodeURIComponent(ALLOWED_MODEL) + ":generateContent",
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "x-goog-api-key": env.GEMINI_API_KEY
          },
          body: JSON.stringify(input.payload)
        }
      );
    } catch {
      return response(JSON.stringify({ error: { message: "Gemini service is temporarily unreachable" } }), 502);
    }

    const body = await upstream.text();
    return response(body, upstream.status, APP_ORIGIN, {
      "Content-Type": upstream.headers.get("Content-Type") || "application/json; charset=utf-8"
    });
  }
};
