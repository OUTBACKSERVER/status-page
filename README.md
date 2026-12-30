# OutbackServers Status Page

Independent public status site (`status.outbackservers.xyz`). Designed to keep
working when the website or panel is down: it reads the shared database
directly and has its own monitoring worker performing real HTTP health checks.

## Components

- **Next.js app** — public status board at `/`, JSON feed at `/api/status`.
- **`src/monitor.ts`** — independent worker. Checks `WEBSITE_URL`, `PANEL_URL`,
  `BOT_URL` over HTTP and the database via `SELECT 1`, then upserts
  `ServiceStatus` rows. Unconfigured services are honestly marked `OFFLINE`,
  never faked as operational.
- **systemd timer** (`install-status.sh`) — runs the monitor every 60s.

## What it shows

- Overall banner (operational / degraded / major outage / maintenance)
- Services: Website, Panel, Discord Bot, Database — live status + latency
- All registered nodes with heartbeat age, location, maintenance flag
- Active incidents and scheduled maintenance windows
- Auto-refresh every 30s with countdown + manual refresh button

## Develop

```bash
npm install
npx prisma generate
npm run dev        # http://localhost:3002 (or next available port)
npx tsx src/monitor.ts   # run one monitoring pass manually
npm run build
```

## Deploy

```bash
sudo DATABASE_URL=... WEBSITE_URL=... PANEL_URL=... BOT_URL=... bash install-status.sh
```

Point `status.outbackservers.xyz` at port 3002 via Nginx/Caddy with TLS.

---

**Deploying to wispbyte.com? See [DEPLOY-wispbyte.md](DEPLOY-wispbyte.md).**
