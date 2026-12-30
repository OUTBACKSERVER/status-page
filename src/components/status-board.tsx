"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { RefreshCw, CheckCircle2, AlertTriangle, XCircle, Wrench, CircleDot } from "lucide-react";

interface StatusData {
  generatedAt: string;
  overall: string;
  services: { key: string; label: string; status: string; message: string; updatedAt: string; uptime24h: number | null; points: { t: string; up: boolean; latencyMs: number | null }[] }[];
  nodes: { id: string; name: string; location: string; maintenance: boolean; lastSeenAt: string | null; status: string; message: string; updatedAt: string }[];
  incidents: { id: string; title: string; status: string; severity: string; affected: unknown; updates: unknown; createdAt: string }[];
  maintenance: { id: string; title: string; description: string; status: string; startsAt: string; endsAt: string | null; targets: unknown }[];
}

const REFRESH_SECONDS = 30;

const statusMeta: Record<string, { label: string; cls: string; icon: typeof CheckCircle2 }> = {
  OPERATIONAL: { label: "Operational", cls: "text-emerald-500", icon: CheckCircle2 },
  DEGRADED: { label: "Degraded", cls: "text-amber-500", icon: AlertTriangle },
  MAJOR_OUTAGE: { label: "Major outage", cls: "text-red-500", icon: XCircle },
  MAINTENANCE: { label: "Maintenance", cls: "text-sky-500", icon: Wrench },
  OFFLINE: { label: "Offline", cls: "text-red-500", icon: XCircle },
};

const overallMeta: Record<string, { label: string; cls: string }> = {
  operational: { label: "All systems operational", cls: "text-emerald-500" },
  degraded: { label: "Partial degradation", cls: "text-amber-500" },
  major_outage: { label: "Major outage", cls: "text-red-500" },
  maintenance: { label: "Maintenance in progress", cls: "text-sky-500" },
};

function ago(iso: string | null) {
  if (!iso) return "never";
  const s = Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 1000));
  if (s < 60) return `${s}s ago`;
  if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
  return `${Math.floor(s / 86400)}d ago`;
}

function dur(iso: string | null) {
  if (!iso) return "unknown";
  const s = Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 1000));
  if (s < 60) return `${s}s`;
  if (s < 3600) return `${Math.floor(s / 60)}m`;
  if (s < 86400) return `${Math.floor(s / 3600)}h ${Math.floor((s % 3600) / 60)}m`;
  return `${Math.floor(s / 86400)}d ${Math.floor((s % 86400) / 3600)}h`;
}

