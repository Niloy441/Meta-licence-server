import { compareVersions, hmacSha256Hex, normalizeHwid, normalizeKey } from "@/lib/crypto";
import { corsPreflight, extractClientIp, jsonResponse } from "@/lib/http";
import { appendVerificationLog, getLicense, getUpdatePolicy, saveLicense } from "@/lib/storage";
import type { VerifyRequestBody } from "@/lib/types";

export const dynamic = "force-dynamic";

export async function OPTIONS() {
  return corsPreflight();
}

function buildSignature(payload: {
  valid: boolean;
  key: string;
  hwid: string;
  serverTime: number;
  expiresAt: number | null;
}): string | null {
  const secret = process.env.API_SIGNING_SECRET?.trim();
  if (!secret) return null;
  const raw = `${payload.valid ? "1" : "0"}|${payload.key}|${payload.hwid}|${payload.serverTime}|${payload.expiresAt ?? 0}`;
  return hmacSha256Hex(secret, raw);
}

export async function POST(request: Request) {
  const ip = extractClientIp(request);
  const serverTime = Date.now();

  let body: VerifyRequestBody;
  try {
    body = (await request.json()) as VerifyRequestBody;
  } catch {
    return jsonResponse({ ok: false, code: "INVALID_JSON", error: "Invalid JSON body" }, 400);
  }

  const key = normalizeKey(body.key);
  const hwid = normalizeHwid(body.hwid);
  const appVersion = typeof body.appVersion === "string" ? body.appVersion.trim().slice(0, 32) : "";

  if (!key || !hwid) {
    return jsonResponse(
      { ok: false, code: "MISSING_FIELDS", error: "Both key and hwid are required." },
      400
    );
  }

  try {
    const policy = await getUpdatePolicy();
    const versionOutdated =
      Boolean(appVersion) && compareVersions(appVersion, policy.minSupportedVersion) < 0;

    if (policy.forceUpdate || versionOutdated) {
      await appendVerificationLog({
        key,
        hwid,
        ip,
        appVersion: appVersion || "-",
        allowed: false,
        code: "FORCE_UPDATE",
      });
      return jsonResponse(
        {
          ok: false,
          code: "FORCE_UPDATE",
          error: policy.message || "Update required",
          update: policy,
          serverTime,
        },
        426
      );
    }

    const record = await getLicense(key);
    if (!record) {
      await appendVerificationLog({
        key,
        hwid,
        ip,
        appVersion: appVersion || "-",
        allowed: false,
        code: "KEY_NOT_FOUND",
      });
      return jsonResponse({ ok: false, code: "KEY_NOT_FOUND", error: "Invalid license key." }, 403);
    }

    if (record.status === "banned") {
      await appendVerificationLog({
        key,
        hwid,
        ip,
        appVersion: appVersion || "-",
        allowed: false,
        code: "KEY_BANNED",
      });
      return jsonResponse(
        { ok: false, code: "KEY_BANNED", error: "This license key has been suspended." },
        403
      );
    }

    if (record.expiresAt !== null && serverTime > record.expiresAt) {
      await appendVerificationLog({
        key,
        hwid,
        ip,
        appVersion: appVersion || "-",
        allowed: false,
        code: "KEY_EXPIRED",
      });
      return jsonResponse(
        {
          ok: false,
          code: "KEY_EXPIRED",
          error: "This license key has expired.",
          expiresAt: record.expiresAt,
        },
        403
      );
    }

    const alreadyBound = record.hwidList.includes(hwid);
    if (!alreadyBound) {
      if (record.hwidList.length >= record.maxDevices) {
        await appendVerificationLog({
          key,
          hwid,
          ip,
          appVersion: appVersion || "-",
          allowed: false,
          code: "HWID_MISMATCH",
        });
        return jsonResponse(
          {
            ok: false,
            code: "HWID_MISMATCH",
            error: "License key is already bound to another device.",
          },
          403
        );
      }
      record.hwidList.push(hwid);
    }

    record.lastUsedAt = serverTime;
    record.lastIp = ip;
    record.lastVersion = appVersion || record.lastVersion;
    await saveLicense(record);

    await appendVerificationLog({
      key,
      hwid,
      ip,
      appVersion: appVersion || "-",
      allowed: true,
      code: "UNLOCKED",
    });

    const signature = buildSignature({
      valid: true,
      key: record.key,
      hwid,
      serverTime,
      expiresAt: record.expiresAt,
    });

    return jsonResponse({
      ok: true,
      code: "UNLOCKED",
      status: "unlocked",
      label: record.label,
      expiresAt: record.expiresAt,
      boundDevices: record.hwidList.length,
      maxDevices: record.maxDevices,
      serverTime,
      signature,
      update: policy,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Verification server error";
    return jsonResponse({ ok: false, code: "SERVER_ERROR", error: message }, 500);
  }
}
