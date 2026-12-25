export default {
  async fetch(request, env) {
    const allowedOrigins = (env.ALLOWED_ORIGINS || "*").split(",").map(s => s.trim());
    const origin = request.headers.get("Origin") || "*";
    const allowOrigin = allowedOrigins.includes("*") ? "*" : (allowedOrigins.includes(origin) ? origin : allowedOrigins[0]);

    const cors = {
      "Access-Control-Allow-Origin": allowOrigin,
      "Access-Control-Allow-Methods": "POST, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type, Authorization, X-Operator-Key"
    };

    if (request.method === "OPTIONS") return new Response(null, { headers: cors });

    const url = new URL(request.url);
    const isOp = Boolean(env.OPERATOR_TOKEN && request.headers.get("X-Operator-Key") === env.OPERATOR_TOKEN);

    if (url.pathname === "/v1/chat") {
      return handleChat(request, env, cors, isOp);
    }
    if (url.pathname === "/v1/image") {
      return handleImage(request, env, cors, isOp);
    }

    return new Response(JSON.stringify({ error: "Not found" }), { status: 404, headers: cors });
  }
};

async function handleChat(request, env, cors, isOp) {
  const body = await request.json().catch(() => null);
  if (!body?.messages?.length) {
    return new Response(JSON.stringify({ error: "messages required" }), { status: 400, headers: cors });
  }

  const provider = body.provider || "gemini";
  const maxTokens = isOp ? Math.min(body.max_tokens || 1500, 4096) : Math.min(body.max_tokens || 800, 1200);

  if (provider === "claude") {
    if (!env.CLAUDE_API_KEY) return jsonErr("CLAUDE_API_KEY missing", 500, cors);
    const model = body.model || "claude-sonnet-4-20250514";
    const upstream = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-api-key": env.CLAUDE_API_KEY,
        "anthropic-version": "2023-06-01"
      },
      body: JSON.stringify({
        model,
        system: body.system || "",
        max_tokens: maxTokens,
        temperature: body.temperature ?? 0.6,
        messages: body.messages
      })
    });
    const data = await upstream.text();
    return new Response(data, { status: upstream.status, headers: { ...cors, "Content-Type": "application/json" } });
  }

  if (!env.GEMINI_API_KEY) return jsonErr("GEMINI_API_KEY missing", 500, cors);
  const model = body.model || "gemini-2.5-flash";
  const contents = body.messages.map(m => ({
    role: m.role === "user" ? "user" : "model",
    parts: [{ text: m.text }]
  }));

  const upstream = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:streamGenerateContent?alt=sse&key=${encodeURIComponent(env.GEMINI_API_KEY)}`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        systemInstruction: body.system ? { parts: [{ text: body.system }] } : undefined,
        generationConfig: {
          temperature: body.temperature ?? 0.6,
          topP: body.top_p ?? 0.9,
          maxOutputTokens: maxTokens
        },
        contents
      })
    }
  );

  return new Response(upstream.body, {
    status: upstream.status,
    headers: {
      ...cors,
      "Content-Type": upstream.headers.get("Content-Type") || "text/event-stream"
    }
  });
}

async function handleImage(request, env, cors, isOp) {
  if (!env.GEMINI_API_KEY) return jsonErr("GEMINI_API_KEY missing", 500, cors);
  const body = await request.json().catch(() => null);
  if (!body?.prompt) return jsonErr("prompt required", 400, cors);

  const model = body.model || "gemini-2.5-flash-image";
  const upstream = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(env.GEMINI_API_KEY)}`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        contents: [{ parts: [{ text: body.prompt }] }],
        generationConfig: { responseModalities: ["IMAGE", "TEXT"] }
      })
    }
  );

  const data = await upstream.text();
  return new Response(data, { status: upstream.status, headers: { ...cors, "Content-Type": "application/json" } });
}

function jsonErr(error, status, cors) {
  return new Response(JSON.stringify({ error }), { status, headers: { ...cors, "Content-Type": "application/json" } });
}
