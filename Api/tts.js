// api/tts.js (Vercel Node.js Serverless Function)
const VOICE_MAP = {
  child: process.env.TTS_VOICE_CHILD || process.env.TTS_VOICE_FEMALE || "",
  male: process.env.TTS_VOICE_MALE || "",
  female: process.env.TTS_VOICE_FEMALE || "",
};

export default async function handler(req, res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, X-Operator-Key");

  if (req.method === "OPTIONS") return res.status(200).end();
  if (req.method !== "POST") {
    return res.status(405).json({ error: "Method not allowed" });
  }

  const { text = "", voice = "female" } = req.body || {};
  const cleanText = String(text).trim().slice(0, 600);
  if (!cleanText) {
    return res.status(400).json({ error: "Text is required" });
  }

  const apiKey = process.env.TTS_API_KEY;
  const voiceId = VOICE_MAP[voice] || VOICE_MAP.female;

  // API kalit hali sozlanmagan bo‘lsa, aniq xato qaytaradi (index.html toast chiqaradi)
  if (!apiKey || !voiceId) {
    return res.status(501).json({
      error: "TTS provider not configured on server (set TTS_API_KEY and TTS_VOICE_*)",
    });
  }

  try {
    const upstream = await fetch(
      `https://api.elevenlabs.io/v1/text-to-speech/${encodeURIComponent(voiceId)}`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "xi-api-key": apiKey,
        },
        body: JSON.stringify({
          text: cleanText,
          model_id: process.env.TTS_MODEL_ID || "eleven_multilingual_v2",
        }),
      }
    );

    if (!upstream.ok) {
      const errText = await upstream.text().catch(() => "TTS upstream error");
      return res.status(upstream.status).json({ error: errText });
    }

    const arrayBuf = await upstream.arrayBuffer();
    res.setHeader("Content-Type", "audio/mpeg");
    res.setHeader("Cache-Control", "no-store");
    return res.status(200).send(Buffer.from(arrayBuf));
  } catch (err) {
    return res.status(502).json({ error: err?.message || "TTS proxy failed" });
  }
}
