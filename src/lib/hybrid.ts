import { relevance as baseline, canonical, type StudentForMatch, type MissionForMatch, type MatchPart } from "./recommendation";
import { LEVELS, type Level } from "./types";

export type Evidence = {
  challenges?: Record<string, { attempts: number; score: number }>;
  interests?: Record<string, number>;
  decisions?: Record<string, string>;
};
type Learner = StudentForMatch & Evidence;
type Options = { cosine?: number | null; today?: string; semantic?: number };
const clamp = (v: number) => Math.min(1, Math.max(0, v));
const round = (n: number) => Math.round(n * 10) / 10;
export const mutual = (a: number, b: number) => a+b ? 2*a*b/(a+b) : 0;
export function preferenceHistory(rows: {mission_id:string; action:string; skills:string[]}[]) {
  // Newest first. Views carry no preference and repeated votes replace earlier votes.
  const decisions: Record<string,string> = Object.create(null);
  const interests: Record<string,number> = Object.create(null);
  for (const row of rows) {
    if (row.action === "view" || decisions[row.mission_id]) continue;
    decisions[row.mission_id] = row.action;
    if (row.action==="reset") continue;
    for (const id of new Set(row.skills.map(canonical)))
      interests[id] = (interests[id] ?? 0) + (row.action === "like" ? 1 : -0.35);
  }
  return { decisions, interests };
}

export function relevance(s: Learner, m: MissionForMatch, opts: Options = {}) {
  const base = baseline(s,m,opts);
  if (base.excluded) return { ...base, employer:0, student:0, features: [] as number[] };
  const needs = new Map<string,number>();
  for (const k of m.mission_skills) {
    const key = canonical(k.skill_id);
    needs.set(key, Math.max(needs.get(key) ?? 0, k.importance === 1 ? 0.4 : 1));
  }
  const levels = new Map<string,number>();
  for (const [k,v] of Object.entries(s.skills))
    levels.set(canonical(k),Math.max(levels.get(canonical(k)) ?? 0,LEVELS.indexOf(v)+1));
  const tests = new Map(Object.entries(s.challenges ?? {}).map(([id,t])=>[canonical(id),t]));
  let total=0, covered=0, experience=0, evidence=0, confidence=0, preference=0;
  const explicit = new Set(s.preferences?.map(canonical));
  for (const [id,w] of needs) {
    total+=w;
    const level=levels.get(id) ?? 0;
    if (level) {
      covered+=w;
      experience+=w*clamp(level/(LEVELS.indexOf(m.level)+1));
    }
    const t=tests.get(id);
    if (t && t.attempts>0 && Number.isFinite(t.score)) {
      const reliability=w*t.attempts/(t.attempts+3);
      evidence+=reliability*clamp(t.score/100);
      confidence+=reliability;
    }
    preference+=w*(explicit.has(id)?1:Math.tanh((s.interests?.[id] ?? 0)/2));
  }
  const ratio=(key:MatchPart["key"])=>{
    const part=base.parts.find(p=>p.key===key);
    return part ? clamp(part.points/part.max) : 0;
  };
  const skill=covered/(total||1), level=experience/(covered||1);
  const portfolio=ratio("portfolio"), availability=ratio("disponibilite");
  const semantic=Number.isFinite(opts.semantic) ? clamp(opts.semantic!) :
    Number.isFinite(opts.cosine) ? clamp(opts.cosine!) : null;
  if(!total && semantic===null) return {...base,score:0,parts:[],employer:0,student:0,
    why:"Informations insuffisantes pour évaluer cette mission",features:[0,-1,-1,-1,-1,-1,-1,.5]};
  const performance=confidence ? evidence/confidence : null;
  const interest=clamp(0.5+0.5*preference/(total||1));
  const reputation=s.score>0 ? clamp(s.score/100) : null;
  // Each row has separate employer and student weights. Unknown evidence is omitted.
  type Row=[MatchPart["key"],string,number|null,number,number];
  const rows:Row[]=[
    ["competences","Compétences",total?skill:null,30,20],
    ["affinite","Proximité sémantique",semantic,15,25],
    ["performance","Défis techniques",performance,25*confidence/(total||1),5*confidence/(total||1)],
    ["portfolio","Projet validé",s.portfolio?.length && total?portfolio:null,20,10],
    ["disponibilite","Disponibilité",s.availability_days==null?null:availability,5,15],
    ["niveau","Niveau par compétence",covered?level:null,5,5],
    ["reputation","Réputation",reputation,5,0],
    ["localite","Intérêts et préférences",preference?Number(preference>0):null,0,10*Math.abs(preference)/(total||1)],
  ];
  if (m.onsite && s.city && m.city) rows.push(["ville","Déplacement local",Number(canonical(s.city)===canonical(m.city)),0,5]);
  const active=rows.filter(r=>r[2]!==null);
  const sum=(i:3|4)=>active.reduce((n,r)=>n+r[i],0);
  const a=sum(3)||1,b=sum(4)||1;
  const side=(i:3|4)=>100*active.reduce((n,r)=>n+r[i]*r[2]!,0)/(i===3?a:b);
  const employer=side(3),student=side(4);
  const score=round(mutual(employer,student));
  // H(A,B) = A*B/(A+B) + B*A/(A+B). Allocate each side back to its criteria.
  const factor=employer+student ? student/(employer+student) : 0.5;
  // Apportion earned and unearned tenths separately so totals agree and points never exceed max.
  const weights=active.map(([, , ,x,y])=>1000*(factor*x/a+(1-factor)*y/b));
  const allocate=(values:number[],target:number)=>{
    const units=values.map(Math.floor);
    const left=target-units.reduce((n,u)=>n+u,0);
    const order=values.map((v,i)=>({i,f:v-units[i]})).sort((x,y)=>y.f-x.f);
    for(const {i} of order.slice(0,Math.max(0,left))) units[i]++;
    return units;
  };
  const earned=allocate(weights.map((w,i)=>w*active[i][2]!),Math.round(score*10));
  const lost=allocate(weights.map((w,i)=>w*(1-active[i][2]!)),1000-Math.round(score*10));
  const parts:MatchPart[]=active.map(([key,label],i)=>({
    key,label,points:earned[i]/10,max:(earned[i]+lost[i])/10,
  })).filter(p=>p.max>0);
  const why=[base.common.length+" compétence(s) commune(s)",
    performance!==null && "défis pertinents "+Math.round(performance*100)+"/100",
    portfolio>0 && "projet validé pertinent",
    s.availability_days==null?"disponibilité inconnue":availability?"durée compatible":"durée trop longue",
    semantic!==null && "similarité sémantique incluse",
    preference!==0 && "préférences prises en compte",
    base.missing.length>0 && "à compléter : "+base.missing.slice(0,3).join(", ")].filter(Boolean).join(" · ");
  return {...base, score, parts, why, employer:round(employer), student:round(student),
    features:[skill,semantic??-1,performance??-1,s.portfolio?.length?portfolio:-1,
      s.availability_days==null?-1:availability,covered?level:-1,reputation??-1,interest]};
}

export function skillBoosts(s:Learner,m:MissionForMatch,opts:Options={}){
  const r=relevance(s,m,opts);
  return r.missing.map(skill=>{
    const skills={...s.skills,[skill]:"debutant" as Level};
    return {skill,gain:round(relevance({...s,skills},m,opts).score-r.score)};
  }).filter(x=>x.gain>0);
}
