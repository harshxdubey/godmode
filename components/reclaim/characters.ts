// Character art direction for Doomsday: Reclaim — "stylized-realistic hero shooter".
// Original designs (inspired by the polish/readability of modern hero shooters, nothing copied):
//   • Vanguard (player)   — Quaternius CC0 "Sci Fi Character" base: ceramic-white armour, deep-teal suit, cyan signal
//                            accents, glowing visor band, asymmetric pauldron, energy pack, compact energy SMG.
//   • Sentinel (guardian) — Quaternius CC0 "SWAT" base as a heavy imperial android: gunmetal plates, red visor slit,
//                            twin pauldrons, reactor pack, rifle.
//   • Warden (boss)       — same android frame at colossus scale: obsidian + violet, crown of fins, mantle plates,
//                            reactor core, arm cannon.
//   • Seeker drone        — built here from primitives: hard-surface core, four rotor pods, red sensor eye.
// Shared look: crease-angle normals (smooth forms, crisp armour edges) and a fresnel rim light per faction, so every
// silhouette reads at gameplay distance against the red desert.

import * as THREE from "three";
import { toCreasedNormals } from "three/examples/jsm/utils/BufferGeometryUtils.js";

// ------------------------------------------------------------------ source preparation
const prepared = new WeakSet<THREE.Object3D>();
/** Once per loaded GLB: smooth the faceted low-poly shading but keep edges sharper than ~40° (armour lines). */
export function prepareSource(scene: THREE.Object3D, creaseAngle = 0.7) {
  if (prepared.has(scene)) return;
  prepared.add(scene);
  scene.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh || !mesh.geometry.attributes.normal) return;
    mesh.geometry = toCreasedNormals(mesh.geometry, creaseAngle);
  });
}

// ------------------------------------------------------------------ rim-lit stylized material
export type RimUniforms = {
  uRimColor: { value: THREE.Color };
  uRim: { value: number };
  uRimPow: { value: number };
  uFlash: { value: THREE.Color };
};
/** Adds a fresnel rim + hit-flash term to a standard material. All rim materials share one shader program. */
export function stylize(m: THREE.MeshStandardMaterial, rimColor: string, strength = 0.55, power = 3.2) {
  const u: RimUniforms = {
    uRimColor: { value: new THREE.Color(rimColor) },
    uRim: { value: strength },
    uRimPow: { value: power },
    uFlash: { value: new THREE.Color(0, 0, 0) },
  };
  m.userData.rim = u;
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, u);
    sh.fragmentShader = sh.fragmentShader
      .replace("#include <common>", "#include <common>\nuniform vec3 uRimColor; uniform float uRim; uniform float uRimPow; uniform vec3 uFlash;")
      .replace(
        "#include <emissivemap_fragment>",
        "#include <emissivemap_fragment>\n{ float rimF = pow(1.0 - saturate(dot(normal, normalize(vViewPosition))), uRimPow);\n  totalEmissiveRadiance += uRimColor * rimF * uRim + uFlash * (0.05 + 1.2 * rimF); }",
      );
  };
  m.customProgramCacheKey = () => "rc-rim-v2";
  return m;
}
export const rimOf = (m: THREE.Material) => (m.userData.rim as RimUniforms | undefined) ?? null;

type Finish = { color: string; rough: number; metal: number; emissive?: string; glow?: number };
function finish(m: THREE.MeshStandardMaterial, f: Finish) {
  m.color.set(f.color);
  m.roughness = f.rough;
  m.metalness = f.metal;
  m.envMapIntensity = 1;
  if (f.emissive) {
    m.emissive.set(f.emissive);
    m.emissiveIntensity = f.glow ?? 1;
  } else {
    m.emissive.set(0, 0, 0);
  }
}
const mat = (f: Finish, rim: string, rimStrength = 0.55) => {
  const m = new THREE.MeshStandardMaterial();
  finish(m, f);
  m.flatShading = false;
  return stylize(m, rim, rimStrength);
};

