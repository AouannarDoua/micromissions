"use client";

import { useEffect, useRef, useState } from "react";
import { inviteStudent } from "@/app/actions";
import { ModeToggle, type ReelMode } from "@/components/ReelPlayer";
import { ScenePlayer } from "@/components/ScenePlayer";
import { SceneComic } from "@/components/SceneComic";
import type { Scene } from "@/lib/ai/scene";
import { LEVEL_LABEL, type Level } from "@/lib/types";

export interface TalentCardData {
  studentId: string;
  firstName: string;
  filiere: string;
  city: string;
  score: number;
  missionsDone: number;
  skills: { name: string; level: Level }[];
  scene: Scene;
}

/** Fil vertical de talents, façon Reels : une scène par étudiant·e et un bouton pour l'inviter. */
export function TalentsFeed({ items, missions }: { items: TalentCardData[]; missions: { id: string; title: string }[] }) {
  const [active, setActive] = useState(0);
  const [voiceOn, setVoiceOn] = useState(false);
  const [mode, setMode] = useState<ReelMode>("scene");
  const refs = useRef<(HTMLDivElement | null)[]>([]);

  useEffect(() => {
    const obs = new IntersectionObserver(
      (entries) => {
        for (const e of entries) if (e.isIntersecting) setActive(Number((e.target as HTMLElement).dataset.index));
      },
      { threshold: 0.6 },
    );
    refs.current.forEach((el) => el && obs.observe(el));
    return () => obs.disconnect();
  }, [items.length]);

  useEffect(() => () => window.speechSynthesis?.cancel(), []);

  return (
    <div className="reels-wrap">
      <div className="reels-bar">
        <span className="small muted">{active + 1} / {items.length}</span>
        <ModeToggle mode={mode} onChange={setMode} />
        <button type="button" className="btn sm" onClick={() => setVoiceOn((v) => !v)} aria-pressed={voiceOn}>
          {voiceOn ? "Son activé" : "Activer le son"}
        </button>
      </div>
      <div className="reels-scroll">
        {items.map((it, i) => (
          <div key={it.studentId} className="reels-slot" data-index={i} ref={(el) => { refs.current[i] = el; }}>
            <div className={`reel ${mode === "scene" ? "reel-scene" : "reel-bd"}`} aria-label={`Talent : ${it.firstName}`}>
              <div className="reel-bg" aria-hidden="true">
                <span className="blob b1" />
                <span className="blob b2" />
              </div>
              <div className="reel-top">
                <span className="eyebrow">{it.filiere || "Étudiant·e"}{it.city && ` · ${it.city}`}</span>
                <span className="match reel-match">{it.score}<small>score</small></span>
              </div>
              <div className="reel-stage">
                {mode === "scene" ? (
                  <ScenePlayer scene={it.scene} active={i === active} voiceOn={voiceOn} />
                ) : (
                  <SceneComic scene={it.scene} active={i === active} voiceOn={voiceOn} />
                )}
              </div>
              <div className="reel-bottom">
                <h3>{it.firstName}</h3>
                <p className="reel-meta">
                  {it.missionsDone} mission{it.missionsDone > 1 ? "s" : ""} réalisée{it.missionsDone > 1 ? "s" : ""}
                </p>
                <div className="flex flex-wrap gap-1">
                  {it.skills.slice(0, 4).map((k) => (
                    <span key={k.name} className="reel-skill">{k.name} · {LEVEL_LABEL[k.level]}</span>
                  ))}
                </div>
                {missions.length === 0 ? (
                  <p className="small">Publiez une mission pour pouvoir inviter ce talent.</p>
                ) : (
                  <details className="reel-apply">
                    <summary className="btn sm">Inviter à une mission</summary>
                    <form action={inviteStudent} className="grid gap-2">
                      <input type="hidden" name="studentId" value={it.studentId} />
                      <input type="hidden" name="back" value="/entreprise" />
                      <label className="sr-only" htmlFor={`mission-${it.studentId}`}>Mission</label>
                      <select id={`mission-${it.studentId}`} name="missionId" required defaultValue={missions[0].id}>
                        {missions.map((m) => <option key={m.id} value={m.id}>{m.title}</option>)}
                      </select>
                      <button className="btn sm" type="submit">Envoyer l&apos;invitation</button>
                    </form>
                  </details>
                )}
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
