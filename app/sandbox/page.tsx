import type { Metadata } from "next";
import { SandboxApp } from "@/components/sandbox/SandboxApp";

export const metadata: Metadata = { title: "Free Destruction — GODMODE" };

export default function SandboxPage() {
  return <SandboxApp />;
}
