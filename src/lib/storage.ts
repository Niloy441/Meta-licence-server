import crypto from "node:crypto";
import type { LicenseRecord, StorageBackendKind, UpdatePolicy, VerificationLog } from "./types";

const KEY_PREFIX = "lk:item:";
const KEY_INDEX = "lk:index";
const UPDATE_POLICY_KEY = "lk:update_policy";
const LOGS_KEY = "lk:logs";
const MAX_LOGS = 100;

const DEFAULT_UPDATE_POLICY: UpdatePolicy = {
  latestVersion: "1.0.0",
  minSupportedVersion: "1.0.0",
  forceUpdate: false,
  updateUrl: "https://t.me/thexror_finance",
  telegramUrl: "https://t.me/thexror_finance",
  message: "A new version is available. Please update to continue.",
  updatedAt: Date.now(),
};

interface RedisConfig {
  kind: "upstash" | "kv";
  url: string;
  token: string;
}

function resolveRedisConfig(): RedisConfig | null {
  const upstashUrl = process.env.UPSTASH_REDIS_REST_URL?.trim();
  const upstashToken = process.env.UPSTASH_REDIS_REST_TOKEN?.trim();
  if (upstashUrl && upstashToken) {
    return { kind: "upstash", url: upstashUrl.replace(/\/+$/, ""), token: upstashToken };
  }
  const kvUrl = process.env.KV_REST_API_URL?.trim();
  const kvToken = process.env.KV_REST_API_TOKEN?.trim();
  if (kvUrl && kvToken) {
    return { kind: "kv", url: kvUrl.replace(/\/+$/, ""), token: kvToken };
  }
  return null;
}

export function getStorageBackendKind(): StorageBackendKind {
  return resolveRedisConfig()?.kind ?? "memory";
}

// In-memory store preserved across hot-reloads during local development
const globalStore = globalThis as unknown as {
  __lkMemoryStore?: {
    keys: Map<string, LicenseRecord>;
    policy: UpdatePolicy;
    logs: VerificationLog[];
  };
};

function getMemoryStore() {
  if (!globalStore.__lkMemoryStore) {
    globalStore.__lkMemoryStore = {
      keys: new Map<string, LicenseRecord>(),
      policy: { ...DEFAULT_UPDATE_POLICY },
      logs: [],
    };
  }
  return globalStore.__lkMemoryStore;
}

async function redisCommand<T = unknown>(cfg: RedisConfig, args: (string | number)[]): Promise<T> {
  const res = await fetch(cfg.url, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${cfg.token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(args),
    cache: "no-store",
  });
  if (!res.ok) {
    const text = await res.text();
    throw new Error(`Redis REST error ${res.status}: ${text}`);
  }
  const data = (await res.json()) as { result: T; error?: string };
  if (data.error) {
    throw new Error(`Redis error: ${data.error}`);
  }
  return data.result;
}

async function redisPipeline(cfg: RedisConfig, commands: (string | number)[][]): Promise<unknown[]> {
  const res = await fetch(`${cfg.url}/pipeline`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${cfg.token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(commands),
    cache: "no-store",
  });
  if (!res.ok) {
    const text = await res.text();
    throw new Error(`Redis pipeline error ${res.status}: ${text}`);
  }
  const results = (await res.json()) as Array<{ result: unknown; error?: string }>;
  return results.map((r) => {
    if (r.error) throw new Error(`Redis pipeline item error: ${r.error}`);
    return r.result;
  });
}

function assertStorageAvailable(): RedisConfig | null {
  const cfg = resolveRedisConfig();
  if (!cfg && process.env.NODE_ENV === "production") {
    throw new Error(
      "Upstash Redis / Vercel KV env vars (UPSTASH_REDIS_REST_URL + UPSTASH_REDIS_REST_TOKEN) are required in production."
    );
  }
  return cfg;
}

