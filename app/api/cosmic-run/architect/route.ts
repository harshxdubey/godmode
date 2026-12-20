// POST /api/cosmic-run/architect — Gemini Level Architect for the Cosmic Run campaign.
// Body: { world: "lost"|"frozen"|"inferno", seed: number, perf?: PerformanceSummary[], prefs?: { style } }
// Returns a VALIDATED blueprint + evidence. Always returns a playable level: if Gemini is unavailable, rate-limited,
// times out or its design fails validation + bounded repair, the verified handcrafted level is returned with
// source "offline" (shown to players as "Offline Adventure").

import { generateJson, geminiConfigured, rateLimit, clientKeyFrom } from "@/lib/ai/gemini";
import { appliedElements, architectPrompt, offlineBlueprint, repairAndValidate, type PlayerPrefs } from "@/sandbox/cosmic/architect";
import { CAMPAIGN, type CampaignWorld } from "@/sandbox/cosmic/blueprint";
import type { PerformanceSummary } from "@/sandbox/cosmic/game";
import { evidenceChecks, sanitizePerf } from "../shared";

export async function POST(request: Request) {
  let body: Record<string, unknown> = {};
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return Response.json({ error: "invalid JSON" }, { status: 400 });
  }
  const world = String(body.world) as CampaignWorld;
  if (!CAMPAIGN.includes(world)) return Response.json({ error: "unknown world" }, { status: 400 });
  const seed = Number.isFinite(body.seed) ? Math.abs(Math.floor(Number(body.seed))) % 2_000_000_000 : 1;
  const perf: PerformanceSummary[] = sanitizePerf(body.perf);
  const style = typeof (body.prefs as PlayerPrefs | undefined)?.style === "string" ? (body.prefs as PlayerPrefs).style : undefined;
  const prefs: PlayerPrefs = { style: ["explorer", "speedrunner", "relaxed", "balanced"].includes(style ?? "") ? style : undefined };

  const pack = architectPrompt({ world, seed, perf, prefs });
  const requestEvidence = { world, seed, difficultyTarget: pack.knobs.difficulty, knobs: pack.knobs, promptChars: pack.prompt.length, prompt: pack.prompt };

  const offline = (reason: string, extra: Record<string, unknown> = {}) => {
    const fb = offlineBlueprint(world, pack.knobs);
    return Response.json({
      source: "offline",
      reason,
      blueprint: fb.blueprint,
      evidence: {
        model: null,
        request: requestEvidence,
        retrieved: pack.retrieved,
        validation: evidenceChecks(fb.report),
        repairs: fb.repairs,
        applied: fb.level ? appliedElements(fb.level) : null,
        ...extra,
      },
    });
  };

  if (!geminiConfigured()) return offline("Gemini is not configured on this server");
  const rl = rateLimit(clientKeyFrom(request));
  if (!rl.ok) return offline(`rate limited — try again in ${rl.retryAfterS}s`);

  // up to two generations: the second one is told what failed validation
  let feedback = "";
  const attempts: unknown[] = [];
  for (let attempt = 0; attempt < 2; attempt++) {
    const res = await generateJson({
      system: pack.system,
      prompt: feedback ? `${pack.prompt}\n\nYOUR PREVIOUS DESIGN FAILED VALIDATION:\n${feedback}\nFix these problems.` : pack.prompt,
      jsonSchema: pack.jsonSchema,
      temperature: 0.9,
      timeoutMs: 22_000,
      cacheKey: `arch:${world}:${seed}:${JSON.stringify(pack.knobs)}:${attempt}:${feedback.length}`,
    });
    attempts.push({ attempt: attempt + 1, model: res.model, ms: res.ms, ok: res.ok, error: res.error, tries: res.attempts, cached: res.cached, usage: res.usage });
    if (!res.ok) return offline(`Gemini unavailable: ${res.error}`, { attempts });
    const out = repairAndValidate(res.data, { world, seed, knobs: pack.knobs });
    if (out.ok && out.blueprint && out.level) {
      return Response.json({
        source: "ai",
        reason: out.repairs.length ? "AI design validated after bounded repair" : "AI design passed validation first time",
        blueprint: out.blueprint,
        evidence: {
          model: res.model,
          responseMs: res.ms,
          request: requestEvidence,
          retrieved: pack.retrieved,
          rawResponse: res.rawText.slice(0, 12000),
          validation: evidenceChecks(out.report),
          repairs: out.repairs,
          applied: appliedElements(out.level),
          attempts,
        },
      });
    }
    feedback = out.errors.slice(0, 6).join("\n");
  }
  return offline("AI design rejected after validation, repair and one regeneration", { attempts, rejectedBecause: feedback });
}
