// GODMODE — server-side Gemini provider. SERVER ONLY: import from route handlers (app/api/**), never from client code.
// The key is read from process.env.GEMINI_API_KEY (set in .env.local / Vercel env vars) and never leaves the server,
// never appears in responses or logs.
//
// Features: structured JSON output, model fallback on overload/retirement, hard timeout, small in-memory rate limiter,
// request de-duplication (identical concurrent requests share one call) and a short-lived result cache.

import { GoogleGenAI } from "@google/genai";

export interface GeminiJsonRequest {
  system: string;
  prompt: string;
  /** JSON Schema for the response (Gemini structured output) */
  jsonSchema?: unknown;
  temperature?: number;
  timeoutMs?: number;
  maxOutputTokens?: number;
  /** cache / de-dup key; identical keys within the TTL reuse the result */
  cacheKey?: string;
}

export interface GeminiJsonResult {
  ok: boolean;
  data: unknown;
  rawText: string;
  model: string | null;
  ms: number;
  attempts: { model: string; outcome: string; ms: number }[];
  error: string | null;
  cached: boolean;
  usage: { promptTokens?: number; outputTokens?: number } | null;
}

const FALLBACK_MODELS = ["gemini-3.5-flash-lite", "gemini-3.1-flash-lite", "gemini-3.5-flash"];

export function geminiConfigured() {
  return (process.env.AI_PROVIDER ?? "gemini") === "gemini" && !!process.env.GEMINI_API_KEY;
}

export function geminiModels(): string[] {
  const primary = process.env.GEMINI_MODEL?.trim();
  const list = primary ? [primary, ...FALLBACK_MODELS] : FALLBACK_MODELS;
  return [...new Set(list)];
}

let client: GoogleGenAI | null = null;
function getClient() {
  if (!client) client = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });
  return client;
}

// ---- rate limiting: per-client sliding window + global window (protects the free-tier quota)
const WINDOW_MS = 60_000;
const PER_CLIENT = 8;
const GLOBAL = 40;
const hits = new Map<string, number[]>();
const globalHits: number[] = [];

export function rateLimit(clientKey: string): { ok: boolean; retryAfterS: number } {
  const now = Date.now();
  const prune = (arr: number[]) => {
    while (arr.length && now - arr[0] > WINDOW_MS) arr.shift();
  };
  const mine = hits.get(clientKey) ?? [];
  prune(mine);
  prune(globalHits);
  if (mine.length >= PER_CLIENT || globalHits.length >= GLOBAL) {
    const oldest = Math.min(mine[0] ?? now, globalHits[0] ?? now);
    return { ok: false, retryAfterS: Math.max(1, Math.ceil((WINDOW_MS - (now - oldest)) / 1000)) };
  }
  mine.push(now);
  globalHits.push(now);
  hits.set(clientKey, mine);
  if (hits.size > 2000) hits.clear();
  return { ok: true, retryAfterS: 0 };
}

// ---- de-dup + cache
const inflight = new Map<string, Promise<GeminiJsonResult>>();
const cache = new Map<string, { at: number; value: GeminiJsonResult }>();
const CACHE_TTL = 30 * 60_000;

export async function generateJson(req: GeminiJsonRequest): Promise<GeminiJsonResult> {
  const key = req.cacheKey;
  if (key) {
    const hit = cache.get(key);
    if (hit && Date.now() - hit.at < CACHE_TTL) return { ...hit.value, cached: true };
    const running = inflight.get(key);
    if (running) return running;
  }
  const p = callWithFallback(req);
  if (key) inflight.set(key, p);
  try {
    const r = await p;
    if (key && r.ok) {
      cache.set(key, { at: Date.now(), value: r });
      if (cache.size > 100) cache.delete(cache.keys().next().value as string);
    }
    return r;
  } finally {
    if (key) inflight.delete(key);
  }
}

function classify(err: unknown): { retryOtherModel: boolean; label: string } {
  const msg = err instanceof Error ? err.message : String(err);
  const lower = msg.toLowerCase();
  if (lower.includes("abort") || lower.includes("timeout")) return { retryOtherModel: false, label: "timeout" };
  if (lower.includes("429") || lower.includes("quota") || lower.includes("resource_exhausted")) return { retryOtherModel: true, label: "quota / rate limited (429)" };
  if (lower.includes("503") || lower.includes("unavailable") || lower.includes("overloaded") || lower.includes("high demand")) return { retryOtherModel: true, label: "model busy (503)" };
  if (lower.includes("404") || lower.includes("not found") || lower.includes("no longer available")) return { retryOtherModel: true, label: "model unavailable (404)" };
  if (lower.includes("400") && lower.includes("schema")) return { retryOtherModel: true, label: "schema rejected (400)" };
  // never echo raw messages that might contain request details; keep a short safe label
  return { retryOtherModel: false, label: "request failed" };
}

async function callWithFallback(req: GeminiJsonRequest): Promise<GeminiJsonResult> {
  const started = Date.now();
  const attempts: GeminiJsonResult["attempts"] = [];
  const base: GeminiJsonResult = { ok: false, data: null, rawText: "", model: null, ms: 0, attempts, error: null, cached: false, usage: null };
  if (!geminiConfigured()) return { ...base, error: "Gemini is not configured on the server" };

  const deadline = started + (req.timeoutMs ?? 20_000);
  for (const model of geminiModels()) {
    const left = deadline - Date.now();
    if (left < 1500) break;
    const t0 = Date.now();
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), left);
    try {
      const res = await getClient().models.generateContent({
        model,
        contents: req.prompt,
        config: {
          systemInstruction: req.system,
          responseMimeType: "application/json",
          ...(req.jsonSchema ? { responseJsonSchema: req.jsonSchema } : {}),
          temperature: req.temperature ?? 0.8,
          maxOutputTokens: req.maxOutputTokens ?? 4096,
          abortSignal: controller.signal,
        },
      });
      clearTimeout(timer);
      const text = res.text ?? "";
      let data: unknown = null;
      try {
        data = JSON.parse(text);
      } catch {
        // some models wrap JSON in prose or fences: extract the outermost object
        const m = text.match(/\{[\s\S]*\}/);
        if (m) {
          try {
            data = JSON.parse(m[0]);
          } catch {
            data = null;
          }
        }
      }
      attempts.push({ model, outcome: data ? "ok" : "unparseable JSON", ms: Date.now() - t0 });
      if (!data) continue;
      return {
        ...base,
        ok: true,
        data,
        rawText: text,
        model: res.modelVersion ?? model,
        ms: Date.now() - started,
        usage: { promptTokens: res.usageMetadata?.promptTokenCount, outputTokens: res.usageMetadata?.candidatesTokenCount },
      };
    } catch (err) {
      clearTimeout(timer);
      const c = classify(err);
      attempts.push({ model, outcome: c.label, ms: Date.now() - t0 });
      if (!c.retryOtherModel) {
        return { ...base, ms: Date.now() - started, error: c.label };
      }
    }
  }
  return { ...base, ms: Date.now() - started, error: attempts.at(-1)?.outcome ?? "no model available" };
}

/** Client key for rate limiting: first forwarded IP or a constant (never stored beyond the in-memory window). */
export function clientKeyFrom(request: Request) {
  const fwd = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  return fwd || request.headers.get("x-real-ip") || "local";
}
