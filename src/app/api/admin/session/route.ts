import { isAdminConfigured, isAuthenticatedAdmin } from "@/lib/auth";
import { jsonResponse } from "@/lib/http";
import { getStorageBackendKind } from "@/lib/storage";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const authenticated = await isAuthenticatedAdmin(request);
  return jsonResponse({
    ok: true,
    authenticated,
    adminConfigured: isAdminConfigured(),
    storage: getStorageBackendKind(),
  });
}