// ------------------------------------------------------------------ palettes
export const HERO_RIM = "#8fe9ff";
export const HERO_ACCENT = "#2fd4e6";
const HERO: Record<string, Finish> = {
  LightBlue: { color: "#178c9a", rough: 0.5, metal: 0.08 }, // jacket blocks: signal teal (hero colour)
  Blue: { color: "#152131", rough: 0.58, metal: 0.1 }, // deep navy suit
  Black: { color: "#15181d", rough: 0.6, metal: 0.15 }, // graphite under-layer
  Metal: { color: "#cfcdc7", rough: 0.46, metal: 0.12 }, // greaves + boots: ceramic armour
  Grey: { color: "#cfcdc7", rough: 0.46, metal: 0.12 },
  Brown: { color: "#2a2622", rough: 0.7, metal: 0.05 },
  DarkBrown: { color: "#1f1c1a", rough: 0.7, metal: 0.05 },
  Hair_Black: { color: "#101116", rough: 0.42, metal: 0 },
  Skin: { color: "#c99476", rough: 0.62, metal: 0 },
};
/** Weapon finish per faction: weapons share the wielder's colour language. */
export const WEAPON_FINISH = {
  hero: { Main: { color: "#178c9a", rough: 0.4, metal: 0.3 }, White: { color: "#d8d6d0", rough: 0.4, metal: 0.1 }, Black: { color: "#16181c", rough: 0.45, metal: 0.6 }, Grey: { color: "#5d636b", rough: 0.35, metal: 0.8 } },
  guardian: { Main: { color: "#6b1a14", rough: 0.35, metal: 0.5 }, White: { color: "#3a3f47", rough: 0.35, metal: 0.7 }, Black: { color: "#0f1013", rough: 0.4, metal: 0.6 }, Grey: { color: "#4a4f57", rough: 0.3, metal: 0.8 } },
  warden: { Main: { color: "#3d1866", rough: 0.3, metal: 0.6 }, White: { color: "#221d2b", rough: 0.3, metal: 0.8 }, Black: { color: "#0b0a0e", rough: 0.4, metal: 0.6 }, Grey: { color: "#2e2838", rough: 0.3, metal: 0.85 } },
} as const satisfies Record<string, Record<string, Finish>>;
const SENTINEL: Record<string, Finish> = {
  Swat: { color: "#3a3f47", rough: 0.34, metal: 0.75 }, // gunmetal plates
  Swat_Black: { color: "#1f2228", rough: 0.42, metal: 0.55 },
  Skin: { color: "#1b1d22", rough: 0.4, metal: 0.6 }, // synthetic: no skin anywhere
  Visor: { color: "#1a0606", rough: 0.15, metal: 0.2, emissive: "#ff0818", glow: 0.85 },
};
const WARDEN: Record<string, Finish> = {
  Swat: { color: "#2a2433", rough: 0.24, metal: 0.85 }, // obsidian
  Swat_Black: { color: "#0b0a0e", rough: 0.4, metal: 0.5 },
  Skin: { color: "#141218", rough: 0.35, metal: 0.7 },
  Visor: { color: "#12051d", rough: 0.1, metal: 0.2, emissive: "#7a1cff", glow: 1.0 },
};
export const FACTION = {
  guardian: { rim: "#ff6a3d", accent: "#ff2a1a", palette: SENTINEL, plate: "#3a3f47" },
  warden: { rim: "#c27dff", accent: "#8a2cff", palette: WARDEN, plate: "#2c2636" },
} as const;

/** Applies a palette to a cloned model's own (already cloned) materials and makes them rim-lit. */
export function applyPalette(root: THREE.Object3D, palette: Record<string, Finish>, rim: string, rimStrength: number) {
  root.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    const src = mesh.material as THREE.MeshStandardMaterial;
    const f = palette[src.name];
    if (f) finish(src, f);
    src.flatShading = false;
    src.needsUpdate = true;
    stylize(src, rim, rimStrength);
  });
}

