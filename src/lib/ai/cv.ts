import { generateText, Output } from "ai";
import { z } from "zod";
import { env } from "@/lib/env";
import { friendlyAiError, geminiChain } from "./models";

/** Informations extraites d'un CV d'étudiant. Champ vide = information absente du CV. */
export const cvSchema = z.object({
  full_name: z.string().max(120),
  city: z.string().max(80),
  filiere: z.string().max(120).describe("filière ou spécialité actuelle"),
  etablissement: z.string().max(120).describe("école ou université actuelle"),
  bio: z.string().max(500).describe("présentation de 2 phrases à la première personne, en français"),
  portfolio_url: z.string().max(300).describe("lien portfolio, GitHub ou Behance s'il figure dans le CV, sinon vide"),
  skills: z
    .array(
      z.object({
        slug: z.string().describe("identifiant pris UNIQUEMENT dans la taxonomie fournie"),
        level: z.enum(["debutant", "confirme", "expert"]),
        evidence: z.string().max(140).describe("élément du CV qui justifie la compétence"),
      }),
    )
    .max(15),
  other_skills: z.array(z.string().max(60)).max(15).describe("compétences du CV absentes de la taxonomie"),
});
export type CvExtraction = z.infer<typeof cvSchema>;

export async function extractCv(pdf: Uint8Array, taxonomy: { id: string; name: string }[]): Promise<CvExtraction> {
  if (!env.hasGemini()) throw new Error("Clé Gemini absente : ajoutez GOOGLE_GENERATIVE_AI_API_KEY dans .env.local.");
  let lastError: unknown;
  for (const { model } of geminiChain()) {
    try {
      const { output } = await generateText({
        model,
        maxRetries: 1,
        output: Output.object({ schema: cvSchema }),
        temperature: 0.1,
        abortSignal: AbortSignal.timeout(45_000),
        messages: [
          {
            role: "user",
            content: [
              {
                type: "text",
                text: [
                  "Analyse ce CV d'étudiant et extrais les informations demandées.",
                  "Règles : n'invente rien ; laisse un champ vide si l'information n'est pas dans le CV.",
                  "Compétences : uniquement des identifiants de cette taxonomie (id = nom) :",
                  taxonomy.map((s) => `${s.id} = ${s.name}`).join(" ; "),
                  "Niveau : debutant (cours ou petit projet), confirme (plusieurs projets ou un stage), expert (expérience solide et répétée).",
                ].join("\n"),
              },
              { type: "file", mediaType: "application/pdf", data: pdf },
            ],
          },
        ],
      });
      return output;
    } catch (e) {
      lastError = e;
    }
  }
  throw new Error(friendlyAiError(lastError));
}
