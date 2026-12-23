import { FormActivity } from "@/components/Activity";
import { MissionCover } from "@/components/MissionCover";
import { coverSpec } from "@/lib/cover";
import { notFound } from "next/navigation";
import { requireRole } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { LEVEL_LABEL, mad, type Mission } from "@/lib/types";
import { applyToMission, sendMessage } from "@/app/actions";
import { Flash, Hidden, Pill, SkillChip } from "@/components/ui";
import { ReelPreview } from "@/components/ReelPlayer";
import { fallbackReel, type Reel } from "@/lib/ai/reel";
import { fallbackScene, type Scene } from "@/lib/ai/scene";
import type { MockupSpec } from "@/lib/ai/mockup";
import { MockupRenderer } from "@/components/MockupRenderer";

type Full = Omit<Mission, "mission_skills"> & {
  mission_skills: { skill_id: string; importance: number; skills: { name: string } | null }[];
  reel: Reel | null;
  scene: Scene | null;
  mockup: MockupSpec | null;
  company_profiles: { name: string } | null;
  deliveries: { id: string; link: string; note: string; created_at: string }[];
};

export default async function MissionPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ ok?: string; error?: string }> }) {
  const s = await requireRole("entreprise", "etudiant", "admin");
  const { id } = await params;
  const p = await searchParams;
  const supabase = await createClient();
  const { data } = await supabase
    .from("missions")
    .select("*, mission_skills(skill_id, importance, skills(name)), company_profiles(name), deliveries(id, link, note, created_at)")
    .eq("id", id)
    .single();
  if (!data) notFound();
  const m = data as unknown as Full;
  const party = m.company_id === s.id || m.assignee_id === s.id || s.role === "admin";
  const { data: messages } = party
    ? await supabase.from("messages").select("id, body, created_at, author_id, profiles(full_name)").eq("mission_id", id).order("created_at")
    : { data: [] };
  // Un étudiant invité arrive directement ici : il doit pouvoir postuler sans repasser par son fil.
  const canApply = s.role === "etudiant" && m.status === "publiee";
  const { data: myApplication } = canApply
    ? await supabase.from("applications").select("id").eq("mission_id", id).eq("student_id", s.id).maybeSingle()
    : { data: null };

  return (
    <section className="grid items-start gap-5 lg:grid-cols-[7fr_5fr]">
      <article className="panel">
        <MissionCover spec={coverSpec(m)} />
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div><h2>{m.title}</h2><p className="small muted">{m.company_profiles?.name}</p></div>
          <Pill status={m.status} />
        </div>
        <Flash params={p} />
        <p>{m.summary}</p>
        <p className="small whitespace-pre-line">{m.description}</p>
        <div className="small muted flex flex-wrap gap-x-4">
          <b style={{ color: "var(--ink)" }}>{m.agreed_price ? mad(m.agreed_price) : m.price_min===m.price_max ? mad(m.price_min) : `${mad(m.price_min)} – ${mad(m.price_max)}`}</b>
          <span>{m.duration_days} jours</span><span>{LEVEL_LABEL[m.level]}</span><span>{m.revisions} révision(s) utilisée(s)</span>
        </div>
        <div><h3>Livrables</h3><ul className="list-disc pl-5 small">{m.deliverables.map((d) => <li key={d}>{d}</li>)}</ul></div>
        <div className="flex flex-wrap gap-2">{m.mission_skills.map((k) => <SkillChip key={k.skill_id} name={k.skills?.name ?? k.skill_id} extra={`×${k.importance}`} />)}</div>
        {m.stack.length > 0 && <p className="small muted">Stack suggérée : {m.stack.join(", ")}</p>}
        {canApply && (myApplication ? (
          <p className="small muted">Candidature envoyée.</p>
        ) : (
          <form action={applyToMission} className="grid gap-2">
            <Hidden name="missionId" value={m.id} /><Hidden name="back" value={`/missions/${m.id}`} />
            <label htmlFor="message">Votre message à {m.company_profiles?.name || "l'entreprise"}</label>
            <textarea id="message" name="message" required minLength={10} defaultValue="Bonjour, votre mission correspond à mes compétences. Je peux livrer dans les délais indiqués." />
            <div><button className="btn sm">Envoyer ma candidature</button></div>
          <FormActivity /></form>
        ))}
        {party && m.deliveries.length > 0 && (
          <div>
            <h3>Livraisons</h3>
            {m.deliveries.map((d) => (
              <p key={d.id} className="small"><a className="link mono" href={d.link} target="_blank" rel="noreferrer">{d.link}</a>{d.note && ` · ${d.note}`}</p>
            ))}
          </div>
        )}
      </article>

      <aside className="grid gap-5">
      {m.mockup && (
        <div className="panel">
          <h2>Maquette</h2>
          <p className="small muted">Aperçu généré à partir du besoin de l&apos;entreprise : une piste visuelle, pas un livrable.</p>
          <MockupRenderer spec={m.mockup} />
        </div>
      )}
      <div className="panel">
        <h2>Reel de la mission</h2>
        <p className="small muted">La mission est disponible en version visuelle et en version texte avec narration.</p>
        <ReelPreview editable={s.role === "entreprise" && m.company_id === s.id}
          data={{
            missionId: m.id,
            cover: coverSpec(m),
            title: m.title,
            company: m.company_profiles?.name || "Une PME",
            city: "",
            price_min: m.price_min,
            price_max: m.price_max,
            duration_days: m.duration_days,
            level: m.level,
            skills: m.mission_skills.map((k) => k.skills?.name ?? k.skill_id),
            reel: m.reel ?? fallbackReel({ ...m, company: m.company_profiles?.name || "Une PME" }),
            scene: m.scene ?? fallbackScene({ ...m, company: m.company_profiles?.name || "Une PME" }),
          }}
        />
      </div>
      <div className="panel">
        <h2>Messages</h2>
        {!party ? (
          <p className="small muted">La messagerie est réservée à l&apos;entreprise et à l&apos;étudiant retenu.</p>
        ) : (
          <>
            <div className="grid gap-2">
              {(messages ?? []).length === 0 && <p className="small muted">Aucun message pour l&apos;instant.</p>}
              {(messages as unknown as { id: string; body: string; created_at: string; author_id: string; profiles: { full_name: string } | null }[] ?? []).map((msg) => (
                <div key={msg.id} className="rounded-xl p-3" style={{ background: msg.author_id === s.id ? "var(--teal-soft)" : "var(--sunk)" }}>
                  <p className="small"><b>{msg.profiles?.full_name || "Participant"}</b> <span className="muted">· {new Date(msg.created_at).toLocaleString("fr-FR", { dateStyle: "short", timeStyle: "short" })}</span></p>
                  <p className="small whitespace-pre-line">{msg.body}</p>
                </div>
              ))}
            </div>
            <form action={sendMessage} className="grid gap-2">
              <Hidden name="missionId" value={m.id} />
              <label htmlFor="body">Votre message</label>
              <textarea id="body" name="body" required maxLength={2000} />
              <div><button className="btn sm">Envoyer</button></div>
            <FormActivity /></form>
            <p className="small muted">Messagerie simple, sans temps réel : rechargez la page pour voir les nouveaux messages. Un e-mail prévient l&apos;autre partie.</p>
          </>
        )}
      </div>
      </aside>
    </section>
  );
}
