import { NextResponse } from "next/server";

const BASE_HEADERS = {
  "Cache-Control": "no-store, no-cache, must-revalidate",
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, PUT, PATCH, DELETE, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization",
};

export function jsonResponse<T>(data: T, status = 200): NextResponse<T> {
  return NextResponse.json(data, {
    status,
    headers: BASE_HEADERS,
  });
}

export function corsPreflight(): NextResponse {
  return new NextResponse(null, {
    status: 204,
    headers: BASE_HEADERS,
  });
}

export function extractClientIp(request: Request): string {
  const fwd = request.headers.get("x-forwarded-for");
  if (fwd) {
    return fwd.split(",")[0].trim().slice(0, 64);
  }
  return (request.headers.get("x-real-ip") ?? "unknown").trim().slice(0, 64);
}
