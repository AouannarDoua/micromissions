import { revalidatePath } from "next/cache";
import { requireRole } from "@/lib/auth";
import { createServiceClient } from "@/lib/supabase/server";
import { Hidden } from "@/components/ui";

async function setConsent(fd: FormData) {
  "use server";
  const s = await requireRole("etudiant");
  await createServiceClient().from("student_profiles").update({ consent_unlock: String(fd.get("value")) === "oui" }).eq("user_id", s.id);
  revalidatePath("/etudiant/consentement");
}

export default async function ConsentPage() {
  const s = await requireRole("etudiant");
  const { data } = await createServiceClient().from("student_profiles").select("consent_unlock").eq("user_id", s.id).single();
  const on = !!data?.consent_unlock;
  return (
    <section className="panel">
      <h2>Partage de mes coordonnées</h2>
      <p>Les PME auxquelles vous avez postulé peuvent débloquer votre e-mail et votre CV.</p>
      <p><b>{on ? "Accord donné" : "Accord non donné"}</b></p>
      <form action={setConsent}>
        <Hidden name="value" value={on ? "non" : "oui"} />
        <button className="btn teal sm">{on ? "Retirer mon accord" : "Donner mon accord"}</button>
      </form>
    </section>
  );
}
