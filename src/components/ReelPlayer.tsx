"use client";

import { useState } from "react";
import type { coverSpec } from "@/lib/cover";
import type { Reel } from "@/lib/ai/reel";
import type { Scene } from "@/lib/ai/scene";
import { ReelEditor } from "./ReelEditor";
import { ScenePlayer } from "@/components/ScenePlayer";
import { SceneComic } from "@/components/SceneComic";
import { LEVEL_LABEL, mad, type Level } from "@/lib/types";

export interface ReelCardData {
  missionId: string;
  cover: ReturnType<typeof coverSpec>;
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
  applied?: boolean;
  unavailable?: boolean;
  score?: number;
  why?: string;
}

export type ReelMode = "scene" | "texte";

/**
 * Lecture d'un Reel. Mode « scene » : scène animée (personnages, décors, répliques).
 * Mode « texte » : la même scène en bande dessinée, une case par plan.
 * Dans les deux cas la rémunération reste affichée en bas, lue dans la grille et jamais
 * dans le script du modèle.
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
  const [failedVideo, setFailedVideo] = useState("");
  const videoKey = data.reel.videoKey;
  return (
    <div className={`reel ${mode === "scene" ? "reel-scene" : "reel-bd"}`} aria-label={`Reel : ${data.title}`}>
      <div className="reel-bg" aria-hidden="true">
        <span className="blob b1" />
        <span className="blob b2" />
      </div>
      <div className="reel-top">
        <span className="eyebrow">{data.company}{data.city && ` · ${data.city}`}</span>
        {typeof data.score === "number" && <span className="match reel-match">{data.score}<small>pour vous</small></span>}
      </div>
      <div className="reel-stage">
        {mode === "scene" ? (
          videoKey && failedVideo !== videoKey ? (
            <video key={videoKey} className="w-full max-h-[52svh] rounded-xl bg-black" controls
              src={"/api/reels/"+data.missionId+"?v="+videoKey} playsInline loop autoPlay={active}
              muted={!voiceOn} onError={()=>setFailedVideo(videoKey)} />
          ) : <ScenePlayer cover={data.cover} scene={data.scene} active={active} voiceOn={voiceOn} />
        ) : (
          <SceneComic scene={data.scene} active={active} voiceOn={voiceOn} />
        )}
      </div>
      <div className="reel-bottom">
        <h3>{data.title}</h3>
        <p className="reel-meta">
          {data.duration_days} jours · {LEVEL_LABEL[data.level]} · {mad(data.price_min)} – {mad(data.price_max)}
        </p>
        {data.why && <p className="reel-why">{data.why}</p>}
        <div className="flex flex-wrap items-start gap-1">
          {data.skills.slice(0, 4).map((s) => <span key={s} className="reel-skill">{s}</span>)}
        </div>
        {children}
      </div>
    </div>
  );
}

/** Bascule scène animée / version texte (BD). */
export function ModeToggle({ mode, onChange }: { mode: ReelMode; onChange: (m: ReelMode) => void }) {
  return (
    <div className="mode-toggle" role="group" aria-label="Format du Reel">
      <button type="button" className="btn ghost sm" aria-pressed={mode === "scene"} onClick={() => onChange("scene")}>Scène</button>
      <button type="button" className="btn ghost sm" aria-pressed={mode === "texte"} onClick={() => onChange("texte")}>BD</button>
    </div>
  );
}

/** Aperçu isolé (page mission) avec bouton de voix et choix du format. */
export function ReelPreview({ data, editable }: { data: ReelCardData; editable?: boolean }) {
  const [preview, setPreview] = useState<ReelCardData>();
  const [voiceOn, setVoiceOn] = useState(false);
  const [mode, setMode] = useState<ReelMode>("scene");
  return (
    <div className="grid justify-items-center gap-2">
      <ReelPlayer data={preview ?? data} active voiceOn={voiceOn} mode={mode} />
      <div className="flex flex-wrap gap-2 justify-center">
        <ModeToggle mode={mode} onChange={setMode} />
        <button type="button" className="btn ghost sm" onClick={() => setVoiceOn((v) => !v)} aria-pressed={voiceOn}>
          {voiceOn ? "Couper la voix" : "Écouter la voix"}
        </button>
      </div>
      {editable && <ReelEditor data={data} preview={setPreview} />}
    </div>
  );
}