export function StatusBoard() {
  const [data, setData] = useState<StatusData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [countdown, setCountdown] = useState(REFRESH_SECONDS);
  const [refreshing, setRefreshing] = useState(false);
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);

  const load = useCallback(async () => {
    setRefreshing(true);
    try {
      const res = await fetch("/api/status", { cache: "no-store" });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      setData(await res.json());
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to load status");
    } finally {
      setRefreshing(false);
      setCountdown(REFRESH_SECONDS);
    }
  }, []);

  useEffect(() => {
    void Promise.resolve().then(load);
    timer.current = setInterval(() => {
      setCountdown((c) => {
        if (c <= 1) {
          void load();
          return REFRESH_SECONDS;
        }
        return c - 1;
      });
    }, 1000);
    return () => { if (timer.current) clearInterval(timer.current); };
  }, [load]);

  if (!data) {
    return (
      <div className="flex min-h-[50vh] items-center justify-center text-sm text-muted">
        {error ? `Status unavailable: ${error}` : "Loading status…"}
      </div>
    );
  }

  const overall = overallMeta[data.overall] ?? overallMeta.operational;

  return (
    <div className="mx-auto max-w-3xl space-y-6 px-4 py-12">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold">OutbackServers Status</h1>
          <p className="text-sm text-muted">Last updated {ago(data.generatedAt)}</p>
        </div>
        <div className="flex items-center gap-3 text-sm text-muted">
          <span>Refreshes in {countdown}s</span>
          <button onClick={load} disabled={refreshing} className="rounded-lg border border-border p-2 hover:bg-border/40 disabled:opacity-40" title="Refresh now">
            <RefreshCw className={`h-4 w-4 ${refreshing ? "animate-spin" : ""}`} />
          </button>
        </div>
      </div>

      {error && (
        <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 px-4 py-2 text-sm text-amber-600 dark:text-amber-400">
          Last refresh failed ({error}) — showing previous data.
        </div>
      )}

      <div className={`rounded-xl border border-border bg-card p-5 ${overall.cls}`}>
        <div className="flex items-center gap-3">
          <CircleDot className="h-6 w-6" />
          <span className="text-lg font-semibold">{overall.label}</span>
        </div>
      </div>

      <section className="rounded-xl border border-border bg-card">
        <h2 className="border-b border-border px-5 py-3 text-sm font-semibold uppercase tracking-wide text-muted">Services</h2>
        <ul className="divide-y divide-border">
          {data.services.map((s) => {
            const m = statusMeta[s.status] ?? statusMeta.OFFLINE;
            const latencies = s.points.map((p) => p.latencyMs).filter((v): v is number => v != null);
            const avgLatency = latencies.length ? Math.round(latencies.reduce((a, b) => a + b, 0) / latencies.length) : null;
            return (
              <li key={s.key} className="px-5 py-3">
                <div className="flex items-center gap-3">
                  <m.icon className={`h-4 w-4 ${m.cls}`} />
                  <span className="flex-1 font-medium">{s.label}</span>
                  {s.message && <span className="hidden text-xs text-muted sm:inline">{s.message}</span>}
                  {avgLatency != null && <span className="hidden text-xs text-muted md:inline">{avgLatency}ms avg</span>}
                  {s.uptime24h != null && (
                    <span className="text-xs text-muted">{s.uptime24h}% uptime (24h)</span>
                  )}
                  <span className={`text-sm font-medium ${m.cls}`}>{m.label}</span>
                </div>
                {s.points.length > 0 && (
                  <div className="mt-2 flex h-6 items-end gap-px" title="Last 24 hours — green = up, red = down">
                    {s.points.map((p, i) => (
                      <div
                        key={i}
                        className={`flex-1 rounded-sm ${p.up ? "bg-emerald-500/70" : "bg-red-500"}`}
                        style={{ height: p.up ? "55%" : "100%" }}
                      />
                    ))}
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      </section>

      <section className="rounded-xl border border-border bg-card">
        <h2 className="border-b border-border px-5 py-3 text-sm font-semibold uppercase tracking-wide text-muted">Hosting nodes</h2>
        {data.nodes.length === 0 ? (
          <p className="px-5 py-6 text-sm text-muted">No nodes registered yet.</p>
        ) : (
          <ul className="divide-y divide-border">
            {data.nodes.map((n) => {
              const st = n.maintenance ? "MAINTENANCE" : n.status;
              const m = statusMeta[st] ?? statusMeta.OFFLINE;
              return (
                <li key={n.id} className="flex items-center gap-3 px-5 py-3">
                  <m.icon className={`h-4 w-4 ${m.cls}`} />
                  <div className="flex-1">
                    <div className="font-medium">{n.name}</div>
                    <div className="text-xs text-muted">
                      {n.location || "unknown location"} ·{" "}
                      {st === "OFFLINE" ? `offline for ${dur(n.lastSeenAt)}` : `seen ${ago(n.lastSeenAt)}`}
                    </div>
                  </div>
                  {n.message && <span className="hidden text-xs text-muted md:inline">{n.message}</span>}
                  <span className={`text-sm font-medium ${m.cls}`}>{m.label}</span>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {data.incidents.length > 0 && (
        <section className="rounded-xl border border-border bg-card">
          <h2 className="border-b border-border px-5 py-3 text-sm font-semibold uppercase tracking-wide text-muted">Active incidents</h2>
          <ul className="divide-y divide-border">
            {data.incidents.map((i) => (
              <li key={i.id} className="px-5 py-4">
                <div className="flex items-center justify-between">
                  <span className="font-medium">{i.title}</span>
                  <span className="rounded-full bg-amber-500/15 px-2 py-0.5 text-xs font-medium text-amber-600 dark:text-amber-400">
                    {i.status.replace("_", " ")}
                  </span>
                </div>
                <p className="mt-1 text-xs text-muted">Started {ago(i.createdAt)}</p>
              </li>
            ))}
          </ul>
        </section>
      )}

      {data.maintenance.length > 0 && (
        <section className="rounded-xl border border-border bg-card">
          <h2 className="border-b border-border px-5 py-3 text-sm font-semibold uppercase tracking-wide text-muted">Scheduled maintenance</h2>
          <ul className="divide-y divide-border">
            {data.maintenance.map((m) => (
              <li key={m.id} className="px-5 py-4">
                <div className="font-medium">{m.title}</div>
                {m.description && <p className="mt-1 text-sm text-muted">{m.description}</p>}
                <p className="mt-1 text-xs text-muted">
                  {new Date(m.startsAt).toLocaleString()}
                  {m.endsAt ? ` → ${new Date(m.endsAt).toLocaleString()}` : ""}
                </p>
              </li>
            ))}
          </ul>
        </section>
      )}

      <footer className="pb-8 text-center text-xs text-muted">
        Independent monitoring · status.outbackservers.xyz
      </footer>
    </div>
  );
}
