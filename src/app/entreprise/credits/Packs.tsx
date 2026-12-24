import { CREDIT_COSTS, CREDIT_PACKS } from "@/lib/credits";
import { Hidden } from "@/components/ui";
import { startPayment } from "./youcan/actions";

export function Packs() {
  return (
    <div className="grid gap-3 sm:grid-cols-3">
      {CREDIT_PACKS.map((pack) => (
        <form key={pack.id} action={startPayment} className="mcard grid gap-2 text-center">
          <Hidden name="packId" value={pack.id} />
          <span className="small muted">{pack.id === "pack_100" ? "Le plus choisi" : "Pack"}</span>
          <h3>{pack.credits} crédits</h3>
          <b style={{ fontSize: "1.8rem" }}>{pack.priceMad} MAD</b>
          <span className="small muted">Jusqu&apos;à {Math.floor(pack.credits / CREDIT_COSTS.unlock_candidate)} profils à débloquer</span>
          <button className="btn teal">Acheter</button>
        </form>
      ))}
    </div>
  );
}
