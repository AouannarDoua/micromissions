import Link from "@/components/Activity";
import { redirect } from "next/navigation";
import { getSession, homeFor } from "@/lib/auth";

export default async function Home() {
  const session = await getSession().catch(() => null);
  if (session) redirect(homeFor(session.role));
  return <div className="welcome">
    <section className="welcome-intro">
      <div>
        <span className="eyebrow">Micro-missions rémunérées au Maroc</span>
        <h1>Votre talent, <em>votre prochaine mission.</em></h1>
        <p>Étudiants, développez votre portfolio sur des projets concrets. Entreprises, trouvez les compétences qui manquent à votre équipe.</p>
        <div className="flex flex-wrap gap-3">
          <Link className="btn" href="/signup?role=etudiant">Trouver une mission →</Link>
          <Link className="btn ghost" href="/signup?role=entreprise">Publier une mission</Link>
        </div>
        <p className="small">Déjà membre ? <Link className="link" href="/login">Se connecter</Link></p>
      </div>
      <div className="welcome-art">
        <div className="welcome-example">
          <div className="flex justify-between items-center"><span className="eyebrow">Exemple de mission</span><span className="pill st-publiee">À distance</span></div>
          <h2>Créer un tableau de bord des ventes</h2>
          <p>Visualiser les tendances et identifier les produits phares.</p>
          <div className="flex gap-2"><span className="skill">Excel</span><span className="skill">Power BI</span></div>
          <div className="flex justify-between"><b>1 500 MAD</b><span>5 jours</span></div>
        </div>
      </div>
    </section>
    <section className="welcome-steps">
      {[
        ["Décrivez votre besoin","Parlez ou écrivez. L’assistant prépare une fiche que vous pouvez modifier avant publication."],
        ["Comprenez le matching","Voyez quelles compétences, réalisations et disponibilités expliquent chaque recommandation."],
        ["Montrez votre savoir-faire","Relevez des défis techniques et enrichissez votre portfolio avec vos missions validées."],
      ].map(([title,description],i)=><article key={title}><span>0{i+1}</span><h2>{title}</h2><p>{description}</p></article>)}
    </section>
  </div>;
}
