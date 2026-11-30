import { createServiceClient } from "@/lib/supabase/server";
import { canTransition } from "@/lib/workflow";
import type { Mission, MissionStatus, Role } from "@/lib/types";

/** Charge une mission (clé service) pour vérifier les droits avant une action. */
export async function loadMission(id: string): Promise<Mission> {
  const db = createServiceClient();
  const { data, error } = await db.from("missions").select("*").eq("id", id).single();
  if (error || !data) throw new Error("Mission introuvable");
  return data as Mission;
}

/**
 * Seul point d'entrée pour changer le statut d'une mission :
 * vérifie la transition et le rôle, applique les champs, écrit l'AuditLog.
 */
export async function changeStatus(
  mission: Mission,
  to: MissionStatus,
  actor: { id: string; role: Role },
  patch: Record<string, unknown> = {},
) {
  const actors: ("owner" | "assignee" | Role)[] = [actor.role];
  if (mission.company_id === actor.id) actors.push("owner");
  if (mission.assignee_id === actor.id) actors.push("assignee");
  if (!canTransition(mission.status, to, actors)) {
    throw new Error(`Action impossible : la mission est « ${mission.status} ».`);
  }
  const db = createServiceClient();
  const { error } = await db
    .from("missions")
    .update({ status: to, ...patch })
    .eq("id", mission.id)
    .eq("status", mission.status); // verrou optimiste
  if (error) throw new Error(error.message);
  await db.from("audit_log").insert({ actor_id: actor.id, mission_id: mission.id, action: "status", from_status: mission.status, to_status: to });
}

export async function getCommissionPercent(): Promise<number> {
  const db = createServiceClient();
  const { data } = await db.from("settings").select("value").eq("key", "commission_percent").single();
  const v = Number(data?.value);
  return Number.isFinite(v) && v >= 0 && v <= 50 ? v : 15;
}
