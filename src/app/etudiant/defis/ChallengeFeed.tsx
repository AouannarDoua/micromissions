"use client";

import { FormActivity, useActivity } from "@/components/Activity";
import { useEffect, useRef, useState } from "react";
import Link from "@/components/Activity";
import { answerChallenge, applyToMission, startChallenge } from "@/app/actions";
import { DOMAIN_LABEL, KIND_LABEL, type ChallengeContent, type ChallengeOutcome, type ChallengeQuestion, type ChallengeTeaser, type Domain, type DomainScore } from "@/lib/challenges";
import { MIN_ATTEMPTS } from "@/lib/talents";
import { LEVEL_LABEL, mad } from "@/lib/types";

const seconds = (ms: number) => `${(ms / 1000).toLocaleString("fr-FR", { maximumFractionDigits: 1 })} s`;

/** Fil vertical de mini-défis, avec les scores par domaine à côté. */
export function ChallengeFeed({ initialItems, initialScores, children }: { initialItems: ChallengeTeaser[]; initialScores: DomainScore[]; children: React.ReactNode }) {
  // Liste figée au chargement : le rafraîchissement automatique de la page ne doit pas retirer la carte en cours de lecture.
  const [items] = useState(initialItems);
  const [scores, setScores] = useState(initialScores);
  const scroller = useRef<HTMLDivElement>(null);
  const slots = useRef<(HTMLDivElement | null)[]>([]);

  /** Place le fil sous l'en-tête fixe (sinon il cache la question sur mobile), puis la carte i en haut du fil. */
  function show(i: number) {
    const box = scroller.current;
    const slot = slots.current[i];
    if (!box || !slot) return;
    box.scrollTop += slot.getBoundingClientRect().top - box.getBoundingClientRect().top;
    box.scrollIntoView({ block: "start" });
  }

  return (
    <section className="grid items-start justify-center gap-5 lg:grid-cols-[minmax(0,460px)_minmax(0,340px)]">
      {items.length > 0 && (
        <div className="defis-scroll" ref={scroller} aria-label="Fil de défis">
          {items.map((it, i) => (
            <div key={it.id} className="defis-slot" ref={(el) => { slots.current[i] = el; }}>
              <ChallengeCard
                teaser={it}
                position={`${i + 1} / ${items.length}`}
                onScores={setScores}
                onStart={() => show(i)}
                onNext={i + 1 < items.length ? () => show(i + 1) : undefined}
              />
            </div>
          ))}
        </div>
      )}
      <aside className="panel">
        <h2>Mes scores démontrés</h2>
        {scores.length === 0 ? (
          <p className="small muted">Jouez un défi : votre score par domaine apparaît ici.</p>
        ) : (
          <div className="grid gap-3" aria-live="polite">
            {scores.map((s) => (
              <div key={s.key} className="grid gap-1">
                <div className="flex justify-between gap-2"><b className="small">{DOMAIN_LABEL[s.key as Domain] ?? s.key}</b><span className="mono small">{s.score}/100</span></div>
                <div className="scorebar" role="img" aria-label={`Score ${s.score} sur 100`}><span style={{ width: `${s.score}%` }} /></div>
                <p className="small muted">
                  {s.correct} réussi{s.correct > 1 ? "s" : ""} sur {s.attempts} · {seconds(s.avg_ms)} en moyenne
                  {s.attempts < MIN_ATTEMPTS && ` · encore ${MIN_ATTEMPTS - s.attempts} pour être recommandable`}
                </p>
              </div>
            ))}
          </div>
        )}
        {children}
      </aside>
    </section>
  );
}

