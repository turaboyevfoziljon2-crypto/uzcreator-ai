// api/chat.js (Vercel Node.js Serverless Function)
export default async function handler(req, res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, X-Operator-Key");

  if (req.method === "OPTIONS") return res.status(200).end();
  if (req.method !== "POST") {
    return res.status(405).json({ error: "Method not allowed" });
  }

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    return res.status(500).json({ error: "GEMINI_API_KEY is missing on server" });
  }

  const body = req.body || {};
  const mode = body.mode || "chat";

  // 1) Rasm yaratish rejimi
  if (mode === "image") {
    const rawPrompt = String(body.prompt || body.message || "").trim();
    if (!rawPrompt) {
      return res.status(400).json({ error: "Prompt is required for image mode" });
    }

    const style = String(body.style || "").trim();
    const aspectRatio = body.aspectRatio || "1:1";
    const finalPrompt = style
      ? `${style} style: ${rawPrompt}. High detail, clean composition.`
      : rawPrompt;

    try {
      const imgModel = process.env.GEMINI_IMAGE_MODEL || "gemini-2.5-flash-image";
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(imgModel)}:generateContent?key=${encodeURIComponent(apiKey)}`;

      const upstream = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          contents: [{ parts: [{ text: finalPrompt }] }],
          generationConfig: {
            responseModalities: ["IMAGE", "TEXT"],
            imageConfig: { aspectRatio },
          },
        }),
      });

      const data = await upstream.json().catch(() => ({}));
      if (!upstream.ok) {
        return res.status(upstream.status).json({
          error: data?.error?.message || "Image generation failed",
        });
      }

      const parts = data?.candidates?.[0]?.content?.parts || [];
      const imgPart = parts.find((p) => p?.inlineData?.data);

      if (!imgPart) {
        return res.status(502).json({
          error: "Model did not return an image",
          text: parts.map((p) => p?.text).filter(Boolean).join("\n"),
        });
      }

      const mimeType = imgPart.inlineData.mimeType || "image/png";
      const base64 = imgPart.inlineData.data;

      return res.status(200).json({
        imageBase64: base64,
        mimeType,
        imageUrl: `data:${mimeType};base64,${base64}`,
      });
    } catch (err) {
      return res.status(502).json({ error: err?.message || "Image proxy error" });
    }
  }

  // 2) Chat + rasm tahlili rejimi
  const promptText = String(body.message || body.prompt || "").trim();
  const imageData = body.imageData || "";
  const imageMime = body.imageMime || "image/jpeg";
  const systemPrompt = String(body.system || "").trim();

  if (!promptText && !imageData) {
    return res.status(400).json({ error: "Message or imageData is required" });
  }

  const parts = [];
  if (imageData) {
    const cleanBase64 = String(imageData).replace(/^data:[^;]+;base64,/, "");
    parts.push({
      inlineData: {
        mimeType: imageMime,
        data: cleanBase64,
      },
    });
  }
  if (promptText) {
    parts.push({ text: promptText });
  }

  const contents = [];
  if (Array.isArray(body.history) && body.history.length) {
    for (const item of body.history) {
      if (!item?.content) continue;
      contents.push({
        role: item.role === "assistant" ? "model" : "user",
        parts: [{ text: String(item.content) }],
      });
    }
  }
  contents.push({ role: "user", parts });

  try {
    const chatModel = body.model || process.env.GEMINI_CHAT_MODEL || "gemini-2.5-flash";
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(chatModel)}:generateContent?key=${encodeURIComponent(apiKey)}`;

    const payload = { contents };
    if (systemPrompt) {
      payload.systemInstruction = { parts: [{ text: systemPrompt }] };
    }

    const upstream = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });

    const data = await upstream.json().catch(() => ({}));
    if (!upstream.ok) {
      return res.status(upstream.status).json({
        error: data?.error?.message || "Gemini chat request failed",
      });
    }

    const replyParts = data?.candidates?.[0]?.content?.parts || [];
    const reply = replyParts.map((p) => p?.text).filter(Boolean).join("\n").trim();

    return res.status(200).json({
      reply,
      text: reply,
      model: chatModel,
    });
  } catch (err) {
    return res.status(502).json({ error: err?.message || "Chat proxy error" });
  }
}
