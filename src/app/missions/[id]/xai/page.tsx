import Link from "@/components/Activity";
import { requireRole } from '@/lib/auth';
import { missionFeatures, FeatureError } from '@/lib/ml/features';
import { predictRisk } from '@/lib/ml/client';
import RiskPanel from './risk-panel';
export const dynamic='force-dynamic';
export default async function Page({params}:{params:Promise<{id:string}>}) {
  await requireRole('etudiant','entreprise');
  const {id}=await params;
  let content;
  try { const features=await missionFeatures(id); const prediction=await predictRisk(features); content=<RiskPanel id={id} initial={prediction} days={features.duration_days}/>; }
  catch(e) { content=<p className="rounded-xl border p-5">{e instanceof FeatureError?e.message:'Service IA indisponible. Vérifiez FastAPI.'}</p>; }
  return <main className="mx-auto max-w-4xl space-y-5 p-6"><Link href={'/missions/'+id} className="underline">← Retour à la mission</Link><h1 className="text-3xl font-bold">Assistant de réussite</h1><p>Anticiper les difficultés de réalisation, sans évaluer ni sélectionner les candidats.</p>{content}</main>;
}
