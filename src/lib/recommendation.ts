import { LEVELS, levelOf, type Level, type MissionSkill } from "./types";

export interface StudentForMatch {
  score: number;
  availability_days: number;
  skills: Record<string, Level>;
}

export interface MissionForMatch {
  level: Level;
  duration_days: number;
  mission_skills: MissionSkill[];
}

export interface MatchPart {
  key: "competences" | "affinite" | "niveau" | "reputation" | "disponibilite" | "performance" | "domaine";
  label: string;
  points: number;
  max: number;
}

export interface Relevance {
  excluded: boolean;
  score: number;
  common: string[];
  missing: string[];
  parts: MatchPart[];
  why: string;
}

/**
 * Affinité sémantique (0 à 1) à partir du cosinus entre l'embedding du profil et celui de la mission.
 * Avec Gemini Embedding, deux textes français sans rapport ont déjà un cosinus d'environ 0,65 :
 * on ne compte que ce qui dépasse ce plancher. Seuils à recalibrer sur les données du pilote.
 */
export const AFFINITY_FLOOR = 0.65;
export const AFFINITY_SPAN = 0.25;
export function affinityFromCosine(cos: number): number {
  return Math.max(0, Math.min(1, (cos - AFFINITY_FLOOR) / AFFINITY_SPAN));
}

/**
 * Matching hybride et explicable.
 * - Sans embeddings (V1, règles) : 50 compétences + 20 niveau + 15 réputation + 15 disponibilité.
 * - Avec embeddings (V2) : 40 compétences + 15 affinité sémantique + 15 niveau + 15 réputation + 15 disponibilité.
 * Une mission de deux niveaux au-dessus de l'étudiant est exclue.
 */
export function relevance(student: StudentForMatch, mission: MissionForMatch, opts: { cosine?: number | null } = {}): Relevance {
  const lv = LEVELS.indexOf(levelOf(student.score));
  const ml = LEVELS.indexOf(mission.level);
  if (ml - lv >= 2) return { excluded: true, score: 0, common: [], missing: [], parts: [], why: "niveau trop élevé" };

  const total = mission.mission_skills.reduce((a, s) => a + s.importance, 0);
  const common = mission.mission_skills.filter((s) => student.skills[s.skill_id]);
  const missing = mission.mission_skills.filter((s) => !student.skills[s.skill_id]).sort((a, b) => b.importance - a.importance);
  const C = total ? common.reduce((a, s) => a + s.importance, 0) / total : 0;
  const N = lv >= ml ? 1 : 0.5;
  const R = Math.max(0, Math.min(100, student.score)) / 100;
  const D = mission.duration_days <= student.availability_days ? 1 : 0;
  const hasAffinity = typeof opts.cosine === "number" && Number.isFinite(opts.cosine);
  const A = hasAffinity ? affinityFromCosine(opts.cosine as number) : 0;

  const w = hasAffinity ? { C: 40, A: 15, N: 15, R: 15, D: 15 } : { C: 50, A: 0, N: 20, R: 15, D: 15 };
  const round1 = (x: number) => Math.round(x * 10) / 10;
  const parts: MatchPart[] = [
    { key: "competences", label: "Compétences", points: round1(w.C * C), max: w.C },
    ...(hasAffinity ? [{ key: "affinite" as const, label: "Affinité du profil (IA)", points: round1(w.A * A), max: w.A }] : []),
    { key: "niveau", label: "Niveau", points: round1(w.N * N), max: w.N },
    { key: "reputation", label: "Réputation", points: round1(w.R * R), max: w.R },
    { key: "disponibilite", label: "Disponibilité", points: round1(w.D * D), max: w.D },
  ];
  const score = Math.round(w.C * C + w.A * A + w.N * N + w.R * R + w.D * D);

  const why = [
    `${common.length} compétence${common.length > 1 ? "s" : ""} en commun`,
    ...(hasAffinity && A >= 0.6 ? ["profil proche de la mission"] : []),
    N === 1 ? "niveau adapté" : "niveau un peu au-dessus",
    D ? "durée compatible" : "durée trop longue",
  ].join(" · ");

  return { excluded: false, score, common: common.map((s) => s.skill_id), missing: missing.map((s) => s.skill_id), parts, why };
}

/**
 * Coach de progression : pour chaque compétence manquante, combien de points
 * l'étudiant gagnerait en l'ajoutant (niveau débutant), toutes choses égales par ailleurs.
 */
export function skillBoosts(student: StudentForMatch, mission: MissionForMatch, opts: { cosine?: number | null } = {}) {
  const base = relevance(student, mission, opts);
  if (base.excluded) return [];
  return base.missing
    .map((skill) => {
      const r = relevance({ ...student, skills: { ...student.skills, [skill]: "debutant" } }, mission, opts);
      return { skill, gain: r.score - base.score };
    })
    .filter((b) => b.gain > 0);
}

/** Agrège les gains sur toutes les missions ouvertes : quelles compétences ouvrent le plus d'opportunités ? */
export function topBoosts(items: { boosts: { skill: string; gain: number }[] }[], limit = 3) {
  const agg = new Map<string, { skill: string; gain: number; missions: number }>();
  for (const it of items) {
    for (const b of it.boosts) {
      const cur = agg.get(b.skill) ?? { skill: b.skill, gain: 0, missions: 0 };
      cur.gain += b.gain;
      cur.missions += 1;
      agg.set(b.skill, cur);
    }
  }
  return [...agg.values()].sort((a, b) => b.missions - a.missions || b.gain - a.gain).slice(0, limit);
}

/** Évolution du score après une évaluation de l'entreprise. */
export function nextScore(current: number, rating: number, onTime: boolean): number {
  return Math.min(100, current + rating * 2 + (onTime ? 2 : 0));
}

/** Similarité cosinus entre deux vecteurs. */
export function cosine(a: number[], b: number[]): number {
  let dot = 0, na = 0, nb = 0;
  for (let i = 0; i < Math.min(a.length, b.length); i++) {
    dot += a[i] * b[i];
    na += a[i] * a[i];
    nb += b[i] * b[i];
  }
  return na && nb ? dot / Math.sqrt(na * nb) : 0;
}

/** pgvector renvoie les vecteurs sous forme de texte « [0.1,0.2,…] ». */
export function parseVector(v: unknown): number[] | null {
  if (Array.isArray(v)) return v as number[];
  if (typeof v === "string" && v.startsWith("[")) {
    try {
      return JSON.parse(v) as number[];
    } catch {
      return null;
    }
  }
  return null;
}
