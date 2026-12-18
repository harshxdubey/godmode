import { notFound } from "next/navigation";
import { LineupLoader } from "@/components/reclaim/LineupLoader";

// Dev-only character lineup for art review (never served in production builds).
export default function ReclaimLineupPage() {
  if (process.env.NODE_ENV === "production") notFound();
  return <LineupLoader />;
}
