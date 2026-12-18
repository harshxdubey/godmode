// The Alien Commander. Same rule as Conquest defences and Doomsday story events: code lists the legal choices,
// a decider (today a scripted one; later Gemini via the server) may pick ONE id, and applyCommanderChoice()
// refuses anything that isn't on the list. The commander never touches damage numbers, health or score.

export type CommanderBeat = "plaza_wave" | "warden_phase2" | "capture";

export type CommanderChoiceId =
  // plaza wave compositions
  | "drone_swarm"
  | "guardian_line"
  | "mixed_assault"
  // Warden tactics when it drops below two thirds
  | "summon_drones"
  | "shield_wall"
  | "rapid_volley"
  // pressure while the player holds the beacon
  | "flank_drones"
  | "heavy_escort";

export interface CommanderChoice {
  id: CommanderChoiceId;
  beat: CommanderBeat;
  /** What the HUD says, in-fiction. */
  line: string;
}

export const COMMANDER_CHOICES: CommanderChoice[] = [
  { id: "drone_swarm", beat: "plaza_wave", line: "Swarm protocol. Flank the intruder." },
  { id: "guardian_line", beat: "plaza_wave", line: "Guardians forward. Hold the line." },
  { id: "mixed_assault", beat: "plaza_wave", line: "Combined assault. Leave no cover." },
  { id: "summon_drones", beat: "warden_phase2", line: "Warden, call the hive." },
  { id: "shield_wall", beat: "warden_phase2", line: "Warden, raise your aegis." },
  { id: "rapid_volley", beat: "warden_phase2", line: "Warden, overcharge your cannons." },
  { id: "flank_drones", beat: "capture", line: "They are at the beacon. Strike from the sides." },
  { id: "heavy_escort", beat: "capture", line: "Send a guardian. Crush the beacon team." },
];

export interface PlayerProfile {
  shots: number;
  hits: number;
  /** Average distance of the player's kills, metres. */
  avgKillDistance: number;
  dodges: number;
  novas: number;
}

/** The ids a decider may choose from at this beat. */
export function legalCommanderChoices(beat: CommanderBeat): CommanderChoiceId[] {
  return COMMANDER_CHOICES.filter((c) => c.beat === beat).map((c) => c.id);
}

/** Validates a proposed id. Returns the choice, or null for anything unknown or not legal right now. */
export function applyCommanderChoice(beat: CommanderBeat, proposed: unknown): CommanderChoice | null {
  if (typeof proposed !== "string") return null;
  if (!legalCommanderChoices(beat).includes(proposed as CommanderChoiceId)) return null;
  return COMMANDER_CHOICES.find((c) => c.id === proposed) ?? null;
}

/** Deterministic, offline decider (labelled "Scripted" in the HUD). Reacts to how the player has been fighting. */
export function scriptedCommander(beat: CommanderBeat, p: PlayerProfile): CommanderChoiceId {
  const accuracy = p.shots > 0 ? p.hits / p.shots : 0;
  if (beat === "plaza_wave") {
    if (p.avgKillDistance > 16) return "drone_swarm"; // a sniper gets flanked by fast fliers
    if (p.avgKillDistance > 0 && p.avgKillDistance < 9) return "guardian_line"; // a brawler meets heavies
    return "mixed_assault";
  }
  if (beat === "warden_phase2") {
    if (accuracy > 0.55) return "shield_wall"; // accurate players face a shield window
    if (p.dodges >= 6) return "rapid_volley"; // dodgers face denser fire
    return "summon_drones";
  }
  return p.novas >= 2 ? "flank_drones" : "heavy_escort";
}
