import {test,expect} from "vitest";
import {mkdirSync,writeFileSync} from "node:fs";
import {relevance} from "../src/lib/hybrid";
import {relevance as original} from "../src/lib/recommendation";
import {talentMatch} from "../src/lib/talents";
import {LEVELS,levelOf,type Level} from "../src/lib/types";

test.runIf(process.env.MATCH_SIMULATE==="1")("write deterministic synthetic query groups",()=>{
  let seed=412;
  const random=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
  const noisy=(x:number,scale:number)=>Math.max(0,Math.min(1,x+scale*(random()-.5)));
  const groups=[];
  const domain="tech";
  const student=()=>({
    ability:Array.from({length:10},()=>random()), tastes:Array.from({length:10},()=>random()),
    days:1+Math.floor(random()*14),history:random(), reliability:random()
  });
  const mission=()=>{
    const k=Math.floor(random()*10);
    return {keys:[k,(k+1)%10,(k+4)%10],days:1+Math.floor(random()*12),difficulty:Math.floor(3*random())};
  };
  for(let q=0;q<400;q++){
    const fixedS=student(), fixedM=mission();
    const candidates=[];
    const observedSeed=(seed ^ 0x6d2b79f5)>>>0;
    for(let j=0;j<20;j++){
      const s=q%2?student():fixedS, m=q%2?fixedM:mission();
      const ability=(2*s.ability[m.keys[0]]+s.ability[m.keys[1]]+s.ability[m.keys[2]])/4;
      const desire=(s.tastes[m.keys[0]]+s.tastes[m.keys[1]])/2;
      const time=s.days>=m.days;
      // Latent outcome defined before observing noisy declarations, tests or embeddings.
      const quality=ability*0.54+desire*0.23+Number(time)*0.14+s.reliability*0.09-m.difficulty*.055;
      const truth=noisy(quality,.14);
      const label=truth>.69?3:truth>.56?2:truth>.43?1:0;
      const resume=seed;
      if(q%2===0)seed=observedSeed;
      const skills:Record<string,Level>={}, interests:Record<string,number>={};
      const challenges:Record<string,{attempts:number;score:number;correct:number;avg_ms:number;key:string}>={};
      const past:string[]=[];
      s.ability.forEach((a,i)=>{
        const id="k"+i;
        if(noisy(a,.65)>.45)skills[id]=LEVELS[Math.min(2,Math.floor(noisy(a,.6)*3))];
        if(s.history>.2 && random()<.8) interests[id]=(noisy(s.tastes[i],.5)-.5)*6;
        if(s.history>.25 && random()<.65){
          const score=Math.round(100*noisy(a,.4));
          challenges[id]={attempts:6,score,correct:Math.round(score*.06),avg_ms:8000,key:id};
        }
        if(s.history>.35 && noisy(a,.48)>.55)past.push(id);
      });
      const score=s.history>.35?Math.round(100*noisy(s.reliability,.55)):0;
      if(q%2===0)seed=resume;
      const profile={skills,score,availability_days:s.days,challenges,interests:q%2?{}:interests,
        portfolio:past.length?[{skills:past,title:"sim",contribution:"sim"}]:[]};
      const needs={level:LEVELS[m.difficulty],duration_days:m.days,
        mission_skills:m.keys.map((i,index)=>({skill_id:"k"+i,importance:3-index,domain}))};
      const cosine=random()<.2?null:.65+.25*noisy((ability+desire)/2,.55);
      const r=relevance(profile,needs,{cosine});
      const old=original(profile,needs,{cosine});
      const lv=LEVELS.indexOf(levelOf(score)), delta=m.difficulty-lv;
      const c=needs.mission_skills.reduce((n,k)=>n+(skills[k.skill_id]?k.importance:0),0)/6;
      const doua=delta>=2?-1:Math.round((cosine===null?50:40)*c+(cosine===null?20:15)*(delta<=0?1:.5)+.15*score+15*Number(time)+(cosine===null?0:15*(cosine-.65)/.25));
      const tested=Object.values(challenges);
      const stat={key:domain,attempts:tested.length*6,score:tested.reduce((n,t)=>n+t.score,0)/(tested.length||1),correct:0,avg_ms:8000};
      const talent=talentMatch({domains:{tech:stat},skills:challenges,declared:Object.keys(skills),reputation:score,availability_days:s.days},needs);
      candidates.push({x:r.features,label,doua,original:old.score,challenge:talent.eligible?talent.score:-1,hybrid:r.score});
    }
    groups.push({direction:q%2?"company":"student",candidates});
  }
  expect(groups.length).toBe(400);
  mkdirSync("ranking/private",{recursive:true});
  writeFileSync("ranking/private/simulation.json",JSON.stringify(groups));
},30000);
