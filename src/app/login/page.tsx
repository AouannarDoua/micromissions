import Link from "next/link";
import { signIn } from "@/app/actions";
import { Flash, type SearchParams } from "@/components/ui";

export default async function LoginPage({ searchParams }: { searchParams: SearchParams }) {
  const p = await searchParams;
  return (
    <section className="panel mx-auto w-full max-w-md">
      <h2>Connexion</h2>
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
    </section>
  );
}
