"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { useQuality } from "@/lib/graphics";

const PlanetScene = dynamic(() => import("@/components/scene/PlanetScene"), { ssr: false });

/** Mode select over the live planet. */
export function HomeScreen() {
  const quality = useQuality();
  return (
    <main className="fixed inset-0 overflow-hidden bg-[#02030a]">
      <div className="absolute inset-0 opacity-90">
        <PlanetScene health={100} quality={quality} fill={0.85} fallback={null} />
      </div>
      <div className="pointer-events-none absolute inset-0 flex flex-col justify-end bg-[linear-gradient(to_top,#02030af2_0%,#02030a99_40%,transparent_70%)] px-5 pb-[max(24px,env(safe-area-inset-bottom))] sm:justify-center sm:bg-[linear-gradient(to_right,#02030af2_0%,#02030a88_40%,transparent_65%)] sm:px-12">
        <div className="pointer-events-auto max-w-md">
          <p className="text-[10px] uppercase tracking-[0.45em] text-slate-400">The AI Universe Sandbox</p>
          <h1 className="mt-2 text-5xl font-extralight tracking-[0.3em] text-white sm:text-6xl">GODMODE</h1>
          <p className="mt-2 text-sm text-slate-400">Your imagination. Your universe. Your rules.</p>

          <div className="mt-8 flex flex-col gap-3">
            <Link
              href="/sandbox"
              className="group flex min-h-[64px] items-center justify-between rounded-xl border border-[#20BFFF]/60 bg-[#20BFFF]/10 px-5 transition hover:bg-[#20BFFF]/20"
            >
              <span>
                <span className="block text-sm font-semibold uppercase tracking-[0.25em] text-white">Destruction Sandbox</span>
                <span className="block text-xs text-slate-400">Real-time. Pick a power, tap the planet.</span>
              </span>
              <span className="text-[#20BFFF]">→</span>
            </Link>
            <Link
              href="/guardian"
              className="flex min-h-[64px] items-center justify-between rounded-xl border border-white/15 px-5 transition hover:border-white/40"
            >
              <span>
                <span className="block text-sm font-semibold uppercase tracking-[0.25em] text-slate-200">Guardian vs CHAOS</span>
                <span className="block text-xs text-slate-400">Defend Earth across three levels.</span>
              </span>
              <span className="text-slate-400">→</span>
            </Link>
          </div>
        </div>
      </div>
    </main>
  );
}
