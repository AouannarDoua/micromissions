import Link from "next/link";
import { requireRole } from "@/lib/auth";
import { CREDIT_PACKS } from "@/lib/credits";
import { Flash, type SearchParams } from "@/components/ui";
import { Packs } from "../Packs";
import { PayForm } from "./PayForm";

export default async function CheckoutPage({ searchParams }: { searchParams: SearchParams }) {
  const s = await requireRole("entreprise");
  const p = await searchParams;
  const { token, pack: packId } = p as { token?: string; pack?: string };
  const pack = CREDIT_PACKS.find((x) => x.id === packId);
  const line = "flex items-center justify-between gap-3";

  return (
    <>
      <Flash params={p} />
      {token && pack ? (
        <div className="grid gap-4 md:grid-cols-[1.4fr_1fr]" style={{ alignItems: "start" }}>
          <section className="panel grid gap-3">
            <div className={line}>
              <h2>Paiement par carte</h2>
              <span className="small muted">🔒 YouCan Pay · Mode test</span>
            </div>
            <PayForm publicKey={process.env.YOUCAN_PUBLIC_KEY ?? ""} token={token} />
            <p className="small muted">Les données de votre carte sont saisies dans le formulaire sécurisé de YouCan Pay. MicroMissions ne les enregistre pas.</p>
          </section>
          <section className="panel grid gap-3">
            <h2>Récapitulatif</h2>
            <div className={line}><span>{pack.credits} crédits</span><b>{pack.priceMad} MAD</b></div>
            <div className={`${line} small muted`}><span>Compte</span><span>{s.email}</span></div>
            <div className={`${line} border-t pt-3`} style={{ borderColor: "var(--line)" }}>
              <b>Total</b>
              <b style={{ fontSize: "1.6rem" }}>{pack.priceMad} MAD</b>
            </div>
            <Link className="link small" href="/entreprise/credits">Changer de pack</Link>
          </section>
        </div>
      ) : (
        <section className="panel grid gap-3">
          <h2>Choisissez votre pack</h2>
          <Packs />
          <Link className="link small" href="/entreprise/credits">Voir mon solde</Link>
        </section>
      )}
    </>
  );
}
