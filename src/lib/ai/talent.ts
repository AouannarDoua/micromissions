import { generateText, Output } from "ai";
import { z } from "zod";
import { env } from "@/lib/env";
import { LEVEL_LABEL } from "@/lib/types";
import { geminiChain } from "./models";
import { redact } from "./redact";
import { BACKDROPS, EXPRESSIONS, mentionsPrice, sceneSchema, shotSchema, type Character, type Scene } from "./scene";
import { clip } from "./text";

/**
 * Seuls champs d'un profil étudiant envoyés à Gemini : tous publics (lisibles par
 * n'importe quel compte connecté selon la RLS). Jamais d'e-mail, de téléphone ni
 * de nom de famille : le schéma ne les connaît pas, et la bio passe par redact().
 */
export const talentSourceSchema = z
  .object({
    id: z.string().uuid(),
    first_name: z.string().max(40),
    city: z.string().max(60),
    filiere: z.string().max(120),
    etablissement: z.string().max(120),
    bio: z.string().max(600),
    score: z.number().int().min(0).max(100),
    missions_done: z.number().int().min(0),
    skills: z.array(z.object({ name: z.string().max(60), level: z.enum(["debutant", "confirme", "expert"]) })).max(12),
    missions: z.array(z.string().max(160)).max(5).describe("titres des missions validées"),
  })
  .strict();
export type TalentSource = z.infer<typeof talentSourceSchema>;

/** Script court demandé à Gemini pour un talent : 3 ou 4 plans. Même format de plan que la scène de mission. */
export const talentSceneSchema = z.object({
  title: sceneSchema.shape.title,
  shots: z.array(shotSchema).min(3).max(4),
});

/** Prénom seul : le nom de famille n'est jamais affiché dans la scène ni envoyé à l'IA. */
export function firstName(fullName: string | null | undefined): string {
  return clip((fullName ?? "").trim().split(/\s+/)[0] || "Étudiant·e", 24);
}

/** Construit la source à partir des lignes Supabase, en nettoyant la bio (e-mails, téléphones, ICE). */
export function toTalentSource(input: {
  id: string;
  full_name: string | null;
  city: string | null;
  filiere: string | null;
  etablissement: string | null;
  bio: string | null;
  score: number | null;
  missions_done: number | null;
  skills: { name: string; level: string }[];
  missions: string[];
}): TalentSource {
  return talentSourceSchema.parse({
    id: input.id,
    first_name: firstName(input.full_name),
    city: clip(input.city ?? "", 60),
    filiere: clip(input.filiere ?? "", 120),
    etablissement: clip(input.etablissement ?? "", 120),
    bio: clip(redact(input.bio ?? "").text, 600),
    score: Math.max(0, Math.min(100, Math.round(input.score ?? 0))),
    missions_done: Math.max(0, input.missions_done ?? 0),
    skills: input.skills
      .filter((k) => k.level === "debutant" || k.level === "confirme" || k.level === "expert")
      .slice(0, 12)
      .map((k) => ({ name: clip(k.name, 60), level: k.level as "debutant" | "confirme" | "expert" })),
    missions: input.missions.slice(0, 5).map((t) => clip(t, 160)),
  });
}

/** Une scène ne doit contenir ni e-mail, ni téléphone, ni identifiant d'entreprise. */
export function leaksPrivate(scene: Scene): boolean {
  return [scene.title, ...scene.shots.map((s) => s.line)].some((t) => redact(t).count > 0);
}

function cast(t: TalentSource): { student: Character; client: Character } {
  return {
    student: { seed: `talent-${t.id.slice(0, 8)}`, name: t.first_name, role: clip(t.filiere || "Étudiant·e", 30) },
    client: { seed: "pme-cliente", name: "Une PME", role: "Cliente" },
  };
}

