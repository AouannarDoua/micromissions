import type { Level, MissionSkill } from "./types";

export interface StudentForMatch {
  score: number; // Reputation. The legacy baseline ignores this signal.
  availability_days: number | null;
  skills: Record<string, Level>;
  city?: string | null;
  portfolio?: { title: string; skills: string[]; contribution: string }[];
  preferences?: string[];
  available?: boolean;
  travel?: boolean;
  available_until?: string;
}

export interface MissionForMatch {
  level: Level;
  duration_days: number;
  mission_skills: MissionSkill[];
  city?: string | null;
  onsite?: boolean;
  deadline?: string;
  firm_deadline?: boolean;
}

export interface MatchPart {
  key: "competences" | "portfolio" | "ville" | "localite" | "affinite" | "niveau" | "reputation" | "disponibilite" | "performance" | "domaine";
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

const clean = (s: string) => s.normalize("NFKD").replace(/\p{M}/gu, "").trim().toLowerCase().replace(/[-_\s]+/g, " ");
const aliases = new Map<string, string>();
for (const group of [
  ["ml","machine learning","apprentissage automatique","تعلم الآلة"], ["nlp", "natural language processing", "traitement automatique du langage", "taln"],
  ["rag", "retrieval augmented generation"], ["react", "react.js", "reactjs"],
  ["next.js", "nextjs", "next js"], ["node.js", "nodejs", "node js"],
  ["ros2", "ros 2"], ["power bi", "powerbi"], ["spark", "apache spark"],
  ["azure", "microsoft azure"], ["fastapi", "fast api"],
  ["montage vidéo", "montage", "video editing", "مونتاج", "مونتاج فيديو", "montage reels"],
  ["tournage", "film", "filming", "تصوير", "captation"],
  ["développement web", "web", "تطوير الويب", "site web"],
  ["tableur", "excel", "google sheets", "spreadsheet", "إكسل"],
  ["analyse de données", "data analysis", "تحليل البيانات", "data"],
]) for (const alias of group) aliases.set(clean(alias), group[0]);

export const canonical = (id: string) => aliases.get(clean(id)) ?? clean(id);
const skillSet = (ids: string[]) => new Set(ids.map(canonical));
export const affinityFromCosine = (cos: number) => Math.max(0, Math.min(1, cos));
const round1 = (n: number) => Math.round(n * 10) / 10;

export function relevance(student: StudentForMatch, mission: MissionForMatch,
  opts: { cosine?: number | null; today?: string } = {}): Relevance {
  const excluded = (why: string): Relevance => ({ excluded: true, score: 0, common: [], missing: [], parts: [], why });
  const local = !!student.city?.trim() && !!mission.city && clean(student.city) === clean(mission.city);
  const days = student.availability_days;
  const short = days != null && days < mission.duration_days;
  const endsEarly = !!(student.available_until && mission.deadline && student.available_until < mission.deadline);
  if (student.available === false) return excluded("Profil indisponible");
  if (mission.deadline && mission.deadline < (opts.today ?? new Date().toISOString().slice(0, 10))) return excluded("Échéance dépassée");
  if (mission.onsite && student.city && mission.city && !local && student.travel === false) return excluded("Déplacement impossible");
  if (mission.firm_deadline && (short || endsEarly)) return excluded("Échéance incompatible");

  // Importance 1 is optional. Required skills take precedence over duplicate aliases.
  const needs = new Map<string, MissionSkill>();
  for (const skill of mission.mission_skills) {
    const k = canonical(skill.skill_id);
    if ((needs.get(k)?.importance ?? -1) < skill.importance) needs.set(k, skill);
  }
  const entries = [...needs.entries()];
  const weight = (s: MissionSkill) => s.importance === 1 ? 0.4 : 1;
  const total = entries.reduce((n, [, s]) => n + weight(s), 0);
  const coverage = (keys: Set<string>) => total ?
    entries.reduce((n, [k, s]) => n + (keys.has(k) ? weight(s) : 0), 0) / total : 0;
  const skills = skillSet(Object.keys(student.skills));
  const common = entries.filter(([k]) => skills.has(k)).map(([,s]) => s.skill_id);
  const missing = entries.filter(([k]) => !skills.has(k)).map(([,s]) => s.skill_id);
  let best = 0, project = "";
  for (const p of student.portfolio ?? []) {
    if (!p.contribution.trim()) continue;
    const fraction = coverage(skillSet(p.skills));
    if (fraction > best) { best = fraction; project = p.title; }
  }
  const available = days != null && !short && !endsEarly;
  const preferred = (student.preferences ?? []).some(id => needs.has(canonical(id)));
  const terms: [MatchPart["key"], string, number, number][] = [
    ["competences", "Compétences", 45, coverage(skills)],
    ["portfolio", "Meilleur projet", 25, best],
    ["disponibilite", "Disponibilité", 20, Number(available)],
    ["localite", "Ville ou préférence", 5, Number(local || preferred)],
  ];
  if (typeof opts.cosine === "number" && Number.isFinite(opts.cosine))
    terms.push(["affinite", "Similarité IA", 5, affinityFromCosine(opts.cosine)]);
  const denominator = terms.reduce((n, [, , w]) => n + w, 0);
  const parts = terms.map(([key, label, w, v]) => ({
    key, label, max: round1(100*w/denominator), points: round1(100*w*v/denominator),
  }));
  const score = round1(100 * terms.reduce((n, [, , w, v]) => n + w*v, 0) / denominator);
  const why = [
    `${common.length} compétence${common.length > 1 ? "s" : ""} en commun`,
    project && "Projet pertinent : " + project,
    days == null ? "disponibilité à préciser" : available ? "durée compatible" : "durée incompatible",
    local ? "même ville" : preferred && "préférence commune",
    denominator === 100 ? "similarité IA incluse" : "calcul par règles",
  ].filter(Boolean).join(" · ");
  return { excluded: false, score, common, missing, parts, why };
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
      return { skill, gain: round1(r.score - base.score) };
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
  if (!a.length || a.length !== b.length) return NaN;
  let dot = 0, na = 0, nb = 0;
  for (let i = 0; i < Math.min(a.length, b.length); i++) {
    dot += a[i] * b[i];
    na += a[i] * a[i];
    nb += b[i] * b[i];
  }
  return na && nb ? dot / Math.sqrt(na * nb) : NaN;
}

/** pgvector renvoie les vecteurs sous forme de texte « [0.1,0.2,…] ». */
export function parseVector(v: unknown): number[] | null {
  if (typeof v === "string") {
    try { v = JSON.parse(v); } catch { return null; }
  }
  return Array.isArray(v) && v.length > 0 && v.every(Number.isFinite) && v.some(n => n !== 0) ? v : null;
}
