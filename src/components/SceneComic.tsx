"use client";

import { useEffect, useRef } from "react";
import type { Scene } from "@/lib/ai/scene";
import { BackdropArt, avatar, useShotSequence } from "@/components/ScenePlayer";

/**
 * Version « texte » d'une scène, en bande dessinée : une case par plan, décor SVG,
 * personnages DiceBear, réplique dans une bulle. Aucune image générée par IA.
 * Quand la BD est active, la case lue est mise en avant (et dite si la voix est activée).
 */
export function SceneComic({ scene, active, voiceOn }: { scene: Scene; active: boolean; voiceOn: boolean }) {
  const current = useShotSequence(scene, active, voiceOn);
  const panels = useRef<(HTMLElement | null)[]>([]);

  // Garde la case lue visible dans la planche (défilement interne seulement).
  useEffect(() => {
    if (!active) return;
    const el = panels.current[current];
    const strip = el?.parentElement;
    if (!el || !strip) return;
    const top = el.offsetTop - strip.offsetTop;
    if (top < strip.scrollTop || top + el.offsetHeight > strip.scrollTop + strip.clientHeight) {
      strip.scrollTo({ top, behavior: "smooth" });
    }
  }, [active, current]);

  return (
    <div className="bd" aria-label={`Bande dessinée : ${scene.title}`}>
      <p className="bd-title">{scene.title}</p>
      <ol className="bd-strip">
        {scene.shots.map((shot, i) => {
          const speaker = shot.characters[shot.speaker];
          return (
            <li
              key={i}
              ref={(el) => {
                panels.current[i] = el;
              }}
              className={`bd-panel${active && i === current ? " current" : ""}`}
              aria-current={active && i === current ? "step" : undefined}
            >
              <BackdropArt kind={shot.backdrop} />
              <span className="bd-num" aria-hidden="true">{i + 1}</span>
              <p className={`bd-bubble ${shot.speaker === 0 ? "left" : "right"}`}>
                <span className="sr-only">{speaker.name} : </span>
                {shot.line}
              </p>
              <div className={`bd-cast n${shot.characters.length}`}>
                {shot.characters.map((c, ci) => (
                  <figure key={c.seed} className={`bd-char${ci === shot.speaker ? " talking" : ""}`}>
                    {/* eslint-disable-next-line @next/next/no-img-element -- data URI SVG généré localement */}
                    <img src={avatar(c.seed, ci === shot.speaker ? shot.expression : "calme")} alt="" width={96} height={96} />
                    <figcaption>{c.name}</figcaption>
                  </figure>
                ))}
              </div>
            </li>
          );
        })}
      </ol>
    </div>
  );
}
