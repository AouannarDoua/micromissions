import { google } from "@ai-sdk/google";
import { generateSpeech } from "ai";
import { env } from "@/lib/env";
import type { Scene } from "./scene";

/** Bucket Supabase Storage des répliques (voir supabase/migrations/0005_scene_audio_bucket.sql). */
export const AUDIO_BUCKET = "scene-audio";

/**
 * Voix Gemini préconstruites, dans l'ordre d'attribution : le premier personnage
 * qui apparaît reçoit la première voix, le deuxième la suivante, etc.
 */
export const VOICES = ["Kore", "Puck", "Aoede", "Charon", "Leda", "Fenrir"] as const;
export type Voice = (typeof VOICES)[number];

/** Une voix différente par personnage (clé : la graine de l'avatar), stable dans toute la scène. */
export function assignVoices(scene: Pick<Scene, "shots">): Map<string, Voice> {
  const voices = new Map<string, Voice>();
  for (const shot of scene.shots) {
    for (const c of shot.characters) {
      if (!voices.has(c.seed)) voices.set(c.seed, VOICES[voices.size % VOICES.length]);
    }
  }
  return voices;
}

/** Chemin du fichier d'une réplique dans le bucket : un dossier par scène. */
export function audioPath(folder: string, shotIndex: number): string {
  const safe = folder.replace(/[^a-zA-Z0-9_-]/g, "");
  return `${safe}/${shotIndex}.wav`;
}

type Uploader = {
  storage: {
    from(bucket: string): {
      upload(path: string, body: Uint8Array, opts: { contentType: string; upsert: boolean }): PromiseLike<{ error: { message: string } | null }>;
      getPublicUrl(path: string): { data: { publicUrl: string } };
    };
  };
};

/** Lit une réplique avec Gemini TTS et renvoie le fichier WAV (le SDK ajoute l'en-tête au PCM 24 kHz). */
export async function speakLine(text: string, voice: Voice): Promise<Uint8Array> {
  const { audio } = await generateSpeech({
    model: google.speech(env.ttsModel()),
    text,
    voice,
    outputFormat: "wav",
    language: "fr",
    instructions: "Lis en français, ton naturel et chaleureux, comme un dialogue de court-métrage.",
    maxRetries: 1,
    abortSignal: AbortSignal.timeout(30_000),
  });
  return audio.uint8Array;
}

/**
 * Ajoute à chaque plan l'URL de sa réplique lue par Gemini TTS.
 * Ne lève jamais d'erreur : un plan sans audio garde la voix du navigateur en secours.
 * À appeler avec le client « service » (écriture dans le bucket), après vérification des droits.
 */
export async function voiceScene<S extends Scene>(scene: S, folder: string, db: Uploader): Promise<S> {
  if (!env.hasGemini()) return scene;
  const voices = assignVoices(scene);
  const shots = [];
  // Séquentiel : le quota gratuit de TTS est faible, mieux vaut ne pas le saturer.
  for (const [i, shot] of scene.shots.entries()) {
    try {
      const voice = voices.get(shot.characters[shot.speaker].seed) ?? VOICES[0];
      const bytes = await speakLine(shot.line, voice);
      const path = audioPath(folder, i);
      const bucket = db.storage.from(AUDIO_BUCKET);
      const { error } = await bucket.upload(path, bytes, { contentType: "audio/wav", upsert: true });
      if (error) throw new Error(error.message);
      // ?v= : évite qu'un navigateur rejoue l'ancien fichier après une republication.
      shots.push({ ...shot, audio: `${bucket.getPublicUrl(path).data.publicUrl}?v=${Date.now()}` });
    } catch (e) {
      console.error(`Voix : plan ${i} sans audio, voix du navigateur en secours`, e instanceof Error ? e.message : e);
      shots.push({ ...shot, audio: undefined });
    }
  }
  return { ...scene, shots };
}
