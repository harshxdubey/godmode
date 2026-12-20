"use client";

// Cosmic Run sound: original chiptune score and effects, synthesised with the Web Audio API.
// Every melody below was composed for this game. Nothing is transcribed from Nintendo or any other game.
// The pulse channels use band-limited PeriodicWaves at 12.5 / 25 / 50 % duty, the bass is a triangle, and
// the percussion is filtered noise. The lead has a short tempo-synced echo. Notes are scheduled ahead
// on the AudioContext clock by one lookahead timer, not with a setTimeout per note.
// Five short UI/warp samples (CC0, Kenney) are listed in public/assets/cosmic-run/audio/SOURCES.md; each has
// a synthesised fallback. Importing this file during SSR is safe: nothing touches `window` until unlock().

export type MusicTrack = "menu" | "academy" | "lost" | "frozen" | "inferno" | "boss" | "victory" | "gameover";
export type SfxId =
  | "jump" | "land" | "crystal" | "stomp" | "hurt" | "lifeLost" | "checkpoint" | "portal" | "powerup"
  | "powerupActivate" | "shieldBreak" | "bump" | "break" | "heart" | "bossHit" | "bossRoar" | "bossPhase"
  | "meteor" | "icicle" | "lavaBurst" | "click" | "select" | "back" | "nova" | "victory" | "gameover"
  | "pause" | "step";

export const MUSIC_TRACKS: MusicTrack[] = ["menu", "academy", "lost", "frozen", "inferno", "boss", "victory", "gameover"];
export const SFX_IDS: SfxId[] = [
  "jump", "land", "crystal", "stomp", "hurt", "lifeLost", "checkpoint", "portal", "powerup", "powerupActivate",
  "shieldBreak", "bump", "break", "heart", "bossHit", "bossRoar", "bossPhase", "meteor", "icicle", "lavaBurst",
  "click", "select", "back", "nova", "victory", "gameover", "pause", "step",
];

// ───────────────────────────── score data ─────────────────────────────
// Lead lines are "Note:sixteenths" tokens ("r" = rest, "~" = hold the previous note). One bar = 16 sixteenths.
// Chords are one per bar; "C G" splits a bar into two halves.

type ArpStyle = "up16" | "updown16" | "bell8" | "stab" | "none";
type BassStyle = "root8" | "octave8" | "gallop" | "whole" | "walk4" | "pulse4";

interface TrackDef {
  bpm: number;
  loop: boolean;
  chords: string[];
  lead: string;
  leadDuty: number; // 0.125 | 0.25 | 0.5
  leadGate: number; // 0..1 portion of each note held
  leadVol: number;
  leadAltDuty?: number; // B-section duty swap (second half of the song)
  arp: ArpStyle;
  arpVol: number;
  bass: BassStyle;
  bassVol: number;
  drums: string[]; // 16-char patterns, cycled per bar: k kick, s snare, h hat, o open hat, x kick+hat, c crash
  fill?: string; // replaces the pattern on the last bar of every 8
  drumVol: number;
  echo: number; // wet level of the lead echo
}


const MENU_A =
  "G4:2 C5:2 E5:2 G5:4 E5:2 C5:2 E5:2 | D5:4 B4:2 G4:2 B4:2 D5:2 G5:4 | A5:3 G5:1 E5:2 C5:2 E5:4 A4:4 | F5:2 E5:2 D5:2 C5:2 A4:4 C5:4 |" +
  "G4:2 C5:2 E5:2 G5:4 A5:2 G5:2 E5:2 | D5:2 G5:2 B5:4 A5:2 G5:2 D5:4 | C6:3 A5:1 F5:2 A5:2 G5:3 F5:1 E5:2 D5:2 | D5:4 E5:2 F5:2 G5:8 |";
const MENU_B =
  "E5:2 A5:2 C6:4 B5:2 A5:2 E5:4 | F5:2 A5:2 C6:4 A5:2 F5:2 C5:4 | G5:2 E5:2 C5:2 E5:2 G5:2 C6:2 E6:4 | D6:4 B5:2 G5:2 D5:8 |" +
  "C6:2 B5:2 A5:2 G5:2 A5:4 E5:4 | F5:2 G5:2 A5:2 C6:2 F6:4 E6:2 D6:2 | D6:3 C6:1 B5:2 A5:2 G5:2 A5:2 B5:2 D6:2 | C6:6 r:2 G5:2 A5:2 B5:2 D6:2 |";

const ACADEMY_A = "C5:2 F5:2 A5:2 F5:2 C5:2 F5:2 A5:4 | Bb5:2 A5:2 G5:2 F5:2 D5:4 F5:4 | E5:2 G5:2 C6:2 G5:2 E5:2 G5:2 C5:4 | F5:4 A5:2 C6:2 A5:8 |";
const ACADEMY_B = "D5:2 F5:2 A5:2 D6:2 C6:2 A5:2 F5:4 | D5:2 F5:2 Bb5:4 A5:2 G5:2 F5:4 |";

const LOST =
  "G4:2 B4:2 D5:2 G5:2 F#5:2 G5:2 A5:2 B5:2 | C6:4 B5:2 A5:2 G5:2 E5:2 C5:4 | D5:2 G5:2 B5:2 A5:2 G5:2 D5:2 B4:4 | A4:2 C#5:2 D5:2 F#5:2 A5:6 r:2 |" +
  "B5:3 A5:1 G5:2 E5:2 B4:2 E5:2 G5:4 | C#6:2 B5:2 A5:2 G5:2 E5:4 G5:4 | A5:2 C#6:2 E6:2 C#6:2 A5:2 E5:2 C#5:4 | D5:4 F#5:4 A5:4 r:4 |" +
  "G4:2 B4:2 D5:2 G5:2 F#5:2 G5:2 A5:2 B5:2 | E6:4 D6:2 C6:2 B5:2 A5:2 G5:4 | F#5:2 B5:2 D6:4 C#6:2 B5:2 F#5:4 | G5:2 F#5:2 E5:2 B4:2 E5:4 G5:4 |" +
  "C6:2 B5:2 A5:2 G5:2 A5:2 C#6:2 E6:4 | D6:4 A5:2 F#5:2 D5:2 E5:2 F#5:2 A5:2 | G5:6 B5:2 D6:4 B5:4 | A5:2 G5:2 F#5:2 E5:2 D5:4 r:4 |";

