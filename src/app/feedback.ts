"use server";
import { requireRole } from "@/lib/auth";
import { createServiceClient } from "@/lib/supabase/server";
import { revalidatePath } from "next/cache";

export async function recordFeedback(id:string,action:"view"|"like"|"skip"|"reset"){
  const student=await requireRole("etudiant");
  if(typeof id!=="string" || !/^[a-f0-9-]{36}$/i.test(id) || !["view","like","skip","reset"].includes(action)) return false;
  const db=createServiceClient();
  const {data}=await db.from("missions").select("mission_skills(skill_id)").eq("id",id).eq("status","publiee").maybeSingle();
  if(!data) return false;
  const {error}=await db.from("match_events").insert({
    student_id:student.id,mission_id:id,action,
    skills:action==="view"?[]:(data.mission_skills??[]).map((k:{skill_id:string})=>k.skill_id)
  });
  if(!error && action!=="view") revalidatePath("/etudiant","layout");
  return !error;
}
