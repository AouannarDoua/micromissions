import { termsSchema } from "../mission-terms";
import type { MockupSpec } from "./mockup";
import { z } from "zod";

/** Schéma JSON imposé au modèle (fiche de mission, schéma MissionDraft). */
export const missionDraftSchema = z.object({
  terms: termsSchema,
  needsClarification: z.boolean().describe("true si le besoin est trop vague pour rédiger une fiche"),
  clarificationQuestions: z.array(z.string()).max(3).describe("2 ou 3 questions si le besoin est vague, sinon 0 ou 1"),
  missionType: z.string().describe("identifiant d'un type de mission de la liste fournie"),
  title: z.string().max(120),
  summary: z.string().max(300),
  description: z.string().max(2000),
  deliverables: z.array(z.string()).max(8),
  skills: z
    .array(z.object({ slug: z.string(), importance: z.number().int().min(1).max(3) }))
    .max(8)
    .describe("identifiants de compétences pris UNIQUEMENT dans la taxonomie fournie"),
  suggestedStack: z.array(z.string()).max(6),
  durationDays: z.number().int().min(1).max(60),
  level: z.enum(["debutant", "confirme", "expert"]),
});

export type MissionDraft = z.infer<typeof missionDraftSchema>;

/** Fiche renvoyée au navigateur : le prix est ajouté par le serveur à partir de la grille. */
export interface DraftResponse {
  draft: MissionDraft;
  priceMin: number;
  priceMax: number;
  removedSkills: string[];
  redacted: number;
  provider: string;
  latencyMs: number;
  /** Besoin reformulé en français par Gemini (si disponible). */
  needFr?: string;
  /** Transcription de la note vocale, avant anonymisation, affichée à l'entreprise elle-même. */
  transcript?: string;
  /** Spécification de maquette (JSON validé, jamais de HTML). null si indisponible. */
  mockup?: MockupSpec | null;
  mockupError?: string;
}
