// Cosmic Run — local RAG knowledge base. Pure TypeScript, no network, no Math.random, no Date.
//
// Short factual entries the Level Architect / World Forge prompts retrieve from (see retrieve.ts). Every jump number is
// COMPUTED from PHYS at module load, so the text can never drift from the real physics in ../physics.ts. If you change
// a constant there, these entries (and tests/cosmic-rag.test.ts) follow automatically.
//
// Ids are stable, dot/kebab style (`phys.jump.max-height`). Never rename an id: prompts and tests refer to them.

import { PHYS, TILE } from "../physics";

export type WorldId = "academy" | "lost" | "frozen" | "inferno";
export type KnowledgeWorld = WorldId | "any";
export type KnowledgeTopic =
  | "physics"
  | "movement"
  | "platforms"
  | "enemies"
  | "worlds"
  | "design"
  | "difficulty"
  | "checkpoints"
  | "powerups"
  | "lore"
  | "bosses"
  | "accessibility";

export const KNOWLEDGE_TOPICS: readonly KnowledgeTopic[] = [
  "physics",
  "movement",
  "platforms",
  "enemies",
  "worlds",
  "design",
  "difficulty",
  "checkpoints",
  "powerups",
  "lore",
  "bosses",
  "accessibility",
];

export interface KnowledgeEntry {
  id: string;
  title: string;
  topic: KnowledgeTopic;
  worlds: KnowledgeWorld[];
  tags: string[];
  text: string;
}

// ---------------------------------------------------------------------------------------------------------------------
// Jump numbers, derived analytically from PHYS (continuous motion, maxFall cap respected). The fixed-step sim lands
// within a few px of these; the level validator (validate.ts) is still the final authority on reachability.

export interface JumpProfile {
  /** horizontal speed held during the jump, px/s */
  speed: number;
  /** take-off speed, px/s (includes the run bonus and any jump multiplier) */
  v0: number;
  /** effective gravity, px/s² */
  g: number;
  /** apex height above the take-off surface, px */
  apexPx: number;
  /** seconds from take-off to apex */
  riseTime: number;
  /** seconds from take-off back to the same height (flat landing) */
  airTime: number;
  /** horizontal distance covered during airTime at `speed`, px */
  reachPx: number;
}

export function jumpProfile(speed: number, gravityScale = 1, jumpScale = 1): JumpProfile {
  const runFrac = Math.min(1, Math.abs(speed) / PHYS.runSpeed);
  const v0 = (PHYS.jumpVelocity + PHYS.runJumpBonus * runFrac) * jumpScale;
  const g = PHYS.gravity * gravityScale;
  const apexPx = (v0 * v0) / (2 * g);
  const riseTime = v0 / g;
  // falling back down: accelerate until maxFall, then constant speed
  const capTime = PHYS.maxFall / g;
  const capDist = (PHYS.maxFall * PHYS.maxFall) / (2 * g);
  const fallTime = apexPx <= capDist ? Math.sqrt((2 * apexPx) / g) : capTime + (apexPx - capDist) / PHYS.maxFall;
  const airTime = riseTime + fallTime;
  return { speed, v0, g, apexPx, riseTime, airTime, reachPx: Math.abs(speed) * airTime };
}

/** Highest ledge (in whole tiles) that can be landed on comfortably: apex minus a 12 px safety margin. */
export function safeClimbTiles(p: JumpProfile) {
  return Math.max(0, Math.floor((p.apexPx - 12) / TILE));
}
/** Widest gap (in whole tiles) a level should ask for: 80 % of the flat reach. */
export function safeGapTiles(p: JumpProfile) {
  return Math.max(0, Math.floor((p.reachPx * 0.8) / TILE));
}

export const JUMP = {
  stand: jumpProfile(0),
  walk: jumpProfile(PHYS.walkSpeed),
  run: jumpProfile(PHYS.runSpeed),
  lowWalk: jumpProfile(PHYS.walkSpeed, PHYS.lowGravity),
  lowRun: jumpProfile(PHYS.runSpeed, PHYS.lowGravity),
  jetWalk: jumpProfile(PHYS.walkSpeed, 1, PHYS.jetBoost),
  jetRun: jumpProfile(PHYS.runSpeed, 1, PHYS.jetBoost),
  updraftRun: jumpProfile(PHYS.runSpeed, PHYS.updraftGravity),
  /** tap jump: released at once, upward speed multiplied by jumpCut */
  hopApexPx: (PHYS.jumpVelocity * PHYS.jumpCut) ** 2 / (2 * PHYS.gravity),
  stompApexPx: PHYS.stompBounce ** 2 / (2 * PHYS.gravity),
  stompHeldApexPx: PHYS.stompBounceHeld ** 2 / (2 * PHYS.gravity),
} as const;