const FROZEN =
  "E5:6 C5:2 A5:8 | G5:4 F5:4 E5:4 C5:4 | D5:6 E5:2 G5:8 | B4:8 D5:4 r:4 |" +
  "E5:6 C5:2 A5:6 B5:2 | C6:4 B5:4 A5:4 E5:4 | F5:6 E5:2 D5:4 A4:4 | G#4:8 B4:4 r:4 |" +
  "A5:4 C6:4 F6:6 E6:2 | D6:8 B5:4 G5:4 | E6:6 D6:2 B5:4 G5:4 | A5:12 r:4 |" +
  "F5:4 A5:4 D6:4 C6:4 | B5:6 A5:2 G5:4 D5:4 | E5:4 F5:4 A5:4 C6:4 | B5:8 G#5:4 E5:4 |";

const INFERNO =
  "D5:2 D5:1 D5:1 F5:2 D5:2 A5:4 G5:2 F5:2 | E5:2 F5:2 E5:2 D5:2 C#5:4 D5:4 | D5:2 D5:1 D5:1 F5:2 D5:2 Bb5:4 A5:2 G5:2 | A5:2 G5:2 F5:2 E5:2 G5:4 C5:4 |" +
  "D6:4 C6:2 A5:2 F5:2 A5:2 D6:4 | E6:2 D6:2 C6:2 A5:2 F5:4 E5:4 | G5:2 Bb5:2 D6:2 Bb5:2 G5:2 D5:2 Bb4:4 | A4:2 C#5:2 E5:2 G5:2 A5:4 C#6:4 |" +
  "D6:4 F6:4 E6:2 D6:2 C6:4 | E6:4 G6:4 F6:2 E6:2 C6:4 | D6:3 C6:1 A5:2 F5:2 D5:2 F5:2 A5:4 | G5:2 F5:2 E5:2 F5:2 D5:8 |" +
  "F5:2 Bb5:2 D6:2 Bb5:2 F6:4 D6:4 | G5:2 C6:2 E6:2 C6:2 G6:4 E6:4 | C#6:4 E6:4 A6:4 G6:2 E6:2 | C#6:2 A5:2 G5:2 E5:2 C#5:2 E5:2 G5:2 A5:2 |";

const BOSS =
  "E5:1 E5:1 r:1 E5:1 G5:2 E5:2 B5:2 A5:2 G5:2 F#5:2 | E5:2 F#5:2 G5:2 A5:2 B5:4 E6:4 | E5:1 E5:1 r:1 E5:1 G5:2 E5:2 C6:2 B5:2 A5:2 G5:2 | F#5:2 A5:2 D6:4 C6:2 A5:2 F#5:4 |" +
  "B5:2 B5:1 A5:1 G5:2 E5:2 B5:2 C6:2 B5:2 A5:2 | G5:2 A5:2 B5:2 E6:2 D6:2 B5:2 G5:4 | C6:2 B5:2 A5:2 G5:2 E5:2 G5:2 C6:4 | D#6:4 B5:2 F#5:2 D#5:4 B4:4 |" +
  "A5:2 C6:2 E6:4 D6:2 C6:2 A5:4 | B5:2 D#6:2 F#6:4 E6:2 D#6:2 B5:4 | G6:4 F#6:2 E6:2 B5:4 G5:4 | E6:2 D6:2 C6:2 B5:2 C6:2 D6:2 E6:4 |" +
  "E6:4 C6:4 A5:4 C6:4 | F#6:4 D#6:4 B5:4 D#6:4 | G6:2 F#6:2 E6:2 D6:2 C6:2 B5:2 A5:2 G5:2 | F#5:2 A5:2 B5:2 D#6:2 F#6:4 B5:4 |";

