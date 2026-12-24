"use client";

import MobileReels from "./MobileReels";
import { useRouter } from "next/navigation";
import { missionPath } from "@/lib/swipe";
import { FormActivity } from "@/components/Activity";
import { useEffect, useState } from "react";
import { Swipe, SwipeFeed } from "@/components/Swipe";
import Link from "@/components/Activity";
import { applyToMission } from "@/app/actions";
import { ModeToggle, ReelPlayer, type ReelCardData, type ReelMode } from "@/components/ReelPlayer";

export function ReelsFeed({ items, student, decisions, all, page, more }: { page:number; more:boolean; all:boolean; items: ReelCardData[]; student: string; decisions: Record<string, string | undefined> }) {
  const [cursor,setCursor]=useState(0);
  const index=cursor%items.length;
  const router=useRouter();
  const [voiceOn, setVoiceOn] = useState(false);
  const [mode, setMode] = useState<ReelMode>("scene");
  useEffect(() => () => window.speechSynthesis?.cancel(), []);

  const [mobile,setMobile]=useState(false);
  useEffect(()=>{
    const mq=window.matchMedia("(max-width: 767px)");
    const sync=()=>setMobile(mq.matches);
    sync();
    mq.addEventListener("change",sync);
    return ()=>mq.removeEventListener("change",sync);
  },[]);
  if(mobile) return <MobileReels {...{items,student,decisions,all,page,more}}/>;
  function renderItem(it:ReelCardData) {
    return (
            <ReelPlayer key={it.missionId} data={it} active voiceOn={voiceOn} mode={mode}>
              {it.applied ? <p className="small">Candidature envoyée</p> : it.unavailable ? null : <details className="reel-apply">
                <summary className="btn sm">Postuler</summary>
                <form action={applyToMission} className="grid gap-2">
                  <input type="hidden" name="missionId" value={it.missionId} />
                  <input type="hidden" name="back" value="/etudiant/reels" />
                  <textarea name="message" required minLength={10} aria-label="Votre message" defaultValue="Bonjour, votre mission correspond à mes compétences. Je peux livrer dans les délais indiqués." />
                  <button className="btn sm" type="submit">Envoyer ma candidature</button>
                <FormActivity /></form>
              </details>}
            </ReelPlayer>
    );
  }
  return (
    <div className="reels-wrap">
      <div className="reels-bar">
        <Link className="btn ghost sm" href="/etudiant">← Liste</Link>
        <ModeToggle mode={mode} onChange={setMode} />
        <button type="button" className="btn sm" onClick={() => setVoiceOn((v) => !v)} aria-pressed={voiceOn}>
          {voiceOn ? "Son activé" : "Activer le son"}
        </button>
      </div>
      <div className="w-full min-w-0 max-w-[420px]">
        {all ? <>
          <p className="small muted mb-2" role="status">Mission {index+1} / {items.length}</p>
          <Swipe key={cursor+"-"+items[index].missionId} id={items[index].missionId} replay single={items.length===1}
            choose={action=>action==="skip" ? setCursor(n=>n+1) : router.push(missionPath(items[index].missionId))}>
            {renderItem(items[index])}
          </Swipe>
        </> : <SwipeFeed student={student} cards={items.map(it => ({ id: it.missionId, title: it.title, initial: decisions[it.missionId] }))}>
          {items.map(renderItem)}
        </SwipeFeed>}

      </div>
    </div>
  );
}
