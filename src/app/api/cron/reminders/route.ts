import { NextResponse } from "next/server";
import { env } from "@/lib/env";
import { createServiceClient } from "@/lib/supabase/server";
import { notify } from "@/lib/email";

/**
 * Tâche planifiée (Vercel Cron, une fois par jour) :
 * relance les entreprises dont une livraison attend une validation depuis plus de 3 jours.
 */
export async function GET(req: Request) {
  const secret = env.cronSecret();
  if (!secret || req.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "Non autorisé" }, { status: 401 });
  }
  const db = createServiceClient();
  const limit = new Date(Date.now() - 3 * 24 * 3600 * 1000).toISOString();
  const { data } = await db.from("missions").select("id, title, company_id").eq("status", "livree").lt("delivered_at", limit);
  for (const m of data ?? []) {
    await notify(m.company_id, `Rappel : la livraison de « ${m.title} » attend votre validation`, `/entreprise#m-${m.id}`);
  }
  return NextResponse.json({ reminded: data?.length ?? 0 });
}
