import Link from "@/components/Activity";
import { requireRole } from '@/lib/auth';
import { getMLMetrics, getGlobalExplanations } from '@/lib/ml/client';
export const dynamic='force-dynamic';
type Row=Record<string,string|number|boolean|null>;
function DataTable({title,rows}:{title:string;rows:Row[]}) {
 const columns=Object.keys(rows[0]??{});
 return <details className="rounded-xl border p-4" open={title==='Comparaison validation'||title==='PFI'}><summary className="cursor-pointer font-semibold">{title} ({rows.length})</summary><div className="mt-3 overflow-x-auto"><table className="w-full text-sm"><thead><tr>{columns.map(c=><th key={c} className="p-2 text-left">{c}</th>)}</tr></thead><tbody>{rows.map((row,i)=><tr key={i} className="border-t">{columns.map(c=><td className="p-2" key={c}>{typeof row[c]==='number'?Number(row[c]).toFixed(4):String(row[c]??'—')}</td>)}</tr>)}</tbody></table></div></details>;
}
export default async function Page(){
 await requireRole('admin');
 let body;
 try {
 const [metrics,global]=await Promise.all([getMLMetrics(),getGlobalExplanations()]) as [{validation:Row[];test:Row[]},{pfi:Row[];pfi_grouped:Row[];pdp:Row[];ale:Row[];lime_quality:Row[];what_if:Row[]}];
 body=<div className="space-y-4"><DataTable title="Comparaison validation" rows={metrics.validation}/><DataTable title="Test final — régression logistique" rows={metrics.test}/><DataTable title="PFI" rows={global.pfi}/><p>PFI : baisse de ROC-AUC après permutation. Les dépendances peuvent fausser l&apos;importance individuelle.</p><DataTable title="PFI groupée" rows={global.pfi_grouped}/><DataTable title="PDP — effets moyens" rows={global.pdp}/><DataTable title="ALE — effets centrés" rows={global.ale}/><DataTable title="LIME — fidélité et stabilité" rows={global.lime_quality}/><DataTable title="What-if — exemple synthétique" rows={global.what_if}/><p>Les courbes ICE, les poids LIME et les graphiques de l&apos;arbre restent disponibles dans les exports du notebook.</p></div>;
 } catch {body=<p>Service IA indisponible. Vérifiez FastAPI.</p>;}
 return <main className="mx-auto max-w-6xl space-y-5 p-6"><Link href="/admin" className="underline">← Administration</Link><h1 className="text-3xl font-bold">Explainable AI — analyses du modèle</h1><p className="rounded bg-amber-50 p-3 text-amber-900">Expérimentation sur données synthétiques uniquement. Les scores ne mesurent pas la performance réelle de la plateforme.</p>{body}</main>;
}
