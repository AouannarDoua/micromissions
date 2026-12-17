import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { env } from "@/lib/env";
import { createServiceClient } from "@/lib/supabase/server";
import { redact } from "@/lib/ai/redact";
import { generateBrief, sanitizeDraft } from "@/lib/ai/brief";
import { generateMockup, mockupSpecSchema, transcribeAudio, type MockupSpec } from "@/lib/ai/mockup";
import type { DraftResponse } from "@/lib/ai/schema";

export const maxDuration = 60;

const MAX_AUDIO = 10 * 1024 * 1024;

interface Input {
  need: string;
  correction: string;
  previous: MockupSpec | null;
  audio: { bytes: Uint8Array; mediaType: string } | null;
}

/** Accepte du JSON { need } ou un formulaire multipart (need, correction, previousSpec, audio). */
async function readInput(req: Request): Promise<Input | { error: string }> {
  const type = req.headers.get("content-type") ?? "";
  if (!type.includes("multipart/form-data")) {
    const body = await req.json().catch(() => ({}));
    return { need: String(body?.need ?? ""), correction: String(body?.correction ?? ""), previous: parseSpec(body?.previousSpec), audio: null };
  }
  const form = await req.formData().catch(() => null);
  if (!form) return { error: "Formulaire illisible." };
  const file = form.get("audio");
  let audio: Input["audio"] = null;
  if (file instanceof File && file.size > 0) {
    if (file.size > MAX_AUDIO) return { error: "Note vocale trop longue (10 Mo maximum)." };
    const mediaType = (file.type || "audio/webm").split(";")[0].trim();
    if (!mediaType.startsWith("audio/")) return { error: "Format audio non reconnu." };
    audio = { bytes: new Uint8Array(await file.arrayBuffer()), mediaType };
  }
  const prev = form.get("previousSpec");
  return {
    need: String(form.get("need") ?? ""),
    correction: String(form.get("correction") ?? ""),
    previous: typeof prev === "string" && prev ? parseSpec(safeJson(prev)) : null,
    audio,
  };
}

function safeJson(s: string): unknown {
  try {
    return JSON.parse(s);
  } catch {
    return null;
  }
}

function parseSpec(v: unknown): MockupSpec | null {
  const r = mockupSpecSchema.safeParse(v);
  return r.success ? r.data : null;
}

/**
 * Besoin libre (texte ou note vocale, toute langue) → fiche structurée + maquette.
 * Audio : 1er appel = transcription, puis redact() sur le texte, puis 2e appel sur le texte anonymisé.
 * Le prix est lu dans la grille, jamais inventé par le modèle.
 */
export async function POST(req: Request) {
  const s = await getSession().catch(() => null);
  if (!s || s.role !== "entreprise") return NextResponse.json({ error: "Réservé aux comptes entreprise." }, { status: 403 });

  const input = await readInput(req);
  if ("error" in input) return NextResponse.json({ error: input.error }, { status: 400 });

  let transcript: string | undefined;
  if (input.audio) {
    try {
      transcript = (await transcribeAudio(input.audio.bytes, input.audio.mediaType)).slice(0, 3000);
    } catch (e) {
      return NextResponse.json({ error: e instanceof Error ? e.message : "Transcription impossible." }, { status: 502 });
    }
    // Avec une maquette existante, la note vocale est une correction ; sinon c'est le besoin.
    if (input.previous) input.correction = transcript;
    else input.need = transcript;
  }

  const need = input.need.trim().slice(0, 3000);
  const correction = input.correction.trim().slice(0, 1000);
  if (need.length < 10) return NextResponse.json({ error: "Décrivez votre besoin en une ou deux phrases.", transcript }, { status: 400 });

  const db = createServiceClient();
  const [{ data: missionTypes }, { data: skills }] = await Promise.all([
    db.from("mission_types").select("id, name, default_days"),
    db.from("skills").select("id, name, category"),
  ]);
  const ctx = { missionTypes: missionTypes ?? [], skills: skills ?? [] };
  if (!ctx.missionTypes.length) return NextResponse.json({ error: "Données de référence absentes : exécutez supabase/seed.sql." }, { status: 500 });

  const t0 = Date.now();
  // Anonymisation avant tout appel qui reçoit le besoin (et la correction).
  const clean = redact(need);
  const cleanCorrection = correction ? redact(correction) : { text: "", count: 0 };
  const redactedCount = clean.count + cleanCorrection.count;
  const briefNeed = cleanCorrection.text ? `${clean.text}\nPrécision : ${cleanCorrection.text}` : clean.text;

  const mockupPromise: Promise<{ needFr?: string; mockup: MockupSpec | null; mockupError?: string }> = env.hasGemini()
    ? generateMockup(clean.text, input.previous, cleanCorrection.text || undefined)
        .then((r) => ({ needFr: r.needFr, mockup: r.spec }))
        .catch((e) => ({ mockup: input.previous, mockupError: e instanceof Error ? e.message : "Maquette indisponible." }))
    : Promise.resolve({ mockup: null, mockupError: "Maquette indisponible : ajoutez une clé Gemini." });

  try {
    const [{ draft: raw, provider }, mock] = await Promise.all([generateBrief(briefNeed, ctx), mockupPromise]);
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
      redacted: redactedCount,
      latency_ms: latencyMs,
    });
    const res: DraftResponse = {
      draft,
      priceMin: grid?.price_min ?? 0,
      priceMax: grid?.price_max ?? 0,
      removedSkills: removed,
      redacted: redactedCount,
      provider,
      latencyMs,
      needFr: mock.needFr,
      transcript,
      mockup: mock.mockup,
      mockupError: mock.mockupError,
    };
    return NextResponse.json(res);
  } catch (e) {
    await db.from("ai_logs").insert({ company_id: s.id, provider: "aucun", valid: false, redacted: redactedCount, latency_ms: Date.now() - t0 });
    return NextResponse.json({ error: e instanceof Error ? e.message : "Erreur IA", transcript }, { status: 502 });
  }
}
