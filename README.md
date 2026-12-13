# Licence Key — Verification Server & Admin Dashboard

Next.js (App Router + TypeScript) serverless license verification backend + dark Admin Dashboard built for **Vercel** and **Upstash Redis** (or **Vercel KV**).

## Features
- **License + HWID Verification (`POST /api/verify`)**:
  - Auto-binds device HWID on first activation (`maxDevices` configurable per key).
  - Checks key status (`active` / `banned`), expiration timestamp (`expiresAt`), and HWID match.
  - Checks app update policy (`forceUpdate` and `minSupportedVersion`) before unlocking.
  - Optional HMAC-SHA256 response signature (`API_SIGNING_SECRET`) to prevent response spoofing.
  - Logs recent verification attempts (IP, HWID, appVersion, result code).
- **App Update Endpoint (`GET /api/update`)**:
  - Returns `latestVersion`, `minSupportedVersion`, `forceUpdate`, `updateUrl`, `telegramUrl`, `message`.
- **Health Check (`GET /api/health`)**:
  - Reports active storage backend (`upstash`, `kv`, or `memory`) and server timestamp.
- **Admin Web Dashboard (`/`)**:
  - Protected by `ADMIN_PASSWORD` + signed `HttpOnly` cookie session.
  - Generate single or bulk keys (custom key or prefix, expiry days or lifetime, max devices).
  - Ban / Unban, Reset HWID, Extend +30 days, Delete key, Search by key/label/HWID.
  - Live `Update Policy` editor, `Verify Logs` viewer, and built-in `API Tester`.

## API Usage

### `POST /api/verify`
Request:
```json
{
  "key": "XROR-A7F2-9K3M-4P8Q",
  "hwid": "9f8e7d6c5b4a3210",
  "appVersion": "1.0.0"
}
```

Success (`200 OK`):
```json
{
  "ok": true,
  "code": "UNLOCKED",
  "status": "unlocked",
  "label": "Customer A",
  "expiresAt": null,
  "boundDevices": 1,
  "maxDevices": 1,
  "serverTime": 1765600000000,
  "signature": "...",
  "update": {
    "latestVersion": "1.0.0",
    "minSupportedVersion": "1.0.0",
    "forceUpdate": false,
    "updateUrl": "https://t.me/thexror_finance",
    "telegramUrl": "https://t.me/thexror_finance",
    "message": "A new version is available. Please update to continue."
  }
}
```

Possible error codes: `MISSING_FIELDS` (400), `KEY_NOT_FOUND` (403), `KEY_BANNED` (403), `KEY_EXPIRED` (403), `HWID_MISMATCH` (403), `FORCE_UPDATE` (426).

## Deploy to Vercel

1. Push this repository (`licence-key`) to GitHub.
2. Go to [vercel.com/new](https://vercel.com/new) and import the `licence-key` GitHub repository.
3. Add an **Upstash Redis** database from Vercel Marketplace (Storage -> Create Database -> Upstash Redis), which automatically sets `UPSTASH_REDIS_REST_URL` and `UPSTASH_REDIS_REST_TOKEN` (or `KV_REST_API_URL` and `KV_REST_API_TOKEN`).
4. Add Environment Variables in Vercel Project Settings:
   - `ADMIN_PASSWORD` (required, min 6 chars)
   - `SESSION_SECRET` (recommended, 32+ random chars)
   - `API_SIGNING_SECRET` (optional, for HMAC verification in client)
5. Deploy! Open `https://your-app.vercel.app` and sign in with `ADMIN_PASSWORD`.

## Local Development

```bash
pnpm install
pnpm dev
```
*(In local dev without Redis env vars, an in-memory store is used and default dev password is `admin123` unless `ADMIN_PASSWORD` is set.)*