const TRACKS: Record<MusicTrack, TrackDef> = {
  // C major hero theme: A (statement) + B (lift to the relative minor and a high climb), 16 bars.
  menu: {
    bpm: 140, loop: true,
    chords: ["C", "G", "Am", "F", "C", "G", "F", "G", "Am", "F", "C", "G", "Am", "F", "G", "C G"],
    lead: MENU_A + MENU_B, leadDuty: 0.25, leadAltDuty: 0.5, leadGate: 0.85, leadVol: 0.16,
    arp: "up16", arpVol: 0.05, bass: "octave8", bassVol: 0.22,
    drums: ["k.h.s.h.k.k.s.h.", "k.h.s.h.k.h.s.hh"], fill: "k.h.s.s.k.s.sss.", drumVol: 0.5, echo: 0.22,
  },
  // F major, bouncy and staccato, 16 bars (A B A B').
  academy: {
    bpm: 118, loop: true,
    chords: ["F", "Bb", "C", "F", "Dm", "Bb", "C", "C7", "F", "Bb", "C", "F", "Dm", "Bb", "C", "F"],
    lead:
      ACADEMY_A + ACADEMY_B + "G5:2 A5:2 Bb5:2 G5:2 E5:2 C5:2 E5:2 G5:2 | C6:4 Bb5:4 G5:4 E5:4 |" +
      ACADEMY_A + ACADEMY_B + "G5:2 E5:2 C5:2 E5:2 G5:2 C6:2 Bb5:2 G5:2 | F5:4 C5:2 A4:2 F4:8 |",
    leadDuty: 0.5, leadAltDuty: 0.25, leadGate: 0.55, leadVol: 0.14,
    arp: "stab", arpVol: 0.035, bass: "walk4", bassVol: 0.24,
    drums: ["k...s...k.k.s...", "k...s...k...s.h."], fill: "k...s...k.s.s.ss", drumVol: 0.4, echo: 0.12,
  },
  // G major with a Lydian C# for an "alien" brightness, 16 bars.
  lost: {
    bpm: 132, loop: true,
    chords: ["G", "C", "G", "D", "Em", "C", "A", "D", "G", "C", "Bm", "Em", "C", "D", "G", "D"],
    lead: LOST, leadDuty: 0.125, leadAltDuty: 0.25, leadGate: 0.8, leadVol: 0.17,
    arp: "updown16", arpVol: 0.045, bass: "root8", bassVol: 0.23,
    drums: ["x.h.s.h.x.h.s.hk", "x.h.s.hkx.h.s.h."], fill: "x.h.s.h.k.s.s.ss", drumVol: 0.45, echo: 0.2,
  },
  // A minor, 96 bpm, sparse lead over bell arpeggios, 16 bars.
  frozen: {
    bpm: 96, loop: true,
    chords: ["Am", "Fmaj7", "C", "G", "Am", "Fmaj7", "Dm", "E", "F", "G", "Em", "Am", "Dm", "G", "Fmaj7", "E"],
    lead: FROZEN, leadDuty: 0.5, leadGate: 0.92, leadVol: 0.12,
    arp: "bell8", arpVol: 0.07, bass: "whole", bassVol: 0.22,
    drums: ["k.......h.......", "k.......h...h..."], drumVol: 0.25, echo: 0.32,
  },
  // D minor, 150 bpm, driving gallop with a Phrygian-tinged riff, 16 bars.
  inferno: {
    bpm: 150, loop: true,
    chords: ["Dm", "Dm", "Bb", "C", "Dm", "Dm", "Gm", "A", "Bb", "C", "Dm", "Dm", "Bb", "C", "A", "A7"],
    lead: INFERNO, leadDuty: 0.25, leadAltDuty: 0.125, leadGate: 0.8, leadVol: 0.15,
    arp: "up16", arpVol: 0.04, bass: "gallop", bassVol: 0.25,
    drums: ["k.hsk.h.k.hsk.hs", "k.hsk.hkk.hsk.ss"], fill: "k.s.k.s.kssskss.", drumVol: 0.55, echo: 0.15,
  },
  // E minor, 168 bpm, relentless 16th bass and snare-heavy drums, 16 bars.
  boss: {
    bpm: 168, loop: true,
    chords: ["Em", "Em", "C", "D", "Em", "Em", "C", "B", "Am", "B", "Em", "C", "Am", "B", "C", "B7"],
    lead: BOSS, leadDuty: 0.125, leadAltDuty: 0.25, leadGate: 0.85, leadVol: 0.16,
    arp: "updown16", arpVol: 0.04, bass: "pulse4", bassVol: 0.25,
    drums: ["k.hsk.hsk.hsk.hs", "kkhsk.hskkhsk.ss"], fill: "ksssksssksssssss", drumVol: 0.6, echo: 0.12,
  },
  // One-shot fanfare in C, 4 bars at 150 bpm ≈ 6.4 s.
  victory: {
    bpm: 150, loop: false,
    chords: ["C", "F", "G", "C"],
    lead: "G4:1 C5:1 E5:1 G5:1 C6:4 G5:2 C6:2 E6:4 | F5:2 A5:2 C6:2 F6:4 E6:2 D6:2 C6:2 | B5:2 C6:2 D6:2 G6:4 F6:2 E6:2 D6:2 | C6:2 E6:2 G6:12 |",
    leadDuty: 0.25, leadGate: 0.9, leadVol: 0.17,
    arp: "stab", arpVol: 0.05, bass: "octave8", bassVol: 0.24,
    drums: ["c...s...k.k.s...", "k...s...k.k.s.ss", "k...s...k.k.sss.", "c..............."], drumVol: 0.5, echo: 0.2,
  },
  // One-shot sad jingle: chromatic sigh into C minor, 2 bars at 160 bpm ≈ 3 s.
  gameover: {
    bpm: 160, loop: false,
    chords: ["Ab", "Cm"],
    lead: "G5:2 F#5:2 F5:2 E5:4 r:2 Eb5:4 | D5:3 C#5:1 C5:12 |",
    leadDuty: 0.5, leadGate: 0.9, leadVol: 0.15,
    arp: "none", arpVol: 0, bass: "whole", bassVol: 0.22,
    drums: ["k...............", "k..............."], drumVol: 0.3, echo: 0.25,
  },
};

// ───────────────────────────── compile ─────────────────────────────

