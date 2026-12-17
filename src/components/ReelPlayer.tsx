"use client";

import { useEffect, useState } from "react";
import type { Reel } from "@/lib/ai/reel";
import type { Scene } from "@/lib/ai/scene";
import { ScenePlayer } from "@/components/ScenePlayer";
import { LEVEL_LABEL, mad, type Level } from "@/lib/types";

export interface ReelCardData {
  missionId: string;
  title: string;
  company: string;
  city: string;
  price_min: number;
  price_max: number;
  duration_days: number;
  level: Level;
  skills: string[];
  reel: Reel;
  scene: Scene;
  score?: number;
  why?: string;
}

const STEP_MS = 2600;

export type ReelMode = "scene" | "texte";

/**
 * Lecture d'un Reel. Mode « texte » : accroche → points clés → rémunération → appel à postuler.
 * Mode « scene » : scène animée (personnages, décors, répliques) ; la rémunération reste affichée
 * en bas, lue dans la grille et jamais dans le script du modèle.
 */
export function ReelPlayer({
  data,
  active,
  voiceOn,
  mode = "scene",
  children,
}: {
  data: ReelCardData;
  active: boolean;
  voiceOn: boolean;
  mode?: ReelMode;
  children?: React.ReactNode;
}) {
  const textActive = active && mode === "texte";
  const slides = [
    { kind: "hook", text: data.reel.hook },
    ...data.reel.points.map((p) => ({ kind: "point", text: p })),
    { kind: "pay", text: `${mad(data.price_min)} – ${mad(data.price_max)}` },
    { kind: "cta", text: data.reel.cta },
  ];
  const [step, setStep] = useState(0);

  useEffect(() => {
    if (!textActive) return;
    setStep(0);
    const id = setInterval(() => setStep((s) => (s + 1) % slides.length), STEP_MS);
    return () => clearInterval(id);
  }, [textActive, slides.length]);

  // Voix off du navigateur (Web Speech API, gratuite, sans serveur)
  useEffect(() => {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
    // En mode scène, c'est ScenePlayer qui fait parler les personnages.
    if (textActive && voiceOn) {
      window.speechSynthesis.cancel();
      const u = new SpeechSynthesisUtterance(data.reel.voiceover);
      u.lang = "fr-FR";
      u.rate = 1.05;
      window.speechSynthesis.speak(u);
    }
    return () => {
      if (textActive) window.speechSynthesis.cancel();
    };
  }, [textActive, voiceOn, data.reel.voiceover]);

  const slide = slides[step];
  return (
    <div className={`reel${mode === "scene" ? " reel-scene" : ""}`} aria-label={`Reel : ${data.title}`}>
      <div className="reel-bg" aria-hidden="true">
        <span className="blob b1" />
        <span className="blob b2" />
      </div>
      {mode === "texte" && (
        <div className="reel-progress" aria-hidden="true">
          {slides.map((_, i) => (
            <span key={i} className={i < step ? "done" : i === step && active ? "run" : ""} style={{ animationDuration: `${STEP_MS}ms` }} />
          ))}
        </div>
      )}
      <div className="reel-top">
        <span className="eyebrow">{data.company}{data.city && ` · ${data.city}`}</span>
        {typeof data.score === "number" && <span className="match reel-match">{data.score}<small>pour vous</small></span>}
      </div>
      <div className="reel-stage">
        {mode === "scene" ? (
          <ScenePlayer scene={data.scene} active={active} voiceOn={voiceOn} />
        ) : (
          <p key={`${step}-${active}`} className={`reel-text ${slide.kind}`}>
            {slide.kind === "pay" && <span className="reel-label">Rémunération</span>}
            {slide.text}
          </p>
        )}
      </div>
      <div className="reel-bottom">
        <h3>{data.title}</h3>
        <p className="reel-meta">
          {data.duration_days} jours · {LEVEL_LABEL[data.level]}
          {mode === "scene" && ` · ${mad(data.price_min)} – ${mad(data.price_max)}`}
        </p>
        {data.why && <p className="reel-why">{data.why}</p>}
        <div className="flex flex-wrap gap-1">
          {data.skills.slice(0, 4).map((s) => <span key={s} className="reel-skill">{s}</span>)}
        </div>
        {children}
      </div>
    </div>
  );
}

/** Bascule scène animée / version texte. */
export function ModeToggle({ mode, onChange }: { mode: ReelMode; onChange: (m: ReelMode) => void }) {
  return (
    <div className="mode-toggle" role="group" aria-label="Format du Reel">
      <button type="button" className="btn ghost sm" aria-pressed={mode === "scene"} onClick={() => onChange("scene")}>Scène</button>
      <button type="button" className="btn ghost sm" aria-pressed={mode === "texte"} onClick={() => onChange("texte")}>Texte</button>
    </div>
  );
}

/** Aperçu isolé (page mission) avec bouton de voix et choix du format. */
export function ReelPreview({ data }: { data: ReelCardData }) {
  const [voiceOn, setVoiceOn] = useState(false);
  const [mode, setMode] = useState<ReelMode>("scene");
  return (
    <div className="grid justify-items-center gap-2">
      <ReelPlayer data={data} active voiceOn={voiceOn} mode={mode} />
      <div className="flex flex-wrap gap-2 justify-center">
        <ModeToggle mode={mode} onChange={setMode} />
        <button type="button" className="btn ghost sm" onClick={() => setVoiceOn((v) => !v)} aria-pressed={voiceOn}>
          {voiceOn ? "Couper la voix" : "Écouter la voix"}
        </button>
      </div>
    </div>
  );
}
