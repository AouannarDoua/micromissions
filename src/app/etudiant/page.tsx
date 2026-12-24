import { FormActivity } from "@/components/Activity";
import { readTerms } from "@/lib/mission-terms";
import { MissionCover } from "@/components/MissionCover";
import { coverSpec } from "@/lib/cover";
import { semanticScores, shadowRanks } from "@/lib/ranking-service";
import { missionPath } from "@/lib/swipe";
import Link from "@/components/Activity";
import { relevance, skillBoosts } from "@/lib/hybrid";
import { matchContext } from "@/lib/match-context";
import { requireRole } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { after } from "next/server";
import { cosine, parseVector, topBoosts } from "@/lib/recommendation";
import { refreshMissionEmbedding, refreshStudentEmbedding } from "@/lib/ai/embeddings";
import { MatchBreakdown } from "@/components/MatchBreakdown";
import { LEVEL_LABEL, levelOf, mad, type Level, type Mission } from "@/lib/types";
import { applyToMission, deliverMission, openDispute, reviewMission } from "@/app/actions";
import { Empty, Flash, Hidden, Pill, SkillChip } from "@/components/ui";

const BADGES: [string, string][] = [
  ["premiere-mission", "Première mission"],
  ["cinq-missions", "5 missions validées"],
  ["a-l-heure", "100 % des livraisons à temps"],
];

type Feed = Mission & { company_profiles: { name: string; verified: boolean; profiles: { city: string } | null } | null };

