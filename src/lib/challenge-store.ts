import { relevance } from "./hybrid";
import { matchContext } from "./match-context";
import { cosine, parseVector } from "./recommendation";
import type { z } from "zod";
import { createServiceClient } from "@/lib/supabase/server";
import {
  aggregateScores,
  uncoveredSkills,
  domainOfCategory,
  MAX_PER_MISSION,
  pickMission,
  type AnsweredAttempt,
  type ChallengeContent,
  type ChallengeKind,
  type ChallengeOutcome,
  type ChallengeStats,
  type ChallengeTeaser,
  type Domain,
  type DomainScore,
  type LinkedMission,
  type manualChallengeSchema,
} from "@/lib/challenges";
import { CHALLENGES_PER_MISSION, generateChallenges } from "@/lib/ai/challenge";
import { talentMatch, type TalentMatch } from "@/lib/talents";
import type { Level, MissionSkill } from "@/lib/types";

/*
 * Accès aux défis avec la clé service : la table contient les bonnes réponses et n'est pas lisible
 * par le navigateur. À appeler uniquement APRÈS avoir vérifié le rôle.
 */

export interface ChallengeRow {
  id: string;
  mission_id: string | null;
  skill_id: string;
  domain: Domain;
  kind: ChallengeKind;
  difficulty: Level;
  teaser: string;
  prompt: string;
  content: ChallengeContent;
  options: string[];
  correct_index: number;
  explanation: string;
  duration_seconds: number;
  status: "a_valider" | "actif" | "retire";
}

export interface AttemptRow {
  challenge_id: string;
  started_at: string;
  answered_at: string | null;
  choice: number | null;
  correct: boolean;
  points: number;
  response_ms: number | null;
}

type Db = ReturnType<typeof createServiceClient>;

async function loadSkillDomains(db: Db) {
  const { data } = await db.from("skills").select("id, name, category");
  return new Map((data ?? []).map((k) => [k.id as string, { name: k.name as string, domain: domainOfCategory(k.category) }]));
}

async function loadOpenMissions(db: Db) {
  const { data } = await db
    .from("missions")
    .select("id, title, summary, price_min, price_max, duration_days, level, mission_skills(skill_id, importance), company_profiles(name)")
    .eq("status", "publiee")
    .order("created_at", { ascending: false })
    .limit(200);
  return (data ?? []) as unknown as (Omit<LinkedMission, "company" | "applied"> & { mission_skills: MissionSkill[]; company_profiles: { name: string } | null })[];
}

/** Fil de l'étudiant : uniquement les défis tirés d'une mission réelle encore ouverte, ses compétences d'abord. */
export async function loadFeed(studentId: string, domain?: Domain): Promise<ChallengeTeaser[]> {
  const db = createServiceClient();
  const missions = new Map((await loadOpenMissions(db)).map((m) => [m.id, m]));
  if (!missions.size) return [];
  let query = db
    .from("challenges")
    .select("id, mission_id, skill_id, domain, kind, difficulty, teaser, duration_seconds")
    .eq("status", "actif")
    .in("mission_id", [...missions.keys()]);
  if (domain) query = query.eq("domain", domain);
  const [{ data, error }, { data: done }, { data: mine }, skills] = await Promise.all([
    query.order("created_at", { ascending: false }).limit(300),
    db.from("challenge_attempts").select("challenge_id").eq("student_id", studentId).not("answered_at", "is", null),
    db.from("student_skills").select("skill_id").eq("student_id", studentId),
    loadSkillDomains(db),
  ]);
  if (error) console.error("Défis indisponibles :", error.message);
  const played = new Set((done ?? []).map((a) => a.challenge_id));
  const declared = new Set((mine ?? []).map((x) => x.skill_id));
  return ((data ?? []) as unknown as ChallengeRow[])
    .filter((c) => !played.has(c.id))
    .sort((a, b) => Number(declared.has(b.skill_id)) - Number(declared.has(a.skill_id)))
    .slice(0, 20)
    .map((c) => ({
      id: c.id,
      domain: c.domain,
      kind: c.kind,
      difficulty: c.difficulty,
      teaser: c.teaser,
      skill: skills.get(c.skill_id)?.name ?? c.skill_id,
      duration: c.duration_seconds,
      company: missions.get(c.mission_id!)?.company_profiles?.name || "Une PME",
    }));
}

