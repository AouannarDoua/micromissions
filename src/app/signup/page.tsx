import Link from "next/link";
import { signUp } from "@/app/actions";
import { Flash } from "@/components/ui";

export default async function SignupPage({ searchParams }: { searchParams: Promise<{ role?: string; error?: string }> }) {
  const p = await searchParams;
  const role = p.role === "entreprise" ? "entreprise" : "etudiant";
  return (
    <section className="panel mx-auto w-full max-w-md">
      <h2>Créer un compte</h2>
      <Flash params={p} />
      <form action={signUp} className="grid gap-3">
        <fieldset className="grid grid-cols-2 gap-2">
          <legend className="small mb-1 font-semibold">Je suis</legend>
          {[
            ["etudiant", "Étudiant·e"],
            ["entreprise", "Entreprise"],
          ].map(([v, l]) => (
            <label key={v} className="mcard cursor-pointer" style={{ fontWeight: 500 }}>
              <span className="flex items-center gap-2">
                <input type="radio" name="role" value={v} defaultChecked={role === v} /> {l}
              </span>
            </label>
          ))}
        </fieldset>
        <div>
          <label htmlFor="full_name">Nom complet</label>
          <input id="full_name" name="full_name" type="text" required maxLength={120} />
        </div>
        <div>
          <label htmlFor="company_name">Nom de l&apos;entreprise (comptes entreprise)</label>
          <input id="company_name" name="company_name" type="text" maxLength={120} />
        </div>
        <div>
          <label htmlFor="email">E-mail</label>
          <input id="email" name="email" type="email" required autoComplete="email" />
        </div>
        <div>
          <label htmlFor="password">Mot de passe (8 caractères minimum)</label>
          <input id="password" name="password" type="password" required minLength={8} autoComplete="new-password" />
        </div>
        <label className="small flex items-start gap-2" style={{ fontWeight: 400 }}>
          <input type="checkbox" name="consent" required className="mt-1" />
          J&apos;accepte que MicroMissions traite mes données pour faire fonctionner la plateforme (loi 09-08). Je peux demander leur
          suppression à tout moment.
        </label>
        <button className="btn" type="submit">Créer mon compte</button>
      </form>
      <p className="small muted">
        Déjà inscrit ? <Link className="link" href="/login">Se connecter</Link>
      </p>
    </section>
  );
}
