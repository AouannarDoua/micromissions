import {expect,it} from "vitest";
import {emptyTerms,readTerms,withTerms,termsSchema} from "./mission-terms";
import {agreedPrice} from "./pricing";
import {missionDraftSchema} from "./ai/schema";

it("keeps constraints and materials in a published brief",()=>{
  const terms={...emptyTerms,city:"Oujda",deadline:"2030-04-12",onsite:"required" as const,firm:true,revision:0,hours:18,provided:"CSV",clarification:"Format ?"};
  const description=withTerms("Rapport mensuel",terms);
  expect(description).toContain("Charge estimée : 18 h");
  expect(description).toContain("Éléments fournis : CSV");
  expect(readTerms(description,"Rabat")).toEqual({deadline:"2030-04-12",firm_deadline:true,revision:0,city:"Oujda",onsite:true});
});
it("retains legacy defaults and ignores unstructured notes",()=>{
  expect(readTerms("Lieu : Fès","Rabat")).toMatchObject({city:"Rabat",revision:1,firm_deadline:false});
});
it("keeps a fixed budget exactly as published",()=>expect(agreedPrice(1275,1275)).toBe(1275));
it("rejects invalid dates and hours",()=>{
  expect(termsSchema.safeParse({...emptyTerms,deadline:"2028-02-31"}).success).toBe(false);
  expect(termsSchema.safeParse({...emptyTerms,hours:501}).success).toBe(false);
});
it("accepts missing details in a generated draft awaiting review",()=>{
  const draft=missionDraftSchema.parse({title:"Site",description:"Site vitrine",summary:"",missionType:"web",level:"confirme",durationDays:5,needsClarification:false,clarificationQuestions:[],deliverables:["Site"],suggestedStack:[],skills:[{slug:"html-css",importance:3},{slug:"figma",importance:1}],terms:{...emptyTerms,revision:null}});
  expect(draft.terms.budget).toBeNull();
  expect(draft.skills.map(s=>s.importance)).toEqual([3,1]);
});
