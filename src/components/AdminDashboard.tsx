"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import type { LicenseRecord, StorageBackendKind, UpdatePolicy, VerificationLog } from "@/lib/types";

interface DashboardStats {
  total: number;
  active: number;
  banned: number;
  expired: number;
  bound: number;
}

type ActiveTab = "keys" | "update" | "logs" | "tester";

function formatTime(ts: number | null): string {
  if (!ts) return "—";
  return new Date(ts).toLocaleString();
}

function getKeyStatusBadge(rec: LicenseRecord) {
  if (rec.status === "banned") return <span className="badge badge-red">Banned</span>;
  if (rec.expiresAt !== null && Date.now() > rec.expiresAt) {
    return <span className="badge badge-amber">Expired</span>;
  }
  return <span className="badge badge-green">Active</span>;
}

export default function AdminDashboard() {
  const [checkingSession, setCheckingSession] = useState(true);
  const [authenticated, setAuthenticated] = useState(false);
  const [storageKind, setStorageKind] = useState<StorageBackendKind>("memory");

  const [password, setPassword] = useState("");
  const [authError, setAuthError] = useState("");
  const [banner, setBanner] = useState<{ text: string; isError?: boolean } | null>(null);

  const [tab, setTab] = useState<ActiveTab>("keys");
  const [stats, setStats] = useState<DashboardStats>({
    total: 0,
    active: 0,
    banned: 0,
    expired: 0,
    bound: 0,
  });
  const [keys, setKeys] = useState<LicenseRecord[]>([]);
  const [logs, setLogs] = useState<VerificationLog[]>([]);
  const [search, setSearch] = useState("");
  const [busy, setBusy] = useState(false);

  // Create key form
  const [prefix, setPrefix] = useState("XROR");
  const [customKey, setCustomKey] = useState("");
  const [label, setLabel] = useState("");
  const [durationDays, setDurationDays] = useState("30");
  const [maxDevices, setMaxDevices] = useState("1");
  const [count, setCount] = useState("1");

  // Update policy form
  const [policy, setPolicy] = useState<UpdatePolicy>({
    latestVersion: "1.0.0",
    minSupportedVersion: "1.0.0",
    forceUpdate: false,
    updateUrl: "",
    telegramUrl: "",
    message: "",
    updatedAt: 0,
  });

  // Verify tester form
  const [testKey, setTestKey] = useState("");
  const [testHwid, setTestHwid] = useState("DEVICE-HWID-TEST-001");
  const [testVersion, setTestVersion] = useState("1.0.0");
  const [testResult, setTestResult] = useState<string>("");

  const notify = useCallback((text: string, isError = false) => {
    setBanner({ text, isError });
  }, []);

  const loadDashboard = useCallback(async () => {
    setBusy(true);
    try {
      const res = await fetch("/api/admin/keys", { cache: "no-store" });
      const data = await res.json();
      if (!res.ok) {
        if (res.status === 401) {
          setAuthenticated(false);
          return;
        }
        notify(data.error || "Failed to load data", true);
        return;
      }
      setStorageKind(data.storage);
      setStats(data.stats);
      setKeys(data.keys || []);
      setLogs(data.logs || []);
      if (data.updatePolicy) setPolicy(data.updatePolicy);
    } catch {
      notify("Network error while loading dashboard.", true);
    } finally {
      setBusy(false);
    }
  }, [notify]);

  useEffect(() => {
    (async () => {
      try {
        const res = await fetch("/api/admin/session", { cache: "no-store" });
        const data = await res.json();
        setStorageKind(data.storage || "memory");
        setAuthenticated(Boolean(data.authenticated));
        if (data.authenticated) {
          await loadDashboard();
        }
      } finally {
        setCheckingSession(false);
      }
    })();
  }, [loadDashboard]);

  async function handleLogin(e: React.FormEvent) {
    e.preventDefault();
    setAuthError("");
    setBusy(true);
    try {
      const res = await fetch("/api/admin/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password }),
      });
      const data = await res.json();
      if (!res.ok) {
        setAuthError(data.error || "Login failed");
        return;
      }
      setPassword("");
      setAuthenticated(true);
      await loadDashboard();
    } catch {
      setAuthError("Network error");
    } finally {
      setBusy(false);
    }
  }

  async function handleLogout() {
    await fetch("/api/admin/logout", { method: "POST" });
    setAuthenticated(false);
    setKeys([]);
  }

  async function handleCreateKeys(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      const res = await fetch("/api/admin/keys", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          prefix,
          customKey: customKey.trim() || undefined,
          label,
          durationDays: durationDays === "0" || durationDays === "" ? null : Number(durationDays),
          maxDevices: Number(maxDevices) || 1,
          count: Number(count) || 1,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        notify(data.error || "Failed to create key", true);
        return;
      }
      const createdKeys = (data.created as LicenseRecord[]).map((k) => k.key).join(", ");
      notify(`Created ${data.created.length} key(s): ${createdKeys}`);
      setCustomKey("");
      setLabel("");
      await loadDashboard();
    } finally {
      setBusy(false);
    }
  }

  async function mutateKey(
    key: string,
    action: "ban" | "unban" | "reset_hwid" | "extend_days",
    extendDays?: number
  ) {
    setBusy(true);
    try {
      const res = await fetch("/api/admin/keys", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ key, action, extendDays }),
      });
      const data = await res.json();
      if (!res.ok) {
        notify(data.error || "Update failed", true);
        return;
      }
      notify(`Updated ${key} (${action})`);
      await loadDashboard();
    } finally {
      setBusy(false);
    }
  }

  async function handleDeleteKey(key: string) {
    setBusy(true);
    try {
      const res = await fetch(`/api/admin/keys?key=${encodeURIComponent(key)}`, {
        method: "DELETE",
      });
      const data = await res.json();
      if (!res.ok) {
        notify(data.error || "Delete failed", true);
        return;
      }
      notify(`Deleted ${key}`);
      await loadDashboard();
    } finally {
      setBusy(false);
    }
  }

  async function handleSavePolicy(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      const res = await fetch("/api/admin/update-policy", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(policy),
      });
      const data = await res.json();
      if (!res.ok) {
        notify(data.error || "Failed to save update policy", true);
        return;
      }
      setPolicy(data.updatePolicy);
      notify("Update policy saved.");
    } finally {
      setBusy(false);
    }
  }

  async function handleRunVerifyTest(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      const res = await fetch("/api/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          key: testKey,
          hwid: testHwid,
          appVersion: testVersion,
        }),
      });
      const data = await res.json();
      setTestResult(JSON.stringify({ httpStatus: res.status, ...data }, null, 2));
      await loadDashboard();
    } finally {
      setBusy(false);
    }
  }

  const filteredKeys = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return keys;
    return keys.filter(
      (k) =>
        k.key.toLowerCase().includes(q) ||
        k.label.toLowerCase().includes(q) ||
        k.hwidList.some((h) => h.toLowerCase().includes(q))
    );
  }, [keys, search]);

  if (checkingSession) {
    return (
      <main className="container">
        <div className="card" style={{ maxWidth: 420, margin: "80px auto", textAlign: "center" }}>
          Loading licence-key server...
        </div>
      </main>
    );
  }

  if (!authenticated) {
    return (
      <main className="container">
        <div className="card" style={{ maxWidth: 420, margin: "80px auto" }}>
          <h1 style={{ margin: "0 0 6px", fontSize: 20 }}>Licence Key Admin</h1>
          <p style={{ margin: "0 0 16px", color: "var(--muted)", fontSize: 13 }}>
            Sign in with your <span className="mono">ADMIN_PASSWORD</span> to manage keys, HWID bindings, and app updates.
          </p>
          <form onSubmit={handleLogin} style={{ display: "grid", gap: 12 }}>
            <input
              type="password"
              className="input"
              placeholder="Admin password (local dev default: admin123)"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
            />
            {authError && (
              <div style={{ color: "#fca5a5", fontSize: 13 }}>{authError}</div>
            )}
            <button className="btn btn-primary" disabled={busy}>
              {busy ? "Signing in..." : "Sign In"}
            </button>
          </form>
        </div>
      </main>
    );
  }

  return (
    <main className="container">
      <header
        style={{
          display: "flex",
          flexWrap: "wrap",
          justifyContent: "space-between",
          alignItems: "center",
          gap: 12,
          marginBottom: 18,
        }}
      >
        <div>
          <h1 style={{ margin: 0, fontSize: 22 }}>Licence Key Control Panel</h1>
          <div style={{ fontSize: 12, color: "var(--muted)", marginTop: 4 }}>
            API: <span className="mono">POST /api/verify</span> ·{" "}
            <span className="mono">GET /api/update</span> · Storage:{" "}
            <span className="badge badge-blue">{storageKind}</span>
          </div>
        </div>
        <div style={{ display: "flex", gap: 8 }}>
          <button className="btn" onClick={loadDashboard} disabled={busy}>
            Refresh
          </button>
          <button className="btn btn-danger" onClick={handleLogout}>
            Logout
          </button>
        </div>
      </header>

      {banner && (
        <div
          className="card"
          style={{
            marginBottom: 16,
            borderColor: banner.isError ? "rgba(239,68,68,0.45)" : "rgba(34,197,94,0.45)",
            color: banner.isError ? "#fca5a5" : "#86efac",
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
          }}
        >
          <span style={{ fontSize: 13 }}>{banner.text}</span>
          <button className="btn btn-sm" onClick={() => setBanner(null)}>
            Dismiss
          </button>
        </div>
      )}

      <section className="grid-stats">
        <div className="card">
          <div style={{ color: "var(--muted)", fontSize: 12 }}>Total Keys</div>
          <div style={{ fontSize: 24, fontWeight: 700 }}>{stats.total}</div>
        </div>
        <div className="card">
          <div style={{ color: "var(--muted)", fontSize: 12 }}>Active</div>
          <div style={{ fontSize: 24, fontWeight: 700, color: "#86efac" }}>{stats.active}</div>
        </div>
        <div className="card">
          <div style={{ color: "var(--muted)", fontSize: 12 }}>HWID Bound</div>
          <div style={{ fontSize: 24, fontWeight: 700, color: "#93c5fd" }}>{stats.bound}</div>
        </div>
        <div className="card">
          <div style={{ color: "var(--muted)", fontSize: 12 }}>Banned</div>
          <div style={{ fontSize: 24, fontWeight: 700, color: "#fca5a5" }}>{stats.banned}</div>
        </div>
        <div className="card">
          <div style={{ color: "var(--muted)", fontSize: 12 }}>Expired</div>
          <div style={{ fontSize: 24, fontWeight: 700, color: "#fcd34d" }}>{stats.expired}</div>
        </div>
      </section>

      <nav className="tabs">
        <button
          className={`tab ${tab === "keys" ? "tab-active" : ""}`}
          onClick={() => setTab("keys")}
        >
          License Keys ({keys.length})
        </button>
        <button
          className={`tab ${tab === "update" ? "tab-active" : ""}`}
          onClick={() => setTab("update")}
        >
          Update Policy
        </button>
        <button
          className={`tab ${tab === "logs" ? "tab-active" : ""}`}
          onClick={() => setTab("logs")}
        >
          Verify Logs ({logs.length})
        </button>
        <button
          className={`tab ${tab === "tester" ? "tab-active" : ""}`}
          onClick={() => setTab("tester")}
        >
          API Tester
        </button>
      </nav>

      {tab === "keys" && (
        <>
          <section className="card" style={{ marginBottom: 16 }}>
            <h2 style={{ margin: "0 0 12px", fontSize: 16 }}>Generate License Key(s)</h2>
            <form
              onSubmit={handleCreateKeys}
              style={{
                display: "grid",
                gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))",
                gap: 10,
                alignItems: "end",
              }}
            >
              <div>
                <label style={{ fontSize: 12, color: "var(--muted)" }}>Prefix</label>
                <input
                  className="input"
                  value={prefix}
                  onChange={(e) => setPrefix(e.target.value)}
                  placeholder="XROR"
                />
              </div>
              <div>
                <label style={{ fontSize: 12, color: "var(--muted)" }}>Custom Key (optional)</label>
                <input
                  className="input mono"
                  value={customKey}
                  onChange={(e) => setCustomKey(e.target.value)}
                  placeholder="Leave blank for random"
                />
              </div>
              <div>
                <label style={{ fontSize: 12, color: "var(--muted)" }}>Note / Label</label>
                <input
                  className="input"
                  value={label}
                  onChange={(e) => setLabel(e.target.value)}
                  placeholder="Customer name"
                />
              </div>
              <div>
                <label style={{ fontSize: 12, color: "var(--muted)" }}>Days (0 = Lifetime)</label>
                <input
                  className="input"
                  type="number"
                  min={0}
                  value={durationDays}
                  onChange={(e) => setDurationDays(e.target.value)}
                />
              </div>
              <div>
                <label style={{ fontSize: 12, color: "var(--muted)" }}>Max Devices</label>
                <input
                  className="input"
                  type="number"
                  min={1}
                  max={25}
                  value={maxDevices}
                  onChange={(e) => setMaxDevices(e.target.value)}
                />
              </div>
              <div>
                <label style={{ fontSize: 12, color: "var(--muted)" }}>Quantity</label>
                <input
                  className="input"
                  type="number"
                  min={1}
                  max={50}
                  value={count}
                  onChange={(e) => setCount(e.target.value)}
                />
              </div>
              <button className="btn btn-primary" disabled={busy}>
                Create Key(s)
              </button>
            </form>
          </section>

          <section className="card">
            <div
              style={{
                display: "flex",
                flexWrap: "wrap",
                justifyContent: "space-between",
                gap: 10,
                marginBottom: 12,
              }}
            >
              <h2 style={{ margin: 0, fontSize: 16 }}>All Keys</h2>
              <input
                className="input"
                style={{ maxWidth: 300 }}
                placeholder="Search key, label, or HWID..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Key</th>
                    <th>Status</th>
                    <th>Devices (HWID)</th>
                    <th>Expires</th>
                    <th>Last Used</th>
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredKeys.length === 0 ? (
                    <tr>
                      <td colSpan={6} style={{ color: "var(--muted)", textAlign: "center", padding: 24 }}>
                        No keys found. Create one above.
                      </td>
                    </tr>
                  ) : (
                    filteredKeys.map((rec) => (
                      <tr key={rec.key}>
                        <td>
                          <div className="mono" style={{ fontWeight: 700 }}>{rec.key}</div>
                          {rec.label && (
                            <div style={{ fontSize: 12, color: "var(--muted)" }}>{rec.label}</div>
                          )}
                        </td>
                        <td>{getKeyStatusBadge(rec)}</td>
                        <td>
                          <div style={{ fontSize: 12 }}>
                            {rec.hwidList.length} / {rec.maxDevices}
                          </div>
                          {rec.hwidList.map((h) => (
                            <div key={h} className="mono" style={{ fontSize: 11, color: "var(--muted)" }}>
                              {h}
                            </div>
                          ))}
                        </td>
                        <td style={{ fontSize: 12 }}>
                          {rec.expiresAt ? formatTime(rec.expiresAt) : "Lifetime"}
                        </td>
                        <td style={{ fontSize: 12, color: "var(--muted)" }}>
                          {formatTime(rec.lastUsedAt)}
                          {rec.lastIp ? <div>{rec.lastIp}</div> : null}
                        </td>
                        <td>
                          <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                            <button
                              className="btn btn-sm"
                              onClick={() => {
                                navigator.clipboard?.writeText(rec.key);
                                notify(`Copied ${rec.key}`);
                              }}
                            >
                              Copy
                            </button>
                            <button
                              className="btn btn-sm"
                              onClick={() => mutateKey(rec.key, "reset_hwid")}
                              disabled={busy || rec.hwidList.length === 0}
                            >
                              Reset HWID
                            </button>
                            <button
                              className="btn btn-sm"
                              onClick={() => mutateKey(rec.key, "extend_days", 30)}
                              disabled={busy}
                            >
                              +30d
                            </button>
                            {rec.status === "active" ? (
                              <button
                                className="btn btn-sm btn-danger"
                                onClick={() => mutateKey(rec.key, "ban")}
                                disabled={busy}
                              >
                                Ban
                              </button>
                            ) : (
                              <button
                                className="btn btn-sm btn-success"
                                onClick={() => mutateKey(rec.key, "unban")}
                                disabled={busy}
                              >
                                Unban
                              </button>
                            )}
                            <button
                              className="btn btn-sm btn-danger"
                              onClick={() => handleDeleteKey(rec.key)}
                              disabled={busy}
                            >
                              Delete
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </section>
        </>
      )}

      {tab === "update" && (
        <section className="card" style={{ maxWidth: 640 }}>
          <h2 style={{ margin: "0 0 12px", fontSize: 16 }}>App Force-Update Policy</h2>
          <form onSubmit={handleSavePolicy} style={{ display: "grid", gap: 12 }}>
            <div>
              <label style={{ fontSize: 12, color: "var(--muted)" }}>Latest Version</label>
              <input
                className="input"
                value={policy.latestVersion}
                onChange={(e) => setPolicy({ ...policy, latestVersion: e.target.value })}
              />
            </div>
            <div>
              <label style={{ fontSize: 12, color: "var(--muted)" }}>Min Supported Version</label>
              <input
                className="input"
                value={policy.minSupportedVersion}
                onChange={(e) => setPolicy({ ...policy, minSupportedVersion: e.target.value })}
              />
            </div>
            <div>
              <label style={{ fontSize: 12, color: "var(--muted)" }}>Update Download URL</label>
              <input
                className="input"
                value={policy.updateUrl}
                onChange={(e) => setPolicy({ ...policy, updateUrl: e.target.value })}
              />
            </div>
            <div>
              <label style={{ fontSize: 12, color: "var(--muted)" }}>Telegram URL</label>
              <input
                className="input"
                value={policy.telegramUrl}
                onChange={(e) => setPolicy({ ...policy, telegramUrl: e.target.value })}
              />
            </div>
            <div>
              <label style={{ fontSize: 12, color: "var(--muted)" }}>Update Notice Message</label>
              <textarea
                className="input"
                rows={3}
                value={policy.message}
                onChange={(e) => setPolicy({ ...policy, message: e.target.value })}
              />
            </div>
            <label style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 13 }}>
              <input
                type="checkbox"
                checked={policy.forceUpdate}
                onChange={(e) => setPolicy({ ...policy, forceUpdate: e.target.checked })}
              />
              Force Update Enabled (blocks all verification requests with HTTP 426)
            </label>
            <button className="btn btn-primary" disabled={busy}>
              Save Update Policy
            </button>
          </form>
        </section>
      )}

      {tab === "logs" && (
        <section className="card">
          <h2 style={{ margin: "0 0 12px", fontSize: 16 }}>Recent Verification Logs</h2>
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Time</th>
                  <th>Key</th>
                  <th>HWID</th>
                  <th>Result</th>
                  <th>Version</th>
                  <th>IP</th>
                </tr>
              </thead>
              <tbody>
                {logs.length === 0 ? (
                  <tr>
                    <td colSpan={6} style={{ color: "var(--muted)", textAlign: "center", padding: 24 }}>
                      No verification attempts logged yet.
                    </td>
                  </tr>
                ) : (
                  logs.map((log) => (
                    <tr key={log.id}>
                      <td style={{ fontSize: 12 }}>{formatTime(log.timestamp)}</td>
                      <td className="mono">{log.key}</td>
                      <td className="mono" style={{ fontSize: 12 }}>{log.hwid}</td>
                      <td>
                        <span className={`badge ${log.allowed ? "badge-green" : "badge-red"}`}>
                          {log.code}
                        </span>
                      </td>
                      <td style={{ fontSize: 12 }}>{log.appVersion}</td>
                      <td style={{ fontSize: 12, color: "var(--muted)" }}>{log.ip}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {tab === "tester" && (
        <section className="grid-two">
          <div className="card">
            <h2 style={{ margin: "0 0 12px", fontSize: 16 }}>Test POST /api/verify</h2>
            <form onSubmit={handleRunVerifyTest} style={{ display: "grid", gap: 10 }}>
              <div>
                <label style={{ fontSize: 12, color: "var(--muted)" }}>License Key</label>
                <input
                  className="input mono"
                  value={testKey}
                  onChange={(e) => setTestKey(e.target.value)}
                  placeholder="XROR-XXXX-XXXX-XXXX"
                  required
                />
              </div>
              <div>
                <label style={{ fontSize: 12, color: "var(--muted)" }}>Device HWID</label>
                <input
                  className="input mono"
                  value={testHwid}
                  onChange={(e) => setTestHwid(e.target.value)}
                  required
                />
              </div>
              <div>
                <label style={{ fontSize: 12, color: "var(--muted)" }}>App Version</label>
                <input
                  className="input"
                  value={testVersion}
                  onChange={(e) => setTestVersion(e.target.value)}
                />
              </div>
              <button className="btn btn-primary" disabled={busy}>
                Send Verify Request
              </button>
            </form>
          </div>
          <div className="card">
            <h2 style={{ margin: "0 0 12px", fontSize: 16 }}>Server Response</h2>
            <pre
              className="mono"
              style={{
                margin: 0,
                fontSize: 12,
                whiteSpace: "pre-wrap",
                wordBreak: "break-word",
                color: "#d1d5db",
              }}
            >
              {testResult || "Submit a test request to inspect the JSON response."}
            </pre>
          </div>
        </section>
      )}
    </main>
  );
}
