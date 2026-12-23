"use client";
import { useEffect,useRef,useState } from "react";
import { recordFeedback } from "@/app/feedback";

export function Swipe({id,initial,children}:{id:string;initial?:string;children:React.ReactNode}){
  const ref=useRef<HTMLDivElement>(null);
  const start=useRef<[number,number]|null>(null);
  const [vote,setVote]=useState(initial);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState(false);
  useEffect(()=>{
    const node=ref.current;
    if(!node || vote==="skip") return;
    const observer=new IntersectionObserver(entries=>{
      if(entries.some(e=>e.isIntersecting)){
        observer.disconnect();
        void recordFeedback(id,"view").catch(()=>false);
      }
    },{threshold:0.25});
    observer.observe(node);
    return ()=>observer.disconnect();
  },[id,vote]);
  async function choose(action:"like"|"skip"|"reset"){
    if(busy) return;
    setBusy(true);
    try{
      const saved=await recordFeedback(id,action);
      setError(!saved);
      if(saved) setVote(action);
    }catch{setError(true)}finally{setBusy(false)}
  }
  return <div ref={ref} style={{touchAction:"pan-y pinch-zoom"}}
    onPointerDown={e=>{
      start.current=e.button===0 && !(e.target as Element).closest("button,input,textarea,a,summary,form")?[e.clientX,e.clientY]:null;
    }}
    onPointerCancel={()=>{start.current=null}}
    onPointerUp={e=>{
      const from=start.current; start.current=null;
      if(!from || vote==="skip") return;
      const dx=e.clientX-from[0];
      if(Math.abs(dx)>Math.max(75,Math.abs(e.clientY-from[1])*1.6)) void choose(dx>0?"like":"skip");
    }}>
    {vote!=="skip" && children}
    <div className="flex flex-wrap items-center gap-2 py-2">
      {vote!=="skip" && <>
        <button disabled={busy} className="btn ghost sm" onClick={()=>choose("skip")}>← Passer</button>
        <button disabled={busy} aria-pressed={vote==="like"} className="btn sm" onClick={()=>choose("like")}>{vote==="like"?"✓ Intéressé":"Ça m’intéresse →"}</button>
      </>}
      {vote==="skip" && <span className="small muted">Mission passée</span>}
      {(vote==="like"||vote==="skip") && <button disabled={busy} className="link" onClick={()=>choose("reset")}>Annuler</button>}
      {error && <span role="alert">Préférence non enregistrée. Réessayez.</span>}
    </div>
  </div>;
}
