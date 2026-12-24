import { generateText, Output } from "ai";
import { z } from "zod";
import { MAX_PER_MISSION, chartSchema, type ChallengeContent, type ChallengeKind } from "@/lib/challenges";
import { LEVEL_LABEL, type Level } from "@/lib/types";
import { geminiChain } from "./models";

/** Défis écrits par Gemini à partir d'une mission. L'entreprise les relit avant leur mise en ligne. */
export const generatedChallengeSchema = z.object({
  kind: z.enum(["quiz", "bug", "graphique"]),
  teaser: z.string().min(5).max(60).describe("accroche qui ne révèle pas la réponse"),
  prompt: z.string().min(10).max(220).describe("situation concrète et question, lisibles en 10 secondes"),
  options: z.array(z.string().min(1).max(110)).min(3).max(8).describe("quiz et graphique : 4 réponses courtes ; bug : les lignes de code, dans l'ordre"),
  correctIndex: z.number().int().min(0).describe("position de la bonne réponse, à partir de 0"),
  explanation: z.string().min(20).max(320),
  language: z.string().max(20).nullable().describe("langage du code, uniquement pour un bug"),
  chart: chartSchema.nullable().describe("données, uniquement pour un graphique"),
});
export type GeneratedChallenge = z.infer<typeof generatedChallengeSchema>;

export const CHALLENGES_PER_MISSION = 3;
const generatedSetSchema = z.object({
  challenges: z
    .array(generatedChallengeSchema.extend({ skill: z.string().describe("identifiant de la compétence évaluée, pris dans la liste fournie") }))
    .min(1)
    .max(MAX_PER_MISSION),
});

export interface ChallengeSource {
  title: string;
  summary: string;
  description: string;
  deliverables: string[];
  level: Level;
  skills: { id: string; name: string }[];
}

export interface ChallengeDraft {
  kind: ChallengeKind;
  teaser: string;
  prompt: string;
  content: ChallengeContent;
  options: string[];
  correct_index: number;
  explanation: string;
}

/** Contrôles après le modèle. Renvoie null si le défi n'est pas jouable. */
export function normalizeChallenge(g: GeneratedChallenge, random: () => number = Math.random): ChallengeDraft | null {
  if (g.correctIndex >= g.options.length) return null;
  if (g.kind === "graphique" && !g.chart) return null;
  // Dans un code, deux lignes « } » sont normales ; dans un quiz, un doublon rend la question injuste.
  if (g.kind !== "bug" && new Set(g.options.map((o) => o.trim().toLowerCase())).size !== g.options.length) return null;

  let options = g.options;
  let correct = g.correctIndex;
  if (g.kind !== "bug") {
    // Les modèles placent souvent la bonne réponse au même endroit : on mélange.
    const order = options.map((_, i) => i);
    for (let i = order.length - 1; i > 0; i--) {
      const j = Math.floor(random() * (i + 1));
      [order[i], order[j]] = [order[j], order[i]];
    }
    options = order.map((i) => g.options[i]);
    correct = order.indexOf(g.correctIndex);
  }
  const content: ChallengeContent = g.kind === "bug" ? { language: g.language ?? "Code" } : g.kind === "graphique" ? { chart: g.chart! } : {};
  return { kind: g.kind, teaser: g.teaser, prompt: g.prompt, content, options, correct_index: correct, explanation: g.explanation };
}

/** Écrit les défis d'une mission. `avoid` : questions déjà posées, à ne pas répéter. */
export async function generateChallenges(m: ChallengeSource, count = CHALLENGES_PER_MISSION, avoid: string[] = []): Promise<(ChallengeDraft & { skill_id: string })[]> {
  const known = new Set(m.skills.map((k) => k.id));
  for (const { model } of geminiChain()) {
    try {
      const { output } = await generateText({
        model,
        maxRetries: 1,
        output: Output.object({ schema: generatedSetSchema }),
        temperature: 0.5,
        abortSignal: AbortSignal.timeout(45_000),
        prompt: [
          `Écris ${count} mini-défi(s) professionnel(s) de 25 secondes pour évaluer un étudiant qui voudrait réaliser la mission ci-dessous.`,
          "Chaque défi met l'étudiant dans une situation tirée de CETTE mission : même secteur, même besoin, mêmes livrables. Un défi qui conviendrait à n'importe quelle mission est refusé.",
          "Une seule réponse doit être correcte, sans débat possible. Teste un raisonnement de métier, pas une définition.",
          "Si le nombre de compétences suffit, utilise une compétence différente pour chaque défi. Couvre toute la liste avant de répéter une compétence.",
          "Varie les compétences et les formats : quiz (4 réponses), bug (code de 4 à 8 lignes courtes, une seule ligne fautive, seulement pour une compétence technique) ou graphique (données simples à interpréter, avec 4 réponses).",
          "La question doit se lire en 10 secondes. Les données d'un graphique sont un exemple fictif : ne les présente pas comme les chiffres réels de l'entreprise.",
          "Français simple et correct, avec tous les accents (é, è, à, ç…), tutoiement, aucun emoji. Ne cite pas le nom de l'entreprise et ne donne aucun prix de mission.",
          `Compétences (identifiant : nom) : ${m.skills.map((k) => `${k.id} : ${k.name}`).join(" ; ")}`,
          `Niveau : ${LEVEL_LABEL[m.level]}`,
          `Mission : ${m.title}`,
          `Résumé : ${m.summary}`,
          `Description : ${m.description}`,
          `Livrables : ${m.deliverables.join(" ; ")}`,
          ...(avoid.length ? [`Questions déjà posées, à ne pas répéter : ${avoid.join(" | ")}`] : []),
        ].join("\n"),
      });
      const drafts = output.challenges.flatMap((g) => {
        const d = known.has(g.skill) ? normalizeChallenge(g) : null;
        return d ? [{ ...d, skill_id: g.skill }] : [];
      });
      if (drafts.length) return drafts.slice(0, count);
    } catch (e) {
      console.error("Défis : modèle indisponible, essai du suivant", e instanceof Error ? e.message : e);
    }
  }
  return [];
}
