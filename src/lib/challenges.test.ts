import { describe, expect, it } from "vitest";
import { normalizeChallenge, type GeneratedChallenge } from "./ai/challenge";
import { uncoveredSkills, aggregateScores, gradeAnswer, manualChallengeSchema, performanceScore, pickMission, PRIOR_SCORE, type DomainScore } from "./challenges";
import { mainDomain, talentMatch, type TalentInput } from "./talents";

it("cible les compétences sans défi actif ni brouillon, y compris après retrait",()=>{
  const skills=["python","sql","excel","figma"].map(id=>({id}));
  const rows=[{skill_id:"python",status:"actif"},{skill_id:"sql",status:"a_valider"},{skill_id:"excel",status:"retire"}];
  expect(uncoveredSkills(skills,rows)).toEqual([{id:"excel"},{id:"figma"}]);
});

describe("correction d'un défi", () => {
  const base = { correctIndex: 2, durationSeconds: 20 };
  it("récompense la justesse d'abord, la rapidité ensuite", () => {
    expect(gradeAnswer({ ...base, choice: 2, elapsedMs: 0 }).points).toBe(100);
    expect(gradeAnswer({ ...base, choice: 2, elapsedMs: 20_000 }).points).toBe(80);
    expect(gradeAnswer({ ...base, choice: 1, elapsedMs: 0 })).toMatchObject({ correct: false, points: 0 });
  });
  it("accepte la marge réseau puis compte la réponse comme hors délai", () => {
    expect(gradeAnswer({ ...base, choice: 2, elapsedMs: 21_900 })).toMatchObject({ correct: true, responseMs: 20_000 });
    expect(gradeAnswer({ ...base, choice: 2, elapsedMs: 22_100 })).toMatchObject({ correct: false, choice: null, points: 0 });
  });
});

describe("score de performance", () => {
  it("reste prudent avec peu de réponses", () => {
    expect(performanceScore([])).toBe(PRIOR_SCORE);
    const one = performanceScore([{ points: 100, difficulty: "debutant" }]);
    const ten = performanceScore(Array(10).fill({ points: 90, difficulty: "debutant" }));
    expect(one).toBeLessThan(ten);
  });
  it("donne plus de poids aux défis difficiles", () => {
    const hard = performanceScore([{ points: 100, difficulty: "expert" }, { points: 0, difficulty: "debutant" }]);
    const easy = performanceScore([{ points: 0, difficulty: "expert" }, { points: 100, difficulty: "debutant" }]);
    expect(hard).toBeGreaterThan(easy);
  });
  it("regroupe par domaine et par compétence", () => {
    const a = { domain: "data", difficulty: "debutant" as const, points: 90, correct: true, response_ms: 5000 };
    const rows = aggregateScores([{ ...a, skill_id: "sql" }, { ...a, skill_id: "excel", points: 0, correct: false, response_ms: 15_000 }]);
    expect(rows.find((r) => r.scope === "domaine")).toMatchObject({ key: "data", attempts: 2, correct: 1, avg_ms: 10_000 });
    expect(rows.filter((r) => r.scope === "competence").map((r) => r.key)).toEqual(["sql", "excel"]);
  });
});

describe("mission associée au défi", () => {
  const domains: Record<string, string> = { sql: "data", excel: "data", figma: "design" };
  const missions = [
    { id: "design", mission_skills: [{ skill_id: "figma", importance: 3 }] },
    { id: "excel", mission_skills: [{ skill_id: "excel", importance: 3 }] },
    { id: "sql", mission_skills: [{ skill_id: "sql", importance: 1 }] },
  ];
  const pick = (c: { mission_id: string | null; skill_id: string; domain: string }, list = missions) => pickMission(c, list, (id) => domains[id])?.id;
  it("préfère sa propre mission, puis la compétence, puis le domaine", () => {
    expect(pick({ mission_id: "design", skill_id: "sql", domain: "data" })).toBe("design");
    expect(pick({ mission_id: "fermee", skill_id: "sql", domain: "data" })).toBe("sql");
    expect(pick({ mission_id: null, skill_id: "python", domain: "data" })).toBe("excel");
  });
  it("ne présente rien quand aucune mission ne correspond", () => {
    expect(pick({ mission_id: null, skill_id: "seo", domain: "marketing" })).toBeUndefined();
  });
});

