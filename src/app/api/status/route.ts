import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

export const instant = false;

// Agents heartbeat ~every 30s — no heartbeat in 90s means the node is offline
// regardless of the last reported status.
const NODE_STALE_MS = 60_000;
// Monitor + bot heartbeat every ~60s — a service row untouched for 3min is dead.
const SVC_STALE_MS = 3 * 60_000;
function svcEffective(s: { status: string; updatedAt: Date }) {
  return Date.now() - new Date(s.updatedAt).getTime() > SVC_STALE_MS ? "OFFLINE" : s.status;
}
function nodeEffective(n: { lastSeenAt: Date | null; status: string; maintenance: boolean; nodeStatus?: { status: string } | null }) {
  const stale = !n.lastSeenAt || Date.now() - n.lastSeenAt.getTime() > NODE_STALE_MS;
  if (stale) return "OFFLINE";
  return n.maintenance ? "MAINTENANCE" : (n.nodeStatus?.status ?? n.status);
}

export async function GET() {
  const since24h = new Date(Date.now() - 24 * 3600_000);
  const [services, metrics, nodes, incidents, maintenance] = await Promise.all([
    prisma.serviceStatus.findMany({ orderBy: { key: "asc" } }),
    prisma.serviceMetric.findMany({
      where: { checkedAt: { gte: since24h } },
      orderBy: { checkedAt: "asc" },
      select: { key: true, status: true, latencyMs: true, checkedAt: true },
    }),
    prisma.node.findMany({
      orderBy: { name: "asc" },
      include: { nodeStatus: true },
    }),
    prisma.incident.findMany({
      where: { status: { not: "RESOLVED" } },
      orderBy: { createdAt: "desc" },
      take: 10,
    }),
    prisma.maintenanceWindow.findMany({
      where: { status: { in: ["SCHEDULED", "IN_PROGRESS"] } },
      orderBy: { startsAt: "asc" },
      take: 10,
    }),
  ]);

  const nodeStatuses = nodes.map(nodeEffective);
  const svcStatuses = services.map(svcEffective);
  const overall =
    svcStatuses.includes("MAJOR_OUTAGE") || nodeStatuses.includes("MAJOR_OUTAGE")
      ? "major_outage"
      : svcStatuses.some((s) => s === "DEGRADED" || s === "OFFLINE") || nodeStatuses.some((s) => s === "DEGRADED" || s === "OFFLINE")
        ? "degraded"
        : svcStatuses.includes("MAINTENANCE") || nodes.some((n) => n.maintenance)
          ? "maintenance"
          : "operational";

  return NextResponse.json({
    generatedAt: new Date().toISOString(),
    overall,
    services: services.map((s) => {
      const series = metrics.filter((m) => m.key === s.key);
      const up = series.filter((m) => m.status !== "MAJOR_OUTAGE" && m.status !== "OFFLINE").length;
      const uptime24h = series.length ? Math.round((up / series.length) * 1000) / 10 : null;
      // Downsample to at most 60 points for the chart.
      const step = Math.max(1, Math.ceil(series.length / 60));
      const points = series.filter((_, i) => i % step === 0).map((m) => ({
        t: m.checkedAt.toISOString(),
        up: m.status !== "MAJOR_OUTAGE" && m.status !== "OFFLINE",
        latencyMs: m.latencyMs,
      }));
      const stale = svcEffective(s) === "OFFLINE" && s.status !== "OFFLINE";
      return {
        ...s,
        status: svcEffective(s),
        message: stale ? "No recent check" : s.message,
        updatedAt: s.updatedAt.toISOString(),
        uptime24h,
        points,
      };
    }),
    nodes: nodes.map((n, i) => ({
      id: n.id,
      name: n.name,
      location: n.location,
      maintenance: n.maintenance,
      lastSeenAt: n.lastSeenAt?.toISOString() ?? null,
      status: nodeStatuses[i],
      message: nodeStatuses[i] === "OFFLINE" && (!n.lastSeenAt || Date.now() - n.lastSeenAt.getTime() > NODE_STALE_MS)
        ? "No heartbeat"
        : (n.nodeStatus?.message ?? ""),
      updatedAt: (n.nodeStatus?.updatedAt ?? n.updatedAt).toISOString(),
    })),
    incidents: incidents.map((i) => ({ ...i, createdAt: i.createdAt.toISOString(), resolvedAt: i.resolvedAt?.toISOString() ?? null })),
    maintenance: maintenance.map((m) => ({ ...m, startsAt: m.startsAt.toISOString(), endsAt: m.endsAt?.toISOString() ?? null })),
  });
}
