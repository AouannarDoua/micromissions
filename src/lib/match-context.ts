import type { createClient } from "./supabase/server";
import type { StudentForMatch } from "./recommendation";

type Database = Awaited<ReturnType<typeof createClient>>;
type Portfolio = NonNullable<StudentForMatch["portfolio"]>;

// Use approved work as evidence. Never read an arbitrary portfolio URL or private delivery.
export async function matchContext(db: Database, ids: string[]) {
  const cities = new Map<string, string>();
  const projects = new Map<string, Portfolio>();
  const unique = [...new Set(ids)];
  for (let i = 0; i < unique.length; i += 50) {
    const batch = unique.slice(i, i+50);
    const people = await db.from("profiles").select("id, city").in("id", batch);
    if (people.error) throw new Error("Villes indisponibles.");
    for (const row of people.data ?? []) cities.set(row.id, row.city ?? "");
    for (let offset = 0; ; offset += 200) {
      const result = await db.from("missions")
        .select("id, assignee_id, title, mission_skills(skill_id)")
        .eq("status", "validee").in("assignee_id", batch)
        .order("id").range(offset, offset+199);
      if (result.error) throw new Error("Portfolio indisponible.");
      for (const row of result.data ?? []) {
        const entries = projects.get(row.assignee_id) ?? [];
        entries.push({ title: row.title, contribution: "Mission validée",
          skills: (row.mission_skills ?? []).map((s: {skill_id: string}) => s.skill_id) });
        projects.set(row.assignee_id, entries);
      }
      if ((result.data ?? []).length < 200) break;
    }
  }
  return (id: string) => ({ city: cities.get(id), portfolio: projects.get(id) ?? [] });
}
