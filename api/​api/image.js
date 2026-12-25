// api/image.js (Vercel Node.js Serverless Function)
export default async function handler(req, res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, X-Operator-Key");

  if (req.method === "OPTIONS") return res.status(200).end();
  if (req.method !== "POST") {
    return res.status(405).json({ error: "Method not allowed" });
  }

  const { prompt = "", style = "", aspectRatio = "1:1" } = req.body || {};
  const rawPrompt = String(prompt).trim();
  if (!rawPrompt) {
    return res.status(400).json({ error: "Prompt is required" });
  }

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    return res.status(500).json({ error: "GEMINI_API_KEY is missing on server" });
  }

  const finalPrompt = style
    ? `${style} style: ${rawPrompt}. High detail, clean composition.`
    : rawPrompt;

  try {
    // Gemini image-capable model endpoint
    const model = process.env.GEMINI_IMAGE_MODEL || "gemini-2.5-flash-image";
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;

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
