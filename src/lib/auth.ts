import { cache } from "react";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import type { Role } from "@/lib/types";

export interface Session {
  id: string;
  email: string;
  role: Role;
  full_name: string;
}

// Deduplicate layout and page reads within one React server request.
export const getSession = cache(async function getSession(): Promise<Session | null> {
  const supabase = await createClient();
  const { data } = await supabase.auth.getUser();
  if (!data.user) return null;
  const { data: profile, error } = await supabase.from("profiles").select("role, full_name").eq("id", data.user.id).single();
  if (!profile) {
    console.error("Profil introuvable pour", data.user.email, error?.message ?? "(aucune ligne dans profiles)");
    return null;
  }
  return { id: data.user.id, email: data.user.email ?? "", role: profile.role as Role, full_name: profile.full_name };
});

/** Exige un utilisateur connecté avec l'un des rôles donnés, sinon redirige. */
export async function requireRole(...roles: Role[]): Promise<Session> {
  const s = await getSession();
  if (!s) redirect("/login");
  if (roles.length && !roles.includes(s.role)) redirect(homeFor(s.role));
  return s;
}

export function homeFor(role: Role) {
  return role === "entreprise" ? "/entreprise" : role === "admin" ? "/admin" : "/etudiant";
}
