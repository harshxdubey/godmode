// Mulberry32 seeded PRNG. Pure: takes a state, returns [value in [0,1), nextState].
// The state lives in GameState so the reducer stays deterministic and replayable.

export function nextRandom(state: number): [number, number] {
  const next = (state + 0x6d2b79f5) | 0;
  let t = next;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  const value = ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  return [value, next];
}

/** Pick an index from weights (all ≥ 0, at least one > 0). */
export function weightedIndex(weights: number[], state: number): [number, number] {
  const total = weights.reduce((a, b) => a + b, 0);
  const [r, next] = nextRandom(state);
  let target = r * total;
  for (let i = 0; i < weights.length; i++) {
    target -= weights[i];
    if (target < 0) return [i, next];
  }
  return [weights.length - 1, next];
}
