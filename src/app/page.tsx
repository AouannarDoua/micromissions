import Link from "next/link";
import { redirect } from "next/navigation";
import { getSession, homeFor } from "@/lib/auth";

export default async function Home() {
  const s = await getSession().catch(() => null);
  if (s) redirect(homeFor(s.role));
  return (
    <>
      <section className="hero">
        <span className="eyebrow">Micro-missions rémunérées · Maroc</span>
        <h1>Le talent étudiant, au service des PME.</h1>
        <p>
          Les PME décrivent leur besoin avec leurs mots : l&apos;assistant IA en fait une fiche claire. Les étudiants reçoivent les
          missions qui leur correspondent, livrent, sont payés (paiement simulé pendant le pilote) et font grandir leur portfolio.
        </p>
        <div className="flex flex-wrap gap-2" style={{ position: "relative", zIndex: 1 }}>
          <Link className="btn" href="/signup?role=entreprise">Je suis une entreprise</Link>
          <Link className="btn ghost" href="/signup?role=etudiant">Je suis étudiant·e</Link>
        </div>
      </section>
      <section className="grid gap-4 md:grid-cols-3">
        {[
          ["Fiche rédigée par l'IA", "Besoin en français, arabe ou darija → titre, livrables, compétences, durée et prix issu de notre grille."],
          ["Recommandation expliquée", "Chaque étudiant voit pourquoi une mission lui correspond : « 4 compétences en commun »."],
          ["Paiement en séquestre", "L'entreprise dépose, valide la livraison, et l'étudiant est payé. Simulé pendant le pilote."],
        ].map(([t, d]) => (
          <div key={t} className="panel">
            <h3>{t}</h3>
            <p className="small muted">{d}</p>
          </div>
        ))}
      </section>
    </>
  );
}
