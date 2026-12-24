"use client";

import { useActivity } from "@/components/Activity";
import { Children, useTransition, useEffect, useRef, useState, type ReactNode } from "react";
import Link from "@/components/Activity";
import { useRouter } from "next/navigation";
import { recordFeedback } from "@/app/feedback";
import { deckState, reelState, missionPath, swipeDirection } from "@/lib/swipe";

type Card = { id: string; title: string; initial?: string };
type Vote = "like" | "skip" | "reset";

export function SwipeFeed({ student, cards, children }: {
  student: string; cards: Card[]; children: ReactNode;
}) {
  const router = useRouter();
  const [opening, navigateToMission] = useTransition();
  useActivity(opening);
  const [local, setLocal] = useState<Record<string, Vote>>({});
  const [last, setLast] = useState<Card | null>(null);
  const [offline, setOffline] = useState(false);
  const storageKey = "mm-swipes-" + student;
  useEffect(() => {
    try { setLocal(JSON.parse(sessionStorage.getItem(storageKey) || "{}") ?? {}); }
    catch { /* Storage is optional. */ }
  }, [storageKey]);

  function decide(card: Card, action: Vote, navigate=true) {
    const { id } = card;
    const next = { ...local, [id]: action };
    setLocal(next);
    try { sessionStorage.setItem(storageKey, JSON.stringify(next)); } catch { setOffline(true); }
    if (action === "skip") setLast({...card, initial:local[id] ?? card.initial});
    else if (last?.id === id) setLast(null);
    if (navigate && action === "like") navigateToMission(() => router.push(missionPath(id)));
    void recordFeedback(id, action).then(saved => {
      if (!saved) setOffline(true);
    }).catch(() => setOffline(true));
  }

  const content = Children.toArray(children);
  const [cursor, setCursor] = useState(0);
  const [advanced,setAdvanced]=useState<Set<string>>(()=>new Set());
  const deck = deckState(cards, local, advanced);
  const { count, saved } = deck;
  const { replay, position, index: current } = reelState(deck, cursor);
  const isSaved = current !== null && saved.includes(current);
  const active=current===null ? null : cards[current];
  return <div className="grid min-w-0 gap-3">
    <div className="flex flex-wrap items-center justify-between gap-2 small">
      <span role="status">{replay ? `Reels enregistrés · ${position + 1} / ${saved.length}` : `${count} mission${count === 1 ? "" : "s"} à découvrir`}</span>
      {last && <button type="button" className="link" onClick={()=>decide(last,"reset",false)}>↶ Annuler le dernier passage</button>}
    </div>
    {active && current!==null ? (
      <Swipe key={active.id + ":" + cursor} id={active.id} replay={isSaved} single={replay && saved.length === 1} choose={action=>{
        if (!replay && (action==="like" || isSaved)) setAdvanced(prev=>new Set(prev).add(active.id));
        if (!isSaved) return decide(active, action);
        if (!replay && action==="skip") return;
        if (action === "skip") setCursor(n => n + 1);
        else navigateToMission(() => router.push(missionPath(active.id)));
      }}>
        {content[current]}
      </Swipe>
    ) : <p className="small muted" role="status">Vous avez parcouru toutes les missions de cette sélection.</p>}
    {saved.length>0 && <details>
      <summary>Missions enregistrées ({saved.length})</summary>
      {saved.map(i=><div key={cards[i].id} className="flex items-center justify-between gap-3 py-2">
        <Link className="link" href={missionPath(cards[i].id)}>{cards[i].title}</Link>
        <button type="button" className="btn ghost sm" onClick={()=>decide(cards[i],"reset",false)}>Retirer</button>
      </div>)}
    </details>}
    {offline && <p className="small muted" role="status">Préférences non synchronisées. Elles restent disponibles dans cet onglet.</p>}
  </div>;
}

export function Swipe({id,children,choose,replay,single}:{
  replay:boolean; single:boolean;
  id:string; children:ReactNode; choose:(action:"like"|"skip")=>void;
}) {
  const left = replay ? (single ? "Rejouer" : "Suivant") : "Passer";
  const ref=useRef<HTMLDivElement>(null);
  const start=useRef<{pointer:number;x:number;y:number}|null>(null);
  const [drag,setDrag]=useState(0);
  useEffect(()=>{
    const node=ref.current;
    if(!node || !window.IntersectionObserver) return;
    const observer=new IntersectionObserver(entries=>{
      if(entries.some(e=>e.isIntersecting)){
        observer.disconnect();
        void recordFeedback(id,"view").catch(()=>false);
      }
    },{threshold:0.25});
    observer.observe(node);
    return ()=>observer.disconnect();
  },[id]);
  function cancel(){ start.current=null; setDrag(0); }
  return <div className="mission-deck min-w-0 overflow-clip">
    <div ref={ref} className="relative" style={{touchAction:"pan-y pinch-zoom",userSelect:"none"}}
      onPointerDown={e=>{
        if(!e.isPrimary || e.button!==0 || (e.target as Element).closest("video,button,input,textarea,a,summary,form,select,[contenteditable]")) return;
        start.current={pointer:e.pointerId,x:e.clientX,y:e.clientY};
        e.currentTarget.setPointerCapture?.(e.pointerId);
      }}
      onPointerMove={e=>{
        const from=start.current;
        if(!from || from.pointer!==e.pointerId) return;
        const dx=e.clientX-from.x,dy=e.clientY-from.y;
        if(Math.abs(dy)>12 && Math.abs(dy)>Math.abs(dx)) return cancel();
        setDrag(Math.max(-110,Math.min(110,dx)));
      }}
      onPointerCancel={cancel} onLostPointerCapture={cancel}
      onPointerUp={e=>{
        const from=start.current;
        cancel();
        if(!from || from.pointer!==e.pointerId) return;
        const action=swipeDirection(e.clientX-from.x,e.clientY-from.y);
        if(action) choose(action);
      }}>
      {Math.abs(drag)>16 && <span aria-hidden className="absolute inset-y-0 flex items-center px-2 font-semibold"
        style={{[drag>0?"left":"right"]:0,color:drag>0?"var(--good)":"var(--ink)"}}>
        {drag>0?"Ouvrir →":"← " + left}
      </span>}
      <div className="relative motion-safe:transition-transform" style={{
        transform:"translateX("+drag+"px)",transitionDuration:drag?"0ms":"150ms"
      }}>{children}</div>
    </div>
    <div className="flex flex-wrap items-center justify-between gap-2 py-2">
      <button type="button" className="btn ghost sm" onClick={()=>choose("skip")}>← {left}</button>
      <button type="button" className="btn sm" onClick={()=>choose("like")}>{replay ? "Ouvrir" : "Enregistrer et ouvrir"} →</button>
    </div>
  </div>;
}
