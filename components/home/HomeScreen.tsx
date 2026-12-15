"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { useConquestProgress } from "@/lib/conquestProgress";
import { useQuality } from "@/lib/graphics";
import { CONQUEST_LEVELS, LEVEL_IDS } from "@/sandbox/conquest";

const PlanetScene = dynamic(() => import("@/components/scene/PlanetScene"), { ssr: false });

/** Two ways to play the same destruction game, over the live planet. */
export function HomeScreen() {
  const quality = useQuality();
  const progress = useConquestProgress();
  const stars = LEVEL_IDS.reduce((n, id) => n + (progress.records[id]?.bestStars ?? 0), 0);
  const built = LEVEL_IDS.filter((id) => CONQUEST_LEVELS[id].available).length;

  return (
    <main className="fixed inset-0 overflow-hidden bg-[#02030a]">
      <div className="absolute inset-0 opacity-90">
        <PlanetScene health={100} quality={quality} fill={0.85} fallback={null} />
      </div>
      <div className="pointer-events-none absolute inset-0 flex flex-col justify-end bg-[linear-gradient(to_top,#02030af2_0%,#02030a99_40%,transparent_70%)] px-5 pb-[max(24px,env(safe-area-inset-bottom))] sm:justify-center sm:bg-[linear-gradient(to_right,#02030af2_0%,#02030a88_40%,transparent_65%)] sm:px-12">
        <div className="pointer-events-auto max-w-md">
          <p className="text-[10px] uppercase tracking-[0.45em] text-slate-400">The AI Universe Sandbox</p>
          <h1 className="mt-2 text-5xl font-extralight tracking-[0.3em] text-white sm:text-6xl">GODMODE</h1>
          <p className="mt-2 text-sm text-slate-400">Every crater stays. Every planet falls.</p>

          <div className="mt-8 flex flex-col gap-3">
            <Link
              href="/conquest"
              className="group flex min-h-[72px] items-center justify-between rounded-xl border border-amber-300/60 bg-amber-300/10 px-5 transition hover:bg-amber-300/20"
            >
              <span>
                <span className="block text-sm font-semibold uppercase tracking-[0.25em] text-white">Conquest</span>
                <span className="block text-xs text-slate-300">Limited energy. Three lives. Destroy the planet.</span>
                <span className="mt-1 block text-[11px] text-amber-200/90">
                  ★ {stars}/{LEVEL_IDS.length * 3} · {built} of {LEVEL_IDS.length} planets ready
                </span>
              </span>
              <span className="text-amber-300 transition group-hover:translate-x-0.5">→</span>
            </Link>
            <Link
              href="/sandbox"
              className="group flex min-h-[64px] items-center justify-between rounded-xl border border-[#20BFFF]/60 bg-[#20BFFF]/10 px-5 transition hover:bg-[#20BFFF]/20"
            >
              <span>
                <span className="block text-sm font-semibold uppercase tracking-[0.25em] text-white">Free Destruction</span>
                <span className="block text-xs text-slate-400">Unlimited powers. No rules. Just you and a planet.</span>
              </span>
              <span className="text-[#20BFFF] transition group-hover:translate-x-0.5">→</span>
            </Link>
          </div>
        </div>
      </div>
    </main>
  );
}
