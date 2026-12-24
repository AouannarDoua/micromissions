import { coverSpec } from "@/lib/cover";
import { readTerms } from "@/lib/mission-terms";
import { semanticScores } from "@/lib/ranking-service";
import Link from "@/components/Activity";
import { relevance } from "@/lib/hybrid";
import { matchContext } from "@/lib/match-context";
import { requireRole } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { cosine, parseVector } from "@/lib/recommendation";
import { fallbackReel, type Reel } from "@/lib/ai/reel";
import { fallbackScene, type Scene } from "@/lib/ai/scene";
import type { Level, Mission } from "@/lib/types";
import { Empty, Flash } from "@/components/ui";
import type { ReelCardData } from "@/components/ReelPlayer";
import { ReelsFeed } from "./ReelsFeed";

type Row = Mission & { reel: Reel | null; scene: Scene | null; company_profiles: { name: string; profiles: { city: string } | null } | null };

export default async function ReelsPage({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string; view?: string; page?: string }> }) {
  const s = await requireRole("etudiant");
  const p = await searchParams;
  const all = p.view === "all";
  const page = all ? Math.max(1, Math.floor(Number(p.page)) || 1) : 1;
  const start = (page - 1) * 100;
  const supabase = await createClient();
  async function loadMissions() {
    const rows: (Row & { embedding: unknown })[] = [];
    // Score the entire catalogue before choosing the best matches.
    for (let offset=start;;offset+=100) {
      const {data,error} = await supabase.from("missions").select("*, mission_skills(skill_id, importance), company_profiles(name, profiles(city))").eq("status", "publiee").order("created_at", { ascending: false }).order("id").range(offset,offset+(all?100:99));
      if(error) throw new Error("Missions indisponibles.");
      rows.push(...(data??[]));
      if(all || (data?.length??0)<100) return {data:rows};
    }
  }
  const [{ data: sp }, { data: mySkills }, { data: skills }, { data: open }, { data: apps }, context] = await Promise.all([
    supabase.from("student_profiles").select("score, availability_days, embedding").eq("user_id", s.id).single(),
    supabase.from("student_skills").select("skill_id, level").eq("student_id", s.id),
    supabase.from("skills").select("id, name"),
    loadMissions(),
    supabase.from("applications").select("mission_id").eq("student_id", s.id),
    matchContext(supabase, [s.id], s.id),
  ]);
  const skillName = new Map((skills ?? []).map((k) => [k.id, k.name]));
  const student = { ...context(s.id),
    score: sp?.score ?? 0,
    availability_days: sp?.availability_days ?? null,
    skills: Object.fromEntries((mySkills ?? []).map((x) => [x.skill_id, x.level as Level])),
  };
  const applied = new Set((apps ?? []).map((a) => a.mission_id));

  const candidates = all ? open.slice(0,100) : open.filter(m=>student.decisions[m.id]!=="skip");
  const skillsForSearch = Object.keys(student.skills).map(k=>skillName.get(k)??k);
  const semantic = new Map<string,number>();
  for(let i=0;i<candidates.length;i+=200) {
    const batch = await semanticScores(skillsForSearch,candidates.slice(i,i+200));
    batch.forEach((value,id)=>semantic.set(id,value));
  }
  const sv = parseVector(sp?.embedding);
  const items: ReelCardData[] = candidates
    .map((m) => {
      const mv = parseVector(m.embedding);
      return { m, r: relevance(student, { ...readTerms(m.description,m.company_profiles?.profiles?.city), level: m.level, duration_days: m.duration_days, mission_skills: m.mission_skills ?? [] }, { semantic:semantic.get(m.id), cosine: sv && mv ? cosine(sv, mv) : null }) };
    })
    .filter(({ r }) => all || !r.excluded)
    .sort((a, b) => all ? 0 : b.r.score - a.r.score)
    .map(({ m, r }) => {
      const company = m.company_profiles?.name || "Une PME";
      const city = m.company_profiles?.profiles?.city ?? "";
      return {
        missionId: m.id,
        cover: coverSpec(m),
        title: m.title,
        company,
        city,
        price_min: m.price_min,
        price_max: m.price_max,
        duration_days: m.duration_days,
        level: m.level,
        skills: (m.mission_skills ?? []).map((k) => skillName.get(k.skill_id) ?? k.skill_id),
        reel: m.reel ?? fallbackReel({ ...m, company, city }),
        scene: m.scene ?? fallbackScene({ ...m, company, city }),
        applied: applied.has(m.id),
        unavailable: r.excluded,
        score: r.excluded ? undefined : r.score,
        why: r.why,
      };
    });

  return (
    <>
      <Flash params={p} />
      <nav aria-label="Sélection des Reels" className="flex justify-center gap-2">
        <Link className={"btn sm"+(all?" ghost":"")} href="/etudiant/reels">Pour vous</Link>
        <Link className={"btn sm"+(all?"":" ghost")} href="/etudiant/reels?view=all">Toutes les missions</Link>
      </nav>
      <p className="small muted text-center">{all ? "Toutes les missions publiées · Plus récentes en premier" : "Meilleures correspondances · Score décroissant, candidatures incluses"}</p>
      {all && <div className="flex justify-center gap-3">
        {page>1 && <Link className="link" href={"/etudiant/reels?view=all&page="+(page-1)}>Page précédente</Link>}
        {(open?.length??0)>100 && <Link className="link" href={"/etudiant/reels?view=all&page="+(page+1)}>Page suivante</Link>}
      </div>}
      {items.length ? (
        <ReelsFeed page={page} more={(open?.length??0)>100} all={all} key={s.id+p.view+page} items={items} student={s.id} decisions={Object.fromEntries(items.map(({ missionId }) => [missionId, student.decisions[missionId]]))} />
      ) : (
        <Empty title="Aucun Reel pour l'instant">
          Les Reels apparaissent dès qu&apos;une entreprise publie une mission adaptée à votre profil. <Link className="link" href="/profil">Compléter mes compétences</Link>
        </Empty>
      )}
    </>
  );
}
