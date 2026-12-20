// Cosmic Run — deterministic local retrieval over KNOWLEDGE (BM25 + tag and world boosts).
// Pure TypeScript: no network, no embeddings, no Math.random, no Date. Same query → same ranked list, every time.
//
// Used server-side by the Level Architect / World Forge routes to put the most relevant rules into the Gemini prompt.

import { KNOWLEDGE, type KnowledgeEntry, type KnowledgeTopic, type WorldId } from "./knowledge";

export type { KnowledgeEntry, KnowledgeTopic, WorldId } from "./knowledge";

const STOP_WORDS = new Set(
  (
    "a an and are as at be been but by can do does for from has have he his how i if in into is it its may must " +
    "never no not of on one or our should so such than that the their them then there these they this those to " +
    "too up use used very was we were what when where which while who will with without you your about after " +
    "before over under also any each every only per"
  ).split(" "),
);

/** Very light suffix stripping, enough to match jump/jumps/jumping, platform/platforms, enemies/enemy. */
export function stem(word: string): string {
  let w = word;
  if (w.length > 5 && w.endsWith("ies")) return w.slice(0, -3) + "y";
  if (w.length > 5 && w.endsWith("ing")) w = w.slice(0, -3);
  else if (w.length > 4 && w.endsWith("ed")) w = w.slice(0, -2);
  else if (w.length > 4 && w.endsWith("es") && /(ch|sh|x|ss)es$/.test(w)) w = w.slice(0, -2);
  else if (w.length > 3 && w.endsWith("s") && !w.endsWith("ss")) w = w.slice(0, -1);
  return w;
}

/** Lowercase words (letters/digits), hyphenated words also split into parts, stop words removed, stemmed. */
export function tokenize(text: string): string[] {
  const out: string[] = [];
  const raw = text.toLowerCase().match(/[a-z0-9]+(?:-[a-z0-9]+)*/g) ?? [];
  for (const r of raw) {
    const parts = r.includes("-") ? [r.replace(/-/g, ""), ...r.split("-")] : [r];
    for (const p of parts) {
      if (p.length < 2 || STOP_WORDS.has(p)) continue;
      out.push(stem(p));
    }
  }
  return out;
}

// ---------------------------------------------------------------------------------------------------------------------
// Index (built once at module load from the static knowledge base)

const K1 = 1.2;
const B = 0.75;
const TITLE_WEIGHT = 2; // title words count twice
const TAG_BOOST = 1.5; // per distinct query term found in the entry's tags
const WORLD_BOOST = 2; // entry explicitly tagged with the requested world
const ANY_WORLD_BOOST = 0.75; // entry tagged "any" matches every world, a little less strongly

interface Doc {
  entry: KnowledgeEntry;
  tf: Map<string, number>;
  len: number;
  tagTerms: Set<string>;
}

const DOCS: Doc[] = KNOWLEDGE.map((entry) => {
  const tf = new Map<string, number>();
  const add = (t: string, w: number) => tf.set(t, (tf.get(t) ?? 0) + w);
  for (const t of tokenize(entry.text)) add(t, 1);
  for (const t of tokenize(entry.title)) add(t, TITLE_WEIGHT);
  let len = 0;
  for (const v of tf.values()) len += v;
  return { entry, tf, len, tagTerms: new Set(entry.tags.flatMap((tag) => tokenize(tag))) };
});

const AVG_LEN = DOCS.reduce((s, d) => s + d.len, 0) / Math.max(1, DOCS.length);

const DF = new Map<string, number>();
for (const d of DOCS) for (const t of d.tf.keys()) DF.set(t, (DF.get(t) ?? 0) + 1);

function idf(term: string) {
  const n = DF.get(term) ?? 0;
  return Math.log(1 + (DOCS.length - n + 0.5) / (n + 0.5));
}

// ---------------------------------------------------------------------------------------------------------------------

export interface RetrieveOptions {
  world?: WorldId;
  /** number of results, default 6 */
  k?: number;
  /** only entries of these topics */
  topics?: KnowledgeTopic[];
}

export interface RetrievalHit {
  id: string;
  score: number;
  entry: KnowledgeEntry;
}

/**
 * Rank knowledge entries for a query. Score = BM25(text + title) + tag boost + world boost.
 * Only entries that match at least one query term (in text, title or tags) are returned. Ties break by id.
 */
export function retrieve(query: string, opts: RetrieveOptions = {}): RetrievalHit[] {
  const k = Math.max(0, Math.floor(opts.k ?? 6));
  if (k === 0) return [];
  const terms = [...new Set(tokenize(query))];
  if (terms.length === 0) return [];
  const topics = opts.topics && opts.topics.length > 0 ? new Set(opts.topics) : null;

  const hits: RetrievalHit[] = [];
  for (const d of DOCS) {
    if (topics && !topics.has(d.entry.topic)) continue;
    let bm25 = 0;
    let tagHits = 0;
    for (const t of terms) {
      const f = d.tf.get(t) ?? 0;
      if (f > 0) bm25 += (idf(t) * f * (K1 + 1)) / (f + K1 * (1 - B + (B * d.len) / AVG_LEN));
      if (d.tagTerms.has(t)) tagHits++;
    }
    if (bm25 === 0 && tagHits === 0) continue;
    let score = bm25 + TAG_BOOST * tagHits;
    if (opts.world) {
      if (d.entry.worlds.includes(opts.world)) score += WORLD_BOOST;
      else if (d.entry.worlds.includes("any")) score += ANY_WORLD_BOOST;
    }
    hits.push({ id: d.entry.id, score: Math.round(score * 1e6) / 1e6, entry: d.entry });
  }
  hits.sort((a, b) => b.score - a.score || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  return hits.slice(0, k);
}

const WORLD_QUERY: Record<WorldId, string> = {
  academy: "space academy tutorial nova training robot stations teach",
  lost: "lost planet green moving platforms blob hopper breakable blocks hidden bonus checkpoint portal",
  frozen: "frozen moon low gravity ice slippery icicles light-bridge flying icebat crawler frost warden treasure",
  inferno:
    "inferno galaxy rising lava crumbling platforms flame jets updraft gravity spiker magma emberbat checkpoints void titan",
};

/**
 * Turn level-generation context into a retrieval query.
 * `difficulty` uses the blueprint scale 1 (easiest) … 10 (hardest), same as `Blueprint.difficulty`; values outside are
 * clamped.
 */
export function buildArchitectQuery(input: { world: WorldId; difficulty: number; notes?: string[] }): string {
  const d = Math.min(10, Math.max(1, Number.isFinite(input.difficulty) ? input.difficulty : 5));
  const band =
    d <= 3
      ? "easy teach rest areas forgiveness"
      : d <= 6
        ? "medium rhythm difficulty limits"
        : "hard challenge difficulty limits rest areas";
  const parts = [
    WORLD_QUERY[input.world],
    "mandatory mechanics jump height distance gap checkpoint placement enemy",
    band,
    ...(input.notes ?? []).map((n) => n.slice(0, 200)),
  ];
  return parts.join(" ").replace(/\s+/g, " ").trim();
}
