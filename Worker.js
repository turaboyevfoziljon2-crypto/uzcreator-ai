const ALLOWED = [
  "https://turaboyevfoziljon2-crypto.github.io",
  "https://uzcreator-ai.vercel.app"
];

export default {
  async fetch(request, env) {
    const origin = request.headers.get("Origin") || "";
    const headers = {
      "Access-Control-Allow-Origin": ALLOWED.includes(origin) ? origin : ALLOWED[0],
      "Access-Control-Allow-Methods": "POST, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type",
      "Content-Type": "application/json"
    };
    const reply = (data, status = 200) => new Response(JSON.stringify(data), { status, headers });

    if (request.method === "OPTIONS") return new Response(null, { headers });
    if (request.method !== "POST") return reply({ error: "Ishlayapti. Rasm uchun POST yuboring." }, 405);
    if (!ALLOWED.includes(origin)) return reply({ error: "Ruxsat yo'q" }, 403);
    if (!env.AI) return reply({ error: "AI binding qo'shilmagan" }, 500);

    const body = await request.json().catch(() => null);
    const prompt = String(body?.prompt || "").trim().slice(0, 2000);
    if (!prompt) return reply({ error: "Prompt kiritilmadi" }, 400);

    try {
      const out = await env.AI.run("@cf/black-forest-labs/flux-1-schnell", { prompt, steps: 4 });
      return reply({ imageDataUrl: `data:image/jpeg;base64,${out.image}` });
    } catch (err) {
      return reply({ error: err?.message || "Rasm yaratilmadi" }, 500);
    }
  }
};
