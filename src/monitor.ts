// OutbackServers independent status monitor.
// Runs inside the status Next.js server via instrumentation.ts, or standalone:
//   npx tsx src/monitor.ts
// Performs real HTTP health checks and writes ServiceStatus + ServiceMetric
// rows to the shared database — the panel /status page and this site both
// read them, so one monitor feeds everything.

import "dotenv/config";
import { prisma } from "./lib/prisma";

type Health = "OPERATIONAL" | "DEGRADED" | "MAJOR_OUTAGE" | "OFFLINE";

const CHECKS: { key: string; label: string; url: string | undefined; kind: "http" | "db" }[] = [
  { key: "website", label: "Website", url: process.env.WEBSITE_URL, kind: "http" },
  { key: "panel", label: "Panel", url: process.env.PANEL_URL, kind: "http" },
  // discord-bot self-reports its heartbeat to ServiceStatus — no HTTP endpoint.
];

const INTERVAL_MS = Number(process.env.MONITOR_INTERVAL_MS ?? 60_000);

async function checkHttp(url: string): Promise<{ status: Health; message: string; latencyMs: number }> {
  const start = Date.now();
  try {
    const res = await fetch(url, {
      signal: AbortSignal.timeout(10_000),
      redirect: "follow",
      headers: { "user-agent": "OutbackServers-StatusMonitor/1.0" },
    });
    const latencyMs = Date.now() - start;
    if (res.status >= 500) return { status: "MAJOR_OUTAGE", message: `HTTP ${res.status}`, latencyMs };
    if (res.status >= 400) return { status: "DEGRADED", message: `HTTP ${res.status}`, latencyMs };
    if (latencyMs > 5000) return { status: "DEGRADED", message: `Slow response (${latencyMs}ms)`, latencyMs };
    return { status: "OPERATIONAL", message: `${res.status} · ${latencyMs}ms`, latencyMs };
  } catch (e) {
    return { status: "MAJOR_OUTAGE", message: e instanceof Error ? e.message : "unreachable", latencyMs: Date.now() - start };
  }
}

async function checkDb(): Promise<{ status: Health; message: string; latencyMs: number }> {
  const start = Date.now();
  try {
    await prisma.$queryRaw`SELECT 1`;
    const latencyMs = Date.now() - start;
    return { status: "OPERATIONAL", message: `${latencyMs}ms`, latencyMs };
  } catch (e) {
    return { status: "MAJOR_OUTAGE", message: e instanceof Error ? e.message.slice(0, 120) : "connection failed", latencyMs: Date.now() - start };
  }
}

export async function runChecks() {
  for (const c of CHECKS) {
    // One failing check (e.g. DB down → upsert throws) must not skip the rest.
    try {
      if (c.kind === "db") {
        const r = await checkDb();
        await prisma.serviceStatus.upsert({
          where: { key: c.key },
          create: { key: c.key, label: c.label, status: r.status, message: r.message },
          update: { status: r.status, message: r.message },
        });
        await prisma.serviceMetric.create({ data: { key: c.key, status: r.status, latencyMs: r.latencyMs } });
        console.log(`[monitor] ${c.key}: ${r.status} (${r.message})`);
        continue;
      }
      if (!c.url) {
        // Not configured — mark OFFLINE honestly rather than faking operational.
        await prisma.serviceStatus.upsert({
          where: { key: c.key },
          create: { key: c.key, label: c.label, status: "OFFLINE", message: "No monitoring URL configured" },
          update: { status: "OFFLINE", message: "No monitoring URL configured" },
        });
        await prisma.serviceMetric.create({ data: { key: c.key, status: "OFFLINE" } });
        continue;
      }
      const r = await checkHttp(c.url);
      await prisma.serviceStatus.upsert({
        where: { key: c.key },
        create: { key: c.key, label: c.label, status: r.status, message: r.message },
        update: { status: r.status, message: r.message },
      });
      await prisma.serviceMetric.create({ data: { key: c.key, status: r.status, latencyMs: r.latencyMs } });
      console.log(`[monitor] ${c.key}: ${r.status} (${r.message})`);
    } catch (e) {
      console.error(`[monitor] ${c.key} check failed:`, e instanceof Error ? e.message : e);
    }
  }
  // Keep history bounded — drop metrics older than 7 days.
  await prisma.serviceMetric.deleteMany({ where: { checkedAt: { lt: new Date(Date.now() - 7 * 86400_000) } } });
}

const globalForMonitor = globalThis as unknown as { __obsMonitor?: boolean };

export function startMonitor() {
  if (globalForMonitor.__obsMonitor) return;
  globalForMonitor.__obsMonitor = true;
  const tick = () => {
    runChecks().catch((e) => console.error("[monitor] cycle failed:", e));
  };
  tick();
  setInterval(tick, INTERVAL_MS);
  console.log(`[monitor] running every ${INTERVAL_MS / 1000}s`);
}

// Auto-run only when executed directly (npx tsx src/monitor.ts).
if (process.argv[1] && /monitor\.(ts|js|mjs|cjs)$/.test(process.argv[1])) {
  startMonitor();
}
