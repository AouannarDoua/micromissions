import { Resend } from "resend";
import { env } from "@/lib/env";
import { createServiceClient } from "@/lib/supabase/server";

/**
 * Notifie un utilisateur : notification interne + e-mail (Resend).
 * Sans RESEND_API_KEY, l'e-mail est seulement journalisé dans la console.
 */
export async function notify(userId: string, subject: string, link = "") {
  const db = createServiceClient();
  await db.from("notifications").insert({ user_id: userId, subject, link });
  const { data: profile } = await db.from("profiles").select("email, full_name").eq("id", userId).single();
  if (!profile?.email) return;

  const key = env.resendKey();
  if (!key) {
    console.info(`[email simulé] → ${profile.email} : ${subject}`);
    return;
  }
  try {
    const url = link ? `${env.siteUrl()}${link}` : env.siteUrl();
    await new Resend(key).emails.send({
      from: env.emailFrom(),
      to: profile.email,
      subject: `MicroMissions · ${subject}`,
      html: `<p>Bonjour ${escapeHtml(profile.full_name || "")},</p><p>${escapeHtml(subject)}</p><p><a href="${url}">Ouvrir MicroMissions</a></p>`,
    });
  } catch (e) {
    console.error("Envoi d'e-mail impossible", e);
  }
}

function escapeHtml(s: string) {
  return s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
}
