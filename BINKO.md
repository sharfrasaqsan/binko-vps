# Binko: project brief

A web app where V2Ray clients (about 10) see their data usage.

**Stack:** Next.js (App Router, TypeScript), Tailwind CSS, Firebase Auth and Firestore. The Firebase project is already created.

## Architecture

    3X-UI panel -> sync script on VPS -> Firestore -> Next.js app -> client

The web app **never** calls the 3X-UI panel. The panel token exists only on the VPS.

## Data

`clients/{uid}` (document ID = Firebase Auth user ID)

| Field | Set by | Notes |
|---|---|---|
| name | owner | display name |
| xuiName | owner | client "email" identifier in 3X-UI |
| upload, download | script | bytes |
| limit | script | bytes, 0 = unlimited |
| expiry | script | ms timestamp from 3X-UI; 0 = none, negative = starts on first use |
| updatedAt | script | server timestamp |

## Security rules

    rules_version = '2';
    service cloud.firestore {
      match /databases/{database}/documents {
        match /clients/{uid} {
          allow get: if request.auth != null && request.auth.uid == uid;
          allow list, write: if false;
        }
      }
    }

The owner edits records in the Firebase console and the script uses the Admin SDK; both bypass these rules.

- Email/password sign-in only. Turn off public sign-up in Authentication settings.
- Never commit `.env` files or the service account JSON.

## Sync script (`/sync`, Node.js, runs on the VPS)

- Env: `XUI_BASE_URL`, `XUI_BASE_PATH`, `XUI_TOKEN`, `GOOGLE_APPLICATION_CREDENTIALS`
- Read all docs in `clients`. For each `xuiName`, call `GET {XUI_BASE_URL}{XUI_BASE_PATH}/panel/api/clients/traffic/{xuiName}` with `Authorization: Bearer {XUI_TOKEN}`.
- Confirm the response fields against the panel's `openapi.json` before mapping them. Do not guess.
- Merge only the script's fields. Never overwrite `name` or `xuiName`.
- If one client fails, log it (without the token) and continue. Keep the old values.
- Only GET requests to the panel. No create, update, delete or reset calls.
- Run every 10 minutes with a systemd timer or cron.

## App (`/web`)

- `/login`: email, password, "Forgot password" (Firebase reset email).
- `/`: protected dashboard showing used (upload + download), limit, remaining, progress bar, expiry, last updated, change password, logout.
- Handle: loading, no record, not synced yet, unlimited, over limit, expired.
- Warn if `updatedAt` is more than 30 minutes old.
- Mobile first.

## Not in version 1

Sign-up page, admin panel, payments, history charts, notifications.

## Build order (stop after each step for my review)

1. Firebase config and security rules, tested: a user cannot read another user's record.
2. Sync script, tested with one client; compare the numbers with the panel.
3. Web app.
4. Deploy, then add the remaining clients.
