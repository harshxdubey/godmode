// Shared helpers for the Cosmic Run API routes (server side).

import type { PerformanceSummary } from "@/sandbox/cosmic/game";
import type { ValidationReport } from "@/sandbox/cosmic/validate";

/** Keep only known numeric fields from client-supplied performance summaries (no free text reaches the prompt). */
export function sanitizePerf(raw: unknown): PerformanceSummary[] {
  if (!Array.isArray(raw)) return [];
  const num = (v: unknown, max: number) => (typeof v === "number" && Number.isFinite(v) ? Math.max(0, Math.min(max, v)) : 0);
  const worlds = ["academy", "lost", "frozen", "inferno"];
  return raw.slice(-5).map((p) => {
    const o = (p && typeof p === "object" ? p : {}) as Record<string, unknown>;
    const dbs: Record<string, number> = {};
    if (o.deathsBySegment && typeof o.deathsBySegment === "object") {
      for (const [k, v] of Object.entries(o.deathsBySegment as Record<string, unknown>).slice(0, 12)) {
        if (/^[a-z_]{2,20}$/.test(k)) dbs[k] = num(v, 99);
      }
    }
    return {
      world: worlds.includes(String(o.world)) ? (String(o.world) as PerformanceSummary["world"]) : "lost",
      completed: o.completed === true,
      time: num(o.time, 3600),
      deaths: num(o.deaths, 99),
      pitFalls: num(o.pitFalls, 99),
      enemyHits: num(o.enemyHits, 99),
      hazardHits: num(o.hazardHits, 99),
      stomps: num(o.stomps, 999),
      secretsFound: num(o.secretsFound, 20),
      secretsTotal: num(o.secretsTotal, 20),
      crystalRatio: num(o.crystalRatio, 1),
      powerupsUsed: num(o.powerupsUsed, 99),
      deathsBySegment: dbs,
    };
  });
}

export function evidenceChecks(report: ValidationReport | null) {
  if (!report) return null;
  return { ok: report.ok, checks: report.checks, stats: report.stats, failingSegment: report.failingSegment };
}
