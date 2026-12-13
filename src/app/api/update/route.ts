import { corsPreflight, jsonResponse } from "@/lib/http";
import { getUpdatePolicy } from "@/lib/storage";

export const dynamic = "force-dynamic";

export async function OPTIONS() {
  return corsPreflight();
}

export async function GET() {
  try {
    const policy = await getUpdatePolicy();
    return jsonResponse({
      ok: true,
      ...policy,
      serverTime: Date.now(),
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to load update policy";
    return jsonResponse({ ok: false, error: message }, 500);
  }
}
