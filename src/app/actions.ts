"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { after } from "next/server";
import { z } from "zod";
import { createClient, createServiceClient } from "@/lib/supabase/server";
import { getSession, homeFor, requireRole, type Session } from "@/lib/auth";
import { env } from "@/lib/env";
import { notify } from "@/lib/email";
import { changeStatus, getCommissionPercent, loadMission } from "@/lib/missions";
import { agreedPrice, commissionOf, paymentProvider } from "@/lib/payment";
import { relevance } from "@/lib/hybrid";
import { matchContext } from "@/lib/match-context";
import { nextScore, parseVector, cosine } from "@/lib/recommendation";
import { readTerms, termsSchema, withTerms } from "@/lib/mission-terms";
import { LEVELS, type Level } from "@/lib/types";
import { extractCv } from "@/lib/ai/cv";
import { generateReel } from "@/lib/ai/reel";
import { generateScene } from "@/lib/ai/scene";
import { voiceScene } from "@/lib/ai/voice";
import { mockupSpecSchema } from "@/lib/ai/mockup";
import { refreshMissionEmbedding, refreshStudentEmbedding } from "@/lib/ai/embeddings";
import { gradeAnswer, manualChallengeSchema, MAX_PER_MISSION, type ChallengeOutcome, type ChallengeQuestion } from "@/lib/challenges";
import { addManualChallenge, buildOutcome, createMissionChallenges, findTalents, recomputeScores, type AttemptRow, type ChallengeRow } from "@/lib/challenge-store";

/* ---------- utilitaires ---------- */
function str(fd: FormData, key: string, max = 2000) {
  return String(fd.get(key) ?? "").trim().slice(0, max);
}
function back(fd: FormData, fallback: string) {
  const b = str(fd, "back", 200);
  return b.startsWith("/") ? b : fallback;
}
function fail(path: string, message: string): never {
  const sep = path.includes("?") ? "&" : "?";
  redirect(`${path}${sep}error=${encodeURIComponent(message)}`);
}
function ok(path: string, message: string): never {
  const sep = path.includes("?") ? "&" : "?";
  redirect(`${path}${sep}ok=${encodeURIComponent(message)}`);
}
async function guard<T>(path: string, fn: () => Promise<T>): Promise<T> {
  try {
    return await fn();
  } catch (e) {
    if (e && typeof e === "object" && "digest" in e) throw e; // redirect() de Next.js
    fail(path, e instanceof Error ? e.message : "Erreur inattendue");
  }
}

/* ---------- Authentification ---------- */
export async function signIn(fd: FormData) {
  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithPassword({ email: str(fd, "email", 200), password: str(fd, "password", 200) });
  if (error) fail("/login", "E-mail ou mot de passe incorrect, ou e-mail non confirmé.");
  const s = await getSession();
  const next = str(fd, "next", 200);
  redirect(next.startsWith("/") ? next : homeFor(s?.role ?? "etudiant"));
}

export async function signUp(fd: FormData) {
  const role = str(fd, "role") === "entreprise" ? "entreprise" : "etudiant";
  if (fd.get("consent") !== "on") fail("/signup", "Merci d'accepter le traitement de vos données (loi 09-08).");
  const password = str(fd, "password", 200);
  if (password.length < 8) fail("/signup", "Le mot de passe doit contenir au moins 8 caractères.");
  const supabase = await createClient();
  const { error } = await supabase.auth.signUp({
    email: str(fd, "email", 200),
    password,
    options: {
      emailRedirectTo: `${env.siteUrl()}/auth/callback`,
      data: { role, full_name: str(fd, "full_name", 120), company_name: str(fd, "company_name", 120) },
    },
  });
  if (error) fail("/signup", error.message);
  ok("/login", "Compte créé. Confirmez votre e-mail puis connectez-vous.");
}

export async function signOut() {
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect("/");
}

/* ---------- Profils ---------- */
export async function saveStudentProfile(fd: FormData) {
  const s = await requireRole("etudiant");
  const db = createServiceClient();
  await guard("/profil", async () => {
    await db.from("profiles").update({ full_name: str(fd, "full_name", 120), city: str(fd, "city", 80) }).eq("id", s.id);
    await db
      .from("student_profiles")
      .update({
        filiere: str(fd, "filiere", 120),
        etablissement: str(fd, "etablissement", 120),
        bio: str(fd, "bio", 1000),
        portfolio_url: str(fd, "portfolio_url", 300),
        availability_days: Math.min(60, Math.max(1, Number(fd.get("availability_days")) || 10)),
      })
      .eq("user_id", s.id);
    const rows: { student_id: string; skill_id: string; level: Level }[] = [];
    for (const [k, v] of fd.entries()) {
      if (k.startsWith("skill:") && LEVELS.includes(v as Level)) rows.push({ student_id: s.id, skill_id: k.slice(6), level: v as Level });
    }
    await db.from("student_skills").delete().eq("student_id", s.id);
    if (rows.length) await db.from("student_skills").insert(rows);
  });
  after(() => refreshStudentEmbedding(s.id));
  revalidatePath("/etudiant");
  ok("/profil", "Profil enregistré.");
}

