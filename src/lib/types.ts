export type LicenseStatus = "active" | "banned";

export interface LicenseRecord {
  key: string;
  label: string;
  status: LicenseStatus;
  maxDevices: number;
  hwidList: string[];
  expiresAt: number | null;
  createdAt: number;
  lastUsedAt: number | null;
  lastIp: string | null;
  lastVersion: string | null;
}

export interface UpdatePolicy {
  latestVersion: string;
  minSupportedVersion: string;
  forceUpdate: boolean;
  updateUrl: string;
  telegramUrl: string;
  message: string;
  updatedAt: number;
}

export interface VerificationLog {
  id: string;
  key: string;
  hwid: string;
  ip: string;
  appVersion: string;
  allowed: boolean;
  code: string;
  timestamp: number;
}

export interface VerifyRequestBody {
  key?: string;
  hwid?: string;
  appVersion?: string;
  deviceName?: string;
}

export type StorageBackendKind = "upstash" | "kv" | "memory";
