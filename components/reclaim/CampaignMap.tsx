"use client";

// Phase R1: the campaign map. Aether Prime is a procedural planet (shader, no texture download) with six
// territories drawn as glowing regions: red = occupied, amber = contested (open to attack), green = liberated.
// Drag to turn the planet, tap a territory to select it. "Descend" dives the camera into the surface.

import { OrbitControls, Stars } from "@react-three/drei";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { useEffect, useMemo, useRef, type RefObject } from "react";
import * as THREE from "three";
import type { OrbitControls as OrbitControlsImpl } from "three-stdlib";
import { Bloom } from "@/components/scene/effects/Bloom";
import { TERRITORIES, type TerritoryId, type TerritoryStatus } from "@/sandbox/reclaim/territories";

export const STATUS_COLOR: Record<TerritoryStatus, string> = { occupied: "#ff3b4e", contested: "#ffb547", liberated: "#4dffa0" };

export function territoryDir(lat: number, lon: number) {
  const la = THREE.MathUtils.degToRad(lat), lo = THREE.MathUtils.degToRad(lon);
  return new THREE.Vector3(Math.cos(la) * Math.sin(lo), Math.sin(la), Math.cos(la) * Math.cos(lo));
}

const N = TERRITORIES.length;

const planetVert = /* glsl */ `
varying vec3 vPos; varying vec3 vNormalW; varying vec3 vViewDir;
void main() {
  vPos = normalize(position);
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vNormalW = normalize(mat3(modelMatrix) * normal);
  vViewDir = normalize(cameraPosition - wp.xyz);
  gl_Position = projectionMatrix * viewMatrix * wp;
}`;