function ChallengeCard({ teaser, position, onScores, onStart, onNext }: { teaser: ChallengeTeaser; position: string; onScores: (s: DomainScore[]) => void; onStart: () => void; onNext?: () => void }) {
  const [question, setQuestion] = useState<ChallengeQuestion | null>(null);
  const [outcome, setOutcome] = useState<ChallengeOutcome | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  useActivity(busy);
  const [picked, setPicked] = useState<number | null>(null);
  const sending = useRef(false);

  async function start() {
    onStart();
    setBusy(true);
    setError("");
    try {
      const r = await startChallenge(teaser.id);
      if (r.step === "question") setQuestion(r.question);
      else if (r.step === "result") setOutcome(r.outcome);
      else setError(r.error);
    } catch {
      setError("Connexion perdue. Réessayez.");
    }
    setBusy(false);
  }

  async function answer(choice: number | null) {
    if (sending.current) return; // une seule réponse : clic ou fin du chronomètre
    sending.current = true;
    setPicked(choice);
    setBusy(true);
    setError("");
    try {
      const r = await answerChallenge(teaser.id, choice);
      if (r.step === "result") {
        setOutcome(r.outcome);
        onScores(r.outcome.scores);
      } else if (r.step === "error") setError(r.error);
    } catch {
      setError("Connexion perdue : votre réponse n'est peut-être pas enregistrée. Réessayez.");
    }
    sending.current = false;
    setBusy(false);
  }

  return (
    <article className="defi">
      <header className="flex items-center justify-between gap-2">
        <span className="defi-tag">{DOMAIN_LABEL[teaser.domain]} · {KIND_LABEL[teaser.kind]}</span>
        <span className="reel-meta mono">{position}</span>
      </header>

      {outcome ? (
        <Result outcome={outcome} onNext={onNext} />
      ) : question ? (
        <div className="defi-body">
          <Countdown remainingMs={question.remainingMs} totalMs={teaser.duration * 1000} stopped={busy} onEnd={() => answer(null)} />
          <h3>{question.prompt}</h3>
          <Options kind={teaser.kind} content={question.content} options={question.options} picked={picked} disabled={busy} onPick={answer} />
        </div>
      ) : (
        <div className="defi-body defi-intro">
          <h2>{teaser.teaser}</h2>
          <div className="flex flex-wrap gap-2">
            <span className="reel-skill">{teaser.skill}</span>
            <span className="reel-skill">{LEVEL_LABEL[teaser.difficulty]}</span>
            <span className="reel-skill">{teaser.duration} secondes</span>
          </div>
          <p className="reel-meta">Une seule tentative. Le chronomètre part dès que la question s&apos;affiche et continue si vous quittez la page.</p>
          <p className="reel-why">Tiré d&apos;une vraie mission ({teaser.company}), à découvrir à la fin.</p>
          <button type="button" className="btn" onClick={start} disabled={busy}>{busy ? "Chargement…" : "Relever le défi"}</button>
        </div>
      )}
      {error && <p className="notice err" role="alert">{error}</p>}
    </article>
  );
}

function Countdown({ remainingMs, totalMs, stopped, onEnd }: { remainingMs: number; totalMs: number; stopped: boolean; onEnd: () => void }) {
  const [left, setLeft] = useState(remainingMs);
  const end = useRef(onEnd);
  useEffect(() => { end.current = onEnd; });

  useEffect(() => {
    if (stopped) return;
    const deadline = performance.now() + remainingMs;
    const id = setInterval(() => {
      const l = Math.max(0, deadline - performance.now());
      setLeft(l);
      if (l === 0) {
        clearInterval(id);
        end.current();
      }
    }, 100);
    return () => clearInterval(id);
  }, [remainingMs, stopped]);

  return (
    <div className="flex items-center gap-2" role="timer" aria-label="Temps restant">
      <div className="defi-timer"><span className={left < 6000 ? "low" : ""} style={{ width: `${(left / totalMs) * 100}%` }} /></div>
      <span className="mono small">{Math.ceil(left / 1000)} s</span>
    </div>
  );
}

function Chart({ chart }: { chart: NonNullable<ChallengeContent["chart"]> }) {
  const max = Math.max(...chart.bars.map((b) => b.value), 1);
  return (
    <figure className="defi-chart">
      <figcaption>{chart.title}{chart.unit && ` (${chart.unit})`}</figcaption>
      {chart.bars.map((b) => (
        <div key={b.label} className="defi-bar">
          <span>{b.label}</span>
          <span><i style={{ width: `${(b.value / max) * 100}%` }} /></span>
          <span className="mono">{b.value.toLocaleString("fr-FR")}</span>
        </div>
      ))}
    </figure>
  );
}