export async function loadDomainScores(studentId: string): Promise<DomainScore[]> {
  const { data } = await createServiceClient()
    .from("student_scores")
    .select("key, score, attempts, correct, avg_ms")
    .eq("student_id", studentId)
    .eq("scope", "domaine")
    .order("score", { ascending: false });
  return (data ?? []) as DomainScore[];
}

/** Recalcule tous les scores à partir des réponses enregistrées : relancer le calcul donne le même résultat. */
export async function recomputeScores(studentId: string) {
  const db = createServiceClient();
  const { data, error } = await db
    .from("challenge_attempts")
    .select("points, correct, response_ms, challenges(domain, skill_id, difficulty)")
    .eq("student_id", studentId)
    .not("answered_at", "is", null)
    .order("answered_at", { ascending: false })
    .limit(500);
  if (error) throw new Error(error.message);
  const attempts = ((data ?? []) as unknown as (Pick<AnsweredAttempt, "points" | "correct" | "response_ms"> & { challenges: Pick<AnsweredAttempt, "domain" | "skill_id" | "difficulty"> })[]).map(
    ({ challenges, ...a }) => ({ ...a, ...challenges, response_ms: a.response_ms ?? 0 }),
  );
  const rows = aggregateScores(attempts).map((r) => ({ ...r, student_id: studentId, updated_at: new Date().toISOString() }));
  if (!rows.length) return;
  const { error: saveError } = await db.from("student_scores").upsert(rows, { onConflict: "student_id,scope,key" });
  if (saveError) throw new Error(saveError.message);
}

/** Correction, statistiques des autres participants et mission réelle associée. */
export async function buildOutcome(c: ChallengeRow, a: AttemptRow, studentId: string): Promise<ChallengeOutcome> {
  const db = createServiceClient();
  const [{ data: stats, error: statsError }, missions, skills, scores] = await Promise.all([
    db.rpc("challenge_stats", { cid: c.id, me: studentId }),
    loadOpenMissions(db),
    loadSkillDomains(db),
    loadDomainScores(studentId),
  ]);
  if (statsError) console.error("Statistiques du défi indisponibles", statsError.message);
  const m = pickMission(c, missions, (id) => skills.get(id)?.domain);
  let mission: LinkedMission | null = null;
  if (m) {
    const { data: app } = await db.from("applications").select("id").eq("mission_id", m.id).eq("student_id", studentId).maybeSingle();
    mission = {
      id: m.id,
      title: m.title,
      summary: m.summary,
      company: m.company_profiles?.name || "Une PME",
      price_min: m.price_min,
      price_max: m.price_max,
      duration_days: m.duration_days,
      level: m.level,
      applied: Boolean(app),
    };
  }
  return {
    prompt: c.prompt,
    content: c.content,
    options: c.options,
    choice: a.choice,
    correct: a.correct,
    correctIndex: c.correct_index,
    explanation: c.explanation,
    points: a.points,
    responseMs: a.response_ms ?? 0,
    stats: (stats as ChallengeStats | null) ?? { participants: 0, correct: 0, avg_ms: 0, counts: {} },
    mission,
    scores,
  };
}

/**
 * Écrit les défis d'une mission à partir de sa fiche. Ils restent invisibles des étudiants tant que
 * l'entreprise ne les a pas validés. Renvoie le nombre de défis créés.
 */
