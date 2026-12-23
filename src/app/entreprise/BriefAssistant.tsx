"use client";
import { MissionCover } from "@/components/MissionCover";
import { coverSpec } from "@/lib/cover";

import { useEffect, useRef, useState, useTransition } from "react";
import { publishMission } from "@/app/actions";
import type { DraftResponse, MissionDraft } from "@/lib/ai/schema";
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

export function BriefAssistant({ skills, grid, commission, supportsCover }: { supportsCover:boolean; skills: Skill[]; grid: Grid[]; commission: number }) {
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
  const busy = loading || correcting;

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
    setLoading(true);
    setError(null);
    setPublished(false);
    try {
      const json = await send({ need: text, audio });
      setRes(json);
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
  const update = (patch: Partial<MissionDraft>) => draft && setDraft({ ...draft, ...patch });

  function publish() {
    if (!draft) return;
    start(async () => {
      const r = await publishMission({
        missionType: draft.missionType,
        title: draft.title,
        cover:cover.trim() || undefined,
        summary: draft.summary,
        description: draft.description,
        deliverables: draft.deliverables.map((d) => d.trim()).filter(Boolean),
        stack: draft.suggestedStack,
        skills: draft.skills,
        durationDays: Number(draft.durationDays),
        level: draft.level,
        mockup,
      });
      if (!r.ok) return setError(r.error ?? "Publication impossible");
      setPublished(true);
      setCover("");
      setDraft(null);
      setRes(null);
      setMockup(null);
      setCorrection("");
      setNeed("");
    });
  }

  return (
    <section className="grid gap-5 lg:grid-cols-[5fr_7fr]">
      <div className="panel">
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
        <div className="flex items-center gap-3">
          <button className="btn" disabled={busy || !!recorder.recording} onClick={() => generate(need)}>{loading ? "Génération…" : "Générer la fiche"}</button>
          {recorder.supported && (
            <button type="button" className="btn ghost" disabled={busy || recorder.recording === "correction"} aria-pressed={recorder.recording === "need"} onClick={() => toggleRecord("need")}>
              {micLabel("need", "🎙 Note vocale")}
            </button>
          )}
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
            <label htmlFor="clar">Votre réponse</label>
            <textarea id="clar" value={answer} onChange={(e) => setAnswer(e.target.value)} />
            <div>
              <button className="btn" onClick={() => { const t = `${need} ${answer}`; setNeed(t); setAnswer(""); generate(t); }}>Compléter et régénérer</button>
            </div>
          </div>
        )}

        {!loading && draft && !draft.needsClarification && (
          <div className="grid gap-3">
            {res && res.redacted > 0 && <p className="notice info">{res.redacted} donnée(s) personnelle(s) retirée(s) avant l&apos;envoi au modèle (loi 09-08).</p>}
            {res && res.removedSkills.length > 0 && <p className="notice info">{res.removedSkills.length} compétence(s) inventée(s) par le modèle retirée(s) : absentes de la taxonomie.</p>}
            <MissionCover spec={coverSpec({...draft, cover_url:cover.trim()})} />
            {supportsCover && <div><label htmlFor="f-cover">Image de couverture · facultatif</label>
              <input id="f-cover" type="url" placeholder="https://…" value={cover} onChange={e=>setCover(e.target.value)} />
            </div>}
            <p className="small muted">Sans photo, une illustration est créée à partir du titre et de la description.</p>
            <div><label htmlFor="f-title">Titre</label><input id="f-title" type="text" value={draft.title} onChange={(e) => update({ title: e.target.value })} /></div>
            <div><label htmlFor="f-summary">Résumé</label><input id="f-summary" type="text" value={draft.summary} onChange={(e) => update({ summary: e.target.value })} /></div>
            <div><label htmlFor="f-desc">Description</label><textarea id="f-desc" value={draft.description} onChange={(e) => update({ description: e.target.value })} /></div>
            <div><label htmlFor="f-deliv">Livrables (un par ligne)</label><textarea id="f-deliv" value={draft.deliverables.join("\n")} onChange={(e) => update({ deliverables: e.target.value.split("\n") })} /></div>
            <div>
              <label htmlFor="f-addskill">Compétences requises</label>
              <div className="flex flex-wrap gap-2">
                {draft.skills.map((s) => (
                  <span key={s.slug} className="skill">
                    {skillName(s.slug)}<i>×{s.importance}</i>
                    <button type="button" aria-label={`Retirer ${skillName(s.slug)}`} onClick={() => update({ skills: draft.skills.filter((x) => x.slug !== s.slug) })}>×</button>
                  </span>
                ))}
              </div>
              <select id="f-addskill" className="mt-2" value="" onChange={(e) => e.target.value && update({ skills: [...draft.skills, { slug: e.target.value, importance: 2 }] })}>
                <option value="">Ajouter une compétence…</option>
                {skills.filter((s) => !draft.skills.some((x) => x.slug === s.id)).map((s) => <option key={s.id} value={s.id}>{s.category} · {s.name}</option>)}
              </select>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div><label htmlFor="f-days">Durée (jours)</label><input id="f-days" type="number" min={1} max={60} value={draft.durationDays} onChange={(e) => update({ durationDays: Number(e.target.value) })} /></div>
              <div>
                <label htmlFor="f-level">Niveau requis</label>
                <select id="f-level" value={draft.level} onChange={(e) => update({ level: e.target.value as Level })}>
                  {LEVELS.map((l) => <option key={l} value={l}>{LEVEL_LABEL[l]}</option>)}
                </select>
              </div>
            </div>
            {price && (
              <div className="price">
                <span className="small muted">Fourchette</span>{" "}
                <b className="mono">{mad(price.price_min)} – {mad(price.price_max)}</b>
                <p className="small muted">Lue dans la grille interne. Commission plateforme de {commission} % ajoutée côté entreprise.</p>
              </div>
            )}
            <div className="flex flex-wrap gap-2">
              <button className="btn" disabled={pending} onClick={publish}>{pending ? "Publication…" : "Publier la mission"}</button>
              <button className="btn ghost" onClick={() => generate(need)}>Régénérer</button>
            </div>
            {res && <p className="small muted">Généré par {res.provider} en {(res.latencyMs / 1000).toFixed(1)} s.</p>}
            <details>
              <summary>Voir la sortie JSON du modèle</summary>
              <pre>{JSON.stringify(draft, null, 2)}</pre>
            </details>
          </div>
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
