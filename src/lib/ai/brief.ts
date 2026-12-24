import { generateText, Output, type LanguageModel } from "ai";
import { mistral } from "@ai-sdk/mistral";
import { env } from "@/lib/env";
import { missionDraftSchema, type MissionDraft } from "./schema";
import { friendlyAiError, geminiChain } from "./models";

export interface BriefContext {
  missionTypes: { id: string; name: string; default_days: number }[];
  skills: { id: string; name: string; category: string }[];
}

function buildPrompt(need: string, ctx: BriefContext): string {
  return [
    "Tu es l'assistant de rédaction de MicroMissions, une plateforme marocaine de micro-missions entre étudiants et PME.",
    "Transforme le besoin ci-dessous (français, arabe ou darija) en fiche de mission structurée, rédigée en français.",
    "Règles :",
    "- Si le besoin est trop vague pour savoir quel livrable produire, mets needsClarification à true et pose 2 ou 3 questions (résultat attendu, éléments fournis, délai).",
    "- missionType doit être l'un de ces identifiants : " + ctx.missionTypes.map((t) => `${t.id} (${t.name})`).join(", "),
    "- skills ne contient que des identifiants de cette taxonomie : " + ctx.skills.map((s) => s.id).join(", "),
    "- importance : 3 = indispensable, 2 = important, 1 = utile.",
    "- Dans terms, extrais uniquement les conditions indiquées par la PME. Date de référence au Maroc : "+new Date().toLocaleDateString("sv-SE",{timeZone:"Africa/Casablanca"})+".",
    "- deadline en YYYY-MM-DD, hours en heures, revision 0 ou 1 et budget en MAD seulement si explicites. Sinon null. Ne propose aucun prix.",
    "- city, provided et clarification sont des textes, vides si inconnus. onsite vaut required, optional ou unknown. firm vaut true uniquement si le délai est impératif.",
    "- Distingue compétences requises (2 ou 3) et facultatives (1). Ne recopie pas le bloc de conditions dans la description.",
    "- Une micro-mission dure en général entre 2 et 15 jours.",
    "",
    "Besoin de la PME :",
    need,
  ].join("\n");
}

function models(): { name: string; model: LanguageModel }[] {
  const list: { name: string; model: LanguageModel }[] = [...geminiChain()];
  if (env.hasMistral()) list.push({ name: `mistral:${env.mistralModel()}`, model: mistral(env.mistralModel()) });
  return list;
}

/**
 * Génère la fiche : Gemini d'abord (une nouvelle tentative si la sortie est invalide),
 * puis Mistral en secours. Lève une erreur claire si aucun fournisseur ne répond.
 */
export async function generateBrief(need: string, ctx: BriefContext): Promise<{ draft: MissionDraft; provider: string }> {
  const candidates = models();
  if (!candidates.length) {
    throw new Error("Aucune clé IA configurée : ajoutez GOOGLE_GENERATIVE_AI_API_KEY (ou MISTRAL_API_KEY) dans .env.local.");
  }
  const prompt = buildPrompt(need, ctx);
  let lastError: unknown;
  for (const { name, model } of candidates) {
    try {
      const { output } = await generateText({
        model,
        output: Output.object({ schema: missionDraftSchema }),
        prompt,
        temperature: 0.2,
        maxRetries: 1, // une nouvelle tentative, puis on passe au modèle suivant
        abortSignal: AbortSignal.timeout(25_000),
      });
      return { draft: output, provider: name };
    } catch (e) {
      lastError = e;
    }
  }
  console.error("Génération IA impossible", lastError);
  throw new Error(friendlyAiError(lastError));
}

/** Contrôles serveur après le modèle : type connu, compétences de la taxonomie uniquement. */
export function sanitizeDraft(draft: MissionDraft, ctx: BriefContext): { draft: MissionDraft; removed: string[] } {
  const known = new Set(ctx.skills.map((s) => s.id));
  const removed = draft.skills.filter((s) => !known.has(s.slug)).map((s) => s.slug);
  const seen = new Set<string>();
  const skills = draft.skills.filter((s) => known.has(s.slug) && !seen.has(s.slug) && seen.add(s.slug));
  const type = ctx.missionTypes.find((t) => t.id === draft.missionType) ?? ctx.missionTypes[0];
  return {
    draft: { ...draft, missionType: type.id, skills, durationDays: draft.durationDays || type.default_days },
    removed,
  };
}
