"use client";

import { useEffect, useMemo, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { createAvatar } from "@dicebear/core";
import { openPeeps } from "@dicebear/collection";
import type { Backdrop, Expression, Scene, Shot } from "@/lib/ai/scene";

type Face = "smileBig" | "driven" | "awe" | "explaining" | "concerned" | "lovingGrin1" | "calm";
const FACE: Record<Expression, Face> = {
  heureux: "smileBig",
  concentre: "driven",
  surpris: "awe",
  explique: "explaining",
  inquiet: "concerned",
  fier: "lovingGrin1",
  calme: "calm",
};

const avatarCache = new Map<string, string>();
export function avatar(seed: string, expression: Expression): string {
  const key = `${seed}|${expression}`;
  let uri = avatarCache.get(key);
  if (!uri) {
    uri = createAvatar(openPeeps, { seed, face: [FACE[expression]] }).toDataUri();
    avatarCache.set(key, uri);
  }
  return uri;
}

/** Durée d'un plan : au moins 2,6 s, plus pour les longues répliques. */
export function shotDuration(shot: Shot): number {
  return Math.max(2600, shot.line.length * 60);
}

/** Décors SVG : un dessin simple par valeur de BACKDROPS. */
export function BackdropArt({ kind }: { kind: Backdrop }) {
  const common = { viewBox: "0 0 360 400", preserveAspectRatio: "xMidYMid slice", className: "scene-backdrop", "aria-hidden": true } as const;
  switch (kind) {
    case "bureau":
      return (
        <svg {...common}>
          <rect width="360" height="400" fill="#e8efe9" />
          <rect x="30" y="40" width="120" height="90" rx="6" fill="#cfe3f0" stroke="#9fb6c4" strokeWidth="4" />
          <line x1="90" y1="40" x2="90" y2="130" stroke="#9fb6c4" strokeWidth="3" />
          <rect x="220" y="60" width="100" height="14" rx="3" fill="#b9c8bd" />
          <rect x="230" y="30" width="16" height="30" fill="#d98c5f" /><rect x="252" y="38" width="16" height="22" fill="#176d5b" /><rect x="274" y="26" width="16" height="34" fill="#e0c25a" />
          <rect x="0" y="300" width="360" height="100" fill="#c9b79c" />
          <rect x="40" y="270" width="280" height="18" rx="4" fill="#8a6f4e" />
        </svg>
      );
    case "cafe":
      return (
        <svg {...common}>
          <rect width="360" height="400" fill="#f4e6d4" />
          <rect x="0" y="0" width="360" height="60" fill="#176d5b" />
          {[0, 1, 2, 3, 4, 5, 6, 7, 8].map((i) => <path key={i} d={`M${i * 40} 60 q20 24 40 0`} fill={i % 2 ? "#f7f7ed" : "#176d5b"} />)}
          <circle cx="300" cy="150" r="34" fill="#fff" stroke="#8a6f4e" strokeWidth="4" />
          <line x1="300" y1="150" x2="300" y2="128" stroke="#8a6f4e" strokeWidth="4" /><line x1="300" y1="150" x2="316" y2="156" stroke="#8a6f4e" strokeWidth="4" />
          <rect x="0" y="300" width="360" height="100" fill="#a9825a" />
          <ellipse cx="180" cy="300" rx="120" ry="14" fill="#6d4f33" />
        </svg>
      );
    case "coworking":
      return (
        <svg {...common}>
          <rect width="360" height="400" fill="#eef3df" />
          <rect x="20" y="30" width="320" height="140" rx="10" fill="#d5f36a" opacity="0.45" />
          {[50, 130, 210, 290].map((x) => <rect key={x} x={x - 25} y="60" width="50" height="70" rx="6" fill="#fff" opacity="0.8" />)}
          <path d="M40 300 q10 -60 30 -70 q-5 40 -10 70z" fill="#2f7d4f" /><rect x="34" y="290" width="40" height="30" rx="4" fill="#8a6f4e" />
          <rect x="0" y="310" width="360" height="90" fill="#d9d2c3" />
        </svg>
      );
    case "ecran":
      return (
        <svg {...common}>
          <rect width="360" height="400" fill="#1d2b27" />
          <rect x="40" y="40" width="280" height="180" rx="12" fill="#0f1a17" stroke="#3d5a50" strokeWidth="6" />
          {[70, 95, 120, 145, 170].map((y, i) => <rect key={y} x="64" y={y} width={[180, 120, 210, 90, 150][i]} height="10" rx="5" fill={i % 2 ? "#d5f36a" : "#5fb8a0"} opacity="0.8" />)}
          <rect x="165" y="220" width="30" height="40" fill="#3d5a50" />
          <rect x="0" y="300" width="360" height="100" fill="#2a3a35" />
        </svg>
      );
    case "ville":
      return (
        <svg {...common}>
          <rect width="360" height="400" fill="#bfe1ea" />
          <circle cx="290" cy="70" r="30" fill="#f6d36b" />
          {[[0, 150, 70], [70, 110, 60], [130, 170, 80], [210, 130, 60], [270, 160, 90]].map(([x, y, w]) => <rect key={x} x={x} y={y} width={w} height={300 - y} fill="#e3c9a3" stroke="#c7a982" strokeWidth="2" />)}
          <path d="M150 170 q15 -30 30 0z" fill="#176d5b" />
          <rect x="0" y="300" width="360" height="100" fill="#9b9b8f" />
          <rect x="0" y="345" width="360" height="6" fill="#f7f7ed" strokeDasharray="20 14" />
        </svg>
      );
    case "atelier":
      return (
        <svg {...common}>
          <rect width="360" height="400" fill="#f1ece2" />
          <rect x="30" y="50" width="300" height="10" fill="#8a6f4e" /><rect x="30" y="130" width="300" height="10" fill="#8a6f4e" />
          {[50, 90, 140, 200, 250, 290].map((x, i) => <rect key={x} x={x} y={i % 2 ? 20 : 28} width="26" height={i % 2 ? 30 : 22} rx="3" fill={["#d98c5f", "#176d5b", "#e0c25a", "#5fb8a0", "#c55a5a", "#7b6fb0"][i]} />)}
          {[60, 130, 230].map((x, i) => <circle key={x} cx={x} cy="110" r="16" fill={["#e0c25a", "#d98c5f", "#5fb8a0"][i]} />)}
          <rect x="0" y="300" width="360" height="100" fill="#b39b7a" />
        </svg>
      );
  }
}

const VOICE_PITCH = [1.12, 0.85];

/**
 * Déroulé d'une scène : index du plan courant, avance automatique et voix.
 * Voix Gemini (shot.audio) si présente ; sinon, ou si la lecture échoue (fichier absent,
 * lecture bloquée par le navigateur), voix du navigateur en secours. Partagé par ScenePlayer et SceneComic.
 */
export function useShotSequence(scene: Scene, active: boolean, voiceOn: boolean): number {
  const [index, setIndex] = useState(0);
  const shot = scene.shots[index % scene.shots.length];

  useEffect(() => {
    if (!active) setIndex(0);
  }, [active]);

  // Voix : une hauteur différente par personnage (index dans la distribution de la scène).
  const cast = useMemo(() => {
    const seeds: string[] = [];
    for (const s of scene.shots) for (const c of s.characters) if (!seeds.includes(c.seed)) seeds.push(c.seed);
    return seeds;
  }, [scene]);
  const count = scene.shots.length;

  useEffect(() => {
    if (!active) return;
    let finished = false;
    const next = () => {
      if (finished) return;
      finished = true;
      setIndex((i) => (i + 1) % count);
    };
    const min = shotDuration(shot);
    const start = Date.now();
    let timer = setTimeout(next, min);
    const later = (ms: number) => {
      clearTimeout(timer);
      timer = setTimeout(next, Math.max(0, ms));
    };

    const synth = typeof window !== "undefined" && "speechSynthesis" in window ? window.speechSynthesis : null;
    const speakBrowser = () => {
      if (!synth) return;
      synth.cancel();
      const u = new SpeechSynthesisUtterance(shot.line);
      u.lang = "fr-FR";
      u.rate = 1.05;
      u.pitch = VOICE_PITCH[Math.max(0, cast.indexOf(shot.characters[shot.speaker].seed)) % VOICE_PITCH.length];
      synth.speak(u);
    };

    let audio: HTMLAudioElement | null = null;
    if (voiceOn && shot.audio && typeof Audio !== "undefined") {
      let fellBack = false;
      const fallback = () => {
        if (fellBack || finished) return;
        fellBack = true;
        audio?.pause();
        later(min - (Date.now() - start));
        speakBrowser();
      };
      audio = new Audio(shot.audio);
      later(min + 15_000); // filet de sécurité si « ended » n'arrive jamais
      audio.onended = () => later(Math.max(400, 1500 - (Date.now() - start)));
      audio.onerror = fallback;
      audio.play().catch(fallback);
    } else if (voiceOn) {
      speakBrowser();
    }

    return () => {
      finished = true;
      clearTimeout(timer);
      if (audio) {
        audio.onended = audio.onerror = null;
        audio.pause();
      }
      synth?.cancel();
    };
  }, [active, voiceOn, shot, index, cast, count]);

  return index % scene.shots.length;
}

/**
 * Lecture d'une scène : décor SVG, personnages DiceBear, bulle au-dessus de celui qui parle,
 * sous-titre « Nom : réplique », voix Gemini (ou du navigateur en secours) si activée. Tourne en boucle quand active.
 */
export function ScenePlayer({ scene, active, voiceOn }: { scene: Scene; active: boolean; voiceOn: boolean }) {
  const index = useShotSequence(scene, active, voiceOn);
  const reduce = useReducedMotion();
  const shot = scene.shots[index];

  const speaker = shot.characters[shot.speaker];
  const fade = reduce ? { initial: { opacity: 0 }, animate: { opacity: 1 }, exit: { opacity: 0 } } : undefined;

  return (
    <div className="scene" aria-label={`Scène animée : ${scene.title}`}>
      <div className="scene-progress" aria-hidden="true">
        {scene.shots.map((s, i) => (
          <span key={i} className={i < index ? "done" : i === index && active ? "run" : ""} style={{ animationDuration: `${shotDuration(s)}ms` }} />
        ))}
      </div>
      <div className="scene-stage">
        <AnimatePresence mode="popLayout" initial={false}>
          <motion.div
            key={`${index}-${shot.backdrop}`}
            className="scene-shot"
            {...(fade ?? { initial: { opacity: 0, scale: 1.04 }, animate: { opacity: 1, scale: 1 }, exit: { opacity: 0 } })}
            transition={{ duration: reduce ? 0.15 : 0.45 }}
          >
            <BackdropArt kind={shot.backdrop} />
            <div className={`scene-cast n${shot.characters.length}`}>
              {shot.characters.map((c, ci) => {
                const talking = ci === shot.speaker;
                return (
                  <motion.figure
                    key={c.seed}
                    className={`scene-char${talking ? " talking" : ""}`}
                    initial={reduce ? false : { y: 40, opacity: 0 }}
                    animate={reduce ? { opacity: 1 } : talking ? { y: [0, -6, 0], opacity: 1 } : { y: 0, opacity: 1 }}
                    transition={reduce ? { duration: 0 } : talking ? { y: { repeat: Infinity, duration: 1.2, ease: "easeInOut" }, opacity: { duration: 0.3 } } : { duration: 0.4, delay: 0.1 * ci }}
                  >
                    {talking && (
                      <motion.div
                        className={`scene-bubble ${ci === 0 ? "left" : "right"}`}
                        initial={reduce ? false : { scale: 0.6, opacity: 0 }}
                        animate={{ scale: 1, opacity: 1 }}
                        transition={{ type: "spring", stiffness: 320, damping: 22, delay: reduce ? 0 : 0.2 }}
                      >
                        {shot.line}
                      </motion.div>
                    )}
                    {/* eslint-disable-next-line @next/next/no-img-element -- data URI SVG généré localement */}
                    <img src={avatar(c.seed, talking ? shot.expression : "calme")} alt="" width={150} height={150} />
                    <figcaption>{c.name}</figcaption>
                  </motion.figure>
                );
              })}
            </div>
          </motion.div>
        </AnimatePresence>
      </div>
      <p className="scene-subtitle" aria-live={active ? "polite" : "off"}>
        <strong>{speaker.name} :</strong> {shot.line}
      </p>
    </div>
  );
}
