import { NextResponse } from 'next/server';
import { missionFeatures, FeatureError } from '@/lib/ml/features';
import { simulateRisk } from '@/lib/ml/client';
export async function POST(req: Request) {
  try {
    const body=await req.json().catch(()=>null);
    if (!body || typeof body.id!=='string' || !Number.isInteger(body.duration_days) || body.duration_days<1 || body.duration_days>60) return NextResponse.json({error:'Délai invalide'},{status:400});
    const mission=await missionFeatures(body.id);
    return NextResponse.json(await simulateRisk(mission,{duration_days:body.duration_days}));
  } catch(e) {
    return NextResponse.json({error:e instanceof FeatureError?e.message:'Service IA indisponible'},{status:e instanceof FeatureError?e.status:503});
  }
}