export async function getLicense(key: string): Promise<LicenseRecord | null> {
  const cfg = assertStorageAvailable();
  if (!cfg) {
    return getMemoryStore().keys.get(key) ?? null;
  }
  const raw = await redisCommand<string | null>(cfg, ["GET", `${KEY_PREFIX}${key}`]);
  if (!raw) return null;
  return JSON.parse(raw) as LicenseRecord;
}

export async function saveLicense(record: LicenseRecord): Promise<void> {
  const cfg = assertStorageAvailable();
  if (!cfg) {
    getMemoryStore().keys.set(record.key, record);
    return;
  }
  await redisPipeline(cfg, [
    ["SET", `${KEY_PREFIX}${record.key}`, JSON.stringify(record)],
    ["SADD", KEY_INDEX, record.key],
  ]);
}

export async function deleteLicense(key: string): Promise<boolean> {
  const cfg = assertStorageAvailable();
  if (!cfg) {
    return getMemoryStore().keys.delete(key);
  }
  const [delCount] = (await redisPipeline(cfg, [
    ["DEL", `${KEY_PREFIX}${key}`],
    ["SREM", KEY_INDEX, key],
  ])) as [number, number];
  return delCount > 0;
}

export async function listLicenses(): Promise<LicenseRecord[]> {
  const cfg = assertStorageAvailable();
  if (!cfg) {
    return Array.from(getMemoryStore().keys.values()).sort((a, b) => b.createdAt - a.createdAt);
  }
  const keys = await redisCommand<string[]>(cfg, ["SMEMBERS", KEY_INDEX]);
  if (!keys || keys.length === 0) return [];
  const rawList = await redisCommand<(string | null)[]>(cfg, [
    "MGET",
    ...keys.map((k) => `${KEY_PREFIX}${k}`),
  ]);
  const records: LicenseRecord[] = [];
  for (const raw of rawList) {
    if (!raw) continue;
    try {
      records.push(JSON.parse(raw) as LicenseRecord);
    } catch {
      // Skip malformed entry
    }
  }
  return records.sort((a, b) => b.createdAt - a.createdAt);
}

export async function getUpdatePolicy(): Promise<UpdatePolicy> {
  const cfg = assertStorageAvailable();
  if (!cfg) {
    return { ...getMemoryStore().policy };
  }
  const raw = await redisCommand<string | null>(cfg, ["GET", UPDATE_POLICY_KEY]);
  if (!raw) return { ...DEFAULT_UPDATE_POLICY };
  return JSON.parse(raw) as UpdatePolicy;
}

export async function saveUpdatePolicy(policy: UpdatePolicy): Promise<void> {
  const cfg = assertStorageAvailable();
  if (!cfg) {
    getMemoryStore().policy = { ...policy };
    return;
  }
  await redisCommand(cfg, ["SET", UPDATE_POLICY_KEY, JSON.stringify(policy)]);
}

export async function appendVerificationLog(
  entry: Omit<VerificationLog, "id" | "timestamp">
): Promise<void> {
  const item: VerificationLog = {
    ...entry,
    id: crypto.randomUUID(),
    timestamp: Date.now(),
  };
  const cfg = assertStorageAvailable();
  if (!cfg) {
    const store = getMemoryStore();
    store.logs.unshift(item);
    if (store.logs.length > MAX_LOGS) {
      store.logs.length = MAX_LOGS;
    }
    return;
  }
  await redisPipeline(cfg, [
    ["LPUSH", LOGS_KEY, JSON.stringify(item)],
    ["LTRIM", LOGS_KEY, 0, MAX_LOGS - 1],
  ]);
}

export async function listVerificationLogs(limit = 50): Promise<VerificationLog[]> {
  const cfg = assertStorageAvailable();
  if (!cfg) {
    return getMemoryStore().logs.slice(0, limit);
  }
  const rawLogs = await redisCommand<string[]>(cfg, ["LRANGE", LOGS_KEY, 0, limit - 1]);
  return rawLogs
    .map((r) => {
      try {
        return JSON.parse(r) as VerificationLog;
      } catch {
        return null;
      }
    })
    .filter((v): v is VerificationLog => v !== null);
}
