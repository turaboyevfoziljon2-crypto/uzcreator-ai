import { GoogleGenAI } from "@google/genai";

const ai = new GoogleGenAI({});

const STYLE_MODES = {
  mentor: "clean educational diagram style, clear focal subject, high readability",
  concise: "minimalist flat vector icon, crisp edges, zero clutter",
  deep: "editorial architectural illustration, rich lighting, realistic textures",
  friendly: "vibrant modern 3D render, soft studio lighting, approachable aesthetic"
};

function setCors(res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type");
}

export default async function handler(req, res) {
  setCors(res);
  if (req.method === "OPTIONS") return res.status(200).end();
  if (req.method !== "POST") {
    return res.status(405).json({ ok: false, error: "Method not allowed" });
  }

  const requestId = `img_${Date.now().toString(36)}`;
  const startedAt = Date.now();

  try {
    const { prompt, mode = "friendly", aspectRatio = "1:1" } = req.body || {};
    if (!prompt || typeof prompt !== "string" || !prompt.trim()) {
      return res.status(400).json({ ok: false, requestId, error: "Prompt kiritilmadi" });
    }

    const activeMode = STYLE_MODES[mode] ? mode : "friendly";

    // 1. Prompt tahlili va boyitish
    const analysis = await ai.models.generateContent({
      model: "gemini-2.5-flash",
      contents: `Quyidagi rasm so'rovini tahlil qil (subyekt, muhit, yorug'lik) va ingliz tilida 1 qatorlik aniq image prompt yoz. Uslub: ${STYLE_MODES[activeMode]}. So'rov: ${prompt.trim()}`
    });

    const refinedPrompt = (analysis.text || prompt).trim();

    // 2. Rasm yaratish
    const imgRes = await ai.models.generateImages({
      model: "imagen-3.0-generate-002",
      prompt: refinedPrompt,
      config: {
        numberOfImages: 1,
        outputMimeType: "image/png",
        aspectRatio
      }
    });

    const base64 = imgRes?.generatedImages?.[0]?.image?.imageBytes;
    if (!base64) {
      return res.status(502).json({ ok: false, requestId, error: "Rasm qaytmadi" });
    }

    return res.status(200).json({
      ok: true,
      requestId,
      mode: activeMode,
      refinedPrompt,
      imageDataUrl: `data:image/png;base64,${base64}`,
      latencyMs: Date.now() - startedAt
    });
  } catch (err) {
    return res.status(500).json({
      ok: false,
      requestId,
      error: err?.message || "Image proxy xatosi",
      latencyMs: Date.now() - startedAt
    });
  }
}
