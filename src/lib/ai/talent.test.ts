import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("ai", async (orig) => ({
  ...(await orig<typeof import("ai")>()),
  generateText: vi.fn(async () => {
    throw new Error("generateText ne doit pas être appelé sans clé");
  }),
}));

import { mentionsPrice, storedSceneSchema } from "./scene";
import {
  fallbackTalentScene,
  firstName,
  generateTalentScene,
  leaksPrivate,
  talentSceneSchema,
  talentSourceSchema,
  toTalentSource,
  type TalentSource,
} from "./talent";

const ID = "11111111-2222-4333-8444-555555555555";

const raw = {
  id: ID,
  full_name: "Salma El Idrissi",
  city: "Rabat",
  filiere: "Génie informatique",
  etablissement: "ENSIAS",
  bio: "Contactez-moi : salma.elidrissi@example.ma ou 06 12 34 56 78. J'aime le design.",
  score: 87.6,
  missions_done: 2,
  skills: [
    { name: "Figma", level: "expert" },
    { name: "React", level: "confirme" },
    { name: "Inconnu", level: "maitre" },
  ],
  missions: ["Logo pour une coopérative d'argan"],
};

const shot = (line: string) => ({
  backdrop: "bureau" as const,
  characters: [{ seed: "a", name: "Salma", role: "Étudiante" }],
  speaker: 0,
  expression: "heureux" as const,
  line,
});

afterEach(() => vi.unstubAllEnvs());

describe("talentSourceSchema", () => {
  it("refuse tout champ non prévu (e-mail, téléphone…)", () => {
    const src = toTalentSource(raw);
    expect(talentSourceSchema.safeParse(src).success).toBe(true);
    expect(talentSourceSchema.safeParse({ ...src, email: "x@y.ma" }).success).toBe(false);
    expect(talentSourceSchema.safeParse({ ...src, phone: "0612345678" }).success).toBe(false);
    expect(talentSourceSchema.safeParse({ ...src, full_name: "Salma El Idrissi" }).success).toBe(false);
  });
});

describe("toTalentSource", () => {
  const src = toTalentSource(raw);

  it("ne garde que le prénom", () => {
    expect(src.first_name).toBe("Salma");
    expect(JSON.stringify(src)).not.toContain("Idrissi");
    expect(firstName(null)).toBe("Étudiant·e");
  });

  it("retire e-mail et téléphone de la bio", () => {
    expect(src.bio).not.toContain("@");
    expect(src.bio).not.toMatch(/06 12/);
    expect(src.bio).toContain("[email retiré]");
    expect(src.bio).toContain("[téléphone retiré]");
    expect(src.bio).toContain("J'aime le design.");
  });

  it("normalise le score et filtre les niveaux inconnus", () => {
    expect(src.score).toBe(88);
    expect(src.skills.map((k) => k.name)).toEqual(["Figma", "React"]);
  });
});

describe("talentSceneSchema", () => {
  const scene = (n: number) => ({ title: "Salma", shots: Array.from({ length: n }, (_, i) => shot(`Réplique ${i}.`)) });

  it("accepte 3 ou 4 plans", () => {
    expect(talentSceneSchema.safeParse(scene(3)).success).toBe(true);
    expect(talentSceneSchema.safeParse(scene(4)).success).toBe(true);
  });

  it("refuse 2 ou 5 plans", () => {
    expect(talentSceneSchema.safeParse(scene(2)).success).toBe(false);
    expect(talentSceneSchema.safeParse(scene(5)).success).toBe(false);
  });

  it("n'accepte pas de champ audio inventé par le modèle", () => {
    const s = scene(3);
    const parsed = talentSceneSchema.parse({ ...s, shots: s.shots.map((x) => ({ ...x, audio: "https://evil.example/a.wav" })) });
    expect(parsed.shots.every((x) => !("audio" in x))).toBe(true);
  });
});

describe("leaksPrivate", () => {
  const scene = (line: string) => ({ title: "T", shots: [shot(line), shot("ok"), shot("ok")] });

  it("détecte un e-mail ou un téléphone", () => {
    expect(leaksPrivate(scene("Écris-moi à a.b@c.ma"))).toBe(true);
    expect(leaksPrivate(scene("Appelle le +212 6 12 34 56 78"))).toBe(true);
    expect(leaksPrivate(scene("Invite-moi sur ta mission !"))).toBe(false);
  });
});

describe("fallbackTalentScene", () => {
  const src = toTalentSource(raw);
  const without: TalentSource = { ...src, missions: [], missions_done: 0 };

  it("donne 4 plans avec une mission validée, 3 sans", () => {
    expect(fallbackTalentScene(src).shots).toHaveLength(4);
    expect(fallbackTalentScene(without).shots).toHaveLength(3);
  });

  it("est toujours valide, sans montant ni donnée privée", () => {
    for (const s of [src, without, toTalentSource({ ...raw, full_name: null, city: null, filiere: null, bio: null, skills: [], missions: [] })]) {
      const scene = fallbackTalentScene(s);
      expect(storedSceneSchema.safeParse(scene).success).toBe(true);
      expect(mentionsPrice(scene)).toBe(false);
      expect(leaksPrivate(scene)).toBe(false);
    }
  });
});

describe("generateTalentScene", () => {
  it("renvoie la scène de secours sans clé Gemini", async () => {
    vi.stubEnv("GOOGLE_GENERATIVE_AI_API_KEY", "");
    const src = toTalentSource(raw);
    await expect(generateTalentScene(src)).resolves.toEqual(fallbackTalentScene(src));
  });

  it("refuse une source contenant un champ privé", async () => {
    vi.stubEnv("GOOGLE_GENERATIVE_AI_API_KEY", "");
    const src = { ...toTalentSource(raw), email: "x@y.ma" } as TalentSource;
    await expect(generateTalentScene(src)).rejects.toThrow();
  });
});
