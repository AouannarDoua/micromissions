import type { MissionStatus, Role } from "./types";

type Actor = Role | "owner" | "assignee";

/** Machine à états d'une mission : qui peut faire passer d'un statut à l'autre. */
export const TRANSITIONS: Record<MissionStatus, Partial<Record<MissionStatus, Actor[]>>> = {
  brouillon: { publiee: ["owner"], annulee: ["owner"] },
  publiee: { en_cours: ["owner"], annulee: ["owner", "admin"] },
  en_cours: { livree: ["assignee", "owner"], en_litige: ["owner", "assignee"] },
  livree: { validee: ["owner", "admin"], en_cours: ["owner"], en_litige: ["owner", "assignee"] },
  en_litige: { validee: ["admin"], annulee: ["admin"] },
  validee: {},
  annulee: {},
};

export function canTransition(from: MissionStatus, to: MissionStatus, actors: Actor[]): boolean {
  const allowed = TRANSITIONS[from]?.[to];
  return Boolean(allowed && allowed.some((a) => actors.includes(a)));
}

export const MAX_REVISIONS = 1;
