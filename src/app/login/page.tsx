import Link from "next/link";
import { signIn } from "@/app/actions";
import { Flash, type SearchParams } from "@/components/ui";

export default async function LoginPage({ searchParams }: { searchParams: SearchParams }) {
  const p = await searchParams;
  return (
    <section className="login-stage">
      <div className="login-ticket">
      <Link href="/" className="login-brand" aria-label="MicroMissions · Accueil">micro<span>missions</span></Link>
      <h1>Bon retour !</h1>
      <p className="small muted">Connectez-vous à votre espace MicroMissions.</p>
      <Flash params={p} />
      <form action={signIn} className="grid gap-3">
        <input type="hidden" name="next" value={p.next ?? ""} />
        <div>
          <label htmlFor="email">E-mail</label>
          <input id="email" name="email" type="email" required autoComplete="email" />
        </div>
        <div>
          <label htmlFor="password">Mot de passe</label>
          <input id="password" name="password" type="password" required autoComplete="current-password" />
        </div>
        <button className="btn" type="submit">Se connecter</button>
      </form>
      <p className="small muted">
        Pas encore de compte ? <Link className="link" href="/signup">Créer un compte</Link>
      </p>
      </div>
    </section>
  );
}
