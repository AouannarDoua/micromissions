import type { DomainScore } from "./challenges";
import type { MatchPart } from "./recommendation";
import type { MissionSkill } from "./types";

/** Seuils d'une recommandation : assez de défis joués, et un niveau démontré suffisant. */
export const MIN_ATTEMPTS = 3;
export const MIN_PERFORMANCE = 50;
/** Sans défi joué sur une compétence, le score du domaine compte, mais réduit : ce n'est qu'un indice. */
const DOMAIN_FALLBACK = 0.6;

export interface TalentInput {
  domains: Record<string, DomainScore>;
  skills: Record<string, DomainScore>;
  declared: string[];
  reputation: number;
  availability_days: number;
}

export interface MissionNeed {
  duration_days: number;
  mission_skills: (MissionSkill & { domain: string })[];
}

export interface TalentMatch {
  eligible: boolean;
  score: number;
  performance: number;
  parts: MatchPart[];
  proven: string[];
  missing: string[];
  domain: string | null;
}

/** Domaine principal d'une mission : celui dont les compétences pèsent le plus. */
export function mainDomain(skills: MissionNeed["mission_skills"]): string | null {
  const weight = new Map<string, number>();
  for (const s of skills) weight.set(s.domain, (weight.get(s.domain) ?? 0) + s.importance);
  return [...weight.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
}

/**
 * Matching PME → talents, fondé sur ce que l'étudiant a démontré :
 * 60 défis sur les compétences de la mission + 15 score du domaine
 * + 5 compétences déclarées + 10 réputation + 10 disponibilité.
 */
export function talentMatch(t: TalentInput, m: MissionNeed): TalentMatch {
  const total = m.mission_skills.reduce((a, s) => a + s.importance, 0);
  const domain = mainDomain(m.mission_skills);
  if (!total || !domain) return { eligible: false, score: 0, performance: 0, parts: [], proven: [], missing: [], domain };

  const performance =
    m.mission_skills.reduce((a, s) => {
      const v = t.skills[s.skill_id]?.score ?? (t.domains[s.domain]?.score ?? 0) * DOMAIN_FALLBACK;
      return a + v * s.importance;
    }, 0) / total;
  const own = t.domains[domain];
  const declared = new Set(t.declared);
  const C = m.mission_skills.filter((s) => declared.has(s.skill_id)).reduce((a, s) => a + s.importance, 0) / total;

  const round1 = (x: number) => Math.round(x * 10) / 10;
  const raw = [
    { key: "performance" as const, label: "Défis sur ces compétences", value: performance / 100, max: 60 },
    { key: "domaine" as const, label: "Score du domaine", value: (own?.score ?? 0) / 100, max: 15 },
    { key: "competences" as const, label: "Compétences déclarées", value: C, max: 5 },
    { key: "reputation" as const, label: "Réputation", value: Math.max(0, Math.min(100, t.reputation)) / 100, max: 10 },
    { key: "disponibilite" as const, label: "Disponibilité", value: m.duration_days <= t.availability_days ? 1 : 0, max: 10 },
  ];
  const isProven = (id: string) => (t.skills[id]?.correct ?? 0) > 0;
  return {
    eligible: (own?.attempts ?? 0) >= MIN_ATTEMPTS && (own?.score ?? 0) >= MIN_PERFORMANCE,
    score: Math.round(raw.reduce((a, p) => a + p.value * p.max, 0)),
    performance: Math.round(performance),
    parts: raw.map(({ key, label, value, max }) => ({ key, label, points: round1(value * max), max })),
    proven: m.mission_skills.filter((s) => isProven(s.skill_id)).map((s) => s.skill_id),
    missing: m.mission_skills.filter((s) => !isProven(s.skill_id)).map((s) => s.skill_id),
    domain,
  };
}
