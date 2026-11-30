"use client";

import { useState, useTransition } from "react";
import { publishMission } from "@/app/actions";
import type { DraftResponse, MissionDraft } from "@/lib/ai/schema";
import { LEVELS, LEVEL_LABEL, mad, type Level, type Skill } from "@/lib/types";

const EXAMPLES = [
  { label: "Logo pour un café", text: "Je tiens un café à Casablanca et je veux un logo moderne pour remplacer l'ancien, avec des couleurs chaudes. On ouvre une deuxième adresse dans un mois." },
  { label: "Analyse des ventes", text: "On a un fichier Excel avec nos ventes de l'année. On aimerait comprendre quels produits marchent le mieux et avoir un tableau de bord simple à mettre à jour chaque mois." },
  { label: "En darija", text: "bghit chi wahed ydir lina site web sghir l café dyalna, fih menu w formulaire bach nas yreserviw tabla." },
  { label: "Besoin trop vague", text: "J'ai besoin d'aide pour mon entreprise." },
];

interface Grid { mission_type: string; level: Level; price_min: number; price_max: number }

export function BriefAssistant({ skills, grid, commission }: { skills: Skill[]; grid: Grid[]; commission: number }) {
  const [need, setNeed] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [res, setRes] = useState<DraftResponse | null>(null);
  const [draft, setDraft] = useState<MissionDraft | null>(null);
  const [answer, setAnswer] = useState("");
  const [published, setPublished] = useState(false);
  const [pending, start] = useTransition();
  const skillName = (id: string) => skills.find((s) => s.id === id)?.name ?? id;

  async function generate(text: string) {
    if (text.trim().length < 10) return setError("Décrivez votre besoin en une ou deux phrases.");
    setLoading(true);
    setError(null);
    setPublished(false);
    try {
      const r = await fetch("/api/ai/brief", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ need: text }) });
      const json = await r.json();
      if (!r.ok) throw new Error(json.error ?? "Erreur");
      setRes(json);
      setDraft(json.draft);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Erreur");
    } finally {
      setLoading(false);
    }
  }

  const price = draft ? grid.find((g) => g.mission_type === draft.missionType && g.level === draft.level) : undefined;
  const update = (patch: Partial<MissionDraft>) => draft && setDraft({ ...draft, ...patch });

  function publish() {
    if (!draft) return;
    start(async () => {
      const r = await publishMission({
        missionType: draft.missionType,
        title: draft.title,
        summary: draft.summary,
        description: draft.description,
        deliverables: draft.deliverables.map((d) => d.trim()).filter(Boolean),
        stack: draft.suggestedStack,
        skills: draft.skills,
        durationDays: Number(draft.durationDays),
        level: draft.level,
      });
      if (!r.ok) return setError(r.error ?? "Publication impossible");
      setPublished(true);
      setDraft(null);
      setRes(null);
      setNeed("");
    });
  }

  return (
    <section className="grid gap-5 lg:grid-cols-[5fr_7fr]">
      <div className="panel">
        <h2>Décrivez votre besoin</h2>
        <p className="small muted">En français, en arabe ou en darija, avec vos mots. L&apos;assistant transforme le texte en fiche de mission.</p>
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
          <button className="btn" disabled={loading} onClick={() => generate(need)}>{loading ? "Génération…" : "Générer la fiche"}</button>
          <span className="small muted">Moins de 15 secondes</span>
        </div>
        <p className="small muted">Les e-mails, téléphones et numéros ICE sont retirés avant l&apos;envoi au modèle.</p>
      </div>

      <div className="panel">
        <div className="flex items-baseline justify-between gap-2">
          <h2>Fiche de mission</h2>
          {draft && <span className="pill st-brouillon">Brouillon</span>}
        </div>
        {error && <p className="notice err" role="alert">{error}</p>}
        {published && <p className="notice ok">Mission publiée : elle apparaît dans le fil « Missions pour vous » des étudiants.</p>}
        {loading && <p className="small muted" role="status">Nettoyage des données · appel au modèle · validation du schéma · prix lu dans la grille…</p>}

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
    </section>
  );
}