// ------------------------------------------------------------------ gear helpers (built in rest pose, then bone-attached)
const v = () => new THREE.Vector3();
function boneWorld(root: THREE.Object3D, name: string) {
  const b = root.getObjectByName(name);
  return { bone: b ?? null, pos: b ? b.getWorldPosition(v()) : v() };
}
function meshBox(root: THREE.Object3D, name: string) {
  const m = root.getObjectByName(name);
  return m ? new THREE.Box3().setFromObject(m, true) : new THREE.Box3(v(), v());
}
/** Re-parents `piece` (placed in holder space) under a bone, keeping its world transform. */
function attach(holder: THREE.Object3D, boneName: string, piece: THREE.Object3D) {
  const b = holder.getObjectByName(boneName);
  if (!b) return;
  holder.updateMatrixWorld(true);
  piece.updateMatrixWorld(true);
  b.attach(piece);
}
/** Gear pieces receive shadows but don't cast them: they're small, and each caster costs a shadow-map draw. */
function shadowed<T extends THREE.Object3D>(o: T) {
  o.traverse((c) => {
    const m = c as THREE.Mesh;
    if (m.isMesh) {
      m.castShadow = false;
      m.receiveShadow = true;
    }
  });
  return o;
}
/** Angular armour plate: a bevelled, slightly tapered hex prism. */
function plateGeo(w: number, h: number, d: number) {
  const g = new THREE.CylinderGeometry(0.5, 0.62, 1, 6, 1);
  g.scale(w, h, d);
  return g;
}

/** Depth of the torso surface at a given height (vertex scan of the skinned body in rest pose, holder space). */
function torsoSpan(holder: THREE.Object3D, meshName: string, y: number) {
  holder.updateMatrixWorld(true);
  let minZ = Infinity, maxZ = -Infinity;
  const p = new THREE.Vector3();
  holder.getObjectByName(meshName)?.traverse((o) => {
    const m = o as THREE.SkinnedMesh;
    if (!m.isMesh) return;
    const pos = m.geometry.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      if (m.isSkinnedMesh) m.getVertexPosition(i, p);
      else p.fromBufferAttribute(pos, i);
      p.applyMatrix4(m.matrixWorld);
      if (Math.abs(p.y - y) > 0.06 * Math.max(1, Math.abs(y) / 1.4) || Math.abs(p.x) > Math.abs(y) * 0.12) continue;
      minZ = Math.min(minZ, p.z);
      maxZ = Math.max(maxZ, p.z);
    }
  });
  return { minZ: Number.isFinite(minZ) ? minZ : 0, maxZ: Number.isFinite(maxZ) ? maxZ : 0 };
}
const torsoBack = (h: THREE.Object3D, n: string, y: number) => torsoSpan(h, n, y).minZ;
const torsoFront = (h: THREE.Object3D, n: string, y: number) => torsoSpan(h, n, y).maxZ;

/** Rigs without a built-in pistol get the Vanguard's grip point (both use the same Quaternius humanoid rig). */
export function ensureGrip(holder: THREE.Object3D) {
  holder.updateMatrixWorld(true);
  if (holder.getObjectByName("Pistol")) return;
  const finger = holder.getObjectByName("Middle1R");
  if (!finger) return;
  const g = new THREE.Object3D();
  g.name = "Pistol";
  g.position.set(5.35e-6, 0.00141, -0.000387);
  g.quaternion.set(0.0961755, -0.0848150, -0.7151045, 0.6871552);
  finger.add(g);
}

