// POST /api/cosmic-run/forge — AI World Forge: natural-language description -> validated level blueprint.
// Body: { description: string (≤300 chars), seed: number }
// Never executes model output; only an approved, validated blueprint (segments + bounded knobs) is returned.
// If Gemini can't produce a valid world, responds with ok:false (the client offers to retry) — the Forge never
// pretends a handcrafted level was AI-made.

import { generateJson, geminiConfigured, rateLimit, clientKeyFrom } from "@/lib/ai/gemini";
import { appliedElements, forgePrompt, repairAndValidate } from "@/sandbox/cosmic/architect";
import { evidenceChecks } from "../shared";

export async function POST(request: Request) {
  let body: Record<string, unknown> = {};
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return Response.json({ ok: false, error: "invalid JSON" }, { status: 400 });
  }
  const description = typeof body.description === "string" ? body.description.trim().slice(0, 300) : "";
  if (description.length < 3) return Response.json({ ok: false, error: "Describe your world in a few words." }, { status: 400 });
  const seed = Number.isFinite(body.seed) ? Math.abs(Math.floor(Number(body.seed))) % 2_000_000_000 : 1;

  if (!geminiConfigured()) return Response.json({ ok: false, error: "The AI World Forge needs Gemini, which isn't configured on this server." });
  const rl = rateLimit(clientKeyFrom(request));
  if (!rl.ok) return Response.json({ ok: false, error: `Too many requests — try again in ${rl.retryAfterS}s.` });

  const pack = forgePrompt(description, seed);
  let feedback = "";
  const attempts: unknown[] = [];
  for (let attempt = 0; attempt < 2; attempt++) {
    const res = await generateJson({
      system: pack.system,
      prompt: feedback ? `${pack.prompt}\n\nYOUR PREVIOUS DESIGN FAILED VALIDATION:\n${feedback}\nFix these problems.` : pack.prompt,
      jsonSchema: pack.jsonSchema,
      temperature: 1.0,
      timeoutMs: 22_000,
      cacheKey: `forge:${seed}:${description}:${attempt}:${feedback.length}`,
    });
    attempts.push({ attempt: attempt + 1, model: res.model, ms: res.ms, ok: res.ok, error: res.error, tries: res.attempts, cached: res.cached });
    if (!res.ok) return Response.json({ ok: false, error: `Gemini is unavailable right now (${res.error}). Try again in a moment.`, attempts });
    const world = (res.data as Record<string, unknown> | null)?.world;
    const out = repairAndValidate(res.data, { world: typeof world === "string" && ["lost", "frozen", "inferno"].includes(world) ? (world as "lost") : "lost", seed, forge: true });
    if (out.ok && out.blueprint && out.level) {
      return Response.json({
        ok: true,
        source: "ai",
        blueprint: out.blueprint,
        evidence: {
          model: res.model,
          responseMs: res.ms,
          request: { description, seed, prompt: pack.prompt, promptChars: pack.prompt.length },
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
  return Response.json({ ok: false, error: "The Forge couldn't make that world playable. Try rephrasing it.", attempts, rejectedBecause: feedback });
}
