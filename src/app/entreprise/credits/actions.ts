"use server";

import { redirect } from "next/navigation";
import { requireRole } from "@/lib/auth";
import { createServiceClient } from "@/lib/supabase/server";
import { CREDIT_COSTS, CREDIT_PACKS } from "@/lib/credits";

const PATH = "/entreprise/credits";

function fail(message: string): never {
  redirect(`${PATH}?error=${encodeURIComponent(message)}`);
}
function ok(message: string): never {
  redirect(`${PATH}?ok=${encodeURIComponent(message)}`);
}
function simulationOn() {
  return process.env.PAYMENT_SIMULATION === "true";
}

export async function createOrder(fd: FormData) {
  const s = await requireRole("entreprise");
  if (!simulationOn()) fail("La simulation de paiement est désactivée.");
  const pack = CREDIT_PACKS.find((p) => p.id === String(fd.get("packId")));
  if (!pack) fail("Pack inconnu.");
  const { data, error } = await createServiceClient()
    .from("credit_orders")
    .insert({ user_id: s.id, credits: pack.credits, price_mad: pack.priceMad })
    .select("id")
    .single();
  if (error || !data) fail(error?.message ?? "Commande impossible.");
  redirect(`${PATH}?order=${data.id}`);
}

export async function confirmSimulatedPayment(fd: FormData) {
  const s = await requireRole("entreprise");
  if (!simulationOn()) fail("La simulation de paiement est désactivée.");
  const db = createServiceClient();
  const { data: order } = await db
    .from("credit_orders")
    .select("id, credits, status")
    .eq("id", String(fd.get("orderId")))
    .eq("user_id", s.id)
    .single();
  if (!order) fail("Commande introuvable.");
  if (order.status !== "en_attente") fail("Cette commande a déjà été traitée.");
  const { error } = await db.rpc("add_credits", { p_user_id: s.id, p_amount: order.credits, p_order_ref: order.id });
  if (error) fail(error.message);
  await db.from("credit_orders").update({ status: "payee", updated_at: new Date().toISOString() }).eq("id", order.id);
  ok(`Paiement simulé : ${order.credits} crédits ajoutés.`);
}

export async function unlockCandidate(fd: FormData) {
  const s = await requireRole("entreprise");
  const studentId = String(fd.get("studentId"));
  const db = createServiceClient();
  const { data: applied } = await db
    .from("applications")
    .select("id, missions!inner(company_id)")
    .eq("student_id", studentId)
    .eq("missions.company_id", s.id)
    .limit(1);
  if (!applied?.length) fail("Ce candidat n'a pas postulé à vos missions.");
  const { data: student } = await db.from("student_profiles").select("consent_unlock").eq("user_id", studentId).single();
  if (!student?.consent_unlock) fail("Ce candidat n'a pas donné son accord.");
  const { data: done, error } = await db.rpc("debit_and_unlock", {
    p_user_id: s.id,
    p_amount: CREDIT_COSTS.unlock_candidate,
    p_type: "debit_candidat",
    p_unlock_ref: `${s.id}:candidate:${studentId}`,
    p_target_type: "candidate",
    p_target_id: studentId,
  });
  if (error) fail(error.message);
  if (!done) fail("Solde insuffisant : achetez des crédits.");
  ok("Profil débloqué.");
}
