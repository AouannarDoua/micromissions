import { createClient } from "@/lib/supabase/server";
import { Empty } from "@/components/ui";
import { fallbackTalentScene, generateTalentScene, toTalentSource, type TalentSource } from "@/lib/ai/talent";
import type { Scene } from "@/lib/ai/scene";
import { TalentsFeed, type TalentCardData } from "./TalentsFeed";

/** Nombre de talents affichés et d'appels Gemini simultanés, pour garder la page rapide. */
const MAX_TALENTS = 8;
const CONCURRENCY = 4;

type StudentRow = {
  user_id: string;
  filiere: string | null;
  etablissement: string | null;
  bio: string | null;
  score: number | null;
  missions_done: number | null;
  profiles: { full_name: string | null; city: string | null } | null;
};

async function mapLimit<T, R>(items: T[], limit: number, fn: (x: T) => Promise<R>): Promise<R[]> {
  const out = new Array<R>(items.length);
  let next = 0;
  const worker = async () => {
    while (next < items.length) {
      const i = next++;
      out[i] = await fn(items[i]);
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return out;
}

/**
 * Section « Talents » de l'espace PME. Lecture avec le client utilisateur (RLS) :
 * seuls des champs publics sont sélectionnés, jamais profiles.email ni de téléphone.
 */
export async function Talents({ companyId }: { companyId: string }) {
  const supabase = await createClient();
  const [{ data: students }, { data: openMissions }] = await Promise.all([
    supabase
      .from("student_profiles")
      .select("user_id, filiere, etablissement, bio, score, missions_done, profiles(full_name, city)")
      .order("score", { ascending: false })
      .limit(MAX_TALENTS),
    supabase.from("missions").select("id, title").eq("company_id", companyId).eq("status", "publiee").order("created_at", { ascending: false }),
  ]);
  const rows = (students ?? []) as unknown as StudentRow[];
  if (rows.length === 0) return <Empty title="Aucun talent pour l'instant">Les profils étudiants apparaîtront ici dès leur inscription.</Empty>;

  const ids = rows.map((r) => r.user_id);
  const [{ data: skills }, { data: done }] = await Promise.all([
    supabase.from("student_skills").select("student_id, level, skills(name)").in("student_id", ids),
    supabase.from("missions").select("assignee_id, title").in("assignee_id", ids).eq("status", "validee").order("created_at", { ascending: false }),
  ]);
  const skillsOf = new Map<string, { name: string; level: string }[]>();
  for (const k of (skills ?? []) as unknown as { student_id: string; level: string; skills: { name: string } | null }[]) {
    if (k.skills) (skillsOf.get(k.student_id) ?? skillsOf.set(k.student_id, []).get(k.student_id)!).push({ name: k.skills.name, level: k.level });
  }
  const missionsOf = new Map<string, string[]>();
  for (const m of (done ?? []) as { assignee_id: string; title: string }[]) {
    (missionsOf.get(m.assignee_id) ?? missionsOf.set(m.assignee_id, []).get(m.assignee_id)!).push(m.title);
  }

  const sources: TalentSource[] = [];
  for (const r of rows) {
    try {
      sources.push(
        toTalentSource({
          id: r.user_id,
          full_name: r.profiles?.full_name ?? null,
          city: r.profiles?.city ?? null,
          filiere: r.filiere,
          etablissement: r.etablissement,
          bio: r.bio,
          score: r.score,
          missions_done: r.missions_done,
          skills: skillsOf.get(r.user_id) ?? [],
          missions: missionsOf.get(r.user_id) ?? [],
        }),
      );
    } catch (e) {
      console.error("Talent ignoré : profil invalide", e instanceof Error ? e.message : e);
    }
  }

  const scenes = await mapLimit(sources, CONCURRENCY, (t): Promise<Scene> =>
    generateTalentScene(t, 8_000).catch(() => fallbackTalentScene(t)),
  );
  const items: TalentCardData[] = sources.map((t, i) => ({
    studentId: t.id,
    firstName: t.first_name,
    filiere: t.filiere,
    city: t.city,
    score: t.score,
    missionsDone: t.missions_done,
    skills: t.skills,
    scene: scenes[i],
  }));
  return <TalentsFeed items={items} missions={(openMissions ?? []) as { id: string; title: string }[]} />;
}