/** Re-grips a weapon model onto the hand where the source model's own pistol sat. */
export function mountWeapon(holder: THREE.Object3D, weaponScene: THREE.Object3D, length: number, opts: { flip?: boolean; roll?: boolean; pistolName?: string; finish?: Record<string, Finish>; rim?: string } = {}) {
  holder.updateMatrixWorld(true);
  const pistol = holder.getObjectByName(opts.pistolName ?? "Pistol");
  if (!pistol || !pistol.parent) return null;
  pistol.visible = false;
  // weapon: normalise so its barrel runs along +X with the grip at the origin
  const w = weaponScene.clone(true);
  w.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(w, true);
  const size = box.getSize(v());
  const inner = new THREE.Group();
  inner.add(w);
  const longest = size.x >= size.y && size.x >= size.z ? "x" : size.z >= size.y ? "z" : "y";
  if (longest === "z") inner.rotation.y = Math.PI / 2;
  if (longest === "y") inner.rotation.z = -Math.PI / 2;
  const c = box.getCenter(v());
  w.position.sub(c);
  const scaleBox = longest === "x" ? size.x : longest === "z" ? size.z : size.y;
  const wrap = new THREE.Group();
  wrap.add(inner);
  // world scale of the pistol's frame (the ×100 armature lives above it)
  pistol.updateWorldMatrix(true, false);
  const ws = new THREE.Vector3();
  pistol.matrixWorld.decompose(new THREE.Vector3(), new THREE.Quaternion(), ws);
  const s = length / scaleBox / ws.x;
  wrap.scale.setScalar(s);
  if (opts.flip) inner.rotation.y += Math.PI; // muzzle/stock orientation differs per weapon model
  if (opts.roll) inner.rotation.x += Math.PI; // magazine down
  // the pistol's grip sits near its local origin and its barrel along −X: put the weapon centre a third forward
  wrap.position.copy(pistol.position);
  wrap.quaternion.copy(pistol.quaternion);
  const fwd = new THREE.Vector3(-1, 0, 0).applyQuaternion(pistol.quaternion).multiplyScalar((length * 0.18) / ws.x);
  wrap.position.add(fwd);
  shadowed(wrap);
  w.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh) return;
    const src = m.material as THREE.MeshStandardMaterial;
    const mm = src.clone();
    const f = opts.finish?.[src.name];
    if (f) finish(mm, f);
    else {
      mm.metalness = Math.max(mm.metalness, 0.4);
      mm.roughness = Math.min(mm.roughness, 0.45);
    }
    if (opts.rim) stylize(mm, opts.rim, 0.35);
    m.material = mm;
  });
  pistol.parent.add(wrap);
  return wrap;
}

