import { FormActivity } from "@/components/Activity";
import { createChallenge, generateMissionChallenges, inviteTalent, reviewChallenge } from "@/app/actions";
import { MatchBreakdown } from "@/components/MatchBreakdown";
import { SubmitButton } from "@/components/SubmitButton";
import { Hidden } from "@/components/ui";
import { uncoveredSkills, DOMAIN_LABEL, KIND_LABEL, MAX_PER_MISSION, type Domain } from "@/lib/challenges";
import type { ChallengeRow, Talent } from "@/lib/challenge-store";
import { MIN_ATTEMPTS } from "@/lib/talents";

/** Profils recommandés pour une mission, d'après leurs résultats aux mini-défis. */
export function RecommendedTalents({ missionId, talents, skillName }: { missionId: string; talents: Talent[]; skillName: Map<string, string> }) {
  return (
    <div className="grid gap-2 rounded-2xl p-3" style={{ background: "var(--accent-soft)" }}>
      <b>Talents recommandés</b>
      {talents.length === 0 ? (
        <p className="small muted">Aucun profil à recommander pour l&apos;instant. Un étudiant apparaît ici après au moins {MIN_ATTEMPTS} défis dans le domaine de la mission, avec un score suffisant.</p>
      ) : (
        <>
          <p className="small muted">Classés d&apos;après leurs résultats aux mini-défis, pas seulement d&apos;après leur CV.</p>
          {talents.map((t) => (
            <div key={t.id} className="grid items-center gap-2 sm:grid-cols-[1fr_auto]">
              <div>
                <b>{t.name}</b> <span className="small muted">{[t.filiere, t.city].filter(Boolean).map((x) => `· ${x}`).join(" ")}</span>
                <p className="why">
                  {t.stats.correct} défi{t.stats.correct > 1 ? "s" : ""} {DOMAIN_LABEL[t.match.domain as Domain]} réussi{t.stats.correct > 1 ? "s" : ""} sur {t.stats.attempts} · {(t.stats.avg_ms / 1000).toLocaleString("fr-FR", { maximumFractionDigits: 1 })} s en moyenne
                </p>
                <details>
                  <summary>Pourquoi ce profil ?</summary>
                  <MatchBreakdown compact parts={t.match.parts} score={t.match.score} common={t.match.proven.map((id) => skillName.get(id) ?? id)} missing={[]} />
                  {t.match.missing.length > 0 && <p className="small muted mt-2">Pas encore démontré : {t.match.missing.map((id) => skillName.get(id) ?? id).join(", ")}</p>}
                </details>
              </div>
              <div className="flex items-center gap-2">
                <span className="match">{t.match.score}<small>pertinence</small></span>
                {t.applied ? (
                  <span className="pill st-acceptee">A postulé</span>
                ) : t.invited ? (
                  <span className="pill st-envoyee">Invité·e</span>
                ) : (
                  <form action={inviteTalent}><Hidden name="missionId" value={missionId} /><Hidden name="studentId" value={t.id} /><button className="btn teal sm">Inviter à postuler</button><FormActivity /></form>
                )}
              </div>
            </div>
          ))}
        </>
      )}
    </div>
  );
}

