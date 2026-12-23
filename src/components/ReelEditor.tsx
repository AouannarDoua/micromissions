"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useActivity } from "./Activity";
import { maxVideoBytes } from "@/lib/reel-media";
import type { ReelCardData } from "./ReelPlayer";

export function ReelEditor({data, preview}: {data: ReelCardData; preview:(draft:ReelCardData)=>void}) {
  const [draft, setDraft] = useState(data);
  const [file, setFile] = useState<File>();
  const [url, setUrl] = useState("");
  const [remove, setRemove] = useState(false);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const router = useRouter();
  useActivity(busy);
  useEffect(()=>{
    if (!file) return;
    const src = URL.createObjectURL(file);
    setUrl(src);
    return ()=>URL.revokeObjectURL(src);
  },[file]);
  const {scene,reel} = draft;
  function field(label:string,value:string,max:number,change:(v:string)=>void) {
    return <label className="grid gap-1" key={label}>{label}
      <textarea required rows={max>150?4:2} maxLength={max} value={value}
        onChange={e=>change(e.target.value)} />
    </label>;
  }
  return <details id="reel-editor" className="w-full">
    <summary className="link">Personnaliser mon Reel</summary>
    <form className="mt-3 grid gap-3" onSubmit={async e=>{
      e.preventDefault();
      if (busy) return;
      const form=e.currentTarget;
      const body=new FormData();
      body.set("draft",JSON.stringify({scene,reel}));
      body.set("remove",String(remove));
      if(file) body.set("video",file);
      setBusy(true);
      setMessage("");
      try {
        const response=await fetch("/api/reels/"+data.missionId,{method:"POST",body});
        const result=await response.json();
        if(!response.ok) { setMessage(result.error || "Enregistrement impossible."); return; }
        const saved={...draft,reel:{...reel,videoKey:result.videoKey??undefined}};
        setDraft(saved);
        preview(saved);
        setFile(undefined);
        setRemove(false);
        form.querySelector<HTMLInputElement>('input[type="file"]')!.value="";
        setMessage("Reel enregistré.");
        router.refresh();
      } catch { setMessage("Échec de l’envoi. Réessayez."); }
      finally { setBusy(false); }
    }}>
      <fieldset disabled={busy} className="grid min-w-0 gap-3">
        <label>Votre vidéo (facultatif)
          <input type="file" accept="video/mp4,video/webm" onChange={e=>{
            const video=e.target.files?.[0];
            setMessage("");
            if(video && (video.size>maxVideoBytes || !["video/mp4","video/webm"].includes(video.type))) {
              e.target.value="";
              setFile(undefined);
              setMessage("Choisissez un MP4 ou WebM de 20 Mo maximum.");
              return;
            }
            setFile(video);
            if(video) setRemove(false);
          }}/>
        </label>
        <p className="small muted">MP4 ou WebM · 20 Mo maximum. Format vertical conseillé. La vidéo remplace la scène, le mode texte reste disponible.</p>
        {file && url && <video controls playsInline className="w-full max-h-80 rounded-xl" src={url}/>}
        {reel.videoKey && !file && <label><input type="checkbox" checked={remove} onChange={e=>setRemove(e.target.checked)}/> Retirer la vidéo et rétablir la scène</label>}
        <h3>Dialogue de la scène</h3>
        {scene.shots.map((shot,i)=>field((i+1)+" · "+shot.characters[shot.speaker].name,shot.line,120,line=>
          setDraft({...draft,scene:{...scene,shots:scene.shots.map((s,j)=>i===j?{...s,line}:s)}})))}
        <h3>Version texte et narration</h3>
        {field("Accroche",reel.hook,80,hook=>setDraft({...draft,reel:{...reel,hook}}))}
        {reel.points.map((v,i)=>field("Point "+(i+1),v,90,value=>setDraft({...draft,reel:{...reel,points:reel.points.map((p,j)=>j===i?value:p)}})))}
        {field("Invitation",reel.cta,60,cta=>setDraft({...draft,reel:{...reel,cta}}))}
        {field("Voix off",reel.voiceover,420,voiceover=>setDraft({...draft,reel:{...reel,voiceover}}))}
        <button type="button" className="btn ghost" onClick={e=>{
          preview({...draft,reel:{...reel,videoKey:undefined}});
          e.currentTarget.closest("details")?.parentElement?.scrollIntoView({block:"start"});
        }}>Prévisualiser le script</button>
        <button className="btn">{busy?"Envoi…":"Enregistrer le Reel"}</button>
      </fieldset>
      <p role="status" className="small">{message}</p>
    </form>
  </details>;
}