export async function createMissionChallenges(missionId: string): Promise<number> {
  const db = createServiceClient();
  const [{ data: m }, { data: existing, error: lookupError }, skillInfo] = await Promise.all([
    db.from("missions").select("title, summary, description, deliverables, level, mission_skills(skill_id, importance)").eq("id", missionId).single(),
    db.from("challenges").select("prompt, status, skill_id").eq("mission_id", missionId),
    loadSkillDomains(db),
  ]);
  if (!m) throw new Error("Mission introuvable.");
  if (lookupError) throw new Error("Impossible de vérifier les défis existants.");
  const count = MAX_PER_MISSION - (existing ?? []).filter(c=>c.status!=="retire").length;
  if (count <= 0) return 0;
  const skills = [...(m.mission_skills as MissionSkill[])]
    .sort((a, b) => b.importance - a.importance)
    .flatMap((s) => (skillInfo.has(s.skill_id) ? [{ id: s.skill_id, name: skillInfo.get(s.skill_id)!.name }] : []));
  if (!skills.length) return 0;
  const missing = uncoveredSkills(skills,existing ?? []);
  const targets = missing.length ? missing.slice(0,count) : skills;
  const size = missing.length ? targets.length : Math.min(count,CHALLENGES_PER_MISSION);
  const generated = await generateChallenges({ ...m, skills:targets }, size, (existing ?? []).map(c=>c.prompt));
  const seen = new Set<string>();
  const drafts = generated.filter(d=>{
    if (missing.length && seen.has(d.skill_id)) return false;
    seen.add(d.skill_id);
    return true;
  });
  if (!drafts.length) return 0;
  const { error } = await db.from("challenges").insert(
    drafts.map((d) => ({
      ...d,
      mission_id: missionId,
      domain: skillInfo.get(d.skill_id)!.domain,
      difficulty: m.level,
      duration_seconds: d.kind === "quiz" ? 25 : 30,
      status: "a_valider",
    })),
  );
  if (error) throw new Error(error.message);
  return drafts.length;
}

/** Défi écrit par l'entreprise elle-même : en ligne tout de suite. */
export async function addManualChallenge(mission: { id: string; level: Level }, c: z.output<typeof manualChallengeSchema>) {
  const db = createServiceClient();
  const [{ data: ms }, { count }, skillInfo] = await Promise.all([
    db.from("mission_skills").select("skill_id").eq("mission_id", mission.id),
    db.from("challenges").select("id", { count: "exact", head: true }).eq("mission_id", mission.id).neq("status", "retire"),
    loadSkillDomains(db),
  ]);
  if (!(ms ?? []).some((s) => s.skill_id === c.skill_id)) throw new Error("Choisissez une compétence de la mission.");
  if ((count ?? 0) >= MAX_PER_MISSION) throw new Error(`Cette mission a déjà ${MAX_PER_MISSION} défis : retirez-en un d'abord.`);
  const { error } = await db.from("challenges").insert({
    mission_id: mission.id,
    skill_id: c.skill_id,
    domain: skillInfo.get(c.skill_id)?.domain ?? "data",
    kind: c.kind,
    difficulty: mission.level,
    teaser: c.teaser,
    prompt: c.prompt,
    content: c.kind === "bug" ? { language: "Code" } : {},
    options: c.options,
    correct_index: c.correct - 1,
    explanation: c.explanation,
    duration_seconds: c.kind === "bug" ? 30 : 25,
    status: "actif",
  });
  if (error) throw new Error(error.message);
}

/* ---------- Matching PME → talents ---------- */
export interface Talent {
  id: string;
  name: string;
  city: string;
  filiere: string;
  match: TalentMatch;
  stats: DomainScore;
  applied: boolean;
  invited: boolean;
}

const POOL = 100;
export const MAX_TALENTS = 5;