describe("matching des talents", () => {
  const sc = (key: string, score: number, attempts = 4): DomainScore => ({ key, score, attempts, correct: score > 50 ? attempts : 0, avg_ms: 8000 });
  const mission = { duration_days: 5, mission_skills: [{ skill_id: "sql", importance: 3, domain: "data" }, { skill_id: "figma", importance: 1, domain: "design" }] };
  const base: TalentInput = { domains: {}, skills: {}, declared: [], reputation: 0, availability_days: 10 };
  const proven: TalentInput = { ...base, domains: { data: sc("data", 85) }, skills: { sql: sc("sql", 85) } };

  it("trouve le domaine principal selon l'importance", () => expect(mainDomain(mission.mission_skills)).toBe("data"));
  it("classe la compétence démontrée devant la compétence seulement déclarée", () => {
    const talker = { ...base, declared: ["sql", "figma"], reputation: 100, domains: { data: sc("data", 50) }, skills: { sql: sc("sql", 40) } };
    expect(talentMatch(proven, mission).score).toBeGreaterThan(talentMatch(talker, mission).score);
  });
  it("exige assez de défis et un score suffisant", () => {
    expect(talentMatch(proven, mission).eligible).toBe(true);
    expect(talentMatch({ ...proven, domains: { data: sc("data", 85, 2) } }, mission).eligible).toBe(false);
    expect(talentMatch({ ...proven, domains: { data: sc("data", 45) } }, mission).eligible).toBe(false);
    expect(talentMatch({ ...base, declared: ["sql"] }, mission).eligible).toBe(false);
  });
  it("affiche des points cohérents avec le total", () => {
    const r = talentMatch(proven, mission);
    expect(r.parts.reduce((a, p) => a + p.max, 0)).toBe(100);
    expect(Math.abs(r.parts.reduce((a, p) => a + p.points, 0) - r.score)).toBeLessThan(1);
    expect(r).toMatchObject({ proven: ["sql"], missing: ["figma"] });
  });
});

describe("défi généré par l'IA", () => {
  const quiz: GeneratedChallenge = { kind: "quiz", teaser: "Un teaser", prompt: "Une question ?", options: ["a", "b", "c", "d"], correctIndex: 0, explanation: "Parce que a.", language: null, chart: null };
  it("mélange les réponses en gardant la bonne", () => {
    for (const r of [0, 0.3, 0.7, 0.99]) {
      const d = normalizeChallenge(quiz, () => r)!;
      expect(d.options[d.correct_index]).toBe("a");
      expect([...d.options].sort()).toEqual(["a", "b", "c", "d"]);
    }
  });
  it("garde l'ordre des lignes d'un code, même avec des lignes identiques", () => {
    const d = normalizeChallenge({ ...quiz, kind: "bug", options: ["if (x) {", "}", "}"], correctIndex: 2, language: "JavaScript" });
    expect(d).toMatchObject({ options: ["if (x) {", "}", "}"], correct_index: 2 });
  });
  it("refuse un défi injouable", () => {
    expect(normalizeChallenge({ ...quiz, correctIndex: 4 })).toBeNull();
    expect(normalizeChallenge({ ...quiz, options: ["a", "A ", "b"] })).toBeNull();
    expect(normalizeChallenge({ ...quiz, kind: "graphique" })).toBeNull();
  });
});

describe("défi écrit par l'entreprise", () => {
  const form = { kind: "bug", skill_id: "sql", teaser: "Une accroche", prompt: "Quelle ligne est fautive ?", options: "a {\r\n  b;\r\n\r\n}", correct: "2", explanation: "Une explication assez longue." };
  it("lit une réponse par ligne et garde l'indentation du code", () => {
    expect(manualChallengeSchema.parse(form)).toMatchObject({ options: ["a {", "  b;", "}"], correct: 2 });
  });
  it("refuse une bonne réponse hors liste, un doublon ou une réponse unique", () => {
    expect(manualChallengeSchema.safeParse({ ...form, correct: "4" }).success).toBe(false);
    expect(manualChallengeSchema.safeParse({ ...form, correct: "" }).success).toBe(false);
    expect(manualChallengeSchema.safeParse({ ...form, kind: "quiz", options: "Oui\noui " , correct: "1" }).success).toBe(false);
    expect(manualChallengeSchema.safeParse({ ...form, options: "seule", correct: "1" }).success).toBe(false);
  });
});
