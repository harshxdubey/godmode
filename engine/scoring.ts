// Scoring (blueprint p. 3).
// Level score = 100 × completed turns + 5 × remaining health + 2 × remaining energy.
// Final score = sum of completed levels only.

export function levelScore(completedTurns: number, health: number, energy: number): number {
  return 100 * completedTurns + 5 * health + 2 * energy;
}
