import { GoogleGenAI } from "@google/genai";

const ai = new GoogleGenAI({});

const MODES = {
  mentor:
    "Muomala: Ustoz/murabbiy. Avval savoldagi maqsad, cheklov va ehtimoliy xatoni qisqa tahlil qil, keyin bosqichma-bosqich o'rgat.",
  concise:
    "Muomala: Qisqa va aniq. Tahlilni 1 gapda yakunla, faqat asosiy javob va eng zarur qadamni ber.",
  deep:
    "Muomala: Chuqur tahliliy. Savolni shartlar, risklar va muqobillar bo'yicha tahlil qil, keyin aniq xulosa ber.",
  friendly:
    "Muomala: Samimiy va qo'llab-quvvatlovchi. Qisqa tahlildan so'ng tushunarli, tabiiy va dalda beruvchi ohangda javob ber."
};

const CHAT_FALLBACKS = [
  "gemini-2.5-flash",
  "gemini-2.5-flash-lite",
  "gemini-2.0-flash"
];

function setCors(res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "POST, OPTIONS");
  res.setHeader(
    "Access-Control-Allow-Headers",
    "Content-Type, Authorization, X-Operator-Token, X-Operator-Key, X-Requested-With"
  );
  res.setHeader("Access-Control-Max-Age", "86400");
}

function normalizeLimit(raw) {
  const n = Number(raw);
  if (!Number.isFinite(n) || n <= 0) return 100000;
  return Math.min(Math.floor(n), 100000);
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

  const requestId = `chat_${Date.now().toString(36)}`;
  const startedAt = Date.now();

  try {
    const body = parseBody(req.body);
    const {
      message,
      history = [],
      mode = "mentor",
      model: requestedModel,
      dailyLimit
    } = body;

    if (!message || typeof message !== "string" || !message.trim()) {
      return res.status(400).json({ ok: false, requestId, error: "Bo'sh savol yuborildi" });
    }

    const activeMode = MODES[mode] ? mode : "mentor";
    const normalizedLimit = normalizeLimit(dailyLimit);

    const systemInstruction = [
      "Sen UzCreator AI proxy'sisan.",
      MODES[activeMode],
      "Qoida: Javob berishdan oldin foydalanuvchining har bir savolini ichki tahlil qil (niyat, kontekst, noaniqlik, xavfsizlik), lekin uzun 'thinking' chiqarma.",
      "Javobni foydalanuvchi tilida (odatda o'zbek tilida) ber."
    ].join("\n");

    const contents = [
      ...(Array.isArray(history) ? history.slice(-8) : []).map((item) => ({
        role: item?.role === "assistant" ? "model" : "user",
        parts: [{ text: String(item?.content || "") }]
      })),
      { role: "user", parts: [{ text: message.trim() }] }
    ];

    const candidates = [
      ...(typeof requestedModel === "string" && requestedModel.trim()
        ? [requestedModel.trim()]
        : []),
      ...CHAT_FALLBACKS
    ];

    let response = null;
    let usedModel = null;
    let lastError = null;

    for (const candidate of [...new Set(candidates)]) {
      try {
        response = await ai.models.generateContent({
          model: candidate,
          contents,
          config: {
            systemInstruction,
            temperature: activeMode === "deep" ? 0.4 : 0.7
          }
        });
        usedModel = candidate;
        break;
      } catch (err) {
        lastError = err;
      }
    }

    if (!response) {
      throw lastError || new Error("Barcha chat modellari javob bermadi");
    }

    return res.status(200).json({
      ok: true,
      requestId,
      mode: activeMode,
      model: usedModel,
      dailyLimit: normalizedLimit,
      reply: response.text || "",
      latencyMs: Date.now() - startedAt
    });
  } catch (err) {
    return res.status(500).json({
      ok: false,
      requestId,
      stage: "upstream_or_proxy",
      error: err?.message || "Chat proxy xatosi",
      latencyMs: Date.now() - startedAt
    });
  }
}
