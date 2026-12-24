import { z } from "zod";

export const termsSchema=z.object({
  deadline:z.string().date().nullable(),
  hours:z.number().int().min(1).max(500).nullable(),
  city:z.string().trim().max(100),
  onsite:z.enum(["required","optional","unknown"]),
  revision:z.number().int().min(0).max(1).nullable(),
  firm:z.boolean(),
  provided:z.string().max(800),
  clarification:z.string().max(400),
  budget:z.number().int().positive().nullable(),
});
export type Terms=z.infer<typeof termsSchema>;
export const emptyTerms:Terms={deadline:null,hours:null,city:"",onsite:"unknown",revision:1,firm:false,provided:"",clarification:"",budget:null};

const marker="— Conditions de la mission —";
const line=(v:string)=>v.replace(/\s+/g," ").trim();

// Keep a readable public record in the existing description column, including on older databases.
export function withTerms(description:string,t:Terms){
  return [description.trim().replaceAll(marker,"Conditions"),marker,
    t.deadline && "Échéance : "+t.deadline,
    t.firm && "Échéance ferme : oui",
    t.hours && "Charge estimée : "+t.hours+" h",
    t.city && "Lieu : "+line(t.city),
    "Présence : "+({required:"obligatoire",optional:"facultative",unknown:"à clarifier"}[t.onsite]),
    "Révisions incluses : "+(t.revision??1),
    t.provided && "Éléments fournis : "+line(t.provided),
    t.clarification && "À clarifier : "+line(t.clarification),
  ].filter(Boolean).join("\n");
}

export function readTerms(description="",fallbackCity?:string|null){
  const section=description.includes("\n"+marker+"\n")?description.split("\n"+marker+"\n").pop()!:"";
  const value=(label:string)=>section.split("\n").find(s=>s.startsWith(label+" : "))?.slice(label.length+3);
  return {city:value("Lieu")||fallbackCity,deadline:value("Échéance"),firm_deadline:value("Échéance ferme")==="oui",
    onsite:value("Présence")==="obligatoire",revision:value("Révisions incluses")==="0"?0:1};
}
