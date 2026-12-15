// Visual tokens from the blueprint palette (p. 7) + per-threat accents.
import type { ThreatId } from "@/engine/types";

export const THREAT_STYLE: Record<ThreatId, { color: string; icon: string }> = {
  meteor: { color: "#FFB020", icon: "☄" },
  solar: { color: "#FF6333", icon: "☀" },
  gravity: { color: "#8B5CF6", icon: "◎" },
  freeze: { color: "#7DD3FC", icon: "❄" },
};

export const SEVERITY_LABEL = { low: "Low", medium: "Medium", high: "High" } as const;
