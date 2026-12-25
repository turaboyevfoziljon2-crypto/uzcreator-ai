export default async function handler(req, res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, X-Operator-Key");
  if (req.method === "OPTIONS") return res.status(200).end();
  if (req.method !== "POST") return res.status(405).json({ error: "Method not allowed" });

  const body = typeof req.body === "string" ? JSON.parse(req.body || "{}") : (req.body || {});
  const messages = Array.isArray(body.messages) ? body.messages : [];
  const isOp = Boolean(process.env.OPERATOR_TOKEN && req.headers["x-operator-key"] === process.env.OPERATOR_TOKEN);
  const maxTokens = isOp ? Math.min(body.max_tokens || 1500, 4096) : Math.min(body.max_tokens || 800, 1200);
  const provider = body.provider || "gemini";

  if (body.mode === "image") {
    const gemKey = process.env.GEMINI_API_KEY;
    if (!gemKey) return res.status(500).json({ error: "GEMINI_API_KEY missing" });
    const prompt = String(body.prompt || messages[messages.length - 1]?.text || "").trim();
    if (!prompt) return res.status(400).json({ error: "prompt required" });

    const model = body.model || "gemini-2.5-flash-image";
    if (/imagen/i.test(model)) {
      const r = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:predict?key=${encodeURIComponent(gemKey)}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            instances: [{ prompt }],
            parameters: { sampleCount: 1, aspectRatio: body.aspectRatio || "1:1" }
          })
        }
      );
      const text = await r.text();
      return res.status(r.status).setHeader("Content-Type", "application/json").send(text);
    }

    const r = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(gemKey)}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          contents: [{ parts: [{ text: prompt }] }],
          generationConfig: { responseModalities: ["IMAGE", "TEXT"] }
        })
      }
    );
    const text = await r.text();
    return res.status(r.status).setHeader("Content-Type", "application/json").send(text);
  }

  if (!messages.length) return res.status(400).json({ error: "messages required" });

  if (provider === "claude") {
    if (!process.env.CLAUDE_API_KEY) return res.status(500).json({ error: "CLAUDE_API_KEY missing" });
    const r = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-api-key": process.env.CLAUDE_API_KEY,
        "anthropic-version": "2023-06-01"
      },
      body: JSON.stringify({
        model: body.model || "claude-sonnet-4-20250514",
        system: body.system || "",
        max_tokens: maxTokens,
        temperature: body.temperature ?? 0.6,
        messages
      })
    });
    const text = await r.text();
    return res.status(r.status).setHeader("Content-Type", "application/json").send(text);
  }

  const gemKey = process.env.GEMINI_API_KEY;
  if (!gemKey) return res.status(500).json({ error: "GEMINI_API_KEY missing" });
  const model = body.model || "gemini-2.5-flash";
  const contents = messages.map(m => ({
    role: m.role === "user" ? "user" : "model",
    parts: [{ text: m.text }]
  }));

  const r = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(gemKey)}`,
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
  const text = await r.text();
  return res.status(r.status).setHeader("Content-Type", "application/json").send(text);
}
