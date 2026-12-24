export type Role = "etudiant" | "entreprise" | "admin";
export type Level = "debutant" | "confirme" | "expert";
export type MissionStatus = "brouillon" | "publiee" | "en_cours" | "livree" | "validee" | "annulee" | "en_litige";
export type ApplicationStatus = "envoyee" | "acceptee" | "refusee";

export const LEVELS: Level[] = ["debutant", "confirme", "expert"];
export const LEVEL_LABEL: Record<Level, string> = { debutant: "Débutant", confirme: "Confirmé", expert: "Expert" };

export const STATUS_LABEL: Record<MissionStatus | ApplicationStatus, string> = {
  brouillon: "Brouillon",
  publiee: "Publiée",
  en_cours: "En cours",
  livree: "Livrée",
  validee: "Validée",
  annulee: "Annulée",
  en_litige: "En litige",
  envoyee: "Envoyée",
  acceptee: "Acceptée",
  refusee: "Refusée",
};

export interface Skill {
  id: string;
  name: string;
  category: string;
}

export interface MissionSkill {
  skill_id: string;
  importance: number;
}

export interface Mission {
  cover_url?: string | null;
  image_url?: string | null;
  embedding?: unknown;
  id: string;
  company_id: string;
  mission_type: string;
  title: string;
  summary: string;
  description: string;
  deliverables: string[];
  stack: string[];
  duration_days: number;
  level: Level;
  price_min: number;
  price_max: number;
  agreed_price: number | null;
  status: MissionStatus;
  assignee_id: string | null;
  revisions: number;
  delivered_at: string | null;
  created_at: string;
  mission_skills?: MissionSkill[];
}

/** Niveau dérivé du score (seuils du cahier des charges : 40 et 75). */
export function levelOf(score: number): Level {
  return score >= 75 ? "expert" : score >= 40 ? "confirme" : "debutant";
}

export function mad(n: number | null | undefined): string {
  return `${Math.round(n ?? 0).toLocaleString("fr-FR")} MAD`;
}
