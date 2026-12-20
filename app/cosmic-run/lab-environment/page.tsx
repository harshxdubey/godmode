import { notFound } from "next/navigation";
import { EnvironmentLabLoader } from "@/components/cosmic/EnvironmentLabLoader";

// Dev-only environment art lab (never served in production builds).
export default function CosmicEnvironmentLabPage() {
  if (process.env.NODE_ENV === "production") notFound();
  return <EnvironmentLabLoader />;
}