/** Classe les étudiants pour une mission : présélection par score de domaine, puis score détaillé. */
export async function findTalents(mission: { level: Level; embedding?: unknown; id: string; duration_days: number; mission_skills?: MissionSkill[] }): Promise<Talent[]> {
  const db = createServiceClient();
  const skillInfo = await loadSkillDomains(db);
  const need = {
    duration_days: mission.duration_days,
    mission_skills: (mission.mission_skills ?? []).map((s) => ({ ...s, domain: skillInfo.get(s.skill_id)?.domain ?? "data" })),
  };
  const domain = talentMatch({ domains: {}, skills: {}, declared: [], reputation: 0, availability_days: 0 }, need).domain;
  if (!domain) return [];

  const { data: pool, error } = await db
    .from("student_scores")
    .select("student_id, student_profiles!inner(embedding, score, availability_days, filiere, recommandable, profiles(full_name, city))")
    .eq("scope", "domaine")
    .eq("key", domain)
    .eq("student_profiles.recommandable", true)
    .order("score", { ascending: false })
    .limit(POOL);
  if (error) {
    console.error("Recommandations indisponibles (migration 0005 appliquée ?)", error.message);
    return [];
  }
  const students = (pool ?? []) as unknown as {
    student_id: string;
    student_profiles: { embedding: unknown; score: number; availability_days: number; filiere: string; profiles: { full_name: string; city: string } | null };
  }[];
  if (!students.length) return [];

  const ids = students.map((s) => s.student_id);
  const context=await matchContext(db,ids);
  const mv=parseVector(mission.embedding);
  const skillIds = need.mission_skills.map((s) => s.skill_id);
  const domains = [...new Set(need.mission_skills.map((s) => s.domain))];
  const [{ data: scores }, { data: declared }, { data: apps }, { data: invites }] = await Promise.all([
    db.from("student_scores").select("student_id, scope, key, score, attempts, correct, avg_ms").in("student_id", ids).in("key", [...skillIds, ...domains]).limit(5000),
    db.from("student_skills").select("student_id, skill_id, level").in("student_id", ids).in("skill_id", skillIds),
    db.from("applications").select("student_id").eq("mission_id", mission.id),
    db.from("mission_invitations").select("student_id").eq("mission_id", mission.id),
  ]);
  const applied = new Set((apps ?? []).map((a) => a.student_id));
  const invited = new Set((invites ?? []).map((i) => i.student_id));

  return students
    .map((s) => {
      const own = ((scores ?? []) as (DomainScore & { student_id: string; scope: string })[]).filter((x) => x.student_id === s.student_id);
      const byKey = (scope: string) => Object.fromEntries(own.filter((x) => x.scope === scope).map((x) => [x.key, x]));
      const sp = s.student_profiles;
      const byDomain = byKey("domaine");
      const sv=parseVector(sp.embedding);
      const skills=Object.fromEntries((declared??[]).filter(k=>k.student_id===s.student_id).map(k=>[k.skill_id,k.level]));
      const hybrid=relevance({...context(s.student_id),skills,score:sp.score,availability_days:sp.availability_days},
        {...need,level:mission.level},{cosine:sv&&mv?cosine(sv,mv):null});
      return {
        id: s.student_id,
        name: sp.profiles?.full_name || "Étudiant",
        city: sp.profiles?.city ?? "",
        filiere: sp.filiere,
        match: { ...talentMatch(
          {
            domains: byDomain,
            skills: byKey("competence"),
            declared: (declared ?? []).filter((d) => d.student_id === s.student_id).map((d) => d.skill_id),
            reputation: sp.score,
            availability_days: sp.availability_days,
          },
          need,
        ), score:hybrid.score, parts:hybrid.parts },
        stats: byDomain[domain],
        applied: applied.has(s.student_id),
        invited: invited.has(s.student_id),
      };
    })
    .filter((t) => t.match.eligible)
    .sort((a, b) => b.match.score - a.match.score || b.match.performance - a.match.performance)
    .slice(0, MAX_TALENTS);
}