/** Zone de réponse, utilisée pour jouer puis pour montrer la correction (`result`). */
function Options({ kind, content, options, picked, disabled, onPick, result }: {
  kind?: ChallengeTeaser["kind"];
  content: ChallengeContent;
  options: string[];
  picked: number | null;
  disabled?: boolean;
  onPick?: (i: number) => void;
  result?: { correctIndex: number; share: (i: number) => string | null };
}) {
  const code = kind === "bug" || Boolean(content.language);
  return (
    <>
      {content.chart && <Chart chart={content.chart} />}
      <div className={code ? "defi-code" : content.visuals ? "defi-visuals" : "grid gap-2"}>
        {code && <span className="defi-lang">{content.language}</span>}
        {options.map((o, i) => {
          const state = result ? (i === result.correctIndex ? " good" : i === picked ? " bad" : "") : i === picked ? " picked" : "";
          const v = content.visuals?.[i];
          const share = result?.share(i);
          return (
            <button key={i} type="button" className={`${code ? "defi-line" : "defi-option"}${state}`} disabled={disabled || Boolean(result)} onClick={() => onPick?.(i)}>
              {code && <i className="mono">{i + 1}</i>}
              {v && (
                <span className="defi-visual" style={{ background: v.bg, color: v.fg }}>
                  <b>{v.title}</b>
                  <span style={{ borderColor: v.fg }}>{v.action}</span>
                </span>
              )}
              <span className={code ? "defi-src" : ""} dir="auto">{o}</span>
              {result && (i === result.correctIndex || i === picked || share) && (
                <small>
                  {[i === result.correctIndex && "✓ Bonne réponse", i === picked && "Votre choix", share].filter(Boolean).join(" · ")}
                </small>
              )}
            </button>
          );
        })}
      </div>
    </>
  );
}

function Result({ outcome: o, onNext }: { outcome: ChallengeOutcome; onNext?: () => void }) {
  const { stats } = o;
  const title = useRef<HTMLHeadingElement>(null);
  useEffect(() => title.current?.focus({ preventScroll: true }), []);
  const share = (i: number) => (stats.participants ? `${Math.round(((stats.counts[i] ?? 0) / stats.participants) * 100)} %` : null);
  const m = o.mission;

  return (
    <div className="defi-body">
      <div className={`defi-verdict ${o.correct ? "good" : "bad"}`}>
        <h3 ref={title} tabIndex={-1}>{o.correct ? "Bien vu !" : o.choice === null ? "Temps écoulé" : "Pas cette fois"}</h3>
        <span className="mono">+{o.points} pts · {seconds(o.responseMs)}</span>
      </div>
      <p className="small">{o.prompt}</p>
      <Options content={o.content} options={o.options} picked={o.choice} result={{ correctIndex: o.correctIndex, share }} />
      <div className="defi-note"><b>La correction</b><p>{o.explanation}</p></div>
      <div className="defi-note">
        <b>Les autres participants</b>
        {stats.participants ? (
          <p>{Math.round((stats.correct / stats.participants) * 100)} % de réussite sur {stats.participants} participant{stats.participants > 1 ? "s" : ""}, en {seconds(stats.avg_ms)} en moyenne.</p>
        ) : (
          <p>Vous êtes la première personne à jouer ce défi.</p>
        )}
      </div>

      {m ? (
        <div className="defi-mission">
          <span className="eyebrow">La mission réelle</span>
          <h3>{m.title}</h3>
          <p className="small">{m.company}</p>
          <p className="small">{m.summary}</p>
          <p className="defi-pay"><b>{mad(m.price_min)} – {mad(m.price_max)}</b><span>{m.duration_days} jour{m.duration_days > 1 ? "s" : ""}</span><span>{LEVEL_LABEL[m.level]}</span></p>
          {m.applied ? (
            <p className="reel-why">Vous avez déjà postulé.</p>
          ) : (
            <details className="reel-apply">
              <summary className="btn sm">Postuler</summary>
              <form action={applyToMission} className="grid gap-2">
                <input type="hidden" name="missionId" value={m.id} />
                <input type="hidden" name="back" value="/etudiant/defis" />
                <textarea name="message" required minLength={10} aria-label="Votre message" defaultValue="Bonjour, je viens de relever un défi lié à votre mission et elle m'intéresse. Je peux livrer dans les délais indiqués." />
                <button className="btn sm" type="submit">Envoyer ma candidature</button>
              <FormActivity /></form>
            </details>
          )}
          <Link className="small underline" href={`/missions/${m.id}`}>Voir la fiche complète</Link>
        </div>
      ) : (
        <p className="reel-meta">Aucune mission ouverte dans ce domaine pour l&apos;instant. Votre score reste visible pour les prochaines.</p>
      )}
      {onNext && <button type="button" className="btn" onClick={onNext}>Défi suivant</button>}
    </div>
  );
}
