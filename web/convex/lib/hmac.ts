// HMAC-SHA256 signing for Convex <-> n8n, Stripe-style header:
//   X-LendLoop-Signature: t=<unix seconds>,v1=<hex(hmac(secret, `${t}.${rawBody}`))>
// Signing the timestamp together with the body limits replay to the tolerance window;
// idempotency keys handle the rest. Use a DIFFERENT secret for each direction.

const enc = new TextEncoder();

async function key(secret: string, usage: "sign" | "verify") {
  return crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, [usage]);
}

function toHex(buf: ArrayBuffer): string {
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

function fromHex(hex: string): Uint8Array<ArrayBuffer> | null {
  if (!/^[0-9a-f]+$/i.test(hex) || hex.length % 2 !== 0) return null;
  const out = new Uint8Array(hex.length / 2);
  for (let i = 0; i < out.length; i++) out[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  return out;
}

export async function signatureHeader(secret: string, rawBody: string, now = Date.now()): Promise<string> {
  const t = Math.floor(now / 1000).toString();
  const sig = await crypto.subtle.sign("HMAC", await key(secret, "sign"), enc.encode(`${t}.${rawBody}`));
  return `t=${t},v1=${toHex(sig)}`;
}

/** Returns true only if the signature is valid AND the timestamp is within `toleranceSec`. */
export async function verifySignature(
  secret: string,
  header: string | null,
  rawBody: string,
  toleranceSec = 300,
  now = Date.now(),
): Promise<boolean> {
  if (!header) return false;
  const parts = Object.fromEntries(header.split(",").map((p) => p.trim().split("=", 2)));
  const t = Number(parts.t);
  const sig = parts.v1 ? fromHex(parts.v1) : null;
  if (!Number.isFinite(t) || !sig) return false;
  if (Math.abs(now / 1000 - t) > toleranceSec) return false;
  // crypto.subtle.verify does a constant-time comparison for us.
  return crypto.subtle.verify("HMAC", await key(secret, "verify"), sig, enc.encode(`${t}.${rawBody}`));
}
