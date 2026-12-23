import { FormActivity } from "@/components/Activity";
import Link from "@/components/Activity";
import { requireRole } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { DOMAINS, DOMAIN_LABEL, type Domain } from "@/lib/challenges";
import { loadDomainScores, loadFeed } from "@/lib/challenge-store";
import { setRecommandable } from "@/app/actions";
import { Empty, Flash, Hidden } from "@/components/ui";
import { ChallengeFeed } from "./ChallengeFeed";

export default async function ChallengesPage({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string; domaine?: string }> }) {
  const s = await requireRole("etudiant");
  const p = await searchParams;
  const domain = DOMAINS.find((d) => d === p.domaine) as Domain | undefined;
  const supabase = await createClient();
  const [items, scores, { data: sp }] = await Promise.all([
    loadFeed(s.id, domain),
    loadDomainScores(s.id),
    supabase.from("student_profiles").select("recommandable").eq("user_id", s.id).single(),
  ]);
  const visible = sp?.recommandable ?? true;

  return (
    <>
      <Flash params={p} />
      <nav className="flex flex-wrap gap-2" aria-label="Domaine des défis">
        {[undefined, ...DOMAINS].map((d) => (
          <Link key={d ?? "tous"} className={`btn sm ${d === domain ? "teal" : "ghost"}`} aria-current={d === domain ? "page" : undefined} href={d ? `/etudiant/defis?domaine=${d}` : "/etudiant/defis"}>
            {d ? DOMAIN_LABEL[d] : "Tous"}
          </Link>
        ))}
      </nav>
      {/* key : changer de domaine repart d'un fil neuf */}
      <ChallengeFeed key={domain ?? "tous"} initialItems={items} initialScores={scores}>
        <div className="grid gap-2 border-t pt-3" style={{ borderColor: "var(--line)" }}>
          <b className="small">Visibilité auprès des PME</b>
          <p className="small muted">
            {visible
              ? "Vos scores servent à vous recommander aux PME dont la mission correspond. Elles voient votre nom, votre filière, votre ville et vos résultats par domaine, jamais vos réponses."
              : "Vos scores restent privés : aucune PME ne vous voit dans ses recommandations."}
          </p>
          <form action={setRecommandable}>
            <Hidden name="value" value={visible ? "non" : "oui"} />
            <button className="btn ghost sm">{visible ? "Ne plus être recommandé·e" : "Autoriser les recommandations"}</button>
          <FormActivity /></form>
        </div>
      </ChallengeFeed>
      {items.length === 0 && (
        <Empty title="Aucun nouveau défi">
          Les défis viennent des missions ouvertes des PME. De nouveaux apparaissent dès qu&apos;une entreprise en met en ligne{domain && " dans ce domaine"}.{" "}
          <Link className="link" href="/etudiant">Voir les missions</Link>
        </Empty>
      )}
    </>
  );
}
