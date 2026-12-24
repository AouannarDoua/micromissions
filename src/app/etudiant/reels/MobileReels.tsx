"use client";

import {useEffect, useRef, useState} from "react";
import {useRouter} from "next/navigation";
import Link from "@/components/Activity";
import {ReelPlayer, type ReelCardData} from "@/components/ReelPlayer";
import {recordFeedback} from "@/app/feedback";
import {missionPath, swipeDirection} from "@/lib/swipe";
import "./mobile.css";

const paths = {
  heart:"M12 21 3 12C-3 4 7-1 12 6 17-1 27 4 21 12Z",
  share:"M22 2 15 22 10 14 2 9 22 2 10 14",
  back:"M20 12H4m7-7-7 7 7 7",
  sound:"M3 9H7L12 5V19L7 15H3ZM16 9Q19 12 16 15M19 5Q25 12 19 19",
  mute:"M3 9H7L12 5V19L7 15H3ZM16 10L21 15M21 10L16 15",
  next:"M5 9 12 16 19 9",
  prev:"M5 15 12 8 19 15",
  comic:"M3 4H21V20H3ZM12 4V20M12 12H21",
  play:"M6 4 20 12 6 20Z",
};
function Icon({name,filled=false}:{name:keyof typeof paths;filled?:boolean}) {
  return <svg width="26" height="26" viewBox="0 0 24 24" aria-hidden="true" stroke="currentColor" fill={filled?"currentColor":"none"} strokeWidth="1.9" strokeLinejoin="round" strokeLinecap="round"><path d={paths[name]}/></svg>;
}

export default function MobileReels({items,student,decisions,all,page,more}:{
  items:ReelCardData[]; student:string; decisions:Record<string,string|undefined>; all:boolean; page:number; more:boolean
}) {
  const router=useRouter();
  const [id,setId]=useState(items[0].missionId);
  const [votes,setVotes]=useState<Record<string,string>>({});
  const [sound,setSound]=useState(false);
  const [comic,setComic]=useState(false);
  const [notice,setNotice]=useState("");
  const [motion,setMotion]=useState("up");
  const start=useRef<{x:number;y:number;pointer:number}|null>(null);
  const lastTap=useRef(0);
  const storage="mm-swipes-"+student;
  const list=items.filter(i=>all || votes[i.missionId]!=="skip");
  const index=Math.max(0,list.findIndex(i=>i.missionId===id));
  const item=list[index];
  const current=item?.missionId;
  const liked=(votes[current]??decisions[current])==="like";
  useEffect(()=>{
    if(!notice) return;
    const t=setTimeout(()=>setNotice(""),2400);
    return ()=>clearTimeout(t);
  },[notice]);
  useEffect(()=>{
    lastTap.current=0;
    if(!current) return;
    const t=setTimeout(()=>void recordFeedback(current,"view").catch(()=>false),900);
    return ()=>clearTimeout(t);
  },[current]);
  function vote(action:"like"|"reset"|"skip"){
    setVotes(old=>({...old,[current]:action}));
    try {
      const prior=JSON.parse(sessionStorage.getItem(storage)||"{}");
      sessionStorage.setItem(storage,JSON.stringify({...prior,[current]:action}));
    } catch {}
    setNotice(action==="like"?"Mission enregistrée ♥":action==="skip"?"Mission passée":"Retirée des favoris");
    void recordFeedback(current,action).then(ok=>{
      if(!ok) setNotice("Préférence non synchronisée");
    }).catch(()=>setNotice("Préférence non synchronisée"));
  }
  function step(by:number){
    setMotion(by>0?"up":"down");
    if(all && ((index+by>=list.length && more)||(index+by<0 && page>1))){
      router.push("/etudiant/reels?view=all&page="+(page+by));
      return;
    }
    setId(list[(index+by+list.length)%list.length].missionId);
  }
  if(!item) return <Link href="/etudiant/reels?view=all">Toutes les missions</Link>;
  const url=missionPath(current);
  async function share(){
    const href=location.origin+url;
    try {
      if(navigator.share) await navigator.share({title:item.title,url:href});
      else { await navigator.clipboard.writeText(href); setNotice("Lien copié"); }
    } catch(e) { if((e as Error).name!=="AbortError") setNotice("Partage indisponible"); }
  }
  return <section className="phone-reels" aria-label="Reels de missions">
    <div key={current} className={"phone-frame "+motion}
      onPointerDown={e=>{
        if(!e.isPrimary||e.button!==0||(e.target as Element).closest("button,a,.bd-strip")) return;
        if(e.target instanceof HTMLVideoElement && e.clientY>e.target.getBoundingClientRect().bottom-55) return;
        start.current={x:e.clientX,y:e.clientY,pointer:e.pointerId};
        e.currentTarget.setPointerCapture(e.pointerId);
      }}
      onPointerCancel={()=>{start.current=null}}
      onPointerUp={e=>{
        const from=start.current;
        start.current=null;
        if(!from||from.pointer!==e.pointerId) return;
        const x=e.clientX-from.x,y=e.clientY-from.y;
        if(Math.abs(y)>55 && Math.abs(y)>Math.abs(x)*1.25) return step(y<0?1:-1);
        const action=swipeDirection(x,y);
        if(action==="skip"){if(!all&&!liked) vote("skip");step(1);}
        else if(action==="like"){if(!liked) vote("like");router.push(url);}
        else if(Math.hypot(x,y)<12){
          const now=Date.now();
          if(now-lastTap.current<320&&!liked) vote("like");
          lastTap.current=now;
        }
      }}>
      <ReelPlayer data={item} active voiceOn={sound} mode={comic?"texte":"scene"}>
        <Link className="phone-open" href={url}>{item.applied?"Candidature envoyée · Voir":item.unavailable?"Voir la mission":"Voir et postuler"} →</Link>
      </ReelPlayer>
    </div>
    <nav aria-label="Fil des Reels">
      <Link href="/etudiant" aria-label="Retour aux missions"><Icon name="back"/></Link>
      <Link href="/etudiant/reels" aria-current={!all?"page":undefined}>Pour vous</Link>
      <Link href="/etudiant/reels?view=all" aria-current={all?"page":undefined}>Toutes</Link>
      <button aria-label="Son" aria-pressed={sound} onClick={()=>setSound(!sound)}><Icon name={sound?"sound":"mute"}/></button>
    </nav>
    <aside aria-label="Actions du Reel">
      <button aria-label="Aimer et enregistrer" aria-pressed={liked} className="heart" onClick={()=>vote(liked?"reset":"like")}><Icon name="heart" filled={liked}/></button>
      <button aria-label="Partager" onClick={share}><Icon name="share"/></button>
      <button aria-label="Bande dessinée" aria-pressed={comic} onClick={()=>setComic(!comic)}><Icon name={comic?"play":"comic"}/></button>
      <button aria-label="Mission précédente" onClick={()=>step(-1)}><Icon name="prev"/></button>
      <span>{index+1} / {list.length}</span>
      <button aria-label="Mission suivante" onClick={()=>step(1)}><Icon name="next"/></button>
    </aside>
    {notice&&<output>{notice}</output>}
  </section>;
}
