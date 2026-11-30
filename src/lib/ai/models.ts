import { google } from "@ai-sdk/google";
import type { LanguageModel } from "ai";
import { env } from "@/lib/env";

/**
 * Modèles Gemini à essayer dans l'ordre : le modèle principal, puis la version
 * « Flash-Lite », plus légère, quand le principal est surchargé (erreur 503).
 */
export function geminiChain(): { name: string; model: LanguageModel }[] {
  if (!env.hasGemini()) return [];
  const names = [...new Set([env.geminiModel(), env.geminiFallbackModel()].filter(Boolean))];
  return names.map((n) => ({ name: `gemini:${n}`, model: google(n) }));
}

/** Message clair pour l'utilisateur selon l'erreur renvoyée par Google. */
export function friendlyAiError(e: unknown): string {
  const msg = e instanceof Error ? e.message : String(e);
  if (/high demand|overloaded|UNAVAILABLE|503/i.test(msg)) return "Gemini est très sollicité en ce moment. Réessayez dans une minute.";
  if (/quota|RESOURCE_EXHAUSTED|429/i.test(msg)) return "Quota gratuit de Gemini atteint pour le moment. Réessayez plus tard.";
  if (/permission|PERMISSION_DENIED|403|API key/i.test(msg)) return "Clé Gemini refusée : vérifiez GOOGLE_GENERATIVE_AI_API_KEY et GEMINI_MODEL dans .env.local.";
  return "L'assistant n'a pas pu générer une réponse valide. Réessayez dans un instant.";
}
