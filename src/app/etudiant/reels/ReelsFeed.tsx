"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { applyToMission } from "@/app/actions";
import { ModeToggle, ReelPlayer, type ReelCardData, type ReelMode } from "@/components/ReelPlayer";

/** Fil vertical façon Reels : un Reel par écran, lecture automatique de celui qui est visible. */
export function ReelsFeed({ items }: { items: ReelCardData[] }) {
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
        <Link className="btn ghost sm" href="/etudiant">← Liste</Link>
        <span className="small muted">{active + 1} / {items.length}</span>
        <ModeToggle mode={mode} onChange={setMode} />
        <button type="button" className="btn sm" onClick={() => setVoiceOn((v) => !v)} aria-pressed={voiceOn}>
          {voiceOn ? "Son activé" : "Activer le son"}
        </button>
      </div>
      <div className="reels-scroll">
        {items.map((it, i) => (
          <div key={it.missionId} className="reels-slot" data-index={i} ref={(el) => { refs.current[i] = el; }}>
            <ReelPlayer data={it} active={i === active} voiceOn={voiceOn} mode={mode}>
              <details className="reel-apply">
                <summary className="btn sm">Postuler</summary>
                <form action={applyToMission} className="grid gap-2">
                  <input type="hidden" name="missionId" value={it.missionId} />
                  <input type="hidden" name="back" value="/etudiant/reels" />
                  <textarea name="message" required minLength={10} aria-label="Votre message" defaultValue="Bonjour, votre mission correspond à mes compétences. Je peux livrer dans les délais indiqués." />
                  <button className="btn sm" type="submit">Envoyer ma candidature</button>
                </form>
              </details>
            </ReelPlayer>
          </div>
        ))}
      </div>
    </div>
  );
}
