import { redact } from "./ai/redact";
import type { Mission } from "./types";

async function predict(route:"rank"|"semantic",body:unknown,n:number){
  try{
    const res=await fetch("http://127.0.0.1:8765/"+route,{
      method:"POST",cache:"no-store",redirect:"error",headers:{"Content-Type":"application/json"},
      body:JSON.stringify(body),signal:AbortSignal.timeout(route==="rank"?1000:4000)
    });
    if(!res.ok) return null;
    const values=(await res.json()).scores;
    if(!Array.isArray(values)||values.length!==n||!values.every(Number.isFinite)) return null;
    return values as number[];
  }catch{return null}
}

export async function semanticScores(skills:string[],missions:Mission[]){
  const out=new Map<string,number>();
  if(process.env.MATCH_BGE!=="1"||!missions.length||!skills.length) return out;
  const docs=missions.slice(0,200);
  const scores=await predict("semantic",{
    query:skills.join(", ").slice(0,600),
    documents:docs.map(m=>redact([m.title,m.summary,...(m.mission_skills??[]).map(k=>k.skill_id)].join(" ")).text.slice(0,600))
  },docs.length);
  scores?.forEach((v,i)=>{if(v>=0&&v<=1)out.set(docs[i].id,v)});
  return out;
}

// Research mode only. Never blend a simulated model into a real user's score.
export async function shadowRanks(rows:{features:number[]}[]){
  if(process.env.MATCH_SHADOW!=="1"||!rows.length) return [];
  const scores=await predict("rank",{rows:rows.slice(0,200).map(r=>r.features)},Math.min(200,rows.length));
  if(!scores) return [];
  return scores.map((score,index)=>({index,score})).sort((a,b)=>b.score-a.score).map(r=>r.index);
}
