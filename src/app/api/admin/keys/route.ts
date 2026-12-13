import { requireAdminResponse } from "@/lib/auth";
import { generateLicenseKey, normalizeKey } from "@/lib/crypto";
import { jsonResponse } from "@/lib/http";
import {
  deleteLicense,
  getLicense,
  getStorageBackendKind,
  getUpdatePolicy,
  listLicenses,
  listVerificationLogs,
  saveLicense,
} from "@/lib/storage";
import type { LicenseRecord } from "@/lib/types";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const denied = await requireAdminResponse(request);
  if (denied) return denied;

  try {
    const [keys, logs, updatePolicy] = await Promise.all([
      listLicenses(),
      listVerificationLogs(50),
      getUpdatePolicy(),
    ]);
    const now = Date.now();
    const stats = {
      total: keys.length,
      active: keys.filter((k) => k.status === "active" && (k.expiresAt === null || k.expiresAt > now)).length,
      banned: keys.filter((k) => k.status === "banned").length,
      expired: keys.filter((k) => k.expiresAt !== null && k.expiresAt <= now).length,
      bound: keys.filter((k) => k.hwidList.length > 0).length,
    };
    return jsonResponse({
      ok: true,
      storage: getStorageBackendKind(),
      stats,
      keys,
      logs,
      updatePolicy,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to load admin data";
    return jsonResponse({ ok: false, error: message }, 500);
  }
}

export async function POST(request: Request) {
  const denied = await requireAdminResponse(request);
  if (denied) return denied;

  let body: {
    customKey?: string;
    prefix?: string;
    label?: string;
    durationDays?: number | null;
    maxDevices?: number;
    count?: number;
  };
  try {
    body = await request.json();
  } catch {
    return jsonResponse({ ok: false, error: "Invalid JSON body." }, 400);
  }

  try {
    const count = Math.min(Math.max(Number(body.count) || 1, 1), 50);
    const maxDevices = Math.min(Math.max(Number(body.maxDevices) || 1, 1), 25);
    const durationDays =
      body.durationDays === null || body.durationDays === undefined || Number(body.durationDays) <= 0
        ? null
        : Number(body.durationDays);
    const now = Date.now();
    const expiresAt = durationDays ? now + durationDays * 86_400_000 : null;
    const label = typeof body.label === "string" ? body.label.trim().slice(0, 80) : "";
    const prefix = typeof body.prefix === "string" ? body.prefix : "XROR";

    const created: LicenseRecord[] = [];
    const custom = count === 1 ? normalizeKey(body.customKey) : "";

    if (custom) {
      const exists = await getLicense(custom);
      if (exists) {
        return jsonResponse({ ok: false, error: "This license key already exists." }, 409);
      }
      const record: LicenseRecord = {
        key: custom,
        label,
        status: "active",
        maxDevices,
        hwidList: [],
        expiresAt,
        createdAt: now,
        lastUsedAt: null,
        lastIp: null,
        lastVersion: null,
      };
      await saveLicense(record);
      created.push(record);
    } else {
      for (let i = 0; i < count; i++) {
        let candidate = generateLicenseKey(prefix);
        while (await getLicense(candidate)) {
          candidate = generateLicenseKey(prefix);
        }
        const record: LicenseRecord = {
          key: candidate,
          label,
          status: "active",
          maxDevices,
          hwidList: [],
          expiresAt,
          createdAt: now + i,
          lastUsedAt: null,
          lastIp: null,
          lastVersion: null,
        };
        await saveLicense(record);
        created.push(record);
      }
    }

    return jsonResponse({ ok: true, created }, 201);
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to create license key";
    return jsonResponse({ ok: false, error: message }, 500);
  }
}

export async function PATCH(request: Request) {
  const denied = await requireAdminResponse(request);
  if (denied) return denied;

  let body: {
    key?: string;
    action?: "ban" | "unban" | "reset_hwid" | "extend_days" | "update_meta";
    extendDays?: number;
    label?: string;
    maxDevices?: number;
  };
  try {
    body = await request.json();
  } catch {
    return jsonResponse({ ok: false, error: "Invalid JSON body." }, 400);
  }

  const key = normalizeKey(body.key);
  if (!key) {
    return jsonResponse({ ok: false, error: "License key is required." }, 400);
  }

  try {
    const record = await getLicense(key);
    if (!record) {
      return jsonResponse({ ok: false, error: "License key not found." }, 404);
    }

    switch (body.action) {
      case "ban":
        record.status = "banned";
        break;
      case "unban":
        record.status = "active";
        break;
      case "reset_hwid":
        record.hwidList = [];
        break;
      case "extend_days": {
        const days = Number(body.extendDays);
        if (!Number.isFinite(days) || days <= 0) {
          return jsonResponse({ ok: false, error: "extendDays must be > 0." }, 400);
        }
        const base = record.expiresAt && record.expiresAt > Date.now() ? record.expiresAt : Date.now();
        record.expiresAt = base + days * 86_400_000;
        break;
      }
      case "update_meta":
        if (typeof body.label === "string") {
          record.label = body.label.trim().slice(0, 80);
        }
        if (typeof body.maxDevices === "number" && body.maxDevices >= 1 && body.maxDevices <= 25) {
          record.maxDevices = Math.floor(body.maxDevices);
        }
        break;
      default:
        return jsonResponse({ ok: false, error: "Unsupported action." }, 400);
    }

    await saveLicense(record);
    return jsonResponse({ ok: true, key: record });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to update license key";
    return jsonResponse({ ok: false, error: message }, 500);
  }
}

export async function DELETE(request: Request) {
  const denied = await requireAdminResponse(request);
  if (denied) return denied;

  const url = new URL(request.url);
  const key = normalizeKey(url.searchParams.get("key"));
  if (!key) {
    return jsonResponse({ ok: false, error: "Query param ?key=... is required." }, 400);
  }

  try {
    const deleted = await deleteLicense(key);
    if (!deleted) {
      return jsonResponse({ ok: false, error: "License key not found." }, 404);
    }
    return jsonResponse({ ok: true, deletedKey: key });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to delete license key";
    return jsonResponse({ ok: false, error: message }, 500);
  }
}
