import {describe,it,expect,vi,afterEach} from "vitest";
import {relevance, mutual, preferenceHistory, skillBoosts} from "./hybrid";
import {semanticScores,shadowRanks} from "./ranking-service";
import type {Mission} from "./types";

const m={level:"confirme" as const,duration_days:6,mission_skills:[{skill_id:"machine learning",importance:3},{skill_id:"sql",importance:2}]};
const s={score:0,availability_days:7,skills:{ml:"confirme" as const}};
const challenge=(attempts:number,score:number)=>relevance({...s,challenges:{ml:{attempts,score}}},m);
describe("matching réciproque",()=>{
  it("calcul symétrique borné",()=>{
    expect(mutual(100,10)).toBeCloseTo(18.1818);
    expect(mutual(0,0)).toBe(0);
    expect(mutual(80,90)).toBe(mutual(90,80));
  });
  it("ne donne pas 100 pour la disponibilité seule",()=>{
    expect(relevance(s,{...m,mission_skills:[]}).score).toBe(0);
  });
  it("aucune pénalité pour défi absent",()=>{
    expect(challenge(0,0)).toEqual(relevance(s,m));
    expect(relevance(s,m).parts.some(p=>p.key==="reputation")).toBe(false);
  });
  it("fiabilité croissante avec le nombre de défis pertinents",()=>{
    expect(challenge(12,100).score).toBeGreaterThan(challenge(1,100).score);
    expect(challenge(12,0).score).toBeLessThan(challenge(1,0).score);
    expect(relevance({...s,challenges:{java:{attempts:15,score:100}}},m)).toEqual(relevance(s,m));
  });
  it("les compétences multilingues correspondent",()=>{
    expect(relevance({...s,skills:{"تعلم الآلة":"expert"}},m).common).toEqual(["machine learning"]);
  });
  it("l’échéance stricte prime sur le modèle",()=>{
    expect(relevance(s,{...m,firm_deadline:true,duration_days:9},{semantic:1}).excluded).toBe(true);
  });
  it("l’intérêt privé modifie uniquement le côté étudiant",()=>{
    const normal=relevance(s,m),like=relevance({...s,interests:{ml:1}},m),skip=relevance({...s,interests:{ml:-1}},m);
    expect(like.score).toBeGreaterThan(normal.score);
    expect(skip.score).toBeLessThan(normal.score);
    expect(like.employer).toBe(skip.employer);
  });
  it("les vues, votes répétés et annulations ne gonflent pas les préférences",()=>{
    const row={mission_id:"m",skills:["ml"],action:"like"};
    expect(preferenceHistory([{...row,action:"view"},row,row]).interests.ml).toBe(1);
    expect(preferenceHistory([{...row,action:"reset"},row]).interests.ml).toBeUndefined();
  });
  it("vérifie les contributions et les bornes",()=>{
    for(let i=0;i<=100;i++){
      const r=relevance({...s,score:i,interests:{sql:i-50},challenges:{ml:{attempts:i,score:i}}},m,{cosine:i/100});
      expect(r.parts.reduce((a,b)=>a+b.points,0)).toBeCloseTo(r.score,5);
      expect(r.parts.reduce((a,b)=>a+b.max,0)).toBeCloseTo(100,5);
      expect(r.parts.every(p=>p.points<=p.max && p.points>=0)).toBe(true);
      expect(r.score).toBeGreaterThanOrEqual(0);
      expect(r.score).toBeLessThanOrEqual(100);
    }
  });
  it("recalcule le gain contrefactuel",()=>{
    const improved=relevance({...s,skills:{...s.skills,sql:"debutant"}},m);
    expect(skillBoosts(s,m)[0].gain).toBeCloseTo(improved.score-relevance(s,m).score,1);
  });
  it("ignore les vecteurs invalides",()=>{
    expect(relevance(s,m,{cosine:NaN})).toEqual(relevance(s,m));
  });
  afterEach(()=>{vi.unstubAllGlobals();vi.unstubAllEnvs()});
  it("reste fonctionnel hors ligne",async()=>{
    vi.stubEnv("MATCH_BGE","1");vi.stubEnv("MATCH_SHADOW","1");
    vi.stubGlobal("fetch",vi.fn().mockRejectedValue(new Error("offline")));
    expect(await shadowRanks([{features:[0]}])).toEqual([]);
    expect((await semanticScores(["ml"],[{id:"1",title:"ML"} as Mission])).size).toBe(0);
  });
  it("classe les prédictions expérimentales sans modifier les scores",async()=>{
    vi.stubEnv("MATCH_SHADOW","1");
    vi.stubGlobal("fetch",vi.fn().mockResolvedValue({ok:true,json:async()=>({scores:[-1,3]})}));
    expect(await shadowRanks([{features:[]},{features:[]}])).toEqual([1,0]);
  });
});