export default async function StudentPage({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string; q?: string; ville?: string; budget?: string }> }) {
  const s = await requireRole("etudiant");
  const p = await searchParams;
  const supabase = await createClient();
  const [{ data: sp }, { data: me }, { data: mySkills }, { data: badges }, { data: skills }, { data: open }, { data: apps }, context] = await Promise.all([
    supabase.from("student_profiles").select("*").eq("user_id", s.id).single(),
    supabase.from("profiles").select("full_name, city").eq("id", s.id).single(),
    supabase.from("student_skills").select("skill_id, level").eq("student_id", s.id),
    supabase.from("student_badges").select("badge").eq("student_id", s.id),
    supabase.from("skills").select("id, name"),
    supabase.from("missions").select("*, mission_skills(skill_id, importance), company_profiles(name, verified, profiles(city))").eq("status", "publiee").order("created_at", { ascending: false }).limit(200),
    supabase.from("applications").select("id, status, mission_id, missions(*, deliveries(link), reviews(author_id, rating), company_profiles(name))").eq("student_id", s.id).order("created_at", { ascending: false }),
    matchContext(supabase, [s.id], s.id),
  ]);
  const skillName = new Map((skills ?? []).map((k) => [k.id, k.name]));
  const skillMap: Record<string, Level> = Object.fromEntries((mySkills ?? []).map((x) => [x.skill_id, x.level as Level]));
  const student = { ...context(s.id), score: sp?.score ?? 0, availability_days: sp?.availability_days ?? null, skills: skillMap };
  const applied = new Set((apps ?? []).map((a) => a.mission_id));
  const budget = Number(p.budget) || 6000;
  const q = (p.q ?? "").toLowerCase();

  const semantic=await semanticScores(Object.keys(student.skills).map(k=>skillName.get(k)??k),
    ((open??[]) as unknown as Mission[]).filter(m=>!applied.has(m.id)));
  const sv = parseVector(sp?.embedding);
  const scored = ((open ?? []) as unknown as (Feed & { embedding: unknown })[])
    .filter((m) => !applied.has(m.id))
    .map((m) => {
      const mv = parseVector(m.embedding);
      const mm = { ...readTerms(m.description,m.company_profiles?.profiles?.city), level: m.level, duration_days: m.duration_days, mission_skills: m.mission_skills ?? [] };
      const opts = { semantic:semantic.get(m.id), cosine: sv && mv ? cosine(sv, mv) : null };
      return { m, r: relevance(student, mm, opts), boosts: skillBoosts(student, mm, opts) };
    })
    .filter(({ r }) => !r.excluded);
  const coach = topBoosts(scored.filter(({m})=>student.decisions[m.id]!=="skip"));
  const feed = scored
    .filter(({ m }) => m.price_min <= budget)
    .filter(({ m }) => !p.ville || readTerms(m.description,m.company_profiles?.profiles?.city).city === p.ville)
    .filter(({ m }) => !q || `${m.title} ${(m.mission_skills ?? []).map((k) => skillName.get(k.skill_id)).join(" ")}`.toLowerCase().includes(q))
    .sort((a, b) => b.r.score - a.r.score);
  const visible=feed;
  const shadow=await shadowRanks(visible.map(item=>item.r));
  const cities = [...new Set(((open ?? []) as unknown as Feed[]).map((m) => readTerms(m.description,m.company_profiles?.profiles?.city).city).filter(Boolean))] as string[];
  const lvl = levelOf(student.score);
  const owned = new Set((badges ?? []).map((b) => b.badge));
  const profileEmpty = !mySkills?.length;

  // Embeddings manquants (profil ou missions anciennes) : calculés après l'affichage, pris en compte au prochain rafraîchissement.
  const missingMissionVectors = ((open ?? []) as unknown as { id: string; embedding: unknown }[]).filter((m) => !m.embedding).slice(0, 5);
  if ((!sp?.embedding && mySkills?.length) || missingMissionVectors.length) {
    after(async () => {
      if (!sp?.embedding && mySkills?.length) await refreshStudentEmbedding(s.id);
      for (const m of missingMissionVectors) await refreshMissionEmbedding(m.id);
    });
  }

  return (
    <>
      <section className="hero student-intro">
        <span className="eyebrow">Espace étudiant</span>
        <h1>Bonjour {me?.full_name?.split(" ")[0] || "à vous"} !</h1>
        <p>Choisissez votre prochaine mission selon vos compétences et vos envies.</p>
        <div className="flex flex-wrap gap-2" style={{ position: "relative", zIndex: 1 }}>
          <Link className="btn" href="/etudiant/defis">Relever des mini-défis</Link>
          <Link className="btn ghost" href="/etudiant/reels">Voir les missions en Reels</Link>
        </div>
      </section>
      <Flash params={p} />
      {profileEmpty && <p className="notice info">Ajoutez vos compétences dans <Link className="link" href="/profil">votre profil</Link> pour recevoir des recommandations.</p>}

      <section className="grid items-start gap-5 lg:grid-cols-[3.5fr_8.5fr]">
        <aside className="panel order-last lg:order-first">
          <div>
            <h2>{me?.full_name || "Mon profil"}</h2>
            <p className="small muted">{sp?.filiere} {sp?.etablissement && `· ${sp.etablissement}`} {me?.city && `· ${me.city}`}</p>
          </div>
          <div>
            <div className="flex justify-between"><b>{LEVEL_LABEL[lvl]}</b><span className="mono">{student.score}/100</span></div>
            <div className="scorebar" role="img" aria-label={`Score ${student.score} sur 100`}><span style={{ width: `${student.score}%` }} /></div>
            <div className="small muted flex justify-between"><span>Débutant</span><span>Confirmé · 40</span><span>Expert · 75</span></div>
          </div>
          <p className="small">Missions validées : <b className="mono">{sp?.missions_done ?? 0}</b> · Disponibilité : {student.availability_days} jours</p>
          <div className="flex flex-wrap gap-2">{BADGES.map(([k, l]) => <span key={k} className={`badge${owned.has(k) ? "" : " off"}`}>{l}</span>)}</div>
          <div className="flex flex-wrap gap-2">
            {Object.entries(skillMap).map(([id, l]) => <SkillChip key={id} name={skillName.get(id) ?? id} extra={LEVEL_LABEL[l]} />)}
          </div>
          <Link className="btn ghost sm" href="/profil">Gérer mon profil</Link>
          {coach.length > 0 && (
            <div className="grid gap-2 rounded-2xl p-3" style={{ background: "var(--accent-soft)" }}>
              <b className="small">Coach de progression</b>
              <p className="small muted">Les compétences qui t&apos;ouvriraient le plus de missions en ce moment :</p>
              {coach.map((c) => (
                <div key={c.skill} className="small flex justify-between gap-2">
                  <span>{skillName.get(c.skill) ?? c.skill}</span>
                  <span className="mono" style={{ color: "var(--teal)" }}>{c.missions} mission{c.missions > 1 ? "s" : ""} · +{Math.round(c.gain / c.missions)} pts</span>
                </div>
              ))}
            </div>
          )}
        </aside>

        <div className="grid min-w-0 gap-5">
          <section className="panel">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h2>Missions pour vous</h2>
              <span className="small muted">Classées par pertinence · compétences, défis, projets et intérêts.</span>
            </div>
            <details open={!!(p.q || p.ville || p.budget)}>
              <summary>Rechercher et filtrer</summary>
              <form className="grid gap-2 mt-2 sm:grid-cols-2">
              <input name="q" type="text" defaultValue={p.q ?? ""} placeholder="Rechercher : design, Excel, landing page…" aria-label="Rechercher" />
              <select name="ville" defaultValue={p.ville ?? ""} aria-label="Ville">
                <option value="">Toutes les villes</option>
                {cities.map((c) => <option key={c}>{c}</option>)}
              </select>
              <select name="budget" defaultValue={String(budget)} aria-label="Budget">
                {[1000, 2000, 3000, 4000, 6000].map((b) => <option key={b} value={b}>Budget jusqu&apos;à {mad(b)}</option>)}
              </select>
              <button className="btn ghost sm">Filtrer</button>
              <FormActivity /></form>
            </details>
            {shadow.length>0 && <details>
              <summary>Comparaison expérimentale · modèle entraîné sur données simulées</summary>
              <p className="small muted">Classement alternatif sans effet sur votre fil</p>
              <ol>{shadow.slice(0,5).map(i=><li key={visible[i].m.id}>{visible[i].m.title}</li>)}</ol>
            </details>}
            {feed.length === 0 ? (
              <Empty title="Aucune mission à proposer">Élargissez les filtres ou complétez vos compétences.</Empty>
            ) : (
              <div className="mission-posts grid min-w-0 gap-5">
                {feed.map(({ m, r, boosts }) => (
                  <article key={m.id} id={`f-${m.id}`} className="mcard">
                <MissionCover spec={coverSpec(m)} />
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <h3>{m.title}</h3>
                        <p className="small muted">{m.company_profiles?.name} {readTerms(m.description,m.company_profiles?.profiles?.city).city && `· ${readTerms(m.description,m.company_profiles?.profiles?.city).city}`} {m.company_profiles?.verified && "· vérifiée"}</p>
                      </div>
                      <span className="match">{r.score}<small>pour vous</small></span>
                    </div>
                    <p className="why">{r.why}</p>
                    <details>
                      <summary>Pourquoi ce score ?</summary>
                      <p className="small">Adéquation technique {r.employer}/100 · Intérêt estimé {r.student}/100 · Moyenne harmonique, sans valeur de probabilité.</p>
                      <MatchBreakdown
                        parts={r.parts}
                        score={r.score}
                        common={r.common.map((id) => skillName.get(id) ?? id)}
                        missing={r.missing.map((id) => skillName.get(id) ?? id)}
                        boosts={boosts.map((b) => ({ name: skillName.get(b.skill) ?? b.skill, gain: b.gain }))}
                      />
                    </details>
                    <p className="small line-clamp-3">{m.summary}</p>
                    <div className="small muted flex flex-wrap gap-x-4"><b style={{ color: "var(--ink)" }}>{m.price_min===m.price_max?mad(m.price_min):mad(m.price_min)+" – "+mad(m.price_max)}</b><span>{m.duration_days} jours</span><span>{LEVEL_LABEL[m.level]}</span></div>
                    <div className="flex flex-wrap gap-2">
                      {(m.mission_skills ?? []).map((k) => <SkillChip key={k.skill_id} name={skillName.get(k.skill_id) ?? k.skill_id} miss={!skillMap[k.skill_id]} />)}
                    </div>
                    <Link className="link" href={missionPath(m.id)}>Voir la mission</Link>
                    <details>
                      <summary>Postuler</summary>
                      <form action={applyToMission} className="mt-2 grid gap-2">
                        <Hidden name="missionId" value={m.id} /><Hidden name="back" value="/etudiant" />
                        <label htmlFor={`msg-${m.id}`}>Votre message à {m.company_profiles?.name}</label>
                        <textarea id={`msg-${m.id}`} name="message" required minLength={10} defaultValue="Bonjour, votre mission correspond à mes compétences. Je peux livrer dans les délais indiqués." />
                        <div><button className="btn sm">Envoyer ma candidature</button></div>
                        <FormActivity />
                      </form>
                    </details>
                  </article>
                ))}
              </div>
            )}
          </section>

          <section className="panel">
            <h2>Mes candidatures et missions</h2>
            {!apps?.length ? (
              <Empty title="Aucune candidature">Postulez à une mission du fil ci-dessus avec un court message.</Empty>
            ) : (
              <div className="grid gap-3">
                {(apps as unknown as { id: string; status: "envoyee" | "acceptee" | "refusee"; missions: Mission & { deliveries: { link: string }[]; reviews: { author_id: string; rating: number }[]; company_profiles: { name: string } | null } }[]).map((a) => {
                  const m = a.missions;
                  const mine = m.assignee_id === s.id;
                  return (
                    <article key={a.id} id={`m-${m.id}`} className="mcard">
                <MissionCover spec={coverSpec(m)} />
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div><h3><Link href={`/missions/${m.id}`}>{m.title}</Link></h3><p className="small muted">{m.company_profiles?.name}</p></div>
                        <Pill status={mine ? m.status : a.status} />
                      </div>
                      {!mine && a.status === "envoyee" && <p className="small muted">Candidature envoyée, réponse en attente.</p>}
                      {!mine && a.status === "refusee" && <p className="small muted">L&apos;entreprise a choisi un autre profil.</p>}
                      {mine && m.status === "en_cours" && (
                        <form action={deliverMission} className="grid gap-2">
                          <p className="small">{mad(m.agreed_price)} déposés en séquestre (simulation). {m.revisions > 0 && <b>Une révision est demandée.</b>}</p>
                          <Hidden name="missionId" value={m.id} /><Hidden name="back" value="/etudiant" />
                          <label htmlFor={`link-${m.id}`}>Lien de votre livraison</label>
                          <input id={`link-${m.id}`} name="link" type="url" required placeholder="https://www.figma.com/… ou https://github.com/…" />
                          <input name="note" type="text" placeholder="Note pour l'entreprise (facultatif)" aria-label="Note" />
                          <div className="flex gap-2">
                            <button className="btn sm">Déposer la livraison</button>
                            <Link className="btn ghost sm" href={`/missions/${m.id}`}>Messages</Link>
                            <Link className="btn teal sm" href={`/missions/${m.id}/xai`}>
  Assistant de réussite
</Link>
                          </div>
                        <FormActivity /></form>
                      )}
                      {mine && m.status === "livree" && (
                        <div className="flex flex-wrap items-center gap-2">
                          <p className="small muted">Livraison envoyée : l&apos;entreprise doit valider ou demander une révision.</p>
                          <form action={openDispute}><Hidden name="missionId" value={m.id} /><Hidden name="back" value="/etudiant" /><button className="btn danger sm">Signaler un problème</button><FormActivity /></form>
                        </div>
                      )}
                      {mine && m.status === "en_litige" && <p className="small muted">Litige en cours d&apos;arbitrage par l&apos;administrateur.</p>}
                      {mine && m.status === "validee" && (
                        <div className="grid gap-2">
                          <p className="small" style={{ color: "var(--good)" }}><b>{mad(m.agreed_price)} reçus</b> (simulation, commission prélevée côté entreprise).</p>
                          {m.reviews.some((r) => r.author_id === s.id) ? (
                            <p className="small muted">Vous avez évalué l&apos;entreprise.</p>
                          ) : (
                            <form action={reviewMission} className="flex flex-wrap items-center gap-2">
                              <Hidden name="missionId" value={m.id} /><Hidden name="back" value="/etudiant" />
                              <span className="small">Évaluez l&apos;entreprise :</span>
                              {[1, 2, 3, 4, 5].map((v) => <button key={v} className="btn ghost sm" name="rating" value={v} aria-label={`${v} étoile${v > 1 ? "s" : ""}`}>{v}★</button>)}
                            <FormActivity /></form>
                          )}
                        </div>
                      )}
                    </article>
                  );
                })}
              </div>
            )}
          </section>
        </div>
      </section>
    </>
  );
}
