import Link from "next/link";
import { requireRole } from "@/lib/auth";
import { createServiceClient } from "@/lib/supabase/server";
import { CREDIT_COSTS, CREDIT_PACKS } from "@/lib/credits";
import { Empty, Flash, Hidden, type SearchParams } from "@/components/ui";
import { Packs } from "./Packs";
import { confirmSimulatedPayment, createOrder, unlockCandidate } from "./actions";

export default async function CreditsPage({ searchParams }: { searchParams: SearchParams }) {
  const s = await requireRole("entreprise");
  const p = await searchParams;
  const orderId = String((p as { order?: string }).order ?? "");
  const db = createServiceClient();

  const [{ data: wallet }, { data: moves }, { data: unlocks }, { data: apps }, { data: order }] = await Promise.all([
    db.from("credit_balances").select("balance").eq("user_id", s.id).maybeSingle(),
    db.from("credit_transactions").select("id, type, amount, created_at").eq("user_id", s.id).order("created_at", { ascending: false }),
    db.from("credit_unlocks").select("target_id").eq("user_id", s.id).eq("target_type", "candidate"),
    db.from("applications").select("student_id, missions!inner(company_id)").eq("missions.company_id", s.id),
    orderId
      ? db.from("credit_orders").select("id, credits, price_mad, status").eq("id", orderId).eq("user_id", s.id).maybeSingle()
      : Promise.resolve({ data: null }),
  ]);

  const ids = [...new Set((apps ?? []).map((a) => a.student_id as string))];
  const unlocked = new Set((unlocks ?? []).map((u) => u.target_id as string));

  // Les données protégées (e-mail, CV) ne sont lues que pour les profils débloqués.
  const candidates = await Promise.all(
    ids.map(async (id) => {
      const [{ data: profile }, { data: sp }] = await Promise.all([
        db.from("profiles").select("full_name").eq("id", id).single(),
        db.from("student_profiles").select("filiere, consent_unlock, cv_path").eq("user_id", id).single(),
      ]);
      const open = unlocked.has(id) && !!sp?.consent_unlock;
      let email = "";
      let cv = "";
      if (open) {
        const { data } = await db.auth.admin.getUserById(id);
        email = data.user?.email ?? "";
        if (sp?.cv_path) {
          const { data: signed } = await db.storage.from("cvs").createSignedUrl(sp.cv_path, 300);
          cv = signed?.signedUrl ?? "";
        }
      }
      return { id, name: (profile?.full_name as string) || "Étudiant", filiere: (sp?.filiere as string) ?? "", consent: !!sp?.consent_unlock, open, email, cv };
    }),
  );

  return (
    <>
      <section className="hero">
        <span className="eyebrow">Crédits</span>
        <h1>Solde : {wallet?.balance ?? 0} crédits</h1>
        <Link className="link" href="/entreprise">Retour à mes missions</Link>
      </section>
      <Flash params={p} />

      {order?.status === "en_attente" && (
        <section className="panel">
          <h2>Paiement (SIMULATION)</h2>
          <p>{order.credits} crédits pour {order.price_mad} MAD. Aucun argent réel n&apos;est débité.</p>
          <form action={confirmSimulatedPayment}>
            <Hidden name="orderId" value={order.id} />
            <button className="btn teal sm">Payer (simulation)</button>
          </form>
        </section>
      )}

      <section className="panel">
        <h2>Acheter des crédits</h2>
        <Packs />
        <details className="small muted">
          <summary>Mode secours : simulation sans carte</summary>
        <div className="flex flex-wrap gap-2">
          {CREDIT_PACKS.map((pack) => (
            <form key={pack.id} action={createOrder}>
              <Hidden name="packId" value={pack.id} />
              <button className="btn ghost sm">{pack.name} · {pack.priceMad} MAD</button>
            </form>
          ))}
        </div>
        </details>
      </section>

      <section className="panel">
        <h2>Candidats</h2>
        {candidates.length === 0 && <Empty title="Aucun candidat">Les candidats à vos missions apparaîtront ici.</Empty>}
        {candidates.map((c) => (
          <div key={c.id} className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <b>{c.name}</b> <span className="small muted">{c.filiere}</span>
              {c.open && (
                <p className="small">
                  {c.email} {c.cv && <a className="link" href={c.cv} target="_blank" rel="noreferrer">Voir le CV</a>}
                </p>
              )}
            </div>
            {!c.open && c.consent && (
              <form action={unlockCandidate}>
                <Hidden name="studentId" value={c.id} />
                <button className="btn teal sm">Débloquer ({CREDIT_COSTS.unlock_candidate} crédits)</button>
              </form>
            )}
            {!c.consent && <span className="small muted">Accord non donné</span>}
          </div>
        ))}
      </section>

      <section className="panel">
        <h2>Historique</h2>
        {(moves ?? []).map((m) => (
          <p key={m.id} className="small">
            {new Date(m.created_at).toLocaleString("fr-FR")} · {m.type === "achat" ? "Achat" : "Déblocage"} · {m.amount > 0 ? "+" : ""}{m.amount}
          </p>
        ))}
      </section>
    </>
  );
}