export async function saveCompanyProfile(fd: FormData) {
  const s = await requireRole("entreprise");
  const db = createServiceClient();
  await guard("/profil", async () => {
    await db.from("profiles").update({ full_name: str(fd, "full_name", 120), city: str(fd, "city", 80) }).eq("id", s.id);
    // « verified » n'est jamais modifiable ici : seul l'admin le change.
    await db
      .from("company_profiles")
      .update({ name: str(fd, "name", 120), sector: str(fd, "sector", 120), size: str(fd, "size", 60), ice: str(fd, "ice", 40), description: str(fd, "description", 1000) })
      .eq("user_id", s.id);
  });
  revalidatePath("/entreprise");
  ok("/profil", "Profil enregistré.");
}

/* ---------- Missions (entreprise) ---------- */
const publishSchema = z.object({
  terms: termsSchema,
  cover: z.string().url().max(2048).regex(/^https:\/\//i).optional(),
  missionType: z.string().min(1),
  title: z.string().trim().min(3).max(120),
  summary: z.string().trim().max(300),
  description: z.string().trim().max(2000),
  deliverables: z.array(z.string().trim().min(1).max(200)).min(1).max(8),
  stack: z.array(z.string().trim().max(40)).max(6),
  skills: z.array(z.object({ slug: z.string(), importance: z.number().int().min(1).max(3) })).min(1).max(8),
  durationDays: z.number().int().min(1).max(60),
  level: z.enum(["debutant", "confirme", "expert"]),
  mockup: mockupSpecSchema.nullable().optional(),
});

export async function publishMission(input: unknown): Promise<{ ok: boolean; error?: string }> {
  const s = await getSession();
  if (!s || s.role !== "entreprise") return { ok: false, error: "Réservé aux comptes entreprise." };
  const parsed = publishSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Fiche incomplète : vérifiez le titre, les livrables et les compétences." };
  const d = parsed.data;
  const db = createServiceClient();

  // Vérifier le budget saisi contre la grille interne avant toute publication.
  const { data: grid } = await db.from("price_grid").select("price_min, price_max").eq("mission_type", d.missionType).eq("level", d.level).single();
  if (!grid) return { ok: false, error: "Type de mission inconnu." };
  const { data: known } = await db.from("skills").select("id").in("id", d.skills.map((x) => x.slug));
  const knownIds = new Set((known ?? []).map((k) => k.id));
  const skills = d.skills.filter((x) => knownIds.has(x.slug));
  if (!skills.length) return { ok: false, error: "Ajoutez au moins une compétence de la liste." };

  const t=d.terms;
  if (!t.deadline || !t.hours || !t.city || t.revision===null || !t.budget || !d.description.trim())
    return {ok:false,error:"Complétez l’objectif, le budget, le lieu, la charge, la révision et l’échéance."};
  if (t.deadline < new Date().toLocaleDateString("sv-SE",{timeZone:"Africa/Casablanca"}))
    return {ok:false,error:"L’échéance est déjà passée."};
  if(t.budget<grid.price_min || t.budget>grid.price_max)
    return {ok:false,error:"Le budget doit respecter la fourchette de la grille."};
  if(!skills.some(k=>k.importance>=2)) return {ok:false,error:"Ajoutez une compétence requise."};
  const row = {
    company_id: s.id,
      mission_type: d.missionType,
      title: d.title,
      ...(d.cover ? {cover_url:d.cover} : {}),
      summary: d.summary,
      description: withTerms(d.description,t),
      deliverables: d.deliverables,
      stack: d.stack,
      duration_days: d.durationDays,
      level: d.level,
      price_min: t.budget,
      price_max: t.budget,
      status: "publiee" as const,
  };
  let { data: mission, error } = await db
    .from("missions")
    .insert(d.mockup ? ({ ...row, mockup: d.mockup } as typeof row) : row)
    .select("id")
    .single();
  // Migration 0004 pas encore appliquée : on publie sans la maquette plutôt que d'échouer.
  if (error && d.mockup && /mockup/i.test(error.message)) {
    console.error("Colonne missions.mockup absente : appliquez supabase/migrations/0004_maquette_scene.sql");
    ({ data: mission, error } = await db.from("missions").insert(row).select("id").single());
  }
  if (error || !mission) return { ok: false, error: error?.message ?? "Publication impossible." };
  await db.from("mission_skills").insert(skills.map((x) => ({ mission_id: mission.id, skill_id: x.slug, importance: x.importance })));
  await db.from("audit_log").insert({ actor_id: s.id, mission_id: mission.id, action: "publish", to_status: "publiee" });

  // Script du Reel généré après la réponse : la publication reste instantanée.
  const { data: company } = await db.from("company_profiles").select("name").eq("user_id", s.id).single();
  const missionId = mission.id;
  after(async () => {
    try {
      const source = {
        title: d.title,
        summary: d.summary,
        deliverables: d.deliverables,
        duration_days: d.durationDays,
        price_min: row.price_min,
        price_max: row.price_max,
        level: d.level,
        company: company?.name || s.full_name || "Une PME",
      };
      // generateScene ne transmet aucun montant au modèle : le prix affiché vient de la grille.
      const [reel, scene] = await Promise.all([generateReel(source), generateScene(source)]);
      const sdb = createServiceClient();
      await sdb.from("missions").update({ reel }).eq("id", missionId).is("reel", null);
      const { error: sceneError } = await sdb.from("missions").update({ scene }).eq("id", missionId).is("scene", null);
      if (sceneError) console.error("Scène non enregistrée (migration 0004 appliquée ?) : la scène de secours sera affichée", sceneError.message);
      await refreshMissionEmbedding(missionId);
      // Voix Gemini TTS, après l'enregistrement du script : la scène s'affiche déjà (voix du navigateur)
      // pendant la synthèse. Un plan sans audio garde la voix du navigateur.
      if (!sceneError) {
        const voiced = await voiceScene(scene, missionId, sdb);
        if (voiced.shots.some((x) => x.audio)) {
          const { error: audioError } = await sdb.from("missions").update({ scene: voiced }).eq("id", missionId);
          if (audioError) console.error("Audio de la scène non enregistré", audioError.message);
        }
      }
    } catch (e) {
      console.error("Reel non généré (le script de secours sera affiché)", e);
    }
  });
  // Mini-défis tirés de la mission : brouillons que l'entreprise relit avant leur mise en ligne.
  after(async () => {
    try {
      const n = await createMissionChallenges(missionId);
      if (n) await notify(s.id, `${n} mini-défi(s) à relire pour « ${d.title} »`, `/entreprise#m-${missionId}`);
    } catch (e) {
      console.error("Défis de la mission non générés", e);
    }
  });
  revalidatePath("/entreprise");
  revalidatePath("/etudiant");
  return { ok: true };
}

export async function closeMission(fd: FormData) {
  const s = await requireRole("entreprise", "admin");
  const path = back(fd, "/entreprise");
  await guard(path, async () => {
    const m = await loadMission(str(fd, "missionId", 64));
    await changeStatus(m, "annulee", s);
  });
  revalidatePath(path);
  ok(path, "Mission clôturée.");
}

/* ---------- Candidatures ---------- */
export async function applyToMission(fd: FormData) {
  const s = await requireRole("etudiant");
  const path = back(fd, "/etudiant");
  const message = str(fd, "message", 1000);
  if (message.length < 10) fail(path, "Écrivez un court message (au moins 10 caractères).");
  await guard(path, async () => {
    const m = await loadMission(str(fd, "missionId", 64));
    if (m.status !== "publiee") throw new Error("Cette mission n'accepte plus de candidatures.");
    const db = createServiceClient();
    const [{ data: sp }, { data: ss }, { data: ms }] = await Promise.all([
      db.from("student_profiles").select("score, availability_days, embedding").eq("user_id", s.id).single(),
      db.from("student_skills").select("skill_id, level").eq("student_id", s.id),
      db.from("mission_skills").select("skill_id, importance").eq("mission_id", m.id),
    ]);
    if (!sp || !ss || !ms) throw new Error("Données de matching indisponibles.");
    const context = await matchContext(await createClient(), [s.id, m.company_id]);
    const sv = parseVector(sp.embedding);
    const mv = parseVector(m.embedding);
    const r = relevance(
      { ...context(s.id), score: sp.score, availability_days: sp.availability_days, skills: Object.fromEntries((ss ?? []).map((x) => [x.skill_id, x.level])) },
      { ...readTerms(m.description,context(m.company_id).city), level: m.level, duration_days: m.duration_days, mission_skills: ms },
      { cosine: sv && mv ? cosine(sv, mv) : null },
    );
    if (r.excluded) throw new Error(r.why);
    const { error } = await db.from("applications").insert({ mission_id: m.id, student_id: s.id, message, score: Math.round(r.score), why: r.why });
    if (error) throw new Error(error.code === "23505" ? "Vous avez déjà postulé à cette mission." : error.message);
    await notify(m.company_id, `Nouvelle candidature de ${s.full_name || "un étudiant"} pour « ${m.title} »`, `/entreprise#m-${m.id}`);
  });
  revalidatePath(path);
  ok(path, "Candidature envoyée.");
}

export async function acceptApplication(fd: FormData) {
  const s = await requireRole("entreprise");
  const path = back(fd, "/entreprise");
  await guard(path, async () => {
    const db = createServiceClient();
    const { data: app } = await db.from("applications").select("*").eq("id", str(fd, "applicationId", 64)).single();
    if (!app) throw new Error("Candidature introuvable.");
    const m = await loadMission(app.mission_id);
    if (m.company_id !== s.id) throw new Error("Cette mission ne vous appartient pas.");
    const price = agreedPrice(m.price_min, m.price_max);
    const commission = commissionOf(price, await getCommissionPercent());
    await changeStatus(m, "en_cours", s, { assignee_id: app.student_id, agreed_price: price });
    await db.from("applications").update({ status: "refusee" }).eq("mission_id", m.id).neq("id", app.id).eq("status", "envoyee");
    await db.from("applications").update({ status: "acceptee" }).eq("id", app.id);
    await paymentProvider().deposit(m.id, price, commission);
    await notify(app.student_id, `Votre candidature « ${m.title} » est acceptée`, `/etudiant#m-${m.id}`);
  });
  revalidatePath(path);
  ok(path, "Candidat accepté. Dépôt simulé en séquestre.");
}

export async function rejectApplication(fd: FormData) {
  const s = await requireRole("entreprise");
  const path = back(fd, "/entreprise");
  await guard(path, async () => {
    const db = createServiceClient();
    const { data: app } = await db.from("applications").select("*").eq("id", str(fd, "applicationId", 64)).single();
    if (!app || app.status !== "envoyee") throw new Error("Candidature introuvable ou déjà traitée.");
    const m = await loadMission(app.mission_id);
    if (m.company_id !== s.id) throw new Error("Cette mission ne vous appartient pas.");
    await db.from("applications").update({ status: "refusee" }).eq("id", app.id);
    await notify(app.student_id, `Réponse à votre candidature pour « ${m.title} »`, `/etudiant#m-${m.id}`);
  });
  revalidatePath(path);
  ok(path, "Candidature refusée.");
}

/** Une PME invite un talent à candidater sur l'une de ses missions publiées. */
export async function inviteStudent(fd: FormData) {
  const s = await requireRole("entreprise");
  const path = back(fd, "/entreprise");
  await guard(path, async () => {
    const studentId = z.string().uuid().safeParse(str(fd, "studentId", 64));
    const missionId = z.string().uuid().safeParse(str(fd, "missionId", 64));
    if (!studentId.success) throw new Error("Étudiant introuvable.");
    if (!missionId.success) throw new Error("Choisissez une de vos missions publiées.");
    // Rôle et propriété vérifiés avant tout usage du client « service ».
    const m = await loadMission(missionId.data);
    if (m.company_id !== s.id) throw new Error("Cette mission ne vous appartient pas.");
    if (m.status !== "publiee") throw new Error("Seule une mission publiée peut recevoir des candidatures.");
    const db = createServiceClient();
    const { data: student } = await db.from("profiles").select("id, role").eq("id", studentId.data).single();
    if (!student || student.role !== "etudiant") throw new Error("Étudiant introuvable.");
    const link = `/missions/${m.id}`;
    const { count } = await db
      .from("notifications")
      .select("id", { count: "exact", head: true })
      .eq("user_id", student.id)
      .eq("link", link)
      .like("subject", "Invitation%");
    if (count) throw new Error("Cet étudiant a déjà été invité à cette mission.");
    await notify(student.id, `Invitation à la mission « ${m.title} »`, link);
  });
  revalidatePath("/entreprise");
  ok(path, "Invitation envoyée.");
}

/* ---------- Livraison, révision, validation ---------- */
export async function deliverMission(fd: FormData) {
  const s = await requireRole("etudiant");
  const path = back(fd, "/etudiant");
  const link = str(fd, "link", 500);
  if (!/^https?:\/\//i.test(link)) fail(path, "Collez un lien valide (https://…) vers votre livraison.");
  await guard(path, async () => {
    const m = await loadMission(str(fd, "missionId", 64));
    await changeStatus(m, "livree", s, { delivered_at: new Date().toISOString() });
    await createServiceClient().from("deliveries").insert({ mission_id: m.id, link, note: str(fd, "note", 1000) });
    await notify(m.company_id, `Livraison déposée pour « ${m.title} »`, `/entreprise#m-${m.id}`);
  });
  revalidatePath(path);
  ok(path, "Livraison déposée.");
}

export async function requestRevision(fd: FormData) {
  const s = await requireRole("entreprise");
  const path = back(fd, "/entreprise");
  await guard(path, async () => {
    const m = await loadMission(str(fd, "missionId", 64));
    if (m.revisions >= readTerms(m.description).revision) throw new Error("Aucune révision disponible.");
    await changeStatus(m, "en_cours", s, { revisions: m.revisions + 1 });
    if (m.assignee_id) await notify(m.assignee_id, `Révision demandée sur « ${m.title} »`, `/etudiant#m-${m.id}`);
  });
  revalidatePath(path);
  ok(path, "Révision demandée.");
}

async function finalizeValidation(missionId: string, actor: Session) {
  const m = await loadMission(missionId);
  if (!m.assignee_id || !m.agreed_price) throw new Error("Mission sans étudiant assigné.");
  await changeStatus(m, "validee", actor);
  await paymentProvider().release(m.id, m.agreed_price, commissionOf(m.agreed_price, await getCommissionPercent()));
  const db = createServiceClient();
  const { data: sp } = await db.from("student_profiles").select("missions_done, on_time").eq("user_id", m.assignee_id).single();
  const done = (sp?.missions_done ?? 0) + 1;
  const onTime = (sp?.on_time ?? 0) + (m.revisions === 0 ? 1 : 0);
  await db.from("student_profiles").update({ missions_done: done, on_time: onTime }).eq("user_id", m.assignee_id);
  const badges = ["premiere-mission", ...(done >= 5 ? ["cinq-missions"] : []), ...(onTime === done ? ["a-l-heure"] : [])];
  await db.from("student_badges").upsert(badges.map((b) => ({ student_id: m.assignee_id, badge: b })), { ignoreDuplicates: true });
  await notify(m.assignee_id, `Mission validée : ${m.agreed_price} MAD libérés (simulation)`, `/etudiant#m-${m.id}`);
}

export async function validateDelivery(fd: FormData) {
  const s = await requireRole("entreprise");
  const path = back(fd, "/entreprise");
  await guard(path, () => finalizeValidation(str(fd, "missionId", 64), s));
  revalidatePath(path);
  ok(path, "Livraison validée, montant libéré (simulation). Pensez à évaluer l'étudiant.");
}

export async function openDispute(fd: FormData) {
  const s = await requireRole("entreprise", "etudiant");
  const path = back(fd, "/");
  await guard(path, async () => {
    const m = await loadMission(str(fd, "missionId", 64));
    await changeStatus(m, "en_litige", s);
    const db = createServiceClient();
    const { data: admins } = await db.from("profiles").select("id").eq("role", "admin");
    for (const a of admins ?? []) await notify(a.id, `Litige ouvert sur « ${m.title} »`, "/admin#litiges");
  });
  revalidatePath(path);
  ok(path, "Litige ouvert : l'administrateur va arbitrer.");
}

export async function resolveDispute(fd: FormData) {
  const s = await requireRole("admin");
  await guard("/admin", async () => {
    const id = str(fd, "missionId", 64);
    if (str(fd, "decision") === "valider") return finalizeValidation(id, s);
    const m = await loadMission(id);
    await changeStatus(m, "annulee", s);
    const price = m.agreed_price ?? 0;
    await paymentProvider().refund(m.id, price + commissionOf(price, await getCommissionPercent()));
    await notify(m.company_id, `Mission « ${m.title} » annulée et remboursée (simulation)`, `/entreprise#m-${m.id}`);
    if (m.assignee_id) await notify(m.assignee_id, `Litige tranché : mission « ${m.title} » annulée`, `/etudiant#m-${m.id}`);
  });
  revalidatePath("/admin");
  ok("/admin", "Litige tranché.");
}

/* ---------- Évaluations ---------- */
export async function reviewMission(fd: FormData) {
  const s = await requireRole("entreprise", "etudiant");
  const path = back(fd, "/");
  const rating = Number(fd.get("rating"));
  if (!(rating >= 1 && rating <= 5)) fail(path, "Choisissez une note de 1 à 5.");
  await guard(path, async () => {
    const m = await loadMission(str(fd, "missionId", 64));
    if (m.status !== "validee" || !m.assignee_id) throw new Error("On évalue seulement une mission validée.");
    const isCompany = m.company_id === s.id;
    if (!isCompany && m.assignee_id !== s.id) throw new Error("Vous n'avez pas participé à cette mission.");
    const target = isCompany ? m.assignee_id : m.company_id;
    const db = createServiceClient();
    const { error } = await db.from("reviews").insert({ mission_id: m.id, author_id: s.id, target_id: target, rating, comment: str(fd, "comment", 1000) });
    if (error) throw new Error(error.code === "23505" ? "Vous avez déjà évalué cette mission." : error.message);
    if (isCompany) {
      const { data: sp } = await db.from("student_profiles").select("score").eq("user_id", target).single();
      await db.from("student_profiles").update({ score: nextScore(sp?.score ?? 0, rating, m.revisions === 0) }).eq("user_id", target);
    }
    await notify(target, `Nouvelle évaluation (${rating}/5) pour « ${m.title} »`, isCompany ? `/etudiant#m-${m.id}` : `/entreprise#m-${m.id}`);
  });
  revalidatePath(path);
  ok(path, "Merci, évaluation enregistrée.");
}

/* ---------- Messages liés à la mission ---------- */
export async function sendMessage(fd: FormData) {
  const s = await requireRole("entreprise", "etudiant", "admin");
  const id = str(fd, "missionId", 64);
  const path = `/missions/${id}`;
  const body = str(fd, "body", 2000);
  if (!body) fail(path, "Message vide.");
  await guard(path, async () => {
    const m = await loadMission(id);
    const party = m.company_id === s.id || m.assignee_id === s.id || s.role === "admin";
    if (!party) throw new Error("Seuls les participants peuvent écrire ici.");
    await createServiceClient().from("messages").insert({ mission_id: id, author_id: s.id, body });
    const other = m.company_id === s.id ? m.assignee_id : m.company_id;
    if (other) await notify(other, `Nouveau message sur « ${m.title} »`, path);
  });
  revalidatePath(path);
  redirect(path);
}

/* ---------- Administration ---------- */
export async function verifyCompany(fd: FormData) {
  await requireRole("admin");
  const id = str(fd, "companyId", 64);
  await createServiceClient().from("company_profiles").update({ verified: true }).eq("user_id", id);
  await notify(id, "Votre compte entreprise est vérifié", "/entreprise");
  revalidatePath("/admin");
  ok("/admin", "Entreprise vérifiée.");
}

export async function setCommission(fd: FormData) {
  await requireRole("admin");
  const v = Number(fd.get("percent"));
  if (!(v >= 10 && v <= 20)) fail("/admin", "La commission doit être comprise entre 10 et 20 %.");
  await createServiceClient().from("settings").upsert({ key: "commission_percent", value: v });
  revalidatePath("/admin");
  ok("/admin", `Commission réglée à ${v} %.`);
}

/* ---------- Notifications ---------- */
export async function markAllNotificationsRead() {
  const s = await requireRole("etudiant", "entreprise", "admin");
  await createServiceClient().from("notifications").update({ read: true }).eq("user_id", s.id).eq("read", false);
  revalidatePath("/", "layout");
}

export async function openNotification(fd: FormData) {
  const s = await requireRole("etudiant", "entreprise", "admin");
  const db = createServiceClient();
  const { data: n } = await db.from("notifications").select("link").eq("id", str(fd, "id", 64)).eq("user_id", s.id).single();
  await db.from("notifications").update({ read: true }).eq("id", str(fd, "id", 64)).eq("user_id", s.id);
  revalidatePath("/", "layout");
  const link = n?.link ?? "";
  redirect(link.startsWith("/") ? link : homeFor(s.role));
}

/* ---------- Import du CV (étudiant) ---------- */
export async function importCv(fd: FormData) {
  const s = await requireRole("etudiant");
  const file = fd.get("cv");
  if (!(file instanceof File) || file.size === 0) fail("/profil", "Choisissez votre CV au format PDF.");
  if (file.type !== "application/pdf") fail("/profil", "Le CV doit être un fichier PDF.");
  if (file.size > 5 * 1024 * 1024) fail("/profil", "Le CV dépasse 5 Mo.");
  const bytes = new Uint8Array(await file.arrayBuffer());

  const summary = await guard("/profil", async () => {
    const db = createServiceClient();
    const path = `${s.id}/cv.pdf`;
    const up = await db.storage.from("cvs").upload(path, bytes, { contentType: "application/pdf", upsert: true });
    if (up.error) throw new Error(`Stockage du CV impossible (${up.error.message}). Avez-vous exécuté la migration 0002 ?`);

    const { data: taxonomy } = await db.from("skills").select("id, name");
    const cv = await extractCv(bytes, taxonomy ?? []);
    const known = new Set((taxonomy ?? []).map((t) => t.id));

    const [{ data: prof }, { data: sp }, { data: existing }] = await Promise.all([
      db.from("profiles").select("full_name, city").eq("id", s.id).single(),
      db.from("student_profiles").select("filiere, etablissement, bio, portfolio_url").eq("user_id", s.id).single(),
      db.from("student_skills").select("skill_id").eq("student_id", s.id),
    ]);
    // On complète seulement les champs vides : ce que l'étudiant a écrit n'est jamais écrasé.
    const fill = (current: string | null | undefined, extracted: string) => (current && current.trim() ? current : extracted.trim());
    await db.from("profiles").update({ full_name: fill(prof?.full_name, cv.full_name), city: fill(prof?.city, cv.city) }).eq("id", s.id);
    await db
      .from("student_profiles")
      .update({
        filiere: fill(sp?.filiere, cv.filiere),
        etablissement: fill(sp?.etablissement, cv.etablissement),
        bio: fill(sp?.bio, cv.bio),
        portfolio_url: fill(sp?.portfolio_url, /^https?:\/\//.test(cv.portfolio_url) ? cv.portfolio_url : ""),
        cv_path: path,
        cv_imported_at: new Date().toISOString(),
      })
      .eq("user_id", s.id);

    // Rapprochement tolérant : identifiant ou nom, sans accents ni ponctuation, plus quelques synonymes.
    const norm = (x: string) => x.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]/g, "");
    const lookup = new Map<string, string>();
    for (const t of taxonomy ?? []) {
      lookup.set(norm(t.id), t.id);
      lookup.set(norm(t.name), t.id);
    }
    const SYNONYMS: Record<string, string> = {
      html: "html-css", css: "html-css", js: "javascript", ts: "typescript", node: "nodejs", next: "nextjs", ml: "machine-learning",
      dl: "deep-learning", llm: "llm-rag", rag: "llm-rag", pandas: "data-analysis", fastapi: "api-backend", flask: "api-backend",
      laravel: "php-laravel", php: "php-laravel", pytorch: "deep-learning", tensorflow: "deep-learning", opencv: "computer-vision",
      postgresql: "sql", mysql: "sql", powerbi: "power-bi", ux: "ui-design", ui: "ui-design",
      langchain: "llm-rag", langgraph: "llm-rag", embeddings: "llm-rag", nlp: "llm-rag", promptengineering: "llm-rag", agentsia: "llm-rag",
      aiagents: "llm-rag", iagenerative: "llm-rag", generativeai: "llm-rag", scikitlearn: "machine-learning", sklearn: "machine-learning",
      xgboost: "machine-learning", keras: "deep-learning", cnn: "deep-learning", yolo: "computer-vision", ocr: "computer-vision",
      numpy: "data-analysis", streamlit: "api-backend", restapi: "api-backend", apisrest: "api-backend", githubactions: "docker",
    };
    const resolve = (raw: string) => lookup.get(norm(raw)) ?? (known.has(SYNONYMS[norm(raw)]) ? SYNONYMS[norm(raw)] : undefined);

    const have = new Set((existing ?? []).map((x) => x.skill_id));
    const seen = new Set<string>();
    const rows: { student_id: string; skill_id: string; level: Level }[] = [];
    let already = 0;
    const outside = [...cv.other_skills];
    for (const k of cv.skills) {
      const id = resolve(k.slug);
      if (!id) { outside.push(k.slug); continue; }
      if (seen.has(id)) continue;
      seen.add(id);
      if (have.has(id)) { already++; continue; }
      rows.push({ student_id: s.id, skill_id: id, level: k.level });
    }
    // Les compétences « hors taxonomie » qui ont un synonyme connu sont aussi ajoutées.
    for (const o of cv.other_skills) {
      const id = resolve(o);
      if (id && !seen.has(id)) {
        seen.add(id);
        if (have.has(id)) already++;
        else rows.push({ student_id: s.id, skill_id: id, level: "debutant" });
      }
    }
    if (rows.length) await db.from("student_skills").insert(rows);
    after(() => refreshStudentEmbedding(s.id));
    return { added: rows.length, already, outside: [...new Set(outside.filter((o) => !resolve(o)))].slice(0, 6) };
  });
  revalidatePath("/profil");
  revalidatePath("/etudiant");
  const parts = [`${summary.added} compétence(s) ajoutée(s)`, `${summary.already} déjà dans votre profil`];
  if (summary.outside.length) parts.push(`hors taxonomie : ${summary.outside.join(", ")}`);
  ok("/profil", `CV analysé : ${parts.join(" · ")}. Vérifiez les niveaux ci-dessous.`);
}

/* ---------- Mini-défis (Reel jouable) ---------- */
type ChallengeStep = { step: "question"; question: ChallengeQuestion } | { step: "result"; outcome: ChallengeOutcome } | { step: "error"; error: string };

async function loadChallenge(id: unknown, studentId: string) {
  if (!z.uuid().safeParse(id).success) throw new Error("Défi introuvable.");
  const db = createServiceClient();
  const [{ data: c }, { data: a }] = await Promise.all([
    db.from("challenges").select("*").eq("id", id).single(),
    db.from("challenge_attempts").select("*").eq("challenge_id", id).eq("student_id", studentId).maybeSingle(),
  ]);
  // Un défi retiré reste jouable jusqu'au bout pour celui qui l'a déjà commencé.
  // Un défi sans mission (ancienne banque générique) ne peut plus être commencé.
  if (!c || ((c.status !== "actif" || !c.mission_id) && !a)) throw new Error("Ce défi n'est plus disponible.");
  return { db, challenge: c as ChallengeRow, attempt: a as AttemptRow | null };
}

/** Lance le chronomètre côté serveur, puis renvoie la question sans la bonne réponse. */
export async function startChallenge(id: string): Promise<ChallengeStep> {
  const s = await getSession();
  if (!s || s.role !== "etudiant") return { step: "error", error: "Les défis sont réservés aux étudiants connectés." };
  try {
    const { db, challenge: c, attempt } = await loadChallenge(id, s.id);
    if (attempt?.answered_at) return { step: "result", outcome: await buildOutcome(c, attempt, s.id) };
    let startedAt = attempt?.started_at;
    if (!startedAt) {
      // Double clic ou deux onglets : la première tentative reste la seule, son chronomètre aussi.
      await db.from("challenge_attempts").upsert({ challenge_id: c.id, student_id: s.id }, { onConflict: "challenge_id,student_id", ignoreDuplicates: true });
      const { data } = await db.from("challenge_attempts").select("started_at").eq("challenge_id", c.id).eq("student_id", s.id).single();
      if (!data) throw new Error("Impossible de démarrer ce défi.");
      startedAt = data.started_at as string;
    }
    const limit = c.duration_seconds * 1000;
    const remainingMs = Math.max(0, Math.min(limit, limit - (Date.now() - new Date(startedAt).getTime())));
    return { step: "question", question: { prompt: c.prompt, content: c.content, options: c.options, remainingMs } };
  } catch (e) {
    return { step: "error", error: e instanceof Error ? e.message : "Erreur inattendue" };
  }
}

/** Enregistre la réponse (null = temps écoulé), met à jour les scores et renvoie la correction. */
export async function answerChallenge(id: string, choice: number | null): Promise<ChallengeStep> {
  const s = await getSession();
  if (!s || s.role !== "etudiant") return { step: "error", error: "Les défis sont réservés aux étudiants connectés." };
  try {
    const { db, challenge: c, attempt } = await loadChallenge(id, s.id);
    if (!attempt) throw new Error("Commencez le défi avant de répondre.");
    if (choice !== null && !(Number.isInteger(choice) && choice >= 0 && choice < c.options.length)) throw new Error("Réponse invalide.");
    let final = attempt;
    if (!attempt.answered_at) {
      const now = new Date();
      const g = gradeAnswer({ choice, correctIndex: c.correct_index, elapsedMs: now.getTime() - new Date(attempt.started_at).getTime(), durationSeconds: c.duration_seconds });
      // « answered_at is null » : seule la première réponse est enregistrée.
      const { error } = await db
        .from("challenge_attempts")
        .update({ answered_at: now.toISOString(), choice: g.choice, correct: g.correct, points: g.points, response_ms: g.responseMs })
        .eq("challenge_id", c.id)
        .eq("student_id", s.id)
        .is("answered_at", null);
      if (error) throw new Error(error.message);
      const { data } = await db.from("challenge_attempts").select("*").eq("challenge_id", c.id).eq("student_id", s.id).single();
      final = data as AttemptRow;
    }
    // Aussi après une réponse déjà enregistrée : rattrape un calcul interrompu.
    await recomputeScores(s.id);
    return { step: "result", outcome: await buildOutcome(c, final, s.id) };
  } catch (e) {
    return { step: "error", error: e instanceof Error ? e.message : "Erreur inattendue" };
  }
}

export async function setRecommandable(fd: FormData) {
  const s = await requireRole("etudiant");
  const on = str(fd, "value") === "oui";
  const { error } = await createServiceClient().from("student_profiles").update({ recommandable: on }).eq("user_id", s.id);
  if (error) fail("/etudiant/defis", error.message);
  ok("/etudiant/defis", on ? "Vos résultats peuvent être recommandés aux PME." : "Vous n'apparaissez plus dans les recommandations faites aux PME.");
}

async function ownOpenMission(id: string, companyId: string) {
  const m = await loadMission(id);
  if (m.company_id !== companyId) throw new Error("Cette mission ne vous appartient pas.");
  if (m.status !== "publiee") throw new Error("Cette mission n'est plus ouverte.");
  return m;
}

/** Écrit des défis à partir d'une mission déjà publiée. */
export async function generateMissionChallenges(fd: FormData) {
  const s = await requireRole("entreprise");
  const n = await guard("/entreprise", async () => {
    const m = await ownOpenMission(str(fd, "missionId", 64), s.id);
    const created = await createMissionChallenges(m.id);
    if (!created) throw new Error(`Aucun défi créé : l'IA est indisponible ou la mission a déjà ${MAX_PER_MISSION} défis. Vous pouvez réessayer ou écrire un défi vous-même.`);
    return created;
  });
  revalidatePath("/entreprise");
  ok("/entreprise", `${n} défi${n > 1 ? "s" : ""} écrit${n > 1 ? "s" : ""} à partir de votre mission. Relisez puis mettez en ligne.`);
}

/** Défi rédigé par l'entreprise. */
export async function createChallenge(fd: FormData) {
  const s = await requireRole("entreprise");
  await guard("/entreprise", async () => {
    const m = await ownOpenMission(str(fd, "missionId", 64), s.id);
    const parsed = manualChallengeSchema.safeParse(Object.fromEntries(["kind", "skill_id", "teaser", "prompt", "options", "correct", "explanation"].map((k) => [k, String(fd.get(k) ?? "")])));
    if (!parsed.success) throw new Error(parsed.error.issues[0]?.message ?? "Défi incomplet.");
    await addManualChallenge(m, parsed.data);
  });
  revalidatePath("/entreprise");
  ok("/entreprise", "Votre défi est en ligne dans le fil des étudiants.");
}

/** L'entreprise valide ou retire un défi de sa mission. */
export async function reviewChallenge(fd: FormData) {
  const s = await requireRole("entreprise");
  const publish = str(fd, "decision") === "publier";
  await guard("/entreprise", async () => {
    const db = createServiceClient();
    const { data: c } = await db.from("challenges").select("id, mission_id").eq("id", str(fd, "challengeId", 64)).single();
    if (!c?.mission_id) throw new Error("Défi introuvable.");
    const m = await loadMission(c.mission_id);
    if (m.company_id !== s.id) throw new Error("Cette mission ne vous appartient pas.");
    const { error } = await db.from("challenges").update({ status: publish ? "actif" : "retire" }).eq("id", c.id);
    if (error) throw new Error(error.message);
  });
  revalidatePath("/entreprise");
  ok("/entreprise", publish ? "Défi mis en ligne dans le fil des étudiants." : "Défi retiré.");
}

export async function inviteTalent(fd: FormData) {
  const s = await requireRole("entreprise");
  await guard("/entreprise", async () => {
    const db = createServiceClient();
    const studentId = str(fd, "studentId", 64);
    const m = await loadMission(str(fd, "missionId", 64));
    if (m.company_id !== s.id) throw new Error("Cette mission ne vous appartient pas.");
    if (m.status !== "publiee") throw new Error("Cette mission n'accepte plus de candidatures.");
    // On n'invite que les profils recommandés : pas de message à n'importe quel étudiant.
    const { data: ms } = await db.from("mission_skills").select("skill_id, importance").eq("mission_id", m.id);
    const talent = (await findTalents({ ...m, mission_skills: ms ?? [] })).find((t) => t.id === studentId);
    if (!talent) throw new Error("Ce profil n'est plus recommandé pour cette mission.");
    if (talent.applied) throw new Error("Cet étudiant a déjà postulé.");
    const { error } = await db.from("mission_invitations").insert({ mission_id: m.id, student_id: studentId });
    if (error) throw new Error(error.code === "23505" ? "Cet étudiant est déjà invité." : error.message);
    await notify(studentId, `Vos résultats aux défis ont retenu l'attention : vous êtes invité·e à postuler à « ${m.title} »`, `/missions/${m.id}`);
  });
  revalidatePath("/entreprise");
  ok("/entreprise", "Invitation envoyée.");
}
