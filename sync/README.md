# Binko Sync Script

Syncs client traffic and expiry data from a 3X-UI panel to Firestore (`clients/{uid}`).

- **Endpoint**: `GET {XUI_BASE_URL}{XUI_BASE_PATH}/panel/api/clients/traffic/{xuiName}`
- **Mapped fields**:
  - `obj.up` → `upload` (bytes)
  - `obj.down` → `download` (bytes)
  - `obj.total` → `limit` (bytes, `0` = unlimited)
  - `obj.expiryTime` → `expiry` (ms timestamp; `0` = none, negative = starts on first use)
  - `FieldValue.serverTimestamp()` → `updatedAt`
- Never overwrites `name` or `xuiName`.

## Prerequisites on the VPS

- Node.js 20+ (`node --version`)
- A 3X-UI scoped API Bearer token (**Settings → Security → API Token**)
- A Firebase service account JSON key with Firestore write access

## Installation on VPS

1. Copy `/sync` to `/opt/binko/sync` on the VPS (do not copy `.env` or keys via git):

   ```bash
   sudo mkdir -p /opt/binko/sync
   sudo chown -R $USER:$USER /opt/binko
   # copy package.json, package-lock.json (if present), index.mjs, .env.example into /opt/binko/sync
   ```

2. Install production dependencies:

   ```bash
   cd /opt/binko/sync
   npm install --omit=dev
   ```

3. Place your Firebase service account JSON at `/opt/binko/sync/service-account.json` and lock down permissions:

   ```bash
   chmod 600 /opt/binko/sync/service-account.json
   ```

4. Create `/opt/binko/sync/.env` from `.env.example` and lock down permissions:

   ```bash
   cp /opt/binko/sync/.env.example /opt/binko/sync/.env
   chmod 600 /opt/binko/sync/.env
   ```

   Edit `/opt/binko/sync/.env`:

   ```dotenv
   XUI_BASE_URL=https://your-panel-domain:port
   XUI_BASE_PATH=/your-panel-base-path
   XUI_TOKEN=your-3xui-bearer-token
   GOOGLE_APPLICATION_CREDENTIALS=/opt/binko/sync/service-account.json
   ```

## Testing

Dry run for a single client (prints what would be written without modifying Firestore):

```bash
cd /opt/binko/sync
XUI_NAME="client-xui-email" node --env-file=.env index.mjs --dry-run
```

Write one client and compare the numbers with the 3X-UI panel:

```bash
XUI_NAME="client-xui-email" node --env-file=.env index.mjs
```

Dry run for all clients:

```bash
node --env-file=.env index.mjs --dry-run
```

## Systemd Timer (Every 10 Minutes)

1. Create `/etc/systemd/system/binko-sync.service`:

   ```ini
   [Unit]
   Description=Binko 3X-UI to Firestore sync
   After=network-online.target
   Wants=network-online.target

   [Service]
   Type=oneshot
   WorkingDirectory=/opt/binko/sync
   EnvironmentFile=/opt/binko/sync/.env
   ExecStart=/usr/bin/node /opt/binko/sync/index.mjs
   ```

   *(If `which node` is not `/usr/bin/node`, replace with the output of `which node`.)*

2. Create `/etc/systemd/system/binko-sync.timer`:

   ```ini
   [Unit]
   Description=Run Binko sync every 10 minutes

   [Timer]
   OnBootSec=1min
   OnUnitActiveSec=10min
   AccuracySec=1min
   Persistent=true

   [Install]
   WantedBy=timers.target
   ```

3. Enable and start the timer:

   ```bash
   sudo systemctl daemon-reload
   sudo systemctl enable --now binko-sync.timer
   ```

4. Verify timer and logs:

   ```bash
   systemctl list-timers binko-sync.timer
   sudo journalctl -u binko-sync.service -n 50 --no-pager
   ```

