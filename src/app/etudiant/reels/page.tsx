import { readTerms } from "@/lib/mission-terms";
import { semanticScores } from "@/lib/ranking-service";
import Link from "next/link";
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

export default async function ReelsPage({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string }> }) {
  const s = await requireRole("etudiant");
  const p = await searchParams;
  const supabase = await createClient();
  const [{ data: sp }, { data: mySkills }, { data: skills }, { data: open }, { data: apps }] = await Promise.all([
    supabase.from("student_profiles").select("score, availability_days, embedding").eq("user_id", s.id).single(),
    supabase.from("student_skills").select("skill_id, level").eq("student_id", s.id),
    supabase.from("skills").select("id, name"),
    supabase.from("missions").select("*, mission_skills(skill_id, importance), company_profiles(name, profiles(city))").eq("status", "publiee").order("created_at", { ascending: false }).limit(100),
    supabase.from("applications").select("mission_id").eq("student_id", s.id),
  ]);

  const context = await matchContext(supabase, [s.id], s.id);
  const skillName = new Map((skills ?? []).map((k) => [k.id, k.name]));
  const student = { ...context(s.id),
    score: sp?.score ?? 0,
    availability_days: sp?.availability_days ?? null,
    skills: Object.fromEntries((mySkills ?? []).map((x) => [x.skill_id, x.level as Level])),
  };
  const applied = new Set((apps ?? []).map((a) => a.mission_id));

  const semantic=await semanticScores(Object.keys(student.skills).map(k=>skillName.get(k)??k),
    ((open??[]) as unknown as Mission[]).filter(m=>!applied.has(m.id)&&student.decisions[m.id]!=="skip"));
  const sv = parseVector(sp?.embedding);
  const items: ReelCardData[] = ((open ?? []) as unknown as (Row & { embedding: unknown })[])
    .filter((m) => !applied.has(m.id) && student.decisions[m.id]!=="skip")
    .map((m) => {
      const mv = parseVector(m.embedding);
      return { m, r: relevance(student, { ...readTerms(m.description,m.company_profiles?.profiles?.city), level: m.level, duration_days: m.duration_days, mission_skills: m.mission_skills ?? [] }, { semantic:semantic.get(m.id), cosine: sv && mv ? cosine(sv, mv) : null }) };
    })
    .filter(({ r }) => !r.excluded)
    .sort((a, b) => b.r.score - a.r.score)
    .map(({ m, r }) => {
      const company = m.company_profiles?.name || "Une PME";
      const city = m.company_profiles?.profiles?.city ?? "";
      return {
        missionId: m.id,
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
        score: r.score,
        why: r.why,
      };
    });

  return (
    <>
      <Flash params={p} />
      {items.length ? (
        <ReelsFeed items={items} />
      ) : (
        <Empty title="Aucun Reel pour l'instant">
          Les Reels apparaissent dès qu&apos;une entreprise publie une mission adaptée à votre profil. <Link className="link" href="/profil">Compléter mes compétences</Link>
        </Empty>
      )}
    </>
  );
}
