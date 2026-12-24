import { getSession } from "@/lib/auth";
import { createClient, createServiceClient } from "@/lib/supabase/server";
import { revalidatePath } from "next/cache";
import { reelSchema } from "@/lib/ai/reel";
import { sceneSchema, mentionsPrice } from "@/lib/ai/scene";
import { maxVideoBytes, reelBucket, validVideoKey, videoFormat } from "@/lib/reel-media";
import { z } from "zod";

type Context = { params: Promise<{id:string}> };
const fail = (error:string, status=400) => Response.json({error},{status});
const path = (id:string,key:string) => id + "/" + key;

export async function GET(_: Request, {params}:Context) {
  const {id} = await params;
  if (!await getSession()) return fail("Connexion requise.",401);
  const db = await createClient();
  const {data} = await db.from("missions").select("reel").eq("id",id).maybeSingle();
  const key = data?.reel?.videoKey;
  if (!validVideoKey(key)) return fail("Vidéo indisponible.",404);
  const storage = createServiceClient().storage.from(reelBucket);
  const signed = await storage.createSignedUrl(path(id,key),3600);
  if (!signed.data) return fail("Vidéo indisponible.",404);
  return new Response(null,{status:307,headers:{Location:signed.data.signedUrl,"Cache-Control":"private, no-store"}});
}

export async function POST(request:Request, {params}:Context) {
  if (request.headers.get("origin") !== new URL(request.url).origin) return fail("Origine refusée.",403);
  const user = await getSession();
  if (user?.role !== "entreprise") return fail("Accès refusé.",403);
  const {id} = await params;
  if (!z.string().uuid().safeParse(id).success) return fail("Mission invalide.");
  const db = await createClient();
  const {data} = await db.from("missions").select("id,reel").eq("id",id).eq("company_id",user.id).maybeSingle();
  if (!data) return fail("Mission introuvable.",404);
  if (Number(request.headers.get("content-length")) > maxVideoBytes + 65536) return fail("Vidéo trop grande.",413);
  const form = await request.formData().catch(()=>null);
  if (!form) return fail("Formulaire invalide.");
  let payload;
  try { payload = JSON.parse(String(form.get("draft"))); } catch { return fail("Script invalide."); }
  const result = z.object({reel:reelSchema,scene:sceneSchema}).safeParse(payload);
  if (!result.success) return fail("Vérifiez les longueurs des textes et des répliques.");
  const {reel,scene} = result.data;
  if (mentionsPrice(scene) || scene.shots.some(s=>!s.line.trim() || !s.characters[s.speaker]))
    return fail("Chaque réplique doit être renseignée et sans montant.");
  if ([reel.hook,...reel.points,reel.cta,reel.voiceover].some(t=>!t.trim())) return fail("Complétez le script.");
  const service = createServiceClient();
  const storage = service.storage.from(reelBucket);
  const previous = data.reel?.videoKey;
  let videoKey = form.get("remove") === "true" ? undefined : previous;
  const file = form.get("video");
  if (file instanceof File && file.size) {
    if (file.size > maxVideoBytes) return fail("Limite de 20 Mo.",413);
    const format = videoFormat(new Uint8Array(await file.slice(0,12).arrayBuffer()),file.type);
    if (!format) return fail("Choisissez une vidéo MP4 ou WebM valide.");
    videoKey = crypto.randomUUID()+"."+format;
    const upload = await storage.upload(path(id,videoKey),file,{contentType:file.type});
    if (upload.error) return fail("Envoi impossible. Vérifiez le stockage des Reels.",502);
  }
  const updated = await service.from("missions").update({reel:{...reel,videoKey},scene})
    .eq("id",id).eq("company_id",user.id).select("id").single();
  if (!updated.data) {
    if (videoKey !== previous && validVideoKey(videoKey)) await storage.remove([path(id,videoKey)]);
    return fail("Enregistrement impossible.",500);
  }
  if (previous !== videoKey && validVideoKey(previous)) await storage.remove([path(id,previous)]);
  revalidatePath("/missions/"+id);
  revalidatePath("/etudiant/reels");
  return Response.json({ok:true,videoKey:videoKey??null});
}
