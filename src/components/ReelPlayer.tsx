"use client";

import { useEffect, useState } from "react";
import type { Reel } from "@/lib/ai/reel";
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
  score?: number;
  why?: string;
}

const STEP_MS = 2600;

/** Lecture d'un Reel : accroche → points clés → rémunération → appel à postuler, en boucle. */
export function ReelPlayer({ data, active, voiceOn, children }: { data: ReelCardData; active: boolean; voiceOn: boolean; children?: React.ReactNode }) {
  const slides = [
    { kind: "hook", text: data.reel.hook },
    ...data.reel.points.map((p) => ({ kind: "point", text: p })),
    { kind: "pay", text: `${mad(data.price_min)} – ${mad(data.price_max)}` },
    { kind: "cta", text: data.reel.cta },
  ];
  const [step, setStep] = useState(0);

  useEffect(() => {
    if (!active) return;
    setStep(0);
    const id = setInterval(() => setStep((s) => (s + 1) % slides.length), STEP_MS);
    return () => clearInterval(id);
  }, [active, slides.length]);

  // Voix off du navigateur (Web Speech API, gratuite, sans serveur)
  useEffect(() => {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
    if (active && voiceOn) {
      window.speechSynthesis.cancel();
      const u = new SpeechSynthesisUtterance(data.reel.voiceover);
      u.lang = "fr-FR";
      u.rate = 1.05;
      window.speechSynthesis.speak(u);
    }
    return () => {
      if (active) window.speechSynthesis.cancel();
    };
  }, [active, voiceOn, data.reel.voiceover]);

  const slide = slides[step];
  return (
    <div className="reel" aria-label={`Reel : ${data.title}`}>
      <div className="reel-bg" aria-hidden="true">
        <span className="blob b1" />
        <span className="blob b2" />
      </div>
      <div className="reel-progress" aria-hidden="true">
        {slides.map((_, i) => (
          <span key={i} className={i < step ? "done" : i === step && active ? "run" : ""} style={{ animationDuration: `${STEP_MS}ms` }} />
        ))}
      </div>
      <div className="reel-top">
        <span className="eyebrow">{data.company}{data.city && ` · ${data.city}`}</span>
        {typeof data.score === "number" && <span className="match reel-match">{data.score}<small>pour vous</small></span>}
      </div>
      <div className="reel-stage">
        <p key={`${step}-${active}`} className={`reel-text ${slide.kind}`}>
          {slide.kind === "pay" && <span className="reel-label">Rémunération</span>}
          {slide.text}
        </p>
      </div>
      <div className="reel-bottom">
        <h3>{data.title}</h3>
        <p className="reel-meta">{data.duration_days} jours · {LEVEL_LABEL[data.level]}</p>
        {data.why && <p className="reel-why">{data.why}</p>}
        <div className="flex flex-wrap gap-1">
          {data.skills.slice(0, 4).map((s) => <span key={s} className="reel-skill">{s}</span>)}
        </div>
        {children}
      </div>
    </div>
  );
}

/** Aperçu isolé (page mission, côté entreprise) avec son bouton de voix. */
export function ReelPreview({ data }: { data: ReelCardData }) {
  const [voiceOn, setVoiceOn] = useState(false);
  return (
    <div className="grid justify-items-center gap-2">
      <ReelPlayer data={data} active voiceOn={voiceOn} />
      <button type="button" className="btn ghost sm" onClick={() => setVoiceOn((v) => !v)}>
        {voiceOn ? "Couper la voix" : "Écouter la voix off"}
      </button>
    </div>
  );
}
