import type { Metadata } from "next";
import { SandboxApp } from "@/components/sandbox/SandboxApp";

export const metadata: Metadata = { title: "Conquest — GODMODE" };

export default function ConquestPage() {
  return <SandboxApp mode="conquest" />;
}
