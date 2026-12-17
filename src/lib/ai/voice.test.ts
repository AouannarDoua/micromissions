import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("ai", async (orig) => ({
  ...(await orig<typeof import("ai")>()),
  generateSpeech: vi.fn(async () => ({ audio: { uint8Array: new Uint8Array([82, 73, 70, 70]) } })),
}));

import { AUDIO_BUCKET, VOICES, assignVoices, audioPath, voiceScene } from "./voice";
import { storedSceneSchema, type Scene } from "./scene";

const amina = { seed: "amina", name: "Amina", role: "Gérante" };
const youssef = { seed: "youssef", name: "Youssef", role: "Étudiant" };
const scene: Scene = {
  title: "Un site pour le riad",
  shots: [
    { backdrop: "bureau", characters: [amina], speaker: 0, line: "Bonjour !", expression: "heureux" },
    { backdrop: "ecran", characters: [amina, youssef], speaker: 1, line: "Je m'en occupe.", expression: "concentre" },
    { backdrop: "atelier", characters: [youssef, amina], speaker: 1, line: "Parfait.", expression: "fier" },
    { backdrop: "coworking", characters: [youssef], speaker: 0, line: "C'est livré.", expression: "heureux" },
  ],
};

function fakeStorage(failOn = -1) {
  const uploads: string[] = [];
  return {
    uploads,
    storage: {
      from(bucket: string) {
        expect(bucket).toBe(AUDIO_BUCKET);
        return {
          async upload(path: string) {
            uploads.push(path);
            return { error: uploads.length - 1 === failOn ? { message: "quota" } : null };
          },
          getPublicUrl: (path: string) => ({ data: { publicUrl: `https://x.supabase.co/storage/v1/object/public/${AUDIO_BUCKET}/${path}` } }),
        };
      },
    },
  };
}

afterEach(() => vi.unstubAllEnvs());

describe("assignVoices", () => {
  it("donne une voix différente à chaque personnage, stable dans la scène", () => {
    const v = assignVoices(scene);
    expect(v.size).toBe(2);
    expect(v.get("amina")).toBe(VOICES[0]);
    expect(v.get("youssef")).toBe(VOICES[1]);
  });

  it("recommence la liste au-delà du nombre de voix", () => {
    const many = Array.from({ length: VOICES.length + 1 }, (_, i) => ({ seed: `p${i}`, name: `P${i}`, role: "r" }));
    const v = assignVoices({ shots: many.map((c) => ({ ...scene.shots[0], characters: [c] })) });
    expect(v.get(`p${VOICES.length}`)).toBe(VOICES[0]);
  });
});

describe("audioPath", () => {
  it("nettoie le dossier pour éviter toute traversée de chemin", () => {
    expect(audioPath("../../etc/abc-123", 2)).toBe("etcabc-123/2.wav");
  });
});

describe("storedSceneSchema", () => {
  it("accepte une URL audio par plan", () => {
    const withAudio = { ...scene, shots: scene.shots.map((s, i) => ({ ...s, audio: `https://x.supabase.co/a/${i}.wav` })) };
    expect(storedSceneSchema.safeParse(withAudio).success).toBe(true);
  });

  it("refuse une URL audio invalide ou non http(s)", () => {
    for (const audio of ["pas une url", "javascript:alert(1)", "data:audio/wav;base64,AAAA"]) {
      const bad = { ...scene, shots: scene.shots.map((s) => ({ ...s, audio })) };
      expect(storedSceneSchema.safeParse(bad).success, audio).toBe(false);
    }
  });

  it("accepte une scène de 3 plans (talents) et garde l'audio facultatif", () => {
    expect(storedSceneSchema.safeParse({ ...scene, shots: scene.shots.slice(0, 3) }).success).toBe(true);
    expect(storedSceneSchema.safeParse({ ...scene, shots: scene.shots.slice(0, 2) }).success).toBe(false);
  });
});

describe("voiceScene", () => {
  it("ne fait rien sans clé Gemini (voix du navigateur en secours)", async () => {
    vi.stubEnv("GOOGLE_GENERATIVE_AI_API_KEY", "");
    const db = fakeStorage();
    expect(await voiceScene(scene, "m1", db)).toBe(scene);
    expect(db.uploads).toHaveLength(0);
  });

  it("enregistre une URL par plan et laisse sans audio le plan en échec", async () => {
    vi.stubEnv("GOOGLE_GENERATIVE_AI_API_KEY", "test");
    const db = fakeStorage(1);
    const out = await voiceScene(scene, "m1", db);
    expect(db.uploads).toEqual(["m1/0.wav", "m1/1.wav", "m1/2.wav", "m1/3.wav"]);
    expect(out.shots[0].audio).toMatch(/\/scene-audio\/m1\/0\.wav\?v=\d+$/);
    expect(out.shots[1].audio).toBeUndefined();
    expect(storedSceneSchema.safeParse(out).success).toBe(true);
  });
});
