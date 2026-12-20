"use client";
import dynamic from "next/dynamic";
const EnvironmentLab = dynamic(() => import("./EnvironmentLab"), { ssr: false });
export function EnvironmentLabLoader() {
  return <EnvironmentLab />;
}
