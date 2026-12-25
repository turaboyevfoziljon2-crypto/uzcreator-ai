async function callProxyChat(payload, signal) {
  const op = isOperator();
  const headers = { "Content-Type": "application/json" };
  if (op && vault.operatorToken) {
    headers["X-Operator-Key"] = vault.operatorToken;
  }

  const bodyObj = {
    ...payload,
    operatorPerimeter: op ? OPERATOR_PERIMETER : null,
  };

  try {
    const res = await fetch(`${PROXY_BASE}/api/chat`, {
      method: "POST",
      signal,
      headers,
      body: JSON.stringify(bodyObj),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(data?.error?.message || data?.error || `HTTP ${res.status}`);
    }
    return data;
  } catch (err) {
    if (err?.name === "AbortError") throw err;
    // Preflight/header bloklansa, minimal header bilan 1 marta qayta urinish
    if (headers["X-Operator-Key"]) {
      const res2 = await fetch(`${PROXY_BASE}/api/chat`, {
        method: "POST",
        signal,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...bodyObj, operatorToken: vault.operatorToken }),
      });
      const data2 = await res2.json().catch(() => ({}));
      if (!res2.ok) {
        throw new Error(data2?.error?.message || data2?.error || `HTTP ${res2.status}`);
      }
      return data2;
    }
    throw new Error("Tarmoq yoki CORS xatosi (Failed to fetch)");
  }
}
