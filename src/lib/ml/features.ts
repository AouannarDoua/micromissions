import { createClient } from '@/lib/supabase/server';
import { getSession } from '@/lib/auth';
import { LEVELS, levelOf, type Level } from '@/lib/types';
import type { MissionFeatures } from './client';

export class FeatureError extends Error {
  constructor(message: string, public status = 400) { super(message); }
}
export async function missionFeatures(id: string): Promise<MissionFeatures> {
  const session = await getSession();
  if (!session) throw new FeatureError('Connexion requise', 401);
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) throw new FeatureError('Mission invalide', 400);
  const db = await createClient();
  const {data: m, error} = await db.from('missions').select('id,company_id,assignee_id,mission_type,level,duration_days,deliverables,status').eq('id',id).maybeSingle();
  if (error) throw new FeatureError('Lecture mission impossible',503);
  if (!m || !((session.role === 'entreprise' && m.company_id === session.id) || (session.role === 'etudiant' && m.assignee_id === session.id))) throw new FeatureError('Mission inaccessible',404);
  if (!m.assignee_id || m.status !== 'en_cours') throw new FeatureError('Analyse disponible uniquement pour une mission attribuée en cours',409);
  const [profile, studentSkills, missionSkills, type, active] = await Promise.all([
    db.from('student_profiles').select('score,availability_days,missions_done,on_time').eq('user_id',m.assignee_id).single(),
    db.from('student_skills').select('skill_id').eq('student_id',m.assignee_id),
    db.from('mission_skills').select('skill_id,importance').eq('mission_id',id),
    db.from('mission_types').select('default_days').eq('id',m.mission_type).single(),
    db.from('missions').select('id',{count:'exact',head:true}).eq('assignee_id',m.assignee_id).eq('status','en_cours').neq('id',id)
  ]);
  if ([profile,studentSkills,missionSkills,type,active].some(r=>r.error) || !profile.data || !type.data || !studentSkills.data || !missionSkills.data || active.count === null) throw new FeatureError('Données nécessaires indisponibles',503);
  const p=profile.data;
  const skills=new Set(studentSkills.data.map(s=>s.skill_id));
  const total=missionSkills.data.reduce((a,s)=>a+s.importance,0);
  if (!total) throw new FeatureError('Compétences requises non renseignées',409);
  const covered=missionSkills.data.reduce((a,s)=>a+(skills.has(s.skill_id)?s.importance:0),0);
  if (p.missions_done<0 || p.on_time<0 || p.on_time>p.missions_done) throw new FeatureError('Historique incohérent',409);
  const ml=LEVELS.indexOf(m.level as Level), sl=LEVELS.indexOf(levelOf(p.score));
  if (ml<0 || sl<0) throw new FeatureError('Niveau invalide',409);
  return {mission_type:m.mission_type==='community_manager'?'community_management':m.mission_type,mission_level:m.level,duration_days:m.duration_days,default_days:type.data.default_days,deliverables_count:m.deliverables.length,skill_coverage:covered/total,availability_days:p.availability_days,previous_missions:p.missions_done,active_missions:active.count,level_gap:ml-sl,previous_late_rate:p.missions_done===0?null:(p.missions_done-p.on_time)/p.missions_done};
}