/** Scène de secours, sans IA : 3 ou 4 plans construits à partir du profil. Toujours valide. */
export function fallbackTalentScene(t: TalentSource): Scene {
  const { student, client } = cast(t);
  const top = [...t.skills].sort((a, b) => rank(b.level) - rank(a.level)).slice(0, 3).map((k) => k.name);
  const shots: Scene["shots"] = [
    {
      backdrop: "coworking",
      characters: [student],
      speaker: 0,
      expression: "heureux",
      line: clip(`Salut, moi c'est ${t.first_name}${t.filiere ? `, ${t.filiere}` : ""}${t.city ? ` à ${t.city}` : ""}.`, 120),
    },
    {
      backdrop: "ecran",
      characters: [student],
      speaker: 0,
      expression: "concentre",
      line: clip(top.length ? `Mes points forts : ${top.join(", ")}.` : "Je suis prêt·e à apprendre vite sur une vraie mission.", 120),
    },
  ];
  if (t.missions[0]) {
    shots.push({
      backdrop: "bureau",
      characters: [client, student],
      speaker: 0,
      expression: "fier",
      line: clip(`Mission validée avec succès : ${t.missions[0]}.`, 120),
    });
  }
  shots.push({
    backdrop: "atelier",
    characters: [client, student],
    speaker: 1,
    expression: "explique",
    line: t.missions_done > 0 ? clip(`${t.missions_done} mission${t.missions_done > 1 ? "s" : ""} livrée${t.missions_done > 1 ? "s" : ""}. Invite-moi sur la tienne !`, 120) : "Invite-moi sur ta prochaine mission !",
  });
  return { title: clip(`${t.first_name}${t.filiere ? ` · ${t.filiere}` : ""}`, 80), shots };
}

function rank(l: TalentSource["skills"][number]["level"]): number {
  return l === "expert" ? 2 : l === "confirme" ? 1 : 0;
}

/**
 * Gemini écrit une courte scène de présentation du talent, à partir des seuls champs publics.
 * Aucun montant, aucune donnée privée : toute sortie suspecte est remplacée par la scène de secours.
 */
export async function generateTalentScene(t: TalentSource, timeoutMs = 12_000): Promise<Scene> {
  const source = talentSourceSchema.parse(t);
  if (!env.hasGemini()) return fallbackTalentScene(source);
  const { student, client } = cast(source);
  for (const { model } of geminiChain()) {
    try {
      const { output } = await generateText({
        model,
        maxRetries: 0,
        output: Output.object({ schema: talentSceneSchema }),
        temperature: 0.8,
        abortSignal: AbortSignal.timeout(timeoutMs),
        prompt: [
          "Écris le script d'une courte scène animée (3 ou 4 plans) qui présente un·e étudiant·e marocain·e à des PME qui cherchent un talent.",
          `Personnages : l'étudiant·e (seed "${student.seed}", name "${student.name}", role "${student.role}") et, si utile, une cliente (seed "${client.seed}", name "${client.name}", role "${client.role}"). 1 ou 2 par plan.`,
          `Décors possibles : ${BACKDROPS.join(", ")}. Expressions possibles : ${EXPRESSIONS.join(", ")}.`,
          "Chaque réplique : une phrase courte, français simple, tutoiement, aucun emoji, aucune balise.",
          "N'invente rien : appuie-toi uniquement sur les informations ci-dessous. Aucun montant, aucun e-mail, aucun téléphone, aucun lien.",
          "Termine par une invitation à proposer une mission.",
          `Prénom : ${source.first_name}`,
          source.city && `Ville : ${source.city}`,
          source.filiere && `Filière : ${source.filiere}`,
          source.etablissement && `Établissement : ${source.etablissement}`,
          source.bio && `Bio : ${source.bio}`,
          source.skills.length && `Compétences : ${source.skills.map((k) => `${k.name} (${LEVEL_LABEL[k.level]})`).join(", ")}`,
          source.missions.length && `Missions validées : ${source.missions.join(" ; ")}`,
          `Score : ${source.score}/100 · Missions réalisées : ${source.missions_done}`,
        ]
          .filter(Boolean)
          .join("\n"),
      });
      if (mentionsPrice(output)) throw new Error("la scène cite un montant");
      if (leaksPrivate(output)) throw new Error("la scène contient une donnée privée");
      return output;
    } catch (e) {
      console.error("Talent : modèle indisponible ou sortie refusée, essai du suivant", e instanceof Error ? e.message : e);
    }
  }
  return fallbackTalentScene(source);
}
