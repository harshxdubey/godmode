"use client";

import { useEffect, useState } from "react";
import { cosmicAudio, MUSIC_TRACKS, SFX_IDS, validateTracks, type MusicTrack } from "@/lib/cosmicAudio";

const btn: React.CSSProperties = {
  padding: "6px 10px",
  margin: 4,
  background: "#1d2b53",
  color: "#fff1e8",
  border: "2px solid #ffa300",
  borderRadius: 4,
  fontFamily: "monospace",
  cursor: "pointer",
};

export function AudioLab() {
  const [music, setMusic] = useState(0.6);
  const [sfxVol, setSfxVol] = useState(0.8);
  const [playing, setPlaying] = useState<MusicTrack | null>(null);
  const [paused, setPaused] = useState(false);
  const [pitch, setPitch] = useState(1);
  const [issues, setIssues] = useState<string>("");

  useEffect(() => {
    const bad = validateTracks();
    const text = bad.length ? bad.map((b) => `${b.track}: ${b.leadSteps}/${b.expected}`).join(", ") : "all tracks OK";
    const id = requestAnimationFrame(() => setIssues(text));
    (window as unknown as { __cosmicAudio?: typeof cosmicAudio }).__cosmicAudio = cosmicAudio; // dev bench only
    return () => {
      cancelAnimationFrame(id);
      cosmicAudio.stopMusic(0.2);
    };
  }, []);

  const unlock = () => cosmicAudio.unlock();

  return (
    <main style={{ minHeight: "100vh", background: "#0b0d1f", color: "#fff1e8", padding: 24, fontFamily: "monospace" }}>
      <h1 style={{ fontSize: 22, marginBottom: 8 }}>Cosmic Run — Audio Lab (dev only)</h1>
      <p style={{ opacity: 0.7 }}>Lead-line check: <span data-testid="track-check">{issues}</span></p>

      <section style={{ marginTop: 16 }}>
        <h2>Music {playing ? `— playing: ${playing}` : ""}</h2>
        {MUSIC_TRACKS.map((t) => (
          <button
            key={t}
            style={{ ...btn, borderColor: playing === t ? "#00e436" : "#ffa300" }}
            onClick={() => {
              unlock();
              cosmicAudio.playMusic(t);
              setPlaying(t);
            }}
          >
            {t}
          </button>
        ))}
        <button
          style={btn}
          onClick={() => {
            cosmicAudio.stopMusic();
            setPlaying(null);
          }}
        >
          stop
        </button>
        <button
          style={btn}
          onClick={() => {
            unlock();
            cosmicAudio.setPaused(!paused);
            setPaused(!paused);
          }}
        >
          {paused ? "unduck" : "duck (pause)"}
        </button>
      </section>

      <section style={{ marginTop: 16 }}>
        <h2>Sound effects</h2>
        {SFX_IDS.map((id) => (
          <button
            key={id}
            style={btn}
            onClick={() => {
              unlock();
              cosmicAudio.sfx(id, { pitch });
            }}
          >
            {id}
          </button>
        ))}
        <div style={{ marginTop: 8 }}>
          <label>
            pitch {pitch.toFixed(2)}{" "}
            <input type="range" min={0.5} max={2} step={0.05} value={pitch} onChange={(e) => setPitch(Number(e.target.value))} />
          </label>
        </div>
      </section>

      <section style={{ marginTop: 16 }}>
        <h2>Volume</h2>
        <label style={{ display: "block" }}>
          music {Math.round(music * 100)}%{" "}
          <input
            type="range"
            min={0}
            max={1}
            step={0.01}
            value={music}
            onChange={(e) => {
              const v = Number(e.target.value);
              setMusic(v);
              cosmicAudio.setMusicVolume(v);
            }}
          />
        </label>
        <label style={{ display: "block" }}>
          sfx {Math.round(sfxVol * 100)}%{" "}
          <input
            type="range"
            min={0}
            max={1}
            step={0.01}
            value={sfxVol}
            onChange={(e) => {
              const v = Number(e.target.value);
              setSfxVol(v);
              cosmicAudio.setSfxVolume(v);
            }}
          />
        </label>
      </section>
    </main>
  );
}
