import crypto from "node:crypto";

const KEY_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

/**
 * Generates a readable license key like `XROR-A7F2-9K3M-4P8Q`.
 */
export function generateLicenseKey(prefix = "XROR", groups = 3, groupLen = 4): string {
  const cleanPrefix = prefix
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, "")
    .slice(0, 8) || "XROR";
  const parts: string[] = [cleanPrefix];
  for (let g = 0; g < groups; g++) {
    const bytes = crypto.randomBytes(groupLen);
    let seg = "";
    for (let i = 0; i < groupLen; i++) {
      seg += KEY_ALPHABET[bytes[i] % KEY_ALPHABET.length];
    }
    parts.push(seg);
  }
  return parts.join("-");
}

/**
 * Constant-time string comparison using SHA-256 digests so lengths never leak.
 */
export function safeEqual(a: string, b: string): boolean {
  const da = crypto.createHash("sha256").update(a, "utf8").digest();
  const db = crypto.createHash("sha256").update(b, "utf8").digest();
  return crypto.timingSafeEqual(da, db);
}

export function hmacSha256Hex(secret: string, payload: string): string {
  return crypto.createHmac("sha256", secret).update(payload, "utf8").digest("hex");
}

/**
 * Compares two dot-separated version strings (e.g. "1.2.0" vs "1.10.0").
 * Returns -1 if a < b, 0 if equal, 1 if a > b.
 */
export function compareVersions(a: string, b: string): number {
  const pa = a
    .trim()
    .split(".")
    .map((n) => parseInt(n.replace(/[^0-9]/g, ""), 10) || 0);
  const pb = b
    .trim()
    .split(".")
    .map((n) => parseInt(n.replace(/[^0-9]/g, ""), 10) || 0);
  const len = Math.max(pa.length, pb.length);
  for (let i = 0; i < len; i++) {
    const va = pa[i] ?? 0;
    const vb = pb[i] ?? 0;
    if (va < vb) return -1;
    if (va > vb) return 1;
  }
  return 0;
}

export function normalizeHwid(raw: unknown): string {
  if (typeof raw !== "string") return "";
  return raw.trim().slice(0, 128);
}

export function normalizeKey(raw: unknown): string {
  if (typeof raw !== "string") return "";
  return raw.trim().toUpperCase().slice(0, 64);
}
