import { Suspense } from "react";
import { FormActivity } from "@/components/Activity";
import { readTerms } from "@/lib/mission-terms";
import { MissionCover } from "@/components/MissionCover";
import { coverSpec } from "@/lib/cover";
import { shadowRanks } from "@/lib/ranking-service";
import Link from "@/components/Activity";
import { relevance } from "@/lib/hybrid";
import { matchContext } from "@/lib/match-context";
import { requireRole } from "@/lib/auth";
import { createClient, createServiceClient } from "@/lib/supabase/server";
import { getCommissionPercent } from "@/lib/missions";

import { LEVEL_LABEL, levelOf, mad, type Level, type Mission, type Skill } from "@/lib/types";
import { cosine, parseVector } from "@/lib/recommendation";
import { MatchBreakdown } from "@/components/MatchBreakdown";
import { acceptApplication, closeMission, openDispute, rejectApplication, requestRevision, reviewMission, validateDelivery } from "@/app/actions";
import { Empty, Flash, Hidden, Pill, SkillChip, type SearchParams } from "@/components/ui";
import { findTalents, type ChallengeRow, type Talent } from "@/lib/challenge-store";
import { BriefAssistant } from "./BriefAssistant";
import { Talents, MissionChallenges, RecommendedTalents } from "./Talents";

type App = {
  id: string;
  student_id: string;
  message: string;
  score: number;
  why: string;
  status: "envoyee" | "acceptee" | "refusee";
  student_profiles: { score: number; availability_days: number; embedding: unknown; filiere: string; etablissement: string; profiles: { full_name: string } | null } | null;
};
type Row = Mission & {
  embedding: unknown; applications: App[]; deliveries: { link: string; created_at: string }[]; reviews: { author_id: string; rating: number }[] };

export default async function CompanyPage({ searchParams }: { searchParams: SearchParams }) {
  const s = await requireRole("entreprise");
  const p = await searchParams;
  const supabase = await createClient();
  const [{ data: company }, { data: skills }, { data: grid }, { data: missions }, commission, coverColumn] = await Promise.all([
    supabase.from("company_profiles").select("name, sector, verified").eq("user_id", s.id).single(),
    supabase.from("skills").select("*").order("category"),
    supabase.from("price_grid").select("*"),
    supabase
      .from("missions")
      .select("*, mission_skills(skill_id, importance), applications(id, student_id, message, score, why, status, student_profiles(score, availability_days, embedding, filiere, etablissement, profiles(full_name))), deliveries(link, created_at), reviews(author_id, rating)")
      .eq("company_id", s.id)
      .order("created_at", { ascending: false }),
    getCommissionPercent(),
    supabase.from("missions").select("cover_url",{ head:true }).limit(1),
  ]);
  const skillName = new Map((skills ?? []).map((k: Skill) => [k.id, k.name]));
  const rows = (missions ?? []) as unknown as Row[];
  const applicantIds = [...new Set(rows.flatMap((m) => m.applications.map((a) => a.student_id)))];
  const context = await matchContext(supabase, [s.id, ...applicantIds]);
  const { data: applicantSkills } = applicantIds.length
    ? await supabase.from("student_skills").select("student_id, skill_id, level").in("student_id", applicantIds)
    : { data: [] as { student_id: string; skill_id: string; level: string }[] };
  const skillsByStudent: Record<string, Record<string, Level>> = {};
  for (const k of applicantSkills ?? []) (skillsByStudent[k.student_id] ??= {})[k.skill_id] = k.level as Level;

  // Matching fondé sur les mini-défis, pour chaque mission encore ouverte de cette entreprise.
  const openRows = rows.filter((m) => m.status === "publiee");
  const [talentLists, { data: challenges }] = await Promise.all([
    Promise.all(openRows.map((m) => findTalents(m))),
    openRows.length
      ? createServiceClient().from("challenges").select("*").in("mission_id", openRows.map((m) => m.id)).neq("status", "retire")
      : Promise.resolve({ data: [] }),
  ]);
  const talents = new Map(openRows.map((m, i) => [m.id, talentLists[i]]));

  return (
    <>
      <section className="hero">
        <span className="eyebrow">Espace entreprise · {company?.name || s.full_name}</span>
        <h1>Transformez vos idées en missions concrètes.</h1>
        <Link className="link" href="/entreprise/credits">Mes crédits</Link>
        <p>Décrivez votre besoin simplement. L&apos;assistant prépare une fiche claire, avec budget indicatif et livrables, que vous gardez la main pour modifier.</p>
      </section>
      <Flash params={p} />
      {!company?.verified && (
        <p className="notice info">
          Votre compte est en attente de vérification ICE/RC par l&apos;administrateur. <Link className="link" href="/profil">Compléter le profil</Link>
        </p>
      )}
      <BriefAssistant owner={s.id} supportsCover={!coverColumn.error} skills={(skills ?? []) as Skill[]} grid={grid ?? []} commission={commission} />

      <section className="panel">
        <div className="flex items-baseline justify-between">
          <h2>Mes missions</h2>
          <span className="small muted">{rows.length} mission{rows.length > 1 ? "s" : ""}</span>
        </div>
        {rows.length === 0 ? (
          <Empty title="Aucune mission publiée">Publiez votre première fiche : les étudiants les plus pertinents la verront en tête de leur fil.</Empty>
        ) : (
          <div className="grid gap-3">
            {rows.map((m) => (
              <article key={m.id} id={`m-${m.id}`} className="mcard">
                <MissionCover spec={coverSpec(m)} />
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <h3><Link href={`/missions/${m.id}`}>{m.title}</Link></h3>
                  <Link className="link small" href={`/missions/${m.id}#reel-editor`}>Mon Reel</Link>
                  <Pill status={m.status} />
                </div>
                <div className="small muted flex flex-wrap gap-x-4">
                  <b style={{ color: "var(--ink)" }}>{m.price_min===m.price_max?mad(m.price_min):mad(m.price_min)+" – "+mad(m.price_max)}</b>
                  <span>{m.duration_days} jours</span>
                  <span>{LEVEL_LABEL[m.level]}</span>
                </div>
                <div className="flex flex-wrap gap-2">
                  {(m.mission_skills ?? []).map((k) => <SkillChip key={k.skill_id} name={skillName.get(k.skill_id) ?? k.skill_id} extra={`×${k.importance}`} />)}
                </div>
                <MissionActions context={context} m={m} me={s.id} skillsByStudent={skillsByStudent} skillName={skillName} talents={talents.get(m.id) ?? []} challenges={((challenges ?? []) as ChallengeRow[]).filter((c) => c.mission_id === m.id)} />
              </article>
            ))}
          </div>
        )}
      </section>

      <section className="panel" id="talents">
        <div className="flex items-baseline justify-between">
          <h2>Talents</h2>
          <span className="small muted">Présentations générées depuis les profils publics</span>
        </div>
        <Suspense fallback={<p className="small muted">Préparation des présentations…</p>}>
          <Talents companyId={s.id} />
        </Suspense>
      </section>
    </>
  );
}

