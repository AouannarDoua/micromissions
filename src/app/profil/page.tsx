import { FormActivity } from "@/components/Activity";
import { requireRole } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { importCv, saveCompanyProfile, saveStudentProfile } from "@/app/actions";
import { Flash, type SearchParams } from "@/components/ui";
import { LEVELS, LEVEL_LABEL, type Skill } from "@/lib/types";

export default async function ProfilePage({ searchParams }: { searchParams: SearchParams }) {
  const s = await requireRole("etudiant", "entreprise");
  const p = await searchParams;
  const supabase = await createClient();
  const { data: profile } = await supabase.from("profiles").select("full_name, city").eq("id", s.id).single();

  if (s.role === "entreprise") {
    const { data: c } = await supabase.from("company_profiles").select("*").eq("user_id", s.id).single();
    return (
      <section className="panel max-w-3xl">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2>Profil entreprise</h2>
          {c?.verified ? <span className="pill st-validee">Vérifiée</span> : <span className="pill st-livree">Vérification ICE/RC en attente</span>}
        </div>
        <Flash params={p} />
        <form action={saveCompanyProfile} className="grid gap-3 sm:grid-cols-2">
          <Field id="name" label="Nom de l'entreprise" value={c?.name} />
          <Field id="sector" label="Secteur" value={c?.sector} />
          <Field id="city" label="Ville" value={profile?.city} />
          <Field id="size" label="Taille" value={c?.size} />
          <Field id="ice" label="ICE / RC" value={c?.ice} />
          <Field id="full_name" label="Personne de contact" value={profile?.full_name} />
          <div className="sm:col-span-2">
            <label htmlFor="description">Présentation</label>
            <textarea id="description" name="description" defaultValue={c?.description ?? ""} />
          </div>
          <div><button className="btn" type="submit">Enregistrer</button></div>
        <FormActivity /></form>
      </section>
    );
  }

  const [{ data: sp }, { data: skills }, { data: mine }] = await Promise.all([
    supabase.from("student_profiles").select("*").eq("user_id", s.id).single(),
    supabase.from("skills").select("*").order("category"),
    supabase.from("student_skills").select("skill_id, level").eq("student_id", s.id),
  ]);
  const levelBySkill = Object.fromEntries((mine ?? []).map((m) => [m.skill_id, m.level]));
  const byCat = new Map<string, Skill[]>();
  for (const sk of (skills ?? []) as Skill[]) byCat.set(sk.category, [...(byCat.get(sk.category) ?? []), sk]);

  return (
    <section className="panel max-w-4xl">
      <h2>Mon profil étudiant</h2>
      <p className="small muted">Vos compétences et votre disponibilité alimentent le fil « Missions pour vous ».</p>
      <Flash params={p} />
      <form action={importCv} className="grid gap-2 rounded-2xl p-4" style={{ background: "var(--accent-soft)" }}>
        <h3>Importer mon CV (PDF)</h3>
        <p className="small muted">
          Gemini lit votre CV et complète votre profil : filière, établissement, présentation et compétences de la taxonomie, avec un niveau.
          Les champs déjà remplis ne sont pas écrasés, et vous pouvez tout corriger ensuite.
          {sp?.cv_imported_at && ` Dernier import : ${new Date(sp.cv_imported_at).toLocaleDateString("fr-FR")}.`}
        </p>
        <div className="flex flex-wrap items-center gap-2">
          <input type="file" name="cv" accept="application/pdf" required aria-label="CV au format PDF" />
          <button className="btn sm" type="submit">Analyser mon CV</button>
        </div>
        <p className="small muted">PDF, 5 Mo maximum. Le CV est stocké en privé et envoyé à Gemini pour l&apos;analyse ; évitez d&apos;y laisser des informations sensibles.</p>
      <FormActivity /></form>
      <form action={saveStudentProfile} className="grid gap-4">
        <div className="grid gap-3 sm:grid-cols-2">
          <Field id="full_name" label="Nom affiché" value={profile?.full_name} />
          <Field id="city" label="Ville" value={profile?.city} />
          <Field id="filiere" label="Filière" value={sp?.filiere} />
          <Field id="etablissement" label="Établissement" value={sp?.etablissement} />
          <Field id="portfolio_url" label="Portfolio (lien)" value={sp?.portfolio_url} />
          <div>
            <label htmlFor="availability_days">Jours disponibles ce mois-ci</label>
            <input id="availability_days" name="availability_days" type="number" min={1} max={60} defaultValue={sp?.availability_days ?? 10} />
          </div>
          <div className="sm:col-span-2">
            <label htmlFor="bio">Présentation</label>
            <textarea id="bio" name="bio" defaultValue={sp?.bio ?? ""} />
          </div>
        </div>
        <div className="grid gap-3">
          <h3>Compétences et niveaux</h3>
          {[...byCat.entries()].map(([cat, list]) => (
            <fieldset key={cat} className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
              <legend className="small muted mb-1">{cat}</legend>
              {list.map((sk) => (
                <div key={sk.id} className="flex items-center justify-between gap-2">
                  <span className="small">{sk.name}</span>
                  <select name={`skill:${sk.id}`} defaultValue={levelBySkill[sk.id] ?? ""} style={{ width: "auto" }} aria-label={`Niveau en ${sk.name}`}>
                    <option value="">—</option>
                    {LEVELS.map((l) => (
                      <option key={l} value={l}>{LEVEL_LABEL[l]}</option>
                    ))}
                  </select>
                </div>
              ))}
            </fieldset>
          ))}
        </div>
        <div><button className="btn" type="submit">Enregistrer mon profil</button></div>
      <FormActivity /></form>
    </section>
  );
}

function Field({ id, label, value }: { id: string; label: string; value?: string | null }) {
  return (
    <div>
      <label htmlFor={id}>{label}</label>
      <input id={id} name={id} type="text" defaultValue={value ?? ""} />
    </div>
  );
}
