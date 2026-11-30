import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { createServiceClient } from "@/lib/supabase/server";
import { redact } from "@/lib/ai/redact";
import { generateBrief, sanitizeDraft } from "@/lib/ai/brief";
import type { DraftResponse } from "@/lib/ai/schema";

export const maxDuration = 60;

/** Besoin libre → fiche structurée. Le prix est lu dans la grille, jamais inventé par le modèle. */
export async function POST(req: Request) {
  const s = await getSession().catch(() => null);
  if (!s || s.role !== "entreprise") return NextResponse.json({ error: "Réservé aux comptes entreprise." }, { status: 403 });

  const body = await req.json().catch(() => ({}));
  const need = String(body?.need ?? "").trim().slice(0, 3000);
  if (need.length < 10) return NextResponse.json({ error: "Décrivez votre besoin en une ou deux phrases." }, { status: 400 });

  const db = createServiceClient();
  const [{ data: missionTypes }, { data: skills }] = await Promise.all([
    db.from("mission_types").select("id, name, default_days"),
    db.from("skills").select("id, name, category"),
  ]);
  const ctx = { missionTypes: missionTypes ?? [], skills: skills ?? [] };
  if (!ctx.missionTypes.length) return NextResponse.json({ error: "Données de référence absentes : exécutez supabase/seed.sql." }, { status: 500 });

  const t0 = Date.now();
  const clean = redact(need);
  try {
    const { draft: raw, provider } = await generateBrief(clean.text, ctx);
    const { draft, removed } = sanitizeDraft(raw, ctx);
    const { data: grid } = await db.from("price_grid").select("price_min, price_max").eq("mission_type", draft.missionType).eq("level", draft.level).single();
    const latencyMs = Date.now() - t0;
    await db.from("ai_logs").insert({
      company_id: s.id,
      provider,
      mission_type: draft.needsClarification ? null : draft.missionType,
      valid: true,
      clarification: draft.needsClarification,
      removed_skills: removed.length,
      redacted: clean.count,
      latency_ms: latencyMs,
    });
    const res: DraftResponse = {
      draft,
      priceMin: grid?.price_min ?? 0,
      priceMax: grid?.price_max ?? 0,
      removedSkills: removed,
      redacted: clean.count,
      provider,
      latencyMs,
    };
    return NextResponse.json(res);
  } catch (e) {
    await db.from("ai_logs").insert({ company_id: s.id, provider: "aucun", valid: false, redacted: clean.count, latency_ms: Date.now() - t0 });
    return NextResponse.json({ error: e instanceof Error ? e.message : "Erreur IA" }, { status: 502 });
  }
}
