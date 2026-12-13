import { cookies } from "next/headers";
import { hmacSha256Hex, safeEqual } from "./crypto";
import { jsonResponse } from "./http";

export const ADMIN_COOKIE_NAME = "lk_admin_session";
const SESSION_TTL_MS = 1000 * 60 * 60 * 24 * 7; // 7 days

export function getAdminPassword(): string {
  return process.env.ADMIN_PASSWORD || "";
}

function getSessionSecret(): string {
  const explicit = process.env.SESSION_SECRET;
  if (explicit && explicit.length >= 16) return explicit;
  const adminPw = getAdminPassword();
  return `lk-session::${adminPw || "dev-local-fallback-secret"}`;
}

export function isAdminConfigured(): boolean {
  return getAdminPassword().length >= 6 || process.env.NODE_ENV !== "production";
}

export function verifyAdminPassword(candidate: string): boolean {
  const expected = getAdminPassword();
  if (!expected) {
    // Allow local dev testing only when NODE_ENV !== 'production'
    return process.env.NODE_ENV !== "production" && candidate === "admin123";
  }
  return safeEqual(candidate, expected);
}

export function createSessionToken(): string {
  const exp = Date.now() + SESSION_TTL_MS;
  const payload = `admin.${exp}`;
  const sig = hmacSha256Hex(getSessionSecret(), payload);
  return `${payload}.${sig}`;
}

export function verifySessionToken(token: string | undefined): boolean {
  if (!token) return false;
  const parts = token.split(".");
  if (parts.length !== 3) return false;
  const [role, expStr, sig] = parts;
  if (role !== "admin") return false;
  const exp = Number(expStr);
  if (!Number.isFinite(exp) || Date.now() > exp) return false;
  const expectedSig = hmacSha256Hex(getSessionSecret(), `${role}.${expStr}`);
  return safeEqual(sig, expectedSig);
}

export async function isAuthenticatedAdmin(request?: Request): Promise<boolean> {
  if (request) {
    const authHeader = request.headers.get("authorization");
    if (authHeader && authHeader.startsWith("Bearer ")) {
      const token = authHeader.slice(7).trim();
      if (verifyAdminPassword(token)) return true;
    }
  }
  const cookieStore = await cookies();
  const sessionCookie = cookieStore.get(ADMIN_COOKIE_NAME)?.value;
  return verifySessionToken(sessionCookie);
}

export async function requireAdminResponse(request: Request) {
  if (!isAdminConfigured()) {
    return jsonResponse(
      { ok: false, error: "Server ADMIN_PASSWORD is not configured (min 6 chars)." },
      500
    );
  }
  const authed = await isAuthenticatedAdmin(request);
  if (!authed) {
    return jsonResponse({ ok: false, error: "Unauthorized" }, 401);
  }
  return null;
}