/** "69 px (4.3 tiles)" — the one formatting rule used for every distance in the knowledge text. */
export function fmtPx(px: number) {
  return `${Math.round(px)} px (${(px / TILE).toFixed(1)} tiles)`;
}
/** "0.61 s" */
export function fmtS(s: number) {
  return `${s.toFixed(2)} s`;
}

const J = JUMP;

// ---------------------------------------------------------------------------------------------------------------------

export const KNOWLEDGE: KnowledgeEntry[] = [
  // ---------------- physics
  {
    id: "phys.units",
    title: "Units, tile size and fixed step",
    topic: "physics",
    worlds: ["any"],
    tags: ["units", "tile", "grid", "fixed-step", "determinism"],
    text: `Cosmic Run measures everything in pixels and seconds; one tile is ${TILE} px. The simulation runs at a fixed 60 Hz and the same stepBody() function moves the player in the game and in the level validator. Gravity is ${PHYS.gravity} px/s² and falling speed is capped at ${PHYS.maxFall} px/s. Level geometry must be expressed in whole tiles.`,
  },
  {
    id: "phys.jump.max-height",
    title: "Maximum jump height",
    topic: "physics",
    worlds: ["any"],
    tags: ["jump", "height", "apex", "ledge", "climb"],
    text: `A standing jump peaks at ${fmtPx(J.stand.apexPx)}, a walking jump at ${fmtPx(J.walk.apexPx)} and a full-speed running jump at ${fmtPx(J.run.apexPx)}. Running adds up to ${PHYS.runJumpBonus} px/s of take-off speed. Comfortable ledge heights are at most ${safeClimbTiles(J.walk)} tiles when walking and ${safeClimbTiles(J.run)} tiles with a run-up. Never require the exact apex.`,
  },
  {
    id: "phys.jump.air-time",
    title: "Jump air time",
    topic: "physics",
    worlds: ["any"],
    tags: ["jump", "air", "time", "timing", "hang"],
    text: `A walking jump stays airborne for ${fmtS(J.walk.airTime)} on flat ground and reaches its apex after ${fmtS(J.walk.riseTime)}. A running jump stays airborne for ${fmtS(J.run.airTime)}. Timed hazards (flame jets, crumbling platforms) must give windows longer than one jump's air time.`,
  },
  {
    id: "phys.jump.max-distance",
    title: "Maximum horizontal jump distance",
    topic: "physics",
    worlds: ["any"],
    tags: ["jump", "gap", "distance", "reach", "pit", "width"],
    text: `On flat ground a walking jump covers ${fmtPx(J.walk.reachPx)} and a full running jump covers ${fmtPx(J.run.reachPx)}. Design gaps at no more than ${safeGapTiles(J.walk)} tiles for walking jumps and ${safeGapTiles(J.run)} tiles for running jumps; wider gaps need a power-up, a platform or a low-gravity zone. Gaps that land lower than take-off can be slightly wider; gaps that land higher must be narrower.`,
  },
  {
    id: "phys.jump.variable",
    title: "Variable jump height",
    topic: "physics",
    worlds: ["any"],
    tags: ["jump", "variable", "hop", "tap", "release", "cut"],
    text: `Releasing jump early multiplies the upward speed by ${PHYS.jumpCut}, so a quick tap is a small hop of about ${fmtPx(J.hopApexPx)}. Holding jump gives the full height. Low ceilings over a jump should allow a hop; tight vertical corridors should never require a precise partial hold.`,
  },
  {
    id: "phys.jump.coyote-buffer",
    title: "Coyote time and jump buffer",
    topic: "physics",
    worlds: ["any"],
    tags: ["coyote", "buffer", "forgiveness", "input", "edge", "jump"],
    text: `Astro can still jump for ${fmtS(PHYS.coyoteTime)} after walking off a ledge (coyote time). A jump pressed up to ${fmtS(PHYS.jumpBuffer)} before landing is remembered and fires on touchdown (jump buffer). These forgiveness windows are global and must never be reduced per level.`,
  },
  {
    id: "phys.low-gravity",
    title: "Low gravity jumps",
    topic: "physics",
    worlds: ["frozen", "any"],
    tags: ["low-gravity", "gravity", "moon", "float", "jump", "zone", "boots"],
    text: `Low-gravity zones and Gravity Boots multiply gravity by ${PHYS.lowGravity}. A walking jump then peaks at ${fmtPx(J.lowWalk.apexPx)} and covers ${fmtPx(J.lowWalk.reachPx)}; a running jump peaks at ${fmtPx(J.lowRun.apexPx)} and covers ${fmtPx(J.lowRun.reachPx)} in ${fmtS(J.lowRun.airTime)}. Gaps that need low gravity must sit entirely inside the zone, take-off to landing. Safe low-gravity gaps are up to ${safeGapTiles(J.lowRun)} tiles at a run.`,
  },
  {
    id: "phys.jet-boost",
    title: "Jet Boost jumps",
    topic: "physics",
    worlds: ["any"],
    tags: ["jet", "boost", "jump", "power-up", "height"],
    text: `Jet Boost multiplies take-off speed by ${PHYS.jetBoost}. A walking jump then peaks at ${fmtPx(J.jetWalk.apexPx)} and a running jump at ${fmtPx(J.jetRun.apexPx)}, covering ${fmtPx(J.jetRun.reachPx)}. Jet Boost may open optional secret routes but the main route must never require it.`,
  },
  {
    id: "phys.updraft",
    title: "Up-draft (gravity manipulation) zones",
    topic: "physics",
    worlds: ["inferno"],
    tags: ["updraft", "gravity", "zone", "vertical", "float", "manipulation"],
    text: `Inferno up-draft zones multiply gravity by ${PHYS.updraftGravity}. A running jump inside one peaks at ${fmtPx(J.updraftRun.apexPx)}, so up-drafts are used to climb tall shafts. The zone must reach from the take-off floor to the ledge it serves, and its column should be visibly marked by rising embers.`,
  },
  {
    id: "phys.stomp",
    title: "Stomp bounce",
    topic: "physics",
    worlds: ["any"],
    tags: ["stomp", "bounce", "enemy", "jump", "chain"],
    text: `Landing on a stompable enemy defeats it and bounces Astro up at ${PHYS.stompBounce} px/s, about ${fmtPx(J.stompApexPx)}; holding jump bounces at ${PHYS.stompBounceHeld} px/s, about ${fmtPx(J.stompHeldApexPx)}. Stomp chains over pits are allowed only as optional bonus routes.`,
  },
  {
    id: "phys.damage-knockback",
    title: "Damage, knockback and invulnerability",
    topic: "physics",
    worlds: ["any"],
    tags: ["damage", "knockback", "invulnerable", "hit", "hazard", "lives"],
    text: `Taking damage knocks Astro back ${PHYS.knockbackX} px/s sideways and ${PHYS.knockbackY} px/s upward and grants ${PHYS.damageInvuln} s of invulnerability with a blinking sprite. Spikes hurt only in the bottom part of their tile; lava hurts on contact; falling below the map costs a life. Never place a second hazard where knockback from the first one lands.`,
  },
  {
    id: "phys.collision-box",
    title: "Player collision box",
    topic: "physics",
    worlds: ["any"],
    tags: ["collision", "hitbox", "body", "corridor", "ceiling"],
    text: `Astro's collision box is ${PHYS.bodyW} px wide and ${PHYS.bodyH} px tall, measured from the feet. A corridor must be at least 2 tiles tall and a tunnel entrance at least 1 tile wide. Bumping a breakable or bonus block from below hits the block nearest the body centre.`,
  },

  // ---------------- movement
  {
    id: "move.speeds",
    title: "Walk and run speeds",
    topic: "movement",
    worlds: ["any"],
    tags: ["walk", "run", "speed", "acceleration", "movement"],
    text: `Astro walks at ${PHYS.walkSpeed} px/s (${(PHYS.walkSpeed / TILE).toFixed(1)} tiles/s) and runs at ${PHYS.runSpeed} px/s (${(PHYS.runSpeed / TILE).toFixed(1)} tiles/s) while the run button is held. Ground acceleration is ${PHYS.groundAccel} px/s², so full run speed is reached in about ${fmtS(PHYS.runSpeed / PHYS.groundAccel)}. A running jump needs a run-up of at least ${Math.ceil((PHYS.runSpeed * PHYS.runSpeed) / (2 * PHYS.groundAccel) / TILE) + 1} tiles of flat ground.`,
  },
  {
    id: "move.air-control",
    title: "Air control",
    topic: "movement",
    worlds: ["any"],
    tags: ["air", "control", "steer", "movement", "jump"],
    text: `In the air Astro accelerates at ${PHYS.airAccel} px/s² toward the held direction and slows at ${PHYS.airDecel} px/s² with no input. Players can steer and even reverse mid-jump, so short corrective landings are fair. Long jumps still need the run speed carried from the ground.`,
  },
  {
    id: "move.ice",
    title: "Slippery ice",
    topic: "movement",
    worlds: ["frozen"],
    tags: ["ice", "slippery", "friction", "slide", "frozen", "movement"],
    text: `On ice tiles ground acceleration drops to ${PHYS.iceAccel} px/s² and braking to ${PHYS.iceDecel} px/s², so Astro slides about ${fmtPx((PHYS.runSpeed * PHYS.runSpeed) / (2 * PHYS.iceDecel))} after letting go at run speed. Ice must never end directly at a pit or spikes; leave at least 3 tiles of normal ground or a wall before any hazard.`,
  },

  // ---------------- platforms
  {
    id: "plat.one-way",
    title: "One-way ledges",
    topic: "platforms",
    worlds: ["any"],
    tags: ["one-way", "ledge", "platform", "jump-through"],
    text: "One-way ledges can be jumped through from below and stood on from above. They suit stacked climbing routes and bonus shelves. Do not use them as ceilings, and never place spikes directly above one.",
  },
  {
    id: "plat.moving",
    title: "Moving platforms",
    topic: "platforms",
    worlds: ["lost", "frozen", "inferno"],
    tags: ["moving", "platform", "dwell", "rider", "timing"],
    text: "Moving platforms carry Astro while he stands on them. They must pause for at least 0.6 s at each endpoint so players can board and leave. Paths are straight lines between two tile-aligned points and the endpoints must be inside the jump reach of the ledges they connect. Platforms are at least 3 tiles wide.",
  },
  {
    id: "plat.crumble",
    title: "Crumbling platforms",
    topic: "platforms",
    worlds: ["inferno"],
    tags: ["crumble", "disappearing", "falling", "platform", "timing"],
    text: "Crumbling platforms shake when touched and fall after a short delay, then respawn a few seconds later. The delay must be longer than the time needed to jump off again, and a crack animation must warn before they vanish. Never chain more than three crumbling platforms without solid ground.",
  },
  {
    id: "plat.light-bridge",
    title: "Temporary light-bridges",
    topic: "platforms",
    worlds: ["frozen"],
    tags: ["light-bridge", "bridge", "temporary", "switch", "timer", "platform"],
    text: "Light-bridges appear for a limited time when Astro touches a switch crystal. The open time must cover walking across at walk speed plus one second of slack. Bridges flicker before retracting, and the switch can be reactivated.",
  },
  {
    id: "plat.blocks",
    title: "Breakable and bonus blocks",
    topic: "platforms",
    worlds: ["any"],
    tags: ["breakable", "block", "bonus", "bump", "secret", "crystal"],
    text: "Breakable blocks shatter when bumped from below and can hide shortcuts. Bonus blocks release crystals or a power-up once and then turn into used blocks. Place blocks so the space below is at least 3 tiles tall, giving room to jump into them.",
  },

  // ---------------- enemies
  {
    id: "enemy.overview",
    title: "Enemy stomp rules",
    topic: "enemies",
    worlds: ["any"],
    tags: ["enemy", "stomp", "stompable", "contact", "damage"],
    text: "All enemies hurt on side contact. Every enemy can be stomped except the spiker, which hurts from every side. Enemy types are blob and hopper (Lost Planet), crawler and iceBat (Frozen Moon), magma, spiker and emberBat (Inferno Galaxy), and robot (Space Academy).",
  },
  {
    id: "enemy.blob",
    title: "Blob",
    topic: "enemies",
    worlds: ["lost"],
    tags: ["blob", "enemy", "patrol", "stompable", "ground"],
    text: "A slow green alien blob that patrols a stretch of floor of up to 6 tiles and turns at walls and ledges. Stompable. It is the first enemy players meet and should appear alone on flat ground.",
  },
  {
    id: "enemy.hopper",
    title: "Hopper",
    topic: "enemies",
    worlds: ["lost"],
    tags: ["hopper", "enemy", "hop", "jump", "stompable"],
    text: "A springy alien that hops in place or along a patrol of up to 5 tiles, about 2 tiles high per hop. Stompable while it is on the ground or falling. Its rhythm teaches jump timing.",
  },
  {
    id: "enemy.robot",
    title: "Training robot",
    topic: "enemies",
    worlds: ["academy"],
    tags: ["robot", "enemy", "tutorial", "training", "stompable"],
    text: "A harmless-looking training robot that walks back and forth slowly inside Space Academy. Stompable. It exists to teach stomping and side-contact damage in a safe room with no pits.",
  },
  {
    id: "enemy.crawler",
    title: "Crawler",
    topic: "enemies",
    worlds: ["frozen"],
    tags: ["crawler", "enemy", "patrol", "ice", "stompable"],
    text: "An armoured ice crawler that patrols up to 8 tiles, slightly faster than a blob. Stompable. Do not place crawlers on ice right before a pit.",
  },
  {
    id: "enemy.ice-bat",
    title: "Ice bat",
    topic: "enemies",
    worlds: ["frozen"],
    tags: ["icebat", "bat", "flyer", "flying", "enemy", "stompable", "altitude"],
    text: "A flying enemy that swoops in a sine wave 3 to 5 tiles above the floor across a range of up to 8 tiles. Stompable. Flyers must leave room to walk underneath or to jump over them.",
  },
  {
    id: "enemy.magma",
    title: "Magma blob",
    topic: "enemies",
    worlds: ["inferno"],
    tags: ["magma", "enemy", "lava", "patrol", "stompable"],
    text: "A molten blob that patrols up to 6 tiles and leaves a glowing trail. Stompable. It is faster than the Lost Planet blob and often guards the landing spot of a jump.",
  },
  {
    id: "enemy.spiker",
    title: "Spiker (unstompable)",
    topic: "enemies",
    worlds: ["inferno"],
    tags: ["spiker", "spikes", "unstompable", "enemy", "avoid"],
    text: "A spiky volcanic crawler that cannot be stomped: landing on it hurts. It patrols up to 5 tiles. There must always be a way to jump over or wait past it, and its spikes must be clearly visible, not shown by colour alone.",
  },
  {
    id: "enemy.ember-bat",
    title: "Ember bat",
    topic: "enemies",
    worlds: ["inferno"],
    tags: ["emberbat", "bat", "flyer", "flying", "enemy", "stompable", "altitude"],
    text: "A fiery flyer that dives in arcs 3 to 6 tiles above the floor across a range of up to 10 tiles. Stompable. Never place one above a crumbling platform sequence.",
  },

  // ---------------- worlds
  {
    id: "world.academy.mandatory",
    title: "Space Academy rules",
    topic: "worlds",
    worlds: ["academy"],
    tags: ["academy", "tutorial", "nova", "training", "mandatory"],
    text: "Space Academy is the tutorial, guided by the companion drone NOVA. Stations teach walking, jumping, running jumps, stomping, collecting crystals, checkpoints and power-ups, one skill at a time. Rooms have no bottomless pits and failing a station simply resets it.",
  },
  {
    id: "world.academy.stations",
    title: "Space Academy station order",
    topic: "worlds",
    worlds: ["academy"],
    tags: ["academy", "tutorial", "stations", "order", "lesson"],
    text: "Space Academy stations run in this order: move, jump, variable jump, running jump, stomp the training robot, collect crystals, bump blocks, touch a checkpoint, try a power-up, enter the portal. Each station shows the control prompt for the current input device and completes when the skill is performed once.",
  },
  {
    id: "world.academy.visual",
    title: "Space Academy: visual identity",
    topic: "worlds",
    worlds: ["academy"],
    tags: ["academy", "visual", "metal", "hologram", "palette"],
    text: "A tidy orbital training deck: riveted metal floors, holographic signs, striped safety edges and a starfield behind the windows. Practice targets glow cyan so they read as harmless training props.",
  },
  {
    id: "world.lost.mandatory",
    title: "The Lost Planet: mandatory mechanics",
    topic: "worlds",
    worlds: ["lost"],
    tags: ["lost", "planet", "mandatory", "easy", "world1"],
    text: "World 1, The Lost Planet, is easy. It must contain basic jumps, small moving platforms, alien creatures (blobs and hoppers), breakable blocks, at least one hidden bonus area, one checkpoint and the exit portal. No hazard should be unavoidable on the first attempt.",
  },
  {
    id: "world.lost.visual",
    title: "The Lost Planet: visual identity",
    topic: "worlds",
    worlds: ["lost"],
    tags: ["lost", "visual", "green", "grass", "palette"],
    text: "A lush green alien planet: grass-topped earth, mossy rocks, glowing mushrooms, waterfalls and a ringed planet in the sky. Warm, friendly colours tell the player this world is safe to explore.",
  },
  {
    id: "world.frozen.mandatory",
    title: "Frozen Moon: mandatory mechanics",
    topic: "worlds",
    worlds: ["frozen"],
    tags: ["frozen", "moon", "mandatory", "medium", "ice", "low-gravity", "world2"],
    text: "World 2, Frozen Moon, is medium difficulty. It must contain low-gravity zones, slippery ice, falling icicles, moving platforms, flying enemies, temporary light-bridges, the Frost Warden mini-boss and at least one hidden treasure path. Low gravity is taught on a safe floor before it is tested over a pit.",
  },
  {
    id: "world.frozen.visual",
    title: "Frozen Moon: visual identity",
    topic: "worlds",
    worlds: ["frozen"],
    tags: ["frozen", "visual", "ice", "snow", "palette", "aurora"],
    text: "Pale blue ice, snow-capped rock, crystal spires and an aurora over a giant cratered planet. Low-gravity zones shimmer with slow drifting snowflakes. Icicles that can fall have a visible crack and shake before dropping.",
  },
  {
    id: "world.frozen.icicles",
    title: "Falling icicles",
    topic: "worlds",
    worlds: ["frozen"],
    tags: ["icicle", "falling", "hazard", "warning", "frozen"],
    text: "Icicles hang from ceilings and fall when Astro passes beneath them, after a visible shake of about half a second. Walking past at normal speed must be safe. Fallen icicles shatter and do not block the path.",
  },
  {
    id: "world.inferno.mandatory",
    title: "Inferno Galaxy: mandatory mechanics",
    topic: "worlds",
    worlds: ["inferno"],
    tags: ["inferno", "galaxy", "mandatory", "hard", "lava", "world3"],
    text: "World 3, Inferno Galaxy, is hard. It must contain rising lava, crumbling or disappearing platforms, timed flame jets, up-draft gravity zones, stronger enemies including the unstompable spiker, multiple checkpoints and the Void Titan boss arena.",
  },
  {
    id: "world.inferno.visual",
    title: "Inferno Galaxy: visual identity",
    topic: "worlds",
    worlds: ["inferno"],
    tags: ["inferno", "visual", "lava", "volcanic", "palette", "meteor"],
    text: "Dark basalt, glowing lava, ember particles and meteor showers in a red-violet sky. Hazards glow brighter than the background so they read at a glance. Up-draft columns show rising embers.",
  },
  {
    id: "world.inferno.flame-jets",
    title: "Timed flame jets",
    topic: "worlds",
    worlds: ["inferno"],
    tags: ["flame", "jet", "timed", "hazard", "cycle", "inferno"],
    text: "Flame jets fire on a fixed cycle with a visible wind-up flicker before each burst. The safe window must be at least 1.2 s. Neighbouring jets may be offset to create a rhythm but never all fire at once over the only path.",
  },
  {
    id: "world.inferno.rising-lava",
    title: "Rising lava",
    topic: "worlds",
    worlds: ["inferno"],
    tags: ["rising", "lava", "chase", "vertical", "inferno"],
    text: "Rising-lava sections are vertical climbs where the lava rises slower than a steady climbing pace. They start only after a checkpoint and stop at a solid safe ledge. No crumbling platforms inside a rising-lava climb.",
  },

  // ---------------- design
  {
    id: "design.teach-then-test",
    title: "Teach, then test",
    topic: "design",
    worlds: ["any"],
    tags: ["teach", "test", "introduce", "mechanic", "learning", "tutorial"],
    text: "Introduce every new mechanic in a safe spot first (no pit, no enemy), then test it with a small risk, then combine it with an earlier mechanic. Never introduce two new mechanics in the same segment.",
  },
  {
    id: "design.rhythm",
    title: "Rhythm and pacing",
    topic: "design",
    worlds: ["any"],
    tags: ["rhythm", "pacing", "flow", "tension", "segment"],
    text: "Alternate tension and release: a challenge segment, then an easier traversal segment with crystals. A level reads as an intro, two or three escalating beats with a checkpoint between them, and a short victory run to the exit portal.",
  },
  {
    id: "design.rest-areas",
    title: "Rest areas after hard sections",
    topic: "design",
    worlds: ["any"],
    tags: ["rest", "safe", "breather", "hard", "recovery"],
    text: "Follow every hard section with at least 6 tiles of safe flat ground with no enemies or hazards. Rest areas are good spots for a checkpoint or a heart.",
  },
  {
    id: "design.secrets",
    title: "Signposting secrets",
    topic: "design",
    worlds: ["any"],
    tags: ["secret", "hidden", "bonus", "signpost", "treasure", "explore"],
    text: "Hidden areas are hinted by a visual cue: a trail of crystals leading off-screen, a cracked wall, a slightly different block or a ledge just at the edge of view. Secrets reward exploration with crystals, hearts or a power-up and must never be required to finish.",
  },
  {
    id: "design.readability",
    title: "Readable layouts",
    topic: "design",
    worlds: ["any"],
    tags: ["readability", "visibility", "camera", "landing", "blind-jump"],
    text: "Avoid blind jumps: the landing spot of every required jump must be on screen before the player commits. Crystal arcs can show the ideal jump path. The exit portal glows and is visible from a distance.",
  },

  // ---------------- difficulty
  {
    id: "diff.knobs",
    title: "Bounded difficulty knobs",
    topic: "difficulty",
    worlds: ["any"],
    tags: ["difficulty", "adaptive", "knobs", "gap", "enemy", "density", "bounds"],
    text: `Adaptive difficulty may only turn bounded knobs: gap width (1 to ${safeGapTiles(J.run)} tiles on normal gravity), enemies per segment (0 to 3), hazards per segment (0 to 3), moving-platform speed and timing windows. It never changes physics constants, damage or lives.`,
  },
  {
    id: "diff.world-limits",
    title: "Per-world difficulty limits",
    topic: "difficulty",
    worlds: ["lost", "frozen", "inferno"],
    tags: ["difficulty", "limits", "world", "enemy", "hazard", "density"],
    text: `The Lost Planet uses at most 1 enemy per segment, gaps up to ${Math.max(1, safeGapTiles(J.walk))} tiles and no timed hazards. Frozen Moon uses up to 2 enemies per segment and gaps up to ${safeGapTiles(J.run)} tiles, wider only inside low-gravity zones. Inferno Galaxy uses up to 3 enemies or hazards per segment but never more than 2 hazards in a row without a safe tile.`,
  },
  {
    id: "diff.adaptive",
    title: "Adaptive difficulty signals",
    topic: "difficulty",
    worlds: ["any"],
    tags: ["adaptive", "deaths", "time", "performance", "assist"],
    text: "Difficulty adapts between levels from player signals: deaths per segment, time taken, hits taken and crystals missed. After repeated deaths the next build lowers knobs by one step; a flawless fast run raises them by one step. Changes are small and always stay within the world's limits.",
  },

  // ---------------- checkpoints
  {
    id: "check.placement",
    title: "Checkpoint placement",
    topic: "checkpoints",
    worlds: ["any"],
    tags: ["checkpoint", "placement", "respawn", "hard", "spacing"],
    text: "Place a checkpoint before every hard section and roughly every 40 to 60 tiles. A checkpoint stands on solid flat ground at least 3 tiles wide, never above or next to a hazard, and never on a moving or crumbling platform. Respawning there must be safe for at least 2 seconds.",
  },
  {
    id: "check.per-world",
    title: "Checkpoints per world",
    topic: "checkpoints",
    worlds: ["lost", "frozen", "inferno"],
    tags: ["checkpoint", "count", "world", "boss"],
    text: "The Lost Planet has one checkpoint near the middle. Frozen Moon has one before the Frost Warden and one between the main sections. Inferno Galaxy has multiple checkpoints, including one directly before the rising lava and one at the Void Titan arena door.",
  },

  // ---------------- power-ups
  {
    id: "power.shield",
    title: "Cosmic Shield",
    topic: "powerups",
    worlds: ["any"],
    tags: ["shield", "power-up", "protection", "hit"],
    text: "Cosmic Shield surrounds Astro with a glowing bubble that blocks one hit, then pops with a brief invulnerability. It does not protect against falling out of the level.",
  },
  {
    id: "power.jet-boost",
    title: "Jet Boost",
    topic: "powerups",
    worlds: ["any"],
    tags: ["jet", "boost", "power-up", "jump", "temporary"],
    text: `Jet Boost temporarily multiplies jump speed by ${PHYS.jetBoost} and shows jetpack flames on each jump. A running jump then reaches ${fmtPx(J.jetRun.apexPx)} high. It is temporary, so it should be placed close to the optional route it opens.`,
  },
  {
    id: "power.magnet",
    title: "Star Magnet",
    topic: "powerups",
    worlds: ["any"],
    tags: ["magnet", "star", "power-up", "crystal", "collect"],
    text: "Star Magnet pulls nearby crystals toward Astro for a limited time. It is a reward power-up, typically found in bonus blocks or secret rooms with many crystals.",
  },
  {
    id: "power.gravity-boots",
    title: "Gravity Boots",
    topic: "powerups",
    worlds: ["any"],
    tags: ["gravity", "boots", "power-up", "low-gravity", "temporary", "jump"],
    text: `Gravity Boots temporarily multiply gravity by ${PHYS.lowGravity}, the same as Frozen Moon low-gravity zones, so a running jump reaches ${fmtPx(J.lowRun.apexPx)} high and ${fmtPx(J.lowRun.reachPx)} far. Like Jet Boost, they may open secrets but never the only route.`,
  },
  {
    id: "power.hearts",
    title: "Hearts and lives",
    topic: "powerups",
    worlds: ["any"],
    tags: ["heart", "health", "lives", "heal", "crystal"],
    text: "Astro has a small number of hearts; each hit removes one and losing all hearts costs a life. Hearts restore one heart and are placed in rest areas or secrets, at most one per segment on the main route.",
  },

  // ---------------- lore
  {
    id: "lore.premise",
    title: "The premise",
    topic: "lore",
    worlds: ["any"],
    tags: ["astro", "story", "crash", "crystals", "spaceship", "premise"],
    text: "Astro, a small astronaut in a white suit with orange trim, crash-landed on an unknown planet. The energy crystals that power the ship were scattered across three worlds. Astro must collect them, travel through dimensional portals and repair the ship to get home.",
  },
  {
    id: "lore.nova",
    title: "NOVA the companion drone",
    topic: "lore",
    worlds: ["academy", "any"],
    tags: ["nova", "drone", "companion", "hints", "humour"],
    text: "NOVA is Astro's chatty little companion drone. It gives hints, cheers successes and makes dry jokes about Astro's piloting skills. NOVA's lines are short, kind and never block play.",
  },
  {
    id: "lore.tone",
    title: "Story tone",
    topic: "lore",
    worlds: ["any"],
    tags: ["tone", "humour", "story", "writing", "dialogue"],
    text: "Story text is short, light and humorous: one or two sentences per beat, written for all ages. Enemies are grumpy rather than evil. Level names and intros should be playful, original and never reference other games' characters.",
  },
  {
    id: "lore.worlds",
    title: "The three worlds",
    topic: "lore",
    worlds: ["lost", "frozen", "inferno"],
    tags: ["worlds", "story", "lost", "frozen", "inferno", "portal"],
    text: "The Lost Planet is where Astro crashed, overgrown and full of curious aliens. Frozen Moon is guarded by the Frost Warden, an ice golem that thinks crystals make lovely decorations. Inferno Galaxy is ruled by the Void Titan, who has been using the last crystals as a night light.",
  },

  // ---------------- bosses
  {
    id: "boss.frost-warden",
    title: "Frost Warden mini-boss",
    topic: "bosses",
    worlds: ["frozen"],
    tags: ["frost", "warden", "boss", "mini-boss", "charge", "stomp"],
    text: "The Frost Warden charges across the arena, crashes into the wall and is dazed for a moment. Stomp it while it is dazed; it takes 3 stomps. Its arena is flat with a ledge on each side to dodge the charge.",
  },
  {
    id: "boss.void-titan.phases",
    title: "Void Titan phases",
    topic: "bosses",
    worlds: ["inferno"],
    tags: ["void", "titan", "boss", "phase", "final"],
    text: "The Void Titan fights in three phases. Phase 1: hand slams and shockwaves. Phase 2: void orbs and collapsing platforms. Phase 3: meteor rain and a sweeping beam. Each phase must be beaten before the next starts.",
  },
  {
    id: "boss.void-titan.counter",
    title: "Countering the Void Titan",
    topic: "bosses",
    worlds: ["inferno"],
    tags: ["void", "titan", "counter", "core", "stun", "stomp", "weakness"],
    text: "After each attack sequence the Titan is stunned and exposes its glowing core. Stomping the core during the stunned window deals damage; enough hits end the phase. Every attack has a telegraph and a safe position, so no damage is unavoidable.",
  },
  {
    id: "boss.void-titan.patterns",
    title: "Approved Void Titan attack patterns",
    topic: "bosses",
    worlds: ["inferno"],
    tags: ["void", "titan", "attack", "pattern", "approved", "ai", "slam", "shockwave", "orbs", "sweep", "meteors", "summon"],
    text: "The AI may only order attacks from this approved list: slam, shockwave, orbs, sweep, meteors, summon. Code decides timing, damage and telegraphs; unknown ids are rejected and the scripted pattern is used. A phase sequence has 2 to 4 attacks followed by a stunned window.",
  },

  // ---------------- accessibility
  {
    id: "a11y.reduced-motion",
    title: "Reduced motion",
    topic: "accessibility",
    worlds: ["any"],
    tags: ["reduced-motion", "screen-shake", "flash", "particles", "accessibility"],
    text: "When the player prefers reduced motion, screen shake is off, flashes are softened, parallax is reduced and particle counts drop. Gameplay and hazard timing stay identical.",
  },
  {
    id: "a11y.contrast-colour",
    title: "Contrast and colour",
    topic: "accessibility",
    worlds: ["any"],
    tags: ["contrast", "colour", "color", "readable", "shape", "accessibility"],
    text: "Hazards, enemies and collectibles must stand out from the background with strong contrast and a dark outline. Colour is never the only signal: dangerous things also differ in shape (spikes, flames) or animation. HUD text must be readable at small sizes.",
  },
  {
    id: "a11y.forgiveness",
    title: "Forgiveness and fairness",
    topic: "accessibility",
    worlds: ["any"],
    tags: ["fair", "forgiveness", "coyote", "buffer", "unavoidable", "damage", "accessibility"],
    text: `Coyote time (${fmtS(PHYS.coyoteTime)}) and the jump buffer (${fmtS(PHYS.jumpBuffer)}) are always on. No damage may be unavoidable, no leap of faith may be required, and every hazard must be telegraphed. A level that fails the reachability validator is never shown to players.`,
  },
  {
    id: "a11y.hints",
    title: "Hints after repeated failure",
    topic: "accessibility",
    worlds: ["any"],
    tags: ["hint", "failure", "deaths", "nova", "help", "accessibility"],
    text: "After three deaths in the same segment NOVA offers a short hint about that obstacle. After five, the player may skip to the next checkpoint. Hints are optional and can be turned off in settings.",
  },
];
