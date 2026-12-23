"use client";
import { useActivity } from "@/components/Activity";
import { MissionCover } from "@/components/MissionCover";
import { coverSpec } from "@/lib/cover";

import { useEffect, useRef, useState, useTransition } from "react";
import { publishMission } from "@/app/actions";
import {emptyTerms, type Terms} from "@/lib/mission-terms";
import { missionDraftSchema, type DraftResponse, type MissionDraft } from "@/lib/ai/schema";
import type { MockupSpec } from "@/lib/ai/mockup";
import { MockupRenderer } from "@/components/MockupRenderer";
import { LEVELS, LEVEL_LABEL, mad, type Level, type Skill } from "@/lib/types";

const EXAMPLES = [
  { label: "Logo pour un café", text: "Je tiens un café à Casablanca et je veux un logo moderne pour remplacer l'ancien, avec des couleurs chaudes. On ouvre une deuxième adresse dans un mois." },
  { label: "Analyse des ventes", text: "On a un fichier Excel avec nos ventes de l'année. On aimerait comprendre quels produits marchent le mieux et avoir un tableau de bord simple à mettre à jour chaque mois." },
  { label: "En darija", text: "bghit chi wahed ydir lina site web sghir l café dyalna, fih menu w formulaire bach nas yreserviw tabla." },
  { label: "Besoin trop vague", text: "J'ai besoin d'aide pour mon entreprise." },
];

interface Grid { mission_type: string; level: Level; price_min: number; price_max: number }

type Target = "need" | "correction";

/** Enregistrement d'une note vocale via MediaRecorder (2 minutes maximum). */
function useRecorder(onDone: (audio: Blob, target: Target) => void) {
  const [recording, setRecording] = useState<Target | null>(null);
  const [supported, setSupported] = useState(false);
  const rec = useRef<MediaRecorder | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const done = useRef(onDone);
  done.current = onDone;

  useEffect(() => {
    setSupported(typeof window !== "undefined" && "MediaRecorder" in window && !!navigator.mediaDevices?.getUserMedia);
    return () => {
      if (timer.current) clearTimeout(timer.current);
      rec.current?.stream.getTracks().forEach((t) => t.stop());
    };
  }, []);

  async function start(target: Target): Promise<string | null> {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const r = new MediaRecorder(stream);
      const chunks: Blob[] = [];
      r.ondataavailable = (e) => e.data.size && chunks.push(e.data);
      r.onstop = () => {
        stream.getTracks().forEach((t) => t.stop());
        if (timer.current) clearTimeout(timer.current);
        setRecording(null);
        rec.current = null;
        const blob = new Blob(chunks, { type: r.mimeType || "audio/webm" });
        if (blob.size) done.current(blob, target);
      };
      rec.current = r;
      r.start();
      setRecording(target);
      timer.current = setTimeout(() => r.state === "recording" && r.stop(), 120_000);
      return null;
    } catch {
      return "Micro indisponible : autorisez l'accès au microphone dans le navigateur.";
    }
  }

  function stop() {
    if (rec.current?.state === "recording") rec.current.stop();
  }

  return { recording, supported, start, stop };
}

