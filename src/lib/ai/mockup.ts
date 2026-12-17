import { generateText, Output } from "ai";
import { z } from "zod";
import { env } from "@/lib/env";
import { friendlyAiError, geminiChain } from "./models";
import { plainText } from "./text";

/** Types de maquette et sections : listes fermées. L'IA choisit, MockupRenderer dessine. Jamais de HTML. */
export const MOCKUP_TYPES = ["site_vitrine", "landing", "boutique", "app_mobile", "dashboard", "identite_visuelle"] as const;
export const SECTION_KINDS = ["hero", "features", "gallery", "menu", "testimonials", "stats", "form", "contact", "footer"] as const;
export type MockupType = (typeof MOCKUP_TYPES)[number];
export type SectionKind = (typeof SECTION_KINDS)[number];

const hex = z
  .string()
  .refine((s) => /^#[0-9a-fA-F]{6}$/.test(s), { message: "Couleur attendue au format #RRGGBB." })
  .describe("couleur hexadécimale #RRGGBB");

export const sectionSchema = z.object({
  kind: z.enum(SECTION_KINDS),
  title: plainText(60),
  text: plainText(160).describe("une phrase de contenu réaliste, en français"),
  items: z.array(plainText(40)).max(6).describe("éléments courts (avantages, plats, chiffres, champs…) ; liste vide si inutile"),
});

export const mockupSpecSchema = z.object({
  type: z.enum(MOCKUP_TYPES),
  brandName: plainText(40),
  tagline: plainText(90),
  palette: z.object({
    primary: hex,
    secondary: hex,
    background: hex,
    text: hex,
    mood: plainText(40).describe("ambiance en 2 ou 3 mots"),
  }),
  sections: z.array(sectionSchema).min(2).max(7),
});
export type MockupSpec = z.infer<typeof mockupSpecSchema>;
export type MockupSection = z.infer<typeof sectionSchema>;

export const mockupResultSchema = z.object({
  needFr: plainText(3000).describe("le besoin de l'entreprise reformulé clairement en français"),
  spec: mockupSpecSchema,
});
export type MockupResult = z.infer<typeof mockupResultSchema>;

const transcriptSchema = z.object({
  transcript: z.string().max(4000).describe("transcription fidèle, dans la langue parlée"),
  language: z.string().max(30),
});

/** 1er appel : transcription d'une note vocale. redact() ne s'applique qu'au texte : on transcrit d'abord. */
export async function transcribeAudio(audio: Uint8Array, mediaType: string): Promise<string> {
  if (!env.hasGemini()) throw new Error("La note vocale demande une clé Gemini : ajoutez GOOGLE_GENERATIVE_AI_API_KEY dans .env.local.");
  let lastError: unknown;
  for (const { model } of geminiChain()) {
    try {
      const { output } = await generateText({
        model,
        maxRetries: 1,
        output: Output.object({ schema: transcriptSchema }),
        temperature: 0,
        abortSignal: AbortSignal.timeout(40_000),
        messages: [
          {
            role: "user",
            content: [
              { type: "text", text: "Transcris mot à mot cette note vocale (français, darija, arabe, anglais ou autre). N'ajoute rien, ne résume pas." },
              { type: "file", mediaType, data: audio },
            ],
          },
        ],
      });
      return output.transcript.trim();
    } catch (e) {
      lastError = e;
    }
  }
  throw new Error(friendlyAiError(lastError));
}

/**
 * 2e appel : besoin (déjà anonymisé) → reformulation française + spécification de maquette.
 * Une correction réutilise le même appel avec la spécification précédente.
 */
export async function generateMockup(needRedacted: string, previous?: MockupSpec | null, correction?: string): Promise<MockupResult> {
  if (!env.hasGemini()) throw new Error("Clé Gemini absente.");
  const prompt = [
    "Tu prépares la maquette visuelle d'un projet pour une PME marocaine, à partir de son besoin (écrit dans n'importe quelle langue).",
    "1) needFr : reformule le besoin clairement en français, sans rien inventer.",
    `2) spec : choisis un type parmi ${MOCKUP_TYPES.join(", ")} et 2 à 7 sections parmi ${SECTION_KINDS.join(", ")}.`,
    "Palette cohérente avec l'activité, contraste lisible entre background et text. Textes courts, réalistes, en français.",
    "Texte brut uniquement : aucune balise, aucun HTML, aucun code, aucun prix de mission.",
    `Besoin : ${needRedacted}`,
  ];
  if (previous) {
    prompt.push(
      "Voici la maquette actuelle (JSON). Applique la correction demandée et garde tout le reste :",
      JSON.stringify(previous),
      `Correction : ${correction ?? ""}`,
    );
  }
  let lastError: unknown;
  for (const { model } of geminiChain()) {
    try {
      const { output } = await generateText({
        model,
        maxRetries: 1,
        output: Output.object({ schema: mockupResultSchema }),
        temperature: 0.6,
        abortSignal: AbortSignal.timeout(30_000),
        prompt: prompt.join("\n"),
      });
      return output;
    } catch (e) {
      lastError = e;
    }
  }
  throw new Error(friendlyAiError(lastError));
}
