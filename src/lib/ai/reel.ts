import { generateText, Output } from "ai";
import { z } from "zod";
import { env } from "@/lib/env";
import { geminiChain } from "./models";
import { LEVEL_LABEL, mad, type Level } from "@/lib/types";

/** Script d'un Reel de mission : 15 secondes, format vertical. */
export const reelSchema = z.object({
  hook: z.string().max(80).describe("accroche courte qui donne envie, sans emoji"),
  points: z.array(z.string().max(90)).min(2).max(3).describe("2 ou 3 points clés : ce que l'étudiant va faire et apprendre"),
  cta: z.string().max(60).describe("appel à postuler"),
  voiceover: z.string().max(420).describe("texte lu par la voix off, 2 à 4 phrases, en français"),
});
export type Reel = z.infer<typeof reelSchema> & { videoKey?: string };

export interface ReelSource {
  title: string;
  summary: string;
  deliverables: string[];
  duration_days: number;
  price_min: number;
  price_max: number;
  level: Level;
  company: string;
  city?: string;
}

/** Script de secours, sans IA : un Reel existe toujours. */
export function fallbackReel(m: ReelSource): Reel {
  const points = m.deliverables.slice(0, 3).map((d) => (`Livrable : ${d}`).slice(0,90));
  while (points.length < 2) points.push(`${m.duration_days} jours, niveau ${LEVEL_LABEL[m.level]}`);
  return {
    hook: `${m.company} cherche un·e étudiant·e`.slice(0,80),
    points,
    cta: "Postule en 30 secondes",
    voiceover: `${m.company} propose une mission : ${m.title}. Durée ${m.duration_days} jours, entre ${m.price_min} et ${m.price_max} dirhams. Postule dès maintenant sur MicroMissions.`.slice(0,420),
  };
}

/** Gemini écrit le script du Reel. Les chiffres (prix, durée) sont fournis, jamais inventés. */
export async function generateReel(m: ReelSource): Promise<Reel> {
  if (!env.hasGemini()) return fallbackReel(m);
  for (const { model } of geminiChain()) {
    try {
      const { output } = await generateText({
        model,
        maxRetries: 1,
        output: Output.object({ schema: reelSchema }),
        temperature: 0.7,
        abortSignal: AbortSignal.timeout(25_000),
        prompt: [
          "Écris le script d'un Reel vertical de 15 secondes qui présente une micro-mission à des étudiants marocains.",
          "Ton : dynamique, direct, tutoiement. Français simple. Aucun emoji. Ne change aucun chiffre et n'en ajoute aucun.",
          `Entreprise : ${m.company}${m.city ? ` (${m.city})` : ""}`,
          `Mission : ${m.title}`,
          `Résumé : ${m.summary}`,
          `Livrables : ${m.deliverables.join(" ; ")}`,
          `Durée : ${m.duration_days} jours · Niveau : ${LEVEL_LABEL[m.level]} · Rémunération : ${mad(m.price_min)} à ${mad(m.price_max)}`,
        ].join("\n"),
      });
      return output;
    } catch (e) {
      console.error("Reel : modèle indisponible, essai du suivant", e instanceof Error ? e.message : e);
    }
  }
  return fallbackReel(m);
}