// ------------------------------------------------------------------ Vanguard (player)
export function dressVanguard(holder: THREE.Object3D) {
  holder.updateMatrixWorld(true); // the fit scale was just applied: measure in the scaled rest pose
  applyPalette(holder, HERO, HERO_RIM, 0.38);
  const head = meshBox(holder, "SciFi_Head");
  const body = meshBox(holder, "SciFi_Body");
  const hc = head.getCenter(v());
  const hs = head.getSize(v());
  const bs = body.getSize(v());

  const ceramic = mat({ color: "#d2d0ca", rough: 0.62, metal: 0.05 }, HERO_RIM, 0.35);
  const graphite = mat({ color: "#1a1d23", rough: 0.45, metal: 0.55 }, HERO_RIM, 0.35);
  const signal = mat({ color: "#0b2a30", rough: 0.2, metal: 0.1, emissive: HERO_ACCENT, glow: 1.1 }, HERO_RIM, 0.2);

  // visor band across the eyes: the hero's signature glow
  const visorR = Math.min(hs.x, hs.z) * 0.56;
  const visor = new THREE.Mesh(new THREE.CylinderGeometry(visorR, visorR * 0.97, hs.y * 0.055, 28, 1, true, -1.15, 2.3), signal);
  visor.position.set(hc.x, hc.y - hs.y * 0.02, hc.z + hs.z * 0.02);
  const visorFrame = new THREE.Mesh(new THREE.CylinderGeometry(visorR * 1.04, visorR * 1.02, hs.y * 0.15, 28, 1, true, 1.25, Math.PI * 2 - 2.5), graphite);
  visorFrame.position.copy(visor.position);
  (visorFrame.material as THREE.Material).side = THREE.DoubleSide;
  attach(holder, "Head", shadowed(visor));
  attach(holder, "Head", shadowed(visorFrame));
  // comm earpiece
  const ear = new THREE.Mesh(new THREE.CylinderGeometry(hs.x * 0.12, hs.x * 0.12, hs.x * 0.1, 8), graphite);
  ear.rotation.z = Math.PI / 2;
  ear.position.set(hc.x + visorR * 1.02, hc.y - hs.y * 0.02, hc.z);
  attach(holder, "Head", shadowed(ear));

  // asymmetric pauldron on the left shoulder (hero silhouette), with a signal stripe
  const sh = boneWorld(holder, "UpperArmL");
  const pauldron = new THREE.Group();
  const shell = new THREE.Mesh(plateGeo(bs.x * 0.3, bs.y * 0.07, bs.z * 0.42), graphite);
  const stripe = new THREE.Mesh(plateGeo(bs.x * 0.31, bs.y * 0.01, bs.z * 0.43), signal);
  const crown = new THREE.Mesh(plateGeo(bs.x * 0.2, bs.y * 0.025, bs.z * 0.3), ceramic);
  crown.position.y = bs.y * 0.045;
  pauldron.add(crown);
  stripe.position.y = -bs.y * 0.02;
  pauldron.add(shell, stripe);
  pauldron.position.set(sh.pos.x + bs.x * 0.02, sh.pos.y + bs.y * 0.035, sh.pos.z);
  pauldron.rotation.z = -0.35;
  attach(holder, "ShoulderL", shadowed(pauldron));

  // slim energy pack on the back with a vertical light strip
  const chest = boneWorld(holder, "Chest");
  const pack = new THREE.Group();
  const box = new THREE.Mesh(new THREE.BoxGeometry(bs.x * 0.36, bs.y * 0.17, bs.z * 0.2), graphite);
  const cell = new THREE.Mesh(new THREE.BoxGeometry(bs.x * 0.06, bs.y * 0.14, bs.z * 0.05), signal);
  cell.position.z = -bs.z * 0.11;
  const cap = new THREE.Mesh(new THREE.BoxGeometry(bs.x * 0.38, bs.y * 0.03, bs.z * 0.22), ceramic);
  cap.position.y = bs.y * 0.09;
  pack.add(box, cell, cap);
  pack.position.set(chest.pos.x, chest.pos.y - bs.y * 0.02, torsoBack(holder, "SciFi_Body", chest.pos.y) - bs.z * 0.08);
  attach(holder, "Chest", shadowed(pack));
}

