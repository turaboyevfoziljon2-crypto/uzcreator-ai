import { GoogleGenAI } from "@google/genai";

const ai = new GoogleGenAI({});

const STYLE_MODES = {
  mentor: "clean educational diagram style, clear focal subject, high readability",
  concise: "minimalist flat vector icon, crisp edges, zero clutter",
  deep: "editorial architectural illustration, rich lighting, realistic textures",
  friendly: "vibrant modern 3D render, soft studio lighting, approachable aesthetic"
};

const IMAGE_FALLBACKS = [
  "imagen-3.0-generate-002",
  "imagen-4.0-generate-001"
];

const ALLOWED_RATIOS = new Set(["1:1", "16:9", "9:16", "4:3", "3:4"]);

function setCors(res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "POST, OPTIONS");
  res.setHeader(
    "Access-Control-Allow-Headers",
    "Content-Type, Authorization, X-Operator-Token, X-Operator-Key, X-Requested-With"
  );
  res.setHeader("Access-Control-Max-Age", "86400");
}

function parseBody(rawBody) {
  if (!rawBody) return {};
  if (typeof rawBody === "string") {
    try {
      return JSON.parse(rawBody);
    } catch {
      return {};
    }
  }
  return rawBody;
}

export default async function handler(req, res) {
  setCors(res);
  if (req.method === "OPTIONS") return res.status(204).end();
  if (req.method !== "POST") {
    return res.status(405).json({ ok: false, error: "Method not allowed" });
  }

  const requestId = `img_${Date.now().toString(36)}`;
  const startedAt = Date.now();

  try {
    const body = parseBody(req.body);
    const {
      prompt,
      mode = "friendly",
      aspectRatio = "1:1",
      imageModel
    } = body;

    if (!prompt || typeof prompt !== "string" || !prompt.trim()) {
      return res.status(400).json({ ok: false, requestId, error: "Prompt kiritilmadi" });
    }

    const activeMode = STYLE_MODES[mode] ? mode : "friendly";
    const safeRatio = ALLOWED_RATIOS.has(aspectRatio) ? aspectRatio : "1:1";

    const analysis = await ai.models.generateContent({
      model: "gemini-2.5-flash",
      contents: `Quyidagi rasm so'rovini tahlil qil (subyekt, muhit, yorug'lik) va ingliz tilida 1 qatorlik aniq image prompt yoz. Uslub: ${STYLE_MODES[activeMode]}. So'rov: ${prompt.trim()}`
    });

    const refinedPrompt = (analysis.text || prompt).trim();
    const candidates = [
      ...(typeof imageModel === "string" && imageModel.trim()
        ? [imageModel.trim()]
        : []),
      ...IMAGE_FALLBACKS
    ];

    let base64 = null;
    let usedImageModel = null;
    let lastError = null;

    for (const candidate of [...new Set(candidates)]) {
      try {
        const imgRes = await ai.models.generateImages({
          model: candidate,
          prompt: refinedPrompt,
          config: {
            numberOfImages: 1,
            outputMimeType: "image/png",
            aspectRatio: safeRatio
          }
        });
        const bytes = imgRes?.generatedImages?.[0]?.image?.imageBytes;
        if (bytes) {
          base64 = bytes;
          usedImageModel = candidate;
          break;
        }
      } catch (err) {
        lastError = err;
      }
    }

    if (!base64) {
      throw lastError || new Error("Rasm qaytmadi");
    }

    return res.status(200).json({
      ok: true,
      requestId,
      mode: activeMode,
      imageModel: usedImageModel,
      refinedPrompt,
      imageDataUrl: `data:image/png;base64,${base64}`,
      latencyMs: Date.now() - startedAt
    });
  } catch (err) {
    return res.status(500).json({
      ok: false,
      requestId,
      stage: "image_proxy",
      error: err?.message || "Image proxy xatosi",
      latencyMs: Date.now() - startedAt
    });
  }
}
