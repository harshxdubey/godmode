"use client";

// Responsive framing + smooth intro dolly + smooth re-centre. Works with Drei OrbitControls (makeDefault).
// The planet (with atmosphere) fills `fill` of the limiting viewport dimension.
// Three.js objects are read via get()/frame state inside callbacks (React Compiler friendly).

import { useFrame, useThree } from "@react-three/fiber";
import { useEffect, useRef } from "react";
import * as THREE from "three";
import type { OrbitControls as OrbitControlsImpl } from "three-stdlib";
import { ATMOSPHERE_SCALE, EARTH_RADIUS } from "./Earth";

const HOME_DIR = new THREE.Vector3(0.6, 0.25, 14).normalize();

export function fitDistance(fovDeg: number, aspect: number, fill: number) {
  const r = EARTH_RADIUS * ATMOSPHERE_SCALE;
  const halfV = THREE.MathUtils.degToRad(fovDeg / 2);
  const t = Math.tan(halfV) * Math.min(1, aspect); // portrait: width is the limit
  return r / (fill * t);
}

export function CameraRig({ fill = 0.8, recenterToken = 0 }: { fill?: number; recenterToken?: number }) {
  const get = useThree((s) => s.get);
  const width = useThree((s) => s.size.width);
  const height = useThree((s) => s.size.height);
  const hasControls = useThree((s) => !!s.controls);
  const target = useRef(0);
  const animating = useRef(true);
  const recentering = useRef(false);

  // Re-frame on resize / orientation change.
  useEffect(() => {
    const { camera, controls } = get();
    const d = fitDistance((camera as THREE.PerspectiveCamera).fov, width / height, fill);
    target.current = d;
    animating.current = true;
    const oc = controls as OrbitControlsImpl | null;
    if (oc) {
      oc.minDistance = d * 0.5;
      oc.maxDistance = d * 1.9;
    }
  }, [get, width, height, fill, hasControls]);

  // Smoothly return to the home view when the token changes.
  useEffect(() => {
    if (recenterToken === 0) return;
    recentering.current = true;
    animating.current = true;
  }, [recenterToken]);

  // Stop the auto-dolly as soon as the player grabs the camera.
  useEffect(() => {
    const oc = get().controls as OrbitControlsImpl | null;
    if (!oc) return;
    const stop = () => {
      animating.current = false;
      recentering.current = false;
    };
    oc.addEventListener("start", stop);
    return () => oc.removeEventListener("start", stop);
  }, [get, hasControls]);

  useFrame((state, delta) => {
    if (!animating.current || !target.current) return;
    const pos = state.camera.position;
    const k = Math.min(1, delta * 2.2);
    if (recentering.current) {
      const goal = HOME_DIR.clone().multiplyScalar(target.current);
      pos.lerp(goal, k);
      if (pos.distanceTo(goal) < 0.003) {
        recentering.current = false;
        animating.current = false;
      }
      return;
    }
    const cur = pos.length();
    const next = cur + (target.current - cur) * k;
    pos.setLength(next);
    if (Math.abs(next - target.current) < 0.002) animating.current = false;
  });

  return null;
}
