# Deploying OutbackServers Status Page to wispbyte.com

Independent public status site (`status.outbackservers.xyz`). Reads the shared
Aiven database directly and runs its own monitoring worker — it keeps working
even if the website or panel is down.

## Requirements

Node.js 20+ hosting (cPanel Node.js App / VPS). The monitoring worker needs to run
**every 60 seconds** — on shared hosting use the cPanel "Cron Jobs" tool; on a VPS
use systemd or cron.

## Files in this zip

Source only — no `node_modules`, no `.env`, no build output.

## Setup

### 1. Upload & extract

To e.g. `/home/USER/outbackservers-status/`.

### 2. Install & env

```bash
cd outbackservers-status
npm install
cp .env.example .env
```

Edit `.env`:

```env
DATABASE_URL="postgres://USER:PASSWORD@HOST:PORT/defaultdb?sslmode=require"
PGSSL_INSECURE=true
WEBSITE_URL="https://outbackservers.xyz"
PANEL_URL="https://panel.outbackservers.xyz"
BOT_URL=""
```

Then:

```bash
npx prisma generate
npm run build
```

### 3. Run the web app

**Startup command** (paste into the wispbyte startup command box):

```bash
cd /home/container
/usr/local/bin/npm install-scripts approve argon2 esbuild prisma @prisma/engines tsx 2>/dev/null || true
/usr/local/bin/npm install
if [ ! -f .next/BUILD_ID ]; then NODE_OPTIONS="--max-old-space-size=2048" /usr/local/bin/npm run build || /usr/local/bin/npx next build --webpack; fi
exec /usr/local/bin/npm start
```

Listens on the port wispbyte assigns (`PORT` env var). See the website's
DEPLOY-wispbyte.md for notes on `install-scripts approve` and the build flags.

### 4. Run the monitor every minute

The status checks live in `src/monitor.ts` and must run on a schedule.

**cPanel Cron Jobs** — add a job every minute:

```bash
cd /home/USER/outbackservers-status && /usr/bin/npx tsx src/monitor.ts >> /home/USER/status-monitor.log 2>&1
```

(If `tsx` isn't available globally, install dev deps once with `npm install` —
`tsx` is already in devDependencies — or compile with `npx tsc` and run
`node dist/monitor.js`.)

**VPS cron** — `crontab -e`:

```cron
* * * * * cd /home/USER/outbackservers-status && /usr/bin/npx tsx src/monitor.ts >> /home/USER/status-monitor.log 2>&1
```

**VPS systemd** — use `install-status.sh` which sets up the service + timer
automatically.

### 5. Point the domain

Map your status subdomain (e.g. `status.yourdomain.com`) to port 3002 via the
Node.js app's Application URL or your reverse proxy.

## What it shows

- Overall status banner (operational / degraded / outage / maintenance)
- Website, Panel, Discord Bot, Database — real HTTP + DB checks with latency
- All registered hosting nodes (from the shared DB)
- Active incidents and scheduled maintenance
- Auto-refresh every 30 seconds

## Updating

Same as the website: re-upload, `npm install && npx prisma generate && npm run build`,
restart the process. The cron job needs no changes.

## Troubleshooting

- **Services show OFFLINE:** the monitor cron isn't running — check
  `status-monitor.log` and that `DATABASE_URL` is set in `.env`.
- **Stale statuses:** statuses only update when the monitor runs; the page itself
  is always live.
- **DB TLS errors:** use `PGSSL_INSECURE=true` or set `DATABASE_CA_CERT_PATH`.
