# OutbackServers — Status Page

Public status page + service monitor. Next.js app that polls the panel's
`/api/status` endpoint (and related services), records uptime in Postgres,
and renders the public status view.

## Develop

```bash
npm install
cp .env.example .env   # if present; see prisma/ and src/lib for env vars
npm run dev
```

`src/monitor.ts` (started via `instrumentation.ts`) performs the polling;
`src/app/` renders the public status UI. `install-status.sh` deploys it on a
Linux host.
