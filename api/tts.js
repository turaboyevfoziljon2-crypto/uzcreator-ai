import { limited } from "./_limit.js";
// api/tts.js (Vercel Serverless Function)
export default async function handler(req, res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, X-Operator-Key");

  if (req.method === "OPTIONS") return res.status(200).end();
  if (req.method !== "POST") {
    return res.status(405).json({ error: "Method not allowed" });
  }
  if (limited(req, res, "tts", 15)) return;

  const { text = "", voice = "female" } = req.body || {};
  const cleanText = String(text).trim().slice(0, 600);
  if (!cleanText) {
    return res.status(400).json({ error: "Text is required" });
  }

  // Ixtiyoriy: tashqi TTS webhook / endpoint bo'lsa shunga ulanadi
  const ttsEndpoint = process.env.TTS_PROXY_URL;
  if (!ttsEndpoint) {
    return res.status(501).json({
      fallback: "client_tts",
      voice,
      error: "Server TTS_PROXY_URL configured emas; client TTS ishlatiladi",
    });
  }

  try {
    const upstream = await fetch(ttsEndpoint, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(process.env.TTS_PROXY_KEY
          ? { Authorization: `Bearer ${process.env.TTS_PROXY_KEY}` }
          : {}),
      },
      body: JSON.stringify({ text: cleanText, voice }),
    });

    if (!upstream.ok) {
      return res.status(upstream.status).json({ error: "Upstream TTS failed" });
    }

    const contentType = upstream.headers.get("content-type") || "audio/mpeg";
    const buf = Buffer.from(await upstream.arrayBuffer());
    res.setHeader("Content-Type", contentType);
    return res.status(200).send(buf);
  } catch (err) {
    return res.status(502).json({ error: err?.message || "TTS proxy error" });
  }
}
