import { corsPreflight, jsonResponse } from "@/lib/http";
import { getStorageBackendKind } from "@/lib/storage";

export const dynamic = "force-dynamic";

export async function OPTIONS() {
  return corsPreflight();
}

export async function GET() {
  return jsonResponse({
    ok: true,
    service: "licence-key",
    storage: getStorageBackendKind(),
    serverTime: Date.now(),
  });
}
