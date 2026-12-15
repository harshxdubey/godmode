// Pending timed events (e.g. meteors waiting to launch) in SIMULATION time.
// Pure and deterministic: pause = advance(0), 2× speed = larger simulation steps.
// reset() cancels everything still pending, so nothing lands after a reset.

export class EventScheduler<T> {
  private items: { at: number; seq: number; payload: T }[] = [];
  private seq = 0;
  now = 0;

  get pending() {
    return this.items.length;
  }

  schedule(delay: number, payload: T) {
    const d = Number.isFinite(delay) && delay > 0 ? delay : 0;
    this.items.push({ at: this.now + d, seq: this.seq++, payload });
  }

  /** Advance simulation time; returns the payloads that became due, in time order. */
  advance(simDt: number): T[] {
    if (simDt > 0) this.now += simDt;
    if (this.items.length === 0) return [];
    const due = this.items.filter((i) => i.at <= this.now + 1e-9);
    if (due.length === 0) return [];
    this.items = this.items.filter((i) => i.at > this.now + 1e-9);
    return due.sort((a, b) => a.at - b.at || a.seq - b.seq).map((i) => i.payload);
  }

  reset() {
    this.items = [];
    this.now = 0;
  }
}
