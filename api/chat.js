// api/chat.js (Vercel Node.js Serverless Function)
function parseDataUrl(imageData, fallbackMime) {
  if (!imageData || typeof imageData !== "string") return null;

  const match = imageData.match(/^data:([^;]+);base64,(.+)$/);
  if (match) {
    return { mimeType: match[1], data: match[2] };
  }

  // Fallback if raw base64 was sent
  return {
    mimeType: fallbackMime || "image/jpeg",
    data: imageData.trim(),
  };
}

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
    return res.status(500).json({ error: "GEMINI_API_KEY is not configured" });
  }

  const {
    model = "gemini-2.5-flash-lite",
    system = "",
    temperature = 0.5,
    top_p = 0.9,
    max_tokens = 512,
    imageData = "",
    imageMime = "",
    messages = [],
  } = req.body || {};

  const parsedImage = parseDataUrl(imageData, imageMime);

  // Convert client messages to Gemini contents format
  const contents = (Array.isArray(messages) ? messages : []).map((m) => ({
    role: m.role === "user" ? "user" : "model",
    parts: m.text ? [{ text: String(m.text) }] : [],
  }));

  if (parsedImage?.data) {
    const imagePart = {
      inlineData: {
        mimeType: parsedImage.mimeType,
        data: parsedImage.data,
      },
    };

    // Attach to the last user message, or create one if missing
    let attached = false;
    for (let i = contents.length - 1; i >= 0; i--) {
      if (contents[i].role === "user") {
        contents[i].parts.unshift(imagePart);
        attached = true;
        break;
      }
    }
    if (!attached) {
      contents.push({ role: "user", parts: [imagePart] });
    }
  }

  if (!contents.length) {
    return res.status(400).json({ error: "No messages or image provided" });
  }

  const geminiBody = {
    contents,
    generationConfig: {
      temperature: Number(temperature) || 0.5,
      topP: Number(top_p) || 0.9,
      maxOutputTokens: Number(max_tokens) || 512,
    },
  };

  if (system) {
    geminiBody.systemInstruction = {
      parts: [{ text: String(system) }],
    };
  }

  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
    model
  )}:generateContent?key=${encodeURIComponent(apiKey)}`;

  try {
    const upstream = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(geminiBody),
    });

    const data = await upstream.json().catch(() => ({}));
    if (!upstream.ok) {
      return res.status(upstream.status).json({
        error: data?.error?.message || "Gemini upstream error",
      });
    }

    const text = (data?.candidates || [])
      .flatMap((c) => (c?.content?.parts || []).map((p) => p.text || ""))
      .join("");

    return res.status(200).json({ text, candidates: data.candidates });
  } catch (err) {
    return res.status(502).json({ error: err?.message || "Proxy request failed" });
  }
}
