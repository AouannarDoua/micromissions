import { describe, expect, it } from "vitest";
import { affinityFromCosine, cosine, nextScore, parseVector, relevance, skillBoosts, topBoosts } from "./recommendation";
import { canTransition } from "./workflow";
import { redact } from "./ai/redact";
import { agreedPrice, commissionOf } from "./pricing";

describe("recommandation V1", () => {
  const mission = { level: "confirme" as const, duration_days: 6, mission_skills: [{ skill_id: "excel", importance: 3 }, { skill_id: "data-viz", importance: 2 }, { skill_id: "power-bi", importance: 2 }] };

  it("calcule le score 50C + 20N + 15R + 15D et explique", () => {
    const r = relevance({ score: 64, availability_days: 10, skills: { excel: "confirme", "data-viz": "debutant" } }, mission);
    // C = 5/7, N = 1, R = 0.64, D = 1 → 35.7 + 20 + 9.6 + 15 = 80
    expect(r.score).toBe(80);
    expect(r.why).toContain("2 compétences en commun");
    expect(r.excluded).toBe(false);
  });

  it("exclut une mission deux niveaux au-dessus", () => {
    const r = relevance({ score: 10, availability_days: 10, skills: {} }, { ...mission, level: "expert" });
    expect(r.excluded).toBe(true);
  });

  it("plafonne le score étudiant à 100", () => {
    expect(nextScore(98, 5, true)).toBe(100);
    expect(nextScore(40, 4, false)).toBe(48);
  });
});

describe("matching hybride et coach", () => {
  const student = { score: 64, availability_days: 10, skills: { excel: "confirme" as const } };
  const mission = { level: "confirme" as const, duration_days: 6, mission_skills: [{ skill_id: "excel", importance: 3 }, { skill_id: "power-bi", importance: 2 }] };

  it("décompose le score en critères dont la somme fait le total", () => {
    const r = relevance(student, mission, { cosine: 0.8 });
    expect(r.parts.map((p) => p.key)).toEqual(["competences", "affinite", "niveau", "reputation", "disponibilite"]);
    expect(r.parts.reduce((a, p) => a + p.max, 0)).toBe(100);
    expect(Math.abs(r.parts.reduce((a, p) => a + p.points, 0) - r.score)).toBeLessThan(1);
    expect(r.missing).toEqual(["power-bi"]);
  });

  it("calcule le gain d'une compétence manquante", () => {
    const b = skillBoosts(student, mission);
    expect(b).toEqual([{ skill: "power-bi", gain: 20 }]);
    expect(topBoosts([{ boosts: b }, { boosts: b }])[0]).toMatchObject({ skill: "power-bi", missions: 2 });
  });

  it("borne l'affinité sémantique entre 0 et 1", () => {
    expect(affinityFromCosine(0.6)).toBe(0);
    expect(affinityFromCosine(0.95)).toBe(1);
    expect(cosine([1, 0], [1, 0])).toBeCloseTo(1);
    expect(parseVector("[0.5,0.25]")).toEqual([0.5, 0.25]);
  });
});

describe("machine à états", () => {
  it("autorise les transitions prévues", () => {
    expect(canTransition("publiee", "en_cours", ["owner"])).toBe(true);
    expect(canTransition("en_cours", "livree", ["assignee"])).toBe(true);
    expect(canTransition("livree", "validee", ["owner"])).toBe(true);
  });
  it("refuse les transitions interdites", () => {
    expect(canTransition("publiee", "validee", ["owner"])).toBe(false);
    expect(canTransition("livree", "validee", ["assignee"])).toBe(false);
    expect(canTransition("en_litige", "validee", ["owner"])).toBe(false);
  });
});

describe("protection des données", () => {
  it("retire e-mails, téléphones et ICE", () => {
    const r = redact("Contact : 06 12 34 56 78, a.b@cafe.ma, ICE 001234567000089");
    expect(r.count).toBe(3);
    expect(r.text).not.toMatch(/06 12|cafe\.ma|001234567/);
  });
});

describe("paiement simulé", () => {
  it("prix au milieu de la fourchette, arrondi à 50 MAD, commission côté entreprise", () => {
    expect(agreedPrice(900, 1600)).toBe(1250);
    expect(commissionOf(1250, 15)).toBe(188);
  });
});
