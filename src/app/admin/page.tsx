import { FormActivity } from "@/components/Activity";
import { MissionCover } from "@/components/MissionCover";
import { coverSpec } from "@/lib/cover";
import Link from "@/components/Activity";
import { requireRole } from "@/lib/auth";
import { createClient, createServiceClient } from "@/lib/supabase/server";
import { getCommissionPercent } from "@/lib/missions";
import { mad } from "@/lib/types";
import { resolveDispute, setCommission, verifyCompany } from "@/app/actions";
import { Empty, Flash, Hidden, Pill, type SearchParams } from "@/components/ui";

const TX: Record<string, string> = { depot: "Dépôt (séquestre)", liberation: "Libération étudiant", commission: "Commission plateforme", remboursement: "Remboursement" };
const time = (d: string) => new Date(d).toLocaleString("fr-FR", { dateStyle: "short", timeStyle: "short" });

export default async function AdminPage({ searchParams }: { searchParams: SearchParams }) {
  await requireRole("admin");
  const p = await searchParams;
  const supabase = await createClient();
  const [{ count: users }, { data: missions }, { data: companies }, { data: tx }, { data: logs }, commission] = await Promise.all([
    supabase.from("profiles").select("id", { count: "exact", head: true }),
    supabase.from("missions").select("*, company_profiles(name)"),
    createServiceClient().from("company_profiles").select("user_id, name, sector, ice, verified, profiles(city, email)"),
    supabase.from("transactions").select("id, type, amount, commission, created_at, missions(title)").order("created_at", { ascending: false }).limit(50),
    supabase.from("ai_logs").select("*").order("created_at", { ascending: false }).limit(20),
    getCommissionPercent(),
  ]);

  const ms = (missions ?? []) as unknown as { id: string; title: string; summary: string; description: string; status: Parameters<typeof Pill>[0]["status"]; assignee_id: string | null; agreed_price: number | null; company_profiles: { name: string } | null }[];
  const accepted = ms.filter((m) => m.assignee_id).length;
  const done = ms.filter((m) => m.status === "validee").length;
  const txs = (tx ?? []) as unknown as { id: string; type: string; amount: number; commission: number; created_at: string; missions: { title: string } | null }[];
  const volume = txs.filter((t) => t.type === "depot").reduce((a, t) => a + t.amount, 0);
  const commissions = txs.filter((t) => t.type === "commission").reduce((a, t) => a + t.commission, 0);
  const disputes = ms.filter((m) => m.status === "en_litige");
  const cos = (companies ?? []) as unknown as { user_id: string; name: string; sector: string; ice: string; verified: boolean; profiles: { city: string; email: string } | null }[];
  const aiOk = (logs ?? []).filter((l) => l.valid);
  const avgLatency = aiOk.length ? aiOk.reduce((a, l) => a + l.latency_ms, 0) / aiOk.length / 1000 : 0;

  return (
    <>
      <section className="hero">
        <span className="eyebrow">Console d&apos;administration</span>
        <h1>Gardez une vue claire sur le pilote.</h1>
        <Link className="btn teal" href="/admin/xai">
  Dashboard ML & XAI
</Link>
        <p>Vérifiez les entreprises, suivez les missions et arbitrez les situations qui demandent une intervention.</p>
      </section>
      <Flash params={p} />
      <section className="grid grid-cols-2 gap-3 md:grid-cols-5">
        {[
          [String(users ?? 0), "Utilisateurs"],
          [String(ms.filter((m) => m.status !== "brouillon").length), "Missions publiées"],
          [`${accepted ? Math.round((done / accepted) * 100) : 0} %`, "Taux de complétion"],
          [mad(volume), "Volume simulé"],
          [mad(commissions), "Commissions simulées"],
        ].map(([v, l]) => (
          <div key={l} className="kpi"><span className="v">{v}</span><span className="small muted">{l}</span></div>
        ))}
      </section>

      <section className="grid items-start gap-5 lg:grid-cols-2">
        <div className="panel">
          <div className="flex items-baseline justify-between"><h2>Comptes entreprise</h2><span className="small muted">Vérification manuelle ICE / RC</span></div>
          <div className="overflow-x-auto">
            <table>
              <thead><tr><th>Entreprise</th><th>ICE</th><th>État</th></tr></thead>
              <tbody>
                {cos.map((c) => (
                  <tr key={c.user_id}>
                    <td><b>{c.name || "(sans nom)"}</b><br /><span className="small muted">{c.sector} · {c.profiles?.city} · {c.profiles?.email}</span></td>
                    <td className="mono small">{c.ice || "—"}</td>
                    <td>{c.verified ? <span className="pill st-validee">Vérifiée</span> : (
                      <form action={verifyCompany}><Hidden name="companyId" value={c.user_id} /><button className="btn teal sm">Vérifier</button><FormActivity /></form>
                    )}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <h2>Commission</h2>
          <form action={setCommission} className="flex items-center gap-2">
            <label htmlFor="percent" className="m-0">Taux côté entreprise</label>
            <select id="percent" name="percent" defaultValue={String(commission)} style={{ width: "auto" }}>
              {[10, 12, 15, 18, 20].map((v) => <option key={v} value={v}>{v} %</option>)}
            </select>
            <button className="btn ghost sm">Appliquer</button>
          <FormActivity /></form>
        </div>

        <div className="panel" id="litiges">
          <div className="flex items-baseline justify-between"><h2>Litiges</h2><span className="small muted">{disputes.length} ouvert{disputes.length > 1 ? "s" : ""}</span></div>
          {disputes.length ? disputes.map((m) => (
            <div key={m.id} className="mcard">
                <MissionCover spec={coverSpec(m)} />
              <div className="flex items-start justify-between gap-2"><h3><Link href={`/missions/${m.id}`}>{m.title}</Link></h3><Pill status="en_litige" /></div>
              <p className="small">{m.company_profiles?.name} · {mad(m.agreed_price)}</p>
              <div className="flex flex-wrap gap-2">
                <form action={resolveDispute}><Hidden name="missionId" value={m.id} /><Hidden name="decision" value="valider" /><button className="btn teal sm">Valider la mission</button><FormActivity /></form>
                <form action={resolveDispute}><Hidden name="missionId" value={m.id} /><Hidden name="decision" value="annuler" /><button className="btn danger sm">Annuler et rembourser</button><FormActivity /></form>
              </div>
            </div>
          )) : <Empty title="Aucun litige">Un litige apparaît ici quand une partie clique sur « Signaler un problème ».</Empty>}

          <div className="flex items-baseline justify-between">
            <h2>Assistant IA</h2>
            <span className="small muted">{logs?.length ?? 0} génération(s) · {aiOk.length} valide(s) · {avgLatency.toFixed(1)} s en moyenne</span>
          </div>
          {logs?.length ? (
            <div className="overflow-x-auto">
              <table>
                <thead><tr><th>Date</th><th>Fournisseur</th><th>Résultat</th><th>Durée</th></tr></thead>
                <tbody>
                  {logs.map((l) => (
                    <tr key={l.id}>
                      <td className="mono small">{time(l.created_at)}</td>
                      <td className="small">{l.provider}</td>
                      <td className="small">{!l.valid ? "Échec" : l.clarification ? "Questions de clarification" : `Fiche ${l.mission_type ?? ""}`}{l.removed_skills ? ` · ${l.removed_skills} compétence retirée` : ""}{l.redacted ? ` · ${l.redacted} donnée masquée` : ""}</td>
                      <td className="mono small">{(l.latency_ms / 1000).toFixed(1)} s</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : <p className="small muted">Aucune génération pour l&apos;instant. Le journal est anonymisé.</p>}
        </div>
      </section>

      <section className="panel">
        <div className="flex items-baseline justify-between"><h2>Journal des transactions</h2><span className="small muted">Simulé · prépare l&apos;intégration d&apos;un prestataire réel</span></div>
        {txs.length ? (
          <div className="overflow-x-auto">
            <table>
              <thead><tr><th>Date</th><th>Mission</th><th>Type</th><th>Montant</th></tr></thead>
              <tbody>
                {txs.map((t) => (
                  <tr key={t.id}><td className="mono small">{time(t.created_at)}</td><td>{t.missions?.title}</td><td>{TX[t.type]}</td><td className="mono">{mad(t.amount)}</td></tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : <Empty title="Aucune transaction">Le premier dépôt est enregistré quand une entreprise accepte un candidat.</Empty>}
      </section>
    </>
  );
}
