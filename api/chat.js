export default async function handler(req, res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "POST, OPTIONS");
  res.setHeader(
    "Access-Control-Allow-Headers",
    "Content-Type, X-Operator-Key, X-Operator-Perimeter"
  );

  if (req.method === "OPTIONS") {
    return res.status(200).end();
  }

  if (req.method !== "POST") {
    return res.status(405).json({ error: "Method not allowed" });
  }

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    return res.status(500).json({ error: "GEMINI_API_KEY sozlanmagan" });
  }

  try {
    const body = typeof req.body === "string" ? JSON.parse(req.body) : (req.body || {});
    const model = body.model || "gemini-3.5-flash-lite";
    const promptText =
      body.message ||
      (Array.isArray(body.messages) && body.messages.length
        ? body.messages[body.messages.length - 1]?.text
        : "") ||
      "";

    const contents = Array.isArray(body.messages) && body.messages.length
      ? body.messages.map((m) => ({
          role: m.role === "user" ? "user" : "model",
          parts: [{ text: String(m.text || m.content || "") }],
        }))
      : [{ role: "user", parts: [{ text: String(promptText) }] }];

    const geminiRes = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          systemInstruction: body.system
            ? { parts: [{ text: String(body.system) }] }
            : undefined,
          contents,
          generationConfig: {
            temperature: Number(body.temperature ?? 0.5),
            topP: Number(body.top_p ?? 0.9),
            maxOutputTokens: Number(body.max_tokens ?? 512),
          },
        }),
      }
    );

    const data = await geminiRes.json().catch(() => ({}));
    if (!geminiRes.ok) {
      return res
        .status(geminiRes.status)
        .json({ error: data?.error?.message || "Gemini API xatosi" });
    }

    const reply =
      data?.candidates?.[0]?.content?.parts?.map((p) => p.text || "").join("") || "";

    return res.status(200).json({ reply, text: reply, candidates: data.candidates });
  } catch (err) {
    return res.status(500).json({ error: err?.message || "Server xatosi" });
  }
}