/** Défis d'une mission : relecture de ceux de l'IA, génération à la demande et rédaction par l'entreprise. */
export function MissionChallenges({ missionId, challenges, skills }: { missionId: string; challenges: ChallengeRow[]; skills: { id: string; name: string }[] }) {
  const missing = uncoveredSkills(skills,challenges);
  const pending = challenges.filter(c=>c.status==="a_valider").length;
  const online = challenges.filter((c) => c.status === "actif").length;
  const f = (name: string) => `${name}-${missionId}`;
  return (
    <div className="grid gap-2">
      <b>Mini-défis de cette mission</b>
      <p className="small muted">
        {online ? `${online} en ligne dans le fil des étudiants.` : "Aucun défi en ligne : les étudiants ne voient pas encore cette mission dans leur fil de défis."}
      </p>
      {pending>0 && <p className="small">{pending} à valider. Les scores évolueront après les réponses des étudiants.</p>}
      {missing.length>0 && <p className="small">Compétences sans défi ni brouillon · {missing.map(k=>k.name).join(", ")}</p>}
      {challenges.map((c) => <MissionChallenge key={c.id} challenge={c} />)}
      {challenges.length < MAX_PER_MISSION && (
        <>
          <form action={generateMissionChallenges}><Hidden name="missionId" value={missionId} /><SubmitButton className="btn teal sm" pending="Rédaction en cours…">Créer des défis à partir de la mission</SubmitButton><FormActivity /></form>
          <details>
            <summary>Écrire mon propre défi</summary>
            <form action={createChallenge} className="mt-2 grid gap-3 sm:grid-cols-2">
              <Hidden name="missionId" value={missionId} />
              <div>
                <label htmlFor={f("kind")}>Format</label>
                <select id={f("kind")} name="kind"><option value="quiz">Quiz</option><option value="bug">Code : trouver la ligne fautive</option></select>
              </div>
              <div>
                <label htmlFor={f("skill")}>Compétence évaluée</label>
                <select id={f("skill")} name="skill_id">{skills.map((k) => <option key={k.id} value={k.id}>{k.name}</option>)}</select>
              </div>
              <div className="sm:col-span-2"><label htmlFor={f("teaser")}>Accroche, visible avant de jouer</label><input id={f("teaser")} name="teaser" type="text" required minLength={5} maxLength={60} /></div>
              <div className="sm:col-span-2"><label htmlFor={f("prompt")}>Question</label><input id={f("prompt")} name="prompt" type="text" required minLength={10} maxLength={220} /></div>
              <div className="sm:col-span-2"><label htmlFor={f("options")}>Réponses, ou lignes de code : une par ligne, 8 au maximum</label><textarea id={f("options")} name="options" required /></div>
              <div><label htmlFor={f("correct")}>Numéro de la bonne réponse</label><input id={f("correct")} name="correct" type="number" min={1} max={8} required /></div>
              <div className="sm:col-span-2"><label htmlFor={f("explanation")}>Explication montrée après la réponse</label><textarea id={f("explanation")} name="explanation" required minLength={20} maxLength={320} /></div>
              <div><SubmitButton className="btn sm" pending="Mise en ligne…">Mettre en ligne</SubmitButton></div>
            <FormActivity /></form>
          </details>
        </>
      )}
    </div>
  );
}

/** L'entreprise vérifie la réponse d'un défi avant qu'il compte dans les scores. */
function MissionChallenge({ challenge: c }: { challenge: ChallengeRow }) {
  const pending = c.status === "a_valider";
  return (
    <details open={pending} className="rounded-2xl border p-3" style={{ borderColor: "var(--line)" }}>
      <summary>{pending ? "Mini-défi à relire avant sa mise en ligne" : "Mini-défi en ligne"} · {KIND_LABEL[c.kind]}</summary>
      <div className="mt-2 grid gap-2">
        <b>{c.prompt}</b>
        {c.content.chart && <p className="small muted">{c.content.chart.title} : {c.content.chart.bars.map((b) => `${b.label} ${b.value} ${c.content.chart!.unit}`).join(" · ")}</p>}
        <ol className="grid gap-1 small">
          {c.options.map((o, i) => (
            <li key={i} className={c.kind === "bug" ? "mono whitespace-pre-wrap" : ""} style={i === c.correct_index ? { color: "var(--good)", fontWeight: 700 } : undefined}>
              {i + 1}. {o}{i === c.correct_index && "  ✓ réponse attendue"}
            </li>
          ))}
        </ol>
        <p className="small muted">{c.explanation}</p>
        <form action={reviewChallenge} className="flex flex-wrap gap-2">
          <Hidden name="challengeId" value={c.id} />
          {pending && <button className="btn teal sm" name="decision" value="publier">La réponse est juste, mettre en ligne</button>}
          <button className="btn ghost sm" name="decision" value="retirer">Retirer ce défi</button>
        <FormActivity /></form>
      </div>
    </details>
  );
}