// ------------------------------------------------------------------ Sentinel / Warden (android frame)
export function dressAndroid(holder: THREE.Object3D, kind: "guardian" | "warden") {
  const F = FACTION[kind];
  holder.updateMatrixWorld(true);
  applyPalette(holder, F.palette, F.rim, kind === "warden" ? 0.95 : 0.6);
  const body = meshBox(holder, "Swat_Body");
  const head = meshBox(holder, "Swat_Head");
  const bs = body.getSize(v());
  const hc = head.getCenter(v());
  const hs = head.getSize(v());
  const plate = mat({ color: F.plate, rough: kind === "warden" ? 0.22 : 0.3, metal: 0.85 }, F.rim, 0.75);
  const dark = mat({ color: "#0c0d10", rough: 0.45, metal: 0.5 }, F.rim, 0.4);
  const glow = mat({ color: "#120405", rough: 0.2, metal: 0.1, emissive: F.accent, glow: kind === "warden" ? 1.4 : 1.1 }, F.rim, 0.2);

  // heavy twin pauldrons, angled out: wide, threatening shoulder line
  for (const side of ["L", "R"] as const) {
    const s = side === "L" ? 1 : -1;
    const at = boneWorld(holder, `UpperArm${side}`);
    const g = new THREE.Group();
    const k = kind === "warden" ? 1.35 : 1;
    const shell = new THREE.Mesh(plateGeo(bs.x * 0.34 * k, bs.y * 0.08 * k, bs.z * 0.46 * k), plate);
    const ridge = new THREE.Mesh(plateGeo(bs.x * 0.36 * k, bs.y * 0.014, bs.z * 0.48 * k), glow);
    ridge.position.y = -bs.y * 0.03;
    g.add(shell, ridge);
    if (kind === "warden") {
      // spiked pauldron fins
      for (let i = 0; i < 3; i++) {
        const fin = new THREE.Mesh(new THREE.ConeGeometry(bs.x * 0.035, bs.y * 0.16, 4), plate);
        fin.position.set(s * (bs.x * 0.04 + i * bs.x * 0.05), bs.y * 0.08, (i - 1) * bs.z * 0.12);
        fin.rotation.z = -s * (0.5 + i * 0.12);
        g.add(fin);
      }
    }
    g.position.set(at.pos.x + s * bs.x * 0.04, at.pos.y + bs.y * 0.05, at.pos.z);
    g.rotation.z = -s * 0.42;
    attach(holder, `Shoulder${side}`, shadowed(g));
  }

  // chest reactor core
  const chest = boneWorld(holder, "Chest");
  const core = new THREE.Group();
  const housing = new THREE.Mesh(new THREE.CylinderGeometry(bs.x * 0.1, bs.x * 0.12, bs.z * 0.08, 6), dark);
  housing.rotation.x = Math.PI / 2;
  const light = new THREE.Mesh(new THREE.CylinderGeometry(bs.x * 0.06, bs.x * 0.06, bs.z * 0.09, 6), glow);
  light.rotation.x = Math.PI / 2;
  light.position.z = bs.z * 0.01;
  core.add(housing, light);
  core.position.set(chest.pos.x, chest.pos.y + bs.y * 0.01, torsoFront(holder, "Swat_Body", chest.pos.y) + bs.z * 0.02);
  attach(holder, "Chest", shadowed(core));

  // reactor pack with twin vents
  const pack = new THREE.Group();
  const box = new THREE.Mesh(new THREE.BoxGeometry(bs.x * 0.5, bs.y * 0.24, bs.z * 0.32), plate);
  pack.add(box);
  for (const s of [-1, 1]) {
    const vent = new THREE.Mesh(new THREE.BoxGeometry(bs.x * 0.07, bs.y * 0.18, bs.z * 0.04), glow);
    vent.position.set(s * bs.x * 0.12, 0, -bs.z * 0.17);
    pack.add(vent);
  }
  pack.position.set(chest.pos.x, chest.pos.y - bs.y * 0.02, torsoBack(holder, "Swat_Body", chest.pos.y) - bs.z * 0.12);
  attach(holder, "Chest", shadowed(pack));

  // helmet crest: a blade fin that makes the head read as "imperial machine", not "soldier"
  const crest = new THREE.Mesh(new THREE.BoxGeometry(hs.x * 0.08, hs.y * 0.28, hs.z * 0.9), plate);
  crest.position.set(hc.x, hc.y + hs.y * 0.5, hc.z - hs.z * 0.05);
  attach(holder, "Head", shadowed(crest));

  if (kind === "warden") {
    // crown: a clean, symmetric fan of blades behind the head — the boss silhouette
    const crown = new THREE.Group();
    for (let i = -3; i <= 3; i++) {
      const h = hs.y * (1.25 - Math.abs(i) * 0.17);
      const fin = new THREE.Mesh(new THREE.BoxGeometry(hs.x * 0.06, h, hs.z * 0.14), i === 0 ? glow : plate);
      fin.geometry.translate(0, h * 0.5, 0);
      fin.position.set(0, 0, -hs.z * 0.42);
      fin.rotation.set(-0.18, 0, -i * 0.3);
      crown.add(fin);
    }
    crown.position.set(hc.x, hc.y + hs.y * 0.1, hc.z);
    attach(holder, "Head", shadowed(crown));
    // mantle plates hanging from the back
    for (const s of [-1, 1]) {
      const m = new THREE.Mesh(plateGeo(bs.x * 0.26, bs.y * 0.42, bs.z * 0.06), plate);
      m.position.set(chest.pos.x + s * bs.x * 0.18, chest.pos.y - bs.y * 0.2, torsoBack(holder, "Swat_Body", chest.pos.y) - bs.z * 0.2);
      m.rotation.set(0.12, 0, s * 0.08);
      attach(holder, "Chest", shadowed(m));
    }
  }
}

