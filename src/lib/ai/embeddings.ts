import { embed } from "ai";
import { google } from "@ai-sdk/google";
import { env } from "@/lib/env";
import { createServiceClient } from "@/lib/supabase/server";

const DIMENSIONS = 768; // colonnes vector(768) dans la base

/** Embedding Gemini d'un texte, ou null si l'API est indisponible (le matching reste alors par règles). */
export async function embedText(text: string): Promise<number[] | null> {
  if (!env.hasGemini() || !text.trim()) return null;
  try {
    const { embedding } = await embed({
      model: google.embeddingModel(env.embeddingModel()),
      value: text.slice(0, 6000),
      maxRetries: 1,
      providerOptions: { google: { outputDimensionality: DIMENSIONS, taskType: "SEMANTIC_SIMILARITY" } },
    });
    return embedding;
  } catch (e) {
    console.error("Embedding indisponible", e instanceof Error ? e.message : e);
    return null;
  }
}

const toPg = (v: number[]) => `[${v.join(",")}]`;

/** Recalcule l'embedding du profil étudiant (filière, présentation, compétences). */
export async function refreshStudentEmbedding(userId: string) {
  const db = createServiceClient();
  const [{ data: sp }, { data: skills }] = await Promise.all([
    db.from("student_profiles").select("filiere, etablissement, bio").eq("user_id", userId).single(),
    db.from("student_skills").select("level, skills(name)").eq("student_id", userId),
  ]);
  const skillText = ((skills ?? []) as unknown as { level: string; skills: { name: string } | null }[])
    .map((s) => `${s.skills?.name} (${s.level})`)
    .join(", ");
  const text = [sp?.filiere, sp?.etablissement, sp?.bio, skillText && `Compétences : ${skillText}`].filter(Boolean).join("\n");
  const v = await embedText(text);
  if (v) await db.from("student_profiles").update({ embedding: toPg(v) }).eq("user_id", userId);
}

/** Recalcule l'embedding d'une mission (titre, résumé, description, livrables). */
export async function refreshMissionEmbedding(missionId: string) {
  const db = createServiceClient();
  const { data: m } = await db.from("missions").select("title, summary, description, deliverables").eq("id", missionId).single();
  if (!m) return;
  const v = await embedText([m.title, m.summary, m.description, (m.deliverables ?? []).join(" ; ")].join("\n"));
  if (v) await db.from("missions").update({ embedding: toPg(v) }).eq("id", missionId);
}
