import { GoogleGenAI } from "@google/genai";

const ai = new GoogleGenAI({});

const MODES = {
  mentor:
    "Muomala: Ustoz/murabbiy. Avval foydalanuvchi savolidagi yashirin maqsad, cheklov va ehtimoliy xatoni qisqa tahlil qil, keyin bosqichma-bosqich o'rgat.",
  concise:
    "Muomala: Qisqa va aniq. Tahlilni 1 gapda yakunla, faqat asosiy javob va eng zarur qadamni ber.",
  deep:
    "Muomala: Chuqur tahliliy. Savolni shartlar, risklar va muqobillar bo'yicha tahlil qil, keyin aniq xulosa ber.",
  friendly:
    "Muomala: Samimiy va qo'llab-quvvatlovchi. Qisqa tahlildan so'ng tushunarli, tabiiy va dalda beruvchi ohangda javob ber."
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

  const requestId = `chat_${Date.now().toString(36)}`;
  const startedAt = Date.now();

  try {
    const { message, history = [], mode = "mentor" } = req.body || {};
    if (!message || typeof message !== "string" || !message.trim()) {
      return res.status(400).json({ ok: false, requestId, error: "Bo'sh savol yuborildi" });
    }

    const modeInstruction = MODES[mode] || MODES.mentor;

    const systemInstruction = [
      "Sen UzCreator AI test proxy'sisan.",
      modeInstruction,
      "Qoida: Javob berishdan oldin foydalanuvchining har bir savolini ichki tahlil qil (niyat, kontekst, noaniqlik, xavfsizlik), lekin uzun 'thinking' chiqarma.",
      "Javobni foydalanuvchi tilida (odatda o'zbek tilida) ber."
    ].join("\n");

    const contents = [
      ...history.slice(-8).map((item) => ({
        role: item.role === "assistant" ? "model" : "user",
        parts: [{ text: String(item.content || "") }]
      })),
      { role: "user", parts: [{ text: message.trim() }] }
    ];

    const response = await ai.models.generateContent({
      model: "gemini-2.5-flash",
      contents,
      config: {
        systemInstruction,
        temperature: mode === "deep" ? 0.4 : 0.7
      }
    });

    return res.status(200).json({
      ok: true,
      requestId,
      mode: MODES[mode] ? mode : "mentor",
      reply: response.text || "",
      latencyMs: Date.now() - startedAt
    });
  } catch (err) {
    return res.status(500).json({
      ok: false,
      requestId,
      error: err?.message || "Chat proxy xatosi",
      latencyMs: Date.now() - startedAt
    });
  }
}
