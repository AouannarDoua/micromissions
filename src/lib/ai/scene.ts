import { generateText, Output } from "ai";
import { z } from "zod";
import { env } from "@/lib/env";
import { geminiChain } from "./models";
import { clip, plainText } from "./text";
import { LEVEL_LABEL } from "@/lib/types";
import type { ReelSource } from "./reel";

/** Décors disponibles : chacun correspond à un SVG dessiné dans ScenePlayer. */
export const BACKDROPS = ["bureau", "cafe", "coworking", "ecran", "ville", "atelier"] as const;
/** Expressions des personnages : chacune correspond à un visage DiceBear open-peeps. */
export const EXPRESSIONS = ["heureux", "concentre", "surpris", "explique", "inquiet", "fier", "calme"] as const;
export type Backdrop = (typeof BACKDROPS)[number];
export type Expression = (typeof EXPRESSIONS)[number];

export const characterSchema = z.object({
  seed: plainText(30).describe("graine courte de l'avatar (un prénom suffit), la même pour un personnage dans toute la scène"),
  name: plainText(24).describe("prénom ou rôle affiché"),
  role: plainText(30).describe("ex. : gérante de la PME, étudiant·e"),
});

const shotFields = {
  backdrop: z.enum(BACKDROPS),
  characters: z.array(characterSchema).min(1).max(2),
  speaker: z.number().int().min(0).max(1).describe("index du personnage qui parle dans characters"),
  line: plainText(120).describe("réplique courte en français, tutoiement, sans emoji, sans montant d'argent"),
  expression: z.enum(EXPRESSIONS).describe("expression de celui qui parle"),
};
const speakerInShot = [(s: { speaker: number; characters: unknown[] }) => s.speaker < s.characters.length, { message: "speaker doit désigner un personnage du plan." }] as const;

/** Plan tel que l'écrit le modèle de texte : pas de champ audio, il ne peut pas en inventer. */
export const shotSchema = z.object(shotFields).refine(...speakerInShot);
/** Script demandé à Gemini. */
export const sceneSchema = z.object({
  title: plainText(80),
  shots: z.array(shotSchema).min(4).max(6),
});

/** Plan stocké : le script, plus l'URL de la réplique lue par Gemini TTS, ajoutée après coup. */
export const storedShotSchema = z
  .object({ ...shotFields, audio: z.url({ protocol: /^https?$/ }).max(500).optional() })
  .refine(...speakerInShot);
export const storedSceneSchema = z.object({
  title: plainText(80),
  shots: z.array(storedShotSchema).min(3).max(6),
});

export type Shot = z.infer<typeof storedShotSchema>;
export type Character = z.infer<typeof characterSchema>;
export type Scene = z.infer<typeof storedSceneSchema>;

/** Une réplique ne doit jamais citer de montant : le prix affiché vient de la grille, pas du modèle. */
const MONEY = /\d[\d\s.,]*\s*(mad|dh|dhs|dirhams?|€|eur|euros?|\$)/i;
export function mentionsPrice(scene: Scene): boolean {
  return scene.shots.some((s) => MONEY.test(s.line)) || MONEY.test(scene.title);
}

/** Scène de secours, sans IA : 4 plans construits à partir de la fiche. Toujours valide. */
export function fallbackScene(m: ReelSource): Scene {
  const company = clip(m.company || "Une PME", 24);
  const boss: Character = { seed: clip(`pme-${m.company}`, 30), name: company, role: "L'entreprise" };
  const student: Character = { seed: clip(`etu-${m.title}`, 30), name: "Toi", role: "Étudiant·e" };
  const deliverable = m.deliverables[0] ? clip(m.deliverables[0], 80) : clip(m.summary || m.title, 80);
  return {
    title: clip(m.title, 80),
    shots: [
      { backdrop: "bureau", characters: [boss], speaker: 0, expression: "explique", line: clip(`On a besoin de toi : ${m.title}.`, 120) },
      {
        backdrop: "ecran",
        characters: [student],
        speaker: 0,
        expression: "surpris",
        line: clip(`${m.duration_days} jours, niveau ${LEVEL_LABEL[m.level].toLowerCase()} ? C'est dans mes cordes !`, 120),
      },
      { backdrop: "atelier", characters: [boss, student], speaker: 1, expression: "concentre", line: clip(`Je m'occupe du livrable : ${deliverable}`, 120) },
      { backdrop: "coworking", characters: [boss, student], speaker: 0, expression: "fier", line: "Mission livrée, paiement sécurisé. À toi de jouer, postule !" },
    ],
  };
}

/** Gemini écrit le script de la scène. Aucun montant ne lui est donné : il ne peut pas en inventer. */
export async function generateScene(m: ReelSource): Promise<Scene> {
  if (!env.hasGemini()) return fallbackScene(m);
  for (const { model } of geminiChain()) {
    try {
      const { output } = await generateText({
        model,
        maxRetries: 1,
        output: Output.object({ schema: sceneSchema }),
        temperature: 0.8,
        abortSignal: AbortSignal.timeout(25_000),
        prompt: [
          "Écris le script d'une courte scène animée (4 à 6 plans) qui présente une micro-mission à des étudiants marocains.",
          "Personnages : la personne de l'entreprise et un·e étudiant·e (1 ou 2 par plan). Garde la même graine (seed) pour un même personnage.",
          `Décors possibles : ${BACKDROPS.join(", ")}. Expressions possibles : ${EXPRESSIONS.join(", ")}.`,
          "Chaque réplique : une phrase courte, français simple, tutoiement, aucun emoji, aucune balise.",
          "Ne cite AUCUN montant ni prix : la rémunération est affichée à part. Termine par une invitation à postuler.",
          `Entreprise : ${m.company}${m.city ? ` (${m.city})` : ""}`,
          `Mission : ${m.title}`,
          `Résumé : ${m.summary}`,
          `Livrables : ${m.deliverables.join(" ; ")}`,
          `Durée : ${m.duration_days} jours · Niveau : ${LEVEL_LABEL[m.level]}`,
        ].join("\n"),
      });
      if (mentionsPrice(output)) throw new Error("la scène cite un montant");
      return output;
    } catch (e) {
      console.error("Scène : modèle indisponible ou sortie refusée, essai du suivant", e instanceof Error ? e.message : e);
    }
  }
  return fallbackScene(m);
}