## Client Provisioning & 30-Day Resets (`provision.mjs`, 1-Minute Timer)

`provision.mjs` processes `approved` orders (creating or renewing 3X-UI clients, saving `clients/{uid}`, copying completed orders to `orderHistory`) and resets 30-day usage only for clients created/renewed through an order.

Test dry run (makes no changes to 3X-UI or Firestore):

```bash
cd /opt/binko-sync
node --env-file=.env provision.mjs --dry-run
```

1. Create `/etc/systemd/system/binko-provision.service`:

   ```ini
   [Unit]
   Description=Binko client provisioning and 30-day quota resets
   After=network-online.target
   Wants=network-online.target

   [Service]
   Type=oneshot
   WorkingDirectory=/opt/binko-sync
   EnvironmentFile=/opt/binko-sync/.env
   ExecStart=/usr/bin/node /opt/binko-sync/provision.mjs
   ```

2. Create `/etc/systemd/system/binko-provision.timer`:

   ```ini
   [Unit]
   Description=Run Binko provisioning every 1 minute

   [Timer]
   OnBootSec=1min
   OnUnitActiveSec=1min
   AccuracySec=15s
   Persistent=true

   [Install]
   WantedBy=timers.target
   ```

3. Enable and start the timer:

   ```bash
   sudo systemctl daemon-reload
   sudo systemctl enable --now binko-provision.timer
   sudo journalctl -u binko-provision.service -n 50 --no-pager
   ```

## Telegram Approval Bot (`bot.mjs`, Long-Running Service)

`bot.mjs` listens for Approve/Reject button taps on order alerts via Telegram long polling (no webhook or open port).

Test dry run (makes no changes to Firestore or Telegram messages):

```bash
cd /opt/binko-sync
node --env-file=.env bot.mjs --dry-run
```

1. Create `/etc/systemd/system/binko-bot.service`:

   ```ini
   [Unit]
   Description=Binko Telegram order approval bot
   After=network-online.target
   Wants=network-online.target

   [Service]
   Type=simple
   WorkingDirectory=/opt/binko-sync
   EnvironmentFile=/opt/binko-sync/.env
   ExecStart=/usr/bin/node /opt/binko-sync/bot.mjs
   Restart=always
   RestartSec=5
   ```

2. Enable and start the service:

   ```bash
   sudo systemctl daemon-reload
   sudo systemctl enable --now binko-bot.service
   sudo journalctl -u binko-bot.service -n 50 --no-pager
   ```

## Telegram Ticket Alerts (`ticket-alerts.mjs`, Every 1 Minute)

`ticket-alerts.mjs` sends a one-time Telegram message whenever a client opens a new support ticket or replies to an existing ticket. It is separate from order alerts and never touches `orders`.

Test dry run:

```bash
cd /opt/binko-sync
node --env-file=.env ticket-alerts.mjs --dry-run
```

1. Create `/etc/systemd/system/binko-ticket-alerts.service`:

   ```ini
   [Unit]
   Description=Binko Telegram ticket alerts
   After=network-online.target
   Wants=network-online.target

   [Service]
   Type=oneshot
   WorkingDirectory=/opt/binko-sync
   EnvironmentFile=/opt/binko-sync/.env
   ExecStart=/usr/bin/node /opt/binko-sync/ticket-alerts.mjs
   ```

2. Create `/etc/systemd/system/binko-ticket-alerts.timer`:

   ```ini
   [Unit]
   Description=Run Binko ticket alerts every 1 minute

   [Timer]
   OnBootSec=1min
   OnUnitActiveSec=1min
   AccuracySec=15s
   Persistent=true

   [Install]
   WantedBy=timers.target
   ```

3. Enable and start the timer:

   ```bash
   sudo systemctl daemon-reload
   sudo systemctl enable --now binko-ticket-alerts.timer
   sudo journalctl -u binko-ticket-alerts.service -n 50 --no-pager
   ```