async function MissionActions({ context, m, me, skillsByStudent, skillName, talents, challenges }: { context: Awaited<ReturnType<typeof matchContext>>; m: Row; me: string; skillsByStudent: Record<string, Record<string, Level>>; skillName: Map<string, string>; talents: Talent[]; challenges: ChallengeRow[] }) {
  const path = "/entreprise";
  if (m.status === "publiee") {
    const mv = parseVector(m.embedding);
    const apps = [...m.applications]
      .filter((a) => a.status === "envoyee")
      .map((a) => {
        const st = a.student_profiles;
        const sv = parseVector(st?.embedding);
        const r = relevance(
          { ...context(a.student_id), score: st?.score ?? 0, availability_days: st?.availability_days ?? null, skills: skillsByStudent[a.student_id] ?? {} },
          { ...readTerms(m.description,context(me).city), level: m.level, duration_days: m.duration_days, mission_skills: m.mission_skills ?? [] },
          { cosine: sv && mv ? cosine(sv, mv) : null },
        );
        return { ...a, live: r };
      })
      .sort((a, b) => b.live.score - a.live.score);
    const shadow=await shadowRanks(apps.map(a=>a.live));
    return (
      <div className="grid gap-2 border-t pt-3"  style={{ borderColor: "var(--line)" }}>
        {apps.length ? (
          <>
            <p className="small muted">{apps.length} candidat{apps.length > 1 ? "s" : ""}, classés par pertinence</p>
            {shadow.length>0 && <details><summary>Simulation LambdaMART · classement expérimental</summary>
              <ol>{shadow.slice(0,5).map(i=><li key={apps[i].id}>{apps[i].student_profiles?.profiles?.full_name??"Étudiant"}</li>)}</ol>
            </details>}
            {apps.map((a) => {
              const st = a.student_profiles;
              return (
                <div key={a.id} className="grid items-center gap-2 sm:grid-cols-[1fr_auto]">
                  <div>
                    <b>{st?.profiles?.full_name || "Étudiant"}</b>{" "}
                    <span className="small muted">· {st?.filiere} {st?.etablissement && `, ${st.etablissement}`} · {LEVEL_LABEL[levelOf(st?.score ?? 0)]} · score {st?.score ?? 0}/100</span>
                    <p className="why">{a.live.why}</p>
                    <p className="small muted">« {a.message} »</p>
                    {!a.live.excluded && (
                      <details>
                        <summary>Détail du score</summary>
                        <MatchBreakdown
                          compact
                          parts={a.live.parts}
                          score={a.live.score}
                          common={a.live.common.map((id) => skillName.get(id) ?? id)}
                          missing={a.live.missing.map((id) => skillName.get(id) ?? id)}
                        />
                      </details>
                    )}
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="match">{a.live.excluded ? "—" : a.live.score}<small>pertinence</small></span>
                    <form action={acceptApplication}><Hidden name="applicationId" value={a.id} /><Hidden name="back" value={path} /><button className="btn teal sm">Accepter</button><FormActivity /></form>
                    <form action={rejectApplication}><Hidden name="applicationId" value={a.id} /><Hidden name="back" value={path} /><button className="btn ghost sm">Refuser</button><FormActivity /></form>
                  </div>
                </div>
              );
            })}
          </>
        ) : (
          <p className="small muted">En attente de candidatures.</p>
        )}
        <RecommendedTalents missionId={m.id} talents={talents} skillName={skillName} />
        <MissionChallenges missionId={m.id} challenges={challenges} skills={(m.mission_skills ?? []).map((k) => ({ id: k.skill_id, name: skillName.get(k.skill_id) ?? k.skill_id }))} />
        <form action={closeMission}><Hidden name="missionId" value={m.id} /><Hidden name="back" value={path} /><button className="btn danger sm">Clôturer la mission</button><FormActivity /></form>
      </div>
    );
  }
  if (m.status === "en_cours") {
    return (
      <div className="flex flex-wrap items-center gap-2">
        <span className="small">{mad(m.agreed_price)} déposés en séquestre (simulation){m.revisions ? " · révision en cours" : ""}.</span>
        <Link className="btn ghost sm" href={`/missions/${m.id}`}>Messages</Link>
        <Link className="btn teal sm" href={`/missions/${m.id}/xai`}>
  Analyser le risque de retard
</Link>
        <form action={openDispute}><Hidden name="missionId" value={m.id} /><Hidden name="back" value={path} /><button className="btn danger sm">Signaler un problème</button><FormActivity /></form>
      </div>
    );
  }
  if (m.status === "livree") {
    const last = m.deliveries.at(-1);
    return (
      <div className="grid gap-2">
        {last && <p className="small">Livraison : <a className="link mono" href={last.link} target="_blank" rel="noreferrer">{last.link}</a></p>}
        <div className="flex flex-wrap gap-2">
          <form action={validateDelivery}><Hidden name="missionId" value={m.id} /><Hidden name="back" value={path} /><button className="btn teal sm">Valider la livraison</button><FormActivity /></form>
          <form action={requestRevision}>
            <Hidden name="missionId" value={m.id} /><Hidden name="back" value={path} />
            <button className="btn ghost sm" disabled={m.revisions >= readTerms(m.description).revision}>{m.revisions >= readTerms(m.description).revision ? "Aucune révision disponible" : "Demander une révision (1 incluse)"}</button>
          <FormActivity /></form>
          <form action={openDispute}><Hidden name="missionId" value={m.id} /><Hidden name="back" value={path} /><button className="btn danger sm">Signaler un problème</button><FormActivity /></form>
        </div>
      </div>
    );
  }
  if (m.status === "validee") {
    const mine = m.reviews.find((r) => r.author_id === me);
    return mine ? (
      <p className="small">Vous avez donné {"★".repeat(mine.rating)}{"☆".repeat(5 - mine.rating)}. {mad(m.agreed_price)} libérés (simulation).</p>
    ) : (
      <form action={reviewMission} className="flex flex-wrap items-center gap-2">
        <Hidden name="missionId" value={m.id} /><Hidden name="back" value={path} />
        <span className="small">Évaluez l&apos;étudiant :</span>
        {[1, 2, 3, 4, 5].map((v) => (
          <button key={v} className="btn ghost sm" name="rating" value={v} aria-label={`${v} étoile${v > 1 ? "s" : ""}`}>{v}★</button>
        ))}
      <FormActivity /></form>
    );
  }
  if (m.status === "en_litige") return <p className="small">Litige ouvert : l&apos;administrateur va arbitrer.</p>;
  if (m.status === "annulee") return <p className="small muted">Mission annulée.</p>;
  return null;
}
