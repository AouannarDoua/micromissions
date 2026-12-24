import { createServiceClient, type createClient } from "./supabase/server";
import { preferenceHistory, type Evidence } from "./hybrid";
import type { StudentForMatch } from "./recommendation";

type Database = Awaited<ReturnType<typeof createClient>>;
type Portfolio = NonNullable<StudentForMatch["portfolio"]>;

// Use approved work as evidence. Never read an arbitrary portfolio URL or private delivery.
export async function matchContext(db: Database | ReturnType<typeof createServiceClient>, ids: string[], viewer?: string) {
  const history=preferenceHistory(viewer ? (await db.from("match_events").select("mission_id, action, skills").eq("student_id",viewer).neq("action","view").order("id",{ascending:false}).limit(500)).data ?? [] : []);
  const challenges=new Map<string,NonNullable<Evidence["challenges"]>>();
  // Callers pass only authenticated self, applicants to owned missions or opted-in talents.
  const service=createServiceClient();
  const cities = new Map<string, string>();
  const projects = new Map<string, Portfolio>();
  const unique = [...new Set(ids)];
  for (let i = 0; i < unique.length; i += 50) {
    const batch = unique.slice(i, i+50);
    async function loadScores() {
      for(let offset=0;;offset+=500){
        const result=await service.from("student_scores").select("student_id,key,score,attempts")
          .eq("scope","competence").in("student_id",batch).order("student_id").order("key").range(offset,offset+499);
        if(result.error) {console.warn("Défis indisponibles",result.error.code); break;}
        for(const row of result.data??[]){
          const tests=challenges.get(row.student_id)??Object.create(null);
          tests[row.key]={score:row.score,attempts:row.attempts};
          challenges.set(row.student_id,tests);
        }
        if((result.data??[]).length<500) break;
      }
    }
    async function loadCities() {
      const people = await db.from("profiles").select("id, city").in("id", batch);
      if (people.error) throw new Error("Villes indisponibles.");
      for (const row of people.data ?? []) cities.set(row.id, row.city ?? "");
    }
    async function loadProjects() {
      for (let offset = 0; ; offset += 200) {
        const result = await service.from("missions")
          .select("id, assignee_id, mission_skills(skill_id)")
          .eq("status", "validee").in("assignee_id", batch)
          .order("id").range(offset, offset+199);
        if (result.error) throw new Error("Portfolio indisponible.");
        for (const row of result.data ?? []) {
          const entries = projects.get(row.assignee_id) ?? [];
          entries.push({ title: "Mission validée", contribution: "Mission validée",
            skills: (row.mission_skills ?? []).map((s: {skill_id: string}) => s.skill_id) });
          projects.set(row.assignee_id, entries);
        }
        if ((result.data ?? []).length < 200) break;
      }
    }
    await Promise.all([loadScores(), loadCities(), loadProjects()]);
  }
  return (id: string) => ({ ...history, challenges:challenges.get(id), city: cities.get(id), portfolio: projects.get(id) ?? [] });
}