const planetFrag = /* glsl */ `
#define N ${N}
uniform vec3 uCenter[N]; uniform float uRadius[N]; uniform vec3 uColor[N]; uniform float uSelected[N]; uniform float uOccupied[N];
uniform float uTime; uniform vec3 uSun;
varying vec3 vPos; varying vec3 vNormalW; varying vec3 vViewDir;
float h3(vec3 p){ p = fract(p*0.3183099+0.1); p*=17.0; return fract(p.x*p.y*p.z*(p.x+p.y+p.z)); }
float n3(vec3 x){ vec3 i=floor(x); vec3 f=fract(x); f=f*f*(3.0-2.0*f);
  return mix(mix(mix(h3(i),h3(i+vec3(1,0,0)),f.x),mix(h3(i+vec3(0,1,0)),h3(i+vec3(1,1,0)),f.x),f.y),
             mix(mix(h3(i+vec3(0,0,1)),h3(i+vec3(1,0,1)),f.x),mix(h3(i+vec3(0,1,1)),h3(i+vec3(1,1,1)),f.x),f.y),f.z); }
float fbm(vec3 p){ float s=0.0,a=0.5; for(int i=0;i<5;i++){ s+=a*n3(p); p*=2.03; a*=0.5; } return s; }
void main(){
  vec3 p = vPos;
  float land = fbm(p*2.2 + 3.1) + 0.25*fbm(p*7.0);
  float isLand = smoothstep(0.52, 0.56, land);
  // deep, cold ocean (XCOM-like) and dusty rust continents
  vec3 ocean = mix(vec3(0.005,0.03,0.08), vec3(0.02,0.09,0.18), fbm(p*5.0));
  vec3 ground = mix(vec3(0.16,0.07,0.045), vec3(0.34,0.2,0.12), fbm(p*9.0));
  ground = mix(ground, vec3(0.55,0.55,0.58), smoothstep(0.86, 0.97, abs(p.y))); // polar ice
  vec3 col = mix(ocean, ground, isLand);
  float coast = isLand * (1.0 - smoothstep(0.56, 0.60, land));
  col += vec3(0.05,0.2,0.3) * coast * 0.35;
  // sun lighting + occupation city lights on the night side
  float ndl = dot(normalize(vNormalW), normalize(uSun));
  float day = smoothstep(-0.15, 0.35, ndl);
  vec3 lit = col * (0.05 + 0.95 * day);
  float cities = step(0.82, n3(p*60.0)) * isLand * (1.0 - day);
  lit += vec3(1.0, 0.25, 0.2) * cities * 0.9;
  // territories
  vec3 overlay = vec3(0.0); float edgeGlow = 0.0;
  for (int i = 0; i < N; i++) {
    float ang = acos(clamp(dot(p, uCenter[i]), -1.0, 1.0));
    float wob = (n3(p*9.0 + float(i)*7.0) - 0.5) * 0.06;
    float r = uRadius[i] + wob;
    float inside = 1.0 - smoothstep(r - 0.004, r + 0.004, ang);
    float edge = exp(-pow((ang - r) / 0.006, 2.0));
    float pulse = 0.75 + 0.25 * sin(uTime * 2.4 + float(i));
    // hatching for occupied ground (diagonal stripes)
    float hatch = uOccupied[i] * step(0.5, fract((p.x + p.y * 1.3 + p.z) * 60.0)) * 0.5;
    overlay += uColor[i] * inside * (0.14 + 0.04 * uSelected[i] + hatch * 0.18);
    edgeGlow += edge * (0.9 + uSelected[i] * 1.4) * pulse;
    overlay += uColor[i] * edge * (1.1 + uSelected[i] * 0.5) * pulse;
  }
  lit = lit * (1.0 - min(1.0, length(overlay) * 0.6)) + overlay;
  float rim = pow(1.0 - max(dot(normalize(vNormalW), vViewDir), 0.0), 3.0);
  lit += vec3(0.25, 0.55, 0.9) * rim * 0.5 * (0.3 + day);
  gl_FragColor = vec4(pow(lit, vec3(2.2)), 1.0); // authored in display space → linear for the renderer
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

const atmoFrag = /* glsl */ `
varying vec3 vNormalW; varying vec3 vViewDir; varying vec3 vPos;
void main(){ float rim = pow(1.0 - abs(dot(normalize(vNormalW), vViewDir)), 3.0); gl_FragColor = vec4(vec3(0.12,0.35,1.0)*rim*1.6, rim);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

interface Props {
  statuses: Record<TerritoryId, TerritoryStatus>;
  selected: TerritoryId | null;
  onSelect: (id: TerritoryId | null) => void;
  /** Set to start the dive into a territory; onDived fires when the camera reaches the surface. */
  diveTo: TerritoryId | null;
  onDived: () => void;
  /** Territory to fly out of when returning from a mission (liberation reveal). */
  returnFrom: TerritoryId | null;
  /** Previous status per territory, so a liberation can animate from red/amber to green. */
  fromStatuses: Partial<Record<TerritoryId, TerritoryStatus>> | null;
  quality: "low" | "high";
}

function Planet({ statuses, selected, onSelect, fromStatuses, returnFrom }: Pick<Props, "statuses" | "selected" | "onSelect" | "fromStatuses" | "returnFrom">) {
  const mat = useMemo(
    () =>
      new THREE.ShaderMaterial({
        vertexShader: planetVert,
        fragmentShader: planetFrag,
        uniforms: {
          uCenter: { value: TERRITORIES.map((t) => territoryDir(t.lat, t.lon)) },
          uRadius: { value: TERRITORIES.map((t) => THREE.MathUtils.degToRad(t.radius)) },
          uColor: { value: TERRITORIES.map(() => new THREE.Color()) },
          uSelected: { value: TERRITORIES.map(() => 0) },
          uOccupied: { value: TERRITORIES.map(() => 0) },
          uTime: { value: 0 },
          uSun: { value: new THREE.Vector3(0.6, 0.35, 0.75).normalize() },
        },
      }),
    [],
  );
  const atmo = useMemo(
    () => new THREE.ShaderMaterial({ vertexShader: planetVert, fragmentShader: atmoFrag, transparent: true, blending: THREE.AdditiveBlending, side: THREE.BackSide, depthWrite: false }),
    [],
  );
  useEffect(() => () => { mat.dispose(); atmo.dispose(); }, [mat, atmo]);
  const reveal = useRef(0);
  const scratch = useRef({ a: new THREE.Color(), b: new THREE.Color() });

  const surfaceRef = useRef<THREE.Mesh>(null);
  useFrame((_, dt) => {
    if (!surfaceRef.current) return;
    const u = (surfaceRef.current.material as THREE.ShaderMaterial).uniforms;
    u.uTime.value += dt;
    // liberation reveal: blend from the old status colour after the camera pulls out
    if (returnFrom && reveal.current < 1) reveal.current = Math.min(1, reveal.current + dt / 3.2);
    const k = returnFrom ? THREE.MathUtils.smoothstep(reveal.current, 0.35, 0.9) : 1;
    TERRITORIES.forEach((t, i) => {
      const to = STATUS_COLOR[statuses[t.id]];
      const from = STATUS_COLOR[fromStatuses?.[t.id] ?? statuses[t.id]];
      (u.uColor.value[i] as THREE.Color).copy(scratch.current.a.set(from)).lerp(scratch.current.b.set(to), k);
      u.uSelected.value[i] += ((selected === t.id ? 1 : 0) - u.uSelected.value[i]) * Math.min(1, dt * 6);
      u.uOccupied.value[i] = statuses[t.id] === "occupied" ? 1 : 0;
    });
  });

  return (
    <group>
      <mesh
        ref={surfaceRef}
        material={mat}
        onClick={(e) => {
          e.stopPropagation();
          const p = e.point.clone().normalize();
          let best: TerritoryId | null = null, bestD = Infinity;
          for (const t of TERRITORIES) {
            const d = p.angleTo(territoryDir(t.lat, t.lon)) - THREE.MathUtils.degToRad(t.radius);
            if (d < 0.03 && d < bestD) { bestD = d; best = t.id; }
          }
          onSelect(best);
        }}
      >
        <sphereGeometry args={[1, 128, 96]} />
      </mesh>
      <mesh material={atmo} scale={1.06}>
        <sphereGeometry args={[1, 64, 48]} />
      </mesh>
    </group>
  );
}

/** Projects each territory's label onto the DOM overlay every frame (no React re-render). */
function LabelProjector({ labels }: { labels: RefObject<(HTMLButtonElement | null)[]> }) {
  const tmp = useRef({ v: new THREE.Vector3(), c: new THREE.Vector3(), dirs: TERRITORIES.map((t) => territoryDir(t.lat, t.lon)) });
  useFrame((state) => {
    const { v, c, dirs } = tmp.current;
    const els = labels.current;
    if (!els) return;
    c.copy(state.camera.position).normalize();
    const w = state.size.width, h = state.size.height;
    dirs.forEach((d, i) => {
      const el = els[i];
      if (!el) return;
      const facing = d.dot(c);
      v.copy(d).multiplyScalar(1.02).project(state.camera);
      el.style.transform = `translate(-50%, -50%) translate(${((v.x + 1) / 2) * w}px, ${((1 - v.y) / 2) * h}px)`;
      el.style.opacity = String(THREE.MathUtils.clamp((facing - 0.15) * 3, 0, 1));
      el.style.pointerEvents = facing > 0.3 ? "auto" : "none";
    });
  });
  return null;
}

/** Orbit distance that fits the whole planet in view, wider on portrait phones. */
function useOrbitLength() {
  const aspect = useThree((s) => s.size.width / Math.max(1, s.size.height));
  const vHalf = THREE.MathUtils.degToRad(20);
  const hHalf = Math.atan(Math.tan(vHalf) * aspect);
  return Math.max(3.4, 1.2 / Math.sin(Math.min(vHalf, hHalf)));
}

function MapCamera({ selected, diveTo, onDived, returnFrom }: Pick<Props, "selected" | "diveTo" | "onDived" | "returnFrom">) {
  const camera = useThree((s) => s.camera);
  const orbit = useOrbitLength();
  useEffect(() => {
    if (!returnFrom) camera.position.setLength(orbit);
  }, [orbit, camera, returnFrom]);
  const controls = useRef<OrbitControlsImpl>(null);
  const anim = useRef({ dive: 0, ret: returnFrom ? 0 : 1, done: false });
  const tmp = useRef({ want: new THREE.Vector3(), dir: new THREE.Vector3() });

  useEffect(() => {
    if (!returnFrom) return;
    const t = TERRITORIES.find((x) => x.id === returnFrom)!;
    camera.position.copy(territoryDir(t.lat, t.lon).multiplyScalar(1.12));
  }, [returnFrom, camera]);

  useFrame((_, dt) => {
    const c = controls.current;
    const a = anim.current;
    const { want, dir } = tmp.current;
    if (diveTo) {
      const t = TERRITORIES.find((x) => x.id === diveTo)!;
      a.dive = Math.min(1, a.dive + dt / 2.2);
      const k = a.dive * a.dive * (3 - 2 * a.dive);
      dir.copy(territoryDir(t.lat, t.lon));
      want.copy(dir).multiplyScalar(THREE.MathUtils.lerp(3.2, 1.04, k));
      camera.position.lerp(want, Math.min(1, dt * (2 + 6 * k)));
      camera.lookAt(0, 0, 0);
      if (c) c.enabled = false;
      if (a.dive >= 1 && !a.done) { a.done = true; onDived(); }
      return;
    }
    if (a.ret < 1) {
      // pull back out of the atmosphere after a mission
      a.ret = Math.min(1, a.ret + dt / 2.6);
      const len = THREE.MathUtils.lerp(1.12, orbit, 1 - (1 - a.ret) ** 3);
      camera.position.setLength(len);
      camera.lookAt(0, 0, 0);
      if (c) c.enabled = a.ret >= 1;
      return;
    }
    if (selected && c && c.enabled) {
      const t = TERRITORIES.find((x) => x.id === selected)!;
      want.copy(territoryDir(t.lat, t.lon)).multiplyScalar(camera.position.length());
      camera.position.lerp(want, Math.min(1, dt * 1.8));
      camera.position.setLength(THREE.MathUtils.lerp(camera.position.length(), orbit * 0.85, Math.min(1, dt * 2)));
    }
  });

  return <OrbitControls ref={controls} enablePan={false} minDistance={1.9} maxDistance={orbit * 1.4} rotateSpeed={0.5} zoomSpeed={0.6} autoRotate={!selected} autoRotateSpeed={0.25} enableDamping />;
}

export default function CampaignMap(props: Props) {
  const labels = useRef<(HTMLButtonElement | null)[]>([]);
  const start = useMemo(() => {
    const t = TERRITORIES[0];
    return territoryDir(t.lat + 8, t.lon - 25).multiplyScalar(3.4).toArray() as [number, number, number];
  }, []);
  return (
    <div className="absolute inset-0">
    <Canvas
      camera={{ position: start, fov: 40, near: 0.01, far: 200 }}
      dpr={props.quality === "high" ? [1, 1.75] : [1, 1.25]}
      gl={{ antialias: true, toneMapping: THREE.ACESFilmicToneMapping, outputColorSpace: THREE.SRGBColorSpace }}
      onPointerMissed={() => props.onSelect(null)}
    >
      <color attach="background" args={["#020308"]} />
      <Stars radius={60} depth={40} count={props.quality === "high" ? 5000 : 2000} factor={3} fade speed={0.3} />
      <Planet statuses={props.statuses} selected={props.selected} onSelect={props.onSelect} fromStatuses={props.fromStatuses} returnFrom={props.returnFrom} />
      <MapCamera selected={props.selected} diveTo={props.diveTo} onDived={props.onDived} returnFrom={props.returnFrom} />
      <LabelProjector labels={labels} />
      {props.quality === "high" && <Bloom strength={0.55} radius={0.4} threshold={0.82} />}
    </Canvas>
    <div className="pointer-events-none absolute inset-0 overflow-hidden">
      {TERRITORIES.map((t, i) => (
        <button
          key={t.id}
          ref={(el) => { labels.current[i] = el; }}
          type="button"
          onClick={() => props.onSelect(t.id)}
          className="rc-tag absolute left-0 top-0"
          style={{ opacity: 0 }}
          data-status={props.statuses[t.id]}
          data-selected={props.selected === t.id || undefined}
          aria-label={`${t.name}, ${props.statuses[t.id]}`}
        >
          <span className="rc-tag-dot" />
          {t.name}
        </button>
      ))}
    </div>
    </div>
  );
}
