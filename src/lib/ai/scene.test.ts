import { describe, expect, it } from "vitest";
import { fallbackScene, mentionsPrice, sceneSchema, type Scene } from "./scene";

const source = {
  title: "Créer le site vitrine d'un restaurant à Fès avec réservation en ligne",
  summary: "Un site simple et rapide.",
  deliverables: ["Maquette Figma", "Site en ligne"],
  duration_days: 7,
  price_min: 1500,
  price_max: 2500,
  level: "confirme" as const,
  company: "Dar <Zitoun>",
};

const shot = { backdrop: "bureau", characters: [{ seed: "amina", name: "Amina", role: "Gérante" }], speaker: 0, line: "Salut !", expression: "heureux" };

describe("scène animée : schéma", () => {
  it("accepte 4 à 6 plans", () => {
    expect(sceneSchema.safeParse({ title: "Ok", shots: Array(4).fill(shot) }).success).toBe(true);
    expect(sceneSchema.safeParse({ title: "Ok", shots: Array(6).fill(shot) }).success).toBe(true);
  });
  it("refuse moins de 4 ou plus de 6 plans", () => {
    expect(sceneSchema.safeParse({ title: "Ok", shots: Array(3).fill(shot) }).success).toBe(false);
    expect(sceneSchema.safeParse({ title: "Ok", shots: Array(7).fill(shot) }).success).toBe(false);
  });
  it("refuse un décor ou une expression hors liste", () => {
    expect(sceneSchema.safeParse({ title: "Ok", shots: [...Array(3).fill(shot), { ...shot, backdrop: "plage" }] }).success).toBe(false);
    expect(sceneSchema.safeParse({ title: "Ok", shots: [...Array(3).fill(shot), { ...shot, expression: "furieux" }] }).success).toBe(false);
  });
  it("refuse le HTML et les répliques trop longues", () => {
    expect(sceneSchema.safeParse({ title: "Ok", shots: [...Array(3).fill(shot), { ...shot, line: "<script>alert(1)</script>" }] }).success).toBe(false);
    expect(sceneSchema.safeParse({ title: "Ok", shots: [...Array(3).fill(shot), { ...shot, line: "a".repeat(121) }] }).success).toBe(false);
  });
  it("refuse un locuteur absent du plan", () => {
    expect(sceneSchema.safeParse({ title: "Ok", shots: [...Array(3).fill(shot), { ...shot, speaker: 1 }] }).success).toBe(false);
  });
  it("détecte une réplique qui cite un montant", () => {
    const s = { title: "Ok", shots: Array(4).fill(shot) } as Scene;
    expect(mentionsPrice(s)).toBe(false);
    expect(mentionsPrice({ ...s, shots: [{ ...s.shots[0], line: "Payé 2 000 MAD !" }, ...s.shots.slice(1)] })).toBe(true);
    expect(mentionsPrice({ ...s, shots: [{ ...s.shots[0], line: "500 dirhams" }, ...s.shots.slice(1)] })).toBe(true);
  });
});

describe("scène de secours (sans IA)", () => {
  it("est toujours valide, même avec des textes longs ou des chevrons", () => {
    const scene = fallbackScene(source);
    expect(sceneSchema.safeParse(scene).success).toBe(true);
    expect(scene.shots.length).toBeGreaterThanOrEqual(4);
    expect(JSON.stringify(scene)).not.toMatch(/[<>]/);
  });
  it("reste valide sans livrables ni nom d'entreprise", () => {
    expect(sceneSchema.safeParse(fallbackScene({ ...source, deliverables: [], company: "", title: "x".repeat(300) })).success).toBe(true);
  });
  it("ne cite jamais de montant", () => {
    expect(mentionsPrice(fallbackScene(source))).toBe(false);
  });
});
