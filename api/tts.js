import { MsEdgeTTS, OUTPUT_FORMAT } from "msedge-tts";
import { limited } from "./_limit.js";

export default async function handler(req, res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type");

  if (req.method === "OPTIONS") return res.status(200).end();
  if (req.method !== "POST") return res.status(405).json({ error: "Method not allowed" });
  if (limited(req, res, "tts", 15)) return;

  const { text = "", voice = "female" } = req.body || {};
  // Matn SSML ichiga qo'yiladi, shuning uchun maxsus belgilar tozalanadi
  const clean = String(text).replace(/[<>&]/g, " ").trim().slice(0, 3000);
  if (!clean) return res.status(400).json({ error: "Text is required" });

  const isMale = /^(male|erkak)/i.test(String(voice));
  const name = isMale ? "uz-UZ-SardorNeural" : "uz-UZ-MadinaNeural";

  try {
    const tts = new MsEdgeTTS();
    await tts.setMetadata(name, OUTPUT_FORMAT.AUDIO_24KHZ_48KBITRATE_MONO_MP3);
    const { audioStream } = tts.toStream(clean);
    const chunks = [];
    for await (const chunk of audioStream) chunks.push(chunk);
    if (!chunks.length) throw new Error("Audio bo'sh qaytdi");
    res.setHeader("Content-Type", "audio/mpeg");
    return res.status(200).send(Buffer.concat(chunks));
  } catch (err) {
    return res.status(502).json({ error: err?.message || "Edge TTS xatosi" });
  }
}