const NOTE_PC: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
function noteToMidi(n: string): number | null {
  const m = /^([A-G])(#|b)?(-?\d)$/.exec(n);
  if (!m) return null;
  return 12 * (Number(m[3]) + 1) + NOTE_PC[m[1]] + (m[2] === "#" ? 1 : m[2] === "b" ? -1 : 0);
}
const CHORD_IV: Record<string, number[]> = {
  "": [0, 4, 7], m: [0, 3, 7], "7": [0, 4, 7, 10], m7: [0, 3, 7, 10], maj7: [0, 4, 7, 11], sus4: [0, 5, 7], dim: [0, 3, 6],
};
function parseChord(c: string): { root: number; iv: number[] } {
  const m = /^([A-G])(#|b)?(maj7|m7|sus4|dim|m|7)?$/.exec(c);
  if (!m) return { root: 0, iv: CHORD_IV[""] };
  const root = (NOTE_PC[m[1]] + (m[2] === "#" ? 1 : m[2] === "b" ? -1 : 0) + 12) % 12;
  return { root, iv: CHORD_IV[m[3] ?? ""] };
}

interface Ev { kind: "lead" | "arp" | "bass" | "drum"; midi: number; dur: number; vol: number; drum?: string; duty?: number }
interface Compiled { def: TrackDef; steps: Ev[][]; length: number; stepDur: number }

function compile(def: TrackDef): Compiled {
  const bars = def.chords.length;
  const length = bars * 16;
  const steps: Ev[][] = Array.from({ length }, () => []);
  // lead
  let pos = 0;
  let last: Ev | null = null;
  const half = length / 2;
  for (const tok of def.lead.replace(/\|/g, " ").split(/\s+/).filter(Boolean)) {
    const [name, d] = tok.split(":");
    const dur = Number(d ?? 2);
    if (name === "~" && last) last.dur += dur;
    else if (name !== "r") {
      const midi = noteToMidi(name);
      if (midi !== null && pos < length) {
        const duty = def.leadAltDuty && pos >= half ? def.leadAltDuty : def.leadDuty;
        last = { kind: "lead", midi, dur, vol: def.leadVol, duty };
        steps[pos].push(last);
      }
    } else last = null;
    pos += dur;
  }
  if (pos !== length && process.env.NODE_ENV !== "production") {
    console.warn(`[cosmicAudio] lead length ${pos} ≠ ${length} sixteenths`);
  }
  // harmony, bass, drums per bar
  for (let b = 0; b < bars; b++) {
    const parts = def.chords[b].split(" ");
    const span = 16 / parts.length;
    parts.forEach((cs, pi) => {
      const { root, iv } = parseChord(cs);
      const s0 = b * 16 + pi * span;
      let bass = 48 + root;
      if (bass > 52) bass -= 12;
      const fifth = bass + 7;
      const tones = iv.map((i) => 60 + root + i);
      if (tones[0] > 66) for (let i = 0; i < tones.length; i++) tones[i] -= 12;
      const arpSeq = [...tones.slice(0, 3), tones[0] + 12];
      for (let k = 0; k < span; k++) {
        const s = s0 + k;
        // bass
        switch (def.bass) {
          case "root8": if (k % 2 === 0) steps[s].push({ kind: "bass", midi: k % 8 === 6 ? fifth : bass, dur: 1.6, vol: def.bassVol }); break;
          case "octave8": if (k % 2 === 0) steps[s].push({ kind: "bass", midi: k % 4 === 2 ? bass + 12 : bass, dur: 1.6, vol: def.bassVol }); break;
          case "gallop": if (k % 4 !== 1) steps[s].push({ kind: "bass", midi: k % 8 === 6 ? bass + 12 : bass, dur: 0.9, vol: def.bassVol }); break;
          case "pulse4": steps[s].push({ kind: "bass", midi: k % 4 === 0 ? bass : k % 4 === 2 ? bass + 12 : bass, dur: 0.8, vol: def.bassVol * (k % 4 === 0 ? 1 : 0.75) }); break;
          case "walk4": if (k % 4 === 0) steps[s].push({ kind: "bass", midi: [bass, bass + 4 + (iv[1] === 3 ? -1 : 0), fifth, bass + 9][(k / 4) % 4], dur: 2.5, vol: def.bassVol }); break;
          case "whole": if (k === 0) steps[s].push({ kind: "bass", midi: bass, dur: span * 0.95, vol: def.bassVol }); if (k === span / 2 && span === 16) steps[s].push({ kind: "bass", midi: fifth, dur: 7.5, vol: def.bassVol * 0.8 }); break;
        }
        // harmony
        switch (def.arp) {
          case "up16": steps[s].push({ kind: "arp", midi: arpSeq[k % 4] + 12, dur: 0.8, vol: def.arpVol }); break;
          case "updown16": { const seq = [0, 1, 2, 3, 2, 1]; steps[s].push({ kind: "arp", midi: arpSeq[seq[k % 6]] + 12, dur: 0.8, vol: def.arpVol }); break; }
          case "bell8": if (k % 2 === 0) { const seq = [0, 1, 2, 3, 2, 3, 1, 2]; steps[s].push({ kind: "arp", midi: arpSeq[seq[(k / 2) % 8]] + 12, dur: 3, vol: def.arpVol }); } break;
          case "stab": if (k % 4 === 2) tones.slice(0, 3).forEach((t) => steps[s].push({ kind: "arp", midi: t, dur: 0.9, vol: def.arpVol })); break;
        }
      }
    });
    const useFill = def.fill && (b % 8 === 7 || b === bars - 1) && def.loop;
    const pat = useFill ? def.fill! : def.drums[b % def.drums.length];
    for (let k = 0; k < 16; k++) {
      const ch = pat[k];
      if (ch && ch !== ".") steps[b * 16 + k].push({ kind: "drum", midi: 0, dur: 1, vol: def.drumVol, drum: ch });
    }
  }
  return { def, steps, length, stepDur: 60 / def.bpm / 4 };
}

/** Dev check: returns tracks whose lead line does not fill exactly the bars given by its chords. */
export function validateTracks(): { track: MusicTrack; leadSteps: number; expected: number }[] {
  const out: { track: MusicTrack; leadSteps: number; expected: number }[] = [];
  for (const t of MUSIC_TRACKS) {
    const def = TRACKS[t];
    const total = def.lead.replace(/\|/g, " ").split(/\s+/).filter(Boolean).reduce((a, tok) => a + Number(tok.split(":")[1] ?? 2), 0);
    if (total !== def.chords.length * 16) out.push({ track: t, leadSteps: total, expected: def.chords.length * 16 });
  }
  return out;
}

// ───────────────────────────── engine ─────────────────────────────

const mtof = (m: number) => 440 * Math.pow(2, (m - 69) / 12);
const SAMPLES: Partial<Record<SfxId, string>> = {
  click: "/assets/cosmic-run/audio/ui-click.ogg",
  select: "/assets/cosmic-run/audio/ui-select.ogg",
  back: "/assets/cosmic-run/audio/ui-back.ogg",
  portal: "/assets/cosmic-run/audio/portal-warp.mp3",
  powerupActivate: "/assets/cosmic-run/audio/powerup-activate.mp3",
};
const MAX_VOICES = 14;
const SFX_GAP_MS: Partial<Record<SfxId, number>> = { step: 70, crystal: 30, land: 60, bump: 60, meteor: 80, icicle: 60, lavaBurst: 90 };

interface Player {
  track: MusicTrack;
  c: Compiled;
  bus: GainNode;
  echoIn: GainNode;
  nodes: AudioNode[];
  step: number;
  next: number;
  done: boolean;
}

class CosmicAudio {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private musicGain: GainNode | null = null;
  private duckGain: GainNode | null = null;
  private sfxGain: GainNode | null = null;
  private noise: AudioBuffer | null = null;
  private waves = new Map<number, PeriodicWave>();
  private players: Player[] = [];
  private analyser: AnalyserNode | null = null;
  private compiled = new Map<MusicTrack, Compiled>();
  private current: Player | null = null;
  private timer: ReturnType<typeof setInterval> | null = null;
  private voices: number[] = [];
  private lastSfx = new Map<SfxId, number>();
  private buffers = new Map<SfxId, AudioBuffer>();
  private musicVol = 0.6;
  private sfxVol = 0.8;
  private paused = false;
  private hiddenSuspended = false;
  private pendingTrack: MusicTrack | null = null;

  unlock(): void {
    if (typeof window === "undefined") return;
    if (this.ctx) {
      if (this.ctx.state === "suspended" && !this.hiddenSuspended) void this.ctx.resume();
      return;
    }
    const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AC) return;
    const ctx = new AC();
    this.ctx = ctx;
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -14;
    comp.ratio.value = 4;
    comp.connect(ctx.destination);
    this.master = ctx.createGain();
    this.master.gain.value = 0.9;
    this.master.connect(comp);
    this.duckGain = ctx.createGain();
    this.duckGain.gain.value = this.paused ? 0.25 : 1;
    this.duckGain.connect(this.master);
    this.musicGain = ctx.createGain();
    this.musicGain.gain.value = this.curve(this.musicVol);
    this.musicGain.connect(this.duckGain);
    this.sfxGain = ctx.createGain();
    this.sfxGain.gain.value = this.curve(this.sfxVol);
    this.sfxGain.connect(this.master);
    const len = ctx.sampleRate;
    this.noise = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = this.noise.getChannelData(0);
    let seed = 1337;
    for (let i = 0; i < len; i++) {
      seed = (seed * 1103515245 + 12345) & 0x7fffffff;
      d[i] = (seed / 0x7fffffff) * 2 - 1;
    }
    document.addEventListener("visibilitychange", this.onVisibility);
    void this.loadSamples();
    if (ctx.state === "suspended") void ctx.resume();
    if (this.pendingTrack) {
      const t = this.pendingTrack;
      this.pendingTrack = null;
      this.playMusic(t);
    }
  }

  private onVisibility = () => {
    const ctx = this.ctx;
    if (!ctx) return;
    if (document.hidden) {
      if (ctx.state === "running") {
        this.hiddenSuspended = true;
        void ctx.suspend();
      }
    } else if (this.hiddenSuspended) {
      this.hiddenSuspended = false;
      void ctx.resume();
    }
  };

  private async loadSamples() {
    const ctx = this.ctx;
    if (!ctx) return;
    await Promise.all(
      (Object.entries(SAMPLES) as [SfxId, string][]).map(async ([id, url]) => {
        try {
          const res = await fetch(url);
          if (!res.ok) return;
          const buf = await ctx.decodeAudioData(await res.arrayBuffer());
          this.buffers.set(id, buf);
        } catch {
          // keep the synthesised fallback (e.g. a browser without Ogg Vorbis)
        }
      }),
    );
  }

  private curve(v: number) {
    const c = Math.max(0, Math.min(1, v));
    return c * c;
  }

  setMusicVolume(v: number): void {
    this.musicVol = Math.max(0, Math.min(1, v));
    if (this.ctx && this.musicGain) this.musicGain.gain.setTargetAtTime(this.curve(this.musicVol), this.ctx.currentTime, 0.04);
  }
  setSfxVolume(v: number): void {
    this.sfxVol = Math.max(0, Math.min(1, v));
    if (this.ctx && this.sfxGain) this.sfxGain.gain.setTargetAtTime(this.curve(this.sfxVol), this.ctx.currentTime, 0.04);
  }
  getVolumes(): { music: number; sfx: number } {
    return { music: this.musicVol, sfx: this.sfxVol };
  }
  setPaused(p: boolean): void {
    this.paused = p;
    if (this.ctx && this.duckGain) this.duckGain.gain.setTargetAtTime(p ? 0.25 : 1, this.ctx.currentTime, 0.08);
  }
  /** Dev/test helper: context state, live players and an analyser tapped off the master bus. */
  debugTap(): { state: AudioContextState | "none"; players: number; voices: number; analyser: AnalyserNode | null } {
    const ctx = this.ctx;
    if (!ctx || !this.master) return { state: "none", players: 0, voices: 0, analyser: null };
    if (!this.analyser) {
      this.analyser = ctx.createAnalyser();
      this.analyser.fftSize = 2048;
      this.master.connect(this.analyser);
    }
    return { state: ctx.state, players: this.players.filter((p) => !p.done).length, voices: this.voices.filter((e) => e > ctx.currentTime).length, analyser: this.analyser };
  }
  get currentTrack(): MusicTrack | null {
    return this.current && !this.current.done ? this.current.track : null;
  }

  // ── music ──
  private wave(duty: number): PeriodicWave {
    const ctx = this.ctx!;
    let w = this.waves.get(duty);
    if (!w) {
      const n = 48;
      const real = new Float32Array(n);
      const imag = new Float32Array(n);
      for (let k = 1; k < n; k++) real[k] = (2 / (k * Math.PI)) * Math.sin(k * Math.PI * duty);
      w = ctx.createPeriodicWave(real, imag);
      this.waves.set(duty, w);
    }
    return w;
  }

  playMusic(track: MusicTrack): void {
    const ctx = this.ctx;
    if (!ctx || !this.musicGain) {
      this.pendingTrack = track;
      return;
    }
    if (this.current && this.current.track === track && !this.current.done) return;
    this.fadeOutCurrent(0.6);
    let c = this.compiled.get(track);
    if (!c) {
      c = compile(TRACKS[track]);
      this.compiled.set(track, c);
    }
    const bus = ctx.createGain();
    const now = ctx.currentTime;
    bus.gain.setValueAtTime(0.0001, now);
    bus.gain.exponentialRampToValueAtTime(1, now + 0.6);
    bus.connect(this.musicGain);
    // tempo-synced echo (dotted eighth) for the lead
    const echoIn = ctx.createGain();
    echoIn.gain.value = c.def.echo;
    const delay = ctx.createDelay(1);
    delay.delayTime.value = c.stepDur * 3;
    const fb = ctx.createGain();
    fb.gain.value = 0.32;
    const lp = ctx.createBiquadFilter();
    lp.type = "lowpass";
    lp.frequency.value = 2400;
    echoIn.connect(delay);
    delay.connect(lp).connect(fb).connect(delay);
    lp.connect(bus);
    const p: Player = { track, c, bus, echoIn, nodes: [bus, echoIn, delay, fb, lp], step: 0, next: now + 0.08, done: false };
    this.players.push(p);
    this.current = p;
    this.ensureTimer();
  }

  stopMusic(fade = 0.6): void {
    this.pendingTrack = null;
    this.fadeOutCurrent(fade);
    this.current = null;
  }

  private fadeOutCurrent(fade: number) {
    const ctx = this.ctx;
    const p = this.current;
    if (!ctx || !p) return;
    const now = ctx.currentTime;
    p.bus.gain.cancelScheduledValues(now);
    p.bus.gain.setValueAtTime(Math.max(0.0001, p.bus.gain.value), now);
    p.bus.gain.exponentialRampToValueAtTime(0.0001, now + Math.max(0.02, fade));
    p.done = true;
    const nodes = p.nodes;
    setTimeout(() => {
      nodes.forEach((n) => n.disconnect());
      this.players = this.players.filter((x) => x !== p);
    }, (fade + 0.5) * 1000);
  }

  private ensureTimer() {
    if (this.timer) return;
    this.timer = setInterval(() => this.tick(), 25);
  }

  private tick() {
    const ctx = this.ctx;
    if (!ctx) return;
    const active = this.players.filter((p) => !p.done);
    if (active.length === 0 && this.players.length === 0) {
      if (this.timer) clearInterval(this.timer);
      this.timer = null;
      return;
    }
    if (ctx.state !== "running") return;
    const horizon = ctx.currentTime + 0.14;
    for (const p of active) {
      if (p.next < ctx.currentTime - 0.05) p.next = ctx.currentTime + 0.02; // timer was throttled: resync, keep position
      while (p.next < horizon && !p.done) {
        for (const ev of p.c.steps[p.step]) this.playEvent(p, ev, p.next);
        p.next += p.c.stepDur;
        p.step++;
        if (p.step >= p.c.length) {
          if (p.c.def.loop) p.step = 0;
          else {
            p.done = true;
            const nodes = p.nodes;
            const endIn = (p.next - ctx.currentTime + 2.5) * 1000;
            setTimeout(() => {
              nodes.forEach((n) => n.disconnect());
              this.players = this.players.filter((x) => x !== p);
            }, endIn);
          }
        }
      }
    }
  }

  private playEvent(p: Player, ev: Ev, t: number) {
    const ctx = this.ctx!;
    const sd = p.c.stepDur;
    if (ev.kind === "drum") return this.drum(ev.drum!, t, ev.vol, p.bus);
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    const f = mtof(ev.midi);
    o.frequency.value = f;
    let dur: number;
    if (ev.kind === "lead") {
      o.setPeriodicWave(this.wave(ev.duty ?? 0.25));
      dur = ev.dur * sd * p.c.def.leadGate;
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(ev.vol, t + 0.006);
      g.gain.setTargetAtTime(ev.vol * 0.7, t + 0.03, 0.08);
      g.gain.setTargetAtTime(0, t + dur, 0.025);
      if (ev.dur >= 4) {
        // delayed vibrato for held notes
        const n = Math.max(8, Math.floor(dur * 5.5 * 8));
        const curve = new Float32Array(n);
        for (let i = 0; i < n; i++) {
          const ph = i / (n - 1);
          curve[i] = Math.sin(ph * dur * 5.5 * Math.PI * 2) * 14 * Math.min(1, ph * 3);
        }
        o.detune.setValueCurveAtTime(curve, t + 0.001, dur);
      }
      g.connect(p.echoIn);
    } else if (ev.kind === "arp") {
      dur = ev.dur * sd;
      if (p.c.def.arp === "bell8") {
        o.type = "sine";
        const o2 = ctx.createOscillator();
        o2.type = "sine";
        o2.frequency.value = f * 3.01;
        const g2 = ctx.createGain();
        g2.gain.value = 0.25;
        o2.connect(g2).connect(g);
        o2.start(t);
        o2.stop(t + dur + 0.6);
        g.gain.setValueAtTime(0, t);
        g.gain.linearRampToValueAtTime(ev.vol, t + 0.004);
        g.gain.exponentialRampToValueAtTime(0.0001, t + dur + 0.5);
        dur += 0.5;
        g.connect(p.echoIn);
      } else {
        o.setPeriodicWave(this.wave(0.125));
        g.gain.setValueAtTime(ev.vol, t);
        g.gain.setTargetAtTime(0, t + dur * 0.6, 0.02);
      }
    } else {
      o.type = "triangle";
      dur = ev.dur * sd;
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(ev.vol, t + 0.004);
      g.gain.setTargetAtTime(0, t + dur, 0.02);
    }
    o.connect(g).connect(p.bus);
    o.start(t);
    o.stop(t + dur + 0.15);
  }

  private drum(ch: string, t: number, vol: number, out: AudioNode) {
    if (ch === "x") {
      this.drum("k", t, vol, out);
      this.drum("h", t, vol, out);
      return;
    }
    const ctx = this.ctx!;
    if (ch === "k") {
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.type = "sine";
      o.frequency.setValueAtTime(160, t);
      o.frequency.exponentialRampToValueAtTime(42, t + 0.12);
      g.gain.setValueAtTime(vol * 0.9, t);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.18);
      o.connect(g).connect(out);
      o.start(t);
      o.stop(t + 0.2);
      return;
    }
    const spec: Record<string, [BiquadFilterType, number, number, number]> = {
      // filter, freq, decay, level
      s: ["bandpass", 1800, 0.12, 0.5],
      h: ["highpass", 7000, 0.035, 0.18],
      o: ["highpass", 6500, 0.18, 0.16],
      c: ["highpass", 4000, 0.9, 0.25],
    };
    const sp = spec[ch];
    if (!sp) return;
    this.noiseHit(t, sp[2], sp[0], sp[1], 0.8, vol * sp[3], out);
    if (ch === "s") {
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.type = "triangle";
      o.frequency.setValueAtTime(240, t);
      o.frequency.exponentialRampToValueAtTime(140, t + 0.06);
      g.gain.setValueAtTime(vol * 0.35, t);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.08);
      o.connect(g).connect(out);
      o.start(t);
      o.stop(t + 0.1);
    }
  }

  private noiseHit(t: number, dur: number, type: BiquadFilterType, freq: number, q: number, level: number, out: AudioNode, freqEnd?: number, attack = 0.002) {
    const ctx = this.ctx!;
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    const f = ctx.createBiquadFilter();
    f.type = type;
    f.frequency.setValueAtTime(freq, t);
    if (freqEnd) f.frequency.exponentialRampToValueAtTime(freqEnd, t + dur);
    f.Q.value = q;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(level, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f).connect(g).connect(out);
    src.start(t, Math.random() * 0.5);
    src.stop(t + dur + 0.02);
  }

  // ── sfx ──
  sfx(id: SfxId, opts?: { pitch?: number; pan?: number }): void {
    const ctx = this.ctx;
    if (!ctx || !this.sfxGain || ctx.state !== "running") return;
    const nowMs = ctx.currentTime * 1000;
    const gap = SFX_GAP_MS[id];
    if (gap && nowMs - (this.lastSfx.get(id) ?? -1e9) < gap) return;
    const t = ctx.currentTime + 0.005;
    this.voices = this.voices.filter((e) => e > ctx.currentTime);
    if (this.voices.length >= MAX_VOICES && id !== "lifeLost" && id !== "bossPhase" && id !== "hurt") return;
    this.lastSfx.set(id, nowMs);

    let out: AudioNode = this.sfxGain;
    const voice = ctx.createGain();
    if (opts?.pan && typeof ctx.createStereoPanner === "function") {
      const pn = ctx.createStereoPanner();
      pn.pan.value = Math.max(-1, Math.min(1, opts.pan));
      voice.connect(pn).connect(this.sfxGain);
      out = voice;
    } else {
      voice.connect(this.sfxGain);
      out = voice;
    }
    const pitch = opts?.pitch ?? 1;
    const buf = this.buffers.get(id);
    let len: number;
    if (buf) {
      const src = ctx.createBufferSource();
      src.buffer = buf;
      src.playbackRate.value = pitch;
      const g = ctx.createGain();
      g.gain.value = id === "portal" || id === "powerupActivate" ? 0.55 : 0.7;
      src.connect(g).connect(out);
      src.start(t);
      len = buf.duration / pitch;
    } else {
      len = this.synth(id, t, pitch, out);
    }
    const end = ctx.currentTime + len + 0.1;
    this.voices.push(end);
    setTimeout(() => voice.disconnect(), (len + 0.4) * 1000);
  }

  /** Simple oscillator voice with an exponential pitch glide. */
  private tone(out: AudioNode, t: number, dur: number, f0: number, f1: number | null, vol: number, wave: OscillatorType | number = "square", attack = 0.004) {
    const ctx = this.ctx!;
    const o = ctx.createOscillator();
    if (typeof wave === "number") o.setPeriodicWave(this.wave(wave));
    else o.type = wave;
    o.frequency.setValueAtTime(f0, t);
    if (f1 !== null) o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(vol, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(out);
    o.start(t);
    o.stop(t + dur + 0.02);
    return o;
  }
  private seq(out: AudioNode, t: number, notes: number[], stepS: number, noteS: number, vol: number, wave: OscillatorType | number, pitch = 1) {
    notes.forEach((m, i) => this.tone(out, t + i * stepS, noteS, mtof(m) * pitch, null, vol, wave));
    return (notes.length - 1) * stepS + noteS;
  }

  private synth(id: SfxId, t: number, p: number, out: AudioNode): number {
    switch (id) {
      case "jump":
        this.tone(out, t, 0.16, 280 * p, 760 * p, 0.22, 0.25);
        return 0.16;
      case "land":
        this.noiseHit(t, 0.07, "lowpass", 500, 0.7, 0.35, out);
        this.tone(out, t, 0.07, 110 * p, 55, 0.2, "triangle");
        return 0.08;
      case "step":
        this.noiseHit(t, 0.03, "highpass", 2500 * (0.85 + Math.random() * 0.3) * p, 0.7, 0.08, out);
        return 0.03;
      case "crystal": {
        // bright two-note sparkle (B5 → F#6, a fifth up), plus a high glint
        this.tone(out, t, 0.07, mtof(83) * p, null, 0.16, 0.5);
        this.tone(out, t + 0.06, 0.28, mtof(90) * p, null, 0.16, 0.5);
        this.tone(out, t + 0.06, 0.3, mtof(102) * p, null, 0.04, "sine");
        return 0.36;
      }
      case "stomp":
        this.tone(out, t, 0.12, 520 * p, 110, 0.25, 0.5);
        this.noiseHit(t, 0.08, "lowpass", 900, 0.7, 0.3, out);
        this.tone(out, t + 0.07, 0.09, 880 * p, 1320 * p, 0.1, 0.25);
        return 0.17;
      case "hurt": {
        const o = this.tone(out, t, 0.36, 620 * p, 180, 0.24, 0.5);
        const ctx = this.ctx!;
        const lfo = ctx.createOscillator();
        const lg = ctx.createGain();
        lfo.frequency.value = 28;
        lg.gain.value = 60;
        lfo.connect(lg).connect(o.frequency);
        lfo.start(t);
        lfo.stop(t + 0.38);
        return 0.38;
      }
      case "lifeLost":
        return this.seq(out, t, [76, 72, 69, 67, 64, 60, 55], 0.1, 0.16, 0.2, 0.5, p) + 0.05;
      case "checkpoint":
        this.seq(out, t, [72, 76, 79, 84], 0.07, 0.12, 0.18, "triangle", p);
        this.seq(out, t + 0.02, [79, 84, 88, 91], 0.07, 0.14, 0.07, 0.125, p);
        return 0.45;
      case "portal": {
        this.tone(out, t, 0.8, 180 * p, 1500 * p, 0.14, "sine", 0.2);
        this.tone(out, t + 0.05, 0.75, 270 * p, 2200 * p, 0.06, 0.125, 0.2);
        this.noiseHit(t, 0.8, "bandpass", 400, 4, 0.2, out, 4000, 0.3);
        return 0.85;
      }
      case "powerup":
        return this.seq(out, t, [60, 64, 67, 72, 64, 67, 72, 76, 67, 72, 76, 79, 84], 0.04, 0.07, 0.15, 0.25, p);
      case "powerupActivate":
        this.tone(out, t, 0.4, 200 * p, 1600 * p, 0.16, 0.5);
        this.tone(out, t + 0.02, 0.4, 300 * p, 2400 * p, 0.06, 0.125);
        return 0.42;
      case "shieldBreak":
        this.noiseHit(t, 0.35, "highpass", 3000, 0.7, 0.3, out);
        this.seq(out, t, [96, 91, 87, 84, 79], 0.035, 0.12, 0.1, "triangle", p);
        return 0.4;
      case "bump":
        this.tone(out, t, 0.09, 150 * p, 70, 0.3, "triangle");
        this.tone(out, t, 0.05, 220 * p, 120, 0.12, 0.5);
        return 0.1;
      case "break":
        this.noiseHit(t, 0.12, "bandpass", 1200, 1.2, 0.4, out);
        this.noiseHit(t + 0.06, 0.12, "bandpass", 800, 1.2, 0.3, out);
        this.noiseHit(t + 0.13, 0.15, "bandpass", 500, 1.2, 0.25, out);
        this.tone(out, t, 0.1, 160 * p, 60, 0.15, "triangle");
        return 0.3;
      case "heart":
        this.seq(out, t, [79, 84], 0.09, 0.18, 0.18, "triangle", p);
        this.tone(out, t + 0.18, 0.3, mtof(96) * p, null, 0.04, "sine");
        return 0.48;
      case "bossHit":
        this.tone(out, t, 0.28, 240 * p, 50, 0.32, 0.5);
        this.noiseHit(t, 0.22, "lowpass", 1500, 0.7, 0.45, out, 200);
        this.tone(out, t, 0.05, 1500, 600, 0.08, 0.125);
        return 0.3;
      case "bossRoar": {
        const ctx = this.ctx!;
        const o = this.tone(out, t, 1.2, 95 * p, 60 * p, 0.2, "sawtooth", 0.08);
        const lfo = ctx.createOscillator();
        const lg = ctx.createGain();
        lfo.frequency.value = 13;
        lg.gain.value = 18;
        lfo.connect(lg).connect(o.frequency);
        lfo.start(t);
        lfo.stop(t + 1.25);
        this.tone(out, t, 1.1, 142 * p, 88 * p, 0.12, 0.25, 0.1);
        this.noiseHit(t, 1.1, "lowpass", 700, 1, 0.3, out, 250, 0.15);
        return 1.25;
      }
      case "bossPhase":
        this.noiseHit(t, 0.9, "bandpass", 300, 2, 0.3, out, 3500, 0.7);
        this.seq(out, t + 0.6, [52, 51, 50, 47], 0.12, 0.3, 0.2, 0.5, p);
        this.tone(out, t + 0.95, 0.6, 82 * p, 40, 0.3, "triangle");
        return 1.6;
      case "meteor":
        this.noiseHit(t, 0.55, "bandpass", 3500 * p, 3, 0.28, out, 250, 0.05);
        this.tone(out, t + 0.5, 0.25, 120, 40, 0.3, "triangle");
        this.noiseHit(t + 0.5, 0.25, "lowpass", 600, 0.7, 0.35, out);
        return 0.78;
      case "icicle": {
        const base = 96 + Math.floor(Math.random() * 3);
        this.seq(out, t, [base, base - 5, base + 2], 0.045, 0.12, 0.08, "triangle", p);
        this.noiseHit(t, 0.05, "highpass", 6000, 0.7, 0.12, out);
        return 0.22;
      }
      case "lavaBurst":
        this.noiseHit(t, 0.45, "lowpass", 300 * p, 6, 0.45, out, 1400 * p, 0.02);
        this.tone(out, t, 0.3, 70 * p, 140 * p, 0.15, "triangle");
        return 0.45;
      case "click":
        this.tone(out, t, 0.035, 1400 * p, null, 0.1, 0.25);
        return 0.04;
      case "select":
        this.seq(out, t, [81, 88], 0.05, 0.08, 0.12, 0.25, p);
        return 0.13;
      case "back":
        this.seq(out, t, [79, 72], 0.05, 0.08, 0.12, 0.25, p);
        return 0.13;
      case "pause":
        this.seq(out, t, [88, 84, 88, 84], 0.07, 0.06, 0.12, 0.5, p);
        return 0.3;
      case "nova":
        this.tone(out, t, 0.5, 120 * p, 2000 * p, 0.18, 0.5, 0.02);
        this.noiseHit(t + 0.35, 0.7, "lowpass", 4000, 0.7, 0.45, out, 300);
        this.seq(out, t + 0.4, [72, 76, 79, 84, 88], 0.03, 0.6, 0.07, 0.125, p);
        this.tone(out, t + 0.4, 0.6, 90, 35, 0.3, "triangle");
        return 1.1;
      case "victory":
        this.seq(out, t, [72, 76, 79, 84], 0.09, 0.14, 0.18, 0.25, p);
        this.tone(out, t + 0.36, 0.5, mtof(88) * p, null, 0.16, 0.25);
        this.tone(out, t + 0.36, 0.5, mtof(91) * p, null, 0.08, 0.125);
        return 0.88;
      case "gameover":
        return this.seq(out, t, [67, 66, 65, 60], 0.18, 0.3, 0.18, 0.5, p);
    }
  }
}

export const cosmicAudio = new CosmicAudio();
