# Binko version 2: sign-up and orders

Extends BINKO.md. Where they differ, this file wins. Version 1 is live with real clients and must keep working.

## Flow

Sign up -> verify email -> choose plan -> bank transfer -> upload slip -> owner gets Telegram alert -> owner approves in Firebase console -> VPS script creates or renews the 3X-UI client -> usage and link appear in the app.

## Plans (`plans/{planId}`, written only by the owner)

| planId | gb (0 = unlimited) | price for 1 / 2 / 3 months (Rs) |
|---|---|---|
| p150 | 150 | 250 / 450 / 600 |
| p500 | 500 | 500 / 950 / 1350 |
| unlimited | 0 | 800 / 1550 / 2250 |

1 month = 30 days. A purchase gives the plan's gb every 30 days, for the number of months bought. Usage resets at the start of each paid 30-day period and unused data expires. `gb = 0` stays Unlimited. Each plan also has `extraDevicePrice` (Rs per month) for a 2nd connection. Amount = `prices[months] + (devices == 2 ? extraDevicePrice * months : 0)`. The app reads prices from Firestore; never hardcode them.

## Orders (`orders/{uid}`, one open order per user)

User writes only: `uid, planId, months (1-3), devices (1 or 2), slipPublicId, status: "pending", createdAt`.
The script writes: `amount` (from the plan), `notifiedAt`, `error`, and status changes.
Status: pending -> approved (owner) or rejected (owner) -> processing -> completed or failed.

## Security rules

- Keep the version 1 `clients` rules unchanged.
- `plans`: signed-in users can read, nobody can write.
- `orders/{uid}`: the user can read their own. Create only if email is verified, the ID matches, only the allowed fields exist, status is `pending`, the plan exists, months is 1-3, devices is 1 or 2, and `slipPublicId` starts with `slips/{uid}/`. Update only under the same checks and only when the old status is `completed` or `rejected`. Admins (`request.auth.token.admin == true`) can read/list `orders` and `orderHistory`, and update `orders/{uid}` changing only `status` from `pending` to `approved` or `rejected`.
- Emulator tests must prove a user cannot approve an order, set `amount` or `xuiName`, list orders, or read another user's order.

## Slips (Cloudinary)

- Next.js server route signs the upload after verifying the Firebase ID token (verify with `jose` against Google's public keys; no service account on Vercel). Require a verified email.
- The server chooses the `public_id` under `slips/{uid}/`. Delivery type `authenticated`. JPG, PNG or PDF, max 5 MB.
- No unsigned preset. `CLOUDINARY_API_SECRET` is server-only, never `NEXT_PUBLIC_`.

## Alerts (VPS, every minute, separate systemd timer)

For pending orders without `notifiedAt`: send a Telegram message with name, email, plan, months, devices, amount, the slip file fetched through a signed URL, and inline **Approve** / **Reject** buttons (identifying the order by `uid` and `createdAt`). Set `notifiedAt` only after Telegram succeeds.

## Approval bot (`sync/bot.mjs`, long-running systemd service)

- Uses Telegram `getUpdates` long polling (no webhook or open port).
- Only accepts button presses where both sender and chat match `TELEGRAM_CHAT_ID`; ignores everyone else.
- Approve requires a second confirmation tap; Reject acts immediately.
- Updates `orders/{uid}` only from `pending` (and only if `createdAt` matches) inside a Firestore transaction, then updates the message text and removes the buttons.
- Supports `--dry-run`.

## Creating and renewing clients (same script)

- Act only on `approved` orders. Set `processing` first. Safe to retry: never create a second client for the same user.
- Use `docs/openapi.json` for endpoints and fields. Ask if unclear. Do not guess.
- New user: create a client named `b-` + first 10 characters of the uid in inbound `XUI_INBOUND_ID` (copying `flow` from an existing client in that inbound, and setting `limitIp` and `limitHwid` to `devices`), then save `xuiName`, `v2rayUrl`, plan, `devices`, and `paidUntil` to `clients/{uid}`. Treat an old order without `devices` as `1`.
- Same plan renewed early: check live usage from the panel. If current data is used up (`quotaBytes > 0` and `up + down >= quotaBytes`), start a new 30-day period now, reset usage, and set `paidUntil = now + (unused full later periods + new months) * 30 days`. Otherwise extend `paidUntil`, keep the link, keep the same number of connections (`devices`), and keep the current period's usage; resets continue every 30 days.
- Different plan: only allowed after the current one expires.
- Existing clients (no `paidUntil`): do not touch them unless they have an approved order. Then keep their client and link, apply the plan and reset usage.
- Track each 30-day period and reset usage once when a new paid period starts.
- Never delete a client. Support `--dry-run`. Log no secrets.

## App

- `/signup` (name, email, password, email verification).
- `/plans`: plan, duration, connections (1 or 2), bank details from env, slip upload.
- `/admin`: admin-only (`request.auth.token.admin == true`, set via `sync/set-admin.mjs` on the VPS) order management page showing pending orders (name, email, plan, months, connections, amount, short-lived signed slip URL via server route) with confirmation before approving/rejecting, plus order history.
- Dashboard: order status, rejected message, renew button, no-plan state.

## Build order (stop after each step)

1. Plans, sign-up, order rules and tests.
2. Slip upload and order creation.
3. Telegram alerts.
4. Client creation and renewal, tested with `--dry-run` and then one dummy user.
