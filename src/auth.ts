const encoder = new TextEncoder();

async function hmac(key: BufferSource, data: string) {
  const k = await crypto.subtle.importKey("raw", key, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return new Uint8Array(await crypto.subtle.sign("HMAC", k, encoder.encode(data)));
}
const hex = (bytes: Uint8Array) => [...bytes].map((b) => b.toString(16).padStart(2, "0")).join("");

export async function sign(params: URLSearchParams, token: string) {
  const lines = [...params].filter(([k]) => k !== "hash").map(([k, v]) => `${k}=${v}`).sort().join("\n");
  return hex(await hmac(await hmac(encoder.encode("WebAppData"), token), lines));
}

export interface AppUser { id: number; language_code?: string }

/** Checks the signature Telegram puts on Mini App launch data. Null when it is forged or older than a day. */
export async function verify(initData: string, token: string, now: number): Promise<AppUser | null> {
  const params = new URLSearchParams(initData);
  const given = params.get("hash") ?? "";
  const expected = await sign(params, token);
  let diff = given.length ^ expected.length;
  for (let i = 0; i < expected.length; i++) diff |= expected.charCodeAt(i) ^ (given.charCodeAt(i) || 0);
  if (diff) return null;
  if (now - Number(params.get("auth_date")) * 1000 > 86_400_000) return null;
  try {
    const user = JSON.parse(params.get("user") ?? "");
    return Number.isSafeInteger(user?.id) ? user : null;
  } catch { return null; }
}
