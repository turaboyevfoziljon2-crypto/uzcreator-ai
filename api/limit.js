// Har bir IP uchun oddiy so'rov cheklovi (server xotirasida saqlanadi)
const hits = new Map();

export function limited(req, res, name, max, windowMs = 60000) {
  const ip = String(req.headers["x-forwarded-for"] || "unknown").split(",")[0].trim();
  const key = `${name}:${ip}`;
  const now = Date.now();
  const recent = (hits.get(key) || []).filter((t) => now - t < windowMs);

  if (recent.length >= max) {
    const wait = Math.ceil((windowMs - (now - recent[0])) / 1000);
    res.setHeader("Retry-After", String(wait));
    res.status(429).json({ ok: false, error: `Juda ko'p so'rov. ${wait} soniyadan keyin urinib ko'ring.` });
    return true;
  }

  recent.push(now);
  hits.set(key, recent);
  if (hits.size > 5000) hits.clear();
  return false;
}