export function BriefAssistant({ owner, skills, grid, commission, supportsCover }: { owner:string; supportsCover:boolean; skills: Skill[]; grid: Grid[]; commission: number }) {
  const [cover,setCover]=useState("");
  const [need, setNeed] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [res, setRes] = useState<DraftResponse | null>(null);
  const [draft, setDraft] = useState<MissionDraft | null>(null);
  const [answer, setAnswer] = useState("");
  const [published, setPublished] = useState(false);
  const [mockup, setMockup] = useState<MockupSpec | null>(null);
  const [correction, setCorrection] = useState("");
  const [correcting, setCorrecting] = useState(false);
  const [pending, start] = useTransition();
  const skillName = (id: string) => skills.find((s) => s.id === id)?.name ?? id;
  const busy = loading || correcting || pending;
  useActivity(busy);
  const draftKey="mm-company-draft-"+owner;
  const [saved,setSaved]=useState(false);
  const [notice,setNotice]=useState("");
  useEffect(()=>{try{setSaved(!!localStorage.getItem(draftKey))}catch{}},[draftKey]);
  function saveDraft(){
    if(!draft) return;
    if(!missionDraftSchema.safeParse(draft).success) return setError("Vérifiez les champs de la fiche avant l’enregistrement.");
    try {
      localStorage.setItem(draftKey, JSON.stringify({draft,cover}));
      setError(null);setSaved(true); setNotice("Brouillon enregistré sur cet appareil.");
    }catch{setError("Stockage local indisponible. Gardez cette page ouverte.")}
  }
  function restoreDraft(){
    try {
      const stored=JSON.parse(localStorage.getItem(draftKey)||"null");
      const value=missionDraftSchema.parse(stored.draft);
      setCover(stored.cover||""); setDraft(value); setNeed(value.description);
      setRes(null);setMockup(null);setPublished(false);setNotice("");setError(null);
    }catch{setError("Impossible de restaurer la fiche enregistrée.")}
  }
  function blank(){
    setDraft({needsClarification:false,clarificationQuestions:[],title:"",description:need,summary:"",
      missionType:grid[0]?.mission_type??"",durationDays:5,level:grid[0]?.level??"debutant",
      deliverables:[],suggestedStack:[],skills:[],terms:{...emptyTerms}});
    setMockup(null);setRes(null);setError(null);setPublished(false);setNotice("");
  }

  /** Un seul point d'entrée : /api/ai/brief en multipart (besoin, correction, maquette précédente, note vocale). */
  async function send(opts: { need: string; correction?: string; previous?: MockupSpec | null; audio?: Blob }): Promise<DraftResponse> {
    const form = new FormData();
    form.set("need", opts.need);
    if (opts.correction) form.set("correction", opts.correction);
    if (opts.previous) form.set("previousSpec", JSON.stringify(opts.previous));
    if (opts.audio) form.set("audio", opts.audio, "note.webm");
    const r = await fetch("/api/ai/brief", { method: "POST", body: form });
    const json = await r.json().catch(() => ({ error: "Réponse illisible." }));
    if (json.transcript && !opts.previous) setNeed(json.transcript);
    if (!r.ok) throw new Error(json.error ?? "Erreur");
    return json;
  }

  async function generate(text: string, audio?: Blob) {
    if (!audio && text.trim().length < 10) return setError("Décrivez votre besoin en une ou deux phrases.");
    if(draft && !draft.needsClarification && !window.confirm("Remplacer la fiche actuelle par une nouvelle génération ?")) return;
    setLoading(true);
    setError(null);
    setPublished(false);
    try {
      const json = await send({ need: text, audio });
      setRes(json);
      setNotice("");
      setDraft(json.draft);
      setMockup(json.mockup ?? null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Erreur");
    } finally {
      setLoading(false);
    }
  }

  /** Correction écrite ou vocale : même appel, avec la maquette actuelle. La fiche déjà éditée n'est pas écrasée. */
  async function correct(audio?: Blob) {
    if (!mockup) return;
    if (!audio && correction.trim().length < 3) return setError("Indiquez la correction à apporter à la maquette.");
    setCorrecting(true);
    setError(null);
    try {
      const json = await send({ need, correction: audio ? "" : correction, previous: mockup, audio });
      if (json.mockupError) setError(json.mockupError);
      if (json.mockup) setMockup(json.mockup);
      setRes((r) => (r ? { ...r, transcript: json.transcript, needFr: json.needFr ?? r.needFr } : json));
      setCorrection("");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Erreur");
    } finally {
      setCorrecting(false);
    }
  }

  const recorder = useRecorder((audio, target) => (target === "need" ? generate(need, audio) : correct(audio)));
  async function toggleRecord(target: Target) {
    if (recorder.recording) return recorder.stop();
    const err = await recorder.start(target);
    if (err) setError(err);
  }
  const micLabel = (target: Target, idle: string) => (recorder.recording === target ? "■ Arrêter et envoyer" : idle);

  const price = draft ? grid.find((g) => g.mission_type === draft.missionType && g.level === draft.level) : undefined;
  const update = (patch: Partial<MissionDraft>) => {setNotice(""); if(draft)setDraft({...draft,...patch})};
  const terms = (patch:Partial<Terms>) => draft && update({terms:{...draft.terms,...patch}});
  const uniqueTypes=[...new Set(grid.map(row=>row.mission_type))];

  function publish() {
    if (!draft) return;
    setError(null);
    start(async () => {
      const r = await publishMission({
        missionType: draft.missionType,
        title: draft.title,
        cover:cover.trim() || undefined,
        summary: draft.summary,
        description: draft.description,
        deliverables: draft.deliverables.map((d) => d.trim()).filter(Boolean),
        terms:draft.terms,
        stack: draft.suggestedStack.map(v=>v.trim()).filter(Boolean),
        skills: draft.skills,
        durationDays: Number(draft.durationDays),
        level: draft.level,
        mockup,
      });
      if (!r.ok) return setError(r.error ?? "Publication impossible");
      try{localStorage.removeItem(draftKey)}catch{}
      setSaved(false);setNotice("");setPublished(true);
      setCover("");
      setDraft(null);
      setRes(null);
      setMockup(null);
      setCorrection("");
      setNeed("");
    });
  }

  return (
    <section className="grid items-start gap-5 lg:grid-cols-[4fr_7fr]">
      <div className="panel">
        <span className="eyebrow">01 · Votre idée</span>
        <h2>Décrivez votre besoin</h2>
        <p className="small muted">En français, en arabe, en darija ou en anglais, à l&apos;écrit ou par note vocale. L&apos;assistant en fait une fiche de mission et une maquette.</p>
        <div>
          <label htmlFor="besoin">Votre besoin</label>
          <textarea id="besoin" value={need} onChange={(e) => setNeed(e.target.value)} style={{ minHeight: 140 }} placeholder="Ex. Je tiens un café et je veux un nouveau logo…" />
        </div>
        <div className="flex flex-wrap gap-2">
          {EXAMPLES.map((e) => (
            <button key={e.label} type="button" className="chip" onClick={() => setNeed(e.text)}>{e.label}</button>
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <button className="btn" disabled={busy || !!recorder.recording} onClick={() => generate(need)}>{loading ? "Génération…" : "Générer la fiche"}</button>
          {recorder.supported && (
            <button type="button" className="btn ghost" disabled={busy || recorder.recording === "correction"} aria-pressed={recorder.recording === "need"} onClick={() => toggleRecord("need")}>
              {micLabel("need", "🎙 Note vocale")}
            </button>
          )}
        </div>
        <div className="flex flex-wrap gap-2">
          {!draft && <button className="btn ghost sm" disabled={busy} onClick={blank}>Remplir manuellement</button>}
          {saved && <button className="btn ghost sm" disabled={busy} onClick={restoreDraft}>Reprendre le brouillon</button>}
        </div>
        {recorder.recording === "need" && <p className="small" role="status">Enregistrement en cours… parlez librement, puis arrêtez (2 min max).</p>}
        {res?.transcript && !mockup && <p className="small muted">Transcription : « {res.transcript} »</p>}
        <p className="small muted">Les e-mails, téléphones et numéros ICE sont retirés avant l&apos;envoi au modèle. Une note vocale est d&apos;abord transcrite, puis anonymisée.</p>
      </div>

      <div className="panel">
        <div className="flex items-baseline justify-between gap-2">
          <h2>Fiche de mission</h2>
          {draft && <span className="pill st-brouillon">Brouillon</span>}
        </div>
        {error && <p className="notice err" role="alert">{error}</p>}
        {published && <p className="notice ok">Mission publiée : elle apparaît dans le fil « Missions pour vous » des étudiants.</p>}
        {loading && <p className="small muted" role="status">Transcription éventuelle · nettoyage des données · appel au modèle · validation du schéma · prix lu dans la grille…</p>}
        {!loading && res?.needFr && <p className="small"><b>Besoin compris :</b> {res.needFr}</p>}

        {!loading && draft?.needsClarification && (
          <div className="grid gap-2 rounded-xl p-4" style={{ background: "var(--warn-soft)" }}>
            <h3>Quelques précisions avant de rédiger la fiche</h3>
            <ul className="list-disc pl-5">{draft.clarificationQuestions.map((q) => <li key={q}>{q}</li>)}</ul>
            <button className="btn ghost sm" onClick={()=>update({needsClarification:false})}>Compléter directement la fiche</button>
            <label htmlFor="clar">Votre réponse</label>
            <textarea id="clar" value={answer} onChange={(e) => setAnswer(e.target.value)} />
            <div>
              <button className="btn" onClick={() => { const t = `${need} ${answer}`; setNeed(t); setAnswer(""); generate(t); }}>Compléter et régénérer</button>
            </div>
          </div>
        )}

        {!loading && draft && !draft.needsClarification && (
          <form className="grid gap-3 mission-editor" onSubmit={e=>{e.preventDefault();if(!busy)publish()}}>
            <span className="eyebrow">02 · Vérifiez et personnalisez</span>
            {res && res.redacted > 0 && <p className="notice info">{res.redacted} donnée(s) personnelle(s) retirée(s) avant l&apos;envoi au modèle (loi 09-08).</p>}
            {res && res.removedSkills.length > 0 && <p className="notice info">{res.removedSkills.length} compétence(s) inventée(s) par le modèle retirée(s) : absentes de la taxonomie.</p>}
            <MissionCover spec={coverSpec({...draft, cover_url:cover.trim()})} />
            {supportsCover && <div><label htmlFor="f-cover">Image de couverture · facultatif</label>
              <input id="f-cover" type="url" placeholder="https://…" value={cover} onChange={e=>setCover(e.target.value)} />
            </div>}
            <p className="small muted">Sans photo, une illustration est créée à partir du titre et de la description.</p>
            <div><label htmlFor="f-type">Type de mission</label>
              <select required id="f-type" value={draft.missionType} onChange={e=>update({missionType:e.target.value})}>
                {uniqueTypes.map(type=><option value={type} key={type}>{type.replace(/[-_]/g," ")}</option>)}
              </select>
            </div>
            <div><label htmlFor="f-title">Titre</label><input id="f-title" required minLength={3} maxLength={120} type="text" value={draft.title} onChange={(e) => update({ title: e.target.value })} /></div>
            <div><label htmlFor="f-summary">Résumé</label><input id="f-summary" maxLength={300} type="text" value={draft.summary} onChange={(e) => update({ summary: e.target.value })} /></div>
            <div><label htmlFor="f-desc">Objectif et description</label><textarea id="f-desc" required rows={5} maxLength={2000} value={draft.description} onChange={(e) => update({ description: e.target.value })} /></div>
            <div><label htmlFor="f-deliv">Livrables (un par ligne)</label><textarea id="f-deliv" required value={draft.deliverables.join("\n")} onChange={(e) => update({ deliverables: e.target.value.split("\n") })} /></div>
            <div><label htmlFor="stack">Outils et technologies (séparés par des virgules)</label>
              <input id="stack" type="text" value={draft.suggestedStack.join(",")} onChange={e=>update({suggestedStack:e.target.value.split(",")})}/>
            </div>
            {[true,false].map(required=><div key={String(required)}>
              <label htmlFor={"skills-"+required}>{required?"Compétences requises":"Compétences optionnelles"}</label>
              <div className="flex flex-wrap gap-2">
                {draft.skills.filter(k=>(k.importance>1)===required).map(k=><span className="skill" key={k.slug}>
                  {skillName(k.slug)}
                  <button type="button" className="link" onClick={()=>update({skills:draft.skills.map(x=>x.slug===k.slug?{...x,importance:required?1:2}:x)})}>{required?"Rendre optionnelle":"Exiger"}</button>
                  <button type="button" aria-label={"Retirer "+skillName(k.slug)} onClick={()=>update({skills:draft.skills.filter(x=>x.slug!==k.slug)})}>×</button>
                </span>)}
              </div>
              <select id={"skills-"+required} className="mt-2" disabled={draft.skills.length>=8} value=""
                onChange={e=>e.target.value && update({skills:[...draft.skills,{slug:e.target.value,importance:required?3:1}]})}>
                <option value="">Ajouter une compétence…</option>
                {skills.filter(k=>!draft.skills.some(x=>x.slug===k.id)).map(k=><option key={k.id} value={k.id}>{k.category} · {k.name}</option>)}
              </select>
            </div>)}
            <span className="eyebrow">03 · Conditions de réalisation</span>
            <div className="grid gap-3 sm:grid-cols-2">
              <div><label htmlFor="f-days">Durée (jours)</label><input id="f-days" required type="number" min={1} max={60} value={draft.durationDays} onChange={(e) => update({ durationDays: Number(e.target.value) })} /></div>
              <div>
                <label htmlFor="f-level">Niveau requis</label>
                <select id="f-level" value={draft.level} onChange={(e) => update({ level: e.target.value as Level })}>
                  {LEVELS.map((l) => <option key={l} value={l}>{LEVEL_LABEL[l]}</option>)}
                </select>
              </div>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <label>Budget final (MAD)<input type="number" required min={price?.price_min??1} max={price?.price_max} value={draft.terms.budget??""} onChange={e=>terms({budget:Number(e.target.value)||null})}/></label>
              <label>Échéance<input type="date" required value={draft.terms.deadline??""} onChange={e=>terms({deadline:e.target.value||null})}/></label>
              <label>Charge estimée (heures)<input type="number" min={1} max={500} required value={draft.terms.hours??""} onChange={e=>terms({hours:Number(e.target.value)||null})}/></label>
              <label>Lieu<input type="text" required maxLength={100} placeholder="Ville ou à distance" value={draft.terms.city} onChange={e=>terms({city:e.target.value})}/></label>
              <label>Présence sur place<select value={draft.terms.onsite} onChange={e=>terms({onsite:e.target.value as Terms["onsite"]})}>
                <option value="unknown">À clarifier</option><option value="required">Obligatoire</option><option value="optional">Facultative</option>
              </select></label>
              <label>Révision incluse<select required value={draft.terms.revision??""} onChange={e=>terms({revision:e.target.value===""?null:Number(e.target.value)})}>
                <option value="">À préciser</option><option value="0">Aucune</option><option value="1">Une révision</option>
              </select></label>
            </div>
            <label><input type="checkbox" checked={draft.terms.firm} onChange={e=>terms({firm:e.target.checked})}/> Échéance ferme confirmée</label>
            <label>Éléments fournis<textarea maxLength={800} value={draft.terms.provided} onChange={e=>terms({provided:e.target.value})}/></label>
            <label>Point à clarifier<input type="text" maxLength={400} value={draft.terms.clarification} onChange={e=>terms({clarification:e.target.value})}/></label>
            {price && (
              <div className="price">
                <span className="small muted">Fourchette</span>{" "}
                <b className="mono">{mad(price.price_min)} – {mad(price.price_max)}</b>
                <p className="small muted">Lue dans la grille interne. Commission plateforme de {commission} % ajoutée côté entreprise.</p>
              </div>
            )}
            <div className="flex flex-wrap gap-2">
              <button type="submit" className="btn" disabled={busy || !!recorder.recording}>{pending ? "Publication…" : "Publier la mission"}</button>
              <button type="button" className="btn ghost" disabled={busy} onClick={saveDraft}>Enregistrer en brouillon</button>
              <button type="button" className="btn ghost" disabled={busy} onClick={() => generate(need)}>Régénérer</button>
            </div>
            {notice && <p role="status" className="notice ok">{notice}</p>}
            {error && <p className="notice err">{error}</p>}
            {res && <p className="small muted">Généré par {res.provider} en {(res.latencyMs / 1000).toFixed(1)} s.</p>}
            <details>
              <summary>Voir la sortie JSON du modèle</summary>
              <pre>{JSON.stringify(draft, null, 2)}</pre>
            </details>
          </form>
        )}

        {!loading && !draft && !published && !error && (
          <div className="empty">La fiche apparaîtra ici : titre, livrables, compétences, durée, niveau et prix issu de la grille. Tout reste modifiable avant publication.</div>
        )}
      </div>

      {(mockup || res?.mockupError) && !loading && (
        <div className="panel lg:col-span-2">
          <div className="flex items-baseline justify-between gap-2">
            <h2>Maquette</h2>
            <span className="small muted">Aperçu indicatif, jointe à la mission publiée</span>
          </div>
          {res?.mockupError && !mockup && <p className="notice info">{res.mockupError}</p>}
          {mockup && (
            <div className="grid items-start gap-5 lg:grid-cols-[7fr_5fr]">
              <MockupRenderer spec={mockup} />
              <div className="grid gap-2">
                <h3>Corriger la maquette</h3>
                <p className="small muted">Ex. « plus sombre », « ajoute un formulaire de réservation », « enlève les témoignages ». À l&apos;écrit ou à voix haute.</p>
                <label htmlFor="corr">Correction</label>
                <input id="corr" type="text" maxLength={1000} value={correction} onChange={(e) => setCorrection(e.target.value)} onKeyDown={(e) => e.key === "Enter" && !busy && correct()} />
                <div className="flex flex-wrap gap-2">
                  <button className="btn sm" disabled={busy || !!recorder.recording} onClick={() => correct()}>{correcting ? "Correction…" : "Corriger la maquette"}</button>
                  {recorder.supported && (
                    <button type="button" className="btn ghost sm" disabled={busy || recorder.recording === "need"} aria-pressed={recorder.recording === "correction"} onClick={() => toggleRecord("correction")}>
                      {micLabel("correction", "🎙 Correction vocale")}
                    </button>
                  )}
                </div>
                {recorder.recording === "correction" && <p className="small" role="status">Enregistrement de la correction…</p>}
                {correcting && <p className="small muted" role="status">Transcription · anonymisation · nouvelle maquette…</p>}
                {res?.transcript && mockup && !correcting && <p className="small muted">Dernière transcription : « {res.transcript} »</p>}
                <details>
                  <summary>Voir la spécification JSON</summary>
                  <pre>{JSON.stringify(mockup, null, 2)}</pre>
                </details>
              </div>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
