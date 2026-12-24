import { z } from "zod";
import type { Level } from "./types";

/* ---------- Domaines et formats ---------- */
export const DOMAINS = ["design", "developpement", "marketing", "data", "redaction"] as const;
export type Domain = (typeof DOMAINS)[number];
export const DOMAIN_LABEL: Record<Domain, string> = {
  design: "Design",
  developpement: "Développement",
  marketing: "Marketing",
  data: "Data",
  redaction: "Rédaction",
};

export type ChallengeKind = "vote" | "quiz" | "bug" | "graphique";
export const KIND_LABEL: Record<ChallengeKind, string> = { vote: "Vote", quiz: "Quiz", bug: "Trouve le bug", graphique: "Lis le graphique" };

/** Rattache une catégorie de la taxonomie (table skills) à un domaine de défi. */
export function domainOfCategory(category: string): Domain {
  if (category === "Design") return "design";
  if (category === "Dev web") return "developpement";
  if (category === "Marketing digital") return "marketing";
  if (category === "Rédaction/traduction") return "redaction";
  return "data"; // « Data » et « IA et data science »
}

/* ---------- Contenu ---------- */
const color = z.string().regex(/^#[0-9a-fA-F]{6}$/);
export const chartSchema = z.object({
  title: z.string().min(1).max(80),
  unit: z.string().max(12),
  bars: z.array(z.object({ label: z.string().min(1).max(30), value: z.number().min(0) })).min(2).max(6),
});
export const contentSchema = z.object({
  visuals: z.array(z.object({ bg: color, fg: color, title: z.string().max(80), action: z.string().max(30) })).length(2).optional(),
  language: z.string().max(20).optional(),
  chart: chartSchema.optional(),
});
export type ChallengeContent = z.infer<typeof contentSchema>;

/** Ce que l'étudiant voit avant de commencer : ni la question, ni les réponses. */
export interface ChallengeTeaser {
  id: string;
  domain: Domain;
  kind: ChallengeKind;
  difficulty: Level;
  teaser: string;
  skill: string;
  duration: number;
  /** Entreprise dont la mission ouverte a inspiré le défi. */
  company: string;
}

/** Envoyé au démarrage : la question, sans la bonne réponse. */
export interface ChallengeQuestion {
  prompt: string;
  content: ChallengeContent;
  options: string[];
  remainingMs: number;
}

export interface ChallengeStats {
  participants: number;
  correct: number;
  avg_ms: number;
  counts: Record<string, number>;
}

export interface LinkedMission {
  id: string;
  title: string;
  summary: string;
  company: string;
  price_min: number;
  price_max: number;
  duration_days: number;
  level: Level;
  applied: boolean;
}

export interface DomainScore {
  key: string;
  score: number;
  attempts: number;
  correct: number;
  avg_ms: number;
}

/** Envoyé après la réponse. */
export interface ChallengeOutcome {
  prompt: string;
  content: ChallengeContent;
  options: string[];
  choice: number | null;
  correct: boolean;
  correctIndex: number;
  explanation: string;
  points: number;
  responseMs: number;
  stats: ChallengeStats;
  mission: LinkedMission | null;
  scores: DomainScore[];
}

/* ---------- Chronomètre et score ---------- */
/** Marge réseau : au-delà, la réponse compte comme « temps écoulé ». */
export const GRACE_MS = 2000;

/** Note une réponse, à partir du temps mesuré par le serveur. */
export function gradeAnswer(input: { choice: number | null; correctIndex: number; elapsedMs: number; durationSeconds: number }) {
  const limit = input.durationSeconds * 1000;
  const late = input.elapsedMs > limit + GRACE_MS;
  const choice = late ? null : input.choice;
  const correct = choice !== null && choice === input.correctIndex;
  const responseMs = Math.round(Math.max(0, Math.min(limit, input.elapsedMs)));
  // 80 points pour la bonne réponse, jusqu'à 20 de plus pour la rapidité : savoir compte plus que se presser.
  const points = correct ? Math.round(80 + 20 * (1 - responseMs / limit)) : 0;
  return { choice, correct, responseMs, points };
}

const WEIGHT: Record<Level, number> = { debutant: 1, confirme: 1.5, expert: 2 };
export const PRIOR_SCORE = 40;
const PRIOR_WEIGHT = 2;

/**
 * Score de performance (0 à 100) : moyenne des points pondérée par la difficulté, ramenée vers 40
 * quand il y a peu de réponses. Une seule bonne réponse ne suffit donc pas pour dominer le classement.
 */
export function performanceScore(answers: { points: number; difficulty: Level }[]): number {
  let sum = PRIOR_SCORE * PRIOR_WEIGHT;
  let weight = PRIOR_WEIGHT;
  for (const a of answers) {
    sum += a.points * WEIGHT[a.difficulty];
    weight += WEIGHT[a.difficulty];
  }
  return Math.round(sum / weight);
}

export interface AnsweredAttempt {
  domain: string;
  skill_id: string;
  difficulty: Level;
  points: number;
  correct: boolean;
  response_ms: number;
}

/** Regroupe les réponses d'un étudiant par domaine et par compétence. */
export function aggregateScores(attempts: AnsweredAttempt[]) {
  const groups = new Map<string, { scope: "domaine" | "competence"; key: string; list: AnsweredAttempt[] }>();
  const add = (scope: "domaine" | "competence", key: string, a: AnsweredAttempt) => {
    const id = `${scope}:${key}`;
    const g = groups.get(id) ?? { scope, key, list: [] };
    g.list.push(a);
    groups.set(id, g);
  };
  for (const a of attempts) {
    add("domaine", a.domain, a);
    add("competence", a.skill_id, a);
  }
  return [...groups.values()].map(({ scope, key, list }) => ({
    scope,
    key,
    score: performanceScore(list),
    attempts: list.length,
    correct: list.filter((a) => a.correct).length,
    avg_ms: Math.round(list.reduce((s, a) => s + a.response_ms, 0) / list.length),
  }));
}

/* ---------- Défi écrit par l'entreprise ---------- */
/** Nombre maximal de défis (en ligne ou à relire) par mission. */
export const MAX_PER_MISSION = 5;

export function uncoveredSkills<T extends {id:string}>(skills:T[], rows:{skill_id:string;status:string}[]) {
  const covered = new Set(rows.filter(r=>r.status==="actif" || r.status==="a_valider").map(r=>r.skill_id));
  return skills.filter(s=>!covered.has(s.id));
}

export const manualChallengeSchema = z
  .object({
    kind: z.enum(["quiz", "bug"]),
    skill_id: z.string().min(1),
    teaser: z.string().trim().min(5, "L'accroche doit contenir au moins 5 caractères.").max(60),
    prompt: z.string().trim().min(10, "La question doit contenir au moins 10 caractères.").max(220),
    // Une réponse (ou une ligne de code) par ligne ; l'indentation du code est conservée.
    options: z
      .string()
      .transform((t) => t.split(/\r?\n/).map((l) => l.trimEnd()).filter((l) => l.trim()))
      .pipe(z.array(z.string().max(110, "Chaque réponse est limitée à 110 caractères.")).min(2, "Écrivez au moins 2 réponses, une par ligne.").max(8, "8 réponses au maximum.")),
    correct: z.coerce.number().int().min(1, "Indiquez le numéro de la bonne réponse."),
    explanation: z.string().trim().min(20, "Expliquez la bonne réponse en 20 caractères au moins.").max(320),
  })
  .refine((c) => c.correct <= c.options.length, "Le numéro de la bonne réponse dépasse le nombre de réponses.")
  .refine((c) => c.kind === "bug" || new Set(c.options.map((o) => o.trim().toLowerCase())).size === c.options.length, "Deux réponses sont identiques.");

/* ---------- Défi ↔ mission réelle ---------- */
export interface OpenMission {
  id: string;
  mission_skills?: { skill_id: string; importance: number }[];
}

/**
 * Mission ouverte à présenter après un défi : celle pour laquelle il a été écrit,
 * sinon celle où la compétence compte le plus, sinon une mission du même domaine.
 */
export function pickMission<M extends OpenMission>(
  challenge: { mission_id: string | null; skill_id: string; domain: string },
  missions: M[],
  domainOfSkill: (skillId: string) => string | undefined,
): M | null {
  const own = missions.find((m) => m.id === challenge.mission_id);
  if (own) return own;
  let best: M | null = null;
  let bestRank = 0;
  for (const m of missions) {
    for (const k of m.mission_skills ?? []) {
      const rank = k.skill_id === challenge.skill_id ? 10 + k.importance : domainOfSkill(k.skill_id) === challenge.domain ? k.importance : 0;
      if (rank > bestRank) {
        best = m;
        bestRank = rank;
      }
    }
  }
  return best;
}
