import { ADMIN_COOKIE_NAME } from "@/lib/auth";
import { jsonResponse } from "@/lib/http";

export const dynamic = "force-dynamic";

export async function POST() {
  const res = jsonResponse({ ok: true });
  res.cookies.set(ADMIN_COOKIE_NAME, "", {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 0,
  });
  return res;
}