// ------------------------------------------------------------------ Seeker drone (procedural)
export type DroneRig = { root: THREE.Group; tilt: THREE.Group; rotors: THREE.Object3D[]; eye: THREE.MeshStandardMaterial; mats: THREE.MeshStandardMaterial[] };
export function buildDrone(): DroneRig {
  const rim = "#ff5a5a";
  const hull = mat({ color: "#22252b", rough: 0.36, metal: 0.8 }, rim, 0.5);
  const plate = mat({ color: "#5c626b", rough: 0.32, metal: 0.8 }, rim, 0.45);
  const dark = mat({ color: "#0d0e11", rough: 0.5, metal: 0.4 }, rim, 0.3);
  const eye = mat({ color: "#120002", rough: 0.4, metal: 0.1, emissive: "#ff0010", glow: 0.9 }, rim, 0.05);
  eye.name = "drone-eye";
  const root = new THREE.Group();
  const tilt = new THREE.Group();
  tilt.name = "drone-tilt";
  root.add(tilt);
  // core: a faceted, wedge-shaped hull (reads "machine", not "toy")
  const core = new THREE.Mesh(new THREE.OctahedronGeometry(0.5, 0), hull);
  core.scale.set(1.0, 0.42, 1.25);
  const spine = new THREE.Mesh(new THREE.OctahedronGeometry(0.5, 0), plate);
  spine.scale.set(0.34, 0.16, 0.9);
  spine.position.y = 0.16;
  const belly = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.24, 0.16, 6), dark);
  belly.position.y = -0.2;
  tilt.add(core, spine, belly);
  // sensor eye + emitter barrel
  const lens = new THREE.Mesh(new THREE.SphereGeometry(0.11, 16, 12), eye);
  lens.position.set(0, 0.02, 0.56);
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.13, 0.025, 8, 20), dark);
  ring.position.copy(lens.position);
  const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.05, 0.36, 8), dark);
  barrel.rotation.x = Math.PI / 2;
  barrel.position.set(0, -0.2, 0.34);
  tilt.add(lens, ring, barrel);
  // four rotor pods on swept arms
  const rotors: THREE.Object3D[] = [];
  for (const [sx, sz] of [[1, 1], [-1, 1], [1, -1], [-1, -1]] as const) {
    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.05, 0.09), hull);
    arm.position.set(sx * 0.42, 0.02, sz * 0.32);
    arm.rotation.y = -sx * sz * 0.6;
    const pod = new THREE.Mesh(new THREE.TorusGeometry(0.2, 0.035, 6, 18), plate);
    pod.rotation.x = Math.PI / 2;
    pod.position.set(sx * 0.72, 0.05, sz * 0.52);
    const blades = new THREE.Group();
    for (let i = 0; i < 3; i++) {
      const b = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.01, 0.05), dark);
      b.rotation.y = (i / 3) * Math.PI;
      blades.add(b);
    }
    blades.position.copy(pod.position);
    blades.name = "drone-rotor";
    const tip = new THREE.Mesh(new THREE.SphereGeometry(0.03, 8, 6), eye);
    tip.position.set(sx * 0.92, 0.05, sz * 0.52);
    tilt.add(arm, pod, blades, tip);
    rotors.push(blades);
  }
  shadowed(root);
  core.castShadow = true; // one caster grounds the hovering drone
  return { root, tilt, rotors, eye, mats: [hull, plate, dark, eye] };
}
