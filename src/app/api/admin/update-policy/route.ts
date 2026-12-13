import { requireAdminResponse } from "@/lib/auth";
import { jsonResponse } from "@/lib/http";
import { getUpdatePolicy, saveUpdatePolicy } from "@/lib/storage";

export const dynamic = "force-dynamic";

export async function PUT(request: Request) {
  const denied = await requireAdminResponse(request);
  if (denied) return denied;

  let body: {
    latestVersion?: string;
    minSupportedVersion?: string;
    forceUpdate?: boolean;
    updateUrl?: string;
    telegramUrl?: string;
    message?: string;
  };
  try {
    body = await request.json();
  } catch {
    return jsonResponse({ ok: false, error: "Invalid JSON body." }, 400);
  }

  try {
    const current = await getUpdatePolicy();
    const updated = {
      latestVersion:
        typeof body.latestVersion === "string" && body.latestVersion.trim()
          ? body.latestVersion.trim().slice(0, 32)
          : current.latestVersion,
      minSupportedVersion:
        typeof body.minSupportedVersion === "string" && body.minSupportedVersion.trim()
          ? body.minSupportedVersion.trim().slice(0, 32)
          : current.minSupportedVersion,
      forceUpdate:
        typeof body.forceUpdate === "boolean" ? body.forceUpdate : current.forceUpdate,
      updateUrl:
        typeof body.updateUrl === "string" ? body.updateUrl.trim().slice(0, 256) : current.updateUrl,
      telegramUrl:
        typeof body.telegramUrl === "string"
          ? body.telegramUrl.trim().slice(0, 256)
          : current.telegramUrl,
      message:
        typeof body.message === "string" ? body.message.trim().slice(0, 300) : current.message,
      updatedAt: Date.now(),
    };
    await saveUpdatePolicy(updated);
    return jsonResponse({ ok: true, updatePolicy: updated });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to save update policy";
    return jsonResponse({ ok: false, error: message }, 500);
  }
}
