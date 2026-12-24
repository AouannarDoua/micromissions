"use server";

import { redirect } from "next/navigation";
import { requireRole } from "@/lib/auth";
import { env } from "@/lib/env";
import { createServiceClient } from "@/lib/supabase/server";
import { CREDIT_PACKS } from "@/lib/credits";

const PATH = "/entreprise/credits/youcan";

function fail(message: string): never {
  redirect(`${PATH}?error=${encodeURIComponent(message)}`);
}

export async function startPayment(fd: FormData) {
  const s = await requireRole("entreprise");
  const key = process.env.YOUCAN_SECRET_KEY ?? "";
  if (!key.startsWith("pri_sandbox_")) fail("Seule la sandbox est autorisée.");
  const pack = CREDIT_PACKS.find((p) => p.id === String(fd.get("packId")));
  if (!pack) fail("Pack inconnu.");

  const db = createServiceClient();
  const { data: order, error } = await db
    .from("credit_orders")
    .insert({ user_id: s.id, credits: pack.credits, price_mad: pack.priceMad, provider: "youcan" })
    .select("id")
    .single();
  if (error || !order) fail(error?.message ?? "Commande impossible.");

  const form = new FormData();
  form.set("amount", String(pack.priceMad * 100));
  form.set("currency", "MAD");
  form.set("pri_key", key);
  form.set("order_id", order.id);
  form.set("success_url", `${env.siteUrl()}/entreprise/credits`);
  form.set("error_url", `${env.siteUrl()}${PATH}`);
  const res = await fetch("https://youcanpay.com/sandbox/api/tokenize", { method: "POST", headers: { Accept: "application/json" }, body: form });
  const data = await res.json().catch(() => null);
  const token = data?.token?.id;
  if (!token) {
    console.error("YouCan tokenize", res.status, data);
    fail(`YouCan Pay a refusé la demande (${res.status}).`);
  }
  redirect(`${PATH}?pack=${pack.id}&token=${encodeURIComponent(token)}`);
}
