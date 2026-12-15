// Original procedural SVG illustrations for sandbox powers (no third-party art).

import type { SandboxPowerId } from "@/sandbox/registry";

export function PowerIcon({ id, className = "h-9 w-9" }: { id: SandboxPowerId; className?: string }) {
  const common = { className, viewBox: "0 0 48 48", "aria-hidden": true } as const;
  switch (id) {
    case "asteroid":
      return (
        <svg {...common}>
          <defs>
            <linearGradient id="ast-trail" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0" stopColor="#ff6a1a" stopOpacity="0" />
              <stop offset="1" stopColor="#ffb347" />
            </linearGradient>
            <radialGradient id="ast-rock" cx="0.4" cy="0.35">
              <stop offset="0" stopColor="#a08a74" />
              <stop offset="1" stopColor="#3a2e26" />
            </radialGradient>
          </defs>
          <path d="M4 6 L28 26 L24 30 Z" fill="url(#ast-trail)" />
          <path d="M8 4 L32 22 L28 26 Z" fill="url(#ast-trail)" opacity="0.6" />
          <path d="M30 22 l7 -3 l6 4 l1 8 l-5 6 l-8 1 l-5 -5 l0 -7 z" fill="url(#ast-rock)" stroke="#ffb347" strokeWidth="1.2" />
          <circle cx="35" cy="30" r="1.6" fill="#2a211b" />
          <circle cx="39" cy="26" r="1" fill="#2a211b" />
        </svg>
      );
    case "meteor_shower":
      return (
        <svg {...common}>
          {[
            [6, 6, 20, 20],
            [18, 4, 32, 18],
            [4, 18, 18, 32],
            [20, 20, 36, 36],
          ].map(([x1, y1, x2, y2], i) => (
            <g key={i}>
              <line x1={x1} y1={y1} x2={x2} y2={y2} stroke="#ff8a3a" strokeWidth="2" strokeLinecap="round" opacity="0.7" />
              <circle cx={x2} cy={y2} r={2.6} fill="#c9a98a" stroke="#ffcf8a" strokeWidth="0.8" />
            </g>
          ))}
        </svg>
      );
    case "laser":
      return (
        <svg {...common}>
          <circle cx="24" cy="40" r="5" fill="#ff3b6b" opacity="0.35" />
          <rect x="21.5" y="4" width="5" height="36" rx="2.5" fill="#ff3b6b" />
          <rect x="23" y="4" width="2" height="36" rx="1" fill="#ffe1ea" />
        </svg>
      );
    case "freeze":
      return (
        <svg {...common} stroke="#9fe3ff" strokeWidth="2.2" strokeLinecap="round" fill="none">
          <line x1="24" y1="5" x2="24" y2="43" />
          <line x1="7.5" y1="14.5" x2="40.5" y2="33.5" />
          <line x1="7.5" y1="33.5" x2="40.5" y2="14.5" />
          <path d="M19 9 l5 4 l5 -4 M19 39 l5 -4 l5 4" />
        </svg>
      );
    case "black_hole":
      return (
        <svg {...common}>
          <ellipse cx="24" cy="24" rx="20" ry="7" fill="none" stroke="#ffb347" strokeWidth="2.5" opacity="0.85" />
          <ellipse cx="24" cy="24" rx="14" ry="4.5" fill="none" stroke="#ff6a1a" strokeWidth="1.5" opacity="0.7" />
          <circle cx="24" cy="24" r="8" fill="#000" stroke="#8b5cf6" strokeWidth="1.2" />
        </svg>
      );
    case "core_meltdown":
      return (
        <svg {...common}>
          <circle cx="24" cy="24" r="17" fill="#1b2a3a" stroke="#ff6a1a" strokeWidth="1" />
          <path d="M24 7 L21 17 L27 21 L22 30 L26 41 M21 17 L12 15 M27 21 L37 18 M22 30 L12 33 M26 41" stroke="#ffb347" strokeWidth="1.8" fill="none" strokeLinejoin="round" />
          <circle cx="24" cy="24" r="4" fill="#ff6a1a" opacity="0.8" />
        </svg>
      );
  }
}
