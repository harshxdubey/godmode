"use client";

// Dev-only art review: the Reclaim cast side by side under the Landing Zone's light, with orbit controls.
import { Environment, OrbitControls } from "@react-three/drei";
import { Canvas, useThree } from "@react-three/fiber";
import { Suspense, useEffect, useState } from "react";
import * as THREE from "three";
import { Bloom } from "@/components/scene/effects/Bloom";
import { createMission, type Enemy, type MissionState } from "@/sandbox/reclaim/mission";
import { EnemyActor, PlayerActor } from "./actors";

function makeSim(): MissionState {
  const s = createMission(1);
  s.player.x = 0; s.player.z = 0; s.player.y = 0; s.player.yaw = 0; s.player.vx = 0; s.player.vz = 0; s.player.onGround = true;
  const base = { vx: 0, vz: 0, yaw: 0, hp: 1, maxHp: 1, state: "move", t: 0, cooldown: 9, orbCooldown: 9, orbit: 0, attack: "shot", phase: 1, hitFlash: 0, deadFor: 0 } as const;
  const list: Enemy[] = [
    { ...base, id: 1, kind: "drone", x: -2.6, z: 0.5, y: 1.6, state: "spawn" } as Enemy,
    { ...base, id: 2, kind: "guardian", x: 3.2, z: 0.5, y: 0, state: "spawn" } as Enemy,
    { ...base, id: 3, kind: "warden", x: 9, z: -3, y: 0, state: "spawn" } as Enemy,
  ];
  s.enemies = list;
  s.events = [];
  return s;
}

function DevHook() {
  const get = useThree((s) => s.get);
  useEffect(() => { (window as unknown as Record<string, unknown>).__lineup = get; }, [get]);
  return null;
}

export default function Lineup() {
  const [sim] = useState(() => ({ current: makeSim() }));
  return (
    <div style={{ position: "fixed", inset: 0, background: "#000" }}>
      <Canvas shadows camera={{ position: [1.5, 2.2, 7.5], fov: 45 }} gl={{ toneMapping: THREE.ACESFilmicToneMapping, outputColorSpace: THREE.SRGBColorSpace }}>
        <color attach="background" args={["#3a1d22"]} />
        <fogExp2 attach="fog" args={["#7a3a2c", 0.02]} />
        <Suspense fallback={null}>
          <Environment files="/assets/reclaim/hdri/kiara_9_dusk_1k.hdr" environmentIntensity={0.45} />
          <PlayerActor sim={sim} />
          {sim.current.enemies.map((e) => <EnemyActor key={e.id} sim={sim} id={e.id} kind={e.kind} />)}
        </Suspense>
        <directionalLight position={[20, 25, 18]} intensity={2.6} color="#ffc29a" castShadow shadow-mapSize={[2048, 2048]} shadow-camera-left={-15} shadow-camera-right={15} shadow-camera-top={15} shadow-camera-bottom={-15} />
        <hemisphereLight args={["#b9a0d8", "#5a2a20", 0.85]} />
        <mesh rotation-x={-Math.PI / 2} receiveShadow>
          <planeGeometry args={[80, 80]} />
          <meshStandardMaterial color="#8a5a44" roughness={0.9} />
        </mesh>
        <OrbitControls target={[1.5, 1.2, 0]} makeDefault />
        <DevHook />
        <Bloom strength={0.7} radius={0.45} threshold={0.82} />
      </Canvas>
    </div>
  );
}
